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
    // a different customer, same code: their own stamp
    const c2 = await joinedCustomer(o.joinCode);
    const s3 = await c2.cust.post('/api/public/station/stamp', { code: codeOf(t.code.stampUrl), cardTokens: [c2.token] });
    expect(s3.status).toBe(201);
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
