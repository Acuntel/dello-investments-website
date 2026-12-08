import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { getLead, leadPhotos, markFunnel, saveLead } from "@/lib/admin/leads";
import type { Lead } from "@/lib/admin/types";
import { sendLeadEmail } from "@/lib/leadEmail";
import { forwardLeadToGhl } from "@/lib/ghlWebhook";
import { LATER_TTL_MS, mintLeadKey, verifyLeadKey } from "@/lib/leadToken";
import { STEP2_OPTIONS, type Step2Choice } from "@/lib/step2Options";
import { sendSellerLink, step2Html, step2Subject, type ProfileKind } from "@/lib/step2Email";

export const runtime = "nodejs";

// Step 2 of the cash-offer form: the 24-hour photo offer. Same defenses as
// Step 1 (origin, rate limit, honeypot, length caps) plus the signed lead key
// from Step 1 or the "add photos later" email, which is the ONLY way to reach
// a lead. Every action updates the existing lead; none ever creates one.
//
// Actions:
//   status       what the add-photos-later page needs (done yet, photo count)
//   start        seller tapped "Add photos and details" (funnel count)
//   submit       the answers: saved, full-profile email, GHL re-forward
//   photos-done  photos added through the later link: "Photos added later" email
//   send-link    email the seller a 7-day link (only if they gave an email)

const ALLOWED_HOSTS = ["delloinvestments.com", "www.delloinvestments.com", "localhost"];

function isAllowedOrigin(req: NextRequest): boolean {
  const src = req.headers.get("origin") || req.headers.get("referer") || "";
  try {
    const host = new URL(src).hostname;
    return ALLOWED_HOSTS.includes(host) || host.endsWith(".vercel.app");
  } catch {
    return false;
  }
}

const clip = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const pick = (field: Step2Choice, v: unknown): string | undefined =>
  (STEP2_OPTIONS[field] as readonly string[]).includes(v as string) ? (v as string) : undefined;

const TEXT_CAPS: Record<string, number> = { beds: 3, baths: 4, notes: 3000 };

export async function POST(req: NextRequest) {
  try {
    if (!isAllowedOrigin(req)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    if (!checkRateLimit(`step2:${ip}`, 20)) {
      return NextResponse.json({ error: "Too many requests. Please try again shortly." }, { status: 429 });
    }
    if (!req.headers.get("content-type")?.includes("application/json")) {
      return NextResponse.json({ error: "Bad request" }, { status: 400 });
    }

    const body = await req.json();
    if (typeof body.company === "string" && body.company.trim() !== "") {
      return NextResponse.json({ ok: true }); // honeypot: fake success
    }
    for (const [field, cap] of Object.entries(TEXT_CAPS)) {
      if (typeof body[field] === "string" && body[field].length > cap) {
        return NextResponse.json({ error: `Field "${field}" is too long.` }, { status: 400 });
      }
    }

    const key = verifyLeadKey(body.token);
    if (!key) return NextResponse.json({ error: "expired" }, { status: 401 });
    const lead = await getLead(key.path);
    if (!lead || lead.id !== key.id) {
      return NextResponse.json({ error: "expired" }, { status: 401 });
    }
    const lang: "en" | "es" = body.lang === "es" ? "es" : "en";
    const s2 = { ...(lead.step2 ?? {}) };
    const origin = req.nextUrl.origin;
    const adminUrl = `${origin}/admin/?lead=${lead.id}`;

    switch (body.action) {
      case "status": {
        const photos = await leadPhotos(lead.id);
        return NextResponse.json({ ok: true, done: !!s2.doneAt, photoCount: photos.length });
      }

      case "start": {
        if (!s2.startedAt) {
          s2.startedAt = new Date().toISOString();
          s2.lang = lang;
          await saveLead(key.path, { ...lead, step2: s2 });
          await markFunnel("started", lead.id);
        }
        return NextResponse.json({ ok: true });
      }

      case "submit": {
        if (s2.doneAt) return NextResponse.json({ ok: true }); // already in
        const photos = await leadPhotos(lead.id);
        const next: Lead = {
          ...lead,
          step2: {
            ...s2,
            startedAt: s2.startedAt ?? new Date().toISOString(),
            doneAt: new Date().toISOString(),
            lang,
            propertyType: pick("propertyType", body.propertyType),
            beds: clip(body.beds, 3) || undefined,
            baths: clip(body.baths, 4) || undefined,
            condition: pick("condition", body.condition),
            occupancy: pick("occupancy", body.occupancy),
            listed: pick("listed", body.listed),
            wholesaler: pick("wholesaler", body.wholesaler),
            basement: pick("basement", body.basement),
            timeline: pick("timeline", body.timeline),
            bestTime: pick("bestTime", body.bestTime),
            notes: clip(body.notes, 3000) || undefined,
            videoCall: body.videoCall === true,
            mayText: s2.mayText || body.mayText === true,
            photoCount: photos.length,
          },
        };
        if (!(await saveLead(key.path, next))) {
          console.error("Step 2: could not save answers for lead", lead.id);
          return NextResponse.json({ error: "save-failed" }, { status: 502 });
        }
        await markFunnel("done", lead.id);
        if (photos.length) await markFunnel("photos", lead.id);
        await notify(next, adminUrl, "full");
        return NextResponse.json({ ok: true });
      }

      case "photos-done": {
        const photos = await leadPhotos(lead.id);
        if (photos.length <= (s2.photoCount ?? 0)) return NextResponse.json({ ok: true });
        const next: Lead = {
          ...lead,
          step2: { ...s2, photoCount: photos.length, photosLaterAt: new Date().toISOString() },
        };
        await saveLead(key.path, next);
        await markFunnel("photos", lead.id);
        await notify(next, adminUrl, "later");
        return NextResponse.json({ ok: true, photoCount: photos.length });
      }

      case "send-link": {
        if (!lead.email) return NextResponse.json({ error: "no-email" }, { status: 400 });
        // One email every 2 minutes at most, however often the button is tapped.
        if (s2.laterLinkSentAt && Date.now() - Date.parse(s2.laterLinkSentAt) < 120_000) {
          return NextResponse.json({ ok: true });
        }
        const token = mintLeadKey(lead.id, key.path, "later", LATER_TTL_MS);
        if (!token) return NextResponse.json({ error: "unavailable" }, { status: 503 });
        const page = lang === "es" ? "/es/contact/photos/" : "/contact/photos/";
        const link = `${origin}${page}?k=${encodeURIComponent(token)}`;
        const sent = await sendSellerLink(lead.email, lead.name.split(/\s+/)[0] ?? "", link, lang);
        if (!sent) return NextResponse.json({ error: "send-failed" }, { status: 502 });
        await saveLead(key.path, {
          ...lead,
          step2: { ...s2, lang, laterLinkSentAt: new Date().toISOString() },
        });
        return NextResponse.json({ ok: true });
      }

      default:
        return NextResponse.json({ error: "Bad request" }, { status: 400 });
    }
  } catch (error) {
    console.error("Step 2 API error:", error);
    return NextResponse.json({ error: "An unexpected error occurred." }, { status: 500 });
  }
}

async function notify(lead: Lead, adminUrl: string, kind: ProfileKind) {
  const ghl = forwardLeadToGhl(lead);
  await sendLeadEmail({
    subject: step2Subject(lead, kind),
    html: step2Html(lead, adminUrl, kind),
    ...(lead.email && { replyTo: lead.email }),
  });
  await ghl;
}
