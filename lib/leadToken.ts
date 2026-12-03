import crypto from "crypto";

// Signed, expiring key that lets a seller's browser attach Step 2 answers and
// photos to the ONE lead they just created (or, from the "add photos later"
// email, for 7 days). It carries the lead's storage path, so the server never
// has to search for it, and an HMAC so it cannot be forged or edited.
//
// Secret: LEAD_TOKEN_SECRET if set, otherwise the Blob read-write token (also
// a server-only secret, and the store these keys unlock). Local dev with
// neither gets a fixed dev secret so the form can be clicked through.

export const STEP2_TTL_MS = 24 * 60 * 60 * 1000; // from the thank-you box
export const LATER_TTL_MS = 7 * 24 * 60 * 60 * 1000; // from the email link

export type LeadKey = { id: string; path: string; exp: number; via: "form" | "later" };

function secret(): string | null {
  const s = process.env.LEAD_TOKEN_SECRET || process.env.BLOB_READ_WRITE_TOKEN;
  if (s) return s;
  return process.env.NODE_ENV === "production" ? null : "dev-only-lead-secret";
}

const b64 = (s: string) => Buffer.from(s).toString("base64url");
const sign = (body: string, s: string) =>
  crypto.createHmac("sha256", s).update(body).digest("base64url");

export function mintLeadKey(
  id: string,
  path: string,
  via: LeadKey["via"],
  ttl: number,
): string | null {
  const s = secret();
  if (!s) return null;
  const body = b64(JSON.stringify({ id, path, via, exp: Date.now() + ttl }));
  return `${body}.${sign(body, s)}`;
}

export function verifyLeadKey(token: unknown): LeadKey | null {
  const s = secret();
  if (!s || typeof token !== "string" || token.length > 1000) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = sign(body, s);
  if (
    sig.length !== expected.length ||
    !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
  )
    return null;
  try {
    const k = JSON.parse(Buffer.from(body, "base64url").toString()) as LeadKey;
    if (!k.id || !k.path || Date.now() > k.exp) return null;
    if (!/^[a-z0-9]{1,12}$/.test(k.id) || !k.path.startsWith("leads/"))
      return null;
    return k;
  } catch {
    return null;
  }
}
