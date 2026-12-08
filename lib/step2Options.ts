// The Step 2 answers, in the exact English words stored on the lead and shown
// in the email and /admin. The Spanish form shows its own labels at the same
// position in each list (lib/content/es.ts step2), and sends these values, so
// every lead reads the same no matter which language the seller used.
export const STEP2_OPTIONS = {
  propertyType: ["House", "2-flat", "3-flat", "4-flat", "5+ units", "Other"],
  condition: ["Move-in ready", "Needs some work", "Needs a lot of work", "Not livable"],
  occupancy: ["You", "Tenants", "Family", "Nobody (vacant)", "Other or unknown occupant"],
  listed: ["Yes", "No"],
  wholesaler: ["Yes", "No"],
  basement: ["Finished", "Unfinished", "None"],
  timeline: ["As soon as possible", "30 days", "60 to 90 days", "Just looking at options"],
  bestTime: ["Morning", "Afternoon", "Evening", "Anytime"],
} as const;

export type Step2Choice = keyof typeof STEP2_OPTIONS;

export const MAX_PHOTOS = 15;
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const PHOTO_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
];
