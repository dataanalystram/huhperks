// v3.2: counter with several customers in a row, the customer's own redeem (live ticket), thank-you stamps, the
// card-page extras and the private visit rating. Synthetic data on the local D1 (mock wallet).
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { Client, cardToken, idem, ownerWithShop } from './client';

const GROOMER = {
  program: { template: 'beauty', shopName: 'Waggy Tails Test', accent: '#B8F000', stampIcon: 'mark', stampsRequired: 6, rewardText: 'A free nail trim', rewardTerms: 'One stamp per paid visit. No cash value.', bookingUrl: null },
  v2: {
    kind: 'stamps',
    config: { stamps: 6, firstStampFree: false, reward: 'A free nail trim', earn: { cooldownHours: 4, vip: { on: true, silverAfter: 3, silverPerk: '5% off every visit', goldAfter: 20, goldPerk: '10% off' } }, moment: { effect: 'stamp_rain', thankYouStamps: 1, selfRedeem: true } },
    design: { cardColor: '#0F3B2E', stampColor: '#B8F000', background: 'pattern', pattern: 'rings', symbol: 'paw' },
    placeType: 'pet',
  },
};

async function groomer(overrides: Record<string, unknown> = {}) {
  const c = new Client();
  await c.post('/api/auth/signup', { email: `groom.${crypto.randomUUID().slice(0, 8)}@example.test`, password: 'correct-horse-9', displayName: 'Owner' });
  const v2 = { ...GROOMER.v2, config: { ...GROOMER.v2.config, moment: { ...GROOMER.v2.config.moment, ...overrides } } };
  const shop = await c.post('/api/shops', { program: GROOMER.program, v2 }, idem());
  expect(shop.status).toBe(201);
  const tid = shop.json.tenantId as string;
  await c.put(`/api/t/${tid}/settings/join_page`, { value: { welcomeStamp: false } }); // these count paid stamps from 0
  const st = await c.post(`/api/t/${tid}/program/status`, { status: 'test' });
  return { c, tid, joinCode: st.json.program.joinCode as string };
}
async function join(code: string, firstName?: string) {
  const cust = new Client();
  const token = cardToken();
  const j = await cust.post(`/api/public/join/${code}`, { cardToken: token, details: firstName ? { firstName, consent: true } : {} });
  expect(j.status).toBe(201);
  return { cust, token, code: j.json.card.memberCode as string };
}
const memberId = async (o: { c: Client; tid: string }, code: string) => (await o.c.post(`/api/t/${o.tid}/lookup`, { code })).json.member.id as string;
const stamp = (o: { c: Client; tid: string }, id: string, ref: string, extra: Record<string, unknown> = {}) =>
  o.c.post(`/api/t/${o.tid}/visits`, { memberId: id, checkoutRef: ref, ...extra }, idem());

