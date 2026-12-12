// v2 staging smoke (synthetic data only). Chromium via the sandbox proxy; real Turnstile test widget + real Siteverify.
// Usage: HTTPS_PROXY=... node scripts/staging-smoke-v2.mjs [outdir]   (staging only; never point it at production)
import { chromium, request as pwRequest } from '@playwright/test';
const B = process.env.STAGING_URL ?? 'https://huhperks-staging.somarajuramprasadie.workers.dev';
const OUT = process.argv[2] ?? 'test-results/staging-smoke-v2'; (await import('node:fs')).mkdirSync(OUT, { recursive: true });
const pu = new URL(process.env.HTTPS_PROXY);
const proxy = { server: `http://${pu.host}`, username: decodeURIComponent(pu.username), password: decodeURIComponent(pu.password) };
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium', proxy });
const res = []; const ok = (n, c, x = '') => { res.push(`${c ? 'PASS' : 'FAIL'} ${n}${x ? ' — ' + x : ''}`); if (!c) process.exitCode = 1; };
const errs = []; const watch = (p) => p.on('pageerror', (e) => errs.push(e.message));
const run = Date.now().toString(36);
try {
  const d = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p = await d.newPage(); watch(p);
  await p.goto(B + '/', { waitUntil: 'networkidle' });
  ok('landing h1', /See you/i.test((await p.locator('h1').first().textContent()) ?? ''));
  ok('landing CTA', await p.getByRole('link', { name: 'Design your loyalty card' }).first().isVisible());
  await p.screenshot({ path: `${OUT}/staging-landing-1280.png` });
  await p.goto(B + '/app', { waitUntil: 'networkidle' });
  await p.waitForTimeout(1500);
  const emailField = p.getByLabel(/^Email/).first();
  ok('/app signed out shows sign-in', await emailField.isVisible().catch(() => false), p.url().replace(B, ''));
  await p.screenshot({ path: `${OUT}/staging-app-signin-1280.png` });
  // synthetic owner + shop via API (Turnstile always-pass test secret on staging)
  const api = await pwRequest.newContext({ baseURL: B, proxy, extraHTTPHeaders: { origin: B } });
  const su = await api.post('/api/auth/signup', { data: { email: `smoke-v2-${run}@example.invalid`, password: `smoke-pass-${run}-long`, displayName: 'Smoke', turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' } });
  ok('API sign-up', su.status() === 201, String(su.status()));
  const shop = await (await api.post('/api/shops', { headers: { 'idempotency-key': `smoke-${run}` }, data: { program: { template: 'cafe', shopName: 'SMOKE v2 Milk Bar', accent: '#B8F000', stampIcon: 'cup', stampsRequired: 8, rewardText: 'A free coffee', rewardTerms: 'Synthetic test shop.', bookingUrl: null }, v2: { kind: 'stamps', config: { stamps: 8, reward: 'A free coffee', earn: { cooldownHours: 0 } }, design: { cardColor: '#111111', stampColor: '#B8F000' }, placeType: 'cafe' } } })).json();
  ok('v2 shop created', !!shop.tenantId);
  const st = await (await api.post(`/api/t/${shop.tenantId}/program/status`, { data: { status: 'test' } })).json();
  const code = st.program?.joinCode; ok('test mode + join code', !!code);
  const v2 = await api.get(`/api/t/${shop.tenantId}/today`); const v2s = await api.get(`/api/t/${shop.tenantId}/settings`); ok('v2 /today + /settings on migrated D1', v2.status() === 200 && v2s.status() === 200, v2.status() + '/' + v2s.status());
  // public join page on a phone
  const ph = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); const pp = await ph.newPage(); watch(pp);
  await pp.goto(`${B}/j/${code}`, { waitUntil: 'networkidle' });
  ok('join page h1', ((await pp.getByRole('heading', { level: 1 }).textContent()) ?? '').includes('Get your stamp card'));
  ok('join page shows shop', await pp.getByText('SMOKE v2 Milk Bar').first().isVisible());
  await pp.screenshot({ path: `${OUT}/staging-join-390.png` });
  const jr = pp.waitForResponse((r) => r.url().includes('/api/public/join/'));
  await pp.getByRole('button', { name: 'Get my card' }).click();
  const j = await jr; ok('join (no details) with real widget', j.status() === 201 || j.status() === 200, String(j.status()));
  await pp.waitForURL(/\/card#/, { timeout: 15000 }).catch(() => {});
  ok('lands on card page', /\/card#/.test(pp.url()));
  await pp.waitForTimeout(1000);
  await pp.screenshot({ path: `${OUT}/staging-card-390.png` });
  const nf = await p.goto(B + '/api/nope'); ok('API 404', nf.status() === 404);
} catch (e) { ok('no exception', false, e.message); }
ok('no page errors', errs.length === 0, errs.join(' | '));
console.log(res.join('\n'));
await b.close();
