import { describe, expect, it } from 'vitest';
import { Client, cardToken, idem, joinedCustomer, ownerWithShop, staffFor } from './client';
import { TEMPLATES } from '../../src/shared/program';
import { OPS } from '../../src/worker/openapi';

const program = { ...TEMPLATES.cafe.defaults, shopName: 'Synthetic Cafe', stampsRequired: 8 };

async function lookup(c: Client, tid: string, code: string) {
  const r = await c.post(`/api/t/${tid}/lookup`, { code });
  return r.json.member as { id: string; stamps: number; firstName: string | null };
}

describe('v2 program save: kinds, typed config, design', () => {
  it('saves every kind and reads back typed config; rejects bad config', async () => {
    const o = await ownerWithShop();
    for (const kind of ['stamps', 'spin', 'points', 'levels', 'prepaid', 'membership', 'visit_pack', 'coupon']) {
      const r = await o.c.put(`/api/t/${o.tid}/program`, { program, v2: { kind, config: {}, design: { cardColor: '#1b2a41', pattern: 'grid' } } });
      expect(r.status, kind).toBe(200);
      expect(r.json.program.revision.kind).toBe(kind);
      expect(r.json.program.revision.design.cardColor).toBe('#1B2A41');
    }
    const bad = await o.c.put(`/api/t/${o.tid}/program`, { program, v2: { kind: 'stamps', config: { stamps: 20 } } });
    expect(bad.status).toBe(400);
    expect(bad.json.error.fields[0].field).toMatch(/config\.stamps/);
    const badKind = await o.c.put(`/api/t/${o.tid}/program`, { program, v2: { kind: 'lottery' } });
    expect(badKind.status).toBe(400);
  });
  it('stamp count and reward follow the v2 config; v1-style saves keep the kind', async () => {
    const o = await ownerWithShop();
    const r = await o.c.put(`/api/t/${o.tid}/program`, { program, v2: { kind: 'spin', config: { stamps: 6, line: 'Spin for a prize' }, design: {} } });
    expect(r.json.program.revision.stampsRequired).toBe(6);
    expect(r.json.program.revision.rewardText).toBe('Spin for a prize');
    const v1 = await o.c.put(`/api/t/${o.tid}/program`, { program: { ...program, stampsRequired: 7 } });
    expect(v1.json.program.revision.kind).toBe('spin');
    expect(v1.json.program.revision.config.stamps).toBe(7);
  });
  it('staff cannot save the card', async () => {
    const o = await ownerWithShop();
    const { s } = await staffFor(o);
    expect((await s.put(`/api/t/${o.tid}/program`, { program, v2: { kind: 'stamps', config: {} } })).status).toBe(403);
  });
});

