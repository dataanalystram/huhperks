// Card-section fixes (19 Dec 2026): publish -> saved passes, design-only saves, card name vs shop name, stamp-count
// preflight, kind switches (carried rewards, per-kind configs), one Wallet-saved truth, human validation messages,
// prompt pushes under the per-member lock (#12) and automatic messages that never go stale (#13). Synthetic data only.
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { Client, idem, joinedCustomer, legacyDesignOnlyRevision, ownerWithShop, staffFor } from './client';
import { TEMPLATES } from '../../src/shared/program';
import { runMaintenance } from '../../src/worker/index';
import { startWalletRefresh, stepWalletRefresh } from '../../src/worker/services/wallet-refresh';

const program = { ...TEMPLATES.cafe.defaults, shopName: 'Synthetic Cafe', stampsRequired: 8 };
type Owner = Awaited<ReturnType<typeof ownerWithShop>>;
const stampsV2 = (config: Record<string, unknown> = {}, design: Record<string, unknown> = {}) => ({ kind: 'stamps', config: { stamps: 8, earn: { cooldownHours: 0 }, ...config }, design });

async function savedMember(o: Owner, details?: Record<string, unknown>) {
  const j = await joinedCustomer(o.joinCode, details);
  expect((await j.cust.post('/api/public/card/save', { cardToken: j.token })).status).toBe(200);
  const id = (await o.c.post(`/api/t/${o.tid}/lookup`, { code: j.code })).json.member.id as string;
  return { ...j, id };
}
const memberRow = (id: string) => env.DB.prepare(`SELECT stamps, version, wallet_synced_version FROM members WHERE id = ?`).bind(id).first<{ stamps: number; version: number; wallet_synced_version: number }>();
const mockObject = async (id: string) => {
  const r = await env.DB.prepare(`SELECT body_json, version FROM mock_wallet_objects WHERE object_id LIKE ?`).bind(`%_${id}`).first<{ body_json: string; version: number }>();
  return r ? { ...JSON.parse(r.body_json), _version: r.version } : null;
};
const mockClass = async (tid: string) => {
  const r = await env.DB.prepare(`SELECT body_json FROM mock_wallet_classes WHERE class_id LIKE ?`).bind(`%huhperks_${tid}_%`).first<{ body_json: string }>();
  return r ? JSON.parse(r.body_json) : null;
};
const stamp = (o: Owner, memberId: string, ref: string) => o.c.post(`/api/t/${o.tid}/visits`, { memberId, checkoutRef: ref }, idem());

describe('fix 1: publishing updates every saved pass object (bounded, versioned)', () => {
  it('a design change refreshes saved passes now; the refresh is versioned and never overwrites a newer balance', async () => {
    const o = await ownerWithShop('Refresh Cafe');
    expect((await o.c.put(`/api/t/${o.tid}/program`, { program, v2: stampsV2({}, { cardColor: '#111111' }) })).status).toBe(200);
    const a = await savedMember(o);
    const b = await savedMember(o);
    await stamp(o, a.id, 'rf-a-1');
    const before = await mockObject(a.id);
    expect(before.loyaltyPoints.balance.string).toBe('1/8');
    const v0 = (await memberRow(a.id))!.version;
    const put = await o.c.put(`/api/t/${o.tid}/program`, { program, v2: stampsV2({ stamps: 6 }, { cardColor: '#1B2A41', cardName: 'Bean Club' }) });
    expect(put.status).toBe(200);
    expect(put.json.walletRefresh.total).toBe(2);
    // the publish request pushed both passes (waitUntil): new count, new name, version moved on and synced
    for (const m of [a, b]) {
      const row = (await memberRow(m.id))!;
      expect(row.wallet_synced_version).toBe(row.version);
      expect((await mockObject(m.id))._version).toBe(row.version);
    }
    expect((await memberRow(a.id))!.version).toBe(v0 + 1);
    expect((await mockObject(a.id)).loyaltyPoints.balance.string).toBe('1/6');
    expect((await mockClass(o.tid)).programName).toBe('Bean Club');
    // nothing left pending
    expect((await o.c.get(`/api/t/${o.tid}/program`)).json.program.walletRefresh).toBeNull();
    // a publish that changes nothing a pass object shows (terms only) does not touch the passes
    const terms = await o.c.put(`/api/t/${o.tid}/program`, { program: { ...program, rewardTerms: 'One stamp per paid drink. Changed terms here.' }, v2: stampsV2({ stamps: 6 }, { cardColor: '#1B2A41', cardName: 'Bean Club' }) });
    expect(terms.json.walletRefresh.total).toBe(0);
  });

  it('resumes by cursor in capped slices, and a stamp in between wins (newest balance)', async () => {
    const o = await ownerWithShop('Slice Cafe');
    const ms = [await savedMember(o), await savedMember(o), await savedMember(o)];
    const p = (await o.c.get(`/api/t/${o.tid}/program`)).json.program;
    expect((await startWalletRefresh(env.DB, { tenantId: o.tid, revisionId: p.revision.id, providerMode: 'mock' })).total).toBe(3);
    const s1 = await stepWalletRefresh(env.DB, { tenantId: o.tid, max: 2, providerMode: 'mock' });
    expect(s1.memberIds).toHaveLength(2);
    expect(s1.done).toBe(false);
    // a customer is stamped after the refresh was queued: the push reads the CURRENT state
    const last = ms.find((m) => !s1.memberIds.includes(m.id))!;
    await stamp(o, s1.memberIds[0]!, 'slice-1');
    const s2 = await stepWalletRefresh(env.DB, { tenantId: o.tid, max: 2, providerMode: 'mock' });
    expect(s2.memberIds).toEqual([last.id]);
    expect(s2.done).toBe(true);
    // a step after the end does nothing (section removed)
    expect((await stepWalletRefresh(env.DB, { tenantId: o.tid, max: 2, providerMode: 'mock' })).memberIds).toEqual([]);
    await runMaintenance(env as never);
    for (const m of ms) {
      const row = (await memberRow(m.id))!;
      expect(row.wallet_synced_version, m.id).toBe(row.version);
    }
    expect((await mockObject(s1.memberIds[0]!)).loyaltyPoints.balance.string).toBe('1/8');
  });
});

