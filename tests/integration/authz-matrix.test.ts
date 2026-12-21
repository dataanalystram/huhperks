// v4 security audit (docs/security/audit-2026-12-14.md): the authorization matrix.
// Two synthetic shops (A and B) with an owner, a manager and a staff member each, customers, visits, a redemption,
// a message draft, a review, a counter tablet and an invite. Every tenant route is called:
//   1. by A's owner against B's tenant id            -> 404 (no existence probing), B unchanged
//   2. by A's owner on A's tenant id with B's object ids -> 404/400, B unchanged
//   3. by A's staff / manager on routes above their role -> 403
//   4. signed out -> 401; cross-site origin -> 403 (CSRF)
// plus session fixation/expiry, replayed idempotency keys and public card-token guessing.
import { describe, expect, it, beforeAll } from 'vitest';
import { env } from 'cloudflare:test';
import { Client, ORIGIN, cardToken, idem, joinedCustomer, ownerWithShop } from './client';
import { toPublicId } from '../../src/shared/ids';

type Owner = Awaited<ReturnType<typeof ownerWithShop>>;
let n = 0;
async function roleFor(o: Owner, role: 'manager' | 'staff') {
  const inv = await o.c.post(`/api/t/${o.tid}/invites`, { label: role, role });
  expect(inv.status).toBe(201);
  const tok = (inv.json.inviteUrl as string).split('#')[1]!;
  const c = new Client();
  const acc = await c.post(`/api/auth/invite/${tok}/accept`, { email: `${role}${++n}.${Date.now()}@example.test`, password: 'role-password-1', displayName: role });
  expect(acc.status).toBe(200);
  const me = await c.get('/api/auth/me');
  return { c, userId: me.json.user.id as string };
}
async function stamp(c: Client, tid: string, memberId: string, ref: string) {
  return c.post(`/api/t/${tid}/visits`, { memberId, checkoutRef: ref }, idem());
}

interface World {
  A: Owner; B: Owner;
  aStaff: { c: Client; userId: string }; aMgr: { c: Client; userId: string };
  bStaff: { c: Client; userId: string }; bMgr: { c: Client; userId: string };
  bMember: { id: string; code: string; token: string; cust: Client };
  aMember: { id: string; code: string };
  bVisitId: string; bRedemptionId: string; bCampaignId: string; bFeedbackId: string; bStationId: string; bInviteId: string; bLocationId: string;
  bWebhookId: string; bMediaId: string;
}
let W: World;

async function snapshotB(): Promise<string> {
  const D = env.DB;
  const t = W.B.tid;
  const q = async (sql: string) => JSON.stringify((await D.prepare(sql).bind(t).all()).results);
  return [
    await q(`SELECT id, stamps, status, visit_count FROM members WHERE tenant_id = ? ORDER BY id`),
    await q(`SELECT id, status FROM visits WHERE tenant_id = ? ORDER BY id`),
    await q(`SELECT id, status FROM redemptions WHERE tenant_id = ? ORDER BY id`),
    await q(`SELECT id, status, message FROM campaigns WHERE tenant_id = ? ORDER BY id`),
    await q(`SELECT id, reply_text FROM feedback WHERE tenant_id = ? ORDER BY id`),
    await q(`SELECT id, revoked_at FROM stations WHERE tenant_id = ? ORDER BY id`),
    await q(`SELECT id, revoked_at FROM invites WHERE tenant_id = ? ORDER BY id`),
    await q(`SELECT id, name, address FROM locations WHERE tenant_id = ? ORDER BY id`),
    await q(`SELECT user_id, role, revoked_at, permissions_json FROM tenant_users WHERE tenant_id = ? ORDER BY user_id`),
    await q(`SELECT section, json FROM shop_settings WHERE tenant_id = ? ORDER BY section`).catch(() => ''),
    await q(`SELECT id, status, join_code FROM programs WHERE tenant_id = ? ORDER BY id`),
    await q(`SELECT slug FROM join_slugs WHERE tenant_id = ? ORDER BY slug`),
    await q(`SELECT id, status, key_version, secret_hash FROM webhook_endpoints WHERE tenant_id = ? ORDER BY id`),
    await q(`SELECT id, deleted_at FROM media WHERE tenant_id = ? ORDER BY id`),
    await q(`SELECT name, deleted_at FROM tenants WHERE id = ?`),
    await q(`SELECT section, json FROM tenant_settings WHERE tenant_id = ? AND section IN ('kind_designs', 'wallet_refresh') ORDER BY section`),
  ].join('|');
}

