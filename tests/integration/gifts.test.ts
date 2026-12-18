// v3.2: A gift on the way — earned once per card at the gift stamp, shown on the card, given once at the counter.
import { describe, expect, it } from 'vitest';
import { env } from 'cloudflare:test';
import { grantBonus } from '../../src/worker/services/auto-run';
import { Client, joinedCustomer, ownerWithShop } from './client';

async function giftOn(tid: string, atStamp: number, text = 'A free hot towel') {
  const rev = await env.DB.prepare(`SELECT pr.id, pr.config_json, pr.kind FROM programs p JOIN program_revisions pr ON pr.id = p.current_revision_id WHERE p.tenant_id = ?`).bind(tid).first<{ id: string; config_json: string | null; kind: string | null }>();
  const cfg = JSON.parse(rev!.config_json || '{}');
  cfg.gift = { on: true, text, atStamp };
  await env.DB.prepare(`UPDATE program_revisions SET config_json = ?, kind = COALESCE(kind, 'stamps') WHERE id = ?`).bind(JSON.stringify(cfg), rev!.id).run();
}
const stamp = (o: Awaited<ReturnType<typeof ownerWithShop>>, memberId: string, n: number) =>
  o.c.post(`/api/t/${o.tid}/visits`, { memberId, checkoutRef: `chk-${n}-${Math.random().toString(36).slice(2, 10)}`, quantity: 1, stampAgain: true }, { 'idempotency-key': `idem-${n}-${Math.random().toString(36).slice(2, 12)}` });

describe('a gift on the way', () => {
  it('reaching the gift stamp earns it once; card + counter show it; staff give it once', async () => {
    const o = await ownerWithShop('Gift Barbers');
    await giftOn(o.tid, 3);
    const cust = await joinedCustomer(o.joinCode);
    const look = await o.c.post(`/api/t/${o.tid}/lookup`, { code: cust.code });
    const memberId = look.json.member.id as string;
    let earned = 0;
    for (let i = 0; i < 4; i++) {
      const r = await stamp(o, memberId, i);
      expect([200, 201]).toContain(r.status);
      if (r.json.giftEarnedNow) earned++;
    }
    expect(earned).toBe(1);
    const g = await o.c.get(`/api/t/${o.tid}/members/${memberId}/gift`);
    expect(g.json.gift.text).toBe('A free hot towel');
    const card = await cust.cust.post('/api/public/card', { cardToken: cust.token });
    expect(card.json.card.gift.text).toBe('A free hot towel');
    expect((await o.c.post(`/api/t/${o.tid}/members/${memberId}/gift/use`, { giftId: g.json.gift.id })).status).toBe(200);
    expect((await o.c.post(`/api/t/${o.tid}/members/${memberId}/gift/use`, { giftId: g.json.gift.id })).status).toBe(404);
    expect((await o.c.get(`/api/t/${o.tid}/members/${memberId}/gift`)).json.gift).toBeNull();
    // another shop cannot see or give it
    const other = await ownerWithShop('Other Gift');
    expect((await other.c.post(`/api/t/${other.tid}/members/${memberId}/gift/use`, { giftId: g.json.gift.id })).status).toBe(404);
  });
  it('a bonus can reach the milestone; simultaneous handovers complete only once', async () => {
    const o = await ownerWithShop('Gift Coffee');
    await giftOn(o.tid, 3, 'A free pastry');
    const customer = await joinedCustomer(o.joinCode);
    const lookup = await o.c.post(`/api/t/${o.tid}/lookup`, { code: customer.code });
    const memberId = lookup.json.member.id as string;
    await stamp(o, memberId, 0);
    await stamp(o, memberId, 1);
    const path = `/api/t/${o.tid}/members/${memberId}/gift`;
    expect((await o.c.get(path)).json.gift).toBeNull();
    const bonus = { tenantId: o.tid, memberId, quantity: 1, ref: 'friend:gift:test', sourceId: 'ref-gift', reason: 'brought_a_friend', now: Date.now() };
    expect(await grantBonus(env.DB, bonus)).toBe(true);
    expect(await grantBonus(env.DB, bonus)).toBe(false);
    const giftId = (await o.c.get(path)).json.gift.id as string;
    const replies = await Promise.all([o.c.post(path + '/use', { giftId }), o.c.post(path + '/use', { giftId })]);
    expect(replies.map((r) => r.status).sort()).toEqual([200, 404]);
    expect((await o.c.post(`/api/t/${o.tid}/lookup`, { code: customer.code })).json.member.stamps).toBe(3);
    const r = await customer.cust.post('/api/public/card', { cardToken: customer.token });
    expect(r.json.card.gift).toBeNull();
    expect(r.json.card.giftClaimed).toEqual({ text: 'A free pastry', atStamp: 3 });
  });
  it('a counter tablet stamp can unlock the same gift for staff handover', async () => {
    const o = await ownerWithShop('Gift Tablet');
    await giftOn(o.tid, 3, 'A free tea');
    const customer = await joinedCustomer(o.joinCode);
    const lookup = await o.c.post(`/api/t/${o.tid}/lookup`, { code: customer.code });
    const memberId = lookup.json.member.id as string;
    await stamp(o, memberId, 0);
    await stamp(o, memberId, 1);
    // Previous paid visits happened yesterday, not during this station's cooldown window.
    await env.DB.prepare('UPDATE visits SET created_at = ? WHERE tenant_id = ? AND member_id = ?').bind(Date.now() - 24 * 3600_000, o.tid, memberId).run();
    const provisioned = await o.c.post(`/api/t/${o.tid}/stations`, { label: 'Till' });
    expect(provisioned.status).toBe(201);
    const device = new Client();
    const rotating = await device.req('GET', '/api/station/code', undefined, { 'x-station-token': provisioned.json.stationToken });
    expect(rotating.status).toBe(200);
    expect((await customer.cust.post('/api/public/station/stamp', { code: rotating.json.stampUrl.split('#')[1], cardTokens: [customer.token] })).status).toBe(201);
    const card = await customer.cust.post('/api/public/card', { cardToken: customer.token });
    expect(card.json.card.gift).toEqual({ text: 'A free tea', atStamp: 3 });
    const detail = await o.c.get(`/api/t/${o.tid}/members/${memberId}`);
    expect(detail.json.customer.gift).toMatchObject({ text: 'A free tea' });
  });
});
