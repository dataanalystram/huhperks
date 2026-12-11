// Cloudflare Turnstile widget (bot check) for sign-up / sign-in and customer join.
// The site key comes from the server (/api/config or the join payload). The token is single-use: every submit takes
// the current token and the widget is reset afterwards. There is no client-side way to skip the check.
import { useCallback, useEffect, useRef, useState } from 'react';

interface TurnstileApi {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  reset: (id?: string) => void;
  remove: (id?: string) => void;
}
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let loading: Promise<TurnstileApi> | null = null;
function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = SRC;
    s.async = true;
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile missing')));
    s.onerror = () => {
      loading = null;
      reject(new Error('turnstile load failed'));
    };
    document.head.appendChild(s);
  });
  return loading;
}

export const HUMAN_CHECK_LOAD_ERROR = 'We could not load the quick bot check. Check your connection and try again.';

/**
 * Renders the widget into `ref` (invisible unless Cloudflare needs an interaction) and hands out tokens.
 * `getToken()` waits up to 20 s for a token; `reset()` gets a fresh one after each use.
 */
export function useTurnstile(siteKey: string | null | undefined, action: 'signup' | 'login' | 'join') {
  const ref = useRef<HTMLDivElement | null>(null);
  const widget = useRef<string | null>(null);
  const token = useRef<string | null>(null);
  const waiters = useRef<((t: string) => void)[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!siteKey || !ref.current) return;
    let cancelled = false;
    loadTurnstile()
      .then((ts) => {
        if (cancelled || !ref.current) return;
        widget.current = ts.render(ref.current, {
          sitekey: siteKey,
          action,
          appearance: 'interaction-only',
          'refresh-expired': 'auto',
          callback: (t: string) => {
            token.current = t;
            for (const w of waiters.current.splice(0)) w(t);
          },
          'expired-callback': () => {
            token.current = null;
          },
          'error-callback': () => {
            token.current = null;
          },
        });
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      if (widget.current && window.turnstile) window.turnstile.remove(widget.current);
      widget.current = null;
      token.current = null;
    };
  }, [siteKey, action]);

  const getToken = useCallback(async (): Promise<string | undefined> => {
    if (!siteKey) return undefined; // server answers with a clear "unavailable" error
    if (failed) throw new Error(HUMAN_CHECK_LOAD_ERROR);
    if (token.current) return token.current;
    return new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('The bot check is taking longer than usual. Please try again.')), 20_000);
      waiters.current.push((t) => {
        clearTimeout(timer);
        resolve(t);
      });
    });
  }, [siteKey, failed]);

  const reset = useCallback(() => {
    token.current = null;
    if (widget.current && window.turnstile) window.turnstile.reset(widget.current);
  }, []);

  return { ref, getToken, reset, failed };
}
