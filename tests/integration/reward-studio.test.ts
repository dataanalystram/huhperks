// Reward Studio (16 Dec 2026): persistence (draft in the tenant's own settings section, published in the programme
// revision, zod on the server), backward compatibility, tenant isolation, and the customer redeem the studio drives:
// success with a staff-checkable reference and the existing 15-minute policy, failure recovery, duplicate prevention,
// expiry and reversal. Synthetic data on the in-memory D1 (mock wallet).
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { Client, cardToken, idem, staffFor } from './client';
import { fromPreset, TICKET_POLICY_MS } from '../../src/shared/studio';

const SHOP = (name: string, selfRedeem = true) => ({
  program: { template: 'barber', shopName: name, accent: '#C9B6FF', stampIcon: 'scissors', stampsRequired: 4, rewardText: 'A free beard trim', rewardTerms: 'One stamp per paid visit.', bookingUrl: null },
  v2: { kind: 'stamps', config: { stamps: 4, firstStampFree: false, reward: 'A free beard trim', earn: { cooldownHours: 0 }, moment: { effect: 'finale', thankYouStamps: 1, selfRedeem } }, design: { cardColor: '#1E1B2E', stampColor: '#C9B6FF', symbol: 'scissors' }, placeType: 'barber' },
});

async function shop(name: string, selfRedeem = true) {
  const c = new Client();
  await c.post('/api/auth/signup', { email: `studio.${crypto.randomUUID().slice(0, 8)}@example.test`, password: 'correct-horse-9', displayName: 'Owner' });
  const s = await c.post('/api/shops', SHOP(name, selfRedeem), idem());
  expect(s.status).toBe(201);
  const tid = s.json.tenantId as string;
  await c.put(`/api/t/${tid}/settings/join_page`, { value: { welcomeStamp: false } });
  const st = await c.post(`/api/t/${tid}/program/status`, { status: 'test' });
  return { c, tid, joinCode: st.json.program.joinCode as string, name };
}
type Shop = Awaited<ReturnType<typeof shop>>;

/** Publish through the same PUT /program the studio's Publish button uses. */
async function publishStudio(o: Shop, studio: unknown, momentPatch: Record<string, unknown> = {}) {
  const rev = (await o.c.get(`/api/t/${o.tid}/program`)).json.program.revision;
  const { program, v2 } = SHOP(o.name);
  return o.c.put(`/api/t/${o.tid}/program`, { program, v2: { ...v2, config: { ...rev.config, moment: { ...rev.config.moment, ...momentPatch, ...(studio === undefined ? {} : { studio }) } } } });
}
async function fullCard(o: Shop, firstName = 'Aoife') {
  const cust = new Client();
  const token = cardToken();
  const j = await cust.post(`/api/public/join/${o.joinCode}`, { cardToken: token, details: { firstName, consent: true } });
  expect(j.status).toBe(201);
  const id = (await o.c.post(`/api/t/${o.tid}/lookup`, { code: j.json.card.memberCode })).json.member.id as string;
  for (let i = 0; i < 4; i++) expect((await o.c.post(`/api/t/${o.tid}/visits`, { memberId: id, checkoutRef: `rs-${i}-${crypto.randomUUID().slice(0, 6)}` }, idem())).status).toBe(201);
  const card = () => cust.post('/api/public/card', { cardToken: token });
  // refs follow the card page's format (cr- + 16..60 url-safe characters)
  const redeem = (ref: string) => cust.post('/api/public/card/redeem', { cardToken: token, ref: `${ref}-${'0123456789abcdef'}`.slice(0, 40) });
  return { cust, token, id, card, redeem, code: j.json.card.memberCode as string };
}

