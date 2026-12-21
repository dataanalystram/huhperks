import { describe, expect, it } from 'vitest';
import { advance, checkIn, claim, closedSummary, hourInQuiet, isoDay, localDay, newRun, restAvailable, sampleCountsAt, sampleDone, viewOf, weekdayOf, type ChallengeRun, type RuleCfg } from '../../src/shared/challenge';
import { CHALLENGE, challengeConfig, defaultKindConfig, parseKindConfig, PROGRAM_KINDS, stampsRequiredFor } from '../../src/shared/schemas/programs';
import { KIND_META, KIND_ORDER, PARTS, partValue, passModel } from '../../src/shared/card-model';

const TZ = 'Europe/Dublin';
// 2026-12-14 is a Monday. 10:00 Dublin (UTC+0 in winter).
const MON = Date.UTC(2026, 11, 14, 10, 0);
const H = 3600_000, D = 86400_000;
const cfg = (o: Partial<RuleCfg> = {}): RuleCfg => ({ days: 30, countAfterMinutes: 60, restPerWeek: 1, restTotal: 3, closedWeekdays: [], ...o });

describe('challenge schema', () => {
  it('is a kind, second in the picker, with defaults from CHALLENGE', () => {
    expect(PROGRAM_KINDS).toContain('challenge');
    expect(KIND_ORDER[1]).toBe('challenge');
    expect(KIND_META.challenge.name).toBe('Challenge');
    const c = defaultKindConfig('challenge');
    expect(c).toMatchObject({ days: 30, countAfterMinutes: 60, restPerWeek: 1, restTotal: 3, closedWeekdays: [], reminderHour: 19, layout: 'count', lastDayLink: null });
    expect(PARTS.challenge).toEqual(['kind', 'length', 'reward', 'link', 'timer', 'rest', 'closed', 'reminder', 'layout', 'colours', 'background', 'stamp', 'name']);
    expect(stampsRequiredFor('challenge', { ...c, days: 42 })).toBe(20);
  });
  it('validates ranges, the rest allowance, closed days and the link', () => {
    expect(challengeConfig.safeParse({ days: 6 }).success).toBe(false);
    expect(challengeConfig.safeParse({ days: CHALLENGE.days.max + 1 }).success).toBe(false);
    expect(challengeConfig.safeParse({ days: 7, restTotal: 7 }).success).toBe(false); // must be fewer than days
    expect(challengeConfig.safeParse({ restTotal: 11 }).success).toBe(false);
    expect(challengeConfig.safeParse({ restPerWeek: 3 }).success).toBe(false);
    expect(challengeConfig.safeParse({ countAfterMinutes: 20 }).success).toBe(false);
    expect(challengeConfig.safeParse({ reminderHour: 21 }).success).toBe(true);
    expect(challengeConfig.safeParse({ reminderHour: 22 }).success).toBe(false);
    expect(challengeConfig.safeParse({ reminderHour: null }).success).toBe(true);
    expect(challengeConfig.safeParse({ closedWeekdays: [0, 1, 2, 3, 4, 5, 6] }).success).toBe(false);
    expect(challengeConfig.parse({ closedWeekdays: [6, 6, 0] }).closedWeekdays).toEqual([0, 6]);
    expect(challengeConfig.safeParse({ lastDayLink: { label: 'Book', url: 'http://x.test' } }).success).toBe(false);
    expect(challengeConfig.safeParse({ lastDayLink: { label: 'Book', url: 'javascript:alert(1)' } }).success).toBe(false);
    expect(challengeConfig.parse({ lastDayLink: { label: ' Book  again ', url: 'https://x.test/b' } }).lastDayLink).toEqual({ label: 'Book again', url: 'https://x.test/b' });
    expect(parseKindConfig('challenge', { reward: '<b>x</b>' }).ok).toBe(false);
  });
  it('tile values and the pass show the sample member on day 12', () => {
    const c = defaultKindConfig('challenge');
    expect(partValue('timer', 'challenge', c, { name: 'X' })).toBe('After an hour');
    expect(partValue('rest', 'challenge', c, { name: 'X' })).toBe('1 a week, 3 in all');
    expect(partValue('closed', 'challenge', { ...c, closedWeekdays: [6] }, { name: 'X' })).toBe('Closed on Sunday');
    const m = passModel('challenge', c, { shopName: 'Flat Out', member: 'Lena M.' });
    expect(m.headValue).toBe('12/30');
    expect(m.fields.map((f) => f.value)).toContain('Counts at 7:05 am');
    expect(passModel('challenge', { ...c, days: 7 }, { shopName: 'F', member: 'L' }).headValue).toBe('6/7');
  });
});

