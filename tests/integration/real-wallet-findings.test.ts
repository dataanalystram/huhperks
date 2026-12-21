// Real Google Wallet test findings (16 Dec 2026), fixed on fix/wallet-bugs: B6 (stamp route on a non-stamp card,
// wrong card.view on a challenge card) and B7 (join page promising a welcome stamp the card kind never grants).
import { COUNTER_READY_KINDS } from '../../src/shared/schemas/programs';
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { idem, joinedCustomer, legacyDesignOnlyRevision, ownerWithShop } from './client';
import { TEMPLATES } from '../../src/shared/program';

// Like the real shop that found it: a challenge card whose old stamps config still says 20.
const program = { ...TEMPLATES.cafe.defaults, shopName: 'Synthetic Streak Gym', stampsRequired: 20 };

async function kindShop(kind: string, config: Record<string, unknown>, opts: { welcomeStamp?: boolean } = {}) {
  const o = await ownerWithShop('Synthetic Streak Gym', opts);
  if (!COUNTER_READY_KINDS.includes(kind as never)) { await legacyDesignOnlyRevision(o.tid, kind, config); return o; }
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

describe('B7: the join page promises the welcome stamp only where it is granted', () => {
  const info = async (o: { joinCode: string }) => (await new (await import('./client')).Client().get(`/api/public/join/${o.joinCode}`)).json;

  it('challenge shop with the untouched default: no "first one is on us", no welcome stamp, and join gives 0', async () => {
    const o = await kindShop('challenge', { days: 30, countAfterMinutes: 60, restTotal: 1 }, { welcomeStamp: true });
    const j = await info(o);
    const jp = j.program?.joinPage ?? j.joinPage;
    expect(jp.welcome).toBe('Check in every time you visit and build your streak.');
    expect(jp.welcome).not.toMatch(/on us/i);
    expect(jp.welcomeStamp).toBe(false);
    const c = await joinedCustomer(o.joinCode);
    const card = await c.cust.post('/api/public/card', { cardToken: c.token });
    expect(card.json.card.stamps).toBe(0);
    // stored settings are untouched (read-time only)
    const s = await o.c.get(`/api/t/${o.tid}/settings`);
    expect(s.json.settings?.join_page?.welcome ?? s.json.join_page?.welcome).toBe('One stamp every time you visit. The first one is on us.');
  });

  it("challenge shop with its own text: shown exactly as the shop wrote it", async () => {
    const o = await kindShop('challenge', { days: 30, countAfterMinutes: 60, restTotal: 1 }, { welcomeStamp: true });
    const mine = 'Thirty days. Show up, check in, win a free month.';
    expect((await o.c.put(`/api/t/${o.tid}/settings/join_page`, { value: { welcome: mine } })).status).toBe(200);
    const j = await info(o);
    expect((j.program?.joinPage ?? j.joinPage).welcome).toBe(mine);
  });

  it('stamp shop with the switch on keeps the promise and keeps it (1 welcome stamp)', async () => {
    const o = await ownerWithShop('Synthetic Welcome Shop', { welcomeStamp: true });
    const j = await info(o);
    expect((j.program?.joinPage ?? j.joinPage)).toMatchObject({ welcome: 'One stamp every time you visit. The first one is on us.', welcomeStamp: true });
    const c = await joinedCustomer(o.joinCode);
    expect((await c.cust.post('/api/public/card', { cardToken: c.token })).json.card.stamps).toBe(1);
  });

  it('stamp shop with the switch off: the default no longer says the first one is free', async () => {
    const o = await ownerWithShop('Synthetic No Welcome Shop');
    const j = await info(o);
    expect((j.program?.joinPage ?? j.joinPage)).toMatchObject({ welcome: 'One stamp every time you visit.', welcomeStamp: false });
  });
});
