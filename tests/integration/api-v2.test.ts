import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { Client, cardToken, idem, joinedCustomer, ownerWithShop, staffFor } from './client';
import { TEMPLATES } from '../../src/shared/program';
import { OPS } from '../../src/worker/openapi';

const program = { ...TEMPLATES.cafe.defaults, shopName: 'Synthetic Cafe', stampsRequired: 8 };

async function lookup(c: Client, tid: string, code: string) {
  const r = await c.post(`/api/t/${tid}/lookup`, { code });
  return r.json.member as { id: string; stamps: number; firstName: string | null };
}

/** The active revision without the per-kind saved designs it carries for the designer. */
const activeOf = (r: Record<string, unknown>) => { const { kindDesigns: _k, ...rest } = r; return rest; };

describe('v2 program save: kinds, typed config, design', () => {
  it('saves every kind and reads back typed config; rejects bad config', async () => {
    const o = await ownerWithShop();
    for (const kind of ['stamps', 'spin', 'points', 'levels', 'prepaid', 'membership', 'visit_pack', 'coupon']) {
      const r = await o.c.put(`/api/t/${o.tid}/program`, { program, v2: { kind, config: {}, design: { cardColor: '#1b2a41', pattern: 'grid' } } });
      expect(r.status, kind).toBe(200);
      // card-section fix 2: design-only kinds are saved as that kind's design; the active (spin) card stays
      const counter = kind === 'stamps' || kind === 'spin';
      expect(r.json.savedAs, kind).toBe(counter ? 'card' : 'design');
      expect(r.json.program.revision.kind).toBe(counter ? kind : 'spin');
      expect(r.json.program.kindDesigns[kind].design.cardColor).toBe('#1B2A41');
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
  it.each(['points','levels','membership','visit_pack','coupon'])('keeps an existing live stamp card unchanged when asked to replace it with %s', async (kind) => {
    const o = await ownerWithShop();
    const path = `/api/t/${o.tid}/program`;
    const { token, code } = await joinedCustomer(o.joinCode);
    const m = await lookup(o.c, o.tid, code);
    expect((await o.c.post(`/api/t/${o.tid}/visits`, { memberId: m.id, checkoutRef: `${kind}-preserve-stamp` }, idem())).status).toBe(201);
    // Seed live state in the isolated integration database. The real live-status
    // endpoint requires a verified issuer, which this test must never contact.
    await env.DB.prepare("UPDATE programs SET status = 'live' WHERE tenant_id = ?").bind(o.tid).run();
    const before = (await o.c.get(path)).json.program;
    expect(before.status).toBe('live');
    expect(before.revision.kind).toBe('stamps');
    const refused = await o.c.put(path, { program, v2: { kind,
      config: kind === 'membership' ? { period: 'week', visits: 2, priceCents: 1900, planName: 'Different Design' }
        : kind === 'visit_pack' ? { visits: 2, priceCents: 1900, packName: 'Different Design', validDays: 180 }
        : kind === 'points' ? { earnBy: 'visit', pointsPerVisit: 5, welcomePoints: 10, expiryMonths: 12 }
        : kind === 'levels' ? { levels: [{ name: 'Member', after: 0, perk: null }, { name: 'Silver', after: 5, perk: null }] }
        : { offer: '20% off pastries', days: 30, smallPrint: 'One per customer' }, design: {} } });
    // card-section fix 2: saved as that kind's design (no longer a 409); the live stamp card is untouched
    expect(refused.status).toBe(200);
    expect(refused.json.savedAs).toBe('design');
    expect(refused.json.activeKind).toBe('stamps');
    expect(refused.json.message).toBe('Saved as a design. Your active card is still the stamp card.');
    const after = (await o.c.get(path)).json.program;
    expect(after.status).toBe('live');
    expect(activeOf(after.revision)).toEqual(activeOf(before.revision));
    expect(after.kindDesigns[kind]).toBeTruthy();
    const publicCard = await new Client().post('/api/public/card', { cardToken: token });
    expect(publicCard.status).toBe(200);
    expect(publicCard.json.program.kind).toBe('stamps');
    expect(publicCard.json.card.stamps).toBe(1);
  });
  it('Levels rejects invalid tier order and limits edits to the shop owner', async () => {
    const o = await ownerWithShop();
    const other = await ownerWithShop();
    const { s } = await staffFor(o);
    const path = `/api/t/${o.tid}/program`;
    const levels = [{ name: 'Member', after: 0, perk: null }, { name: 'Silver', after: 5, perk: 'A coffee' }, { name: 'Gold', after: 15, perk: null }];
    const saveLevel = (tiers: typeof levels) => ({ program, v2: { kind: 'levels', config: { levels: tiers } } });
    const good = await o.c.put(path, saveLevel(levels));
    expect(good.status).toBe(200);
    expect((await o.c.put(path, saveLevel([...levels.slice(0, 2), { ...levels[2]!, after: 5 }]))).status).toBe(400);
    expect((await s.put(path, saveLevel(levels))).status).toBe(403);
    expect([403, 404]).toContain((await other.c.put(path, saveLevel(levels))).status);
    expect((await o.c.get(path)).json.program.revision).toEqual(good.json.program.revision);
  });
  it('Points preserves the last valid revision after invalid or unauthorized edits', async () => {
    const o = await ownerWithShop();
    const other = await ownerWithShop();
    const { s } = await staffFor(o);
    const path = '/api/t/' + o.tid + '/program';
    const cfg = { earnBy:'visit', pointsPerEuro: 4, pointsPerVisit: 5, welcomePoints: 10, expiryMonths: 12, rewards:[{title:'Free coffee',points:20}] };
    const body = (overrides = {}) => ({ program, v2: { kind: 'points', config: { ...cfg, ...overrides } } });
    const good = await o.c.put(path, body());
    expect(good.status).toBe(200);
    // the shop's active card is a stamp card, so Points is kept as a saved design (card-section fix 2)
    expect(good.json.program.kindDesigns.points.config).toMatchObject(cfg);
    for (const invalid of [{pointsPerEuro:21}, {pointsPerVisit:1.5}, {earnBy:'unknown'}, {welcomePoints:101}, {expiryMonths:3},
      {rewards:[]}, {rewards:Array(6).fill(cfg.rewards[0])}, {rewards:[{title:'   ', points:20}]},
      {rewards:[{title:'Tea', points:0}]}, {rewards:[{title:'Tea', points:100001}]}]) {
      expect((await o.c.put(path, body(invalid))).status).toBe(400);
    }
    expect((await s.put(path, body())).status).toBe(403);
    expect([403, 404]).toContain((await other.c.put(path, body())).status);
    expect((await o.c.get(path)).json.program.kindDesigns.points).toEqual(good.json.program.kindDesigns.points);
    expect(activeOf((await o.c.get(path)).json.program.revision)).toEqual(activeOf(good.json.program.revision));
  });
  it('Spin keeps a valid saved wheel when a malformed prize edit is rejected', async () => {
    const o = await ownerWithShop();
    const path = '/api/t/' + o.tid + '/program';
    const prizes = [{ title: 'Coffee', odds: 'often' }, { title: 'Cake', odds: 'rarely' }];
    const body = (next: unknown) => ({ program, v2: { kind: 'spin', config: { prizes: next } } });
    const good = await o.c.put(path, body(prizes));
    expect(good.status).toBe(200);
    for (const bad of [prizes.slice(0, 1), [{ ...prizes[0], odds: 'certain' }, prizes[1]],
      [{ ...prizes[0], title: '   ' }, prizes[1]], Array(7).fill(prizes[0])]) {
      expect((await o.c.put(path, body(bad))).status).toBe(400);
    }
    expect((await o.c.get(path)).json.program.revision).toEqual(good.json.program.revision);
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
    expect(all.json.counts).toMatchObject({ everyone: 2, today: 1, regular: 1, new: 1 }); // v4 adds the quick-group counts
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
  it('automations + campaign drafts; a draft is not sent', async () => {
    const o = await ownerWithShop();
    expect((await o.c.put(`/api/t/${o.tid}/automations/birthday`, { enabled: false, config: { message: 'Happy birthday!', bonusStamps: 1 } })).status).toBe(200); // D3: at most 1 (above 1 is refused, tested in automations-run)
    expect((await o.c.put(`/api/t/${o.tid}/automations/lottery`, { enabled: true, config: { message: 'x' } })).status).toBe(404);
    const d = await o.c.post(`/api/t/${o.tid}/campaigns`, { audience: 'everyone', message: 'Rainy day? Double stamps till Sunday.', offer: { kind: 'percent_off', value: 20, lastDay: '2026-12-26' } });
    expect(d.status).toBe(201);
    expect((await o.c.post(`/api/t/${o.tid}/campaigns`, { message: '' })).status).toBe(400);
    const g = await o.c.get(`/api/t/${o.tid}/campaigns`);
    expect(g.json.campaigns[0].status).toBe('draft');
    expect(g.json.sending).toMatchObject({ live: true, mode: 'mock', savedPasses: 0 });
    expect(g.json.campaigns[0].delivered).toBe(0);
    expect(g.json.automations.birthday.config.bonusStamps).toBe(1);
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

describe('Messages -> Wallet messages (mock adapter)', () => {
  async function shopWithPasses(n: number) {
    const o = await ownerWithShop();
    // not quiet hours, whatever the clock says
    expect((await o.c.put(`/api/t/${o.tid}/settings/messaging`, { value: { quietFrom: 0, quietUntil: 0, maxPerWeek: 3 } })).status).toBe(200);
    const save = async (j: Awaited<ReturnType<typeof joinedCustomer>>) => {
      const s = await j.cust.post('/api/public/card/save', { cardToken: j.token });
      expect(s.status).toBe(200);
      return { ...j, objectId: decodeURIComponent(s.json.saveUrl.split('object=')[1]) };
    };
    const cards = [];
    for (let i = 0; i < n; i++) cards.push(await save(await joinedCustomer(o.joinCode, { firstName: `Ana${i}`, consent: true, marketing: true })));
    const unsaved = await joinedCustomer(o.joinCode, { firstName: 'Una', consent: true, marketing: true }); // consented, never saved: cannot be reached
    const noConsent = await save(await joinedCustomer(o.joinCode)); // saved the pass, never ticked consent: must get nothing
    return { o, cards, unsaved, noConsent };
  }
  const classMsgs = async (tid: string) => {
    const r = await env.DB.prepare(`SELECT body_json FROM mock_wallet_classes WHERE class_id LIKE ?`).bind(`%huhperks_${tid}_%`).first<{ body_json: string }>();
    return (JSON.parse(r!.body_json).messages ?? []) as { id: string; messageType: string; body: string; header: string }[];
  };
  // campaign messages on one pass (each saved pass may also carry its one-time welcome note, id welcome_<member>)
  const objMsgs = async (objectId: string) =>
    ((JSON.parse((await env.DB.prepare(`SELECT body_json FROM mock_wallet_objects WHERE object_id = ?`).bind(objectId).first<{ body_json: string }>())!.body_json).messages ?? []) as { id: string; messageType: string; body: string; header: string }[]).filter((m) => !m.id.startsWith('welcome_'));

  it('everyone: one message per consenting saved pass, never a class-wide message; offer only for consenting cards; sending twice is refused', async () => {
    const { o, cards, noConsent } = await shopWithPasses(2);
    const r = await o.c.post(`/api/t/${o.tid}/campaigns`, { audience: 'everyone', message: 'Double stamps this Saturday.', offer: { kind: 'percent_off', value: 20, onWhat: '', lastDay: '2027-01-31' }, send: true });
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({ status: 'sent', classMessages: 0, reachedPasses: 2, skippedNoPass: 1, skippedNoConsent: 1, notify: true });
    expect(await classMsgs(o.tid)).toHaveLength(0);
    for (const card of cards) {
      const msgs = await objMsgs(card.objectId);
      expect(msgs).toHaveLength(1);
      expect(msgs[0]).toMatchObject({ id: r.json.id, messageType: 'TEXT_AND_NOTIFY', header: 'Synthetic Barbers' });
      expect(msgs[0]!.body).toBe('Double stamps this Saturday. 20% off your visit, until 31 Jan'); // < 80 characters (Google notification limit)
    }
    expect(await objMsgs(noConsent.objectId)).toHaveLength(0);
    // the tracked offer sits only on consenting cards (2 saved + 1 unsaved), never on the no-consent card
    const offers = await env.DB.prepare(`SELECT member_id FROM customer_rewards WHERE tenant_id = ? AND source_type = 'campaign' AND source_id = ?`).bind(o.tid, r.json.id).all<{ member_id: string }>();
    expect(offers.results).toHaveLength(3);
    const ncMember = await env.DB.prepare(`SELECT id FROM members WHERE tenant_id = ? AND member_code = ?`).bind(o.tid, noConsent.code).first<{ id: string }>();
    expect(offers.results.map((x) => x.member_id)).not.toContain(ncMember!.id);
    expect((await o.c.post(`/api/t/${o.tid}/campaigns/${r.json.id}/send`)).status).toBe(409);
    const g = await o.c.get(`/api/t/${o.tid}/campaigns`);
    expect(g.json.campaigns[0]).toMatchObject({ status: 'sent', delivered: 2 });
    expect(g.json.sending.savedPasses).toBe(3);
    // the composer counts only the people a message can reach (consent): 2 saved + 1 unsaved
    expect(g.json.audiences.everyone).toBe(3);
    // a stamp after the message keeps it (PATCH never wipes messages)
    await stamp(o, cards[0]!.code);
    await o.c.post(`/api/t/${o.tid}/wallet/process`);
    expect(await objMsgs(cards[0]!.objectId)).toHaveLength(1);
  });

  it('consent is re-checked when a queued message goes out: a customer who deleted their card meanwhile is skipped', async () => {
    const { o, cards } = await shopWithPasses(2);
    const d = await o.c.post(`/api/t/${o.tid}/campaigns`, { audience: 'everyone', message: 'Queued then consent gone' });
    // queue by hand (as a large send would) then withdraw consent for card 0 before the cron runs
    const m0 = await env.DB.prepare(`SELECT id, customer_id FROM members WHERE tenant_id = ? AND member_code = ?`).bind(o.tid, cards[0]!.code).first<{ id: string; customer_id: string }>();
    const m1 = await env.DB.prepare(`SELECT id, customer_id FROM members WHERE tenant_id = ? AND member_code = ?`).bind(o.tid, cards[1]!.code).first<{ id: string; customer_id: string }>();
    await env.DB.prepare(`UPDATE campaigns SET status = 'sending' WHERE id = ?`).bind(d.json.id).run();
    for (const [i, m] of [m0!, m1!].entries())
      await env.DB.prepare(`INSERT INTO campaign_deliveries (id, tenant_id, campaign_id, customer_id, member_id, channel, status, queued_at) VALUES (?, ?, ?, ?, ?, 'wallet', 'queued', ?)`).bind(`dlv_t${i}_${d.json.id}`, o.tid, d.json.id, m.customer_id, m.id, Date.now()).run();
    await env.DB.prepare(`UPDATE customers SET marketing_consent_at = NULL WHERE id = ?`).bind(m0!.customer_id).run();
    const { runMaintenance } = await import('../../src/worker/index');
    await runMaintenance(env as never, Date.now()); // the cron sends queued deliveries
    expect((await objMsgs(cards[0]!.objectId)).filter((x) => x.id === d.json.id)).toHaveLength(0);
    expect((await objMsgs(cards[1]!.objectId)).filter((x) => x.id === d.json.id)).toHaveLength(1);
    const st = await env.DB.prepare(`SELECT status, error FROM campaign_deliveries WHERE member_id = ? AND campaign_id = ?`).bind(m0!.id, d.json.id).first<{ status: string; error: string }>();
    expect(st).toMatchObject({ status: 'skipped', error: 'no consent' });
  });

  it('a segment gets per-pass messages; others get nothing', async () => {
    const { o, cards } = await shopWithPasses(2);
    await stamp(o, cards[0]!.code); // stamps move card 0 out of "new"
    await stamp(o, cards[0]!.code, 'seg-2');
    const r = await o.c.post(`/api/t/${o.tid}/campaigns`, { audience: 'new', message: 'Welcome back soon!', send: true });
    expect(r.status).toBe(201);
    expect(r.json.status).toBe('sent');
    expect(r.json.skippedNoConsent).toBe(1); // the no-consent card is "new" too
    expect(await objMsgs(cards[1]!.objectId)).toHaveLength(1);
    expect(await objMsgs(cards[0]!.objectId)).toHaveLength(0);
    expect(await classMsgs(o.tid)).toHaveLength(0);
  });

  it('Google limit: the 4th alert in 24 h is added as plain text', async () => {
    const { o, cards } = await shopWithPasses(1);
    const types: string[] = [];
    for (let i = 0; i < 4; i++) {
      const r = await o.c.post(`/api/t/${o.tid}/campaigns`, { audience: 'everyone', message: `Note ${i}`, send: true });
      expect(r.status).toBe(201);
      types.push(r.json.notify ? 'notify' : 'text');
    }
    expect(types).toEqual(['notify', 'notify', 'notify', 'text']);
    expect((await objMsgs(cards[0]!.objectId)).map((m) => m.messageType).slice(-1)).toEqual(['TEXT']);
  });

  it('a scheduled message can be cancelled before it goes; the cron then sends nothing; a sent one cannot be cancelled', async () => {
    const { o, cards } = await shopWithPasses(1);
    const later = await o.c.post(`/api/t/${o.tid}/campaigns`, { audience: 'everyone', message: 'Not this one', sendAt: Date.now() + 3600_000, send: true });
    expect(later.json.status).toBe('scheduled');
    expect((await o.c.post(`/api/t/${o.tid}/campaigns/${later.json.id}/cancel`, {})).status).toBe(200);
    expect((await o.c.post(`/api/t/${o.tid}/campaigns/${later.json.id}/cancel`, {})).status).toBe(404);
    const { runMaintenance } = await import('../../src/worker/index');
    await runMaintenance(env as never, Date.now() + 2 * 3600_000);
    expect(await objMsgs(cards[0]!.objectId)).toHaveLength(0);
    const now = await o.c.post(`/api/t/${o.tid}/campaigns`, { audience: 'everyone', message: 'Sent one', send: true });
    expect((await o.c.post(`/api/t/${o.tid}/campaigns/${now.json.id}/cancel`, {})).status).toBe(404);
  });

  it('v4 withdraw: a sent message comes off every pass that got it, once; the history row stays; drafts cannot be withdrawn', async () => {
    const { o, cards } = await shopWithPasses(2);
    const keep = await o.c.post(`/api/t/${o.tid}/campaigns`, { audience: 'everyone', message: 'Stays on the card', send: true });
    const gone = await o.c.post(`/api/t/${o.tid}/campaigns`, { audience: 'everyone', message: 'Wrong price, sorry', send: true });
    expect((await objMsgs(cards[0]!.objectId)).map((m) => m.id)).toEqual([keep.json.id, gone.json.id]);
    const w = await o.c.post(`/api/t/${o.tid}/campaigns/${gone.json.id}/withdraw`, {});
    expect(w.status).toBe(200);
    expect(w.json).toMatchObject({ withdrawn: true, removed: 2, failures: [] });
    for (const card of cards) expect((await objMsgs(card.objectId)).map((m) => m.id)).toEqual([keep.json.id]);
    expect((await o.c.post(`/api/t/${o.tid}/campaigns/${gone.json.id}/withdraw`, {})).status).toBe(404);
    const g = await o.c.get(`/api/t/${o.tid}/campaigns`);
    const row = g.json.campaigns.find((c: { id: string }) => c.id === gone.json.id);
    expect(row).toMatchObject({ status: 'sent', delivered: 2 });
    expect(typeof row.withdrawnAt).toBe('number');
    // segment messages too
    await stamp(o, cards[0]!.code);
    await stamp(o, cards[0]!.code, 'wd-2');
    const seg = await o.c.post(`/api/t/${o.tid}/campaigns`, { audience: 'new', message: 'Segment note', send: true });
    const segMsgs = async (id: string) => (await objMsgs(id)).filter((m) => m.id === seg.json.id);
    expect(await segMsgs(cards[1]!.objectId)).toHaveLength(1);
    expect((await o.c.post(`/api/t/${o.tid}/campaigns/${seg.json.id}/withdraw`, {})).json.removed).toBe(1);
    expect(await segMsgs(cards[1]!.objectId)).toHaveLength(0);
    const draft = await o.c.post(`/api/t/${o.tid}/campaigns`, { audience: 'everyone', message: 'Only a draft' });
    expect((await o.c.post(`/api/t/${o.tid}/campaigns/${draft.json.id}/withdraw`, {})).status).toBe(404);
  });

  it('quiet hours: no alert; later sends are scheduled and the cron sends them', async () => {
    const { o, cards } = await shopWithPasses(1);
    expect((await o.c.put(`/api/t/${o.tid}/settings/messaging`, { value: { quietFrom: 0, quietUntil: 23, maxPerWeek: 3 } })).status).toBe(200);
    const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Dublin', hour: 'numeric', hour12: false }).format(new Date())) % 24;
    const r = await o.c.post(`/api/t/${o.tid}/campaigns`, { audience: 'everyone', message: 'Quiet one', send: true });
    expect(r.json.notify).toBe(h === 23); // 0..22 is quiet
    const later = await o.c.post(`/api/t/${o.tid}/campaigns`, { audience: 'everyone', message: 'Later one', sendAt: Date.now() + 3600_000, send: true });
    expect(later.json.status).toBe('scheduled');
    expect((await objMsgs(cards[0]!.objectId)).map((m) => m.body)).toEqual(['Quiet one']);
    const { runMaintenance } = await import('../../src/worker/index');
    await runMaintenance(env as never, Date.now() + 2 * 3600_000);
    expect((await objMsgs(cards[0]!.objectId)).map((m) => m.body)).toEqual(['Quiet one', 'Later one']);
  });

  it('staff cannot send; another shop cannot send this shop\'s message', async () => {
    const { o } = await shopWithPasses(0);
    const d = await o.c.post(`/api/t/${o.tid}/campaigns`, { audience: 'everyone', message: 'Hi' });
    const { s } = await staffFor(o);
    expect((await s.post(`/api/t/${o.tid}/campaigns/${d.json.id}/send`)).status).toBe(403);
    const other = await ownerWithShop('Other');
    expect((await other.c.post(`/api/t/${other.tid}/campaigns/${d.json.id}/send`)).status).toBe(404);
  });

  it('shop settings flow into the class: review link, website, hours, location point, design colour', async () => {
    const { o } = await shopWithPasses(1);
    await o.c.put(`/api/t/${o.tid}/settings/reviews`, { value: { askGoogle: true, afterVisits: 3, googleLink: 'https://g.page/r/synthetic/review' } });
    await o.c.put(`/api/t/${o.tid}/settings/details`, { value: { address: '1 Quay St, Limerick', hours: 'Mon to Sat, 8 to 6', website: 'synthetic-cafe.ie' } });
    await o.c.put(`/api/t/${o.tid}/locations/${o.locationId}`, { name: 'Main', address: '1 Quay St', mapPoint: '52.6638, -8.6267' });
    await o.c.put(`/api/t/${o.tid}/program`, { program, v2: { kind: 'stamps', config: { stamps: 8 }, design: { cardColor: '#1b2a41', background: 'photo', photo: 'terrazzo', symbol: 'scissors' } } });
    // the edit middleware re-pushes after the response (waitUntil); make it deterministic by saving again
    const j = await joinedCustomer(o.joinCode);
    await j.cust.post('/api/public/card/save', { cardToken: j.token });
    const body = JSON.parse((await env.DB.prepare(`SELECT body_json FROM mock_wallet_classes WHERE class_id LIKE ?`).bind(`%huhperks_${o.tid}_%`).first<{ body_json: string }>())!.body_json);
    expect(body.hexBackgroundColor).toBe('#1b2a41');
    // v3.2: a stamp card gets the generated stamp hero (photo banners stay for non-stamp kinds)
    const artwork = new URL(body.heroImage.sourceUri.uri);
    expect(artwork.origin).toBe('https://perks.test');
    expect(artwork.pathname).toBe('/brand/wallet/gen/google-v1/stamps/check/rings/1b2a41/round/terrazzo~22~50/v1/s-2f2a28-b8f000-scissors-8-0.png');
    expect(body.programLogo.sourceUri.uri).toBe('https://perks.test/brand/wallet/logo-scissors.png');
    expect(body.merchantLocations).toEqual([{ latitude: 52.6638, longitude: -8.6267 }]);
    expect(body.linksModuleData.uris.map((u: { uri: string }) => u.uri)).toEqual(['https://g.page/r/synthetic/review', 'https://synthetic-cafe.ie/', 'https://maps.google.com/?q=1%20Quay%20St%2C%20Limerick', 'https://perks.test/privacy']);
    expect(body.textModulesData.map((t: { id: string }) => t.id)).toEqual(['reward', 'terms']); // hours are not on the pass (2 text modules max)
  });
});

async function stamp(o: { c: Client; tid: string }, code: string, ref = `seg-${Math.random().toString(36).slice(2, 10)}`) {
  const m = await lookup(o.c, o.tid, code);
  const r = await o.c.post(`/api/t/${o.tid}/visits`, { memberId: m.id, checkoutRef: ref }, idem());
  expect(r.status).toBe(201);
  return r;
}

