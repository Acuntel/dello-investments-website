import { NextResponse } from "next/server";
import { issueSignedToken, presignUrl } from "@vercel/blob";
import { requirePasscode } from "@/lib/admin/auth";
import { leadPhotos } from "@/lib/admin/leads";
import { viewKey } from "@/lib/admin/photoKey";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST { passcode, leadId } → that lead's Step 2 photos, as links that work
// for 10 minutes only. Photos are never public: these links are made fresh
// after the password check, signed by the store, and die on their own.
// If the store can't sign links, it falls back to /api/admin/photo, which
// streams the photo through the site behind a 10-minute signed key.

const TTL = 10 * 60 * 1000;

export async function POST(req: Request) {
  let body: { passcode?: unknown; leadId?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Bad request." }, { status: 400 });
  }
  const auth = requirePasscode(req, body.passcode);
  if (!auth.ok) return auth.response;
  if (typeof body.leadId !== "string" || !/^[a-z0-9]{1,12}$/.test(body.leadId)) {
    return NextResponse.json({ error: "Bad request." }, { status: 400 });
  }

  try {
    const photos = await leadPhotos(body.leadId);
    const exp = Date.now() + TTL;
    const out = await Promise.all(
      photos.map(async (p) => {
        let url: string;
        try {
          const tok = await issueSignedToken({ pathname: p.pathname, operations: ["get"], validUntil: exp });
          url = (await presignUrl(tok, { operation: "get", pathname: p.pathname, access: "private", validUntil: exp })).presignedUrl;
        } catch {
          url = `/api/admin/photo/?p=${encodeURIComponent(p.pathname)}&e=${exp}&k=${viewKey(p.pathname, exp)}`;
        }
        return {
          url,
          name: p.pathname.split("/").pop() ?? "photo",
          size: p.size,
          at: p.uploadedAt,
          heic: /\.(heic|heif)$/i.test(p.pathname),
        };
      }),
    );
    return NextResponse.json({ photos: out }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "The photos could not be fetched right now." }, { status: 502 });
  }
}