describe('persistence: draft vs published', () => {
  it('a saved draft stays private to the owner; customers see only what is published', async () => {
    const o = await shop('Studio Draft Barbers');
    const draft = fromPreset('luxury');
    const put = await o.c.put(`/api/t/${o.tid}/settings/reward_studio`, { value: { draft, savedAt: '2026-12-16T12:00:00.000Z' } });
    expect(put.status).toBe(200);
    expect((await o.c.get(`/api/t/${o.tid}/settings`)).json.settings.reward_studio.draft.card.finish).toBe('champagne-gold');
    const cust = await fullCard(o);
    expect((await cust.card()).json.card.moment.studio).toBeUndefined();
    // publish -> customers get it, with zod defaults filled in
    const pub = await publishStudio(o, { preset: 'executive', celebration: { effect: 'light-burst' }, card: { finish: 'black-titanium' } });
    expect(pub.status).toBe(200);
    const m = (await cust.card()).json.card.moment;
    expect(m.studio).toMatchObject({ v: 1, preset: 'executive', celebration: { mode: 'pick', effect: 'light-burst', sound: false }, card: { finish: 'black-titanium', seal: true } });
    expect(m.effect).toBe('finale'); // the legacy field is untouched
    // back to classic = publish without studio
    expect((await publishStudio(o, undefined)).status).toBe(200);
    const rev = (await o.c.get(`/api/t/${o.tid}/program`)).json.program.revision;
    const { program, v2 } = SHOP(o.name);
    const m2 = { ...rev.config.moment };
    delete m2.studio;
    expect((await o.c.put(`/api/t/${o.tid}/program`, { program, v2: { ...v2, config: { ...rev.config, moment: m2 } } })).status).toBe(200);
    expect((await cust.card()).json.card.moment.studio).toBeUndefined();
  });

  it('the server validates with zod: a bad studio or draft is refused and nothing changes', async () => {
    const o = await shop('Studio Zod Barbers');
    const bad = await publishStudio(o, { card: { finish: 'platinum' } });
    expect(bad.status).toBe(400);
    expect((await publishStudio(o, { celebration: { duration: 99 } })).status).toBe(400);
    expect((await o.c.put(`/api/t/${o.tid}/settings/reward_studio`, { value: { draft: { palette: { mode: 'custom', custom: ['javascript:'] } } } })).status).toBe(400);
    const rev = (await o.c.get(`/api/t/${o.tid}/program`)).json.program.revision;
    expect(rev.config.moment.studio).toBeUndefined();
    expect((await o.c.get(`/api/t/${o.tid}/settings`)).json.settings.reward_studio).toEqual({ draft: null, savedAt: null, moment: null, pass: null });
  });

  it('"When it\'s full" drafts its words, swipe and pass message too: zod-checked, owner only, private to the shop', async () => {
    const o = await shop('Studio Words Barbers');
    const moment = { engine: 'classic', effect: 'foil', headline: '  {name},   it is full ', message: 'Thanks for {visits} visits.', thankYouStamps: 2, selfRedeem: false };
    const pass = { enabled: true, message: 'Your {reward} is ready. Show this at the counter.' };
    const put = await o.c.put(`/api/t/${o.tid}/settings/reward_studio`, { value: { draft: null, savedAt: '2026-12-19T12:00:00.000Z', moment, pass } });
    expect(put.status).toBe(200);
    const saved = (await o.c.get(`/api/t/${o.tid}/settings`)).json.settings.reward_studio;
    expect(saved.moment).toEqual({ ...moment, headline: '{name}, it is full' });
    expect(saved.pass).toEqual(pass);
    // Google cuts alerts at 80 characters; angle brackets and unknown effects are refused
    expect((await o.c.put(`/api/t/${o.tid}/settings/reward_studio`, { value: { pass: { enabled: true, message: 'x'.repeat(80) } } })).status).toBe(400);
    expect((await o.c.put(`/api/t/${o.tid}/settings/reward_studio`, { value: { moment: { ...moment, headline: '<b>hi</b>' } } })).status).toBe(400);
    expect((await o.c.put(`/api/t/${o.tid}/settings/reward_studio`, { value: { moment: { ...moment, effect: 'lasers' } } })).status).toBe(400);
    expect((await o.c.put(`/api/t/${o.tid}/settings/reward_studio`, { value: { moment: { ...moment, thankYouStamps: 9 } } })).status).toBe(400);
    // staff cannot write the owner's draft; the draft never reaches the customer
    const { s } = await staffFor({ ...o, email: '', locationId: '' });
    expect((await s.put(`/api/t/${o.tid}/settings/reward_studio`, { value: { moment, pass } })).status).toBe(403);
    const cust = await fullCard(o);
    expect((await cust.card()).json.card.moment).toMatchObject({ effect: 'finale', selfRedeem: true });
    expect((await o.c.get(`/api/t/${o.tid}/settings`)).json.settings.reward_studio.moment.effect).toBe('foil');
  });

  it('backward compatible: a shop that never opened the studio gets the legacy moment exactly as before', async () => {
    const o = await shop('Studio Legacy Barbers');
    const cust = await fullCard(o);
    const m = (await cust.card()).json.card.moment;
    expect(m).toEqual({ effect: 'finale', headline: '{name}, the card is full!', message: '{visits} visits, thank you. {reward} is ready for you.', thankYouStamps: 1, selfRedeem: true });
  });
});