describe('counter: several customers in a row (groomer shop, 4-hour wait)', () => {
  it('stamps three different customers back to back; a waited customer never blocks the next one', async () => {
    const o = await groomer();
    const people = await Promise.all(['Ann', 'Bo', 'Cy'].map((n) => join(o.joinCode, n)));
    const ids = await Promise.all(people.map((p) => memberId(o, p.code)));
    for (const [i, id] of ids.entries()) expect((await stamp(o, id, `multi-${i}`)).status).toBe(201);
    // Ann again inside the 4-hour wait: refused with COOLDOWN, and the owner may override
    const again = await stamp(o, ids[0]!, 'multi-again');
    expect(again.status).toBe(409);
    expect(again.json.error.code).toBe('COOLDOWN');
    // the next customer is still stamped normally right after the refusal (fresh checkout id + key)
    const d = await join(o.joinCode, 'Di');
    expect((await stamp(o, await memberId(o, d.code), 'multi-3')).status).toBe(201);
    // the owner's "Stamp again" for Ann works with the same checkout id and a new key
    expect((await stamp(o, ids[0]!, 'multi-again', { stampAgain: true })).json.member.stamps).toBe(2);
    for (const p of [...people, d]) {
      const card = (await p.cust.post('/api/public/card', { cardToken: p.token })).json.card;
      expect(card.stamps).toBe(p === people[0] ? 2 : 1);
    }
  });

  it('reusing one key for a different customer is refused (why the counter page now drops a refused press)', async () => {
    const o = await groomer();
    const [a, b] = await Promise.all([join(o.joinCode), join(o.joinCode)]);
    const key = { 'idempotency-key': `same-key-${crypto.randomUUID()}` };
    expect((await o.c.post(`/api/t/${o.tid}/visits`, { memberId: await memberId(o, a.code), checkoutRef: 'key-reuse-1' }, key)).status).toBe(201);
    const r = await o.c.post(`/api/t/${o.tid}/visits`, { memberId: await memberId(o, b.code), checkoutRef: 'key-reuse-1' }, key);
    expect(r.status).toBe(422);
    expect(r.json.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
  });
});

describe('reward moment: card page extras, own redeem + live ticket, thank-you stamps', () => {
  it('full card -> customer swipes -> ticket; retried swipe spends nothing more; thank-you stamp lands', async () => {
    const o = await groomer({ thankYouStamps: 1 });
    const p = await join(o.joinCode, 'Lena');
    const id = await memberId(o, p.code);
    for (let i = 0; i < 6; i++) await stamp(o, id, `full-${i}`, i ? { stampAgain: true } : {});
    let card = (await p.cust.post('/api/public/card', { cardToken: p.token })).json.card;
    expect(card.view.rewardsReady).toBe(1);
    expect(card.moment).toMatchObject({ effect: 'stamp_rain', thankYouStamps: 1, selfRedeem: true });
    expect(card.firstName).toBe('Lena');
    expect(card.visits).toBe(6);
    expect(card.level).toEqual({ name: 'Silver', perk: '5% off every visit' });
    expect(card.rewardCycle).toBe(0);
    expect(card.ticket).toBeNull();
    const ref = `cr-${crypto.randomUUID().replace(/-/g, '')}`;
    const r = await p.cust.post('/api/public/card/redeem', { cardToken: p.token, ref });
    expect(r.status).toBe(201);
    expect(r.json.ticket).toMatchObject({ reward: 'A free nail trim', thankYouStamps: 1 });
    expect(r.json.card.stamps).toBe(1); // 6 - 6 + 1 thank-you stamp
    expect(r.json.card.rewardCycle).toBe(1);
    expect(r.json.card.ticket.redeemedAt).toBe(r.json.ticket.redeemedAt);
    const again = await p.cust.post('/api/public/card/redeem', { cardToken: p.token, ref });
    expect(again.status).toBe(200);
    expect(again.json.duplicate).toBe(true);
    card = (await p.cust.post('/api/public/card', { cardToken: p.token })).json.card;
    expect(card.stamps).toBe(1);
    const red = await env.DB.prepare(`SELECT source, bonus_stamps, staff_user_id FROM redemptions WHERE member_id = ?`).bind(id).all();
    expect(red.results).toEqual([{ source: 'customer', bonus_stamps: 1, staff_user_id: 'customer' }]);
    const bonus = await env.DB.prepare(`SELECT kind, quantity FROM ledger_events WHERE member_id = ? AND kind = 'bonus'`).bind(id).first();
    expect(bonus).toEqual({ kind: 'bonus', quantity: 1 });
    // the owner sees it in the activity list, credited to the customer
    const act = await o.c.get(`/api/t/${o.tid}/activity`);
    expect(JSON.stringify(act.json)).toContain('Customer (own card)');
  });

  it('a card that is not full cannot be redeemed; a shop that keeps rewards at the counter refuses the swipe', async () => {
    const o = await groomer({ selfRedeem: false });
    const p = await join(o.joinCode);
    const ref = `cr-${crypto.randomUUID().replace(/-/g, '')}`;
    const r = await p.cust.post('/api/public/card/redeem', { cardToken: p.token, ref });
    expect(r.status).toBe(403);
    expect(r.json.error.code).toBe('COUNTER_ONLY');
    const o2 = await groomer();
    const p2 = await join(o2.joinCode);
    const r2 = await p2.cust.post('/api/public/card/redeem', { cardToken: p2.token, ref });
    expect(r2.status).toBe(409);
    expect(r2.json.error.code).toBe('NO_REWARD_AVAILABLE');
    expect((await p2.cust.post('/api/public/card/redeem', { cardToken: p2.token, ref: 'nope' })).status).toBe(400);
    expect((await p2.cust.post('/api/public/card/redeem', { cardToken: cardToken(), ref })).status).toBe(404);
  });

  it('ROADMAP-2 Phase 1 (security High): a NEW card has self-redeem OFF unless the owner turns it on; the swipe is refused', async () => {
    // a card saved without any selfRedeem value (what the wizard and older clients send)
    const c = new Client();
    await c.post('/api/auth/signup', { email: `sr.${crypto.randomUUID().slice(0, 8)}@example.test`, password: 'correct-horse-9', displayName: 'Owner' });
    const config = { ...GROOMER.v2.config, moment: { effect: 'confetti', thankYouStamps: 0 } };
    const shop = await c.post('/api/shops', { program: GROOMER.program, v2: { ...GROOMER.v2, config } }, idem());
    expect(shop.status).toBe(201);
    const tid = shop.json.tenantId as string;
    await c.put(`/api/t/${tid}/settings/join_page`, { value: { welcomeStamp: false } });
    const st = await c.post(`/api/t/${tid}/program/status`, { status: 'test' });
    const o = { c, tid, joinCode: st.json.program.joinCode as string };
    const p = await join(o.joinCode);
    const id = await memberId(o, p.code);
    for (let i = 0; i < 6; i++) await stamp(o, id, `sr-off-${i}`, { stampAgain: true });
    const card = (await p.cust.post('/api/public/card', { cardToken: p.token })).json.card;
    expect(card.view.rewardsReady).toBe(1);
    expect(card.moment.selfRedeem).toBe(false);
    const r = await p.cust.post('/api/public/card/redeem', { cardToken: p.token, ref: `cr-${crypto.randomUUID().replace(/-/g, '')}` });
    expect(r.status).toBe(403);
    expect(r.json.error.code).toBe('COUNTER_ONLY');
    const n = await env.DB.prepare(`SELECT COUNT(*) AS n FROM redemptions WHERE member_id = ?`).bind(id).first<{ n: number }>();
    expect(n!.n).toBe(0);
    // the program API reports the stored default as off
    const prog = await c.get(`/api/t/${tid}/program`);
    expect(JSON.stringify(prog.json)).toContain('"selfRedeem":false');
  });

  it('ROADMAP-2 Phase 1: migration 0017 keeps an EXISTING card\'s implicit self-redeem on, leaves saved values alone, and is idempotent', async () => {
    const o = await groomer();
    const p = await join(o.joinCode);
    const row = await env.DB.prepare(`SELECT pr.id, pr.config_json FROM programs p JOIN program_revisions pr ON pr.id = p.current_revision_id WHERE p.tenant_id = ?`).bind(o.tid).first<{ id: string; config_json: string }>();
    // simulate a revision saved before this release: no selfRedeem at all (old default = on)
    await env.DB.prepare(`UPDATE program_revisions SET config_json = json_remove(config_json, '$.moment.selfRedeem') WHERE id = ?`).bind(row!.id).run();
    // and another shop that had explicitly switched it off
    const off = await groomer({ selfRedeem: false });
    const mig = (env.TEST_MIGRATIONS as unknown as { name: string; queries: string[] }[]).find((m) => m.name.startsWith('0017_'));
    expect(mig).toBeTruthy();
    for (let run = 0; run < 2; run++) for (const q of mig!.queries) await env.DB.prepare(q).run();
    const cfg = await env.DB.prepare(`SELECT json_extract(config_json, '$.moment.selfRedeem') AS v FROM program_revisions WHERE id = ?`).bind(row!.id).first<{ v: number }>();
    expect(cfg!.v).toBe(1);
    expect((await p.cust.post('/api/public/card', { cardToken: p.token })).json.card.moment.selfRedeem).toBe(true);
    const offCfg = await env.DB.prepare(`SELECT json_extract(pr.config_json, '$.moment.selfRedeem') AS v FROM programs p JOIN program_revisions pr ON pr.id = p.current_revision_id WHERE p.tenant_id = ?`).bind(off.tid).first<{ v: number }>();
    expect(offCfg!.v).toBe(0);
  });

  it('staff redeem also adds the thank-you stamps and reports them; reversing takes them back', async () => {
    const o = await groomer({ thankYouStamps: 2 });
    const p = await join(o.joinCode);
    const id = await memberId(o, p.code);
    for (let i = 0; i < 6; i++) await stamp(o, id, `staff-red-${i}`, i ? { stampAgain: true } : {});
    const r = await o.c.post(`/api/t/${o.tid}/redemptions`, { memberId: id, redemptionRef: 'staff-red-1' }, idem());
    expect(r.status).toBe(201);
    expect(r.json.redemption.bonusStamps).toBe(2);
    expect(r.json.member.stamps).toBe(2);
    const rev = await o.c.post(`/api/t/${o.tid}/redemptions/${r.json.redemption.id}/reverse`, { reason: 'test' });
    expect(rev.json.member.stamps).toBe(6);
  });

  it('v1 cards (no reward-moment settings) keep redeem -> 0 and no moment', async () => {
    const o = await ownerWithShop('Old Style Barbers');
    const p = await join(o.joinCode);
    const id = await memberId(o, p.code);
    for (let i = 0; i < 8; i++) await stamp(o, id, `v1-${i}`);
    const card = (await p.cust.post('/api/public/card', { cardToken: p.token })).json.card;
    expect(card.moment).toMatchObject({ thankYouStamps: 0 });
    const r = await o.c.post(`/api/t/${o.tid}/redemptions`, { memberId: id, redemptionRef: 'v1-red' }, idem());
    expect(r.json.member.stamps).toBe(0);
  });
});

describe('rate your visit (private to the shop)', () => {
  it('one rating per card per 12 hours, shown on the owner Reviews page', async () => {
    const o = await groomer();
    const p = await join(o.joinCode, 'Rae');
    expect((await p.cust.post('/api/public/card/feedback', { cardToken: p.token, rating: 6 })).status).toBe(400);
    expect((await p.cust.post('/api/public/card/feedback', { cardToken: p.token, rating: 5, comment: 'Lovely groom' })).status).toBe(201);
    const twice = await p.cust.post('/api/public/card/feedback', { cardToken: p.token, rating: 4 });
    expect(twice.status).toBe(409);
    expect((await p.cust.post('/api/public/card', { cardToken: p.token })).json.card.ratedRecently).toBe(true);
    const rv = await o.c.get(`/api/t/${o.tid}/feedback`);
    expect(rv.json.reviews[0]).toMatchObject({ rating: 5, comment: 'Lovely groom', first_name: 'Rae' });
  });

  it('ROADMAP-2 Phase 1: the Google ask is NOT gated on the rating: a 1-star regular is asked too, once; new or off shops are not', async () => {
    const o = await groomer();
    const link = 'https://g.page/r/synthetic-g10/review';
    // an old client still sending happyFrom: accepted, but the key is dropped (nothing can gate on it any more)
    const put = await o.c.put(`/api/t/${o.tid}/settings/reviews`, { value: { askGoogle: true, afterVisits: 2, happyFrom: 4, googleLink: link } });
    expect(put.status).toBe(200);
    expect(put.json.value).toEqual({ askGoogle: true, afterVisits: 2, googleLink: link });
    const back = async (memberId: string) => env.DB.prepare(`UPDATE feedback SET created_at = created_at - 13 * 3600000 WHERE member_id = ?`).bind(memberId).run();
    const p = await join(o.joinCode, 'Gus');
    const id = await memberId(o, p.code);
    await stamp(o, id, 'g10-a');
    // too new: 1 visit, 5 stars -> no ask, and no review link on the card yet
    let r = await p.cust.post('/api/public/card/feedback', { cardToken: p.token, rating: 5 });
    expect(r.status).toBe(201);
    expect(r.json.google).toBeUndefined();
    expect((await p.cust.post('/api/public/card', { cardToken: p.token })).json.card.googleReview).toBeNull();
    await back(id);
    await stamp(o, id, 'g10-b', { stampAgain: true });
    // a regular who never rated sees the plain review link on their card (no rating step in front of it)
    expect((await p.cust.post('/api/public/card', { cardToken: p.token })).json.card.googleReview).toEqual({ url: link });
    // ONE star, regular -> asked all the same (no gating), with the shop's own https link
    r = await p.cust.post('/api/public/card/feedback', { cardToken: p.token, rating: 1, comment: 'Late and rushed' });
    expect(r.status).toBe(201);
    expect(r.json.google).toEqual({ url: link });
    await back(id);
    // only once per card, whatever the next rating
    r = await p.cust.post('/api/public/card/feedback', { cardToken: p.token, rating: 5 });
    expect(r.json.google).toBeUndefined();
    const fb = await o.c.get(`/api/t/${o.tid}/feedback`);
    expect(fb.json.askedGoogleThisMonth).toBe(1);
    expect(fb.json.avgReplyMs).toBeNull();
    // the private rating stays private: the public card JSON never carries ratings or comments
    const cardText = JSON.stringify((await p.cust.post('/api/public/card', { cardToken: p.token })).json);
    expect(cardText).not.toContain('Late and rushed');
    // a 1-star and a 5-star regular are treated the same (second customer, 5 stars)
    const q = await join(o.joinCode);
    const qid = await memberId(o, q.code);
    await stamp(o, qid, 'g10-q1');
    await stamp(o, qid, 'g10-q2', { stampAgain: true });
    expect((await q.cust.post('/api/public/card/feedback', { cardToken: q.token, rating: 5 })).json.google).toEqual({ url: link });
    // switched off -> never asked and no link
    const o2 = await groomer();
    await o2.c.put(`/api/t/${o2.tid}/settings/reviews`, { value: { askGoogle: false, afterVisits: 1, googleLink: link } });
    const p2 = await join(o2.joinCode);
    await stamp(o2, await memberId(o2, p2.code), 'g10-off');
    expect((await p2.cust.post('/api/public/card/feedback', { cardToken: p2.token, rating: 5 })).json.google).toBeUndefined();
    expect((await p2.cust.post('/api/public/card', { cardToken: p2.token })).json.card.googleReview).toBeNull();
    // a link that is not https is refused by the settings schema
    expect((await o2.c.put(`/api/t/${o2.tid}/settings/reviews`, { value: { askGoogle: true, afterVisits: 1, googleLink: 'http://g.page/x' } })).status).toBe(400);
  });

  it('ROADMAP-2 Phase 1: a review is never rewarded: the review ask refuses bonus stamps', async () => {
    const o = await groomer();
    const bad = await o.c.put(`/api/t/${o.tid}/automations/review_request`, { enabled: true, config: { message: 'How was your visit?', bonusStamps: 1, afterDays: 1 } });
    expect(bad.status).toBe(400);
    expect(bad.json.error.fields[0].field).toBe('config.bonusStamps');
    const ok = await o.c.put(`/api/t/${o.tid}/automations/review_request`, { enabled: true, config: { message: 'How was your visit?', bonusStamps: 0, afterDays: 1 } });
    expect(ok.status).toBe(200);
  });
});
