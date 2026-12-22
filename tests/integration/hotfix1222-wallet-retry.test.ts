/**
 * Hotfix 22 Dec 2026: Google answers 400 "Image cannot be loaded" while our compact artwork cannot be served (cold
 * render, Cloudflare 1102). The REAL Google adapter (endpoints mocked with fetchMock) must keep that push pending and
 * the CRON (runMaintenance, what `scheduled` runs every 5 minutes) must land it on a later pass, with nobody pressing
 * "process queue". The stored last_error carries Google's cleaned message while pending and is cleared once it lands.
 */
import { beforeAll, afterEach, describe, expect, it } from 'vitest';
import { createExecutionContext, env, fetchMock, waitOnExecutionContext } from 'cloudflare:test';
import { app, runMaintenance } from '../../src/worker/index';
import { TEMPLATES } from '../../src/shared/program';
import { cardToken } from './client';

let pem = '';
beforeAll(async () => {
  const kp = (await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const der = new Uint8Array((await crypto.subtle.exportKey('pkcs8', kp.privateKey)) as ArrayBuffer);
  pem = `-----BEGIN PRIVATE KEY-----\n${btoa(String.fromCharCode(...der)).replace(/(.{64})/g, '$1\n')}\n-----END PRIVATE KEY-----\n`;
  fetchMock.activate();
  fetchMock.disableNetConnect();
  fetchMock.enableNetConnect('challenges.cloudflare.com');
});
afterEach(() => fetchMock.assertNoPendingInterceptors());

const ORIGIN = 'https://perks.test';
const genv = () => ({ ...env, WALLET_MODE: 'google', GOOGLE_WALLET_ISSUER_ID: '3388000000022222222', GOOGLE_WALLET_SA_EMAIL: 'huhperks-test@example.iam.gserviceaccount.com', GOOGLE_WALLET_SA_KEY: pem });
let cookie = '';
async function call(method: string, path: string, body?: unknown, extra: Record<string, string> = {}) {
  const ctx = createExecutionContext();
  const res = await app.fetch(new Request(`${ORIGIN}${path}`, { method, headers: { origin: ORIGIN, 'content-type': 'application/json', 'cf-connecting-ip': '10.7.7.9', ...(cookie ? { cookie } : {}), ...extra }, body: body ? JSON.stringify(body) : undefined }), genv() as never, ctx);
  await waitOnExecutionContext(ctx);
  const sc = res.headers.get('set-cookie');
  if (sc) cookie = /(__Host-hp_session=[^;]+)/.exec(sc)?.[1] ?? cookie;
  return { status: res.status, json: (await res.json()) as any };
}

const IMAGE_400 = { error: { code: 400, message: 'Image cannot be loaded. Invalid image URL: https://perks.test/brand/wallet/gen/google-v1/stamps/check/rings/0f3b2e/s/-/v4/x?cb=1 for object 3388000000022222222.huhperks_ten_x', status: 'INVALID_ARGUMENT' } };

describe('transient "Image cannot be loaded" recovers on a later cron pass (hotfix 22 Dec 2026)', () => {
  it('stamp -> Google 400 image error -> pending with backoff -> cron lands it in place, last_error cleared', async () => {
    const google = fetchMock.get('https://walletobjects.googleapis.com');
    const oauth = fetchMock.get('https://oauth2.googleapis.com');
    oauth.intercept({ path: '/token', method: 'POST' }).reply(200, { access_token: 'ya29.mock', expires_in: 3600 }).persist();
    await call('POST', '/api/auth/signup', { email: 'hotfix-retry@example.test', password: 'long-enough-pw', turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });
    const shop = await call('POST', '/api/shops', { program: TEMPLATES.cafe.defaults }, { 'idempotency-key': 'hotfix-shop-0001' });
    const tid = shop.json.tenantId;
    await call('PUT', `/api/t/${tid}/settings/join_page`, { value: { welcomeStamp: false } });
    await call('PUT', `/api/t/${tid}/automations/welcome`, { enabled: false, config: { message: 'Hi' } });
    const st = await call('POST', `/api/t/${tid}/program/status`, { status: 'test' });
    const t = cardToken();
    const join = await call('POST', `/api/public/join/${st.json.program.joinCode}`, { cardToken: t, turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });
    google.intercept({ path: /\/loyaltyClass\//, method: 'PATCH' }).reply(200, {});
    google.intercept({ path: /\/loyaltyObject\//, method: 'PATCH' }).reply(200, {});
    expect((await call('POST', '/api/public/card/save', { cardToken: t, turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' })).status).toBe(200);

    const lookup = await call('POST', `/api/t/${tid}/lookup`, { code: join.json.card.memberCode });
    const memberId = lookup.json.member.id as string;
    const objectBefore = (await env.DB.prepare(`SELECT object_id FROM wallet_refs WHERE member_id = ?`).bind(memberId).first<{ object_id: string }>())!.object_id;

    // 1st try (the stamp's own kick): Google could not load our artwork
    google.intercept({ path: /\/loyaltyObject\//, method: 'PATCH' }).reply(400, IMAGE_400);
    const v = await call('POST', `/api/t/${tid}/visits`, { memberId, checkoutRef: 'hotfix-chk-1' }, { 'idempotency-key': 'hotfix-visit-0001' });
    expect(v.status).toBe(201);
    const j1 = await env.DB.prepare(`SELECT status, attempts, last_error, next_attempt_at FROM outbox WHERE member_id = ? ORDER BY created_at DESC LIMIT 1`).bind(memberId).first<any>();
    expect(j1.status).toBe('pending'); // was 'dead' before the fix
    expect(j1.attempts).toBe(1);
    expect(j1.last_error).toMatch(/^object patch 400: Image cannot be loaded/);
    expect(j1.last_error).not.toMatch(/\?cb=|3388000000022222222\.|ten_x/); // cleaned: no query string, no ids
    expect(j1.last_error.length).toBeLessThanOrEqual(180);

    // a cron pass before the backoff is due makes no Google call (no interceptor registered -> would throw)
    await runMaintenance(genv() as never, Date.now() + 1_000);
    expect((await env.DB.prepare(`SELECT status FROM outbox WHERE member_id = ? ORDER BY created_at DESC LIMIT 1`).bind(memberId).first<any>()).status).toBe('pending');

    // the later cron pass: artwork is served now, the same object is patched in place
    let patched: any;
    google.intercept({ path: `/walletobjects/v1/loyaltyObject/${encodeURIComponent(objectBefore)}`, method: 'PATCH', body: (b) => ((patched = JSON.parse(b)), true) }).reply(200, {});
    await runMaintenance(genv() as never, j1.next_attempt_at + 1);
    const j2 = await env.DB.prepare(`SELECT status, last_error FROM outbox WHERE member_id = ? ORDER BY created_at DESC LIMIT 1`).bind(memberId).first<any>();
    expect(j2).toEqual({ status: 'done', last_error: null });
    expect(patched.id).toBe(objectBefore);
    expect(patched.loyaltyPoints.balance.string).toMatch(/^1\//);
    const ref = await env.DB.prepare(`SELECT object_id FROM wallet_refs WHERE member_id = ?`).bind(memberId).first<{ object_id: string }>();
    expect(ref!.object_id).toBe(objectBefore);
    expect((await call('POST', '/api/public/card', { cardToken: t })).json.card.wallet.syncPending).toBe(false);
  });

  it('a genuinely permanent 400 still goes dead after one try', async () => {
    const { classify } = await import('../../src/worker/wallet/google');
    expect(classify(400, 'object patch 400: Invalid loyaltyPoints').retryable).toBe(false);
    expect(classify(400, 'object patch 400: Image cannot be loaded. Invalid image URL').retryable).toBe(true);
    expect(classify(503, 'object patch 503').retryable).toBe(true);
  });
});
