// design-2 (P8/P11/P12): Challenge cards end to end on the real Worker + D1 (migration 0014).
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { joinedCustomer, ownerWithShop, staffFor } from './client';
import { TEMPLATES } from '../../src/shared/program';
import { recordCheckIn, claimChallenge, challengeState, settleRuns, reminderCandidates, latestRun } from '../../src/worker/services/challenge';
import { runChallengeJobs } from '../../src/worker/services/challenge-jobs';

const program = { ...TEMPLATES.cafe.defaults, shopName: 'Synthetic Streak Cafe', stampsRequired: 8 };
const D = 86400_000;

async function challengeShop(config: Record<string, unknown> = {}) {
  const o = await ownerWithShop('Synthetic Streak Cafe');
  const r = await o.c.put(`/api/t/${o.tid}/program`, { program, v2: { kind: 'challenge', config: { days: 7, countAfterMinutes: 0, restTotal: 1, ...config }, design: { cardColor: '#1b2a41', stampColor: '#B8F000', pattern: 'grid' } } });
  expect(r.status, r.text).toBe(200);
  const j = await joinedCustomer(o.joinCode);
  const l = await o.c.post(`/api/t/${o.tid}/lookup`, { code: j.code });
  return { o, j, memberId: l.json.member.id as string, lookup: l.json.member };
}