describe('fix 2: design-only kinds never replace a counter-ready card', () => {
  it('TEST status: points is saved as a design, the stamp card and the counter keep working, the class is not re-pushed', async () => {
    const o = await ownerWithShop('Design Cafe');
    const m = await savedMember(o);
    const classBefore = JSON.stringify(await mockClass(o.tid));
    const before = (await o.c.get(`/api/t/${o.tid}/program`)).json.program;
    const r = await o.c.put(`/api/t/${o.tid}/program`, { program, v2: { kind: 'points', config: { welcomePoints: 20 }, design: { cardColor: '#3B1F4A' } } });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ savedAs: 'design', activeKind: 'stamps', message: 'Saved as a design. Your active card is still the stamp card.' });
    const after = (await o.c.get(`/api/t/${o.tid}/program`)).json.program;
    expect(after.revision.id).toBe(before.revision.id);
    expect(after.revision.kind).toBe('stamps');
    expect(after.kindDesigns.points.config.welcomePoints).toBe(20);
    expect(after.kindDesigns.points.design.cardColor).toBe('#3B1F4A');
    expect(after.kindDesigns.points.savedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect((await stamp(o, m.id, 'design-still-stamps')).status).toBe(201);
    expect(JSON.stringify(await mockClass(o.tid))).toBe(classBefore);
    // staff cannot save a design
    const { s } = await staffFor(o);
    expect((await s.put(`/api/t/${o.tid}/program`, { program, v2: { kind: 'coupon', config: {} } })).status).toBe(403);
  });

  it('no counter-ready card yet (older data): a design-only save still becomes the revision (documented behaviour)', async () => {
    const o = await ownerWithShop('Legacy Points');
    await legacyDesignOnlyRevision(o.tid, 'points');
    const r = await o.c.put(`/api/t/${o.tid}/program`, { program, v2: { kind: 'levels', config: {} } });
    expect(r.json.savedAs).toBe('card');
    expect(r.json.program.revision.kind).toBe('levels');
  });
});

