/**
 * Phone layout audit (v3.2): every route at 360, 390 and 412 px. Seeds a synthetic test-mode shop on the LOCAL dev
 * server (never staging/prod), then for each route records horizontal overflow, the elements poking past the right
 * edge, and visible tap targets under 44px. Screenshots go to $SHOTS/<width>/<route>.png.
 *   LD_LIBRARY_PATH=... NO_PROXY=localhost SHOTS=../work/shots-v32/phone npx tsx scripts/dev/phone-audit.ts
 */
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { Api, BASE, seedShop } from '../../e2e/v2-seed';

const out = process.env.SHOTS ?? '../work/shots-v32/phone';
const widths = (process.env.WIDTHS ?? '360,390,412').split(',').map(Number);
const only = process.env.ONLY?.split(',');

const s = await seedShop({ config: { stamps: 8, reward: 'A free cut' }, design: { cardColor: '#1B2A41', stampColor: '#E9B44C', symbol: 'scissors' }, customers: [{ name: 'Aoife', visits: 7 }, { name: 'Cian Ó Briain-MacGiollaphádraig', visits: 2 }] });
// a customer card token for /card
const cust = new Api();
const tok = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
await cust.call('POST', `/api/public/join/${s.joinCode}`, { cardToken: tok, turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX', details: { firstName: 'Niamh', consent: true, marketing: true } });

const pub = ['/', '/create', '/create/kind', '/create/name', '/create/goal', '/create/stamps', '/create/reward', '/create/gift', '/create/look', '/create/where', '/create/message', '/create/save', '/signin', '/privacy', '/credits', `/j/${s.joinCode}`, `/card#${tok}`, '/station', '/nope'];
const app = ['/app', '/app/stamp', '/app/customers', `/app/customers/${s.members[0]!.id}`, '/app/campaigns', '/app/card', '/app/card/design', ...['kind', 'stamps', 'reward', 'gift', 'colours', 'background', 'stamp', 'name'].map((x) => `/app/card/design?part=${x}`), '/app/programs', '/app/reward', '/app/join-page', '/app/poster', '/app/numbers', '/app/shop', '/app/settings', '/app/feedback', '/app/station', '/app/friends', '/app/team', '/app/locations', '/app/account', '/app/billing'];
// ONLY: comma-separated route prefixes; '=/app' matches that route exactly
const routes = [...pub, ...app].filter((r) => !only || only.some((o) => (o === '/' ? r === '/' : o.startsWith('=') ? r === o.slice(1) : r.startsWith(o))));
const slug = (r: string) => (r === '/' ? 'landing' : r.replace(/#.*/, '').replace('?part=', '-').replace(/^\//, '').replace(/[/]/g, '-').replace(/-(?=[A-Za-z0-9_]*[0-9A-Z])[A-Za-z0-9_]{10,}$/, '-x')) || 'root';

const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const report: Record<string, unknown>[] = [];
for (const w of widths) {
  mkdirSync(`${out}/${w}`, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: w, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36' });
  const [name, value] = s.api.cookie.split('=');
  await ctx.addCookies([{ name: name!, value: value!, url: BASE }]);
  await ctx.route('**/challenges.cloudflare.com/**', (r) => r.fulfill({ body: '', contentType: 'application/javascript' }));
  await ctx.addInitScript('window.__name = (f) => f'); // tsx keepNames helper inside evaluate()
  const p = await ctx.newPage();
  for (const r of routes) {
    try {
      await p.goto(BASE + r, { waitUntil: 'networkidle', timeout: 20000 });
    } catch { /* station screens poll */ }
    await p.waitForTimeout(700);
    const res = await p.evaluate(() => {
      const W = window.innerWidth;
      const over: string[] = [];
      let maxRight = 0;
      const small: string[] = [];
      const desc = (e: Element) => `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}.${String((e as HTMLElement).className || '').split(' ').filter(Boolean).slice(0, 3).join('.')}`;
      for (const e of document.querySelectorAll('body *')) {
        const b = e.getBoundingClientRect();
        if (b.width === 0 || b.height === 0) continue;
        const cs = getComputedStyle(e);
        if (cs.visibility === 'hidden' || cs.display === 'none') continue;
        // ignore things inside an element that scrolls on its own (carousels)
        let clip = false;
        for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) { const o = getComputedStyle(a).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') { clip = true; break; } }
        if (!clip) maxRight = Math.max(maxRight, b.right);
        if (!clip && b.right > W + 1) over.push(`${desc(e)} right=${Math.round(b.right)} w=${Math.round(b.width)}`);
        if (e.matches('a[href],button,[role=button],input:not([type=hidden]),select,summary,[role=tab],[role=option]') && b.bottom > 0 && b.top < innerHeight * 3 && (b.height < 44 || b.width < 44)) {
          // inline text links inside paragraphs are exempt (WCAG 2.5.8 inline exception)
          if (e.tagName === 'A' && e.closest('p,li,small,label') && !e.className) continue;
          if (e.matches('input[type=checkbox],input[type=radio]') && e.closest('label')) continue;
          if (e.matches('.k-switch') && b.width >= 44 && getComputedStyle(e, '::before').content !== 'none') continue; // 52x44 hit area via ::before
          small.push(`${desc(e)} "${(e.textContent || (e as HTMLInputElement).value || e.getAttribute('aria-label') || '').trim().slice(0, 24)}" ${Math.round(b.width)}x${Math.round(b.height)}`);
        }
      }
      return { maxRight: Math.round(maxRight), sw: document.documentElement.scrollWidth, bw: document.body.scrollWidth, W, over: over.slice(0, 12), small: small.slice(0, 15), url: location.pathname };
    });
    await p.screenshot({ path: `${out}/${w}/${slug(r)}.png`, fullPage: true });
    report.push({ w, route: r.replace(/#.*/, '#…'), ...res });
    console.log(`${w} ${r.replace(/#.*/, '#…').padEnd(34)} sw=${res.sw}/${res.W} right=${res.maxRight}${res.sw > res.W || res.maxRight > res.W + 1 ? ' OVERFLOW' : ''} over=${res.over.length} small=${res.small.length} -> ${res.url}`);
  }
  await ctx.close();
}
await browser.close();
writeFileSync(`${out}/audit${process.env.ONLY ? '-' + process.env.ONLY.replace(/\W+/g, '_') : ''}-${widths.join('_')}.json`, JSON.stringify(report, null, 1));
