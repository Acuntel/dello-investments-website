import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { verifyTurnstile } from "@/lib/turnstile";
import { leadPath, markFunnel, recordLead } from "@/lib/admin/leads";
import { mintLeadKey, STEP2_TTL_MS } from "@/lib/leadToken";
import { sendLeadEmail } from "@/lib/leadEmail";
import { forwardLeadToGhl } from "@/lib/ghlWebhook";

// Contact / cash-offer form handler. Defense order: origin → rate limit →
// honeypot → Turnstile (when configured) → validation with hard length caps
// → HTML-escaped email via Resend (see lib/leadEmail.ts for the delivery
// strategy). The visitor sees success once the lead is recorded in the
// admin store; an email delivery failure is logged, not shown, because the
// lead itself is already safe.

const ALLOWED_HOSTS = [
  "delloinvestments.com",
  "www.delloinvestments.com",
  "localhost",
];

function isAllowedOrigin(req: NextRequest): boolean {
  const src = req.headers.get("origin") || req.headers.get("referer") || "";
  if (!src) return false;
  try {
    const host = new URL(src).hostname;
    return ALLOWED_HOSTS.includes(host) || host.endsWith(".vercel.app");
  } catch {
    return false;
  }
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const CAPS: Record<string, number> = {
  name: 200,
  email: 200,
  phone: 50,
  address: 300,
  message: 5000,
  propertyType: 100,
  occupancy: 100,
  loanDue: 100,
};

export async function POST(req: NextRequest) {
  try {
    if (!isAllowedOrigin(req)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    if (!checkRateLimit(`contact:${ip}`, 5)) {
      return NextResponse.json(
        { error: "Too many requests. Please try again shortly." },
        { status: 429 },
      );
    }

    const contentType = req.headers.get("content-type");
    if (!contentType || !contentType.includes("application/json")) {
      return NextResponse.json({ error: "Bad request" }, { status: 400 });
    }

    const body = await req.json();
    const {
      name,
      email,
      phone,
      address,
      message,
      company,
      turnstileToken,
      landingPage,
      submitPage,
      referrer,
      kind,
      propertyType,
      occupancy,
      loanDue,
    } = body;
    // The commercial form asks "Where is it?" (city and state) in place of a
    // street address, and its email never says "cash".
    const commercial = kind === "commercial";

    // Honeypot: "company" is invisible to humans. Bots that fill it get a
    // fake success so they don't adapt.
    if (typeof company === "string" && company.trim() !== "") {
      return NextResponse.json({ ok: true });
    }

    // Bot gate: enforce Turnstile once the secret is configured. Graceful
    // before that so the form is never broken by rollout order.
    if (process.env.TURNSTILE_SECRET_KEY) {
      const ok = await verifyTurnstile(turnstileToken, ip);
      if (!ok) {
        return NextResponse.json(
          { error: "Verification failed. Please refresh and try again." },
          { status: 403 },
        );
      }
    }

    if (!name?.trim() || !phone?.trim() || !address?.trim()) {
      return NextResponse.json(
        {
          error: commercial
            ? "Name, phone, and where the property is are required."
            : "Name, phone, and property address are required.",
        },
        { status: 400 },
      );
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: "Please provide a valid email address." },
        { status: 400 },
      );
    }
    for (const [field, cap] of Object.entries(CAPS)) {
      const value = body[field];
      if (typeof value === "string" && value.length > cap) {
        return NextResponse.json(
          { error: `Field "${field}" is too long.` },
          { status: 400 },
        );
      }
    }

    // Recorded before the email goes out, so an email outage cannot lose the
    // lead: it still shows up in the admin. Never throws.
    const lead = await recordLead({
      source: "form",
      name,
      phone,
      email,
      address,
      message,
      landingPage,
      submitPage,
      referrer,
      ...(commercial && {
        tag: "commercial" as const,
        propertyType,
        occupancy,
        loanDue,
      }),
    });
    // Started now and awaited after the email, so the two overlap. Never
    // throws; capped at 5s; a no-op until GHL_WEBHOOK_URL is set.
    const ghl = forwardLeadToGhl(lead);

    const html = commercial
      ? `
      <h2>New commercial property lead from delloinvestments.com</h2>
      <p><strong>Name:</strong> ${esc(name)}</p>
      <p><strong>Phone:</strong> ${esc(phone)}</p>
      ${email ? `<p><strong>Email:</strong> ${esc(email)}</p>` : ""}
      <p><strong>Property type:</strong> ${esc(lead.propertyType || "Not given")}</p>
      <p><strong>Where:</strong> ${esc(address)}</p>
      <p><strong>How full:</strong> ${esc(lead.occupancy || "Not given")}</p>
      <p><strong>Loan coming due:</strong> ${esc(lead.loanDue || "Not given")}</p>
      ${message ? `<p><strong>Message:</strong></p><pre style="font-family:inherit;white-space:pre-wrap">${esc(message)}</pre>` : ""}
    `
      : `
      <h2>New cash-offer request from delloinvestments.com</h2>
      <p><strong>Name:</strong> ${esc(name)}</p>
      <p><strong>Phone:</strong> ${esc(phone)}</p>
      ${email ? `<p><strong>Email:</strong> ${esc(email)}</p>` : ""}
      <p><strong>Property:</strong> ${esc(address)}</p>
      ${message ? `<p><strong>Message:</strong></p><pre style="font-family:inherit;white-space:pre-wrap">${esc(message)}</pre>` : ""}
    `;

    await sendLeadEmail({
      subject: commercial
        ? `Commercial property, ${name} (${address})`
        : `Cash offer request, ${name} (${address})`,
      html,
      ...(email && { replyTo: email }),
    });
    await ghl;

    // Step 2 (the 24-hour photo offer) attaches to THIS lead, never a new one.
    // Residential form only. The key is signed and expires in 24 hours.
    if (!commercial) {
      const token = mintLeadKey(lead.id, leadPath(lead), "form", STEP2_TTL_MS);
      if (token) {
        await markFunnel("offered", lead.id);
        return NextResponse.json({ ok: true, id: lead.id, token });
      }
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Contact API error:", error);
    return NextResponse.json(
      { error: "An unexpected error occurred." },
      { status: 500 },
    );
  }
}
