// design-3: the /members challenge field (Counter "Day n / N" chip) and Numbers custom ranges (GET /numbers?from=&to=),
// on the real Worker + D1. Ports the intent of Ram's check_numbers_reconciliation: the numbers must add up — undone
// visits are out, a retried checkout counts once, the buckets sum to the totals, the previous period lines up.
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { idem, joinedCustomer, ownerWithShop } from './client';
import { TEMPLATES } from '../../src/shared/program';
import { shiftDay } from '../../src/shared/report';

const DAY = 86_400_000;
const program = { ...TEMPLATES.cafe.defaults, shopName: 'Synthetic Numbers Cafe', stampsRequired: 8 };
let refN = 0;
const ref = () => `chk-d3-${Date.now().toString(36)}-${++refN}`;

async function member(o: Awaited<ReturnType<typeof ownerWithShop>>) {
  const j = await joinedCustomer(o.joinCode, { firstName: 'Synth', consent: true });
  const l = await o.c.post(`/api/t/${o.tid}/lookup`, { code: j.code });
  return l.json.member.id as string;
}
async function stamp(o: Awaited<ReturnType<typeof ownerWithShop>>, memberId: string, checkoutRef = ref()) {
  const r = await o.c.post(`/api/t/${o.tid}/visits`, { memberId, checkoutRef, stampAgain: true }, idem());
  expect([200, 201], r.text).toContain(r.status);
  return r.json;
}
/** Move every visit of a member back by n days (synthetic history for the previous period). */
async function backdate(tid: string, memberId: string, n: number) {
  await env.DB.prepare(`UPDATE visits SET created_at = created_at - ? WHERE tenant_id = ? AND member_id = ?`).bind(n * DAY, tid, memberId).run();
}

describe('design-3: /members challenge field', () => {
  it('a Challenge card lists each member with done / days; a stamp card lists none', async () => {
    const o = await ownerWithShop('Synthetic Streak Counter');
    const put = await o.c.put(`/api/t/${o.tid}/program`, { program, v2: { kind: 'challenge', config: { days: 7, countAfterMinutes: 0, restTotal: 1 }, design: {} } });
    expect(put.status, put.text).toBe(200);
    const id = await member(o);
    const before = await o.c.get(`/api/t/${o.tid}/members?status=everyone`);
    expect(before.status).toBe(200);
    const row = before.json.members.find((m: { id: string }) => m.id === id);
    expect(row.challenge).toMatchObject({ done: 0, days: 7 });
    expect(typeof row.challenge.status).toBe('string');
    const ci = await o.c.post(`/api/t/${o.tid}/members/${id}/checkin`);
    if (ci.status === 201) {
      const after = await o.c.get(`/api/t/${o.tid}/members?status=everyone`);
      expect(after.json.members.find((m: { id: string }) => m.id === id).challenge).toMatchObject({ done: 1, days: 7, status: 'active' });
    } else {
      expect(ci.json.error.code, ci.text).toBeTruthy(); // the synthetic shop may be closed today
    }

    const s = await ownerWithShop('Synthetic Stamp Counter');
    await member(s);
    const list = await s.c.get(`/api/t/${s.tid}/members?status=everyone`);
    for (const m of list.json.members) expect(m.challenge).toBeUndefined();
  });
});

