// Live Google Wallet smoke against STAGING (real mode). Creates a synthetic test shop + one card, saves it
// (OAuth token -> LoyaltyClass -> LoyaltyObject -> signed save link), stamps once, reads the object back from
// Google, retries the same checkout (same idempotency key, then a double-tap with new keys) and proves nothing changed,
// sends one TEXT_AND_NOTIFY message to the class, reads the class back.
// DESIGN=coffee (default) uses the reference "Arcade Rings" coffee design (9 stamps) so the pass gets the pre-rendered
// stamp artwork; DESIGN=barber uses the navy barber design (8 stamps).
// Usage: OWNER_EMAIL=... OWNER_PASSWORD=... OUT=<file> node scripts/staging-wallet-smoke.mjs
// Prints only non-secret facts. The owner login and card link go to OUT (outside the repo) for the tester.
import fs from 'node:fs';

const BASE = process.env.STAGING_URL ?? 'https://huhperks-staging.somarajuramprasadie.workers.dev';
const TT = 'XXXX.DUMMY.TOKEN.XXXX'; // Cloudflare's always-pass Turnstile TEST key is configured on staging
const rnd = () => crypto.randomUUID().replace(/-/g, '').slice(0, 8);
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
const coffee = (process.env.DESIGN ?? 'coffee') === 'coffee';
const N = coffee ? 9 : 8;
const program = coffee
  ? { template: 'cafe', shopName: 'HuhPerks Test Coffee', accent: '#191918', stampIcon: 'cup', stampsRequired: 9, rewardText: 'A free coffee', rewardTerms: 'One stamp per paid coffee. Test card on HuhPerks staging. No cash value.', bookingUrl: null }
  : { template: 'barber', shopName: 'HuhPerks Test Barbers', accent: '#1B2A41', stampIcon: 'scissors', stampsRequired: 8, rewardText: 'A free cut', rewardTerms: 'One stamp per paid cut. Test card on HuhPerks staging. No cash value.', bookingUrl: null };
const design = coffee
  ? { cardColor: '#191918', stampColor: '#D5FF39', background: 'pattern', pattern: 'rings', symbol: 'cup' }
  : { cardColor: '#1B2A41', stampColor: '#E9B44C', background: 'pattern', pattern: 'rings', symbol: 'scissors' };
const shop = await call('POST', '/api/shops', { program, v2: { kind: 'stamps', config: { stamps: N, reward: program.rewardText, earn: { cooldownHours: 0 } }, design, placeType: coffee ? 'cafe' : 'barber' } }, { 'idempotency-key': `smoke-${rnd()}${rnd()}` });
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
const join = await call('POST', `/api/public/join/${st.program.joinCode}`, { cardToken, turnstileToken: TT, details: { firstName: 'Testy', consent: true, marketing: true } }, {}, false);
step('customer joined', `card ${join.card.memberCode.slice(0, 4)}…`);
const save = await call('POST', '/api/public/card/save', { cardToken, turnstileToken: TT }, {}, false);
if (!save.saveUrl.startsWith('https://pay.google.com/gp/v/save/')) throw new Error('not a Google save link');
step('OAuth token + LoyaltyClass + LoyaltyObject + signed save link', `${save.saveUrl.length} chars`);

const m = await call('POST', `/api/t/${tid}/lookup`, { code: join.card.memberCode });
const before = await call('GET', `/api/t/${tid}/dev/wallet/${m.member.id}`);
step('Google GET object (before stamp)', `${before.object.loyaltyPoints.balance.string}, state ${before.object.state}`);
step('Google GET class', `programName="${before.class.programName}", issuerName="${before.class.issuerName}", bg=${before.class.hexBackgroundColor}, template=${Boolean(before.class.classTemplateInfo)}, textModules=${(before.class.textModulesData ?? []).length}, links=${(before.class.linksModuleData?.uris ?? []).length}, reviewStatus=${before.class.reviewStatus}`);
step('Google GET object (before stamp)', `hero=${before.object.heroImage?.sourceUri?.uri?.split('/').pop()}, accountName=${before.object.accountName}, accountId=${before.object.accountId === join.card.memberCode}`);
const checkoutRef = `smoke-${rnd()}`;
const key = `smoke-${rnd()}${rnd()}`;
await call('POST', `/api/t/${tid}/visits`, { memberId: m.member.id, checkoutRef }, { 'idempotency-key': key });
await call('POST', `/api/t/${tid}/wallet/process`);
const want = `1/${N}`;
let after;
for (let i = 0; i < 5; i++) {
  after = await call('GET', `/api/t/${tid}/dev/wallet/${m.member.id}`);
  if (after.object.loyaltyPoints.balance.string === want) break;
  await new Promise((r) => setTimeout(r, 1500));
}
if (after.object.loyaltyPoints.balance.string !== want) throw new Error(`object not patched: ${after.object.loyaltyPoints.balance.string}`);
step('stamp -> object PATCH confirmed by Google GET', `${after.object.loyaltyPoints.balance.string}, hero=${after.object.heroImage?.sourceUri?.uri?.split('/').pop()}, rewards=${JSON.stringify(after.object.secondaryLoyaltyPoints ?? null)}, textModules=${JSON.stringify(after.object.textModulesData ?? null)}`);
// Retry the same checkout: same key (replay), then a double-tap with new keys. Nothing may change on Google.
const r1 = await call('POST', `/api/t/${tid}/visits`, { memberId: m.member.id, checkoutRef }, { 'idempotency-key': key });
const [r2, r3] = await Promise.all([1, 2].map(() => call('POST', `/api/t/${tid}/visits`, { memberId: m.member.id, checkoutRef }, { 'idempotency-key': `smoke-${rnd()}${rnd()}` })));
const proc = await call('POST', `/api/t/${tid}/wallet/process`);
const again = await call('GET', `/api/t/${tid}/dev/wallet/${m.member.id}`);
const same = again.object.loyaltyPoints.balance.string === want && JSON.stringify(again.object.barcode) === JSON.stringify(before.object.barcode) && again.object.id === before.object.id;
if (![r1, r2, r3].every((r) => r.member.stamps === 1) || proc.done !== 0 || !same) throw new Error(`retry changed something: ${JSON.stringify({ s: [r1, r2, r3].map((r) => r.member.stamps), proc, bal: again.object.loyaltyPoints.balance.string })}`);
step('retry same checkout (same key + double-tap): stamps stay 1, no wallet job, same object + QR', `${again.object.loyaltyPoints.balance.string}, barcode ${again.object.barcode.value === join.card.memberCode ? 'unchanged' : 'CHANGED'}`);
const msg = await call('POST', `/api/t/${tid}/campaigns`, { audience: 'everyone', message: 'Staging test: your card now updates live.', send: true });
step('message sent', `status=${msg.status} classMessages=${msg.classMessages} notify=${msg.notify}`);
const cls = await call('GET', `/api/t/${tid}/dev/wallet/${m.member.id}`);
const last = (cls.class.messages ?? []).at(-1);
step('Google GET class messages', `${(cls.class.messages ?? []).length} message(s), last type ${last?.messageType}`);

const out = process.env.OUT;
if (out) {
  fs.writeFileSync(out, JSON.stringify({ base: BASE, ownerEmail: email, tid, programId, memberId: m.member.id, memberCode: join.card.memberCode, cardPage: `${BASE}/card#${cardToken}`, joinPage: `${BASE}/j/${st.program.joinCode}`, saveUrl: save.saveUrl, objectId: after.object.id, classId: cls.class.id }, null, 2));
  step('tester details written outside the repo', out);
}