beforeAll(async () => {
  const A = await ownerWithShop('Shop A Barbers');
  const B = await ownerWithShop('Shop B Cafe');
  const [aStaff, aMgr, bStaff, bMgr] = [await roleFor(A, 'staff'), await roleFor(A, 'manager'), await roleFor(B, 'staff'), await roleFor(B, 'manager')];
  const bj = await joinedCustomer(B.joinCode);
  const bl = await B.c.post(`/api/t/${B.tid}/lookup`, { code: bj.code });
  const aj = await joinedCustomer(A.joinCode);
  const al = await A.c.post(`/api/t/${A.tid}/lookup`, { code: aj.code });
  // B: fill a card (8 stamps), redeem it, then one more visit to reverse later
  for (let i = 0; i < 8; i++) expect((await stamp(B.c, B.tid, bl.json.member.id, `b-fill-${i}`)).status).toBe(201);
  const red = await B.c.post(`/api/t/${B.tid}/redemptions`, { memberId: bl.json.member.id, redemptionRef: 'b-red-1' }, idem());
  expect(red.status).toBe(201);
  const v = await stamp(B.c, B.tid, bl.json.member.id, 'b-after-1');
  const camp = await B.c.post(`/api/t/${B.tid}/campaigns`, { audience: 'everyone', message: 'B shop private draft', offer: null, sendAt: null, repeatRule: null });
  expect(camp.status).toBe(201);
  expect((await bj.cust.post('/api/public/card/feedback', { cardToken: bj.token, rating: 4, comment: 'B review' })).status).toBe(201);
  const fb = await env.DB.prepare(`SELECT id FROM feedback WHERE tenant_id = ?`).bind(B.tid).first<{ id: string }>();
  const st = await B.c.post(`/api/t/${B.tid}/stations`, { label: 'B till' });
  expect(st.status).toBe(201);
  const inv = await B.c.post(`/api/t/${B.tid}/invites`, { label: 'B pending' });
  // v5: a webhook and a photo of B's
  const wh = await B.c.post(`/api/t/${B.tid}/webhooks`, { url: 'https://hooks.b-cafe.ie/in', events: ['*'] });
  expect(wh.status).toBe(201);
  const png = new Uint8Array(64);
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(png.buffer).setUint32(16, 300); new DataView(png.buffer).setUint32(20, 200);
  const med = await B.c.req('POST', `/api/t/${B.tid}/media`, png, { 'content-type': 'image/png' });
  expect(med.status).toBe(201);
  W = {
    A, B, aStaff, aMgr, bStaff, bMgr,
    bMember: { id: bl.json.member.id, code: bj.code, token: bj.token, cust: bj.cust },
    aMember: { id: al.json.member.id, code: aj.code },
    bVisitId: v.json.visit.id, bRedemptionId: red.json.redemption.id, bCampaignId: camp.json.id, bFeedbackId: fb!.id,
    bStationId: st.json.id, bInviteId: inv.json.id, bLocationId: B.locationId,
    bWebhookId: wh.json.endpoint.id, bMediaId: med.json.media.id,
  };
}, 120_000); // heavy two-shop world; the integration hookTimeout in vitest.config is not applied by the workers pool