describe('Challenge kind (migration 0014)', () => {
  it('migration: the kind columns accept challenge and keep every earlier kind', async () => {
    const cols = await env.DB.prepare(`SELECT sql FROM sqlite_master WHERE name IN ('programs', 'program_revisions')`).all<{ sql: string }>();
    for (const c of cols.results) {
      expect(c.sql).toContain("'challenge'");
      for (const k of ['stamps', 'spin', 'points', 'levels', 'prepaid', 'membership', 'visit_pack', 'coupon']) expect(c.sql).toContain(`'${k}'`);
    }
    const v = await env.DB.prepare(`SELECT value FROM schema_meta WHERE key = 'schema_version'`).first<{ value: string }>();
    expect(Number(v!.value)).toBeGreaterThanOrEqual(14);
  });

  it('saves a Challenge card; the reminder must sit outside quiet hours', async () => {
    const { o, lookup } = await challengeShop();
    expect(lookup.challenge).toMatchObject({ status: expect.stringMatching(/none|closed/), days: 7, layout: 'count' });
    const bad = await o.c.put(`/api/t/${o.tid}/program`, { program, v2: { kind: 'challenge', config: { reminderHour: 20 }, design: {} } });
    expect(bad.status).toBe(200); // 8 pm is outside the default 21:00-09:00 quiet hours
    const late = { program, v2: { kind: 'challenge', config: { reminderHour: 21 }, design: {} } };
    expect((await o.c.put(`/api/t/${o.tid}/program`, late)).status).toBe(400); // blocked by the default quiet window
    expect((await o.c.put(`/api/t/${o.tid}/settings/messaging`, { value: { quietFrom: 22, quietUntil: 9 } })).status).toBe(200);
    expect((await o.c.put(`/api/t/${o.tid}/program`, late)).status).toBe(200); // same time, permissible shop settings

    expect((await o.c.put(`/api/t/${o.tid}/settings/messaging`, { value: { quietFrom: 19, quietUntil: 9 } })).status).toBe(200);
    const q = await o.c.put(`/api/t/${o.tid}/program`, { program, v2: { kind: 'challenge', config: { reminderHour: 20 }, design: {} } });
    expect(q.status).toBe(400);
    expect(q.json.error.fields[0].field).toBe('config.reminderHour');
    expect((await o.c.put(`/api/t/${o.tid}/program`, { program, v2: { kind: 'challenge', config: { reminderHour: null }, design: {} } })).status).toBe(200);
  });

  it('counter check-in: once a day, idempotent, staff may check in, a foreign shop gets 404', async () => {
    const { o, memberId } = await challengeShop();
    const a = await o.c.post(`/api/t/${o.tid}/members/${memberId}/checkin`);
    expect(a.status, a.text).toBe(201);
    expect(a.json).toMatchObject({ outcome: 'started', challenge: { status: 'active', done: 1, days: 7, todayDone: true } });
    const b = await o.c.post(`/api/t/${o.tid}/members/${memberId}/checkin`);
    expect(b.status).toBe(200);
    expect(b.json.outcome).toBe('already');
    const n = await env.DB.prepare(`SELECT COUNT(*) AS n FROM challenge_checkins WHERE member_id = ?`).bind(memberId).first<{ n: number }>();
    expect(n!.n).toBe(1);
    const { s } = await staffFor(o);
    expect((await s.post(`/api/t/${o.tid}/members/${memberId}/checkin`)).json.outcome).toBe('already');
    const other = await ownerWithShop('Other Synthetic Shop');
    expect((await other.c.post(`/api/t/${other.tid}/members/${memberId}/checkin`)).status).toBe(404);
    expect((await other.c.post(`/api/t/${o.tid}/members/${memberId}/checkin`)).status).toBe(404);
    // the pass re-syncs through the outbox
    const ob = await env.DB.prepare(`SELECT COUNT(*) AS n FROM outbox WHERE member_id = ?`).bind(memberId).first<{ n: number }>();
    expect(ob!.n).toBeGreaterThan(0);
    // check-ins are append-only
    await expect(env.DB.prepare(`UPDATE challenge_checkins SET day = 0 WHERE member_id = ?`).bind(memberId).run()).rejects.toThrow(/append-only/);
  });

  it('changing the shop length does not rewrite a member’s existing run', async () => {
    const { o, memberId } = await challengeShop({ days: 7 });
    const first = await o.c.post(`/api/t/${o.tid}/members/${memberId}/checkin`);
    expect(first.json.challenge).toMatchObject({ day: 1, days: 7 });
    const update = await o.c.put(`/api/t/${o.tid}/program`, { program,
      v2: { kind: 'challenge', config: { days: 42, countAfterMinutes: 0, restTotal: 1 }, design: {} } });
    expect(update.status).toBe(200);
    expect((await latestRun(env.DB, o.tid, memberId))?.days).toBe(7);
    expect(await challengeState(env.DB, o.tid, memberId)).toMatchObject({ days: 7, toGo: 6 });
  });

  it('a stamp card answers 409 NOT_A_CHALLENGE', async () => {
    const o = await ownerWithShop();
    const j = await joinedCustomer(o.joinCode);
    const l = await o.c.post(`/api/t/${o.tid}/lookup`, { code: j.code });
    expect(l.json.member.challenge).toBeNull();
    const r = await o.c.post(`/api/t/${o.tid}/members/${l.json.member.id}/checkin`);
    expect(r.status).toBe(409);
    expect(r.json.error.code).toBe('NOT_A_CHALLENGE');
  });

  it('seven days in a row: ready, claim once, then the next check-in starts again', async () => {
    const { o, memberId } = await challengeShop();
    const t0 = Date.UTC(2026, 11, 14, 11, 0); // Monday, 11:00 shop time (tenant zone defaults to the shop's own)
    for (let i = 0; i < 7; i++) await recordCheckIn(env.DB, { tenantId: o.tid, memberId, actorUserId: null, now: t0 + i * D });
    const run = await latestRun(env.DB, o.tid, memberId);
    expect(run!.status).toBe('ready');
    const claimed = await claimChallenge(env.DB, { tenantId: o.tid, memberId, actorUserId: null, now: t0 + 6 * D + 3600_000 });
    expect(claimed.status).toBe('redeemed');
    await expect(claimChallenge(env.DB, { tenantId: o.tid, memberId, actorUserId: null, now: t0 + 6 * D + 7200_000 })).rejects.toThrow(/not finished/);
    const led = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ledger_events WHERE member_id = ? AND kind = 'redeem' AND ref LIKE 'challenge:%'`).bind(memberId).first<{ n: number }>();
    expect(led!.n).toBe(1);
    const next = await recordCheckIn(env.DB, { tenantId: o.tid, memberId, actorUserId: null, now: t0 + 8 * D });
    expect(next).toMatchObject({ outcome: 'started', restarted: true });
    const runs = await env.DB.prepare(`SELECT status FROM challenge_runs WHERE member_id = ? ORDER BY created_at`).bind(memberId).all<{ status: string }>();
    expect(runs.results.map((r) => r.status)).toEqual(['redeemed', 'active']);
  });

  it('keeps the completion link private until the last check-in counts, then shows it after collection', async () => {
    const link = { label: 'Completion guide', url: 'https://example.com/complete' };
    const { o, j, memberId } = await challengeShop({ countAfterMinutes: 60, lastDayLink: link });
    const readCard = () => j.cust.post('/api/public/card', { cardToken: j.token });
    const open = await j.cust.get(`/api/public/join/${o.joinCode}`);
    expect(open.status).toBe(200);
    expect(open.text).not.toContain(link.url);
    expect((await readCard()).text).not.toContain(link.url);
    const start = Date.now() - 9 * D;
    const t0 = Date.UTC(new Date(start).getUTCFullYear(), new Date(start).getUTCMonth(), new Date(start).getUTCDate(), 11);
    for (let i = 0; i < 6; i++) await recordCheckIn(env.DB, { tenantId: o.tid, memberId, actorUserId: null, now: t0 + i * D });
    expect(await challengeState(env.DB, o.tid, memberId, t0 + 5 * D + 3600_000)).toMatchObject({ day: 6, status: 'active', lastDayLink: null, countsAtText: null });
    const last = t0 + 6 * D;
    await recordCheckIn(env.DB, { tenantId: o.tid, memberId, actorUserId: null, now: last });
    expect(await challengeState(env.DB, o.tid, memberId, last + 3599_999)).toMatchObject({ day: 7, status: 'pending', lastDayLink: null });
    expect(await challengeState(env.DB, o.tid, memberId, last + 3600_000)).toMatchObject({ status: 'ready', lastDayLink: link });
    const complete = await readCard();
    expect(complete.status).toBe(200);
    expect(complete.json.program.config).not.toHaveProperty('lastDayLink');
    expect(complete.json.card.challenge).toMatchObject({ status: 'ready', lastDayLink: link });
    await claimChallenge(env.DB, { tenantId: o.tid, memberId, actorUserId: null, now: last + 3600_000 });
    expect((await readCard()).json.card.challenge).toMatchObject({ status: 'redeemed', lastDayLink: link });
  });

  it('the 14-day gym setup credits 10 visits, two rest days and two closures without giving two rewards', async () => {
    const link = { label: 'Guest pass details', url: 'https://example.com/guest-pass' };
    const { o, memberId } = await challengeShop({ days: 14, countAfterMinutes: 15, restPerWeek: 1, restTotal: 2,
      closedWeekdays: [6], reminderHour: null, reward: 'One free guest pass', lastDayLink: link, layout: 'weeks' });
    const check = (now: number) => recordCheckIn(env.DB, { tenantId: o.tid, memberId, actorUserId: null, now });
    const state = (now: number) => challengeState(env.DB, o.tid, memberId, now);
    const start = Date.UTC(2026, 11, 14, 11); // Monday, Dublin
    const first = await check(start);
    expect(first.state).toMatchObject({ day: 1, status: 'pending', lastDay: '2026-12-27' });
    expect(await state(start + 14 * 60_000)).toMatchObject({ status: 'pending' });
    expect(await state(start + 15 * 60_000)).toMatchObject({ status: 'active', todayDone: true, countsAtText: null });
    expect((await check(start + 30 * 60_000)).outcome).toBe('already');
    // Miss Wed in week 1 and Thu in week 2. Sundays are closed.
    for (const n of [1, 3, 4, 5, 7, 8, 9, 11, 12]) await check(start + n * D);
    expect((await check(start + 13 * D)).outcome).toBe('closed');
    expect(await state(start + 13 * D)).toMatchObject({ day: 14, status: 'closed', restLeft: 0, lastDayLink: null });
    await settleRuns(env.DB, start + 14 * D);
    expect(await state(start + 14 * D)).toMatchObject({ status: 'ready', done: 14, lastDayLink: link });
    const checkins = await env.DB.prepare('SELECT COUNT(*) AS n FROM challenge_checkins WHERE member_id = ? AND tenant_id = ?').bind(memberId, o.tid).first<{ n: number }>();
    expect(checkins?.n).toBe(10);
    const give = () => claimChallenge(env.DB, { tenantId: o.tid, memberId, actorUserId: null, now: start + 14 * D });
    expect(await give()).toMatchObject({ status: 'redeemed', reward: 'One free guest pass', lastDayLink: link });
    await expect(give()).rejects.toThrow(/not finished/);
  });

  it('nightly pass: a missed day uses the rest day, the next miss ends the streak', async () => {
    const { o, memberId } = await challengeShop({ days: 14 });
    const t0 = Date.UTC(2026, 11, 14, 11, 0);
    await recordCheckIn(env.DB, { tenantId: o.tid, memberId, actorUserId: null, now: t0 });
    await settleRuns(env.DB, t0 + 2 * D); // day 2 finished without a check-in
    let run = await latestRun(env.DB, o.tid, memberId);
    expect(run).toMatchObject({ status: 'active', rest_used: 1 });
    await settleRuns(env.DB, t0 + 3 * D);
    run = await latestRun(env.DB, o.tid, memberId);
    expect(run!.status).toBe('broken');
    expect(run!.ended_day).toBe(run!.start_day + 2); // day 3 was the miss with no rest left
  });

  it('evening reminder: only to cards whose streak ends tonight, at the reminder hour, once a day', async () => {
    const { o, memberId } = await challengeShop({ days: 14, restTotal: 1, reminderHour: 19 });
    await env.DB.prepare(`UPDATE customers SET consent_at = 1, marketing_consent_at = 1 WHERE id = (SELECT customer_id FROM members WHERE id = ?)`).bind(memberId).run();
    const t0 = Date.UTC(2026, 11, 14, 11, 0);
    await recordCheckIn(env.DB, { tenantId: o.tid, memberId, actorUserId: null, now: t0 });
    // day 2 at 19:00: one rest day left, so a miss would not end it -> no reminder
    expect((await reminderCandidates(env.DB, Date.UTC(2026, 11, 15, 19, 5))).filter((x) => x.row.member_id === memberId)).toHaveLength(0);
    await settleRuns(env.DB, t0 + 2 * D); // day 2 used the rest day
    // day 3 at 18:00: wrong hour; at 19:00: due
    expect((await reminderCandidates(env.DB, Date.UTC(2026, 11, 16, 18, 5))).filter((x) => x.row.member_id === memberId)).toHaveLength(0);
    const due = (await reminderCandidates(env.DB, Date.UTC(2026, 11, 16, 19, 5))).filter((x) => x.row.member_id === memberId);
    expect(due).toHaveLength(1);
    expect(due[0]!.state.endsTonight).toBe(true);
    const rep = await runChallengeJobs(env.DB, null, Date.UTC(2026, 11, 16, 19, 5));
    expect(rep.reminders.due).toBeGreaterThanOrEqual(1);
    expect((await reminderCandidates(env.DB, Date.UTC(2026, 11, 16, 19, 30))).filter((x) => x.row.member_id === memberId)).toHaveLength(0); // once a day
  });
});
