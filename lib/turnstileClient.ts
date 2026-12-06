// Browser side of Cloudflare Turnstile, shared by the chat widget and both
// lead forms. With no NEXT_PUBLIC_TURNSTILE_SITE_KEY set, everything here is a
// no-op and the site behaves exactly as it does without Turnstile.
//
// Each token is single use, so callers ask for a fresh one per submission.
// The widget only becomes visible when Cloudflare needs the visitor to
// interact (appearance "interaction-only"), so the container must not be
// hidden with display: none.

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: Record<string, unknown>) => string;
      remove: (id: string) => void;
    };
  }
}

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
const SCRIPT_ID = "cf-turnstile-script";

export const turnstileEnabled = Boolean(SITE_KEY);

/** Starts loading Cloudflare's script. Safe to call many times. */
export function loadTurnstile(): void {
  if (!SITE_KEY) return;
  if (document.getElementById(SCRIPT_ID)) return;
  const script = document.createElement("script");
  script.id = SCRIPT_ID;
  script.src =
    "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
  script.async = true;
  document.head.appendChild(script);
}

/**
 * Resolves with a fresh token, or null when Turnstile is off, the challenge
 * fails, or nothing comes back within 15 seconds (a stuck challenge never
 * hangs a send).
 */
export function getTurnstileToken(
  container: HTMLElement | null,
): Promise<string | null> {
  return new Promise((resolve) => {
    if (!SITE_KEY || !container) {
      resolve(null);
      return;
    }
    loadTurnstile();

    let settled = false;
    let widgetId: string | null = null;
    const finish = (token: string | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      const id = widgetId;
      if (id !== null) {
        // Removed after the callback returns, so the next submission renders
        // a clean widget into the same container.
        setTimeout(() => {
          try {
            window.turnstile?.remove(id);
          } catch {
            // Already gone.
          }
        }, 0);
      }
      resolve(token);
    };
    const timeout = setTimeout(() => finish(null), 15000);

    const tryRender = () => {
      if (settled) return;
      if (!window.turnstile) {
        setTimeout(tryRender, 250);
        return;
      }
      try {
        widgetId = window.turnstile.render(container, {
          sitekey: SITE_KEY,
          appearance: "interaction-only",
          callback: (token: string) => finish(token),
          "error-callback": () => {
            finish(null);
            return true;
          },
          "expired-callback": () => finish(null),
        });
      } catch {
        finish(null);
      }
    };
    tryRender();
  });
}
