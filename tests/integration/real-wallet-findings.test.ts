// Real Google Wallet test findings (16 Dec 2026), fixed on fix/wallet-bugs: B6 (stamp route on a non-stamp card,
// wrong card.view on a challenge card) and B7 (join page promising a welcome stamp the card kind never grants).
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { idem, joinedCustomer, ownerWithShop } from './client';
import { TEMPLATES } from '../../src/shared/program';

// Like the real shop that found it: a challenge card whose old stamps config still says 20.
const program = { ...TEMPLATES.cafe.defaults, shopName: 'Synthetic Streak Gym', stampsRequired: 20 };

async function kindShop(kind: string, config: Record<string, unknown>, opts: { welcomeStamp?: boolean } = {}) {
  const o = await ownerWithShop('Synthetic Streak Gym', opts);
  const r = await o.c.put(`/api/t/${o.tid}/program`, { program, v2: { kind, config, design: { cardColor: '#0F3B2E', stampColor: '#B8F000', pattern: 'grid' } } });
  expect(r.status, r.text).toBe(200);
  return o;
}
async function member(o: Awaited<ReturnType<typeof ownerWithShop>>) {
  const j = await joinedCustomer(o.joinCode);
  const l = await o.c.post(`/api/t/${o.tid}/lookup`, { code: j.code });
  return { j, memberId: l.json.member.id as string };
}
const stampsOf = async (id: string) => (await env.DB.prepare(`SELECT stamps FROM members WHERE id = ?`).bind(id).first<{ stamps: number }>())!.stamps;

describe('B6: the stamp route only stamps cards that take stamps', () => {
  it('challenge card: POST /visits is 409 CARD_KIND_NO_STAMPS naming the check-in path; no hidden stamp', async () => {
    const o = await kindShop('challenge', { days: 30, countAfterMinutes: 0, restTotal: 1 });
    const { j, memberId } = await member(o);
    const r = await o.c.post(`/api/t/${o.tid}/visits`, { memberId, checkoutRef: 'chk-b6-1' }, idem());
    expect(r.status, r.text).toBe(409);
    expect(r.json.error.code).toBe('CARD_KIND_NO_STAMPS');
    const det = Object.fromEntries((r.json.error.fields as { field: string; message: string }[]).map((d) => [d.field, d.message]));
    expect(det.kind).toBe('challenge');
    expect(det.checkinPath).toBe(`/api/t/${o.tid}/members/${memberId}/checkin`);
    expect(await stampsOf(memberId)).toBe(0);
    // the named path works
    expect((await o.c.post(det.checkinPath!)).status).toBe(201);
    const card = await j.cust.post('/api/public/card', { cardToken: j.token });
    expect(card.json.card.challenge).toMatchObject({ done: 1, days: 30 });
    expect(card.json.card.view).toMatchObject({ filled: 1, required: 30, rewardsReady: 0, label: 'Day 1 of 30' });
  });

  it('challenge card page: view is the days (Day 0 of 30), never stamps / old stampsRequired (was "1/20")', async () => {
    const o = await kindShop('challenge', { days: 30, countAfterMinutes: 60, restTotal: 1 });
    const { j, memberId } = await member(o);
    // even a card that picked up a hidden stamp before this fix shows its days
    await env.DB.prepare(`UPDATE members SET stamps = 1 WHERE id = ?`).bind(memberId).run();
    const card = await j.cust.post('/api/public/card', { cardToken: j.token });
    expect(card.json.card.view).toMatchObject({ state: 'empty', filled: 0, required: 30, label: 'Day 0 of 30' });
  });

  it('stamp and spin cards still stamp (201)', async () => {
    const s = await ownerWithShop('Synthetic Stamp Shop');
    const a = await member(s);
    expect((await s.c.post(`/api/t/${s.tid}/visits`, { memberId: a.memberId, checkoutRef: 'chk-b6-s' }, idem())).status).toBe(201);
    expect(await stampsOf(a.memberId)).toBe(1);
  });

  it('another non-stamp kind (points) is refused too, without a check-in path', async () => {
    const o = await kindShop('points', {});
    const { memberId } = await member(o);
    const r = await o.c.post(`/api/t/${o.tid}/visits`, { memberId, checkoutRef: 'chk-b6-p' }, idem());
    expect(r.status, r.text).toBe(409);
    expect(r.json.error.code).toBe('CARD_KIND_NO_STAMPS');
    expect((r.json.error.fields as { field: string }[]).map((d) => d.field)).toEqual(['kind']);
  });
});