describe('fix 3: the card has its own name; saving the card never renames the shop', () => {
  it('cardName drives the pass title and pages; the shop name changes only in Shop settings', async () => {
    const o = await ownerWithShop('Name Shop');
    const m = await savedMember(o);
    const r = await o.c.put(`/api/t/${o.tid}/program`, { program: { ...program, shopName: 'Bean Club' }, v2: stampsV2({}, { cardName: 'Bean Club' }) });
    expect(r.status).toBe(200);
    expect(r.json.program.revision).toMatchObject({ shopName: 'Name Shop', cardName: 'Bean Club' });
    expect(r.json.program.revision.design.cardName).toBe('Bean Club');
    const shop = await env.DB.prepare(`SELECT name FROM tenants WHERE id = ?`).bind(o.tid).first<{ name: string }>();
    expect(shop!.name).toBe('Name Shop');
    expect((await mockClass(o.tid))).toMatchObject({ issuerName: 'Name Shop', programName: 'Bean Club' });
    const join = await new Client().get(`/api/public/join/${o.joinCode}`);
    expect(join.json.program).toMatchObject({ shopName: 'Name Shop', cardName: 'Bean Club' });
    const card = await m.cust.post('/api/public/card', { cardToken: m.token });
    expect(card.json.program.cardName).toBe('Bean Club');
    // the same as the shop name = "use the shop name" (stored as absent)
    const same = await o.c.put(`/api/t/${o.tid}/program`, { program, v2: stampsV2({}, { cardName: 'name shop' }) });
    expect(same.json.program.revision.design.cardName).toBeUndefined();
    expect(same.json.program.revision.cardName).toBe('Name Shop');
    // one character is refused with a plain message
    const bad = await o.c.put(`/api/t/${o.tid}/program`, { program, v2: stampsV2({}, { cardName: 'B' }) });
    expect(bad.status).toBe(400);
    expect(bad.json.error.fields).toContainEqual({ field: 'design.cardName', message: 'Use 2 to 40 characters for the card name' });
    // rename the shop in Shop settings: the pass issuer follows
    const ren = await o.c.put(`/api/t/${o.tid}/shop/name`, { name: 'Renamed Shop' });
    expect(ren.status).toBe(200);
    expect(ren.json).toEqual({ shop: { id: o.tid, name: 'Renamed Shop' } });
    expect((await mockClass(o.tid)).issuerName).toBe('Renamed Shop');
    expect((await o.c.put(`/api/t/${o.tid}/shop/name`, { name: 'x' })).status).toBe(400);
    expect((await o.c.put(`/api/t/${o.tid}/shop/name`, { name: '<b>Shop</b>' })).status).toBe(400);
    const { s } = await staffFor(o);
    expect((await s.put(`/api/t/${o.tid}/shop/name`, { name: 'Staff Shop' })).status).toBe(403);
    const other = await ownerWithShop('Other Shop');
    expect((await other.c.put(`/api/t/${o.tid}/shop/name`, { name: 'Hijack' })).status).toBe(404);
    expect((await env.DB.prepare(`SELECT name FROM tenants WHERE id = ?`).bind(o.tid).first<{ name: string }>())!.name).toBe('Renamed Shop');
  });
});

describe('fix 4: lowering the stamp count is previewed, balances are kept', () => {
  it('GET /program/impact counts who becomes ready; PUT answers the same impact; nobody loses stamps', async () => {
    const o = await ownerWithShop('Impact Cafe');
    expect((await o.c.put(`/api/t/${o.tid}/program`, { program, v2: stampsV2() })).status).toBe(200);
    const a = await savedMember(o), b = await savedMember(o), c = await savedMember(o);
    for (let i = 0; i < 5; i++) await stamp(o, a.id, `imp-a-${i}`);
    for (let i = 0; i < 7; i++) await stamp(o, b.id, `imp-b-${i}`);
    void c;
    const pre = await o.c.get(`/api/t/${o.tid}/program/impact?stamps=6`);
    expect(pre.status).toBe(200);
    expect(pre.json.impact).toMatchObject({ applies: true, kind: 'stamps', currentStamps: 8, proposedStamps: 6, members: 3, readyNow: 0, becomeReady: 1, aboveNew: 1, rule: 'keep' });
    expect(pre.json.impact.message).toBe('1 customer becomes reward-ready straight away. Everyone keeps their stamps; extra stamps count toward the next card.');
    for (const q of ['13', '3', 'x', '']) expect((await o.c.get(`/api/t/${o.tid}/program/impact?stamps=${q}`)).status, q).toBe(400);
    const put = await o.c.put(`/api/t/${o.tid}/program`, { program, v2: stampsV2({ stamps: 6 }) });
    expect(put.json.impact).toMatchObject({ becomeReady: 1, aboveNew: 1 });
    expect((await memberRow(b.id))!.stamps).toBe(7); // kept, not capped
    const list = (await o.c.get(`/api/t/${o.tid}/members`)).json.members as { id: string; rewardsReady: number }[];
    expect(list.find((m) => m.id === b.id)!.rewardsReady).toBe(1);
    expect(list.find((m) => m.id === a.id)!.rewardsReady).toBe(0);
    const { s } = await staffFor(o);
    expect((await s.get(`/api/t/${o.tid}/program/impact?stamps=6`)).status).toBe(403);
  });
});