describe('challenge days', () => {
  it('numbers local days in the shop zone and names weekdays Monday = 0', () => {
    const d = localDay(TZ, MON);
    expect(isoDay(d)).toBe('2026-12-14');
    expect(weekdayOf(d)).toBe(0);
    // 23:30 UTC on a summer day is already tomorrow in Dublin (UTC+1)
    expect(isoDay(localDay(TZ, Date.UTC(2026, 6, 1, 23, 30)))).toBe('2026-07-02');
    expect(isoDay(localDay('America/New_York', Date.UTC(2026, 6, 2, 2, 0)))).toBe('2026-07-01');
  });
  it('words', () => {
    expect(closedSummary([])).toBe('Open every day.');
    expect(closedSummary([6])).toBe('Closed on Sunday.');
    expect(closedSummary([6, 0, 2])).toBe('Closed on Monday, Wednesday and Sunday.');
    expect(sampleCountsAt(60)).toBe('7:05 am');
    expect(sampleCountsAt(0)).toBe('6:05 am');
    expect(sampleCountsAt(30)).toBe('6:35 am');
    expect(sampleDone(30)).toBe(12);
    expect(sampleDone(7)).toBe(6);
    expect(hourInQuiet(21, { quietFrom: 21, quietUntil: 9 })).toBe(true);
    expect(hourInQuiet(20, { quietFrom: 21, quietUntil: 9 })).toBe(false);
    expect(hourInQuiet(19, { quietFrom: 18, quietUntil: 22 })).toBe(true);
    expect(hourInQuiet(19, { quietFrom: 0, quietUntil: 0 })).toBe(false);
  });
});

