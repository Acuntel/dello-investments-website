"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import type { SiteDict } from "@/lib/content/types";
import { PhotoSection, Step2Form } from "@/components/ui/Step2";

// The page behind the "add photos later" email link (/contact/photos/?k=...).
// The key in the link is the seller's only way in: signed, tied to one lead,
// and dead after 7 days. Photos attach to that same lead. If they skipped the
// Step 2 questions the first time, the questions show here too.

type State =
  | { kind: "loading" }
  | { kind: "expired" }
  | { kind: "ready"; token: string; leadId: string; done: boolean; count: number }
  | { kind: "finished" };

function leadIdOf(token: string): string {
  try {
    const body = token.split(".")[0].replace(/-/g, "+").replace(/_/g, "/");
    return (JSON.parse(atob(body)) as { id: string }).id;
  } catch {
    return "";
  }
}

export default function AddPhotosPage({ t, lang }: { t: SiteDict["step2"]; lang: string }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [count, setCount] = useState(0);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    const token = new URLSearchParams(location.search).get("k") || "";
    const leadId = leadIdOf(token);
    if (!token || !leadId) {
      setState({ kind: "expired" });
      return;
    }
    fetch("/api/contact/step2", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "status", token, lang }),
    })
      .then(async (r) => {
        if (!r.ok) throw new Error("expired");
        const d = (await r.json()) as { done: boolean; photoCount: number };
        setCount(d.photoCount);
        setState({ kind: "ready", token, leadId, done: d.done, count: d.photoCount });
      })
      .catch(() => setState({ kind: "expired" }));
  }, [lang]);

  async function finish(token: string) {
    setSending(true);
    setError(false);
    try {
      const r = await fetch("/api/contact/step2", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "photos-done", token, lang }),
      });
      if (!r.ok) throw new Error("failed");
      setState({ kind: "finished" });
    } catch {
      setError(true);
    } finally {
      setSending(false);
    }
  }

  let body: React.ReactNode;
  if (state.kind === "loading") {
    body = (
      <p className="flex items-center justify-center gap-2 text-muted">
        <Loader2 className="h-4 w-4 animate-spin" />
      </p>
    );
  } else if (state.kind === "expired") {
    body = <p className="text-center text-ink">{t.laterExpired}</p>;
  } else if (state.kind === "finished") {
    body = (
      <div className="text-center">
        <CheckCircle2 className="mx-auto mb-4 h-12 w-12 text-mist" />
        <h2 className="mb-2 text-2xl">{t.laterDoneTitle}</h2>
        <p className="text-ink">{t.laterDoneBody}</p>
      </div>
    );
  } else if (!state.done) {
    body = (
      <Step2Form
        t={t}
        token={state.token}
        leadId={state.leadId}
        lang={lang}
        startCount={state.count}
        hasEmail={false}
        onDone={() => setState({ kind: "finished" })}
      />
    );
  } else {
    body = (
      <div className="flex flex-col gap-6">
        <PhotoSection
          t={t}
          token={state.token}
          leadId={state.leadId}
          lang={lang}
          startCount={state.count}
          onBusy={setBusy}
          onCount={setCount}
          onText={() => {}}
          showVideoCall={false}
        />
        {error && (
          <p role="alert" className="text-sm text-red-600">
            {t.sendFailed}
          </p>
        )}
        <button
          type="button"
          disabled={busy || sending || count <= state.count}
          onClick={() => finish(state.token)}
          className="btn-mist w-full disabled:opacity-60 sm:w-auto sm:self-start"
        >
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : null} {t.submit}
        </button>
      </div>
    );
  }

  return (
    <>
      <section className="bg-navy pb-24 pt-40">
        <div className="container-custom">
          <h1 className="max-w-2xl text-4xl !text-white sm:text-5xl">{t.laterTitle}</h1>
          <p className="mt-5 max-w-xl text-white/70">{t.laterBody}</p>
        </div>
      </section>
      <section className="container-custom relative z-10 -mt-12 pb-24">
        <div className="max-w-2xl rounded-2xl bg-white p-6 shadow-lift sm:p-10">{body}</div>
      </section>
    </>
  );
}
