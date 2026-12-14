import { describe, expect, it } from 'vitest';
import { env } from 'cloudflare:test';
import { TEMPLATES } from '../../src/shared/program';
import { Client, cardToken, idem, joinedCustomer, ownerWithShop, staffFor } from './client';

async function stampVia(c: Client, tid: string, code: string, ref: string) {
  const l = await c.post(`/api/t/${tid}/lookup`, { code });
  expect(l.status).toBe(200);
  return c.post(`/api/t/${tid}/visits`, { memberId: l.json.member.id, checkoutRef: ref, timing: { msScanToConfirm: 2100, method: 'camera' } }, idem());
}

describe('auth', () => {
  it('signup -> me -> logout -> me', async () => {
    const c = new Client();
    const s = await c.post('/api/auth/signup', { email: 'Ann@Example.test', password: 'long-enough-pw' });
    expect(s.status).toBe(201);
    expect(s.headers.get('set-cookie')).toMatch(/__Host-hp_session=.*HttpOnly.*Secure.*SameSite=Lax/i);
    expect((await c.get('/api/auth/me')).json.user.email).toBe('ann@example.test');
    await c.post('/api/auth/logout');
    expect((await c.get('/api/auth/me')).json.user).toBeNull();
  });
  it('rejects short passwords and duplicate emails', async () => {
    const c = new Client();
    expect((await c.post('/api/auth/signup', { email: 'b@example.test', password: 'short' })).json.error.code).toBe('VALIDATION_FAILED');
    await c.post('/api/auth/signup', { email: 'dup@example.test', password: 'long-enough-pw' });
    expect((await new Client().post('/api/auth/signup', { email: 'dup@example.test', password: 'long-enough-pw' })).status).toBe(409);
  });
  it('wrong password and unknown email give the same answer', async () => {
    await new Client().post('/api/auth/signup', { email: 'c@example.test', password: 'long-enough-pw' });
    const a = await new Client().post('/api/auth/login', { email: 'c@example.test', password: 'nope-nope-nope' });
    const b = await new Client().post('/api/auth/login', { email: 'nobody@example.test', password: 'nope-nope-nope' });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.json.error.message).toBe(b.json.error.message);
  });
  it('login is rate limited per IP', async () => {
    const c = new Client('10.99.99.1');
    let last = 0;
    for (let i = 0; i < 12; i++) last = (await c.post('/api/auth/login', { email: 'x@example.test', password: 'whatever-123' })).status;
    expect(last).toBe(429);
  });
  it('session cookie rotates on login (no fixation)', async () => {
    const c = new Client();
    await c.post('/api/auth/signup', { email: 'rot@example.test', password: 'long-enough-pw' });
    const first = c.cookie;
    await c.post('/api/auth/login', { email: 'rot@example.test', password: 'long-enough-pw' });
    expect(c.cookie).not.toBe(first);
    const old = new Client();
    old.cookie = first;
    expect((await old.get('/api/auth/me')).json.user).toBeNull();
  });
});

describe('CSRF / origin / headers', () => {
  it('rejects cross-origin and missing-origin writes', async () => {
    const c = new Client();
    expect((await c.req('POST', '/api/auth/login', { email: 'a', password: 'b' }, { origin: 'https://evil.example' })).json.error.code).toBe('CSRF_REJECTED');
    const res = await c.req('POST', '/api/auth/login', { email: 'a', password: 'b' }, { origin: '' });
    expect(res.status).toBe(403);
  });
  it('rejects form-encoded bodies (no simple cross-site forms)', async () => {
    const c = new Client();
    const r = await c.req('POST', '/api/auth/login', undefined, { 'content-type': 'application/x-www-form-urlencoded' });
    expect(r.status).toBe(415);
  });
  it('sets security headers and no-store on API responses', async () => {
    const r = await new Client().get('/api/config');
    expect(r.headers.get('content-security-policy')).toMatch(/frame-ancestors 'none'/);
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r.headers.get('strict-transport-security')).toMatch(/max-age/);
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(r.headers.get('access-control-allow-origin')).toBeNull();
  });
  it('bad JSON is 400 with the standard error shape', async () => {
    const r = await new Client().req('POST', '/api/auth/login', undefined, { 'content-type': 'application/json' });
    expect(r.status).toBe(400); // empty body: no Turnstile token, refused before credentials are looked at
    expect(r.json).toMatchObject({ error: { code: 'HUMAN_CHECK_FAILED', retryable: false } });
    const bad = await rawPost('/api/auth/login', '{not json');
    expect(bad.status).toBe(400);
    expect(bad.json).toMatchObject({ error: { code: 'BAD_REQUEST', retryable: false } });
  });
});