describe('counter: +2/+3, cooldown, double days', () => {
  it('+3 stamps in one visit; same checkout id dedupes; quantity is validated', async () => {
    const o = await ownerWithShop();
    await o.c.put(`/api/t/${o.tid}/program`, { program, v2: { kind: 'stamps', config: { stamps: 8, earn: { cooldownHours: 0 } } } });
    const { code } = await joinedCustomer(o.joinCode);
    const m = await lookup(o.c, o.tid, code);
    const v = await o.c.post(`/api/t/${o.tid}/visits`, { memberId: m.id, checkoutRef: 'chk-plus3', quantity: 3 }, idem());
    expect(v.status).toBe(201);
    expect(v.json.member.stamps).toBeGreaterThanOrEqual(3);
    const again = await o.c.post(`/api/t/${o.tid}/visits`, { memberId: m.id, checkoutRef: 'chk-plus3', quantity: 3 }, idem());
    expect(again.json.duplicate).toBe(true);
    expect(again.json.member.stamps).toBe(v.json.member.stamps);
    expect((await o.c.post(`/api/t/${o.tid}/visits`, { memberId: m.id, checkoutRef: 'chk-q4', quantity: 4 }, idem())).status).toBe(400);
  });
  it('cooldown: staff are stopped; owner confirms "stamp again"; anyone mode lets staff confirm', async () => {
    const o = await ownerWithShop();
    await o.c.put(`/api/t/${o.tid}/program`, { program, v2: { kind: 'stamps', config: { earn: { cooldownHours: 4, restampBy: 'manager' } } } });
    const { s } = await staffFor(o);
    const { code } = await joinedCustomer(o.joinCode);
    const m = await lookup(s, o.tid, code);
    expect((await s.post(`/api/t/${o.tid}/visits`, { memberId: m.id, checkoutRef: 'chk-1' }, idem())).status).toBe(201);
    const blocked = await s.post(`/api/t/${o.tid}/visits`, { memberId: m.id, checkoutRef: 'chk-2', stampAgain: true }, idem());
    expect(blocked.status).toBe(409);
    expect(blocked.json.error.code).toBe('COOLDOWN');
    expect(blocked.json.error.fields.find((f: any) => f.field === 'mayOverride').message).toBe('false');
    const ownerNoConfirm = await o.c.post(`/api/t/${o.tid}/visits`, { memberId: m.id, checkoutRef: 'chk-3' }, idem());
    expect(ownerNoConfirm.status).toBe(409);
    expect((await o.c.post(`/api/t/${o.tid}/visits`, { memberId: m.id, checkoutRef: 'chk-4', stampAgain: true }, idem())).status).toBe(201);
    await o.c.put(`/api/t/${o.tid}/program`, { program, v2: { kind: 'stamps', config: { earn: { cooldownHours: 4, restampBy: 'anyone' } } } });
    expect((await s.post(`/api/t/${o.tid}/visits`, { memberId: m.id, checkoutRef: 'chk-5', stampAgain: true }, idem())).status).toBe(201);
  });
  it('double stamp days double the stamps', async () => {
    const o = await ownerWithShop();
    await o.c.put(`/api/t/${o.tid}/program`, { program, v2: { kind: 'stamps', config: { earn: { cooldownHours: 0, doubleDays: [0, 1, 2, 3, 4, 5, 6] } } } });
    const { code } = await joinedCustomer(o.joinCode);
    const m = await lookup(o.c, o.tid, code);
    const v = await o.c.post(`/api/t/${o.tid}/visits`, { memberId: m.id, checkoutRef: 'chk-dd', quantity: 2 }, idem());
    expect(v.json.visit.quantity).toBe(4);
    expect(v.json.visit.doubled).toBe(true);
  });
});

describe('join with first name, birthday and consent', () => {
  it('keeps details only with consent; validates the birthday', async () => {
    const o = await ownerWithShop();
    const c1 = new Client();
    const noConsent = await c1.post(`/api/public/join/${o.joinCode}`, { cardToken: cardToken(), details: { firstName: 'Lena' } });
    expect(noConsent.status).toBe(400);
    const badDay = await c1.post(`/api/public/join/${o.joinCode}`, { cardToken: cardToken(), details: { firstName: 'Lena', consent: true, birthdayMonth: 2, birthdayDay: 31 } });
    expect(badDay.status).toBe(400);
    const ok = await c1.post(`/api/public/join/${o.joinCode}`, { cardToken: cardToken(), details: { firstName: 'Lena', birthdayMonth: 4, birthdayDay: 4, consent: true } });
    expect(ok.status).toBe(201);
    expect(ok.json.program.joinPage.headline).toBeTruthy();
    const m = await lookup(o.c, o.tid, ok.json.card.memberCode);
    expect(m.firstName).toBe('Lena');
    const list = await o.c.get(`/api/t/${o.tid}/members?q=len`);
    expect(list.json.members).toHaveLength(1);
    const d = await o.c.get(`/api/t/${o.tid}/members/${m.id}`);
    expect(d.json.customer.birthday).toEqual({ month: 4, day: 4 });
  });
  it('public join data carries the shop design but no customer data', async () => {
    const o = await ownerWithShop();
    await o.c.put(`/api/t/${o.tid}/program`, { program, v2: { kind: 'stamps', config: {}, design: { cardColor: '#0F3B2E' } } });
    const g = await new Client().get(`/api/public/join/${o.joinCode}`);
    expect(g.json.program.design.cardColor).toBe('#0F3B2E');
    expect(JSON.stringify(g.json)).not.toMatch(/first_name|email|birthday_month/);
  });
});

