// v3.2: counter tablet self-stamp with a 20-second code.
import { describe, expect, it } from 'vitest';
import { env } from 'cloudflare:test';
import { Client, joinedCustomer, ownerWithShop, staffFor } from './client';
import { STATION_WINDOW_MS, stationCode } from '../../src/worker/routes/station';

async function tablet(o: Awaited<ReturnType<typeof ownerWithShop>>) {
  const r = await o.c.post(`/api/t/${o.tid}/stations`, { label: 'Till' });
  expect(r.status).toBe(201);
  const dev = new Client();
  const code = await dev.req('GET', '/api/station/code', undefined, { 'x-station-token': r.json.stationToken });
  expect(code.status).toBe(200);
  return { id: r.json.id as string, token: r.json.stationToken as string, dev, code: code.json };
}
const codeOf = (u: string) => u.split('#')[1]!;

describe('counter tablet', () => {
  it('owner makes a tablet; the code rotates; a customer stamps their own card once per visit', async () => {
    const o = await ownerWithShop('Tablet Barbers');
    const t = await tablet(o);
    expect(t.code.stampUrl).toMatch(/\/s#stn_/);
    expect(t.code.joinUrl).toContain(`/j/${o.joinCode}`);
    const cust = await joinedCustomer(o.joinCode);
    const s1 = await cust.cust.post('/api/public/station/stamp', { code: codeOf(t.code.stampUrl), cardTokens: ['x'.repeat(10), cust.token] });
    expect(s1.status).toBe(201);
    expect(s1.json.stamps).toBe(1);
    // the same scan again: one visit
    const s2 = await cust.cust.post('/api/public/station/stamp', { code: codeOf(t.code.stampUrl), cardTokens: [cust.token] });
    expect([200, 409]).toContain(s2.status);
    const n = await env.DB.prepare(`SELECT COUNT(*) AS n FROM visits WHERE tenant_id = ? AND status = 'recorded'`).bind(o.tid).first<{ n: number }>();
    expect(n!.n).toBe(1);
    // ROADMAP-2 Phase 1: a different customer with the SAME code is refused (one code = one stamp on one card) ...
    const c2 = await joinedCustomer(o.joinCode);
    const s3 = await c2.cust.post('/api/public/station/stamp', { code: codeOf(t.code.stampUrl), cardTokens: [c2.token] });
    expect(s3.status).toBe(409);
    expect(s3.json.error.code).toBe('CODE_USED');
    // ... and gets their own stamp with the next code the tablet shows
    const next = await t.dev.req('GET', '/api/station/code', undefined, { 'x-station-token': t.token });
    expect(next.json.stampUrl).not.toBe(t.code.stampUrl);
    expect(next.json.pollMs).toBeLessThanOrEqual(5000);
    const s4 = await c2.cust.post('/api/public/station/stamp', { code: codeOf(next.json.stampUrl), cardTokens: [c2.token] });
    expect(s4.status).toBe(201);
  });

  it('ROADMAP-2 Phase 1 (security High): a relayed code gives ONE stamp, whoever is first; the reuse is audited', async () => {
    const o = await ownerWithShop('Tablet Relay');
    const t = await tablet(o);
    const code = codeOf(t.code.stampUrl);
    // a photo of the code forwarded to five friends outside the shop
    const friends = await Promise.all(Array.from({ length: 5 }, () => joinedCustomer(o.joinCode)));
    const rs = [];
    for (const f of friends) rs.push(await f.cust.post('/api/public/station/stamp', { code, cardTokens: [f.token] }));
    expect(rs.filter((r) => r.status === 201)).toHaveLength(1);
    expect(rs.filter((r) => r.status === 409 && r.json.error.code === 'CODE_USED')).toHaveLength(4);
    const n = await env.DB.prepare(`SELECT COUNT(*) AS n FROM visits WHERE tenant_id = ? AND status = 'recorded'`).bind(o.tid).first<{ n: number }>();
    expect(n!.n).toBe(1);
    const reused = await env.DB.prepare(`SELECT COUNT(*) AS n FROM audit_events WHERE tenant_id = ? AND action = 'station.code_reused'`).bind(o.tid).first<{ n: number }>();
    expect(reused!.n).toBe(4);
    // concurrent relay: ten phones at once with a fresh code still give at most one stamp
    const fresh = codeOf((await t.dev.req('GET', '/api/station/code', undefined, { 'x-station-token': t.token })).json.stampUrl);
    const crowd = await Promise.all(Array.from({ length: 10 }, () => joinedCustomer(o.joinCode)));
    const burst = await Promise.all(crowd.map((f) => f.cust.post('/api/public/station/stamp', { code: fresh, cardTokens: [f.token] })));
    expect(burst.filter((r) => r.status === 201).length).toBeLessThanOrEqual(1);
    const n2 = await env.DB.prepare(`SELECT COUNT(*) AS n FROM visits WHERE tenant_id = ? AND status = 'recorded'`).bind(o.tid).first<{ n: number }>();
    expect(n2!.n).toBeLessThanOrEqual(2);
  });

  it('a code is bound to its station: a valid code from tablet A with a sequence number it never showed is refused', async () => {
    const o = await ownerWithShop('Tablet Bound');
    const t = await tablet(o);
    const cust = await joinedCustomer(o.joinCode);
    // re-sign the same window with another seq using the wrong (no) secret: the signature check fails
    const parts = codeOf(t.code.stampUrl).split('.');
    expect(parts).toHaveLength(4);
    const bumped = [parts[0], parts[1], String(Number(parts[2]) + 1), parts[3]].join('.');
    expect((await cust.cust.post('/api/public/station/stamp', { code: bumped, cardTokens: [cust.token] })).status).toBe(410);
    // the old three-part format is no longer accepted
    expect((await cust.cust.post('/api/public/station/stamp', { code: [parts[0], parts[1], parts[3]].join('.'), cardTokens: [cust.token] })).status).toBe(400);
    // a second tablet of another shop never claims this shop's code space
    const other = await ownerWithShop('Tablet Other');
    const t2 = await tablet(other);
    expect(t2.code.stampUrl.split('#')[1]!.split('.')[0]).not.toBe(parts[0]);
    const rows = await env.DB.prepare(`SELECT COUNT(*) AS n FROM station_code_uses WHERE tenant_id = ?`).bind(other.tid).first<{ n: number }>();
    expect(rows!.n).toBe(0);
  });

  it('old, forged and foreign codes are refused; a card from another shop is not found', async () => {
    const o = await ownerWithShop('Tablet Cafe');
    const t = await tablet(o);
    const cust = await joinedCustomer(o.joinCode);
    const row = await env.DB.prepare(`SELECT secret FROM stations WHERE id = ?`).bind(t.id).first<{ secret: string }>();
    const old = await stationCode(t.id, row!.secret, Date.now() - 3 * STATION_WINDOW_MS);
    expect((await cust.cust.post('/api/public/station/stamp', { code: old.code, cardTokens: [cust.token] })).status).toBe(410);
    const forged = codeOf(t.code.stampUrl).replace(/\.[A-Za-z0-9_-]{16}$/, '.AAAAAAAAAAAAAAAA');
    expect((await cust.cust.post('/api/public/station/stamp', { code: forged, cardTokens: [cust.token] })).status).toBe(410);
    const other = await ownerWithShop('Other Shop');
    const stranger = await joinedCustomer(other.joinCode);
    const r = await stranger.cust.post('/api/public/station/stamp', { code: codeOf(t.code.stampUrl), cardTokens: [stranger.token] });
    expect(r.status).toBe(404);
    expect(r.json.error.code).toBe('NO_CARD_HERE');
  });

  it('a switched-off tablet stops working; staff cannot make tablets', async () => {
    const o = await ownerWithShop('Tablet Off');
    const t = await tablet(o);
    expect((await o.c.post(`/api/t/${o.tid}/stations/${t.id}/revoke`)).status).toBe(200);
    expect((await t.dev.req('GET', '/api/station/code', undefined, { 'x-station-token': t.token })).status).toBe(401);
    const cust = await joinedCustomer(o.joinCode);
    expect((await cust.cust.post('/api/public/station/stamp', { code: codeOf(t.code.stampUrl), cardTokens: [cust.token] })).status).toBe(410);
    const { s } = await staffFor(o);
    expect((await s.post(`/api/t/${o.tid}/stations`, {})).status).toBe(403);
  });
});