async function rawPost(path: string, raw: string) {
  const { dispatch } = await import('./client');
  const { res, text } = await dispatch(`https://perks.test${path}`, { method: 'POST', headers: { origin: 'https://perks.test', 'content-type': 'application/json' }, body: raw });
  return { status: res.status, json: JSON.parse(text) as any };
}

describe('sign-in-on-save + program', () => {
  it('saving a draft requires sign-in', async () => {
    const r = await new Client().post('/api/shops', { program: TEMPLATES.cafe.defaults }, idem());
    expect(r.status).toBe(401);
  });
  it('create shop requires an Idempotency-Key and replays on retry', async () => {
    const c = new Client();
    await c.post('/api/auth/signup', { email: 'idem@example.test', password: 'long-enough-pw' });
    expect((await c.post('/api/shops', { program: TEMPLATES.cafe.defaults })).json.error.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
    const k = idem();
    const a = await c.post('/api/shops', { program: TEMPLATES.cafe.defaults }, k);
    const b = await c.post('/api/shops', { program: TEMPLATES.cafe.defaults }, k);
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    expect(b.headers.get('idempotent-replayed')).toBe('true');
    expect(b.json.tenantId).toBe(a.json.tenantId);
    const reuse = await c.post('/api/shops', { program: TEMPLATES.barber.defaults }, k);
    expect(reuse.json.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect((await c.get('/api/auth/me')).json.shops).toHaveLength(1);
  });
  it('validation errors carry fields', async () => {
    const c = new Client();
    await c.post('/api/auth/signup', { email: 'val@example.test', password: 'long-enough-pw' });
    const r = await c.post('/api/shops', { program: { ...TEMPLATES.cafe.defaults, stampsRequired: 99 } }, idem());
    expect(r.status).toBe(400);
    expect(r.json.error.fields[0].field).toBe('stampsRequired');
  });
  it('draft -> test works in mock mode; live is blocked without a verified Google issuer', async () => {
    const o = await ownerWithShop();
    const p = await o.c.get(`/api/t/${o.tid}/program`);
    expect(p.json.program.status).toBe('test');
    expect(p.json.program.statusText).toMatch(/simulated/i);
    const live = await o.c.post(`/api/t/${o.tid}/program/status`, { status: 'live' });
    expect(live.status).toBe(409);
    expect(live.json.error.code).toBe('PUBLISH_BLOCKED');
    expect(live.json.error.fields.map((f: any) => f.field)).toContain('issuer');
  });
  it('editing creates a new revision; changing the rule keeps stamps', async () => {
    const o = await ownerWithShop();
    const { code } = await joinedCustomer(o.joinCode);
    await stampVia(o.c, o.tid, code, 'rev-1');
    const r = await o.c.put(`/api/t/${o.tid}/program`, { program: { ...TEMPLATES.barber.defaults, stampsRequired: 5, rewardText: 'Free beard trim' } });
    expect(r.json.program.revision.number).toBe(2);
    const l = await o.c.post(`/api/t/${o.tid}/lookup`, { code });
    expect(l.json.member.stamps).toBe(1);
    expect(l.json.member.view.required).toBe(5);
  });
});

describe('customer join + card', () => {
  it('join page shows merchant first; join is retry-safe; card view never exposes staff powers', async () => {
    const o = await ownerWithShop('Juniper Test Studio');
    const cust = new Client();
    const page = await cust.get(`/api/public/join/${o.joinCode}`);
    expect(page.json.program.shopName).toBe('Juniper Test Studio');
    expect(page.json.wallet.mode).toBe('mock');
    const t = cardToken();
    const a = await cust.post(`/api/public/join/${o.joinCode}`, { cardToken: t });
    const b = await cust.post(`/api/public/join/${o.joinCode}`, { cardToken: t });
    expect(a.status).toBe(201);
    expect(b.status).toBe(200);
    expect(b.json.created).toBe(false);
    expect(b.json.card.memberCode).toBe(a.json.card.memberCode);
    // a card token is not a session: staff endpoints refuse it
    const staffTry = await cust.post(`/api/t/${o.tid}/visits`, { memberId: 'mbr_aaaaaaaaaaaaaaaaaaaaaa', checkoutRef: 'hack1', cardToken: t }, idem());
    expect(staffTry.status).toBe(401);
  });
  it('invalid tokens and join codes are clean 4xx', async () => {
    const c = new Client();
    expect((await c.post('/api/public/card', { cardToken: 'short' })).status).toBe(404);
    expect((await c.get('/api/public/join/NOPE')).status).toBe(404);
    expect((await c.post('/api/public/join/JAAAAAAAAAAA', { cardToken: cardToken() })).status).toBe(404);
  });
  it('save to wallet (mock): prepares a pass at the current balance; stamping updates the same pass 0 -> 1', async () => {
    const o = await ownerWithShop();
    const { cust, token, code } = await joinedCustomer(o.joinCode);
    const s = await cust.post('/api/public/card/save', { cardToken: token });
    expect(s.status).toBe(200);
    expect(s.json.mode).toBe('mock');
    expect(s.json.saveUrl).toMatch(/\/mock-wallet\?object=/);
    const objectId = decodeURIComponent(s.json.saveUrl.split('object=')[1]);
    expect((await cust.get(`/api/public/mock-wallet/${objectId}`)).json.object.loyaltyPoints.balance.string).toBe('0/8');
    const v = await stampVia(o.c, o.tid, code, 'w-001');
    expect(v.status).toBe(201);
    // waitUntil processes the outbox; force it to be deterministic
    await o.c.post(`/api/t/${o.tid}/wallet/process`);
    const after = await cust.get(`/api/public/mock-wallet/${objectId}`);
    expect(after.json.object.loyaltyPoints.balance.string).toBe('1/8');
    expect(after.json.object.id).toBe(objectId); // same pass, not re-added
    const n = await env.DB.prepare(`SELECT COUNT(*) AS n FROM mock_wallet_objects WHERE object_id = ?`).bind(objectId).first<{ n: number }>();
    expect(n!.n).toBe(1);
  });
  it('customer can delete their card; link stops working', async () => {
    const o = await ownerWithShop();
    const { cust, token } = await joinedCustomer(o.joinCode);
    expect((await cust.post('/api/public/card/delete', { cardToken: token })).json.deleted).toBe(true);
    expect((await cust.post('/api/public/card', { cardToken: token })).status).toBe(404);
  });
  it('booking link opens are counted separately from paid visits', async () => {
    const o = await ownerWithShop();
    await o.c.put(`/api/t/${o.tid}/program`, { program: { ...TEMPLATES.barber.defaults, bookingUrl: 'https://book.example.ie/x' } });
    const { cust, token } = await joinedCustomer(o.joinCode);
    expect((await cust.post('/api/public/card/booking', { cardToken: token })).json.url).toBe('https://book.example.ie/x');
    const d = await o.c.get(`/api/t/${o.tid}/dashboard`);
    expect(d.json.bookingLinkOpens).toBe(1);
    expect(d.json.paidVisits).toBe(0);
    expect(d.json.notes.bookingLinkOpens).toMatch(/not revenue/i);
  });
  it('paused programs refuse new joins politely', async () => {
    const o = await ownerWithShop();
    await o.c.post(`/api/t/${o.tid}/program/status`, { status: 'paused' });
    const r = await new Client().post(`/api/public/join/${o.joinCode}`, { cardToken: cardToken() });
    expect(r.json.error.code).toBe('PROGRAM_NOT_ACCEPTING');
  });
});

describe('counter: staff flow', () => {
  it('lookup alone never awards; confirm awards once; duplicate checkout no extra stamp', async () => {
    const o = await ownerWithShop();
    const { s } = await staffFor(o);
    const { code } = await joinedCustomer(o.joinCode);
    const l = await s.post(`/api/t/${o.tid}/lookup`, { code });
    expect(l.json.member.stamps).toBe(0);
    await s.post(`/api/t/${o.tid}/lookup`, { code });
    expect((await s.post(`/api/t/${o.tid}/lookup`, { code })).json.member.stamps).toBe(0);
    const v1 = await s.post(`/api/t/${o.tid}/visits`, { memberId: l.json.member.id, checkoutRef: 'till-0042' }, idem());
    expect(v1.status).toBe(201);
    expect(v1.json.member.stamps).toBe(1);
    expect(v1.json.member.walletSync).toBeDefined();
    const v2 = await s.post(`/api/t/${o.tid}/visits`, { memberId: l.json.member.id, checkoutRef: 'till-0042' }, idem());
    expect(v2.status).toBe(200);
    expect(v2.json.duplicate).toBe(true);
    expect(v2.json.member.stamps).toBe(1);
  });
  it('two concurrent submits (different idempotency keys, same checkout) -> one stamp', async () => {
    const o = await ownerWithShop();
    const { code } = await joinedCustomer(o.joinCode);
    const l = await o.c.post(`/api/t/${o.tid}/lookup`, { code });
    const rs = await Promise.all([1, 2, 3].map(() => o.c.post(`/api/t/${o.tid}/visits`, { memberId: l.json.member.id, checkoutRef: 'race-1' }, idem())));
    expect(rs.map((r) => r.status).sort()).toEqual([200, 200, 201]);
    expect((await o.c.post(`/api/t/${o.tid}/lookup`, { code })).json.member.stamps).toBe(1);
  });
  it('same idempotency key concurrently -> one write, others replay or wait', async () => {
    const o = await ownerWithShop();
    const { code } = await joinedCustomer(o.joinCode);
    const l = await o.c.post(`/api/t/${o.tid}/lookup`, { code });
    const k = idem();
    const rs = await Promise.all([1, 2].map(() => o.c.post(`/api/t/${o.tid}/visits`, { memberId: l.json.member.id, checkoutRef: 'same-key' }, k)));
    for (const r of rs) expect([200, 201, 409]).toContain(r.status);
    expect((await o.c.post(`/api/t/${o.tid}/lookup`, { code })).json.member.stamps).toBe(1);
  });
  it('redeem at threshold once; second redemption denied; owner can reverse', async () => {
    const o = await ownerWithShop();
    const { code } = await joinedCustomer(o.joinCode);
    for (let i = 0; i < 7; i++) await stampVia(o.c, o.tid, code, `rd-${i}`);
    const l = await o.c.post(`/api/t/${o.tid}/lookup`, { code });
    expect(l.json.member.view.state).toBe('in_progress');
    expect((await o.c.post(`/api/t/${o.tid}/redemptions`, { memberId: l.json.member.id, redemptionRef: 'early-1' }, idem())).json.error.code).toBe('NO_REWARD_AVAILABLE');
    await stampVia(o.c, o.tid, code, 'rd-7');
    const ready = await o.c.post(`/api/t/${o.tid}/lookup`, { code });
    expect(ready.json.member.view.state).toBe('reward_ready');
    const red = await o.c.post(`/api/t/${o.tid}/redemptions`, { memberId: l.json.member.id, redemptionRef: 'red-ok-1' }, idem());
    expect(red.status).toBe(201);
    expect(red.json.member.stamps).toBe(0);
    const again = await o.c.post(`/api/t/${o.tid}/redemptions`, { memberId: l.json.member.id, redemptionRef: 'red-ok-2' }, idem());
    expect(again.json.error.code).toBe('NO_REWARD_AVAILABLE');
    const rev = await o.c.post(`/api/t/${o.tid}/redemptions/${red.json.redemption.id}/reverse`, { reason: 'pressed by mistake' });
    expect(rev.json.member.stamps).toBe(8);
  });
  it('staff cannot reverse redemptions, view dashboard, export or manage staff', async () => {
    const o = await ownerWithShop();
    const { s } = await staffFor(o);
    expect((await s.get(`/api/t/${o.tid}/dashboard`)).status).toBe(403);
    expect((await s.get(`/api/t/${o.tid}/export`)).status).toBe(403);
    expect((await s.get(`/api/t/${o.tid}/audit`)).status).toBe(403);
    expect((await s.post(`/api/t/${o.tid}/invites`, {})).status).toBe(403);
    expect((await s.put(`/api/t/${o.tid}/program`, { program: TEMPLATES.cafe.defaults })).status).toBe(403);
    expect((await s.post(`/api/t/${o.tid}/redemptions/red_x/reverse`, { reason: 'x' })).status).toBe(403);
  });
  it('staff undo within window works; undo audit is recorded', async () => {
    const o = await ownerWithShop();
    const { s } = await staffFor(o);
    const { code } = await joinedCustomer(o.joinCode);
    const v = await stampVia(s, o.tid, code, 'undo-1');
    const u = await s.post(`/api/t/${o.tid}/visits/${v.json.visit.id}/reverse`, { reason: 'wrong customer' });
    expect(u.status).toBe(200);
    expect(u.json.member.stamps).toBe(0);
    const audit = await o.c.get(`/api/t/${o.tid}/audit`);
    expect(audit.json.events.map((e: any) => e.action)).toEqual(expect.arrayContaining(['visit.recorded', 'visit.reversed', 'staff.joined']));
  });
  it('revoked staff lose access immediately', async () => {
    const o = await ownerWithShop();
    const { s } = await staffFor(o);
    const staffList = await o.c.get(`/api/t/${o.tid}/staff`);
    const staffId = staffList.json.staff.find((x: any) => x.role === 'staff').user_id;
    await o.c.post(`/api/t/${o.tid}/staff/${staffId}/revoke`);
    expect((await s.post(`/api/t/${o.tid}/lookup`, { code: 'HPAAAAAAAAAA' })).status).toBe(404);
  });
  it('invites are single-use and expire', async () => {
    const o = await ownerWithShop();
    const { inviteToken } = await staffFor(o);
    const again = await new Client().post(`/api/auth/invite/${inviteToken}/accept`, { email: 'late@example.test', password: 'long-enough-pw', displayName: 'Late' });
    expect(again.status).toBe(410);
    const inv = await o.c.post(`/api/t/${o.tid}/invites`, {});
    const tok = inv.json.inviteUrl.split('#')[1];
    await env.DB.prepare(`UPDATE invites SET expires_at = 1 WHERE id = ?`).bind(inv.json.id).run();
    expect((await new Client().get(`/api/auth/invite/${tok}`)).status).toBe(410);
  });
  it('checkout timing is measured and reported against the 5 s target', async () => {
    const o = await ownerWithShop();
    const { code } = await joinedCustomer(o.joinCode);
    await stampVia(o.c, o.tid, code, 'time-1');
    const d = await o.c.get(`/api/t/${o.tid}/dashboard`);
    expect(d.json.checkoutTiming).toMatchObject({ samples: 1, medianMs: 2100, targetMs: 5000 });
  });
});

describe('cross-shop isolation', () => {
  it('owner/staff of shop B get 404 on everything in shop A', async () => {
    const a = await ownerWithShop('Shop A');
    const b = await ownerWithShop('Shop B');
    const { code } = await joinedCustomer(a.joinCode);
    const la = await a.c.post(`/api/t/${a.tid}/lookup`, { code });
    // B using its own tenant cannot see A's card by code
    expect((await b.c.post(`/api/t/${b.tid}/lookup`, { code })).status).toBe(404);
    // B cannot stamp A's member through its own tenant
    expect((await b.c.post(`/api/t/${b.tid}/visits`, { memberId: la.json.member.id, checkoutRef: 'xshop-1' }, idem())).status).toBe(404);
    // B addressing A's tenant id directly is a 404 (no existence leak)
    for (const p of ['/program', '/dashboard', '/activity', '/export', '/staff', '/audit']) {
      expect((await b.c.get(`/api/t/${a.tid}${p}`)).status, p).toBe(404);
    }
    expect((await b.c.post(`/api/t/${a.tid}/lookup`, { code })).status).toBe(404);
    expect((await a.c.post(`/api/t/${a.tid}/lookup`, { code })).json.member.stamps).toBe(0);
  });
});

describe('export, logo, OpenAPI', () => {
  it('export contains business data but no secrets', async () => {
    const o = await ownerWithShop();
    const { code } = await joinedCustomer(o.joinCode);
    await stampVia(o.c, o.tid, code, 'exp-1');
    const e = await o.c.get(`/api/t/${o.tid}/export`);
    expect(e.json.format).toBe('huhperks-export/1');
    expect(e.json.visits).toHaveLength(1);
    expect(e.text).not.toMatch(/password_hash|link_token_hash|id_hash|pbkdf2/);
    expect(e.text).not.toContain(code);
    const csv = await o.c.get(`/api/t/${o.tid}/export?format=csv`);
    expect(csv.text.split('\n')).toHaveLength(2);
  });
  it('logo upload accepts real PNG and rejects SVG / spoofed types / oversize', async () => {
    const o = await ownerWithShop();
    const png = makePng(96, 96);
    const ok = await o.c.req('POST', `/api/t/${o.tid}/program/logo`, png, { 'content-type': 'image/png' });
    expect(ok.status).toBe(201);
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    expect((await o.c.req('POST', `/api/t/${o.tid}/program/logo`, svg, { 'content-type': 'image/svg+xml' })).status).toBe(415);
    expect((await o.c.req('POST', `/api/t/${o.tid}/program/logo`, svg, { 'content-type': 'image/png' })).status).toBe(415);
    expect((await o.c.req('POST', `/api/t/${o.tid}/program/logo`, makePng(16, 16), { 'content-type': 'image/png' })).status).toBe(400);
    const media = await o.c.get(new URL(ok.json.url).pathname);
    expect(media.headers.get('content-type')).toBe('image/png');
    expect(media.headers.get('content-security-policy')).toMatch(/sandbox/);
  });
  it('OpenAPI documents every /api route registered in the router', async () => {
    const { app } = await import('../../src/worker/index');
    const { OPS } = await import('../../src/worker/openapi');
    const documented = new Set(Object.entries(OPS).flatMap(([p, ms]) => Object.keys(ms).map((m) => `${m.toUpperCase()} ${p}`)));
    const registered = new Set(
      app.routes
        .filter((r) => r.path.startsWith('/api/') && r.method !== 'ALL')
        .map((r) => `${r.method} ${r.path.replace(/:(\w+)/g, '{$1}')}`),
    );
    expect([...registered].filter((r) => !documented.has(r))).toEqual([]);
    expect([...documented].filter((d) => !registered.has(d))).toEqual([]);
    const spec = await new Client().get('/openapi.json');
    expect(spec.json.openapi).toBe('3.1.0');
  });
});

function makePng(w: number, h: number): Uint8Array {
  // Minimal PNG header + IHDR is enough for sniff + dimension checks (bytes are never decoded server-side).
  const b = new Uint8Array(64);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  const dv = new DataView(b.buffer);
  dv.setUint32(16, w);
  dv.setUint32(20, h);
  return b;
}