describe('tenant isolation', () => {
  it("another shop can neither read nor write A's draft, nor check A's references (404, never 403)", async () => {
    const A = await shop('Studio Iso A');
    const B = await shop('Studio Iso B');
    await A.c.put(`/api/t/${A.tid}/settings/reward_studio`, { value: { draft: fromPreset('grand'), savedAt: null } });
    expect((await B.c.get(`/api/t/${A.tid}/settings`)).status).toBe(404);
    expect((await B.c.put(`/api/t/${A.tid}/settings/reward_studio`, { value: { draft: fromPreset('minimal'), savedAt: null } })).status).toBe(404);
    expect((await B.c.get(`/api/t/${B.tid}/settings`)).json.settings.reward_studio.draft).toBeNull();
    expect((await A.c.get(`/api/t/${A.tid}/settings`)).json.settings.reward_studio.draft.preset).toBe('grand');
    await publishStudio(A, fromPreset('signature'));
    const a = await fullCard(A);
    const t = (await a.redeem('cr-iso-1')).json.ticket;
    expect(t.reference).toMatch(/^[0-9A-Z]{4} [0-9A-Z]{4}$/);
    const ref = encodeURIComponent(t.reference);
    expect((await A.c.get(`/api/t/${A.tid}/redemptions/by-ref/${ref}`)).status).toBe(200);
    expect((await B.c.get(`/api/t/${B.tid}/redemptions/by-ref/${ref}`)).status).toBe(404);
    expect((await B.c.get(`/api/t/${A.tid}/redemptions/by-ref/${ref}`)).status).toBe(404);
    expect((await new Client().get(`/api/t/${A.tid}/redemptions/by-ref/${ref}`)).status).toBe(401);
  });
});

