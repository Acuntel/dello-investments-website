import type { Lead } from "@/lib/admin/types";

// The Step 2 "full property profile" email (spec section 3b). Photos are never
// attached and never linked: inboxes get forwarded and hacked, so the email
// only carries a count and a button to the lead in /admin, behind the login.

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export type ProfileKind = "full" | "later";

export function step2Subject(lead: Lead, kind: ProfileKind): string {
  const n = lead.step2?.photoCount ?? 0;
  const who = `${lead.name} (${lead.address})`;
  if (kind === "later") return `Photos added later: ${who}`;
  if (n > 0) return `Full profile + ${n} ${n === 1 ? "photo" : "photos"}: ${who}`;
  return `Full profile, no photos: ${who}`;
}

function flags(lead: Lead): string[] {
  const s = lead.step2 ?? {};
  const out: string[] = [];
  if (s.listed === "Yes") out.push("⚠️ Listed with an agent");
  if (s.wholesaler === "Yes") out.push("⚠️ Wholesaler");
  if (s.occupancy === "Tenants") out.push("Tenant-occupied");
  if (s.occupancy === "Other or unknown occupant") out.push("⚠️ Unknown occupant");
  if (s.timeline === "As soon as possible") out.push("Wants to sell ASAP");
  if (s.videoCall) out.push("📹 Wants a video call");
  if (s.mayText) out.push("📱 May text photos");
  return out;
}

const row = (label: string, value?: string) =>
  `<p style="margin:4px 0"><strong>${label}:</strong> ${esc(value || "Not given")}</p>`;

export function step2Html(lead: Lead, adminUrl: string, kind: ProfileKind): string {
  const s = lead.step2 ?? {};
  const n = s.photoCount ?? 0;
  const f = flags(lead);
  const bedsBaths =
    s.beds || s.baths ? `${s.beds || "?"} bed / ${s.baths || "?"} bath` : "";
  return `
  <div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1d2b3a">
    <h2 style="margin:0 0 12px">${kind === "later" ? "Photos added later" : "Full property profile"} from delloinvestments.com</h2>
    ${f.length ? `<p style="margin:0 0 16px;padding:10px 14px;background:#fff4d6;border-radius:6px"><strong>${f.map(esc).join(" · ")}</strong></p>` : ""}
    <h3 style="margin:16px 0 4px">Contact</h3>
    ${row("Name", lead.name)}
    ${row("Phone", lead.phone)}
    ${row("Email", lead.email)}
    ${row("Best time to call", s.bestTime)}
    <h3 style="margin:16px 0 4px">Property</h3>
    ${row("Address", lead.address)}
    ${row("Type", s.propertyType)}
    ${row("Beds / baths", bedsBaths)}
    ${row("Basement", s.basement)}
    ${row("Condition", s.condition)}
    ${row("Who lives there", s.occupancy)}
    ${row("Listed with an agent", s.listed)}
    ${row("Wholesaler", s.wholesaler)}
    ${row("Timeline", s.timeline)}
    <h3 style="margin:16px 0 4px">Anything we should know</h3>
    <p style="margin:4px 0;white-space:pre-wrap">${esc(s.notes || "Nothing added")}</p>
    <h3 style="margin:16px 0 4px">Photos</h3>
    <p style="margin:4px 0">${n} ${n === 1 ? "photo" : "photos"} uploaded${s.videoCall ? " · wants a video call instead" : ""}</p>
    <p style="margin:12px 0"><a href="${esc(adminUrl)}" style="display:inline-block;background:#1d2b3a;color:#ffffff;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:bold">View lead and photos in /admin</a></p>
    <p style="margin:0;font-size:13px;color:#5b6b7a">Login required. Photos are never attached to this email.</p>
    <h3 style="margin:16px 0 4px">Original Step 1 message</h3>
    <p style="margin:4px 0;white-space:pre-wrap">${esc(lead.message || "No message")}</p>
    <p style="margin:8px 0;font-size:13px;color:#5b6b7a">Came from: ${esc(lead.referrer || "direct or unknown")} · First page: ${esc(lead.landingPage || "unknown")} · Sent from: ${esc(lead.submitPage || "unknown")}</p>
  </div>`;
}

// The "add photos later" link, sent to the SELLER. Only ever from the verified
// delloinvestments.com sender, never the fallback inbox, and only when the
// seller asked for it by tapping the button.
export async function sendSellerLink(
  to: string,
  firstName: string,
  link: string,
  lang: "en" | "es",
): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.log("[seller link email, RESEND_API_KEY not set]", link);
    return false;
  }
  const from =
    process.env.LEAD_FROM_EMAIL ?? "Dello Website <website@delloinvestments.com>";
  const name = esc(firstName || "");
  const en = lang !== "es";
  const subject = en
    ? "Your link to add photos (Dello Investments)"
    : "Su enlace para agregar fotos (Dello Investments)";
  const html = `
  <div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#1d2b3a">
    <p>${en ? "Hi" : "Hola"}${name ? ` ${name}` : ""},</p>
    <p>${
      en
        ? "Here is your private link to add photos of the house. We will send you a written cash offer within 24 hours of getting them."
        : "Aquí está su enlace privado para agregar fotos de la casa. Le enviaremos una oferta en efectivo por escrito dentro de 24 horas de recibirlas."
    }</p>
    <p><a href="${esc(link)}" style="display:inline-block;background:#1d2b3a;color:#ffffff;padding:12px 20px;border-radius:6px;text-decoration:none;font-weight:bold">${en ? "Add photos" : "Agregar fotos"}</a></p>
    <p>${
      en
        ? "The link works for 7 days. Don't clean or fix anything first. Please leave people out of the photos."
        : "El enlace funciona por 7 días. No limpie ni arregle nada antes. Por favor, no incluya personas en las fotos."
    }</p>
    <p>${en ? "Questions? Call or text (312) 975-5557." : "¿Preguntas? Llame o envíe un texto al (312) 975-5557."}</p>
    <p>Karen, Dello Investments</p>
  </div>`;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: [to],
        reply_to: "connect@delloinvestments.com",
        subject,
        html,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) console.error("Seller link email failed:", await res.text());
    return res.ok;
  } catch (error) {
    console.error("Seller link email failed:", error);
    return false;
  }
}
