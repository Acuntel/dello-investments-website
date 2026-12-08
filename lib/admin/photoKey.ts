import crypto from "crypto";

// 10-minute signed key for the /admin fallback photo viewer. Derived from the
// admin passcode, so only a server that knows it can mint one.
export function viewKey(pathname: string, exp: number): string {
  const s = process.env.ADMIN_PASSCODE || "";
  return crypto.createHmac("sha256", `view:${s}`).update(`${pathname}|${exp}`).digest("base64url");
}
