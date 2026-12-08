import "./blobToken";
import { get, list, put } from "@vercel/blob";
import type { Lead } from "./types";

// Every enquiry is written as its OWN blob rather than appended to a shared
// array. Two people submitting the form in the same second would race a
// read-modify-write and one lead would vanish; separate keys cannot race.
//
// The timestamp lives in the pathname, so counting leads for the dashboard is
// a single list() with no downloads at all. Only the Leads tab fetches bodies.
//
// These blobs hold a seller's name, phone number and home address, so the store
// is PRIVATE and every read is authenticated with the read-write token. Nothing
// here is ever reachable from a public URL.
const LEAD_PREFIX = "leads/";

function configured(): boolean {
  return !!process.env.BLOB_READ_WRITE_TOKEN;
}

function key(at: Date, source: Lead["source"], id: string): string {
  const stamp = at.toISOString().replace(/[:.]/g, "-");
  return `${LEAD_PREFIX}${stamp}__${source}__${id}.json`;
}

// The storage path of an existing lead, rebuilt from its own fields.
export function leadPath(lead: Pick<Lead, "at" | "source" | "id">): string {
  return key(new Date(lead.at), lead.source, lead.id);
}

// Photos live under leads/photos/{leadId}/ (Step 2). Lead bodies are the
// .json files directly under leads/, so everything else is skipped here.
const isLeadBody = (pathname: string) =>
  /^leads\/[^/]+\.json$/.test(pathname);
export const photoPrefix = (id: string) => `${LEAD_PREFIX}photos/${id}/`;

function parseAt(pathname: string): number {
  const raw = pathname.slice(LEAD_PREFIX.length).split("__")[0] ?? "";
  // "2026-07-27T14-05-09-123Z" back to a parseable ISO string.
  const iso = raw.replace(
    /^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z$/,
    "$1T$2:$3:$4.$5Z",
  );
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}

const clip = (v: unknown, max: number): string =>
  typeof v === "string" ? v.slice(0, max) : "";

// Records an enquiry. Best effort by design: this runs inside the contact and
// chat routes, and a storage hiccup must never turn into a failed submission
// for someone trying to sell their house. Returns the cleaned-up lead either
// way, so the route can pass the same record on to the CRM.
export async function recordLead(
  input: Partial<Lead> & { source: Lead["source"] },
): Promise<Lead> {
  const at = new Date();
  const id = Math.random().toString(36).slice(2, 8);
  const lead: Lead = {
    id,
    at: at.toISOString(),
    source: input.source,
    name: clip(input.name, 200),
    phone: clip(input.phone, 50),
    email: clip(input.email, 200),
    address: clip(input.address, 300),
    message: clip(input.message, 5000),
    landingPage: clip(input.landingPage, 500),
    submitPage: clip(input.submitPage, 500),
    referrer: clip(input.referrer, 500),
    ...(input.tag === "commercial" && {
      tag: "commercial" as const,
      propertyType: clip(input.propertyType, 100),
      occupancy: clip(input.occupancy, 100),
      loanDue: clip(input.loanDue, 100),
    }),
  };
  if (!configured()) return lead;
  try {
    await put(key(at, input.source, id), JSON.stringify(lead), {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "application/json",
      cacheControlMaxAge: 0,
    });
  } catch {
    // swallow: a lost dashboard row is survivable, a 500 on the form is not
  }
  return lead;
}

async function allLeadBlobs(): Promise<{ pathname: string; at: number }[]> {
  if (!configured()) return [];
  const blobs = await listAll(LEAD_PREFIX);
  return blobs
    .filter((b) => isLeadBody(b.pathname))
    .map((b) => ({ pathname: b.pathname, at: parseAt(b.pathname) }))
    .sort((a, b) => b.at - a.at);
}

// Counts only, from pathnames. No blob bodies are downloaded.
export async function leadCounts(
  windows: { from: number; to: number }[],
): Promise<number[]> {
  const blobs = await allLeadBlobs();
  return windows.map(
    (w) => blobs.filter((b) => b.at >= w.from && b.at <= w.to).length,
  );
}

export async function recentLeads(limit = 50): Promise<Lead[]> {
  const blobs = await allLeadBlobs();
  const picked = blobs.slice(0, limit);
  const rows = await Promise.all(
    picked.map(async (b) => {
      try {
        const res = await get(b.pathname, { access: "private" });
        if (!res?.stream) return null;
        return (await new Response(res.stream).json()) as Lead;
      } catch {
        return null;
      }
    }),
  );
  return rows.filter((r): r is Lead => !!r);
}

// list() pages at 1,000. Photos share the leads/ prefix, so follow the cursor.
async function listAll(prefix: string) {
  const out: { pathname: string; size: number; uploadedAt: Date }[] = [];
  let cursor: string | undefined;
  do {
    const page = await list({ prefix, cursor, limit: 1000 });
    out.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return out;
}

export async function getLead(path: string): Promise<Lead | null> {
  if (!configured()) return null;
  try {
    const res = await get(path, { access: "private", useCache: false });
    if (!res?.stream) return null;
    return (await new Response(res.stream).json()) as Lead;
  } catch {
    return null;
  }
}

export async function saveLead(path: string, lead: Lead): Promise<boolean> {
  if (!configured()) return false;
  try {
    await put(path, JSON.stringify(lead), {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "application/json",
      cacheControlMaxAge: 0,
    });
    return true;
  } catch {
    return false;
  }
}

export type Photo = { pathname: string; size: number; uploadedAt: string };

export async function leadPhotos(id: string): Promise<Photo[]> {
  if (!configured()) return [];
  const blobs = await listAll(photoPrefix(id));
  return blobs
    .map((b) => ({
      pathname: b.pathname,
      size: b.size,
      uploadedAt: new Date(b.uploadedAt).toISOString(),
    }))
    .sort((a, b) => a.uploadedAt.localeCompare(b.uploadedAt));
}

// Funnel tracking for the dashboard: one empty marker per lead per stage, so
// the counts are a single list() each with no downloads. Stages:
// offered (Step 1 done, Step 2 invite shown), started, done, photos.
export const FUNNEL_STAGES = ["offered", "started", "done", "photos"] as const;
export type FunnelStage = (typeof FUNNEL_STAGES)[number];
const FUNNEL_PREFIX = "funnel/";

export async function markFunnel(stage: FunnelStage, id: string): Promise<void> {
  if (!configured()) return;
  try {
    await put(`${FUNNEL_PREFIX}${stage}/${id}`, "1", {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "text/plain",
    });
  } catch {
    // best effort: a missed count never blocks a seller
  }
}

export async function funnelCounts(
  since: number,
): Promise<Record<FunnelStage, number>> {
  const out = { offered: 0, started: 0, done: 0, photos: 0 };
  if (!configured()) return out;
  const blobs = await listAll(FUNNEL_PREFIX);
  for (const b of blobs) {
    const stage = b.pathname.slice(FUNNEL_PREFIX.length).split("/")[0];
    if (stage in out && new Date(b.uploadedAt).getTime() >= since)
      out[stage as FunnelStage]++;
  }
  return out;
}
