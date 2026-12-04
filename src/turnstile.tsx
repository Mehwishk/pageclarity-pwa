import { useEffect, useRef } from "react";

// Cloudflare Turnstile: a free, privacy-friendly check that a person (not a script)
// is sending a report. Usually invisible; sometimes shows a one-click box.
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

/** Renders the check and reports its token (null until passed, or after it expires). */
export function HumanCheck({ onToken }: { onToken: (token: string | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!TURNSTILE_SITE_KEY || !box.current) return;
    let widgetId: string | undefined;
    let cancelled = false;
    loadTurnstile().then((turnstile) => {
      if (cancelled || !box.current) return;
      widgetId = turnstile.render(box.current, {
        sitekey: TURNSTILE_SITE_KEY,
        appearance: "interaction-only",
        callback: (token: string) => onToken(token),
        "expired-callback": () => onToken(null),
        "error-callback": () => onToken(null),
      });
    }).catch(() => onToken(null));
    return () => { cancelled = true; if (widgetId) window.turnstile?.remove(widgetId); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return TURNSTILE_SITE_KEY ? <div className="human-check" ref={box} /> : null;
}