describe('challenge rules', () => {
  it('first check-in starts the run; the day counts after the wait; one check-in per day', () => {
    const a = checkIn(null, cfg(), MON, TZ);
    expect(a.outcome).toBe('started');
    expect(a.run).toMatchObject({ startDay: localDay(TZ, MON), status: 'active', checkinDay: localDay(TZ, MON), countsAt: MON + H });
    expect(viewOf(a.run, cfg(), MON + 10 * 60_000, TZ)).toMatchObject({ status: 'pending', day: 1, done: 1, toGo: 29, todayDone: true });
    expect(viewOf(a.run, cfg(), MON + 2 * H, TZ).status).toBe('active');
    expect(checkIn(a.run, cfg(), MON + 3 * H, TZ).outcome).toBe('already');
    const b = checkIn(a.run, cfg(), MON + D, TZ);
    expect(b.outcome).toBe('pending');
    expect(checkIn(b.run, cfg({ countAfterMinutes: 0 }), MON + 2 * D, TZ).outcome).toBe('counted');
  });
  it('does not mutate the stored run', () => {
    const a = checkIn(null, cfg(), MON, TZ).run!;
    const copy = structuredClone(a);
    checkIn(a, cfg(), MON + 5 * D, TZ);
    viewOf(a, cfg(), MON + 9 * D, TZ);
    expect(a).toEqual(copy);
  });
  it('a missed day uses a rest day; the weekly allowance resets every 7 days from the start', () => {
    let r = checkIn(null, cfg({ restTotal: 3 }), MON, TZ).run!; // day 1
    r = checkIn(r, cfg(), MON + 2 * D, TZ).run!; // missed day 2 -> rest (week 0)
    expect(r).toMatchObject({ restUsed: 1, weekRestUsed: 1, status: 'active' });
    // missing day 4 in the same week: no weekly rest left -> the streak ends, the check-in starts again
    const x = checkIn(r, cfg(), MON + 4 * D, TZ);
    expect(x.restarted).toBe(true);
    expect(x.outcome).toBe('started');
    expect(x.run!.startDay).toBe(localDay(TZ, MON + 4 * D));
    // week 1 (day 8+) has a fresh weekly rest
    let y = r;
    for (let i = 3; i <= 7; i++) y = checkIn(y, cfg(), MON + (i - 1) * D, TZ).run!;
    y = checkIn(y, cfg(), MON + 8 * D, TZ).run!; // day 8 missed -> rest in week 1
    expect(y).toMatchObject({ restUsed: 2, restWeek: 1, weekRestUsed: 1, status: 'active' });
  });
  it('two a week, but never more than the whole-challenge total', () => {
    const c = cfg({ restPerWeek: 2, restTotal: 2 });
    let r = checkIn(null, c, MON, TZ).run!;
    r = checkIn(r, c, MON + 3 * D, TZ).run!; // days 2 and 3 missed -> two rests
    expect(r).toMatchObject({ restUsed: 2, status: 'active' });
    expect(restAvailable(r, c, localDay(TZ, MON + 10 * D))).toBe(false);
    const after = { ...r };
    expect(advance(after, c, localDay(TZ, MON + 5 * D)).broke).toBe(localDay(TZ, MON + 4 * D));
    expect(after.status).toBe('broken');
  });
  it('closed weekdays never break a streak and refuse check-ins', () => {
    const c = cfg({ closedWeekdays: [1, 2], restTotal: 1 }); // closed Tue + Wed
    let r = checkIn(null, c, MON, TZ).run!;
    expect(checkIn(r, c, MON + D, TZ).outcome).toBe('closed');
    expect(viewOf(r, c, MON + D, TZ).status).toBe('closed'); // Tuesday
    r = checkIn(r, c, MON + 3 * D, TZ).run!; // Thursday: Tue/Wed covered by closed days, no rest used
    expect(r).toMatchObject({ restUsed: 0, status: 'active', coveredTo: localDay(TZ, MON + 3 * D) });
    expect(viewOf(r, c, MON + 8 * D, TZ).status).toBe('broken'); // Fri, Sat, Sun and Mon missed with one rest day
  });
  it('the last day makes it ready; claim waits for the count and redeems once', () => {
    const c = cfg({ days: 7, countAfterMinutes: 30 });
    let r: ChallengeRun | null = null;
    for (let i = 0; i < 7; i++) r = checkIn(r, c, MON + i * D, TZ).run;
    expect(r!.status).toBe('ready');
    expect(viewOf(r, c, MON + 6 * D + 10 * 60_000, TZ)).toMatchObject({ status: 'pending', done: 7, toGo: 0 });
    expect(claim(r, MON + 6 * D + 10 * 60_000)).toMatchObject({ ok: false, reason: 'counts_later' });
    const k = claim(r, MON + 6 * D + H);
    expect(k.ok).toBe(true);
    expect(k.run!.status).toBe('redeemed');
    expect(claim(k.run, MON + 7 * D).ok).toBe(false);
    expect(checkIn(r, c, MON + 7 * D, TZ).outcome).toBe('ready'); // claim first
    const next = checkIn(k.run, c, MON + 8 * D, TZ);
    expect(next).toMatchObject({ outcome: 'started', restarted: true });
  });
  it('a started challenge keeps its length when the card changes', () => {
    const r = checkIn(null, cfg({ days: 14 }), MON, TZ).run!;
    expect(viewOf(r, cfg({ days: 30 }), MON, TZ).days).toBe(14);
    expect(viewOf(r, cfg(), MON, TZ).lastDay).toBe('2026-12-27');
  });
  it('endsTonight only when a miss today would end the streak', () => {
    const c = cfg({ restTotal: 1 });
    let r = checkIn(null, c, MON, TZ).run!;
    expect(viewOf(r, c, MON + D, TZ).endsTonight).toBe(false); // one rest left
    r = checkIn(r, c, MON + 2 * D, TZ).run!; // day 2 became the rest
    expect(viewOf(r, c, MON + 3 * D, TZ).endsTonight).toBe(true);
    expect(viewOf(r, c, MON + 2 * D, TZ).endsTonight).toBe(false); // already in today
    expect(viewOf(newRun(c, 1), c, MON, TZ).status).toBe('broken');
  });
});
