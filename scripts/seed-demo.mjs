#!/usr/bin/env node
/**
 * Seeds the local demo shop through the app's own API (the same calls the UI makes), so the data is exactly what a
 * real owner would have: Open Shelf Books (independent retail, shopping-bag stamps, 7 stamps for "Free accessory"),
 * the card in test mode, and a handful of synthetic customers at different points on their card.
 *
 *   npm run seed:demo                       # against the running app on http://localhost:8788
 *   PORT=8790 npm run seed:demo             # another port
 *
 * Local only: refuses any origin that is not localhost/127.0.0.1 (or a Codespaces forward of this machine).
 * The demo owner's password is random, made here with the Web Crypto CSPRNG, and kept only in
 * .wrangler/huhperks-demo.json (git-ignored). Running it again reuses the shop when the saved sign-in still works.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { appOrigin, c, DEFAULT_PORT, DEMO_FILE, ok, readDemo, warn } from './lib/local.mjs';

export const DEMO_EMAIL = 'demo-owner@example.com';
export const DEMO_SHOP = { name: 'Open Shelf Books', stamps: 7, reward: 'Free accessory' };
// Cloudflare's documented always-pass Turnstile test token; the Worker still checks it with Siteverify (test secret).
const TT = 'XXXX.DUMMY.TOKEN.XXXX';
const CUSTOMERS = [
  { firstName: 'Aoife', visits: 2 },
  { firstName: 'Cian', visits: 4 },
  { firstName: 'Niamh', visits: 6 }, // + the welcome stamp = 7/7: reward ready to redeem at the counter
  { firstName: 'Seán', visits: 0 },
  { firstName: 'Orla', visits: 1 },
];

const rnd = (n = 6) => crypto.randomUUID().replace(/-/g, '').slice(0, n);
const b64url = (bytes) => Buffer.from(bytes).toString('base64url');

function assertLocal(base) {
  const h = new URL(base).hostname;
  if (h === 'localhost' || h === '127.0.0.1' || h.endsWith('.app.github.dev')) return;
  throw new Error(`seed-demo only seeds a local app; refusing ${base}`);
}

function client(base, origin) {
  // A private 10.x address per run keeps the local fixed-window rate limiter from counting re-runs together.
  const [a, b] = crypto.getRandomValues(new Uint8Array(2));
  const ip = `10.66.${a % 250}.${b % 250}`;
  let cookie = '';
  const call = async (method, p, body, extra = {}, own = true) => {
    const r = await fetch(base + p, {
      method,
      headers: { origin, 'content-type': 'application/json', 'cf-connecting-ip': ip, ...(own && cookie ? { cookie } : {}), ...extra },
      body: body ? JSON.stringify(body) : undefined,
    });
    const sc = r.headers.get('set-cookie');
    if (own && sc && /hp_session=/.test(sc)) cookie = sc.split(';')[0];
    const t = await r.text();
    if (!r.ok) {
      const err = new Error(`${method} ${p} → ${r.status} ${t.slice(0, 240)}`);
      err.status = r.status;
      throw err;
    }
    return t ? JSON.parse(t) : null;
  };
  return { call };
}

/** Returns the saved demo when its sign-in still works and its shop exists, else null. */
async function reuse(base, origin, saved) {
  if (!saved?.password || !saved.tenantId) return null;
  try {
    const { call } = client(base, origin);
    const me = await call('POST', '/api/auth/login', { email: saved.email, password: saved.password, turnstileToken: TT });
    if ((me.shops ?? []).some((s) => (s.tenantId ?? s.id) === saved.tenantId)) return saved;
  } catch { /* fall through: seed again */ }
  return null;
}

export async function seedDemo({ base = `http://localhost:${DEFAULT_PORT}`, origin = base, log = true } = {}) {
  assertLocal(base);
  const saved = readDemo();
  const again = await reuse(base, origin, saved);
  if (again) {
    if (log) ok(`Demo shop "${DEMO_SHOP.name}" already seeded; reusing it.`);
    return again;
  }
  const { call } = client(base, origin);
  const password = `local-${b64url(crypto.getRandomValues(new Uint8Array(15)))}`;
  try {
    await call('POST', '/api/auth/signup', { email: DEMO_EMAIL, password, displayName: 'Demo Owner', turnstileToken: TT });
  } catch (e) {
    if (e.status === 409) {
      throw new Error(
        `The local database already has ${DEMO_EMAIL} but its password is not in .wrangler/huhperks-demo.json.\n` +
          '  Start the local database over with:  npm run setup -- --reset-db',
      );
    }
    throw e;
  }
  const program = { template: 'cafe', shopName: DEMO_SHOP.name, accent: '#D5FF39', stampIcon: 'cup', stampsRequired: DEMO_SHOP.stamps, rewardText: DEMO_SHOP.reward, rewardTerms: 'One stamp per eligible purchase. No cash value.', bookingUrl: null };
  const design = { cardColor: '#14141A', stampColor: '#D5FF39', background: 'pattern', pattern: 'legacy', symbol: 'bag', stampStyle: 'symbol' };
  const moment = { effect: 'finale', headline: '{name}, you made it!', message: 'Thanks for coming back {visits} times. Your reward: {reward}.', thankYouStamps: 0, selfRedeem: true };
  const shop = await call('POST', '/api/shops', { program, v2: { kind: 'stamps', config: { stamps: DEMO_SHOP.stamps, reward: DEMO_SHOP.reward, earn: { cooldownHours: 0 }, moment }, design, placeType: 'retail' } }, { 'idempotency-key': `seed-${rnd(12)}` });
  const tid = shop.tenantId;
  const st = await call('POST', `/api/t/${tid}/program/status`, { status: 'test' });
  const joinCode = st.program.joinCode;
  // The join page keeps its defaults (headline, welcome line, a welcome stamp on joining).

  let cardToken = null;
  const customers = [];
  for (const cu of CUSTOMERS) {
    const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
    const j = await client(base, origin).call('POST', `/api/public/join/${joinCode}`, { cardToken: token, turnstileToken: TT, details: { firstName: cu.firstName, consent: true } });
    const m = (await call('POST', `/api/t/${tid}/lookup`, { code: j.card.memberCode })).member;
    for (let i = 0; i < cu.visits; i++) {
      await call('POST', `/api/t/${tid}/visits`, { memberId: m.id, checkoutRef: `seed-${rnd(10)}` }, { 'idempotency-key': `seed-${rnd(12)}` });
    }
    customers.push({ firstName: cu.firstName, visits: cu.visits });
    if (cu.firstName === 'Cian') cardToken = token;
  }
  const demo = { email: DEMO_EMAIL, password, tenantId: tid, joinCode, cardToken, shop: DEMO_SHOP.name, customers, seededAt: new Date().toISOString() };
  mkdirSync(path.dirname(DEMO_FILE), { recursive: true });
  writeFileSync(DEMO_FILE, JSON.stringify(demo, null, 2) + '\n', { mode: 0o600 });
  if (log) ok(`Seeded "${DEMO_SHOP.name}" with ${customers.length} customers (local only).`);
  return demo;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const port = Number(process.env.PORT ?? DEFAULT_PORT);
  const base = `http://localhost:${port}`;
  seedDemo({ base, origin: appOrigin(port) })
    .then(() => process.exit(0))
    .catch((e) => {
      console.error(`${c.red('✖')} ${e.message}\n  Is the app running? Start it with: npm run dev:local`);
      process.exit(1);
    });
}
