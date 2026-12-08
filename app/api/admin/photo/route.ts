import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { get } from "@vercel/blob";
import { viewKey } from "@/lib/admin/photoKey";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Fallback photo viewer for /admin: streams one Step 2 photo from the private
// store, only with a key minted by /api/admin/photos after the password check,
// and only for 10 minutes. Never cached anywhere.
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams.get("p") || "";
  const exp = Number(req.nextUrl.searchParams.get("e"));
  const k = req.nextUrl.searchParams.get("k") || "";
  if (!process.env.ADMIN_PASSCODE || !p.startsWith("leads/photos/") || !exp || Date.now() > exp) {
    return new NextResponse("Not found", { status: 404 });
  }
  const want = viewKey(p, exp);
  if (k.length !== want.length || !crypto.timingSafeEqual(Buffer.from(k), Buffer.from(want))) {
    return new NextResponse("Not found", { status: 404 });
  }
  const res = await get(p, { access: "private" }).catch(() => null);
  if (!res?.stream) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(res.stream as ReadableStream, {
    headers: {
      "Content-Type": res.blob.contentType || "application/octet-stream",
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