describe('redemption through the studio flow', () => {
  it('success: the server ticket carries the reference, ISO time and the existing 15-minute expiry; staff can verify it', async () => {
    const o = await shop('Studio Redeem Barbers');
    await publishStudio(o, fromPreset('boutique'));
    const cust = await fullCard(o, 'Nia');
    const before = (await cust.card()).json.card;
    expect(before.view.rewardsReady).toBe(1);
    const r = await cust.redeem('cr-studio-ok-1');
    expect(r.status).toBe(201);
    const t = r.json.ticket;
    expect(t.expiresAt - t.redeemedAt).toBe(TICKET_POLICY_MS);
    expect(new Date(t.redeemedAtIso).getTime()).toBe(t.redeemedAt);
    expect(t.thankYouStamps).toBe(1);
    expect(r.json.card.view.rewardsReady).toBe(0);
    // the card page re-opens the same ticket (same reference) while it is live
    expect((await cust.card()).json.card.ticket.reference).toBe(t.reference);
    // owner and staff check it at the counter; typing is forgiving (lower case, dash)
    const typed = t.reference.toLowerCase().replace(' ', '-');
    const look = await o.c.get(`/api/t/${o.tid}/redemptions/by-ref/${typed}`);
    expect(look.status).toBe(200);
    expect(look.json.redemption).toMatchObject({ reference: t.reference, reward: 'A free beard trim', status: 'redeemed', source: 'customer', live: true, cardTail: cust.code.slice(-4) });
    const { s } = await staffFor({ ...o, email: '', locationId: '' });
    expect((await s.get(`/api/t/${o.tid}/redemptions/by-ref/${encodeURIComponent(t.reference)}`)).json.redemption.live).toBe(true);
    expect((await o.c.get(`/api/t/${o.tid}/redemptions/by-ref/ZZZZ%20ZZZZ`)).status).toBe(404);
    expect((await o.c.get(`/api/t/${o.tid}/redemptions/by-ref/not-a-ref!`)).status).toBe(404);
  });

  it('duplicate prevention: a retried swipe with the same ref spends one reward and shows the same ticket', async () => {
    const o = await shop('Studio Dup Barbers');
    await publishStudio(o, fromPreset('modern'));
    const cust = await fullCard(o);
    const [a, b] = await Promise.all([cust.redeem('cr-dup-1'), cust.redeem('cr-dup-1')]);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    expect(a.json.ticket.reference).toBe(b.json.ticket.reference);
    const n = await env.DB.prepare(`SELECT COUNT(*) AS n FROM redemptions WHERE member_id = ? AND status = 'redeemed'`).bind(cust.id).first<{ n: number }>();
    expect(n?.n).toBe(1);
    // a second, different ref has nothing left to spend
    expect((await cust.redeem('cr-dup-2')).status).toBeGreaterThanOrEqual(400);
  });

  it('failure recovery: a refused redeem spends nothing, and the same ref succeeds once allowed', async () => {
    const o = await shop('Studio Fail Barbers', false);
    await publishStudio(o, fromPreset('playful'), { selfRedeem: false });
    const cust = await fullCard(o);
    const no = await cust.redeem('cr-fail-1');
    expect(no.status).toBe(403);
    expect(no.json.error.code).toBe('COUNTER_ONLY');
    expect((await cust.card()).json.card.view.rewardsReady).toBe(1);
    expect((await cust.cust.post('/api/public/card/redeem', { cardToken: cust.token })).status).toBe(400); // no ref
    expect((await cust.card()).json.card.view.rewardsReady).toBe(1);
    await publishStudio(o, fromPreset('playful'), { selfRedeem: true });
    const ok = await cust.redeem('cr-fail-1');
    expect(ok.status).toBe(201);
    expect(ok.json.card.view.rewardsReady).toBe(0);
  });

  it('expiry and reversal: an old ticket is no longer live, a reversed reward says so', async () => {
    const o = await shop('Studio Expiry Barbers');
    await publishStudio(o, fromPreset('minimal'));
    const cust = await fullCard(o);
    const t = (await cust.redeem('cr-exp-1')).json.ticket;
    const ref = encodeURIComponent(t.reference);
    // move the redemption 16 minutes into the past (the existing policy window is 15)
    await env.DB.prepare(`UPDATE redemptions SET created_at = created_at - ? WHERE member_id = ?`).bind(16 * 60_000, cust.id).run();
    expect((await cust.card()).json.card.ticket).toBeNull();
    const old = await o.c.get(`/api/t/${o.tid}/redemptions/by-ref/${ref}`);
    expect(old.json.redemption).toMatchObject({ live: false, status: 'redeemed' });
    const red = await env.DB.prepare(`SELECT id FROM redemptions WHERE member_id = ?`).bind(cust.id).first<{ id: string }>();
    expect((await o.c.post(`/api/t/${o.tid}/redemptions/${red!.id}/reverse`, { reason: 'test' })).status).toBe(200);
    expect((await o.c.get(`/api/t/${o.tid}/redemptions/by-ref/${ref}`)).json.redemption).toMatchObject({ status: 'reversed', live: false });
  });
});