describe('fix 5 + 6: kind switches keep earned rewards and per-kind settings', () => {
  it('stamps -> challenge: a ready reward becomes an offer at the counter; progress is "Day n of N"', async () => {
    const o = await ownerWithShop('Switch Gym');
    expect((await o.c.put(`/api/t/${o.tid}/program`, { program, v2: stampsV2({ stamps: 4 }) })).status).toBe(200);
    const m = await savedMember(o, { firstName: 'Ana', consent: true });
    for (let i = 0; i < 5; i++) await stamp(o, m.id, `sw-${i}`);
    const r = await o.c.put(`/api/t/${o.tid}/program`, { program, v2: { kind: 'challenge', config: { days: 14, countAfterMinutes: 0, restTotal: 1, reminderHour: null }, design: {} } });
    expect(r.status).toBe(200);
    expect(r.json.carriedRewards).toBe(1);
    expect((await memberRow(m.id))!.stamps).toBe(1); // 4 spent into the offer, 1 kept for a switch back
    const offers = (await o.c.get(`/api/t/${o.tid}/members/${m.id}/offers`)).json.offers as { title: string }[];
    expect(offers.map((x) => x.title)).toEqual(['A free coffee']);
    const ledger = await env.DB.prepare(`SELECT kind, quantity FROM ledger_events WHERE member_id = ? AND kind = 'adjust'`).bind(m.id).all<{ kind: string; quantity: number }>();
    expect(ledger.results).toEqual([{ kind: 'adjust', quantity: -4 }]);
    const list = await o.c.get(`/api/t/${o.tid}/members`);
    expect(list.json.kind).toBe('challenge');
    const row = (list.json.members as Record<string, any>[]).find((x) => x.id === m.id)!;
    expect(row.progress).toMatchObject({ unit: 'days', done: 0, total: 14, rewardsReady: 1, label: 'Day 0 of 14' });
    expect(row.carriedRewards).toBe(1);
    const detail = (await o.c.get(`/api/t/${o.tid}/members/${m.id}`)).json.customer;
    expect(detail.kind).toBe('challenge');
    expect(detail.progress.unit).toBe('days');
    // the customer sees it on their card page too
    expect((await m.cust.post('/api/public/card', { cardToken: m.token })).json.card.offers.map((x: { title: string }) => x.title)).toEqual(['A free coffee']);
  });

  it('spin -> stamps -> spin: the saved prizes come back from program.kindDesigns', async () => {
    const o = await ownerWithShop('Wheel Cafe');
    const prizes = [{ title: 'Free flat white', odds: 'often' }, { title: 'Free brownie', odds: 'rarely' }];
    expect((await o.c.put(`/api/t/${o.tid}/program`, { program, v2: { kind: 'spin', config: { prizes } } })).status).toBe(200);
    const st = await o.c.put(`/api/t/${o.tid}/program`, { program, v2: stampsV2() });
    expect(st.json.program.kindDesigns.spin.config.prizes).toEqual(prizes);
    expect(st.json.program.revision.kindDesigns.spin.config.prizes).toEqual(prizes);
    const { draftFrom, kindDefaults } = await import('../../src/web/app/cardState');
    const d = draftFrom(st.json.program.revision);
    expect((kindDefaults('spin', d.placeType, d) as { prizes: unknown }).prizes).toEqual(prizes);
  });
});

describe('fix 9: one Wallet-saved truth (mock records it like google)', () => {
  it('hub numbers, Today, customer detail and the composer agree', async () => {
    const o = await ownerWithShop('Saved Cafe');
    const m = await savedMember(o);
    await joinedCustomer(o.joinCode); // a web-only card
    const saved = await env.DB.prepare(`SELECT saved_at FROM wallet_refs WHERE member_id = ?`).bind(m.id).first<{ saved_at: number | null }>();
    expect(saved!.saved_at).toBeGreaterThan(0);
    expect((await o.c.get(`/api/t/${o.tid}/numbers?days=30`)).json).toMatchObject({ cards: 2, inWallet: 1, inWalletPct: 50 });
    expect((await o.c.get(`/api/t/${o.tid}/today`)).json.totals.inWallet).toBe(1);
    expect((await o.c.get(`/api/t/${o.tid}/members/${m.id}`)).json.customer.wallet).toMatchObject({ provider: 'mock', saved: true });
    expect((await o.c.get(`/api/t/${o.tid}/campaigns`)).json.sending.savedPasses).toBe(1);
  });
});