describe('customers, today, numbers', () => {
  it('lists, filters, counts and shows a timeline; staff may read, foreign shop is 404', async () => {
    const o = await ownerWithShop();
    await o.c.put(`/api/t/${o.tid}/program`, { program, v2: { kind: 'stamps', config: { earn: { cooldownHours: 0 } } } });
    const { code } = await joinedCustomer(o.joinCode);
    await joinedCustomer(o.joinCode);
    const m = await lookup(o.c, o.tid, code);
    for (const r of ['a1', 'a2', 'a3', 'a4']) await o.c.post(`/api/t/${o.tid}/visits`, { memberId: m.id, checkoutRef: `chk-${r}` }, idem());
    const all = await o.c.get(`/api/t/${o.tid}/members`);
    expect(all.json.counts).toEqual({ everyone: 2, today: 1, regular: 1 });
    expect((await o.c.get(`/api/t/${o.tid}/members?status=regular`)).json.members).toHaveLength(1);
    expect((await o.c.get(`/api/t/${o.tid}/members?status=nope`)).status).toBe(400);
    const d = await o.c.get(`/api/t/${o.tid}/members/${m.id}`);
    expect(d.json.timeline.filter((e: any) => e.kind === 'stamp')).toHaveLength(4);
    expect(d.json.customer.segment).toBe('regular');
    const { s } = await staffFor(o);
    expect((await s.get(`/api/t/${o.tid}/members/${m.id}`)).status).toBe(200);
    expect((await s.get(`/api/t/${o.tid}/numbers`)).status).toBe(403);
    const today = await o.c.get(`/api/t/${o.tid}/today`);
    expect(today.json.inToday).toBe(1);
    expect(today.json.visits7).toBe(4);
    const n = await o.c.get(`/api/t/${o.tid}/numbers?days=7`);
    expect(n.json.newRegulars).toBe(1);
    expect(n.json.people).toBe(1);
    expect(n.json.segments.regular).toBe(1);
    expect((await o.c.get(`/api/t/${o.tid}/numbers?days=5`)).status).toBe(400);
    const other = await ownerWithShop('Other Shop');
    expect((await other.c.get(`/api/t/${o.tid}/members`)).status).toBe(404);
    expect((await other.c.get(`/api/t/${other.tid}/members/${m.id}`)).status).toBe(404);
  });
});