describe('design-3: GET /numbers?from=&to= (custom reporting period)', () => {
  it('refuses invalid ranges: end before start, a future end, Feb 29 in a common year, unpadded days, one end only', async () => {
    const o = await ownerWithShop('Synthetic Range Cafe');
    const today = (await o.c.get(`/api/t/${o.tid}/numbers?days=7`)).json.report.range.today as string;
    for (const q of [`from=${today}&to=${shiftDay(today, -1)}`, `from=${today}&to=${shiftDay(today, 1)}`, 'from=2026-02-29&to=2026-03-01', 'from=2026-6-02&to=2026-06-03', `from=${today}`, `to=${today}`, 'from=&to=']) {
      const r = await o.c.get(`/api/t/${o.tid}/numbers?${q}`);
      expect(r.status, q).toBe(400);
      expect(r.json.error.code).toBe('VALIDATION_FAILED');
    }
    expect((await o.c.get(`/api/t/${o.tid}/numbers?days=14`)).status).toBe(400);
  });

  it('numbers reconcile: undone visits are out, a retried checkout counts once, buckets sum to totals, previous period lines up', async () => {
    const o = await ownerWithShop('Synthetic Ledger Cafe');
    const a = await member(o), b = await member(o), c = await member(o);
    // today: a twice, b once, a retried checkout (same ref) once, one visit undone
    await stamp(o, a);
    await stamp(o, a);
    const dupRef = ref();
    const first = await stamp(o, b, dupRef);
    const again = await o.c.post(`/api/t/${o.tid}/visits`, { memberId: b, checkoutRef: dupRef, stampAgain: true }, idem());
    expect(again.status, again.text).toBe(200);
    expect(again.json.duplicate).toBe(true);
    expect(again.json.visit.id).toBe(first.visit.id);
    const undone = await stamp(o, c);
    const rev = await o.c.post(`/api/t/${o.tid}/visits/${undone.visit.id}/reverse`, { reason: 'Voided checkout' });
    expect(rev.status, rev.text).toBe(200);

    const r7 = (await o.c.get(`/api/t/${o.tid}/numbers?days=7`)).json.report;
    const today = r7.range.today as string;
    expect(r7.visits).toBe(3); // a×2 + b×1; the retry and the undone visit are not counted
    expect(r7.active).toBe(2);
    expect(r7.buckets.reduce((n: number, x: { visits: number }) => n + x.visits, 0)).toBe(r7.visits);
    expect(r7.buckets.reduce((n: number, x: { previous: number }) => n + x.previous, 0)).toBe(r7.previousVisits);
    expect(r7.range).toMatchObject({ end: today, days: 7, partial: true });

    // the same day as a custom range gives the same totals
    const one = (await o.c.get(`/api/t/${o.tid}/numbers?from=${today}&to=${today}`)).json.report;
    expect(one).toMatchObject({ visits: 3, active: 2, range: { start: today, end: today, days: 1, partial: true, prev: shiftDay(today, -1), prevEnd: shiftDay(today, -1) } });

    // a fresh visit for c moved 10 days back lands in [today-19, today-10], the previous period of the 10-day range ending today
    await stamp(o, c);
    await backdate(o.tid, c, 10);
    const r10 = (await o.c.get(`/api/t/${o.tid}/numbers?from=${shiftDay(today, -9)}&to=${today}`)).json.report;
    expect(r10.range).toMatchObject({ days: 10, prev: shiftDay(today, -19), prevEnd: shiftDay(today, -10) });
    expect(r10.visits).toBe(3);
    expect(r10.previousVisits).toBe(1);
    expect(r10.buckets.reduce((n: number, x: { visits: number; previous: number }) => n + x.visits + x.previous, 0)).toBe(4);

    // a historical range is complete (not partial) and holds only its own days
    const hist = (await o.c.get(`/api/t/${o.tid}/numbers?from=${shiftDay(today, -12)}&to=${shiftDay(today, -8)}`)).json.report;
    expect(hist.range.partial).toBe(false);
    expect(hist.visits).toBe(1);
    expect(hist.active).toBe(1);

    // funnel: three cards saved today, each step no larger than the one before
    expect(one.funnel.saved).toBe(3);
    expect(one.funnel.firstVisit).toBeLessThanOrEqual(one.funnel.saved);
    expect(one.funnel.secondVisit).toBeLessThanOrEqual(one.funnel.firstVisit);
  });

  it('a foreign shop cannot read another shop\'s numbers', async () => {
    const o = await ownerWithShop('Synthetic Private Cafe');
    const x = await ownerWithShop('Synthetic Other Cafe');
    const r = await x.c.get(`/api/t/${o.tid}/numbers?days=7`);
    expect([403, 404]).toContain(r.status);
  });
});