describe('fix 10: validation messages are for people', () => {
  it('a bad prepaid top-up says what to do, never zod words', async () => {
    const o = await ownerWithShop('Words Cafe');
    const r = await o.c.put(`/api/t/${o.tid}/program`, { program, v2: { kind: 'prepaid', config: { amountsCents: [-100] } } });
    expect(r.status).toBe(400);
    const msgs = (r.json.error.fields as { message: string }[]).map((f) => f.message);
    expect(msgs.join(' ')).not.toMatch(/Too small|expected|>=/);
    expect(msgs).toContain('Use an amount of at least 1.00');
    const s = await o.c.put(`/api/t/${o.tid}/program`, { program, v2: { kind: 'stamps', config: { stamps: 20 } } });
    expect(s.json.error.fields[0]).toEqual({ field: 'config.stamps', message: 'Use 12 or less' });
  });
});

describe('#12: the newest balance reaches the pass without the cron', () => {
  it('4 stamps at once and an immediate redeem: the simulated pass ends at the final state', async () => {
    const o = await ownerWithShop('Burst Cafe');
    expect((await o.c.put(`/api/t/${o.tid}/program`, { program, v2: stampsV2({ stamps: 4 }) })).status).toBe(200);
    const m = await savedMember(o);
    const results = await Promise.all([0, 1, 2, 3].map((i) => stamp(o, m.id, `burst-${i}`)));
    expect(results.map((r) => r.status)).toEqual([201, 201, 201, 201]);
    expect((await o.c.post(`/api/t/${o.tid}/redemptions`, { memberId: m.id, redemptionRef: 'burst-red' }, idem())).status).toBe(201);
    const row = (await memberRow(m.id))!;
    expect(row.stamps).toBe(0);
    expect(row.wallet_synced_version).toBe(row.version);
    const obj = await mockObject(m.id);
    expect(obj.loyaltyPoints.balance.string).toBe('0/4');
    expect(obj._version).toBe(row.version);
  });
});

describe('#13: automatic messages never go stale or pile up', () => {
  it('reward-ready comes off after the redeem, one copy per cycle, and a renamed shop replaces the welcome', async () => {
    const o = await ownerWithShop('Message Cafe');
    expect((await o.c.put(`/api/t/${o.tid}/program`, { program, v2: stampsV2({ stamps: 4 }) })).status).toBe(200);
    await o.c.put(`/api/t/${o.tid}/settings/messaging`, { value: { quietFrom: 0, quietUntil: 0, maxPerWeek: 3 } });
    const m = await savedMember(o);
    const ids = async () => ((await mockObject(m.id)).messages ?? []).map((x: { id: string; header: string }) => `${x.id.split('_')[0]}:${x.header}`);
    expect(await ids()).toEqual(['welcome:Message Cafe']);
    for (let cycle = 0; cycle < 2; cycle++) {
      for (let i = 0; i < 4; i++) await stamp(o, m.id, `msg-${cycle}-${i}`);
      expect(await ids()).toEqual(['welcome:Message Cafe', 'rr:Message Cafe']);
      expect((await o.c.post(`/api/t/${o.tid}/redemptions`, { memberId: m.id, redemptionRef: `msg-red-${cycle}` }, idem())).status).toBe(201);
      expect(await ids()).toEqual(['welcome:Message Cafe']); // the "card full" message is gone at 0/4
    }
    await o.c.put(`/api/t/${o.tid}/shop/name`, { name: 'Renamed Cafe' });
    await stamp(o, m.id, 'msg-after-rename');
    expect(await ids()).toEqual(['welcome:Renamed Cafe']);
  });
});

