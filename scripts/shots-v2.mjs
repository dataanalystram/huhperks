// Seed a synthetic shop on a local/staging server and screenshot v2 screens at 1280 and 390.
// Usage: node scripts/shots-v2.mjs <base> <outdir> [route,route...]   (CHROMIUM_PATH optional)
import { chromium } from '@playwright/test';
import fs from 'node:fs';

const base = process.argv[2] ?? 'http://localhost:8788';
const out = process.argv[3] ?? 'test-results/shots-v2';
const only = process.argv[4] ? process.argv[4].split(',') : null;
fs.mkdirSync(out, { recursive: true });
const H = { origin: base, 'content-type': 'application/json' };
let cookie = '';
async function call(method, path, body, extra = {}) {
  const r = await fetch(base + path, { method, headers: { ...H, ...(cookie ? { cookie } : {}), ...extra }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie');
  if (sc && /hp_session=/.test(sc) && !extra.noCookie) cookie = sc.split(';')[0];
  const t = await r.text();
  let j = null; try { j = JSON.parse(t); } catch {}
  if (!r.ok && !extra.allow) throw new Error(`${method} ${path} ${r.status} ${t.slice(0, 200)}`);
  return j;
}
const rnd = () => crypto.randomUUID().replace(/-/g, '').slice(0, 6);
const idem = () => ({ 'idempotency-key': `k-${rnd()}${rnd()}` });
const email = `owner.${rnd()}@example.test`;
await call('POST', '/api/auth/signup', { email, password: 'correct-horse-9', displayName: 'Ram', turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });
const program = { template: 'cafe', shopName: 'Little Milk Bar', accent: '#B8F000', stampIcon: 'cup', stampsRequired: 8, rewardText: 'A free coffee', rewardTerms: 'One stamp per paid visit. No cash value.', bookingUrl: null };
const shop = await call('POST', '/api/shops', { program, v2: { kind: 'stamps', config: { stamps: 8, reward: 'A free coffee', earn: { cooldownHours: 0, doubleDays: [] } }, design: { cardColor: '#111111', stampColor: '#B8F000', pattern: 'rings' }, placeType: 'cafe' } }, idem());
const tid = shop.tenantId;
const st = await call('POST', `/api/t/${tid}/program/status`, { status: 'test' });
const joinCode = st.program.joinCode;
await call('PUT', `/api/t/${tid}/settings/details`, { value: { address: '12 Market Street, Ennis', hours: 'Tue to Sat, 8 to 6', instagram: '@littlemilkbar' } });
const names = ['Lena', 'Aoife', 'Cian', 'Maya', 'Tom', ''];
const tok = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
const members = [];
const tokens = [];
for (const [i, n] of names.entries()) {
  const saved = cookie; cookie = '';
  const ct = tok(); tokens.push(ct);
  const j = await call('POST', `/api/public/join/${joinCode}`, { cardToken: ct, turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX', details: n ? { firstName: n, consent: true, marketing: true, birthdayMonth: 4, birthdayDay: 4 } : {} }, { noCookie: true });
  cookie = saved;
  const m = await call('POST', `/api/t/${tid}/lookup`, { code: j.card.memberCode });
  members.push(m.member);
  const visits = [5, 3, 2, 8, 1, 0][i];
  for (let v = 0; v < visits; v++) await call('POST', `/api/t/${tid}/visits`, { memberId: m.member.id, checkoutRef: `chk-${rnd()}${rnd()}` }, idem());
}
await call('POST', `/api/t/${tid}/campaigns`, { audience: 'everyone', message: 'Rainy day? Pop in for a warm drink, double stamps until Sunday.' });
fs.writeFileSync(`${out}/seed.json`, JSON.stringify({ email, tid, joinCode, memberId: members[0].id }, null, 2));

const routes = [
  ['today', '/app'], ['stamp', '/app/stamp'], ['customers', '/app/customers'], ['customer-detail', `/app/customers/${members[0].id}`],
  ['messages', '/app/campaigns'], ['numbers', '/app/numbers'], ['card', '/app/card'], ['design', '/app/card/design'],
  ['design-kind', '/app/card/design?part=kind'], ['design-stamps', '/app/card/design?part=stamps'], ['design-colours', '/app/card/design?part=colours'],
  ['design-background', '/app/card/design?part=background'], ['design-stamp', '/app/card/design?part=stamp'], ['design-gift', '/app/card/design?part=gift'],
  ['programs', '/app/programs'], ['reward', '/app/reward'], ['join-page', '/app/join-page'], ['poster', '/app/poster'],
  ['shop', '/app/shop'], ['settings', '/app/settings'], ['feedback', '/app/feedback'], ['station', '/app/station'], ['friends', '/app/friends'],
  ['team', '/app/team'], ['locations', '/app/locations'], ['account', '/app/account'], ['billing', '/app/billing'],
  ['join-public', `/j/${joinCode}`], ['card-public', `/card#${tokens[0]}`], ['privacy', '/privacy'], ['credits', '/credits'], ['wizard-kind', '/create/kind'], ['wizard-place', '/create/place'], ['landing', '/'],
].filter(([n]) => !only || only.includes(n));
const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--no-proxy-server'] });
for (const w of [1280, 390]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w === 390 ? 844 : 900 }, deviceScaleFactor: 1 });
  const [name, value] = cookie.split('=');
  await ctx.addCookies([{ name, value, url: base }]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  for (const [n, r] of routes) {
    await page.goto(base + r, { waitUntil: 'networkidle' }).catch(() => {});
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/${w}-${n}.png`, fullPage: true });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (overflow > 1) errors.push(`${n}@${w}: horizontal overflow ${overflow}px`);
  }
  if (errors.length) console.log(`[${w}]`, errors.join('\n'));
  await ctx.close();
}
await browser.close();
console.log('done', out);
