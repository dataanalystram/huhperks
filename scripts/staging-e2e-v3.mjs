// Every Wallet workflow against STAGING in real Google mode (demo issuer), proven by Google GET readback.
// Synthetic data only: a new owner + test barber shop (navy, scissors, 8 stamps: a design with stamp artwork).
//   design -> publish -> save link (+ welcome note) -> stamp -> same-key retry + double-tap -> undo -> full card
//   (full-card hero, Rewards 1, reward-ready alert) -> re-sync sends nothing twice -> redeem -> reset -> messages
//   (send now, scheduled + cancel, quiet hours, Google's 3-a-day limit) -> shop details + location -> class readback.
// Leaves the card FULL (8/8). The on-device animation test uses its own shop (HuhPerks Motion Test), not this one.
// Usage: OWNER_EMAIL=... OWNER_PASSWORD=... OUT=<file outside the repo> node scripts/staging-e2e-v3.mjs
// Prints only non-secret facts; the owner login and the card link go to OUT for the tester.
import fs from 'node:fs';

const BASE = process.env.STAGING_URL ?? 'https://huhperks-staging.somarajuramprasadie.workers.dev';
const TT = 'XXXX.DUMMY.TOKEN.XXXX'; // Cloudflare's public always-pass Turnstile TEST key (staging only)
const rnd = () => crypto.randomUUID().replace(/-/g, '').slice(0, 8);
const RUN = rnd(); // checkout refs are unique per shop, so each run gets its own
let cookie = '';
async function call(method, path, body, extra = {}, keep = true) {
  const r = await fetch(BASE + path, { method, headers: { origin: BASE, 'content-type': 'application/json', ...(cookie && keep ? { cookie } : {}), ...extra }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie');
  if (keep && sc && /hp_session=/.test(sc)) cookie = sc.split(';')[0];
  const t = await r.text();
  if (!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${t.slice(0, 300)}`);
  return t ? JSON.parse(t) : null;
}
const results = [];
const step = (s, v = '') => (results.push({ step: s, detail: v }), console.log(`✔ ${s}${v ? `: ${v}` : ''}`));
const must = (cond, what) => { if (!cond) throw new Error(`FAILED: ${what}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const file = (u) => (u ?? '').split('/').pop();
// Google reads enums back in its own casing ("text", "textAndNotify"); compare them as the API names them.
const mt = (x) => String(x?.messageType ?? '').replace(/([a-z])([A-Z])/g, '$1_$2').toUpperCase();

const email = process.env.OWNER_EMAIL, password = process.env.OWNER_PASSWORD;
must(email && password, 'OWNER_EMAIL and OWNER_PASSWORD required');
if (process.env.REUSE_OWNER === '1') {
  await call('POST', '/api/auth/login', { email, password, turnstileToken: TT }); // sign-up is rate limited per IP
  step('owner signed in (synthetic, reused)', email.replace(/^(.{3}).*@/, '$1…@'));
} else {
  await call('POST', '/api/auth/signup', { email, password, displayName: 'Ram', turnstileToken: TT });
  step('owner signed up (synthetic)', email.replace(/^(.{3}).*@/, '$1…@'));
}
const save1 = (extra) => process.env.OUT && fs.writeFileSync(process.env.OUT, JSON.stringify({ base: BASE, ownerEmail: email, ownerPassword: password, ...(process.env.TID ? { tid: process.env.TID } : {}), ...extra }, null, 2));
save1({});

// ---------------------------------------------------------------- design -> publish
const program = { template: 'barber', shopName: process.env.SHOP_NAME ?? 'HuhPerks E2E Barbers', accent: '#1B2A41', stampIcon: 'scissors', stampsRequired: 8, rewardText: 'A free cut', rewardTerms: 'One stamp per paid cut. Test card on HuhPerks staging. No cash value.', bookingUrl: null };
const design = { cardColor: '#1B2A41', stampColor: '#E9B44C', background: 'pattern', pattern: 'rings', symbol: 'scissors' };
// One shop per owner: with REUSE_OWNER=1 and TID=<the owner's shop> the run reuses it (a fresh customer each run).
const tid = process.env.TID ?? (await call('POST', '/api/shops', { program, v2: { kind: 'stamps', config: { stamps: 8, reward: 'A free cut', earn: { cooldownHours: 0 } }, design, placeType: 'barber' } }, { 'idempotency-key': `e2e-${rnd()}${rnd()}` })).tenantId;
step(process.env.TID ? 'shop reused' : 'shop created', tid);
const cur = await call('GET', `/api/t/${tid}/program`);
const rev = cur.program.revision;
// Publish a design change the way the designer does (card name = shop name, which must NOT become the pass title).
const pub = await call('PUT', `/api/t/${tid}/program`, { program: { ...program }, v2: { kind: 'stamps', config: { ...rev.config, reward: 'A free cut' }, design: { ...rev.design, ...design, cardName: program.shopName }, placeType: 'barber' } });
must(pub.program.revision.id !== rev.id && pub.program.revision.number > rev.number, "publish made a new revision");
step("design published", `revision ${rev.number} -> ${pub.program.revision.number}`);

await call('PUT', `/api/t/${tid}/settings/details`, { value: { address: "O'Connell Street, Limerick (test)", website: 'https://huhperks-staging.somarajuramprasadie.workers.dev/' } });
await call('PUT', `/api/t/${tid}/settings/messaging`, { value: { quietFrom: 0, quietUntil: 0, maxPerWeek: 3 } }); // no quiet hours yet
const locs = await call('GET', `/api/t/${tid}/locations`);
const locationId = locs.locations?.[0]?.id;
await call('PUT', `/api/t/${tid}/locations/${locationId}`, { name: 'Main shop', address: "O'Connell Street, Limerick", mapPoint: '52.6638, -8.6267', lockMessage: 'Your HuhPerks test card is here' });
step('shop details, quiet hours off, location point set');
const st = await call('POST', `/api/t/${tid}/program/status`, { status: 'test' });
must(st.program.wallet.mode === 'google', `wallet mode google (got ${st.program.wallet.mode})`);
const programId = st.program.id;

// ---------------------------------------------------------------- join page welcome stamp (on by default)
// A new card on a stamp shop gets 1 welcome stamp (ledger bonus, source welcome) while the join page offers it. One
// customer proves it here; the main flow below then counts paid stamps from 0 with it off (2 joins in total).
{
  // a reused shop keeps the setting the last run left (off, below): turn it on first, so the check is re-runnable
  await call('PUT', `/api/t/${tid}/settings/join_page`, { value: { welcomeStamp: true } });
  const wTok = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
  const wj = await call('POST', `/api/public/join/${st.program.joinCode}`, { cardToken: wTok, turnstileToken: TT, details: {} }, {}, false);
  const wm = (await call('POST', `/api/t/${tid}/lookup`, { code: wj.card.memberCode })).member;
  must(wm.stamps === 1, `welcome stamp on a new card (got ${wm.stamps})`);
  const again = await call('POST', `/api/public/join/${st.program.joinCode}`, { cardToken: wTok, turnstileToken: TT, details: {} }, {}, false);
  must(again.card.memberCode === wj.card.memberCode && (await call('POST', `/api/t/${tid}/lookup`, { code: wj.card.memberCode })).member.stamps === 1, 'a join retry adds no second welcome stamp');
  await call('PUT', `/api/t/${tid}/settings/join_page`, { value: { welcomeStamp: false } });
  step('join page welcome stamp', '1 stamp on a new card, none on a retry; then turned off for the main flow');
}

// ---------------------------------------------------------------- join -> save link (+ welcome note)
const cardToken = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
const join = await call('POST', `/api/public/join/${st.program.joinCode}`, { cardToken, turnstileToken: TT, details: { firstName: 'Testy', consent: true, marketing: true } }, {}, false);
const save = await call('POST', '/api/public/card/save', { cardToken, turnstileToken: TT }, {}, false);
must(save.saveUrl.startsWith('https://pay.google.com/gp/v/save/'), 'Google save link');
step('customer joined + signed Google save link', `${save.saveUrl.length} chars`);
const m = (await call('POST', `/api/t/${tid}/lookup`, { code: join.card.memberCode })).member;
const read = () => call('GET', `/api/t/${tid}/dev/wallet/${m.id}`);
const waitFor = async (want) => {
  let r;
  for (let i = 0; i < 8; i++) {
    await call('POST', `/api/t/${tid}/wallet/process`).catch(() => null);
    r = await read();
    if (r.object?.loyaltyPoints?.balance?.string === want) return r;
    await sleep(1500);
  }
  throw new Error(`object never reached ${want} (at ${r?.object?.loyaltyPoints?.balance?.string})`);
};
let g = await read();
for (let i = 0; i < 5 && !(g.object.messages ?? []).length; i++) { await sleep(2000); g = await read(); } // Google GET can lag an addMessage
save1({ tid, memberId: m.id, cardPage: `${BASE}/card#${cardToken}`, objectKeys: Object.keys(g.object ?? {}), objectMessages: g.object?.messages ?? null });
const barcode0 = JSON.stringify(g.object.barcode);
must(g.class.programName === 'Free cut after 8', `title "${g.class.programName}" (card name = shop name must not repeat)`);
must((g.class.textModulesData ?? []).length === 2, '2 text modules');
must(file(g.object.heroImage?.sourceUri?.uri) === 'huhperks-rings-00.png', 'hero 00');
must((g.object.messages ?? []).some((x) => x.id.startsWith('welcome_') && mt(x) === 'TEXT'), 'welcome note (TEXT) on the object');
step('Google GET after save', `0/8, title "${g.class.programName}", hero ${file(g.object.heroImage.sourceUri.uri)}, accountName ${g.object.accountName}, welcome note TEXT, links ${g.class.linksModuleData.uris.map((u) => u.description).join(' | ')}, merchantLocations ${JSON.stringify(g.class.merchantLocations)}`);

// ---------------------------------------------------------------- stamp, retry, double-tap, undo
const key = `e2e-${rnd()}${rnd()}`;
const v1 = await call('POST', `/api/t/${tid}/visits`, { memberId: m.id, checkoutRef: `e2e-chk-1-${RUN}` }, { 'idempotency-key': key });
g = await waitFor('1/8');
must(file(g.object.heroImage.sourceUri.uri) === 'huhperks-rings-01.png', 'hero 01');
step('stamp -> same object PATCHed', `1/8, hero ${file(g.object.heroImage.sourceUri.uri)}`);
const r1 = await call('POST', `/api/t/${tid}/visits`, { memberId: m.id, checkoutRef: `e2e-chk-1-${RUN}` }, { 'idempotency-key': key });
const [r2, r3] = await Promise.all([1, 2].map(() => call('POST', `/api/t/${tid}/visits`, { memberId: m.id, checkoutRef: `e2e-chk-1-${RUN}` }, { 'idempotency-key': `e2e-${rnd()}${rnd()}` })));
const proc = await call('POST', `/api/t/${tid}/wallet/process`);
g = await read();
must([r1, r2, r3].every((r) => r.member.stamps === 1) && proc.done === 0 && g.object.loyaltyPoints.balance.string === '1/8' && JSON.stringify(g.object.barcode) === barcode0, 'retry + double-tap changed nothing');
step('same-key retry + double-tap', 'stamps 1, no wallet job, same object, same QR');
await call('POST', `/api/t/${tid}/visits/${v1.visit.id}/reverse`, { reason: 'Staging e2e undo' });
g = await waitFor('0/8');
must(file(g.object.heroImage.sourceUri.uri) === 'huhperks-rings-00.png', 'undo hero 00');
step('undo stamp -> pass back to 0/8', `hero ${file(g.object.heroImage.sourceUri.uri)}`);

// ---------------------------------------------------------------- full card -> reward ready
for (let i = 1; i <= 8; i++) await call('POST', `/api/t/${tid}/visits`, { memberId: m.id, checkoutRef: `e2e-full-${i}-${RUN}` }, { 'idempotency-key': `e2e-${rnd()}${rnd()}` });
g = await waitFor('8/8');
// the reward-ready message is added right after the PATCH (same sync, after the response); Google's GET can lag it
for (let i = 0; i < 8 && !(g.object.messages ?? []).some((x) => x.id.startsWith('rr_')); i++) { await sleep(2000); g = await read(); }
const rr = (g.object.messages ?? []).filter((x) => x.id.startsWith('rr_'));
must(g.object.secondaryLoyaltyPoints?.balance?.int === 1, 'Rewards 1');
// TEXT_AND_NOTIFY unless this pass (object + class) already had 3 alerts in 24 h (same-day re-runs): then plain TEXT
must(rr.length === 1 && ['TEXT_AND_NOTIFY', 'TEXT'].includes(mt(rr[0])), `one reward-ready message (got ${JSON.stringify(rr.map((x) => x.messageType))})`);
step('full card', `8/8, ${g.object.secondaryLoyaltyPoints.label} ${g.object.secondaryLoyaltyPoints.balance.int}, hero ${file(g.object.heroImage.sourceUri.uri)}, reward-ready "${rr[0].body}" ${mt(rr[0])}, header "${rr[0].header}"`);
await call('POST', '/api/public/card/save', { cardToken, turnstileToken: TT }, {}, false); // re-save = re-sync
g = await read();
must((g.object.messages ?? []).filter((x) => x.id.startsWith('rr_') || x.id.startsWith('welcome_')).length === 2, 'no duplicate welcome / reward-ready after re-sync');
step('re-sync of the full card', 'no second welcome or reward-ready message');

// ---------------------------------------------------------------- redeem -> reset, then fill again for the device test
const red = await call('POST', `/api/t/${tid}/redemptions`, { memberId: m.id, redemptionRef: `e2e-red-${rnd()}` }, { 'idempotency-key': `e2e-${rnd()}${rnd()}` });
must(red.member.stamps === 0, 'redeem spends 8');
g = await waitFor('0/8');
must(!g.object.secondaryLoyaltyPoints && file(g.object.heroImage.sourceUri.uri) === 'huhperks-rings-00.png', 'Rewards cleared, hero 00');
step('redeem -> reset', `0/8, Rewards cleared, hero ${file(g.object.heroImage.sourceUri.uri)}`);

// ---------------------------------------------------------------- messages
// A reused shop (REUSE_OWNER=1 + TID) keeps every earlier run's consenting card, each with a saved pass, so "everyone"
// would reach them all (8 per send, the rest by the cron). The message checks target this run's card alone: it goes to
// one stamp away (stamps - 1) and the messages go to the "one away" audience; earlier runs leave their cards full or reset.
const STAMPS = cur.program.revision?.config?.stamps ?? 8;
for (let i = 1; i < STAMPS; i++) await call('POST', `/api/t/${tid}/visits`, { memberId: m.id, checkoutRef: `e2e-near-${i}-${RUN}` }, { 'idempotency-key': `e2e-${rnd()}${rnd()}` });
const AUD = 'one_away';
const now1 = await call('POST', `/api/t/${tid}/campaigns`, { audience: AUD, message: 'Late opening Friday till 9. See you then.', send: true });
// v4 round 5: campaigns go per pass, only to customers with consent (this one ticked it), never as a class message.
// notify depends on the pass's alerts in the last 24 h (Google: 3 per pass), so a re-run the same day may get TEXT
must(now1.status === 'sent' && now1.classMessages === 0 && now1.reachedPasses === 1 && now1.skippedNoConsent === 0 && now1.failures.length === 0, `send now (${JSON.stringify(now1)})`);
const sched = await call('POST', `/api/t/${tid}/campaigns`, { audience: AUD, message: 'Scheduled test, cancelled before it goes.', sendAt: Date.now() + 3 * 3600_000, send: true });
must(sched.status === 'scheduled', 'scheduled');
await call('POST', `/api/t/${tid}/campaigns/${sched.id}/cancel`);
step('messages: send now (alert) + scheduled then cancelled', `now: ${now1.status}/notify ${now1.notify}; later: ${sched.status} -> cancelled`);
await call('PUT', `/api/t/${tid}/settings/messaging`, { value: { quietFrom: 0, quietUntil: 23, maxPerWeek: 3 } });
const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Dublin', hour: 'numeric', hour12: false }).format(new Date())) % 24;
const quiet = await call('POST', `/api/t/${tid}/campaigns`, { audience: AUD, message: 'Quiet-hours test: added without an alert.', send: true });
must(quiet.notify === (hour === 23), `quiet hours -> no alert (hour ${hour}, notify ${quiet.notify})`);
await call('PUT', `/api/t/${tid}/settings/messaging`, { value: { quietFrom: 0, quietUntil: 0, maxPerWeek: 3 } });
const n2 = await call('POST', `/api/t/${tid}/campaigns`, { audience: AUD, message: 'Limit test two.', send: true });
const n3 = await call('POST', `/api/t/${tid}/campaigns`, { audience: AUD, message: 'Limit test three.', send: true });
const n4 = await call('POST', `/api/t/${tid}/campaigns`, { audience: AUD, message: 'Limit test four, no alert.', send: true });
// Out-of-quiet-hours sends: once one goes out as plain text, every later one does too; never more than 3 alerts; the
// 4th send in a row is always plain text. Every send must reach the consenting pass (no failures).
const seq = [now1, n2, n3, n4].map((x) => x.notify);
must([now1, n2, n3, n4].every((x) => x.status === 'sent' && x.classMessages === 0 && x.reachedPasses === 1 && x.failures.length === 0), `every send reached the consenting pass (${JSON.stringify([now1, n2, n3, n4].map((x) => x.failures))})`);
must(seq.filter(Boolean).length <= 3 && n4.notify === false && seq.every((v, i) => !(v && i > 0 && !seq[i - 1])), `3 alerts per 24 h then plain text (${seq})`);
let tooLong = null;
try { await call('POST', `/api/t/${tid}/campaigns`, { audience: AUD, message: 'x'.repeat(80), send: false }); } catch (e) { tooLong = String(e.message); }
must(tooLong && / -> 400 /.test(tooLong) && /VALIDATION/.test(tooLong), `80-character message refused (${String(tooLong).replace(/^.* -> /, '').slice(0, 120)})`);
g = await read();
step('messages: quiet hours + Google limit + length', `quiet -> notify ${quiet.notify}; alerts in order ${seq.join(',')} (4th plain text); 80 chars refused; class messages ${(g.class.messages ?? []).length} (campaigns never go on the class); pass keeps ${(g.object.messages ?? []).length}: ${(g.object.messages ?? []).map(mt).join(', ')}`);

// ---------------------------------------------------------------- settings / locations -> class
await call('PUT', `/api/t/${tid}/locations/${locationId}`, { name: 'Main shop', address: "O'Connell Street, Limerick", mapPoint: '52.6640, -8.6270', lockMessage: 'Your HuhPerks test card is here' });
await sleep(2500);
g = await read();
must(JSON.stringify(g.class.merchantLocations) === JSON.stringify([{ latitude: 52.664, longitude: -8.627 }]), `merchantLocations updated (${JSON.stringify(g.class.merchantLocations)})`);
step('location moved -> class merchantLocations', JSON.stringify(g.class.merchantLocations));
// Clearing the only map point leaves the shop with no locations: the class PATCH must send null and Google drops its list.
await call('PUT', `/api/t/${tid}/locations/${locationId}`, { name: 'Main shop', address: "O'Connell Street, Limerick", mapPoint: '', lockMessage: 'Your HuhPerks test card is here' });
for (let i = 0; i < 5; i++) { await sleep(2500); g = await read(); if (!g.class.merchantLocations?.length) break; }
must(!g.class.merchantLocations?.length, `merchantLocations cleared (${JSON.stringify(g.class.merchantLocations)})`);
step('location point cleared -> class merchantLocations gone', `readback ${'merchantLocations' in g.class ? JSON.stringify(g.class.merchantLocations) : '(absent)'}`);

// ---------------------------------------------------------------- leave the card full
for (let i = 1; i <= 8 - (STAMPS - 1); i++) await call('POST', `/api/t/${tid}/visits`, { memberId: m.id, checkoutRef: `e2e-again-${i}-${RUN}` }, { 'idempotency-key': `e2e-${rnd()}${rnd()}` });
g = await waitFor('8/8');
step('card left full', `8/8, hero ${file(g.object.heroImage.sourceUri.uri)}, messages on object: ${(g.object.messages ?? []).map((x) => x.id.split('_')[0]).join(',')}`);

if (process.env.OUT) {
  fs.writeFileSync(process.env.OUT, JSON.stringify({ base: BASE, ownerEmail: email, ownerPassword: password, tid, programId, memberId: m.id, memberCode: join.card.memberCode, cardPage: `${BASE}/card#${cardToken}`, joinPage: `${BASE}/j/${st.program.joinCode}`, objectId: g.object.id, classId: g.class.id, results }, null, 2));
  console.log('tester details written outside the repo');
}