describe('retest A: one reward-ready message per reward cycle, even when the redeem lands mid-push', () => {
  it('a redeem committed while the card-full push is in flight keeps cycle 1 on its own id; cycle 2 still gets its message', async () => {
    const { walletProvider } = await import('../../src/worker/wallet/index');
    const { loadProgramSnapshot } = await import('../../src/worker/services/programs');
    const { sendAutoMessages } = await import('../../src/worker/services/wallet-auto');
    const { cardView } = await import('../../src/shared/rules');
    const o = await ownerWithShop('Cycle Cafe');
    expect((await o.c.put(`/api/t/${o.tid}/program`, { program, v2: stampsV2({ stamps: 4 }) })).status).toBe(200);
    await o.c.put(`/api/t/${o.tid}/settings/messaging`, { value: { quietFrom: 0, quietUntil: 0, maxPerWeek: 3 } });
    const m = await savedMember(o);
    const rrIds = async () => ((await mockObject(m.id)).messages ?? []).map((x: { id: string }) => x.id).filter((id: string) => id.startsWith('rr_'));
    const sentRr = async () => (await env.DB.prepare(`SELECT message_id, detail FROM wallet_messages WHERE target_id LIKE ? AND message_id LIKE 'rr\\_%' ESCAPE '\\' ORDER BY created_at, rowid`).bind(`%_${m.id}`).all<{ message_id: string; detail: string }>()).results;
    for (let i = 0; i < 4; i++) await stamp(o, m.id, `cyc-a-${i}`);
    // the card-full push read the member at 4/4 (snapshot S) ... but in this run its message had not gone out yet
    const row = (await env.DB.prepare(`SELECT program_id, member_code, stamps, version FROM members WHERE id = ?`).bind(m.id).first<{ program_id: string; member_code: string; stamps: number; version: number }>())!;
    const provider = walletProvider(env as never)!;
    const objectId = provider.objectId(o.tid, m.id);
    for (const id of await rrIds()) await provider.removeMessage({ type: 'object', id: objectId }, id);
    await env.DB.prepare(`DELETE FROM wallet_messages WHERE target_id = ? AND message_id LIKE 'rr\\_%' ESCAPE '\\'`).bind(objectId).run();
    // ... the redeem commits 80 ms later, before that push sends its message
    expect((await o.c.post(`/api/t/${o.tid}/redemptions`, { memberId: m.id, redemptionRef: 'cyc-red-1' }, idem())).status).toBe(201);
    const snapProgram = (await loadProgramSnapshot(env.DB, o.tid, row.program_id, 'https://perks.test'))!;
    const late = await sendAutoMessages(env.DB, provider, snapProgram, { tenantId: o.tid, memberId: m.id, memberCode: row.member_code, firstName: null, stamps: 4, version: row.version, view: cardView(4, 4) });
    expect(late.rewardReady).toMatch(/^sent/);
    expect(await rrIds()).toEqual([expect.stringMatching(new RegExp(`^rr_${m.id}_0_`))]); // cycle 1's id, not cycle 2's
    // the redeem's own push follows (the lock holder drains it): the card-full message comes off
    await stamp(o, m.id, 'cyc-b-0');
    expect(await rrIds()).toEqual([]);
    // cycle 2 fills: exactly one new message, with cycle 2's id
    for (let i = 1; i < 4; i++) await stamp(o, m.id, `cyc-b-${i}`);
    expect(await rrIds()).toEqual([expect.stringMatching(new RegExp(`^rr_${m.id}_1_`))]);
    const rows = await sentRr();
    expect(rows.map((r) => r.message_id.split('_').slice(0, -1).join('_'))).toEqual([`rr_${m.id}_0`, `rr_${m.id}_1`]);
    // redeeming cycle 2 removes it; an undone redeem would fill the same cycle again and bring the message back
    expect((await o.c.post(`/api/t/${o.tid}/redemptions`, { memberId: m.id, redemptionRef: 'cyc-red-2' }, idem())).status).toBe(201);
    expect(await rrIds()).toEqual([]);
  });

  it('failures in automatic messages are logged as a short code, never silently dropped', async () => {
    const { failureCode, logAutoReport } = await import('../../src/worker/services/wallet-auto');
    expect(failureCode('failed: addMessage 409 {"error":{"message":"objectId 3388000000022222222.huhperks_x"}}')).toBe('http_409');
    expect(failureCode(new TypeError('network down'))).toBe('network');
    expect(failureCode(new RangeError('x'))).toBe('RangeError');
    const lines: string[] = [];
    const orig = console.error;
    console.error = (s: string) => { lines.push(s); };
    try { logAutoReport({ rewardReady: 'failed: addMessage 400 objectId HPEXAMPLE001', removeFailed: ['message withdraw 503'] }); } finally { console.error = orig; }
    expect(lines.map((l) => JSON.parse(l))).toEqual([{ evt: 'wallet-auto-error', stage: 'reward_ready', code: 'http_400' }, { evt: 'wallet-auto-error', stage: 'withdraw', code: 'http_503' }]);
    expect(lines.join('')).not.toContain('HPEXAMPLE001');
  });
});
