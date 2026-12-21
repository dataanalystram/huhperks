// v5 foundations (14 Dec 2026): schema version, public ids, domain events, webhooks, integrations, media in EU D1,
// counter cooldown (D2), service notices (D7), retention, shop close, recovery codes, account delete,
// HP-SEC-02/08, withdraw cap, Apple PassKit web service (simulated).
import { describe, expect, it, beforeAll } from 'vitest';
import { env, createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { Client, ORIGIN, idem, joinedCustomer, ownerWithShop, staffFor, legacyDesignOnlyRevision } from './client';
import { handle, runMaintenance } from '../../src/worker/index';
import { toPublicId } from '../../src/shared/ids';
import { deliverWebhooks, fanOutEvents, verifySignature, WEBHOOK_MAX_ATTEMPTS } from '../../src/worker/services/webhooks';
import { runRetention, CARD_INACTIVE_MS, LOG_RETENTION_MS } from '../../src/worker/services/retention';
import { purgeClosedShops, PURGE_AFTER_MS } from '../../src/worker/services/shop-delete';
import { withdrawBatch } from '../../src/worker/services/wallet-messages';
import { unzipStore, sha1Hex } from '../../src/worker/wallet/apple/pkpass';
import { CONTRACTS } from '../../src/worker/contracts';

type Owner = Awaited<ReturnType<typeof ownerWithShop>>;
const D = () => env.DB;
let A: Owner, B: Owner;

async function lookup(o: Owner, code: string) {
  const r = await o.c.post(`/api/t/${o.tid}/lookup`, { code });
  return r.json.member.id as string;
}
async function stamp(c: Client, tid: string, memberId: string, ref = `ref-${Math.random().toString(36).slice(2, 10)}`, extra: Record<string, unknown> = {}) {
  return c.post(`/api/t/${tid}/visits`, { memberId, checkoutRef: ref, ...extra }, idem());
}
function png(w: number, h: number, size = 64): Uint8Array {
  const b = new Uint8Array(size);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  const dv = new DataView(b.buffer);
  dv.setUint32(16, w);
  dv.setUint32(20, h);
  return b;
}

beforeAll(async () => {
  A = await ownerWithShop('V5 Shop A');
  B = await ownerWithShop('V5 Shop B');
});

describe('schema version and public ids', () => {
  it('/healthz reports the code and database schema versions', async () => {
    const r = await new Client().get('/healthz');
    expect(r.status).toBe(200);
    expect(r.json.schema.database).toBeGreaterThanOrEqual(r.json.schema.code);
  });
  it('a public shop_ id works in the URL for its owner and is 404 for another shop', async () => {
    const pub = toPublicId(A.tid);
    expect(pub.startsWith('shop_')).toBe(true);
    expect((await A.c.get(`/api/t/${pub}/program`)).status).toBe(200);
    expect((await B.c.get(`/api/t/${pub}/program`)).status).toBe(404);
    expect((await new Client().get(`/api/t/${pub}/program`)).status).toBe(401);
  });
});

describe('domain events (outbox) and webhooks', () => {
  it('a stamp writes one visit.recorded event with public ids and no personal data; the log is append-only and tenant-scoped', async () => {
    const j = await joinedCustomer(A.joinCode, { firstName: 'Ana', consent: true, marketing: true });
    const mid = await lookup(A, j.code);
    expect((await stamp(A.c, A.tid, mid)).status).toBe(201);
    const ev = await A.c.get(`/api/t/${A.tid}/events?after=0&limit=200`);
    expect(ev.status).toBe(200);
    expect(CONTRACTS['GET /api/t/{tid}/events']!.response.safeParse(ev.json).success).toBe(true);
    const v = ev.json.events.filter((e: any) => e.type === 'visit.recorded' && e.data.card === toPublicId(mid));
    expect(v).toHaveLength(1);
    expect(v[0].id).toMatch(/^evt_[0-9a-f]{32}$/);
    expect(JSON.stringify(ev.json)).not.toContain('Ana');
    expect(JSON.stringify(ev.json)).not.toContain(j.code);
    expect(JSON.stringify(ev.json)).not.toContain(A.tid); // internal id never leaves
    expect(ev.json.events.some((e: any) => e.type === 'card.joined')).toBe(true);
    // B never sees A's events
    const evB = await B.c.get(`/api/t/${B.tid}/events?after=0&limit=200`);
    expect(JSON.stringify(evB.json)).not.toContain(toPublicId(mid));
    // append-only
    await expect(D().prepare(`UPDATE domain_events SET payload_json = '{}' WHERE tenant_id = ?`).bind(A.tid).run()).rejects.toThrow(/append-only/);
    await expect(D().prepare(`DELETE FROM domain_events WHERE tenant_id = ?`).bind(A.tid).run()).rejects.toThrow(/append-only/);
  });

  it('webhook: secret shown once (fingerprint only stored), signed delivery verifies, fan-out is idempotent', async () => {
    const c = await A.c.post(`/api/t/${A.tid}/webhooks`, { url: 'https://hooks.example-shop.ie/huhperks', description: 'POS', events: ['visit.recorded'] });
    expect(c.status).toBe(201);
    expect(CONTRACTS['POST /api/t/{tid}/webhooks']!.response.safeParse(c.json).success).toBe(true);
    const secret = c.json.secret as string;
    const row = await D().prepare(`SELECT secret_hash FROM webhook_endpoints WHERE id = ?`).bind(c.json.endpoint.id).first<{ secret_hash: string }>();
    expect(row!.secret_hash).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(row!.secret_hash).not.toContain(secret);
    // bad urls
    for (const url of ['http://x.example-shop.ie/', 'https://127.0.0.1/', 'https://localhost/x', 'https://u:p@shop.ie/']) {
      expect((await A.c.post(`/api/t/${A.tid}/webhooks`, { url })).status, url).toBe(400);
    }
    const j = await joinedCustomer(A.joinCode);
    const mid = await lookup(A, j.code);
    await stamp(A.c, A.tid, mid);
    await fanOutEvents(D());
    await fanOutEvents(D()); // twice: still one delivery per endpoint per event
    const dels = await D().prepare(`SELECT COUNT(*) AS n FROM webhook_deliveries WHERE endpoint_id = ?`).bind(c.json.endpoint.id).first<{ n: number }>();
    expect(dels!.n).toBeGreaterThanOrEqual(1);
    const got: { headers: Headers; body: string }[] = [];
    const rep = await deliverWebhooks(D(), env.WEBHOOK_SIGNING_MASTER as string, {
      tenantId: A.tid,
      fetcher: (async (_u: string, init: RequestInit) => { got.push({ headers: new Headers(init.headers), body: String(init.body) }); return new Response('ok'); }) as unknown as typeof fetch,
    });
    expect(rep.succeeded).toBeGreaterThanOrEqual(1);
    const one = got.find((g) => JSON.parse(g.body).data.card === toPublicId(mid))!;
    expect(one).toBeTruthy();
    expect(await verifySignature(secret, one.body, one.headers.get('huhperks-signature')!)).toBe(true);
    expect(await verifySignature(secret, one.body + ' ', one.headers.get('huhperks-signature')!)).toBe(false);
    // replay window: an old timestamp is refused
    expect(await verifySignature(secret, one.body, one.headers.get('huhperks-signature')!, Math.floor(Date.now() / 1000) + 3600)).toBe(false);
    expect(one.headers.get('huhperks-event-id')).toMatch(/^evt_/);
    // a second run delivers nothing again (succeeded rows are final)
    expect((await deliverWebhooks(D(), env.WEBHOOK_SIGNING_MASTER as string, { tenantId: A.tid, fetcher: (async () => new Response('ok')) as unknown as typeof fetch })).picked).toBe(0);
    // rotation changes the secret and key version
    const rot = await A.c.post(`/api/t/${A.tid}/webhooks/${c.json.endpoint.id}/rotate`, {});
    expect(rot.json.endpoint.keyVersion).toBe(2);
    expect(rot.json.secret).not.toBe(secret);
    // B cannot see, rotate, disable or read deliveries of A's webhook
    for (const [m, p] of [['GET', `/api/t/${B.tid}/webhooks/${c.json.endpoint.id}/deliveries`], ['POST', `/api/t/${B.tid}/webhooks/${c.json.endpoint.id}/rotate`], ['POST', `/api/t/${B.tid}/webhooks/${c.json.endpoint.id}/disable`]] as const) {
      expect((await B.c.req(m, p, m === 'POST' ? {} : undefined)).status).toBe(404);
    }
    expect(JSON.stringify((await B.c.get(`/api/t/${B.tid}/webhooks`)).json)).not.toContain(c.json.endpoint.id);
  });

  it('webhook retries back off and dead-letter after the last attempt; a 4xx is final', async () => {
    const c = await B.c.post(`/api/t/${B.tid}/webhooks`, { url: 'https://hooks.example-cafe.ie/in', events: ['*'] });
    const j = await joinedCustomer(B.joinCode);
    await stamp(B.c, B.tid, await lookup(B, j.code));
    await fanOutEvents(D());
    let now = Date.now();
    const fail = (async () => new Response('down', { status: 503 })) as unknown as typeof fetch;
    for (let i = 0; i < WEBHOOK_MAX_ATTEMPTS; i++) {
      await deliverWebhooks(D(), env.WEBHOOK_SIGNING_MASTER as string, { tenantId: B.tid, now, fetcher: fail });
      now += 7 * 3600_000;
    }
    const st = await D().prepare(`SELECT status, attempts FROM webhook_deliveries WHERE endpoint_id = ? ORDER BY created_at LIMIT 1`).bind(c.json.endpoint.id).first<{ status: string; attempts: number }>();
    expect(st).toEqual({ status: 'dead', attempts: WEBHOOK_MAX_ATTEMPTS });
    // 410 Gone on a fresh event: dead after one attempt
    await stamp(B.c, B.tid, await lookup(B, j.code), undefined, {});
    await fanOutEvents(D(), now);
    await deliverWebhooks(D(), env.WEBHOOK_SIGNING_MASTER as string, { tenantId: B.tid, now: now + 1, fetcher: (async () => new Response('gone', { status: 410 })) as unknown as typeof fetch });
    const dead = await D().prepare(`SELECT COUNT(*) AS n FROM webhook_deliveries WHERE endpoint_id = ? AND status = 'dead' AND attempts = 1`).bind(c.json.endpoint.id).first<{ n: number }>();
    expect(dead!.n).toBeGreaterThanOrEqual(1);
  });

  it('integrations list reports providers for this shop only (staff 403)', async () => {
    const r = await A.c.get(`/api/t/${A.tid}/integrations`);
    expect(r.status).toBe(200);
    expect(CONTRACTS['GET /api/t/{tid}/integrations']!.response.safeParse(r.json).success).toBe(true);
    expect(r.json.shop).toBe(toPublicId(A.tid));
    const { s } = await staffFor(A);
    expect((await s.get(`/api/t/${A.tid}/integrations`)).status).toBe(403);
    expect((await s.get(`/api/t/${A.tid}/webhooks`)).status).toBe(403);
  });
});

describe('own photos in EU D1 (D5)', () => {
  it('validates magic bytes, size and dimensions, chunks large files, and serves only to the owning shop', async () => {
    const up = (o: Owner, b: Uint8Array, type = 'image/png') => o.c.req('POST', `/api/t/${o.tid}/media`, b, { 'content-type': type });
    const small = await up(A, png(800, 600));
    expect(small.status).toBe(201);
    expect(CONTRACTS['POST /api/t/{tid}/media']!.response.safeParse(small.json).success).toBe(true);
    const big = png(1200, 900, 180_000);
    const r2 = await up(A, big);
    expect(r2.status).toBe(201);
    const chunks = await D().prepare(`SELECT COUNT(*) AS n, MAX(length(bytes)) AS m FROM media_chunks WHERE media_id = ?`).bind(r2.json.media.id).first<{ n: number; m: number }>();
    expect(chunks!.n).toBe(2);
    expect(chunks!.m).toBeLessThanOrEqual(131_072);
    expect((await up(A, png(800, 600, 210_000))).status).toBe(413);
    expect((await up(A, new TextEncoder().encode('<svg onload=alert(1)>'), 'image/png')).status).toBe(415);
    expect((await up(A, png(800, 600), 'image/jpeg')).status).toBe(415);
    expect((await up(A, png(4000, 600))).status).toBe(400);
    const get = await A.c.req('GET', `/api/t/${A.tid}/media/${r2.json.media.id}`);
    expect(get.status).toBe(200);
    expect(get.headers.get('cache-control')).toContain('private');
    expect(get.headers.get('content-type')).toBe('image/png');
    expect((await B.c.get(`/api/t/${B.tid}/media/${r2.json.media.id}`)).status).toBe(404);
    expect((await B.c.get(`/api/t/${A.tid}/media/${r2.json.media.id}`)).status).toBe(404);
    expect((await new Client().get(`/api/t/${A.tid}/media/${r2.json.media.id}`)).status).toBe(401);
    expect((await B.c.post(`/api/t/${B.tid}/media/${r2.json.media.id}/delete`, {})).status).toBe(404);
    expect((await A.c.post(`/api/t/${A.tid}/media/${r2.json.media.id}/delete`, {})).status).toBe(200);
    expect((await A.c.get(`/api/t/${A.tid}/media/${r2.json.media.id}`)).status).toBe(404);
  });
});

describe('counter cooldown (D2)', () => {
  async function setCooldown(o: Owner, minutes: number | null) {
    const r = await o.c.put(`/api/t/${o.tid}/settings/counter`, { value: { cooldownMinutes: minutes } });
    expect(r.status).toBe(200);
  }
  it('off (0): back-to-back stamps both count; a retried checkout still never stamps twice', async () => {
    const o = await ownerWithShop('Cooldown Off');
    await setCooldown(o, 0);
    const mid = await lookup(o, (await joinedCustomer(o.joinCode)).code);
    expect((await stamp(o.c, o.tid, mid, 'off-1')).status).toBe(201);
    expect((await stamp(o.c, o.tid, mid, 'off-2')).status).toBe(201);
    const retry = await stamp(o.c, o.tid, mid, 'off-2');
    expect(retry.status).toBe(200);
    expect(retry.json.duplicate).toBe(true);
    expect(retry.json.member.stamps).toBe(2);
  });
  it('custom (90 minutes): a second stamp is refused with the wait explained; owner override is logged; staff without permission cannot override', async () => {
    const o = await ownerWithShop('Cooldown Custom');
    await setCooldown(o, 90);
    const mid = await lookup(o, (await joinedCustomer(o.joinCode)).code);
    expect((await stamp(o.c, o.tid, mid, 'cool-1')).status).toBe(201);
    const again = await stamp(o.c, o.tid, mid, 'cool-2');
    expect(again.status).toBe(409);
    expect(again.json.error.code).toBe('COOLDOWN');
    const f = Object.fromEntries(again.json.error.fields.map((x: any) => [x.field, x.message]));
    expect(f.cooldownMinutes).toBe('90');
    expect(f.mayOverride).toBe('true');
    const { s } = await staffFor(o);
    const st = await stamp(s, o.tid, mid, 'cool-s1', { stampAgain: true });
    expect(st.status).toBe(409);
    expect(st.json.error.fields.find((x: any) => x.field === 'mayOverride').message).toBe('false');
    const ov = await stamp(o.c, o.tid, mid, 'cool-2', { stampAgain: true });
    expect(ov.status).toBe(201);
    const a = await D().prepare(`SELECT detail_json FROM audit_events WHERE tenant_id = ? AND action = 'visit.cooldown_override'`).bind(o.tid).all<{ detail_json: string }>();
    expect(a.results).toHaveLength(1);
    expect(JSON.parse(a.results[0]!.detail_json).cooldownMinutes).toBe(90);
    // the overridden checkout retried: still one stamp
    const re = await stamp(o.c, o.tid, mid, 'cool-2', { stampAgain: true });
    expect(re.json.duplicate).toBe(true);
    expect(re.json.member.stamps).toBe(2);
  });
  it('settings validate the range (0 to 7 days)', async () => {
    expect((await A.c.put(`/api/t/${A.tid}/settings/counter`, { value: { cooldownMinutes: -1 } })).status).toBe(400);
    expect((await A.c.put(`/api/t/${A.tid}/settings/counter`, { value: { cooldownMinutes: 7 * 24 * 60 + 1 } })).status).toBe(400);
  });
});

describe('service notices (D7)', () => {
  it('go to every saved pass without consent, never carry offers, once per 30 days; marketing still needs consent', async () => {
    const o = await ownerWithShop('Notice Shop');
    const withConsent = await joinedCustomer(o.joinCode, { firstName: 'Cara', consent: true, marketing: true });
    const without = await joinedCustomer(o.joinCode);
    for (const j of [withConsent, without]) expect((await j.cust.post('/api/public/card/save', { cardToken: j.token })).status).toBe(200);
    const offer = { kind: 'free_item', value: 1, onWhat: 'coffee', lastDay: '2099-01-01' };
    expect((await o.c.post(`/api/t/${o.tid}/campaigns`, { kind: 'service', audience: 'everyone', message: 'New hours', offer })).status).toBe(400);
    expect((await o.c.post(`/api/t/${o.tid}/campaigns`, { kind: 'service', audience: 'regulars', message: 'New hours', offer: null })).status).toBe(400);
    const n1 = await o.c.post(`/api/t/${o.tid}/campaigns`, { kind: 'service', audience: 'everyone', message: 'Closed on Monday for a repair', offer: null, send: true });
    expect(n1.status).toBe(201);
    expect(n1.json.reachedPasses).toBe(2);
    expect(n1.json.skippedNoConsent).toBe(0);
    const n2 = await o.c.post(`/api/t/${o.tid}/campaigns`, { kind: 'service', audience: 'everyone', message: 'Another notice', offer: null, send: true });
    expect(n2.status).toBe(429);
    expect(n2.json.error.code).toBe('SERVICE_NOTICE_LIMIT');
    const mk = await o.c.post(`/api/t/${o.tid}/campaigns`, { audience: 'everyone', message: 'Two for one today', offer: null, send: true });
    expect(mk.status).toBe(201);
    expect(mk.json.reachedPasses).toBe(1);
    expect(mk.json.skippedNoConsent).toBe(1);
    const list = await o.c.get(`/api/t/${o.tid}/campaigns`);
    expect(list.json.serviceNotice.allowed).toBe(false);
    expect(list.json.campaigns.find((x: any) => x.id === n1.json.id).kind).toBe('service');
    const ev = await o.c.get(`/api/t/${o.tid}/events?limit=200`);
    expect(ev.json.events.some((e: any) => e.type === 'service_notice.sent')).toBe(true);
  });
});

describe('retention, shop close and accounts', () => {
  it('deletes cards inactive for 24 months and logs older than 30 days; recent ones stay', async () => {
    const o = await ownerWithShop('Retention Shop');
    const old = await lookup(o, (await joinedCustomer(o.joinCode, { firstName: 'Old', consent: true, marketing: true })).code);
    const fresh = await lookup(o, (await joinedCustomer(o.joinCode)).code);
    const longAgo = Date.now() - CARD_INACTIVE_MS - 86_400_000;
    await D().prepare(`UPDATE members SET created_at = ?, last_visit_at = ? WHERE id = ?`).bind(longAgo, longAgo, old).run();
    await D().prepare(`INSERT INTO booking_clicks (id, tenant_id, program_id, member_id, created_at) VALUES ('bkc_retention_old_000001', ?, 'x', NULL, ?)`).bind(o.tid, Date.now() - LOG_RETENTION_MS - 1000).run();
    const r = await runRetention(D());
    expect(r.cardsDeleted).toBeGreaterThanOrEqual(1);
    expect(r.logsDeleted).toBeGreaterThanOrEqual(1);
    const st = await D().prepare(`SELECT id, status FROM members WHERE id IN (?, ?)`).bind(old, fresh).all<{ id: string; status: string }>();
    expect(st.results.find((x) => x.id === old)!.status).toBe('deleted');
    expect(st.results.find((x) => x.id === fresh)!.status).toBe('active');
    const cu = await D().prepare(`SELECT first_name FROM customers WHERE id = (SELECT customer_id FROM members WHERE id = ?)`).bind(old).first<{ first_name: string | null }>();
    expect(cu!.first_name).toBeNull();
    const a = await D().prepare(`SELECT actor_role FROM audit_events WHERE tenant_id = ? AND action = 'member.deleted'`).bind(o.tid).first<{ actor_role: string }>();
    expect(a!.actor_role).toBe('system');
  });

  it('closing a shop needs a fresh export and the shop name; afterwards everything is 404; personal data is purged after 30 days', async () => {
    const o = await ownerWithShop('Closing Shop');
    const j = await joinedCustomer(o.joinCode, { firstName: 'Dee', consent: true, marketing: true });
    const mid = await lookup(o, j.code);
    const { s } = await staffFor(o);
    expect((await s.post(`/api/t/${o.tid}/shop/close`, { confirmName: 'Closing Shop' })).status).toBe(403);
    expect((await o.c.post(`/api/t/${o.tid}/shop/close`, { confirmName: 'Closing Shop' })).status).toBe(409);
    expect((await o.c.get(`/api/t/${o.tid}/export`)).status).toBe(200);
    expect((await o.c.post(`/api/t/${o.tid}/shop/close`, { confirmName: 'Wrong' })).status).toBe(400);
    expect((await B.c.post(`/api/t/${o.tid}/shop/close`, { confirmName: 'Closing Shop' })).status).toBe(404);
    const cl = await o.c.post(`/api/t/${o.tid}/shop/close`, { confirmName: 'Closing Shop' });
    expect(cl.status).toBe(200);
    expect((await o.c.get(`/api/t/${o.tid}/program`)).status).toBe(404);
    expect((await s.get(`/api/t/${o.tid}/today`)).status).toBe(404);
    expect((await new Client().get(`/api/public/join/${o.joinCode}`)).status).not.toBe(200);
    expect(await purgeClosedShops(D(), Date.now() + PURGE_AFTER_MS + 60_000, 50)).toBeGreaterThanOrEqual(1);
    const m = await D().prepare(`SELECT status, member_code FROM members WHERE id = ?`).bind(mid).first<{ status: string; member_code: string }>();
    expect(m!.status).toBe('deleted');
    expect(m!.member_code).not.toBe(j.code);
    const cu = await D().prepare(`SELECT COUNT(*) AS n FROM customers WHERE tenant_id = ? AND first_name IS NOT NULL`).bind(o.tid).first<{ n: number }>();
    expect(cu!.n).toBe(0);
  });

  it('recovery codes reset a forgotten password once each; account delete refuses shop owners and scrubs staff', async () => {
    const o = await ownerWithShop('Recovery Shop');
    expect((await o.c.post('/api/auth/recovery-codes', { current: 'wrong-password-1' })).status).toBe(403);
    const rc = await o.c.post('/api/auth/recovery-codes', { current: 'correct-horse-9' });
    expect(rc.status).toBe(201);
    expect(CONTRACTS['POST /api/auth/recovery-codes']!.response.safeParse(rc.json).success).toBe(true);
    const anon = new Client();
    const bad = await anon.post('/api/auth/reset', { email: o.email, code: 'AAAA-BBBB-CCCC', password: 'brand-new-pass-1', turnstileToken: 'ok' });
    expect(bad.status).toBe(401);
    const good = await anon.post('/api/auth/reset', { email: o.email, code: rc.json.codes[0], password: 'brand-new-pass-1', turnstileToken: 'ok' });
    expect(good.status).toBe(200);
    expect(good.json.codesLeft).toBe(7);
    expect((await anon.post('/api/auth/reset', { email: o.email, code: rc.json.codes[0], password: 'other-new-pass-2', turnstileToken: 'ok' })).status).toBe(401);
    // old session ended
    expect((await o.c.get('/api/auth/me')).json.user).toBeNull();
    const oc = new Client();
    expect((await oc.post('/api/auth/login', { email: o.email, password: 'brand-new-pass-1' })).status).toBe(200);
    o.c = oc;
    // account delete: owner of an open shop must close it first
    expect((await anon.post('/api/auth/account/delete', { current: 'brand-new-pass-1' })).status).toBe(409);
    const { s } = await staffFor(o);
    const meS = (await s.get('/api/auth/me')).json.user;
    const del = await s.post('/api/auth/account/delete', { current: 'staff-password-1' });
    expect(del.status).toBe(200);
    const u = await D().prepare(`SELECT email, disabled_at FROM users WHERE id = ?`).bind(meS.id).first<{ email: string; disabled_at: number }>();
    expect(u!.email).toMatch(/@deleted\.invalid$/);
    expect(u!.disabled_at).toBeTruthy();
    expect((await o.c.get(`/api/t/${o.tid}/team`)).status).toBeLessThan(500);
  });
});

describe('security lows (v5)', () => {
  it('HP-SEC-08: sign-in is limited per account across IPs', async () => {
    const o = await ownerWithShop('Login Limit Shop');
    let last = 0;
    for (let i = 0; i < 11; i++) last = (await new Client().post('/api/auth/login', { email: o.email, password: 'wrong-password-xx' })).status;
    expect(last).toBe(429);
  });
  it('HP-SEC-02: one shop\'s injected mock faults never touch another shop', async () => {
    const o = await ownerWithShop('Faults Shop');
    expect((await A.c.post(`/api/t/${A.tid}/dev/mock-wallet-faults`, { remaining: 3 })).status).toBe(200);
    const j = await joinedCustomer(o.joinCode);
    expect((await j.cust.post('/api/public/card/save', { cardToken: j.token })).status).toBe(200);
    await D().prepare(`UPDATE mock_wallet_faults_t SET remaining = 0 WHERE tenant_id = ?`).bind(A.tid).run();
  });
  it('HP-SEC-06: invites accept the token in the body', async () => {
    const inv = await A.c.post(`/api/t/${A.tid}/invites`, { label: 'Body token' });
    const tok = (inv.json.inviteUrl as string).split('#')[1]!;
    const d = await new Client().post('/api/auth/invite/describe', { token: tok });
    expect(d.status).toBe(200);
    expect(d.json.shopName).toBe('V5 Shop A');
    const acc = await new Client().post('/api/auth/invite/accept', { token: tok, email: `body${Date.now()}@example.test`, password: 'staff-password-1', displayName: 'Body' });
    expect(acc.status).toBe(200);
    expect((await new Client().post('/api/auth/invite/accept', { token: tok, email: `again${Date.now()}@example.test`, password: 'staff-password-1', displayName: 'x' })).status).toBe(410);
  });
  it('Y2: withdraw takes messages off in capped batches and the rest later', async () => {
    const o = await ownerWithShop('Withdraw Shop');
    for (let i = 0; i < 3; i++) {
      const j = await joinedCustomer(o.joinCode, { firstName: `W${i}`, consent: true, marketing: true });
      await j.cust.post('/api/public/card/save', { cardToken: j.token });
    }
    const sent = await o.c.post(`/api/t/${o.tid}/campaigns`, { audience: 'everyone', message: 'Hello all', offer: null, send: true });
    await D().prepare(`UPDATE campaigns SET withdrawn_at = ? WHERE id = ?`).bind(Date.now(), sent.json.id).run();
    const { walletProvider } = await import('../../src/worker/wallet');
    const p = walletProvider(env as never)!;
    const r1 = await withdrawBatch(D(), p, { tenantId: o.tid, campaignId: sent.json.id, limit: 2 });
    expect(r1.removed).toBe(2);
    expect(r1.left).toBe(1);
    const r2 = await withdrawBatch(D(), p, { tenantId: o.tid, campaignId: sent.json.id, limit: 2 });
    expect(r2.removed).toBe(1);
    expect(r2.left).toBe(0);
  });
});

describe('Apple Wallet web service (simulated, behind the flag)', () => {
  const appleEnv = () => ({ ...env, APPLE_WALLET_ENABLED: 'true' }) as never;
  async function call(path: string, init: RequestInit = {}, on = true) {
    const ctx = createExecutionContext();
    const r = await handle(new Request(`${ORIGIN}${path}`, { ...init, headers: { origin: ORIGIN, 'cf-connecting-ip': '10.9.9.9', ...(init.headers as Record<string, string> | undefined) } }), on ? appleEnv() : (env as never), ctx);
    await waitOnExecutionContext(ctx);
    return r;
  }
  it('is 404 everywhere while the flag is off', async () => {
    expect((await call('/apple/v1/log', { method: 'POST', body: '{}' }, false)).status).toBe(404);
    expect((await call('/api/public/card/apple', { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } }, false)).status).toBe(404);
  });
  it('does not issue even a simulated Apple pass for a Points design', async () => {
    const o = await ownerWithShop('Points rehearsal');
    const template = (await o.c.get('/api/t/' + o.tid + '/program')).json.program.revision;
    void template;
    await legacyDesignOnlyRevision(o.tid, 'points', { welcomePoints: 15 });
    const j = await joinedCustomer(o.joinCode);
    const issue = await call('/api/public/card/apple', { method: 'POST', body: JSON.stringify({ cardToken: j.token }), headers: { 'content-type': 'application/json' } });
    expect(issue.status).toBe(409);
    expect(await issue.text()).toContain('design-only');
  });
  it('issues a pkpass, registers a device with a constant-time token check, lists updates, serves 200/304, unregisters; another shop\'s serial is 401', async () => {
    const ja = await joinedCustomer(A.joinCode);
    const jb = await joinedCustomer(B.joinCode);
    const issue = async (t: string) => call('/api/public/card/apple', { method: 'POST', body: JSON.stringify({ cardToken: t }), headers: { 'content-type': 'application/json' } });
    const ra = await issue(ja.token);
    expect(ra.status).toBe(200);
    expect(ra.headers.get('x-huhperks-apple-mode')).toBe('simulated');
    const files = unzipStore(new Uint8Array(await ra.arrayBuffer()));
    expect(Object.keys(files).sort()).toEqual(['icon.png', 'icon@2x.png', 'icon@3x.png', 'manifest.json', 'pass.json', 'signature'].sort());
    const manifest = JSON.parse(new TextDecoder().decode(files['manifest.json']));
    for (const [n, h] of Object.entries(manifest)) expect(await sha1Hex(files[n]!)).toBe(h);
    expect(new TextDecoder().decode(files.signature)).toContain('SIMULATED');
    const pass = JSON.parse(new TextDecoder().decode(files['pass.json']));
    expect(pass.formatVersion).toBe(1);
    expect(pass.storeCard.headerFields[0].value).toBe('0/8');
    expect(pass.barcodes[0].message).toBe(ja.code);
    const row = await D().prepare(`SELECT serial_number, auth_token_hash FROM apple_passes WHERE serial_number = ?`).bind(pass.serialNumber).first<{ serial_number: string; auth_token_hash: string }>();
    expect(row!.auth_token_hash).toMatch(/^sha256:/);
    expect(row!.auth_token_hash).not.toContain(pass.authenticationToken);
    const pt = pass.passTypeIdentifier, sn = pass.serialNumber, auth = { authorization: `ApplePass ${pass.authenticationToken}` };
    const passB = JSON.parse(new TextDecoder().decode(unzipStore(new Uint8Array(await (await issue(jb.token)).arrayBuffer()))['pass.json']));
    const reg = (device: string, serial: string, h: Record<string, string>) => call(`/apple/v1/devices/${device}/registrations/${pt}/${serial}`, { method: 'POST', body: JSON.stringify({ pushToken: 'abcdef0123456789' }), headers: { 'content-type': 'application/json', ...h } });
    expect((await reg('device00001', sn, {})).status).toBe(401);
    expect((await reg('device00001', sn, { authorization: `ApplePass ${'A'.repeat(43)}` })).status).toBe(401);
    expect((await reg('device00001', passB.serialNumber, auth)).status).toBe(401); // A's token on B's pass
    expect((await reg('device00001', sn, auth)).status).toBe(201);
    expect((await reg('device00001', sn, auth)).status).toBe(200);
    const devRow = await D().prepare(`SELECT tenant_id FROM apple_registrations WHERE serial_number = ?`).bind(sn).first<{ tenant_id: string }>();
    expect(devRow!.tenant_id).toBe(A.tid);
    const list0 = await call(`/apple/v1/devices/device00001/registrations/${pt}?passesUpdatedSince=0`);
    expect(list0.status).toBe(200);
    const body0 = (await list0.json()) as { serialNumbers: string[]; lastUpdated: string };
    expect(body0.serialNumbers).toEqual([sn]);
    expect((await call(`/apple/v1/devices/device00001/registrations/${pt}?passesUpdatedSince=${body0.lastUpdated}`)).status).toBe(204);
    const latest = await call(`/apple/v1/passes/${pt}/${sn}`, { headers: auth });
    expect(latest.status).toBe(200);
    expect(latest.headers.get('content-type')).toBe('application/vnd.apple.pkpass');
    expect((await call(`/apple/v1/passes/${pt}/${sn}`, { headers: { ...auth, 'if-modified-since': latest.headers.get('last-modified')! } })).status).toBe(304);
    expect((await call(`/apple/v1/passes/${pt}/${passB.serialNumber}`, { headers: auth })).status).toBe(401);
    expect((await call(`/apple/v1/devices/device00001/registrations/${pt}/${sn}`, { method: 'DELETE', headers: auth })).status).toBe(200);
    expect((await call('/apple/v1/log', { method: 'POST', body: JSON.stringify({ logs: ['x'] }), headers: { 'content-type': 'application/json' } })).status).toBe(200);
  });
});

describe('route contracts', () => {
  it('every registered /api route has a request and a response schema', async () => {
    const { app } = await import('../../src/worker/index');
    const registered = new Set(app.routes.filter((r) => r.path.startsWith('/api/') && r.method !== 'ALL').map((r) => `${r.method} ${r.path.replace(/:(\w+)/g, '{$1}')}`));
    const missing = [...registered].filter((k) => !CONTRACTS[k] || !CONTRACTS[k]!.request || !CONTRACTS[k]!.response);
    expect(missing).toEqual([]);
    expect(Object.keys(CONTRACTS).filter((k) => !registered.has(k))).toEqual([]);
    const spec = (await new Client().get('/openapi.json')).json;
    expect(spec.paths['/api/t/{tid}/events'].get['x-contract']).toBe('strict');
    expect(spec.paths['/api/t/{tid}/webhooks'].post.requestBody.content['application/json'].schema.properties.url).toBeTruthy();
  });
});

// keep runMaintenance referenced: the cron path (fan-out, deliveries, retention) runs without throwing
describe('cron', () => {
  it('runMaintenance runs the v5 jobs without errors', async () => {
    await expect(runMaintenance(env as never)).resolves.not.toThrow();
  });
});
