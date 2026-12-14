// v3.2: A gift on the way — earned once per card at the gift stamp, shown on the card, given once at the counter.
import { describe, expect, it } from 'vitest';
import { env } from 'cloudflare:test';
import { joinedCustomer, ownerWithShop } from './client';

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
});
