/**
 * The REAL Google adapter running inside the Worker, with Google's HTTPS endpoints intercepted by
 * fetchMock. Proves request shapes, the 404->insert paths, JWT signing and versioned updates.
 * This is NOT live verification: no Google server is contacted.
 */
import { headerHash } from '../../src/worker/services/wallet-auto';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createExecutionContext, env, fetchMock, waitOnExecutionContext } from 'cloudflare:test';
import { app } from '../../src/worker/index';
import { TEMPLATES } from '../../src/shared/program';
import { decodeJwt } from '../../src/worker/wallet/jwt';
import { cardToken } from './client';

let pem = '';
let pub: CryptoKey;
beforeAll(async () => {
  const kp = (await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const der = new Uint8Array((await crypto.subtle.exportKey('pkcs8', kp.privateKey)) as ArrayBuffer);
  pem = `-----BEGIN PRIVATE KEY-----\n${btoa(String.fromCharCode(...der)).replace(/(.{64})/g, '$1\n')}\n-----END PRIVATE KEY-----\n`;
  pub = kp.publicKey;
  fetchMock.activate();
  fetchMock.disableNetConnect();
  fetchMock.enableNetConnect('challenges.cloudflare.com'); // Turnstile Siteverify -> the test outboundService stand-in
});
afterEach(() => fetchMock.assertNoPendingInterceptors());

const ORIGIN = 'https://perks.test';
const genv = () => ({ ...env, WALLET_MODE: 'google', GOOGLE_WALLET_ISSUER_ID: '3388000000022222222', GOOGLE_WALLET_SA_EMAIL: 'huhperks-test@example.iam.gserviceaccount.com', GOOGLE_WALLET_SA_KEY: pem });

let cookie = '';
async function call(method: string, path: string, body?: unknown, extra: Record<string, string> = {}) {
  const ctx = createExecutionContext();
  const res = await app.fetch(new Request(`${ORIGIN}${path}`, { method, headers: { origin: ORIGIN, 'content-type': 'application/json', 'cf-connecting-ip': '10.7.7.7', ...(cookie ? { cookie } : {}), ...extra }, body: body ? JSON.stringify(body) : undefined }), genv() as never, ctx);
  await waitOnExecutionContext(ctx);
  const sc = res.headers.get('set-cookie');
  if (sc) cookie = /(__Host-hp_session=[^;]+)/.exec(sc)?.[1] ?? cookie;
  return { status: res.status, json: (await res.json()) as any };
}

async function verifySig(jwt: string) {
  const [h, p, s] = jwt.split('.');
  const sig = Uint8Array.from(atob(s!.replace(/-/g, '+').replace(/_/g, '/')), (ch) => ch.charCodeAt(0));
  return crypto.subtle.verify('RSASSA-PKCS1-v1_5', pub, sig, new TextEncoder().encode(`${h}.${p}`));
}

/** The one-time welcome note added on first save (GET the object, then addMessage). Returns the captured message. */
function welcomeIntercept(google: ReturnType<typeof fetchMock.get>) {
  const got: { message?: any } = {};
  google.intercept({ path: /\/loyaltyObject\/[^/]+$/, method: 'GET' }).reply(200, { messages: [] });
  google.intercept({ path: /\/loyaltyObject\/[^/]+\/addMessage$/, method: 'POST', body: (b) => ((got.message = JSON.parse(b).message), true) }).reply(200, {});
  return got;
}

describe('Google mode (adapter in the Worker, Google endpoints mocked)', () => {
  it('join -> save -> stamp -> pass updated in place', async () => {
    const google = fetchMock.get('https://walletobjects.googleapis.com');
    const oauth = fetchMock.get('https://oauth2.googleapis.com');
    oauth.intercept({ path: '/token', method: 'POST' }).reply(200, { access_token: 'ya29.mock', expires_in: 3600 }).persist();

    await call('POST', '/api/auth/signup', { email: 'g@example.test', password: 'long-enough-pw', turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });
    const shop = await call('POST', '/api/shops', { program: { ...TEMPLATES.barber.defaults, stampsRequired: 8 } }, { 'idempotency-key': 'google-shop-0001' });
    await call('PUT', `/api/t/${shop.json.tenantId}/settings/join_page`, { value: { welcomeStamp: false } }); // these count paid stamps from 0
    const tid = shop.json.tenantId;
    // live is blocked until the issuer check passes; the check is a read-only list call
    google.intercept({ path: /\/walletobjects\/v1\/loyaltyClass\?issuerId=/, method: 'GET' }).reply(200, { resources: [] });
    const live = await call('POST', `/api/t/${tid}/program/status`, { status: 'live' });
    expect(live.status).toBe(200);
    expect(live.json.program.status).toBe('live');

    const t = cardToken();
    const join = await call('POST', `/api/public/join/${live.json.program.joinCode}`, { cardToken: t, turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });
    expect(join.json.card.wallet.mode).toBe('google');

    let classBody: any, objectBody: any;
    google.intercept({ path: /\/loyaltyClass\//, method: 'PATCH' }).reply(404, {});
    google.intercept({ path: '/walletobjects/v1/loyaltyClass', method: 'POST', body: (b) => ((classBody = JSON.parse(b)), true) }).reply(200, {});
    google.intercept({ path: /\/loyaltyObject\//, method: 'PATCH' }).reply(404, {});
    google.intercept({ path: '/walletobjects/v1/loyaltyObject', method: 'POST', body: (b) => ((objectBody = JSON.parse(b)), true) }).reply(200, {});
    const welcome = welcomeIntercept(google);
    const save = await call('POST', '/api/public/card/save', { cardToken: t, turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });
    expect(save.status).toBe(200);
    // first save adds the welcome note once, as plain TEXT (no alert), headed with the shop name
    expect(welcome.message).toMatchObject({ messageType: 'TEXT', body: 'Thanks for joining. Show this card at the counter on every visit.' });
    expect(welcome.message.id).toMatch(/^welcome_mbr_/);
    const jwt = save.json.saveUrl.replace('https://pay.google.com/gp/v/save/', '');
    expect(await verifySig(jwt)).toBe(true);
    const { payload } = decodeJwt(jwt);
    expect(payload).toMatchObject({ iss: 'huhperks-test@example.iam.gserviceaccount.com', aud: 'google', typ: 'savetowallet', origins: [ORIGIN] });
    const objId = (payload.payload as any).loyaltyObjects[0].id;
    expect(objId).toMatch(new RegExp(`^3388000000022222222\\.huhperks_${tid}_mbr_`));
    expect(classBody).toMatchObject({ countryCode: 'IE', reviewStatus: 'UNDER_REVIEW' });
    expect(objectBody).toMatchObject({ id: objId, state: 'ACTIVE', loyaltyPoints: { balance: { string: '0/8' } } });

    // staff confirms one paid visit -> the SAME object is PATCHed to 1/8
    const lookup = await call('POST', `/api/t/${tid}/lookup`, { code: join.json.card.memberCode });
    let patched: any;
    google.intercept({ path: `/walletobjects/v1/loyaltyObject/${encodeURIComponent(objId)}`, method: 'PATCH', body: (b) => ((patched = JSON.parse(b)), true) }).reply(200, {});
    const v = await call('POST', `/api/t/${tid}/visits`, { memberId: lookup.json.member.id, checkoutRef: 'g-chk-1' }, { 'idempotency-key': 'google-visit-0001' });
    expect(v.status).toBe(201);
    expect(patched.loyaltyPoints.balance.string).toBe('1/8');
    expect(patched.id).toBe(objId);
    // duplicate checkout -> no extra stamp, no extra Google call (no interceptor registered)
    const dup = await call('POST', `/api/t/${tid}/visits`, { memberId: lookup.json.member.id, checkoutRef: 'g-chk-1' }, { 'idempotency-key': 'google-visit-0002' });
    expect(dup.json.member.stamps).toBe(1);
    // undo -> 0/8 on the same object
    let undone: any;
    google.intercept({ path: `/walletobjects/v1/loyaltyObject/${encodeURIComponent(objId)}`, method: 'PATCH', body: (b) => ((undone = JSON.parse(b)), true) }).reply(200, {});
    await call('POST', `/api/t/${tid}/visits/${v.json.visit.id}/reverse`, { reason: 'test undo' });
    expect(undone.loyaltyPoints.balance.string).toBe('0/8');
  });

  // v3.2 root cause of Ram's groomer pass: the card was prepared while staging ran the SIMULATED wallet, so its
  // wallet_refs row kept the mock provider + fake issuer ids after the switch to Google. Stamps then went to an object
  // whose class never existed on Google ("object insert 404", dead jobs). Now: no push to a foreign ref, and the next
  // save re-points the ref to Google's ids and creates class + object with the current balance.
  it('a card prepared in simulated mode is re-pointed to Google on its next save (no dead 404 jobs)', async () => {
    const google = fetchMock.get('https://walletobjects.googleapis.com');
    cookie = '';
    await call('POST', '/api/auth/signup', { email: 'g6@example.test', password: 'long-enough-pw', turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });
    const program = { template: 'beauty', shopName: 'Pet Business Test', accent: '#B8F000', stampIcon: 'mark', stampsRequired: 6, rewardText: 'A free nail trim', rewardTerms: 'One stamp per paid visit.', bookingUrl: null };
    const shop = await call('POST', '/api/shops', { program, v2: { kind: 'stamps', config: { stamps: 6, reward: 'A free nail trim', earn: { cooldownHours: 0 } }, design: { cardColor: '#0F3B2E', stampColor: '#B8F000', background: 'pattern', pattern: 'rings', symbol: 'paw' }, placeType: 'pet' } }, { 'idempotency-key': 'google-shop-0006' });
    await call('PUT', `/api/t/${shop.json.tenantId}/settings/join_page`, { value: { welcomeStamp: false } }); // these count paid stamps from 0
    const tid = shop.json.tenantId;
    await call('PUT', `/api/t/${tid}/automations/welcome`, { enabled: false, config: { message: 'Hi' } });
    const st = await call('POST', `/api/t/${tid}/program/status`, { status: 'test' });
    const t = cardToken();
    const join = await call('POST', `/api/public/join/${st.json.program.joinCode}`, { cardToken: t, turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });
    const memberId = (await call('POST', `/api/t/${tid}/lookup`, { code: join.json.card.memberCode })).json.member.id;
    // what staging held for Ram's member: a mock ref with the fake issuer
    await env.DB.prepare(`INSERT INTO wallet_refs (member_id, tenant_id, provider, class_id, object_id, created_at) VALUES (?, ?, 'mock', ?, ?, ?)`)
      .bind(memberId, tid, `3388000000000000000.hp-stg-${st.json.program.id}`, `3388000000000000000.hp-stg-${memberId}`, Date.now()).run();
    // a stamp in Google mode: no Google call at all (no interceptor registered), job finishes instead of dying
    await call('POST', `/api/t/${tid}/visits`, { memberId, checkoutRef: 'stale-ref-1' }, { 'idempotency-key': 'stale-ref-visit-1' });
    const job = await env.DB.prepare(`SELECT status, last_error FROM outbox WHERE member_id = ? ORDER BY created_at DESC LIMIT 1`).bind(memberId).first<{ status: string; last_error: string }>();
    expect(job?.status).toBe('done');
    expect(job?.last_error).toContain('ref from mock');
    // save: class + object created on Google with the generated paw hero and the current balance, ref re-pointed
    let classBody: any, objectBody: any;
    google.intercept({ path: /\/loyaltyClass\//, method: 'PATCH' }).reply(404, {});
    google.intercept({ path: '/walletobjects/v1/loyaltyClass', method: 'POST', body: (b) => ((classBody = JSON.parse(b)), true) }).reply(200, {});
    google.intercept({ path: /\/loyaltyObject\//, method: 'PATCH' }).reply(404, {});
    google.intercept({ path: '/walletobjects/v1/loyaltyObject', method: 'POST', body: (b) => ((objectBody = JSON.parse(b)), true) }).reply(200, {});
    const save = await call('POST', '/api/public/card/save', { cardToken: t });
    expect(save.status, JSON.stringify(save.json)).toBe(200);
    const ref = await env.DB.prepare(`SELECT provider, class_id, object_id, saved_at FROM wallet_refs WHERE member_id = ?`).bind(memberId).first<any>();
    expect(ref.provider).toBe('google');
    expect(ref.object_id).toBe(`3388000000022222222.huhperks_${tid}_${memberId}`);
    expect(ref.class_id).toBe(`3388000000022222222.huhperks_${tid}_${st.json.program.id}`);
    // v3.2 hero layering: the card's line pattern (default Arcade Rings, stamp-colour lines at the default intensity) is in the hero
    expect(classBody.heroImage.sourceUri.uri).toBe('https://perks.test/brand/wallet/gen/google-v1/stamps/check/rings/0f3b2e/round/-/v2/s-0f3b2e-b8f000-paw-6-0-rings-b8f000-32.png');
    expect(objectBody.heroImage.sourceUri.uri).toBe('https://perks.test/brand/wallet/gen/google-v1/stamps/check/rings/0f3b2e/round/-/v2/s-0f3b2e-b8f000-paw-6-1-rings-b8f000-32.png');
    expect(objectBody.loyaltyPoints.balance.string).toBe('1/6');
    const jwt = decodeJwt(new URL(save.json.saveUrl).pathname.split('/').pop()!) as any;
    expect(jwt.payload.payload.loyaltyObjects[0]).toEqual({ id: ref.object_id, classId: ref.class_id });
    expect(jwt.payload.origins).toEqual(['https://perks.test']);
  });

  it('Google outage: visit is recorded, wallet sync stays pending and retries', async () => {
    // access token is cached in-isolate from the first test (same service account)
    const google = fetchMock.get('https://walletobjects.googleapis.com');
    cookie = '';
    await call('POST', '/api/auth/signup', { email: 'g2@example.test', password: 'long-enough-pw', turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });
    const shop = await call('POST', '/api/shops', { program: TEMPLATES.cafe.defaults }, { 'idempotency-key': 'google-shop-0002' });
    await call('PUT', `/api/t/${shop.json.tenantId}/settings/join_page`, { value: { welcomeStamp: false } }); // these count paid stamps from 0
    const tid = shop.json.tenantId;
    const st = await call('POST', `/api/t/${tid}/program/status`, { status: 'test' });
    const t = cardToken();
    const join = await call('POST', `/api/public/join/${st.json.program.joinCode}`, { cardToken: t, turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });
    google.intercept({ path: /\/loyaltyClass\//, method: 'PATCH' }).reply(200, {});
    google.intercept({ path: /\/loyaltyObject\//, method: 'PATCH' }).reply(200, {});
    welcomeIntercept(google);
    await call('POST', '/api/public/card/save', { cardToken: t, turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });
    const lookup = await call('POST', `/api/t/${tid}/lookup`, { code: join.json.card.memberCode });
    google.intercept({ path: /\/loyaltyObject\//, method: 'PATCH' }).reply(503, {});
    const v = await call('POST', `/api/t/${tid}/visits`, { memberId: lookup.json.member.id, checkoutRef: 'g2-chk-1' }, { 'idempotency-key': 'google-visit-0003' });
    expect(v.status).toBe(201);
    expect(v.json.member.stamps).toBe(1);
    const card = await call('POST', '/api/public/card', { cardToken: t, turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });
    expect(card.json.card.wallet.syncPending).toBe(true);
    const job = await env.DB.prepare(`SELECT status, attempts, last_error FROM outbox WHERE tenant_id = ? ORDER BY created_at DESC`).bind(tid).first();
    expect(job).toMatchObject({ status: 'pending', attempts: 1, last_error: 'object patch 503' });
    // recovery
    google.intercept({ path: /\/loyaltyObject\//, method: 'PATCH' }).reply(200, {});
    const p = await call('POST', `/api/t/${tid}/wallet/process`);
    expect(p.json.done).toBe(1);
    expect((await call('POST', '/api/public/card', { cardToken: t })).json.card.wallet.syncPending).toBe(false);
  });

  it('Messages: "everyone" = addMessage on each consenting pass (TEXT_AND_NOTIFY), never on the class; a shop edit PATCHes the class', async () => {
    const google = fetchMock.get('https://walletobjects.googleapis.com');
    cookie = '';
    await call('POST', '/api/auth/signup', { email: 'g3@example.test', password: 'long-enough-pw', turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });
    const shop = await call('POST', '/api/shops', { program: TEMPLATES.barber.defaults }, { 'idempotency-key': 'google-shop-0003' });
    await call('PUT', `/api/t/${shop.json.tenantId}/settings/join_page`, { value: { welcomeStamp: false } }); // these count paid stamps from 0
    const tid = shop.json.tenantId;
    await call('PUT', `/api/t/${tid}/settings/messaging`, { value: { quietFrom: 0, quietUntil: 0, maxPerWeek: 3 } });
    const st = await call('POST', `/api/t/${tid}/program/status`, { status: 'test' });
    const t = cardToken();
    await call('POST', `/api/public/join/${st.json.program.joinCode}`, { cardToken: t, turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX', details: { firstName: 'Niamh', consent: true, marketing: true } });
    google.intercept({ path: /\/loyaltyClass\//, method: 'PATCH' }).reply(200, {});
    google.intercept({ path: /\/loyaltyObject\//, method: 'PATCH' }).reply(200, {});
    welcomeIntercept(google);
    await call('POST', '/api/public/card/save', { cardToken: t, turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });
    const classId = `3388000000022222222.huhperks_${tid}_${st.json.program.id}`;
    let added: any;
    google.intercept({ path: /\/loyaltyObject\/[^/]+$/, method: 'GET' }).reply(200, { messages: [] });
    google.intercept({ path: /\/loyaltyObject\/[^/]+\/addMessage$/, method: 'POST', body: (b) => ((added = JSON.parse(b)), true) }).reply(200, {});
    const sent = await call('POST', `/api/t/${tid}/campaigns`, { audience: 'everyone', message: 'Open late Friday.', send: true });
    expect(sent.status).toBe(201);
    expect(sent.json).toMatchObject({ status: 'sent', classMessages: 0, reachedPasses: 1, skippedNoConsent: 0, notify: true });
    expect(sent.json.failures).toEqual([]); // no class addMessage is intercepted, so one would have failed here
    expect(added.message).toMatchObject({ id: sent.json.id, body: 'Open late Friday.', messageType: 'TEXT_AND_NOTIFY' });
    // Shop details change -> class PATCH carrying the new address as a "Find Us" map link (after the response, via waitUntil)
    let patched: any;
    google.intercept({ path: `/walletobjects/v1/loyaltyClass/${encodeURIComponent(classId)}`, method: 'PATCH', body: (b) => ((patched = JSON.parse(b)), true) }).reply(200, {});
    await call('PUT', `/api/t/${tid}/settings/details`, { value: { address: '1 Main St, Limerick' } });
    expect(patched.linksModuleData.uris.find((x: any) => x.id === 'map')).toEqual({ id: 'map', description: 'Find Us', uri: 'https://maps.google.com/?q=1%20Main%20St%2C%20Limerick' });
    expect(patched.textModulesData.map((x: any) => x.id)).toEqual(['reward', 'terms']);
    expect(patched.messages).toBeUndefined();
  });

  it('one confirmed checkout = one PATCH of the SAME object (hero for the new balance + loyaltyPoints); retries add nothing; QR never changes', async () => {
    const google = fetchMock.get('https://walletobjects.googleapis.com');
    cookie = '';
    await call('POST', '/api/auth/signup', { email: 'g4@example.test', password: 'long-enough-pw', turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });
    // Test data only: a coffee card in the reference "Arcade Rings" design (9 stamps), which has pre-rendered artwork.
    const program = { ...TEMPLATES.cafe.defaults, shopName: 'Test Coffee', stampsRequired: 9, rewardText: 'A free coffee' };
    const shop = await call('POST', '/api/shops', { program, v2: { kind: 'stamps', config: { stamps: 9, reward: 'A free coffee', earn: { cooldownHours: 0 } }, design: { cardColor: '#191918', stampColor: '#D5FF39', background: 'pattern', pattern: 'rings', symbol: 'cup' }, placeType: 'cafe' } }, { 'idempotency-key': 'google-shop-0004' });
    await call('PUT', `/api/t/${shop.json.tenantId}/settings/join_page`, { value: { welcomeStamp: false } }); // these count paid stamps from 0
    expect(shop.status).toBe(201);
    const tid = shop.json.tenantId;
    const st = await call('POST', `/api/t/${tid}/program/status`, { status: 'test' });
    const t = cardToken();
    const join = await call('POST', `/api/public/join/${st.json.program.joinCode}`, { cardToken: t, turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX', details: { firstName: 'Aoife', consent: true, marketing: true } });
    const code = join.json.card.memberCode;

    let saved: any;
    google.intercept({ path: /\/loyaltyClass\//, method: 'PATCH' }).reply(200, {});
    google.intercept({ path: /\/loyaltyObject\//, method: 'PATCH', body: (b) => ((saved = JSON.parse(b)), true) }).reply(200, {});
    welcomeIntercept(google);
    await call('POST', '/api/public/card/save', { cardToken: t, turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });
    expect(saved.loyaltyPoints.balance.string).toBe('0/9');
    expect(saved.heroImage.sourceUri.uri).toMatch(/^https:\/\/perks\.test\/brand\/wallet\/gen\/google-v1\/stamps\/.*\/s-.*-9-0-.*\.png$/);
    expect(saved.accountName).toBe('Aoife');
    const objId = saved.id;

    // Count every PATCH to this object from here on.
    const patches: any[] = [];
    google.intercept({ path: `/walletobjects/v1/loyaltyObject/${encodeURIComponent(objId)}`, method: 'PATCH', body: (b) => (patches.push(JSON.parse(b)), true) }).reply(200, {}).persist();
    const lookup = await call('POST', `/api/t/${tid}/lookup`, { code });
    const memberId = lookup.json.member.id;
    const visit = (key: string, ref = 'coffee-chk-1') => call('POST', `/api/t/${tid}/visits`, { memberId, checkoutRef: ref }, { 'idempotency-key': key });

    const first = await visit('coffee-visit-0001');
    expect(first.status).toBe(201);
    expect(first.json.member.stamps).toBe(1);
    expect(patches).toHaveLength(1);
    expect(patches[0].id).toBe(objId); // the same pass, updated in place
    expect(patches[0].loyaltyPoints.balance.string).toBe('1/9');
    expect(patches[0].heroImage.sourceUri.uri).toMatch(/\/google-v1\/stamps\/.*\/s-.*-9-1-.*\.png$/);
    expect(patches[0].heroImage.contentDescription.defaultValue.value).toBe('1 of 9 stamps');

    // Retry with the SAME idempotency key (network retry): replayed answer, no stamp, no PATCH.
    const replay = await visit('coffee-visit-0001');
    expect(replay.json.member.stamps).toBe(1);
    // Double-tap: same checkout, new keys, sent together: still one stamp, still one PATCH.
    const [a, b] = await Promise.all([visit('coffee-visit-0002'), visit('coffee-visit-0003')]);
    expect([a.json.member.stamps, b.json.member.stamps]).toEqual([1, 1]);
    await call('POST', `/api/t/${tid}/wallet/process`);
    expect(patches).toHaveLength(1);
    const visits = await env.DB.prepare(`SELECT COUNT(*) AS n FROM visits WHERE member_id = ? AND status = 'recorded'`).bind(memberId).first<{ n: number }>();
    expect(visits?.n).toBe(1);
    const jobs = await env.DB.prepare(`SELECT COUNT(*) AS n FROM outbox WHERE member_id = ?`).bind(memberId).first<{ n: number }>();
    expect(jobs?.n).toBe(1);

    // A second, different checkout -> exactly one more PATCH, hero 02, same object, same QR.
    await visit('coffee-visit-0004', 'coffee-chk-2');
    expect(patches).toHaveLength(2);
    expect(patches[1].loyaltyPoints.balance.string).toBe('2/9');
    expect(patches[1].heroImage.sourceUri.uri).toMatch(/\/google-v1\/stamps\/.*\/s-.*-9-2-.*\.png$/);
    for (const p of [saved, ...patches]) {
      expect(p.id).toBe(objId);
      expect(p.barcode).toEqual({ type: 'QR_CODE', value: code, alternateText: code });
      expect(p.accountId).toBe(code);
    }
  });
  it('full card: hero switches to the full picture, Rewards 1, one reward-ready alert per cycle (never re-sent on retry)', async () => {
    const google = fetchMock.get('https://walletobjects.googleapis.com');
    cookie = '';
    await call('POST', '/api/auth/signup', { email: 'g5@example.test', password: 'long-enough-pw', turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });
    const program = { ...TEMPLATES.barber.defaults, shopName: 'Test Barbers', stampsRequired: 8, rewardText: 'A free cut' };
    const shop = await call('POST', '/api/shops', { program, v2: { kind: 'stamps', config: { stamps: 8, reward: 'A free cut', earn: { cooldownHours: 0 }, moment: { thankYouStamps: 0 } }, design: { cardColor: '#1B2A41', stampColor: '#E9B44C', background: 'pattern', pattern: 'rings', symbol: 'scissors' }, placeType: 'barber' } }, { 'idempotency-key': 'google-shop-0005' });
    await call('PUT', `/api/t/${shop.json.tenantId}/settings/join_page`, { value: { welcomeStamp: false } }); // these count paid stamps from 0
    const tid = shop.json.tenantId;
    await call('PUT', `/api/t/${tid}/settings/messaging`, { value: { quietFrom: 0, quietUntil: 0, maxPerWeek: 3 } }); // no quiet hours
    await call('PUT', `/api/t/${tid}/automations/welcome`, { enabled: false, config: { message: 'Hi' } });
    const st = await call('POST', `/api/t/${tid}/program/status`, { status: 'test' });
    const t = cardToken();
    const join = await call('POST', `/api/public/join/${st.json.program.joinCode}`, { cardToken: t, turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });
    google.intercept({ path: /\/loyaltyClass\//, method: 'PATCH' }).reply(200, {});
    const patches: any[] = [];
    const memberId = (await call('POST', `/api/t/${tid}/lookup`, { code: join.json.card.memberCode })).json.member.id;
    const objectId = `3388000000022222222.huhperks_${tid}_${memberId}`;
    google.intercept({ path: '/walletobjects/v1/loyaltyObject/' + encodeURIComponent(objectId), method: 'PATCH', body: (b) => (patches.push(JSON.parse(b)), true) }).reply(200, {}).persist();
    await call('POST', '/api/public/card/save', { cardToken: t, turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });
    for (let i = 1; i <= 7; i++) await call('POST', `/api/t/${tid}/visits`, { memberId, checkoutRef: `full-${i}` }, { 'idempotency-key': `full-visit-000${i}` });
    expect(patches.at(-1).loyaltyPoints.balance.string).toBe('7/8');
    expect(patches.at(-1).secondaryLoyaltyPoints).toBeNull();
    // the 8th stamp fills the card: PATCH with the full-card hero + Rewards 1, then ONE reward-ready message with an alert
    // (undici may call a body matcher more than once per request, so captured bodies are keyed by message id; the
    // single wallet_messages row below and the absence of further interceptors prove exactly one send)
    const addedById = new Map<string, any>();
    google.intercept({ path: /\/loyaltyObject\/[^/]+$/, method: 'GET' }).reply(200, { messages: [] });
    google.intercept({ path: /\/loyaltyObject\/[^/]+\/addMessage$/, method: 'POST', body: (b) => (addedById.set(JSON.parse(b).message.id, JSON.parse(b).message), true) }).reply(200, {});
    await call('POST', `/api/t/${tid}/visits`, { memberId, checkoutRef: 'full-8' }, { 'idempotency-key': 'full-visit-0008' });
    const full = patches.at(-1);
    expect(full.loyaltyPoints.balance.string).toBe('8/8');
    expect(full.secondaryLoyaltyPoints).toEqual({ label: 'Rewards', balance: { int: 1 } });
    expect(full.heroImage.sourceUri.uri).toMatch(/\/google-v1\/stamps\/.*\/s-.*-8-8-.*\.png$/); // static PNG: no motion unless the shop is listed
    const added = [...addedById.values()];
    // ids carry a short hash of the header (the shop name), so a renamed shop's old message is recognised (#13)
    const rrId = `rr_${memberId}_0_${await headerHash('Test Barbers')}`;
    expect(added.map((m) => `${m.id} ${m.messageType}`)).toEqual([`${rrId} TEXT_AND_NOTIFY`]);
    expect(added[0]).toMatchObject({ header: 'Test Barbers', messageType: 'TEXT_AND_NOTIFY', body: "That's your card full. Your reward is waiting at the counter." });
    expect(added[0].id).toBe(rrId);
    // re-sync of the same full card (owner "process now" after a retry) does not send it again (no interceptor left)
    await call('POST', `/api/public/card/save`, { cardToken: t, turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });
    expect(added).toHaveLength(1);
    const rows = await env.DB.prepare(`SELECT message_id, notify FROM wallet_messages WHERE tenant_id = ?`).bind(tid).all<{ message_id: string; notify: number }>();
    expect(rows.results).toEqual([{ message_id: rrId, notify: 1 }]);
    // redeem -> back to 0/8, Rewards cleared with null, empty-card hero, and the "card full" message comes off (#13)
    google.intercept({ path: /\/loyaltyObject\/[^/]+$/, method: 'GET' }).reply(200, { messages: [{ id: rrId, header: 'Test Barbers', body: 'full' }] });
    const red = await call('POST', `/api/t/${tid}/redemptions`, { memberId, redemptionRef: 'full-red-1' }, { 'idempotency-key': 'full-redeem-0001' });
    expect(red.status).toBe(201);
    const balance = patches.filter((p) => p.loyaltyPoints).at(-1);
    expect(balance.loyaltyPoints.balance.string).toBe('0/8');
    expect(balance.secondaryLoyaltyPoints).toBeNull();
    expect(balance.heroImage.sourceUri.uri).toMatch(/\/google-v1\/stamps\/.*\/s-.*-8-0-.*\.png$/);
    expect(patches.at(-1)).toEqual({ messages: [] });
    const after = await env.DB.prepare(`SELECT detail FROM wallet_messages WHERE tenant_id = ? AND message_id = ?`).bind(tid, rrId).first<{ detail: string }>();
    expect(after!.detail).toBe('withdrawn');
  });

});

describe('Challenge Google pass layout', () => {
  it('updates the same barcode and object with streak and Today from join through first check-in', async () => {
    const google = fetchMock.get('https://walletobjects.googleapis.com');
    cookie = '';
    await call('POST', '/api/auth/signup', { email: 'challenge-parity@example.test', password: 'long-enough-pw', turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });
    const shop = await call('POST', '/api/shops', { program: { ...TEMPLATES.barber.defaults, shopName: 'Gym' },
      v2: { kind: 'challenge', config: { days: 30, reward: 'A free bath', layout: 'weeks', countAfterMinutes: 0, closedWeekdays: [] }, design: {} },
    }, { 'idempotency-key': 'g-challenge-parity-shop' });
    expect(shop.status).toBe(201);
    const tid = shop.json.tenantId;
    await call('PUT', `/api/t/${tid}/automations/welcome`, { enabled: false, config: { message: 'Hi' } });
    const setup = await call('POST', `/api/t/${tid}/program/status`, { status: 'test' });
    const token = cardToken();
    const join = await call('POST', `/api/public/join/${setup.json.program.joinCode}`, { cardToken: token, turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });
    let cls: any, first: any, next: any;
    google.intercept({ path: /\/loyaltyClass\//, method: 'PATCH', body: b => ((cls = JSON.parse(b)), true) }).reply(200, {});
    google.intercept({ path: /\/loyaltyObject\//, method: 'PATCH', body: b => ((first = JSON.parse(b)), true) }).reply(200, {});
    const save = await call('POST', '/api/public/card/save', { cardToken: token });
    expect(save.status).toBe(200);
    expect(cls.programName).toBe('30-Day Challenge');
    expect(first.loyaltyPoints.balance.string).toBe('0/30');
    expect(first.secondaryLoyaltyPoints.balance.string).toBe('Check in');
    expect(first.textModulesData).toEqual([{ id: 'streak', header: 'Streak', body: '0 days' }]);
    expect(first.heroImage.sourceUri.uri).toContain('-30-0-');
    const lookup = await call('POST', `/api/t/${tid}/lookup`, { code: join.json.card.memberCode });
    google.intercept({ path: '/walletobjects/v1/loyaltyObject/' + encodeURIComponent(first.id), method: 'PATCH', body: b => ((next = JSON.parse(b)), true) }).reply(200, {});
    const check = await call('POST', `/api/t/${tid}/members/${lookup.json.member.id}/checkin`, {});
    expect(check.status).toBe(201);
    expect(next.id).toBe(first.id);
    expect(next.barcode).toEqual(first.barcode);
    expect(next.loyaltyPoints.balance.string).toBe('1/30');
    expect(next.secondaryLoyaltyPoints.balance.string).toBe('Counted');
    expect(next.textModulesData[0].body).toBe('1 day');
    expect(next.heroImage.sourceUri.uri).toContain('-30-1-');
  });
});
