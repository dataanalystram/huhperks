/**
 * The REAL Google adapter running inside the Worker, with Google's HTTPS endpoints intercepted by
 * fetchMock. Proves request shapes, the 404->insert paths, JWT signing and versioned updates.
 * This is NOT live verification: no Google server is contacted.
 */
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

describe('Google mode (adapter in the Worker, Google endpoints mocked)', () => {
  it('join -> save -> stamp -> pass updated in place', async () => {
    const google = fetchMock.get('https://walletobjects.googleapis.com');
    const oauth = fetchMock.get('https://oauth2.googleapis.com');
    oauth.intercept({ path: '/token', method: 'POST' }).reply(200, { access_token: 'ya29.mock', expires_in: 3600 }).persist();

    await call('POST', '/api/auth/signup', { email: 'g@example.test', password: 'long-enough-pw', turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });
    const shop = await call('POST', '/api/shops', { program: { ...TEMPLATES.barber.defaults, stampsRequired: 8 } }, { 'idempotency-key': 'google-shop-0001' });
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
    const save = await call('POST', '/api/public/card/save', { cardToken: t, turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });
    expect(save.status).toBe(200);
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

  it('Google outage: visit is recorded, wallet sync stays pending and retries', async () => {
    // access token is cached in-isolate from the first test (same service account)
    const google = fetchMock.get('https://walletobjects.googleapis.com');
    cookie = '';
    await call('POST', '/api/auth/signup', { email: 'g2@example.test', password: 'long-enough-pw', turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });
    const shop = await call('POST', '/api/shops', { program: TEMPLATES.cafe.defaults }, { 'idempotency-key': 'google-shop-0002' });
    const tid = shop.json.tenantId;
    const st = await call('POST', `/api/t/${tid}/program/status`, { status: 'test' });
    const t = cardToken();
    const join = await call('POST', `/api/public/join/${st.json.program.joinCode}`, { cardToken: t, turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });
    google.intercept({ path: /\/loyaltyClass\//, method: 'PATCH' }).reply(200, {});
    google.intercept({ path: /\/loyaltyObject\//, method: 'PATCH' }).reply(200, {});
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

  it('Messages: "everyone" = addMessage on the class (TEXT_AND_NOTIFY); a shop edit PATCHes the class', async () => {
    const google = fetchMock.get('https://walletobjects.googleapis.com');
    cookie = '';
    await call('POST', '/api/auth/signup', { email: 'g3@example.test', password: 'long-enough-pw', turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });
    const shop = await call('POST', '/api/shops', { program: TEMPLATES.barber.defaults }, { 'idempotency-key': 'google-shop-0003' });
    const tid = shop.json.tenantId;
    await call('PUT', `/api/t/${tid}/settings/messaging`, { value: { quietFrom: 0, quietUntil: 0, maxPerWeek: 3 } });
    const st = await call('POST', `/api/t/${tid}/program/status`, { status: 'test' });
    const t = cardToken();
    await call('POST', `/api/public/join/${st.json.program.joinCode}`, { cardToken: t, turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });
    google.intercept({ path: /\/loyaltyClass\//, method: 'PATCH' }).reply(200, {});
    google.intercept({ path: /\/loyaltyObject\//, method: 'PATCH' }).reply(200, {});
    await call('POST', '/api/public/card/save', { cardToken: t, turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });
    const classId = `3388000000022222222.huhperks_${tid}_${st.json.program.id}`;
    let added: any;
    google.intercept({ path: `/walletobjects/v1/loyaltyClass/${encodeURIComponent(classId)}`, method: 'GET' }).reply(200, { id: classId, messages: [] });
    google.intercept({ path: `/walletobjects/v1/loyaltyClass/${encodeURIComponent(classId)}/addMessage`, method: 'POST', body: (b) => ((added = JSON.parse(b)), true) }).reply(200, {});
    const sent = await call('POST', `/api/t/${tid}/campaigns`, { audience: 'everyone', message: 'Open late Friday.', send: true });
    expect(sent.status).toBe(201);
    expect(sent.json).toMatchObject({ status: 'sent', classMessages: 1, reachedPasses: 1, notify: true });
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
    expect(shop.status).toBe(201);
    const tid = shop.json.tenantId;
    const st = await call('POST', `/api/t/${tid}/program/status`, { status: 'test' });
    const t = cardToken();
    const join = await call('POST', `/api/public/join/${st.json.program.joinCode}`, { cardToken: t, turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX', details: { firstName: 'Aoife', consent: true } });
    const code = join.json.card.memberCode;

    let saved: any;
    google.intercept({ path: /\/loyaltyClass\//, method: 'PATCH' }).reply(200, {});
    google.intercept({ path: /\/loyaltyObject\//, method: 'PATCH', body: (b) => ((saved = JSON.parse(b)), true) }).reply(200, {});
    await call('POST', '/api/public/card/save', { cardToken: t, turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });
    expect(saved.loyaltyPoints.balance.string).toBe('0/9');
    expect(saved.heroImage.sourceUri.uri).toMatch(/^https:\/\/perks\.test\/brand\/wallet\/themes\/coffee-rings-[0-9a-f]{8}\/huhperks-rings-00\.png$/);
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
    expect(patches[0].heroImage.sourceUri.uri).toMatch(/\/huhperks-rings-01\.png$/);
    expect(patches[0].heroImage.contentDescription.defaultValue.value).toBe('1 of 9 coffee stamps');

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
    expect(patches[1].heroImage.sourceUri.uri).toMatch(/\/huhperks-rings-02\.png$/);
    for (const p of [saved, ...patches]) {
      expect(p.id).toBe(objId);
      expect(p.barcode).toEqual({ type: 'QR_CODE', value: code, alternateText: code });
      expect(p.accountId).toBe(code);
    }
  });
});
