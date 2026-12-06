// Keeps the content and lead store reachable while the site changes hands.
//
// BLOB_READ_WRITE_TOKEN is added by connecting the dello-content Blob store to
// the Vercel project. If that connection is ever dropped (for example when the
// project moves to another Vercel team before the store does), the variable
// disappears, and without it admin edits fall back to the built-in defaults
// and new leads are not saved. BLOB_TOKEN_FALLBACK is an ordinary project
// variable holding the same token, used only when the connected one is
// missing. Once the store is connected to the project in its final team, this
// variable can be deleted.
if (!process.env.BLOB_READ_WRITE_TOKEN && process.env.BLOB_TOKEN_FALLBACK) {
  process.env.BLOB_READ_WRITE_TOKEN = process.env.BLOB_TOKEN_FALLBACK;
}

export {};
