import { NextRequest, NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { checkRateLimit } from "@/lib/rate-limit";
import { leadPhotos, photoPrefix } from "@/lib/admin/leads";
import { verifyLeadKey } from "@/lib/leadToken";
import { MAX_PHOTOS, MAX_PHOTO_BYTES, PHOTO_TYPES } from "@/lib/step2Options";

export const runtime = "nodejs";

// Step 2 photo uploads. The photo itself goes STRAIGHT from the seller's
// browser to the PRIVATE Blob store; this route only hands out a short-lived
// upload pass, and only when:
//   - the request comes from this site (middleware + check below)
//   - the signed lead key is valid and unexpired
//   - the path is inside that lead's own folder, leads/photos/{leadId}/
//   - the lead has fewer than 15 photos
// The pass itself limits the file to an image under 10 MB. Nothing here ever
// makes a public URL. No upload-completed callback: /api/contact/step2 counts
// the photos by listing the folder, which also works on localhost.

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

export async function POST(req: NextRequest) {
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!checkRateLimit(`upload:${ip}`, 40)) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }

  let body: HandleUploadBody;
  try {
    body = (await req.json()) as HandleUploadBody;
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  if (body.type !== "blob.generate-client-token") {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }

  try {
    const result = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        const key = verifyLeadKey(clientPayload);
        if (!key) throw new Error("expired");
        const folder = photoPrefix(key.id);
        const name = pathname.slice(folder.length);
        if (!pathname.startsWith(folder) || !/^[\w-]{1,60}\.(jpe?g|png|webp|heic|heif)$/i.test(name)) {
          throw new Error("bad-path");
        }
        if ((await leadPhotos(key.id)).length >= MAX_PHOTOS) throw new Error("full");
        return {
          allowedContentTypes: PHOTO_TYPES,
          maximumSizeInBytes: MAX_PHOTO_BYTES,
          addRandomSuffix: true,
          validUntil: Date.now() + 10 * 60 * 1000,
        };
      },
    });
    return NextResponse.json(result);
  } catch (error) {
    const msg = error instanceof Error ? error.message : "failed";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
