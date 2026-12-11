/**
 * Test double for the Turnstile *browser widget* only. The sandbox Chromium runs with --no-proxy-server and cannot
 * reach challenges.cloudflare.com, so api.js is served from here and behaves like Cloudflare's always-pass test
 * site key: it hands the page the dummy token 'XXXX.DUMMY.TOKEN.XXXX'. The Worker still verifies every token with the
 * REAL Siteverify endpoint using the test secret, so the server-side check is exercised end to end.
 * No application code knows about this stub.
 */
import type { BrowserContext } from '@playwright/test';

export const TURNSTILE_TEST_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';

const STUB = `(() => {
  const widgets = new Map(); let n = 0;
  const issue = (id) => setTimeout(() => { const o = widgets.get(id); if (o && o.callback) o.callback(${JSON.stringify(TURNSTILE_TEST_TOKEN)}); }, 30);
  window.turnstile = {
    render(el, opts) { const id = 'stub-' + (++n); widgets.set(id, opts); issue(id); return id; },
    reset(id) { issue(id); },
    remove(id) { widgets.delete(id); },
    getResponse() { return ${JSON.stringify(TURNSTILE_TEST_TOKEN)}; },
  };
})();`;

export async function stubTurnstile(ctx: BrowserContext): Promise<BrowserContext> {
  await ctx.route('https://challenges.cloudflare.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: STUB }),
  );
  return ctx;
}
