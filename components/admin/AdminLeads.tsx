"use client";

import { useEffect, useState } from "react";
import { Download, Loader2, MessageSquare, FileText } from "lucide-react";
import type { Lead } from "@/lib/admin/types";
import LeadPhotos from "./LeadPhotos";

function when(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

// Excel treats a leading =, +, - or @ as a formula, so a pasted cell could run
// on open. Prefixing with an apostrophe keeps the value text.
function csvCell(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

// The outside site that sent the visitor. Falls back to the utm_source tag
// (ChatGPT adds utm_source=chatgpt.com) when the browser hid the referrer.
function cameFrom(lead: Lead): string {
  try {
    if (lead.referrer)
      return new URL(lead.referrer).hostname.replace(/^www\./, "");
  } catch {
    // unparseable: fall through
  }
  const query = (lead.landingPage ?? "").split("?")[1] ?? "";
  return new URLSearchParams(query).get("utm_source") || "Direct or unknown";
}

function downloadCsv(leads: Lead[]) {
  const header = [
    "Date",
    "Source",
    "Tag",
    "Property type",
    "How full",
    "Loan due",
    "Name",
    "Phone",
    "Email",
    "Property",
    "Message",
    "Came from",
    "First page",
    "Sent from",
    "Referrer",
    "Step 2",
    "Type",
    "Beds",
    "Baths",
    "Condition",
    "Who lives there",
    "Listed with agent",
    "Wholesaler",
    "Basement",
    "Timeline",
    "Best time",
    "Anything to know",
    "Video call",
    "May text photos",
    "Photos",
  ];
  const rows = leads.map((l) =>
    [
      l.at,
      l.source,
      l.tag,
      l.propertyType,
      l.occupancy,
      l.loanDue,
      l.name,
      l.phone,
      l.email,
      l.address,
      l.message,
      l.landingPage || l.referrer ? cameFrom(l) : "",
      l.landingPage,
      l.submitPage,
      l.referrer,
      l.step2?.doneAt ? "Done" : l.step2?.startedAt ? "Started" : "",
      l.step2?.propertyType,
      l.step2?.beds,
      l.step2?.baths,
      l.step2?.condition,
      l.step2?.occupancy,
      l.step2?.listed,
      l.step2?.wholesaler,
      l.step2?.basement,
      l.step2?.timeline,
      l.step2?.bestTime,
      l.step2?.notes,
      l.step2?.videoCall ? "Yes" : "",
      l.step2?.mayText ? "Yes" : "",
      l.step2?.photoCount ?? "",
    ]
      .map((v) => csvCell(String(v ?? "")))
      .join(","),
  );
  const blob = new Blob([[header.join(","), ...rows].join("\n")], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `dello-enquiries-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function AdminLeads({ passcode }: { passcode: string }) {
  const [leads, setLeads] = useState<Lead[] | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  // The Step 2 email's button opens /admin/?lead=ID: jump to that lead.
  const [focus, setFocus] = useState("");
  useEffect(() => {
    setFocus(new URLSearchParams(location.search).get("lead") ?? "");
  }, []);
  useEffect(() => {
    if (state === "ready" && focus) {
      document.getElementById(`lead-${focus}`)?.scrollIntoView({ block: "center" });
    }
  }, [state, focus]);

  useEffect(() => {
    fetch("/api/admin/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ passcode }),
    })
      .then(async (r) => {
        if (!r.ok) throw new Error("failed");
        const data = (await r.json()) as { leads: Lead[] };
        setLeads(data.leads ?? []);
        setState("ready");
      })
      .catch(() => setState("error"));
  }, [passcode]);

  if (state === "loading") {
    return (
      <p className="flex items-center gap-2 text-sm text-muted">
        <Loader2 className="h-4 w-4 animate-spin" /> Fetching your enquiries...
      </p>
    );
  }
  if (state === "error" || !leads) {
    return (
      <p className="max-w-xl text-sm leading-relaxed text-muted">
        Your enquiries could not be fetched just now. Try this tab again in a
        moment.
      </p>
    );
  }
  if (leads.length === 0) {
    return (
      <p className="max-w-xl text-sm leading-relaxed text-muted">
        No enquiries yet. Everything sent through the cash-offer form or the
        chat window lands here, newest first, and still goes to your inbox as
        well.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-muted">
          {leads.length} most recent{" "}
          {leads.length === 1 ? "enquiry" : "enquiries"}
        </p>
        <button
          type="button"
          onClick={() => downloadCsv(leads)}
          className="inline-flex items-center gap-2 rounded-full border border-mist bg-white px-5 py-2.5 text-sm font-semibold text-navy transition-colors duration-200 hover:border-mist hover:text-mist-ink"
        >
          <Download className="h-4 w-4" /> Download as a spreadsheet
        </button>
      </div>

      <ul className="flex flex-col gap-4">
        {leads.map((lead) => (
          <li
            key={lead.id}
            id={`lead-${lead.id}`}
            className={`rounded-2xl bg-white p-5 shadow-card sm:p-6 ${focus === lead.id ? "ring-2 ring-navy" : ""}`}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h3 className="font-heading text-lg text-navy">
                {lead.name || "No name given"}
              </h3>
              <span className="flex items-center gap-1.5 text-xs text-muted">
                {lead.source === "chat" ? (
                  <MessageSquare className="h-3.5 w-3.5" />
                ) : (
                  <FileText className="h-3.5 w-3.5" />
                )}
                {lead.source === "chat"
                  ? "Chat"
                  : lead.tag === "commercial"
                    ? "Commercial form"
                    : "Cash offer form"}{" "}
                ·{" "}
                {when(lead.at)}
              </span>
            </div>
            <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1.5 text-sm">
              {lead.phone ? (
                <a
                  href={`tel:${lead.phone.replace(/[^\d+]/g, "")}`}
                  className="font-semibold text-navy hover:text-mist-ink"
                >
                  {lead.phone}
                </a>
              ) : null}
              {lead.email ? (
                <a
                  href={`mailto:${lead.email}`}
                  className="text-ink hover:text-mist-ink"
                >
                  {lead.email}
                </a>
              ) : null}
            </div>
            {lead.address ? (
              <p className="mt-2 text-sm text-ink">{lead.address}</p>
            ) : null}
            {lead.tag === "commercial" ? (
              <p className="mt-1 text-sm text-ink">
                {lead.propertyType || "Type not given"} · About{" "}
                {lead.occupancy || "?"} full · Loan due:{" "}
                {lead.loanDue || "not given"}
              </p>
            ) : null}
            {lead.landingPage || lead.referrer ? (
              <p className="mt-2 text-xs text-muted">
                Came from {cameFrom(lead)} · First page{" "}
                {lead.landingPage || "unknown"} · Sent from{" "}
                {lead.submitPage || "unknown"}
              </p>
            ) : null}
            {lead.message ? (
              <p className="mt-3 whitespace-pre-wrap border-l-2 border-mist pl-4 text-sm leading-relaxed text-muted">
                {lead.message}
              </p>
            ) : null}
            <Step2Block lead={lead} passcode={passcode} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Step2Block({ lead, passcode }: { lead: Lead; passcode: string }) {
  const s = lead.step2;
  if (!s?.startedAt && !s?.doneAt && !s?.laterLinkSentAt) return null;
  const flags = [
    s.listed === "Yes" && "⚠️ Listed with an agent",
    s.wholesaler === "Yes" && "⚠️ Wholesaler",
    s.occupancy === "Tenants" && "Tenant-occupied",
    s.occupancy === "Other or unknown occupant" && "⚠️ Unknown occupant",
    s.timeline === "As soon as possible" && "Wants to sell ASAP",
    s.videoCall && "📹 Wants a video call",
    s.mayText && "📱 May text photos",
  ].filter(Boolean) as string[];
  const facts: [string, string | undefined][] = [
    ["Type", s.propertyType],
    ["Beds / baths", s.beds || s.baths ? `${s.beds || "?"} / ${s.baths || "?"}` : undefined],
    ["Condition", s.condition],
    ["Who lives there", s.occupancy],
    ["Listed with an agent", s.listed],
    ["Wholesaler", s.wholesaler],
    ["Basement", s.basement],
    ["Timeline", s.timeline],
    ["Best time to call", s.bestTime],
  ];
  const n = s.photoCount ?? 0;
  return (
    <div className="mt-4 rounded-xl bg-mist-light p-4">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-mist-ink">
        Step 2 {s.doneAt ? `done ${when(s.doneAt)}` : "started, not finished"}
        {s.photosLaterAt ? ` · photos added later ${when(s.photosLaterAt)}` : ""}
        {s.laterLinkSentAt ? ` · photo link emailed ${when(s.laterLinkSentAt)}` : ""}
      </p>
      {flags.length ? <p className="mt-2 text-sm font-semibold text-navy">{flags.join(" · ")}</p> : null}
      {s.doneAt ? (
        <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
          {facts.map(([k, v]) => (
            <div key={k} className="flex gap-2">
              <dt className="text-muted">{k}:</dt>
              <dd className="text-ink">{v || "Not given"}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {s.notes ? (
        <p className="mt-2 whitespace-pre-wrap text-sm text-ink">
          <span className="text-muted">Anything to know: </span>
          {s.notes}
        </p>
      ) : null}
      {n > 0 ? (
        <LeadPhotos passcode={passcode} leadId={lead.id} count={n} />
      ) : s.doneAt ? (
        <p className="mt-2 text-sm text-muted">No photos uploaded.</p>
      ) : null}
    </div>
  );
}