describe('settings, automations, campaigns, locations, team', () => {
  it('settings sections save, validate and stay per shop', async () => {
    const o = await ownerWithShop();
    const ok = await o.c.put(`/api/t/${o.tid}/settings/details`, { value: { address: '12 Market Street', hours: 'Tue to Sat, 8 to 6', instagram: '@shop' } });
    expect(ok.status).toBe(200);
    expect((await o.c.put(`/api/t/${o.tid}/settings/details`, { value: { instagram: 'not a handle!' } })).status).toBe(400);
    expect((await o.c.put(`/api/t/${o.tid}/settings/nope`, { value: {} })).status).toBe(404);
    expect((await o.c.put(`/api/t/${o.tid}/settings/join_page`, { value: { headline: 'Get our card', askEmail: true } })).status).toBe(200);
    const g = await o.c.get(`/api/t/${o.tid}/settings`);
    expect(g.json.settings.details.address).toBe('12 Market Street');
    expect(g.json.settings.join_page.askEmail).toBe(true);
    expect(g.json.location.address).toBe('12 Market Street');
    const { s } = await staffFor(o);
    expect((await s.put(`/api/t/${o.tid}/settings/details`, { value: {} })).status).toBe(403);
    expect((await s.get(`/api/t/${o.tid}/settings`)).json.automations).toBeNull();
    const other = await ownerWithShop('Other');
    expect((await other.c.put(`/api/t/${o.tid}/settings/details`, { value: {} })).status).toBe(404);
  });
  it('automations + campaign drafts; nothing is sent', async () => {
    const o = await ownerWithShop();
    expect((await o.c.put(`/api/t/${o.tid}/automations/birthday`, { enabled: false, config: { message: 'Happy birthday!', bonusStamps: 2 } })).status).toBe(200);
    expect((await o.c.put(`/api/t/${o.tid}/automations/lottery`, { enabled: true, config: { message: 'x' } })).status).toBe(404);
    const d = await o.c.post(`/api/t/${o.tid}/campaigns`, { audience: 'everyone', message: 'Rainy day? Double stamps till Sunday.', offer: { kind: 'percent_off', value: 20, lastDay: '2026-12-26' } });
    expect(d.status).toBe(201);
    expect((await o.c.post(`/api/t/${o.tid}/campaigns`, { message: '' })).status).toBe(400);
    const g = await o.c.get(`/api/t/${o.tid}/campaigns`);
    expect(g.json.campaigns[0].status).toBe('draft');
    expect(g.json.sending.live).toBe(false);
    expect(g.json.automations.birthday.config.bonusStamps).toBe(2);
    expect(typeof g.json.audiences.everyone).toBe('number');
    const other = await ownerWithShop('Other');
    expect((await other.c.post(`/api/t/${other.tid}/campaigns/${d.json.id}/delete`)).status).toBe(404);
    expect((await o.c.post(`/api/t/${o.tid}/campaigns/${d.json.id}/delete`)).status).toBe(200);
  });
  it('locations edit with map point; foreign location is 404', async () => {
    const o = await ownerWithShop();
    const ok = await o.c.put(`/api/t/${o.tid}/locations/${o.locationId}`, { name: 'Main shop', address: '1 Quay St', mapPoint: '53.35, -6.26', lockMessage: 'Time for a coffee?' });
    expect(ok.status).toBe(200);
    expect(ok.json.lat).toBe(53.35);
    expect((await o.c.put(`/api/t/${o.tid}/locations/${o.locationId}`, { name: 'Main', mapPoint: '200,1' })).status).toBe(400);
    const other = await ownerWithShop('Other');
    expect((await other.c.put(`/api/t/${other.tid}/locations/${o.locationId}`, { name: 'x' })).status).toBe(404);
    expect((await o.c.get(`/api/t/${o.tid}/locations/stats`)).json.locations[0].lat).toBe(53.35);
  });
  it('team lists stamps this month and sets per-person permissions', async () => {
    const o = await ownerWithShop();
    await staffFor(o);
    const t = await o.c.get(`/api/t/${o.tid}/team`);
    expect(t.json.members).toHaveLength(2);
    const staff = t.json.members.find((m: any) => m.role === 'staff');
    const p = await o.c.put(`/api/t/${o.tid}/staff/${staff.userId}/permissions`, { redeem: true, bonus: true, sell: false, reports: false });
    expect(p.json.permissions.bonus).toBe(true);
    const owner = t.json.members.find((m: any) => m.role === 'owner');
    expect((await o.c.put(`/api/t/${o.tid}/staff/${owner.userId}/permissions`, {})).status).toBe(404);
    const fb = await o.c.get(`/api/t/${o.tid}/feedback`);
    expect(fb.json.reviews).toEqual([]);
  });
});

describe('openapi', () => {
  it('documents the v2 endpoints', () => {
    for (const p of ['/api/t/{tid}/members', '/api/t/{tid}/members/{id}', '/api/t/{tid}/numbers', '/api/t/{tid}/campaigns', '/api/t/{tid}/settings/{section}', '/api/t/{tid}/today', '/api/t/{tid}/team']) expect(OPS[p], p).toBeTruthy();
  });
});