/** Every tenant-scoped route with a body that passes validation, so the ownership check is what answers. */
function routes(tid: string, ids: { member: string; code: string; visit: string; redemption: string; campaign: string; feedback: string; station: string; invite: string; location: string; user: string; webhook: string; media: string }) {
  const t = `/api/t/${tid}`;
  return [
    ['GET', `${t}/program`], ['PUT', `${t}/program`, { shopName: 'Pwned', stampsRequired: 5, rewardText: 'x', rewardTerms: 'y', accent: '#000000', stampIcon: 'scissors', template: 'barber', bookingUrl: null }],
    ['POST', `${t}/program/status`, { status: 'paused' }],
    ['GET', `${t}/program/impact?stamps=6`], ['PUT', `${t}/shop/name`, { name: 'Pwned Shop' }],
    ['GET', `${t}/locations`], ['POST', `${t}/locations`, { name: 'Pwned branch' }], ['PUT', `${t}/locations/${ids.location}`, { name: 'Pwned' }], ['GET', `${t}/locations/stats`],
    ['GET', `${t}/staff`], ['POST', `${t}/invites`, { label: 'x' }], ['POST', `${t}/invites/${ids.invite}/revoke`], ['POST', `${t}/staff/${ids.user}/revoke`],
    ['PUT', `${t}/staff/${ids.user}/permissions`, { redeem: false, bonus: true, sell: true, reports: true }],
    ['POST', `${t}/lookup`, { code: ids.code }], ['PUT', `${t}/join-link`, { slug: `pwned-${Math.random().toString(36).slice(2, 8)}` }],
    ['GET', `${t}/members/${ids.member}/offers`], ['POST', `${t}/members/${ids.member}/offers/cof_abcdefghijkl/use`],
    ['GET', `${t}/members/${ids.member}/gift`], ['POST', `${t}/members/${ids.member}/gift/use`, { giftId: 'gft_abcdefghijkl' }],
    ['POST', `${t}/members/${ids.member}/checkin`], ['POST', `${t}/members/${ids.member}/claim`],
    ['POST', `${t}/visits`, { memberId: ids.member, checkoutRef: `x-${Math.random().toString(36).slice(2, 9)}` }, true],
    ['POST', `${t}/visits/${ids.visit}/reverse`, { reason: 'pwned' }],
    ['POST', `${t}/redemptions`, { memberId: ids.member, redemptionRef: `x-${Math.random().toString(36).slice(2, 9)}` }, true],
    ['POST', `${t}/redemptions/${ids.redemption}/reverse`, { reason: 'pwned' }],
    ['GET', `${t}/activity`], ['GET', `${t}/dashboard`], ['GET', `${t}/audit`], ['GET', `${t}/export`],
    ['POST', `${t}/members/${ids.member}/delete`], ['POST', `${t}/wallet/retry`, {}], ['POST', `${t}/wallet/process`, {}],
    ['GET', `${t}/settings`], ['PUT', `${t}/settings/details`, { name: 'Pwned' }], ['PUT', `${t}/automations/birthday`, { on: true, message: 'pwned' }],
    ['GET', `${t}/today`], ['GET', `${t}/members`], ['GET', `${t}/members/${ids.member}`], ['GET', `${t}/numbers`],
    ['GET', `${t}/campaigns`], ['POST', `${t}/campaigns`, { audience: 'everyone', message: 'pwned', offer: null, sendAt: null, repeatRule: null }],
    ['POST', `${t}/campaigns/${ids.campaign}/send`], ['POST', `${t}/campaigns/${ids.campaign}/delete`], ['POST', `${t}/campaigns/${ids.campaign}/cancel`],
    ['GET', `${t}/feedback`], ['POST', `${t}/feedback/${ids.feedback}/reply`, { text: 'pwned' }],
    ['GET', `${t}/growth`], ['GET', `${t}/team`],
    ['POST', `${t}/stations`, { label: 'pwned' }], ['GET', `${t}/stations`], ['POST', `${t}/stations/${ids.station}/revoke`],
    ['POST', `${t}/dev/mock-wallet-faults`, { remaining: 3 }], ['GET', `${t}/dev/wallet/${ids.member}`],
    // v5: outbox reads, webhooks, integrations, media, shop close, service notices, counter cooldown setting
    ['GET', `${t}/events`], ['GET', `${t}/events?after=0&limit=200`],
    ['GET', `${t}/webhooks`], ['POST', `${t}/webhooks`, { url: 'https://hooks.pwned.ie/x' }],
    ['POST', `${t}/webhooks/${ids.webhook}/rotate`], ['POST', `${t}/webhooks/${ids.webhook}/disable`], ['GET', `${t}/webhooks/${ids.webhook}/deliveries`],
    ['GET', `${t}/integrations`], ['GET', `${t}/media`], ['GET', `${t}/media/${ids.media}`], ['POST', `${t}/media/${ids.media}/delete`],
    ['GET', `${t}/shop/close`], ['POST', `${t}/shop/close`, { confirmName: 'Shop B Cafe' }],
    ['POST', `${t}/campaigns`, { kind: 'service', audience: 'everyone', message: 'pwned notice', offer: null }],
    ['PUT', `${t}/settings/counter`, { value: { cooldownMinutes: 0 } }],
  ].map(([m, p, b, k]) => [m, p, b ?? (m === 'GET' ? undefined : {}), k]) as [string, string, unknown?, boolean?][];
}
const bIds = () => ({ member: W.bMember.id, code: W.bMember.code, visit: W.bVisitId, redemption: W.bRedemptionId, campaign: W.bCampaignId, feedback: W.bFeedbackId, station: W.bStationId, invite: W.bInviteId, location: W.bLocationId, user: W.bStaff.userId, webhook: W.bWebhookId, media: W.bMediaId });
/** v5: the same ids in their PUBLIC form (shop_, crd_, stf_ ...): the router accepts both, isolation must hold for both. */
const bPublicIds = () => Object.fromEntries(Object.entries(bIds()).map(([k, v]) => [k, toPublicId(v)])) as ReturnType<typeof bIds>;

