// Cloudflare Turnstile: a free, privacy-friendly check that a person (not a script)
// is using the app. It protects the endpoints that cost money (new-book analysis,
// cover reading) and parent reports. Usually invisible; now and then it shows a
// one-click box at the bottom of the screen.
// Off until VITE_TURNSTILE_SITE_KEY is set (the server checks with TURNSTILE_SECRET_KEY).

export const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined;

type TurnstileApi = {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  remove: (widgetId: string) => void;
};
declare global {
  interface Window { turnstile?: TurnstileApi }
}

let scriptPromise: Promise<TurnstileApi> | null = null;
function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  scriptPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("Turnstile didn't load")));
    script.onerror = () => { scriptPromise = null; reject(new Error("Turnstile didn't load")); };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

function host(): HTMLElement {
  let element = document.getElementById("human-check-host");
  if (!element) {
    element = document.createElement("div");
    element.id = "human-check-host";
    element.className = "human-check-host";
    document.body.appendChild(element);
  }
  return element;
}

/** Runs one check and returns its token (each token is good for one request), or null if it failed. */
async function runCheck(timeoutMs = 30_000): Promise<string | null> {
  let turnstile: TurnstileApi;
  try {
    turnstile = await loadTurnstile();
  } catch {
    return null;
  }
  return new Promise((resolve) => {
    const box = document.createElement("div");
    host().appendChild(box);
    let widgetId: string | undefined;
    let settled = false;
    const done = (token: string | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      try { if (widgetId) turnstile.remove(widgetId); } catch { /* already gone */ }
      box.remove();
      resolve(token);
    };
    const timer = window.setTimeout(() => done(null), timeoutMs);
    widgetId = turnstile.render(box, {
      sitekey: TURNSTILE_SITE_KEY,
      appearance: "interaction-only",
      callback: (token: string) => done(token),
      "error-callback": () => done(null),
      "timeout-callback": () => done(null),
    });
  });
}

// One check can be started early (e.g. when the scanner opens) so it's ready when needed.
// Tokens expire after 5 minutes; use a prepared one only while it's fresh.
let prepared: { promise: Promise<string | null>; at: number } | null = null;

export function prepareHumanToken(): void {
  if (!TURNSTILE_SITE_KEY || (prepared && Date.now() - prepared.at < 240_000)) return;
  prepared = { promise: runCheck(), at: Date.now() };
}

/** A token proving a person is using the app, or null when the check is off or failed. */
export function getHumanToken(): Promise<string | null> {
  if (!TURNSTILE_SITE_KEY) return Promise.resolve(null);
  if (prepared && Date.now() - prepared.at < 240_000) {
    const { promise } = prepared;
    prepared = null;
    return promise;
  }
  prepared = null;
  return runCheck();
}
