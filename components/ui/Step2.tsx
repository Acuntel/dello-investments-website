"use client";

import { useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import type { SiteDict } from "@/lib/content/types";
import { CONTACT } from "@/lib/constants";
import { STEP2_OPTIONS, type Step2Choice } from "@/lib/step2Options";
import { countEvent } from "@/lib/leadTracking";
import PhotoUploader from "./PhotoUploader";

// Step 2 of the cash-offer form, shown inside the Step 1 thank-you box. The
// lead is already saved by Step 1, so everything here is optional: "No
// thanks" leaves a normal lead, and nothing a seller does here can lose it.

type Answers = Partial<Record<Step2Choice, string>> & {
  beds?: string;
  baths?: string;
  notes?: string;
};

async function call(action: string, token: string, lang: string, extra: object = {}) {
  const res = await fetch("/api/contact/step2", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, token, lang, company: "", ...extra }),
  });
  return res;
}

function Chips({
  label,
  field,
  labels,
  value,
  onPick,
}: {
  label: string;
  field: Step2Choice;
  labels: string[];
  value?: string;
  onPick: (v: string) => void;
}) {
  const values = STEP2_OPTIONS[field];
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-semibold text-navy">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {values.map((v, i) => {
          const on = value === v;
          return (
            <button
              key={v}
              type="button"
              aria-pressed={on}
              onClick={() => onPick(on ? "" : v)}
              className={`min-h-[44px] rounded-full border-2 px-4 py-2 text-sm font-semibold transition-colors ${
                on ? "border-navy bg-navy text-white" : "border-mist bg-white text-navy hover:border-navy"
              }`}
            >
              {labels[i] ?? v}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function SendLinkButton({
  t,
  token,
  lang,
}: {
  t: SiteDict["step2"];
  token: string;
  lang: string;
}) {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  if (state === "sent") return <p className="text-sm font-semibold text-navy">{t.linkSent}</p>;
  if (state === "failed") return <p className="text-sm text-red-600">{t.linkFailed}</p>;
  return (
    <button
      type="button"
      disabled={state === "sending"}
      onClick={async () => {
        setState("sending");
        try {
          const res = await call("send-link", token, lang);
          setState(res.ok ? "sent" : "failed");
          if (res.ok) countEvent("step2-link-sent");
        } catch {
          setState("failed");
        }
      }}
      className="text-sm font-semibold text-mist-ink underline underline-offset-4 hover:text-navy disabled:opacity-60"
    >
      {state === "sending" ? <Loader2 className="inline h-4 w-4 animate-spin" /> : null} {t.sendLink}
    </button>
  );
}

// The questions plus photos. Shared by the thank-you box and the "add photos
// later" page (where it shows only if the seller skipped Step 2 at first).
export function Step2Form({
  t,
  token,
  leadId,
  lang,
  startCount = 0,
  hasEmail,
  onDone,
}: {
  t: SiteDict["step2"];
  token: string;
  leadId: string;
  lang: string;
  startCount?: number;
  hasEmail: boolean;
  onDone: () => void;
}) {
  const [a, setA] = useState<Answers>({});
  const [videoCall, setVideoCall] = useState(false);
  const [mayText, setMayText] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [status, setStatus] = useState<"idle" | "sending" | "error">("idle");
  const set = (k: keyof Answers) => (v: string) => setA((p) => ({ ...p, [k]: v }));
  const inputCls =
    "w-full rounded-lg border border-mist bg-white px-4 py-3 text-base outline-none transition-colors focus:border-navy";

  async function submit() {
    setStatus("sending");
    try {
      const res = await call("submit", token, lang, { ...a, videoCall, mayText });
      if (!res.ok) throw new Error("failed");
      countEvent("step2-submit");
      onDone();
    } catch {
      setStatus("error");
    }
  }

  return (
    <div className="flex flex-col gap-6 text-left">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-mist-ink">{t.progress}</p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-mist-faint">
          <div className="h-full w-full rounded-full bg-mist" />
        </div>
        <h3 className="mt-4 text-2xl">{t.title}</h3>
      </div>

      <Chips label={t.qType} field="propertyType" labels={t.types} value={a.propertyType} onPick={set("propertyType")} />

      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-navy">{t.qBedsBaths}</legend>
        <div className="grid max-w-xs grid-cols-2 gap-3">
          <label className="text-xs text-muted">
            {t.beds}
            <input inputMode="numeric" maxLength={3} value={a.beds ?? ""} onChange={(e) => set("beds")(e.target.value)} className={`${inputCls} mt-1`} />
          </label>
          <label className="text-xs text-muted">
            {t.baths}
            <input inputMode="decimal" maxLength={4} value={a.baths ?? ""} onChange={(e) => set("baths")(e.target.value)} className={`${inputCls} mt-1`} />
          </label>
        </div>
      </fieldset>

      <Chips label={t.qCondition} field="condition" labels={t.conditions} value={a.condition} onPick={set("condition")} />
      <Chips label={t.qOccupancy} field="occupancy" labels={t.occupancies} value={a.occupancy} onPick={set("occupancy")} />
      <Chips label={t.qListed} field="listed" labels={t.yesNo} value={a.listed} onPick={set("listed")} />
      <Chips label={t.qWholesaler} field="wholesaler" labels={t.yesNo} value={a.wholesaler} onPick={set("wholesaler")} />
      <Chips label={t.qBasement} field="basement" labels={t.basements} value={a.basement} onPick={set("basement")} />
      <Chips label={t.qTimeline} field="timeline" labels={t.timelines} value={a.timeline} onPick={set("timeline")} />
      <Chips label={t.qBestTime} field="bestTime" labels={t.bestTimes} value={a.bestTime} onPick={set("bestTime")} />

      <label className="text-sm font-semibold text-navy">
        {t.qNotes}
        <textarea
          rows={3}
          maxLength={3000}
          value={a.notes ?? ""}
          onChange={(e) => set("notes")(e.target.value)}
          placeholder={t.notesPlaceholder}
          className={`${inputCls} mt-2 resize-y font-normal`}
        />
      </label>

      <PhotoSection
        t={t}
        token={token}
        leadId={leadId}
        lang={lang}
        startCount={startCount}
        onBusy={setUploading}
        onText={() => setMayText(true)}
        videoCall={videoCall}
        onVideoCall={setVideoCall}
        hasEmail={hasEmail}
      />

      {status === "error" && (
        <p role="alert" className="text-sm text-red-600">
          {t.sendFailed}
        </p>
      )}
      <button
        type="button"
        disabled={status === "sending" || uploading}
        onClick={submit}
        className="btn-mist w-full disabled:opacity-60 sm:w-auto sm:self-start"
      >
        {status === "sending" ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" /> {t.submitting}
          </>
        ) : uploading ? (
          t.uploading
        ) : (
          t.submit
        )}
      </button>
    </div>
  );
}

export function PhotoSection({
  t,
  token,
  leadId,
  lang,
  startCount,
  onBusy,
  onCount,
  onText,
  videoCall,
  onVideoCall,
  showVideoCall = true,
  hasEmail = false,
}: {
  t: SiteDict["step2"];
  token: string;
  leadId: string;
  lang: string;
  startCount: number;
  onBusy: (b: boolean) => void;
  onCount?: (n: number) => void;
  onText: () => void;
  videoCall?: boolean;
  onVideoCall?: (v: boolean) => void;
  showVideoCall?: boolean;
  hasEmail?: boolean;
}) {
  return (
    <section className="flex flex-col gap-4 rounded-xl bg-mist-light p-5">
      <h4 className="font-heading text-lg text-navy">{t.photosTitle}</h4>
      <p className="text-sm font-semibold text-navy">{t.dontClean}</p>
      <div className="text-sm text-ink">
        <p className="font-semibold">{t.helpfulLabel}</p>
        <p className="mt-1 text-muted">{t.helpful}</p>
      </div>
      <p className="text-sm text-ink">{t.phoneFine}</p>
      <PhotoUploader
        t={t}
        token={token}
        leadId={leadId}
        startCount={startCount}
        onCount={(n) => onCount?.(n)}
        onBusy={onBusy}
      />
      <p className="text-sm text-ink">
        <span className="font-semibold">{t.textLabel}</span>{" "}
        <a href={CONTACT.smsHref} onClick={onText} className="font-semibold text-mist-ink underline underline-offset-4">
          {t.textBody}
        </a>
      </p>
      {showVideoCall && hasEmail && (
        <p className="text-sm text-ink">
          <span className="font-semibold">{t.notThere}</span>{" "}
          <SendLinkButton t={t} token={token} lang={lang} />
        </p>
      )}
      {showVideoCall && (
        <>
          <label className="flex items-start gap-3 text-sm text-ink">
            <input
              type="checkbox"
              checked={!!videoCall}
              onChange={(e) => onVideoCall?.(e.target.checked)}
              className="mt-0.5 h-5 w-5 shrink-0 accent-navy"
            />
            <span>{t.videoCall}</span>
          </label>
          <p className="text-sm text-muted">{t.noPhotosOk}</p>
        </>
      )}
    </section>
  );
}

// The thank-you box after Step 1: thanks, then the Step 2 invite.
export default function Step2({
  c,
  t,
  token,
  leadId,
  hasEmail,
  lang,
}: {
  c: SiteDict["contactPage"];
  t: SiteDict["step2"];
  token: string | null;
  leadId: string | null;
  hasEmail: boolean;
  lang: string;
}) {
  const [stage, setStage] = useState<"invite" | "form" | "done" | "nothanks">("invite");

  const thanks = (
    <div className="text-center">
      <CheckCircle2 className="mx-auto mb-4 h-12 w-12 text-mist" />
      <h3 className="mb-2 text-2xl">{c.successTitle}</h3>
      <p className="text-muted">{c.successBody}</p>
    </div>
  );

  if (!token || !leadId) {
    return <div className="rounded-2xl bg-white p-10 shadow-card">{thanks}</div>;
  }

  if (stage === "done") {
    return (
      <div className="rounded-2xl bg-white p-8 text-center shadow-card sm:p-10">
        <CheckCircle2 className="mx-auto mb-4 h-12 w-12 text-mist" />
        <h3 className="mb-3 text-2xl">{t.doneTitle}</h3>
        <p className="text-ink">{t.doneBody1}</p>
        <p className="mt-3 text-sm text-muted">{t.doneBody2}</p>
      </div>
    );
  }

  if (stage === "nothanks") {
    return (
      <div className="rounded-2xl bg-white p-10 text-center shadow-card">
        <CheckCircle2 className="mx-auto mb-4 h-12 w-12 text-mist" />
        <h3 className="mb-2 text-2xl">{c.successTitle}</h3>
        <p className="text-muted">{t.noThanksBody}</p>
      </div>
    );
  }

  if (stage === "form") {
    return (
      <div className="rounded-2xl bg-white p-6 shadow-card sm:p-8">
        <Step2Form t={t} token={token} leadId={leadId} lang={lang} hasEmail={hasEmail} onDone={() => setStage("done")} />
      </div>
    );
  }

  return (
    <div className="rounded-2xl bg-white p-8 shadow-card sm:p-10">
      {thanks}
      <div className="mt-8 border-t border-mist pt-8 text-center">
        <h4 className="font-heading text-xl text-navy">{t.inviteTitle}</h4>
        <p className="mx-auto mt-2 max-w-md text-ink">{t.inviteBody}</p>
        <div className="mt-6 flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={() => {
              setStage("form");
              countEvent("step2-start");
              call("start", token, lang).catch(() => {});
            }}
            className="btn-mist w-full sm:w-auto"
          >
            {t.inviteYes}
          </button>
          <button
            type="button"
            onClick={() => setStage("nothanks")}
            className="text-sm italic text-muted underline underline-offset-4 hover:text-navy"
          >
            {t.inviteNo}
          </button>
        </div>
        {hasEmail && (
          <p className="mt-6 text-sm text-ink">
            <span className="italic">{t.notThere}</span> <SendLinkButton t={t} token={token} lang={lang} />
          </p>
        )}
      </div>
    </div>
  );
}