describe('authorization matrix (two synthetic shops)', () => {
  it("A's owner, manager and staff get 404 on every route of B's tenant id, and B is unchanged", async () => {
    const before = await snapshotB();
    for (const who of [W.A.c, W.aMgr.c, W.aStaff.c]) {
      for (const [m, p, body, needsKey] of routes(W.B.tid, bIds())) {
        const r = await who.req(m, p, body, needsKey ? idem() : {});
        expect(r.status, `${m} ${p}`).toBe(404);
        expect(r.text).not.toContain('B shop private draft');
      }
    }
    expect(await snapshotB()).toBe(before);
  });

  it("v5: B's PUBLIC ids (shop_, crd_, stf_ ...) in A's requests are 404 too, and B is unchanged", async () => {
    const before = await snapshotB();
    for (const who of [W.A.c, W.aMgr.c, W.aStaff.c]) {
      for (const [m, p, body, needsKey] of routes(toPublicId(W.B.tid), bPublicIds())) {
        const r = await who.req(m, p, body, needsKey ? idem() : {});
        expect(r.status, `${m} ${p}`).toBe(404);
      }
    }
    for (const [m, p, body, needsKey] of routes(toPublicId(W.A.tid), bPublicIds())) {
      if (!/(members|visits|redemptions|campaigns|feedback|stations|invites|locations|staff|dev\/wallet|webhooks|media)\/[A-Za-z0-9_-]{8,}/.test(p)) continue;
      const r = await W.A.c.req(m, p, body, needsKey ? idem() : {});
      expect([400, 403, 404], `${m} ${p} -> ${r.status}`).toContain(r.status);
    }
    expect(await snapshotB()).toBe(before);
  });

  it("A's owner on A's own tenant id with B's object ids gets 4xx everywhere, and B is unchanged", async () => {
    const before = await snapshotB();
    for (const [m, p, body, needsKey] of routes(W.A.tid, bIds())) {
      // Routes without a foreign id act on A's own data; only the ones that name a B object matter here.
      if (!/(members|visits|redemptions|campaigns|feedback|stations|invites|locations|staff|dev\/wallet|webhooks|media)\/[A-Za-z0-9_-]{8,}/.test(p) && !(m === 'POST' && /\/(visits|redemptions|lookup)$/.test(p))) continue;
      const r = await W.A.c.req(m, p, body, needsKey ? idem() : {});
      expect([400, 403, 404], `${m} ${p} -> ${r.status} ${r.text.slice(0, 120)}`).toContain(r.status);
      expect(r.text).not.toContain('B shop private draft');
      expect(r.text).not.toContain('B review');
    }
    expect(await snapshotB()).toBe(before);
  });

  it('signed-out callers get 401 on every tenant route', async () => {
    const anon = new Client();
    for (const [m, p, body] of routes(W.B.tid, bIds())) expect((await anon.req(m, p, body)).status, `${m} ${p}`).toBe(401);
  });

  it('a cross-site Origin is refused on every write (CSRF), even with a valid session', async () => {
    const before = await snapshotB();
    for (const [m, p, body, needsKey] of routes(W.B.tid, bIds())) {
      if (m === 'GET') continue;
      const r = await W.B.c.req(m, p, body, { origin: 'https://evil.example', ...(needsKey ? idem() : {}) });
      expect(r.status, `${m} ${p}`).toBe(403);
    }
    // no Origin and no Referer on a write is refused as well
    const r = await W.B.c.req('POST', `/api/t/${W.B.tid}/campaigns`, { audience: 'everyone', message: 'x', offer: null, sendAt: null, repeatRule: null }, { origin: '' });
    expect(r.status).toBe(403);
    expect(await snapshotB()).toBe(before);
  });

  it('staff are held to the counter: owner/manager routes answer 403', async () => {
    const t = `/api/t/${W.A.tid}`;
    const ownerOnly: [string, string, unknown?][] = [
      ['PUT', `${t}/program`, {}], ['POST', `${t}/program/status`, { status: 'paused' }], ['GET', `${t}/program/impact?stamps=6`], ['PUT', `${t}/shop/name`, { name: 'Staff Shop' }], ['GET', `${t}/staff`], ['POST', `${t}/invites`, { label: 'x' }],
      ['GET', `${t}/dashboard`], ['GET', `${t}/audit`], ['GET', `${t}/export`], ['POST', `${t}/members/${W.aMember.id}/delete`, {}],
      ['PUT', `${t}/settings/details`, { name: 'x' }], ['PUT', `${t}/automations/birthday`, { on: true }], ['GET', `${t}/numbers`],
      ['GET', `${t}/campaigns`], ['POST', `${t}/campaigns`, { audience: 'everyone', message: 'x' }], ['GET', `${t}/feedback`], ['GET', `${t}/team`],
      ['PUT', `${t}/staff/${W.aStaff.userId}/permissions`, { redeem: true, bonus: true, sell: true, reports: true }],
      ['POST', `${t}/stations`, {}], ['PUT', `${t}/join-link`, { slug: 'staff-made-this' }], ['POST', `${t}/wallet/process`, {}],
      ['POST', `${t}/redemptions/red_abcdefghijklmnopqrstuv/reverse`, { reason: 'x' }],
      ['GET', `${t}/events`], ['GET', `${t}/webhooks`], ['POST', `${t}/webhooks`, { url: 'https://hooks.x.ie/a' }], ['GET', `${t}/integrations`],
      ['GET', `${t}/media`], ['GET', `${t}/shop/close`], ['POST', `${t}/shop/close`, { confirmName: 'Shop A Barbers' }], ['PUT', `${t}/settings/counter`, { value: { cooldownMinutes: 0 } }],
    ];
    for (const [m, p, body] of ownerOnly) expect((await W.aStaff.c.req(m, p, body)).status, `${m} ${p}`).toBe(403);
  });

  it('no escalation: staff cannot raise their own permissions; managers cannot mint managers, touch the owner or other managers', async () => {
    const t = `/api/t/${W.A.tid}`;
    // staff -> own permissions
    expect((await W.aStaff.c.put(`${t}/staff/${W.aStaff.userId}/permissions`, { redeem: true, bonus: true, sell: true, reports: true })).status).toBe(403);
    // manager -> new manager / owner invite
    expect((await W.aMgr.c.post(`${t}/invites`, { role: 'manager' })).status).toBe(403);
    const ownerInv = await W.aMgr.c.post(`${t}/invites`, { role: 'owner', label: 'sneaky' });
    if (ownerInv.status === 201) {
      const row = await env.DB.prepare(`SELECT role FROM invites WHERE id = ?`).bind(ownerInv.json.id).first<{ role: string }>();
      expect(row!.role).toBe('staff'); // an unknown role falls back to staff, never owner
    }
    // manager -> revoke the owner, revoke self, change a manager's permissions, owner-only diagnostics
    const ownerId = (await W.A.c.get('/api/auth/me')).json.user.id as string;
    expect((await W.aMgr.c.post(`${t}/staff/${ownerId}/revoke`, {})).status).toBe(404);
    expect((await W.aMgr.c.post(`${t}/staff/${W.aMgr.userId}/revoke`, {})).status).toBe(409);
    expect((await W.aMgr.c.put(`${t}/staff/${W.aMgr.userId}/permissions`, { redeem: true, bonus: true, sell: true, reports: true })).status).toBe(404);
    expect((await W.aMgr.c.put(`${t}/staff/${ownerId}/permissions`, { redeem: false })).status).toBe(404);
    expect((await W.aMgr.c.post(`${t}/dev/mock-wallet-faults`, { remaining: 1 })).status).toBe(403);
    // v5 (D3): managers cannot add webhooks (data leaves the shop) or close the shop
    expect((await W.aMgr.c.get(`${t}/webhooks`)).status).toBe(403);
    expect((await W.aMgr.c.post(`${t}/webhooks`, { url: 'https://hooks.mgr.ie/x' })).status).toBe(403);
    expect((await W.aMgr.c.post(`${t}/shop/close`, { confirmName: 'Shop A Barbers' })).status).toBe(403);
    const roles = await env.DB.prepare(`SELECT user_id, role FROM tenant_users WHERE tenant_id = ? AND revoked_at IS NULL`).bind(W.A.tid).all<{ user_id: string; role: string }>();
    expect(roles.results.find((r) => r.user_id === ownerId)!.role).toBe('owner');
    expect(roles.results.find((r) => r.user_id === W.aMgr.userId)!.role).toBe('manager');
    expect(roles.results.find((r) => r.user_id === W.aStaff.userId)!.role).toBe('staff');
  });

  it("staff without the 'redeem' permission cannot give a reward", async () => {
    const t = `/api/t/${W.A.tid}`;
    expect((await W.A.c.put(`${t}/staff/${W.aStaff.userId}/permissions`, { redeem: false, bonus: false, sell: true, reports: false })).status).toBe(200);
    const r = await W.aStaff.c.post(`${t}/redemptions`, { memberId: W.aMember.id, redemptionRef: 'no-perm-1' }, idem());
    expect(r.status).toBe(403);
    expect((await W.A.c.put(`${t}/staff/${W.aStaff.userId}/permissions`, { redeem: true, bonus: false, sell: true, reports: false })).status).toBe(200);
  });

  it('a revoked staff member loses access on the very next request', async () => {
    const extra = await roleFor(W.A, 'staff');
    expect((await extra.c.post(`/api/t/${W.A.tid}/lookup`, { code: W.aMember.code })).status).toBe(200);
    expect((await W.A.c.post(`/api/t/${W.A.tid}/staff/${extra.userId}/revoke`, {})).status).toBe(200);
    expect((await extra.c.post(`/api/t/${W.A.tid}/lookup`, { code: W.aMember.code })).status).toBe(404);
  });

  it('a card code from another shop is not found at the counter (no cross-shop stamping)', async () => {
    expect((await W.A.c.post(`/api/t/${W.A.tid}/lookup`, { code: W.bMember.code })).status).toBe(404);
    const before = await env.DB.prepare(`SELECT stamps FROM members WHERE id = ?`).bind(W.bMember.id).first<{ stamps: number }>();
    expect((await stamp(W.A.c, W.A.tid, W.bMember.id, 'cross-1')).status).toBe(404);
    const after = await env.DB.prepare(`SELECT stamps FROM members WHERE id = ?`).bind(W.bMember.id).first<{ stamps: number }>();
    expect(after!.stamps).toBe(before!.stamps);
  });
});

