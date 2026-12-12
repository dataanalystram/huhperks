// Live Google Wallet smoke against STAGING (real mode). Creates a synthetic test shop + one card, saves it
// (OAuth token -> LoyaltyClass -> LoyaltyObject -> signed save link), stamps once, reads the object back from
// Google, sends one TEXT_AND_NOTIFY message to the class, reads the class back.
// Usage: OWNER_EMAIL=... OWNER_PASSWORD=... OUT=<file> node scripts/staging-wallet-smoke.mjs
// Prints only non-secret facts. The owner login and card link go to OUT (outside the repo) for the tester.
import fs from 'node:fs';

const BASE = process.env.STAGING_URL ?? 'https://huhperks-staging.somarajuramprasadie.workers.dev';
const TT = 'XXXX.DUMMY.TOKEN.XXXX'; // Cloudflare's always-pass Turnstile TEST key is configured on staging
const rnd = () => Math.random().toString(36).slice(2, 10);
let cookie = '';
async function call(method, path, body, extra = {}, keep = true) {
  const r = await fetch(BASE + path, { method, headers: { origin: BASE, 'content-type': 'application/json', ...(cookie && keep ? { cookie } : {}), ...extra }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie');
  if (keep && sc && /hp_session=/.test(sc)) cookie = sc.split(';')[0];
  const t = await r.text();
  if (!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${t.slice(0, 300)}`);
  return t ? JSON.parse(t) : null;
}
const step = (s, v = '') => console.log(`✔ ${s}${v ? `: ${v}` : ''}`);

const email = process.env.OWNER_EMAIL;
const password = process.env.OWNER_PASSWORD;
if (!email || !password) throw new Error('OWNER_EMAIL and OWNER_PASSWORD required');
await call('POST', '/api/auth/signup', { email, password, displayName: 'Ram', turnstileToken: TT });
step('owner signed up', email);
const program = { template: 'barber', shopName: 'HuhPerks Test Barbers', accent: '#1B2A41', stampIcon: 'scissors', stampsRequired: 8, rewardText: 'A free cut', rewardTerms: 'One stamp per paid cut. Test card on HuhPerks staging. No cash value.', bookingUrl: null };
const shop = await call('POST', '/api/shops', { program, v2: { kind: 'stamps', config: { stamps: 8, reward: 'A free cut', earn: { cooldownHours: 0 } }, design: { cardColor: '#1B2A41', stampColor: '#E9B44C', background: 'photo', photo: 'terrazzo', symbol: 'scissors' }, placeType: 'barber' } }, { 'idempotency-key': `smoke-${rnd()}${rnd()}` });
const tid = shop.tenantId;
step('shop created', tid);
await call('PUT', `/api/t/${tid}/settings/details`, { value: { address: "O'Connell Street, Limerick (test)", hours: 'Tue to Sat, 9 to 6' } });
await call('PUT', `/api/t/${tid}/settings/messaging`, { value: { quietFrom: 22, quietUntil: 8, maxPerWeek: 3 } });
const locs = await call('GET', `/api/t/${tid}/locations`).catch(() => null);
const locationId = locs?.locations?.[0]?.id;
if (locationId) await call('PUT', `/api/t/${tid}/locations/${locationId}`, { name: 'Main shop', address: "O'Connell Street, Limerick", mapPoint: '52.6638, -8.6267', lockMessage: 'Your HuhPerks test card is here' });
step('shop settings + location point set', locationId ? 'yes' : 'no location id');
const st = await call('POST', `/api/t/${tid}/program/status`, { status: 'test' });
const programId = st.program.id;
step('program in test mode', `walletMode=${st.program.wallet.mode}`);

const cardToken = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
const join = await call('POST', `/api/public/join/${st.program.joinCode}`, { cardToken, turnstileToken: TT }, {}, false);
step('customer joined', `card ${join.card.memberCode.slice(0, 4)}…`);
const save = await call('POST', '/api/public/card/save', { cardToken, turnstileToken: TT }, {}, false);
if (!save.saveUrl.startsWith('https://pay.google.com/gp/v/save/')) throw new Error('not a Google save link');
step('OAuth token + LoyaltyClass + LoyaltyObject + signed save link', `${save.saveUrl.length} chars`);

const m = await call('POST', `/api/t/${tid}/lookup`, { code: join.card.memberCode });
const before = await call('GET', `/api/t/${tid}/dev/wallet/${m.member.id}`);
step('Google GET object (before stamp)', `${before.object.loyaltyPoints.balance.string}, state ${before.object.state}`);
step('Google GET class', `reviewStatus=${before.class.reviewStatus}, hero=${Boolean(before.class.heroImage)}, merchantLocations=${JSON.stringify(before.class.merchantLocations ?? [])}`);
await call('POST', `/api/t/${tid}/visits`, { memberId: m.member.id, checkoutRef: `smoke-${rnd()}` }, { 'idempotency-key': `smoke-${rnd()}${rnd()}` });
await call('POST', `/api/t/${tid}/wallet/process`);
let after;
for (let i = 0; i < 5; i++) {
  after = await call('GET', `/api/t/${tid}/dev/wallet/${m.member.id}`);
  if (after.object.loyaltyPoints.balance.string === '1/8') break;
  await new Promise((r) => setTimeout(r, 1500));
}
if (after.object.loyaltyPoints.balance.string !== '1/8') throw new Error(`object not patched: ${after.object.loyaltyPoints.balance.string}`);
step('stamp -> object PATCH confirmed by Google GET', after.object.loyaltyPoints.balance.string);
const msg = await call('POST', `/api/t/${tid}/campaigns`, { audience: 'everyone', message: 'HuhPerks staging test: your stamp card now updates live. Thanks for testing!', send: true });
step('message sent', `status=${msg.status} classMessages=${msg.classMessages} notify=${msg.notify}`);
const cls = await call('GET', `/api/t/${tid}/dev/wallet/${m.member.id}`);
const last = (cls.class.messages ?? []).at(-1);
step('Google GET class messages', `${(cls.class.messages ?? []).length} message(s), last type ${last?.messageType}`);

const out = process.env.OUT;
if (out) {
  fs.writeFileSync(out, JSON.stringify({ base: BASE, ownerEmail: email, tid, programId, memberId: m.member.id, memberCode: join.card.memberCode, cardPage: `${BASE}/card#${cardToken}`, joinPage: `${BASE}/j/${st.program.joinCode}`, saveUrl: save.saveUrl, objectId: after.object.id, classId: cls.class.id }, null, 2));
  step('tester details written outside the repo', out);
}
