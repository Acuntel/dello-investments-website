"use client";

import { useState } from "react";
import { ImageIcon, Loader2 } from "lucide-react";

type Photo = { url: string; name: string; size: number; at: string; heic: boolean };

// The Step 2 photos on one lead. Fetched only when Karen taps the button,
// as links that stop working after 10 minutes. HEIC (iPhone) photos show in
// Safari; other browsers get an "open" tile instead of a broken image.
export default function LeadPhotos({ passcode, leadId, count }: { passcode: string; leadId: string; count: number }) {
  const [photos, setPhotos] = useState<Photo[] | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [broken, setBroken] = useState<Record<string, boolean>>({});

  async function load() {
    setState("loading");
    try {
      const r = await fetch("/api/admin/photos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode, leadId }),
      });
      if (!r.ok) throw new Error("failed");
      setPhotos(((await r.json()) as { photos: Photo[] }).photos);
      setState("idle");
    } catch {
      setState("error");
    }
  }

  if (!photos) {
    return (
      <div className="mt-3">
        <button
          type="button"
          onClick={load}
          disabled={state === "loading"}
          className="inline-flex items-center gap-2 rounded-full border border-mist bg-white px-4 py-2 text-sm font-semibold text-navy hover:text-mist-ink disabled:opacity-60"
        >
          {state === "loading" ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageIcon className="h-4 w-4" />}
          View {count} {count === 1 ? "photo" : "photos"}
        </button>
        {state === "error" ? (
          <p className="mt-2 text-sm text-mist-ink">The photos could not be fetched. Try again in a moment.</p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="mt-3">
      <p className="text-xs text-muted">
        {photos.length} {photos.length === 1 ? "photo" : "photos"} · links expire in 10 minutes, tap again to refresh
      </p>
      <ul className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {photos.map((p) => (
          <li key={p.name}>
            <a href={p.url} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-lg bg-mist-faint">
              {broken[p.name] ? (
                <span className="flex aspect-square items-center justify-center p-2 text-center text-xs text-navy">
                  {p.heic ? "iPhone photo (HEIC): tap to open" : "Tap to open"}
                </span>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={p.url}
                  alt={`Seller photo ${p.name}`}
                  loading="lazy"
                  onError={() => setBroken((b) => ({ ...b, [p.name]: true }))}
                  className="aspect-square w-full object-cover"
                />
              )}
            </a>
          </li>
        ))}
      </ul>
      <button type="button" onClick={load} className="mt-2 text-xs font-semibold text-mist-ink underline">
        Refresh links
      </button>
    </div>
  );
}