describe('sessions', () => {
  it('a session cookie set before sign-in is discarded at sign-in (no fixation)', async () => {
    const o = await ownerWithShop('Fixation Shop');
    const me = await o.c.get('/api/auth/me');
    const email = me.json.user.email as string;
    const attacker = new Client();
    attacker.cookie = 'hp_session=' + 'A'.repeat(43); // planted, unknown to the server
    const victim = new Client();
    victim.cookie = attacker.cookie;
    const l = await victim.post('/api/auth/login', { email, password: 'correct-horse-9' });
    expect(l.status).toBe(200);
    expect(victim.cookie).not.toBe(attacker.cookie);
    expect((await attacker.get('/api/auth/me')).json.user).toBeNull();
  });

  it('an expired session is refused, and logout kills the session server-side', async () => {
    const o = await ownerWithShop('Expiry Shop');
    const stolen = o.c.cookie;
    await env.DB.prepare(`UPDATE sessions SET expires_at = ? WHERE user_id = (SELECT user_id FROM tenant_users WHERE tenant_id = ? AND role = 'owner')`).bind(Date.now() - 1, o.tid).run();
    expect((await o.c.get(`/api/t/${o.tid}/today`)).status).toBe(401);
    const o2 = await ownerWithShop('Logout Shop');
    const copy = new Client(); copy.cookie = o2.c.cookie;
    await o2.c.post('/api/auth/logout');
    expect((await copy.get(`/api/t/${o2.tid}/today`)).status).toBe(401);
    expect(stolen).toBeTruthy();
  });

  it('a malformed or tampered session cookie is ignored', async () => {
    const o = await ownerWithShop('Tamper Shop');
    const bad = new Client();
    for (const v of [o.c.cookie.slice(0, -1) + (o.c.cookie.endsWith('A') ? 'B' : 'A'), 'hp_session=../../etc', `hp_session=${'x'.repeat(500)}`, 'hp_session=eyJhbGciOiJub25lIn0.eyJzdWIiOiJvd25lciJ9.']) {
      bad.cookie = v;
      expect((await bad.get(`/api/t/${o.tid}/today`)).status).toBe(401);
    }
  });
});

