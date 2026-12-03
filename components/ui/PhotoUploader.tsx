"use client";

import { useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import { Camera, CheckCircle2, Loader2 } from "lucide-react";
import type { SiteDict } from "@/lib/content/types";
import { MAX_PHOTOS, MAX_PHOTO_BYTES } from "@/lib/step2Options";

// Uploads straight from the seller's phone to the PRIVATE Blob store, one at a
// time, into this lead's own folder. /api/contact/upload only hands out the
// pass. Nothing is shown back from storage: the seller sees a count, never a
// link, because there is no public link.

const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
};

function typeOf(file: File): string | null {
  if (EXT[file.type]) return file.type;
  // Some phones hand over HEIC with no type at all; go by the name.
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "heic" || ext === "heif") return `image/${ext}`;
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "png" || ext === "webp") return `image/${ext}`;
  return null;
}

export default function PhotoUploader({
  t,
  token,
  leadId,
  startCount = 0,
  onCount,
  onBusy,
}: {
  t: SiteDict["step2"];
  token: string;
  leadId: string;
  startCount?: number;
  onCount: (n: number) => void;
  onBusy: (busy: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [count, setCount] = useState(startCount);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  async function pick(files: FileList | null) {
    if (!files?.length) return;
    setNote("");
    let n = count;
    const room = MAX_PHOTOS - n;
    const list = Array.from(files);
    if (list.length > room) setNote(t.tooMany);
    setBusy(true);
    onBusy(true);
    for (const file of list.slice(0, room)) {
      const type = typeOf(file);
      if (!type || file.size > MAX_PHOTO_BYTES) {
        setNote(t.badFile);
        continue;
      }
      try {
        await upload(`leads/photos/${leadId}/photo.${EXT[type]}`, file, {
          access: "private",
          contentType: type,
          handleUploadUrl: "/api/contact/upload",
          clientPayload: token,
        });
        n += 1;
        setCount(n);
        onCount(n);
      } catch {
        setNote(t.uploadFailed);
      }
    }
    setBusy(false);
    onBusy(false);
    if (input.current) input.current.value = "";
  }

  return (
    <div>
      <input
        ref={input}
        type="file"
        accept="image/*,.heic,.heif"
        multiple
        className="sr-only"
        aria-label={t.upload}
        onChange={(e) => pick(e.target.files)}
      />
      <button
        type="button"
        disabled={busy || count >= MAX_PHOTOS}
        onClick={() => input.current?.click()}
        className="btn-mist w-full disabled:opacity-60 sm:w-auto"
      >
        {busy ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" /> {t.uploading}
          </>
        ) : (
          <>
            <Camera className="h-4 w-4" /> {t.upload}
          </>
        )}
      </button>
      {count > 0 && (
        <p className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-navy" aria-live="polite">
          <CheckCircle2 className="h-4 w-4 text-mist-ink" />
          {t.photoCount.replace("{n}", String(count))}
        </p>
      )}
      {note && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {note}
        </p>
      )}
    </div>
  );
}