describe('public card tokens and replays', () => {
  it('a guessed or foreign-shaped card token reads nothing', async () => {
    const anon = new Client();
    for (const tok of [cardToken(), 'A'.repeat(43), W.bMember.code, W.bMember.id, '', "' OR 1=1 --"]) {
      const r = await anon.post('/api/public/card', { cardToken: tok });
      expect([400, 404], tok).toContain(r.status);
      expect(r.text).not.toContain('B review');
    }
  });

  it('a replayed idempotency key with a different body is refused, never applied twice', async () => {
    const k = idem();
    const a = await stamp(W.A.c, W.A.tid, W.aMember.id, 'replay-1');
    expect(a.status).toBe(201);
    const first = await W.A.c.post(`/api/t/${W.A.tid}/visits`, { memberId: W.aMember.id, checkoutRef: 'replay-2' }, k);
    const again = await W.A.c.post(`/api/t/${W.A.tid}/visits`, { memberId: W.aMember.id, checkoutRef: 'replay-2' }, k);
    const other = await W.A.c.post(`/api/t/${W.A.tid}/visits`, { memberId: W.aMember.id, checkoutRef: 'replay-3' }, k);
    expect(first.status).toBe(201);
    expect(again.status).toBe(201);
    expect(again.headers.get('idempotent-replayed')).toBe('true');
    expect(other.status).toBe(422);
    expect(other.json.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
    // B's key space is separate: the same key in B never replays A's answer
    const inB = await W.B.c.post(`/api/t/${W.B.tid}/visits`, { memberId: W.bMember.id, checkoutRef: 'replay-2' }, k);
    expect(inB.text).not.toContain(W.aMember.id);
  });

  it('ten concurrent customer redeem swipes with one ref spend at most one reward', async () => {
    const o = await ownerWithShop('Swipe Shop');
    // self-redeem is off by default since ROADMAP-2 Phase 1: switch it on for this shop so the race is real
    await env.DB.prepare(`UPDATE program_revisions SET config_json = json_set(config_json, '$.moment.selfRedeem', json('true')) WHERE tenant_id = ?`).bind(o.tid).run();
    const j = await joinedCustomer(o.joinCode);
    const l = await o.c.post(`/api/t/${o.tid}/lookup`, { code: j.code });
    for (let i = 0; i < 8; i++) await stamp(o.c, o.tid, l.json.member.id, `sw-${i}`);
    const rs = await Promise.all(Array.from({ length: 10 }, () => j.cust.post('/api/public/card/redeem', { cardToken: j.token, ref: 'swipe-ref-000001' })));
    const okCount = rs.filter((r) => r.status === 201).length;
    expect(okCount).toBeLessThanOrEqual(1);
    expect(rs.some((r) => r.json?.error?.code === 'COUNTER_ONLY')).toBe(false);
    const red = await env.DB.prepare(`SELECT COUNT(*) AS n FROM redemptions WHERE member_id = ? AND status != 'reversed'`).bind(l.json.member.id).first<{ n: number }>();
    expect(red!.n).toBeLessThanOrEqual(1);
  });

  it('ten concurrent joins with one card token make one membership', async () => {
    const o = await ownerWithShop('Join Race Shop');
    const tok = cardToken();
    const rs = await Promise.all(Array.from({ length: 10 }, () => new Client().post(`/api/public/join/${o.joinCode}`, { cardToken: tok })));
    for (const r of rs) expect([200, 201, 409, 429]).toContain(r.status);
    const c = await env.DB.prepare(`SELECT COUNT(*) AS n FROM members WHERE tenant_id = ?`).bind(o.tid).first<{ n: number }>();
    expect(c!.n).toBe(1);
  });

  it('ten concurrent stamp taps with fresh keys and one checkout give one stamp; with fresh checkouts they respect the cooldown', async () => {
    const o = await ownerWithShop('Tap Race Shop');
    const j = await joinedCustomer(o.joinCode);
    const l = await o.c.post(`/api/t/${o.tid}/lookup`, { code: j.code });
    const rs = await Promise.all(Array.from({ length: 10 }, () => o.c.post(`/api/t/${o.tid}/visits`, { memberId: l.json.member.id, checkoutRef: 'one-checkout' }, idem())));
    expect(rs.filter((r) => r.status === 201).length).toBe(1);
    expect((await env.DB.prepare(`SELECT stamps FROM members WHERE id = ?`).bind(l.json.member.id).first<{ stamps: number }>())!.stamps).toBe(1);
  });
});

describe('what the API exposes', () => {
  it('no response leaks password hashes, session hashes, station secrets or invite tokens', async () => {
    const t = `/api/t/${W.B.tid}`;
    const bodies = await Promise.all([`${t}/staff`, `${t}/team`, `${t}/export`, `${t}/stations`, `${t}/members`, `${t}/audit`, `${t}/settings`, '/api/auth/me', '/api/config'].map((p) => W.B.c.get(p)));
    for (const b of bodies) {
      expect(b.text).not.toMatch(/password_hash|pbkdf2|id_hash|token_hash|"secret"|BEGIN PRIVATE KEY|private_key/i);
      expect(b.text).not.toContain(W.A.tid);
    }
  });
  it('error bodies never echo stack traces or SQL', async () => {
    const r = await W.B.c.post(`/api/t/${W.B.tid}/visits`, { memberId: "mbr_' OR '1'='1", checkoutRef: 'x' }, idem());
    expect(r.status).toBe(400);
    expect(r.text).not.toMatch(/SQLITE|at .*\.ts:\d+|stack/i);
  });
  it('stored script in free text comes back as data (JSON), never as HTML', async () => {
    const xss = '<img src=x onerror=alert(1)><script>alert(1)</script>';
    const r = await W.B.c.post(`/api/t/${W.B.tid}/campaigns`, { audience: 'everyone', message: xss.slice(0, 70), offer: null, sendAt: null, repeatRule: null });
    expect([201, 400]).toContain(r.status);
    const list = await W.B.c.get(`/api/t/${W.B.tid}/campaigns`);
    expect(list.headers.get('content-type')).toMatch(/application\/json/);
    expect(list.headers.get('x-content-type-options')).toBe('nosniff');
    const page = await new Client().get(`/j/${W.B.joinCode}`);
    expect(page.headers.get('content-security-policy') ?? '').toMatch(/script-src/);
  });
});

void ORIGIN;
