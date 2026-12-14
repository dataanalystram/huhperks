/**
 * Challenge rules (design-2, P8): one pure engine for the counter (Worker), the nightly pass, the customer card,
 * the setup previews and the practice area. Ported in meaning from the prototype's ProgramRules.apply('challenge');
 * the wording is HuhPerks' own.
 *
 * Days are shop-local calendar days (the shop's IANA time zone, never the server's), numbered from 1970-01-01, so
 * "a day" never depends on where the code runs. Closed weekdays and rest days count as days: a 30-day challenge ends
 * 30 days after the first check-in.
 *
 *  - check-in: starts a challenge when none is open; one check-in counts per day; the day counts `countAfterMinutes`
 *    after the scan (a time comparison, no job); a closed day refuses check-ins.
 *  - advancing (before any check-in and in the nightly pass): every finished open day without a check-in uses a rest
 *    day if the whole-challenge allowance AND this challenge-week's allowance both have one left (the week budget
 *    resets every 7 days from the start); otherwise the streak ends.
 *  - ready: once the last day is covered. Claim redeems once, after the last check-in counts.
 */
import type { ChallengeConfig } from './schemas/programs';
import { zoneParts } from './tz';

const DAY_MS = 86400_000;

export type RunStatus = 'active' | 'ready' | 'broken' | 'redeemed';
export interface ChallengeRun {
  days: number;
  startDay: number;
  coveredTo: number;
  checkinDay: number | null;
  countsAt: number | null;
  restUsed: number;
  weekRestUsed: number;
  restWeek: number;
  status: RunStatus;
  endedDay: number | null;
}
export type RuleCfg = Pick<ChallengeConfig, 'days' | 'countAfterMinutes' | 'restPerWeek' | 'restTotal' | 'closedWeekdays'>;

/** Shop-local day number of an instant. */
export function localDay(tz: string, ms: number): number {
  const p = zoneParts(tz, ms);
  return Math.round(Date.UTC(p.year, p.month - 1, p.day) / DAY_MS);
}
/** Monday = 0 … Sunday = 6 for a local day number (1970-01-01 was a Thursday). */
export const weekdayOf = (day: number) => (((day + 3) % 7) + 7) % 7;
/** ISO date (YYYY-MM-DD) of a local day number: absolute, never "today"/"tomorrow". */
export const isoDay = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);
export const isClosed = (cfg: Pick<RuleCfg, 'closedWeekdays'>, day: number) => cfg.closedWeekdays.includes(weekdayOf(day));

export function newRun(cfg: RuleCfg, today: number): ChallengeRun {
  return { days: cfg.days, startDay: today, coveredTo: today - 1, checkinDay: null, countsAt: null, restUsed: 0, weekRestUsed: 0, restWeek: 0, status: 'active', endedDay: null };
}

const done = (r: ChallengeRun) => r.coveredTo - r.startDay + 1;
function markReady(r: ChallengeRun) {
  if (r.status === 'active' && done(r) >= r.days) r.status = 'ready';
}
/** Rest days this challenge-week still allows for `day` (the week budget resets every 7 days from the start). */
function weekRestLeft(r: ChallengeRun, cfg: RuleCfg, day: number) {
  const wk = Math.floor((day - r.startDay) / 7);
  return cfg.restPerWeek - (wk === r.restWeek ? r.weekRestUsed : 0);
}
/** True when a missed `day` would be covered by a rest day. */
export function restAvailable(r: ChallengeRun, cfg: RuleCfg, day: number) {
  return r.restUsed < cfg.restTotal && weekRestLeft(r, cfg, day) > 0;
}

/**
 * Settle every finished day before `today`: closed days and the check-in day are covered, a missed open day uses a
 * rest day or ends the streak. Returns the days that became rest days (for messages and tests). Mutates `r`.
 */
export function advance(r: ChallengeRun, cfg: RuleCfg, today: number): { rested: number[]; broke: number | null } {
  const rested: number[] = [];
  for (let d = r.coveredTo + 1; d < today && r.status === 'active'; d++) {
    if (isClosed(cfg, d) || d === r.checkinDay) {
      r.coveredTo = d;
    } else if (restAvailable(r, cfg, d)) {
      const wk = Math.floor((d - r.startDay) / 7);
      if (wk !== r.restWeek) { r.restWeek = wk; r.weekRestUsed = 0; }
      r.restUsed++;
      r.weekRestUsed++;
      r.coveredTo = d;
      rested.push(d);
    } else {
      r.status = 'broken';
      r.endedDay = d;
      return { rested, broke: d };
    }
    markReady(r);
  }
  return { rested, broke: null };
}

export type CheckInOutcome = 'started' | 'counted' | 'pending' | 'already' | 'closed' | 'ready';
/**
 * A check-in at the counter. `run` is the member's open run (or a finished one, or null). Returns the run to store
 * (a new object when a challenge starts) and what happened. Never mutates the input.
 */
export function checkIn(run: ChallengeRun | null, cfg: RuleCfg, now: number, tz: string): { run: ChallengeRun | null; outcome: CheckInOutcome; restarted: boolean } {
  const today = localDay(tz, now);
  let r = run ? { ...run } : null;
  if (r && r.status === 'active') advance(r, cfg, today);
  if (isClosed(cfg, today)) return { run: r, outcome: 'closed', restarted: false };
  if (r && r.status === 'ready') return { run: r, outcome: 'ready', restarted: false };
  let started = false;
  const restarted = !!r && (r.status === 'broken' || r.status === 'redeemed');
  if (!r || r.status !== 'active') { r = newRun(cfg, today); started = true; }
  if (r.checkinDay === today) return { run: r, outcome: 'already', restarted: false };
  r.checkinDay = today;
  r.countsAt = now + cfg.countAfterMinutes * 60_000;
  r.coveredTo = today;
  markReady(r);
  return { run: r, outcome: started ? 'started' : cfg.countAfterMinutes ? 'pending' : 'counted', restarted };
}

/** Claim the reward once the last day is covered and its check-in counts. */
export function claim(run: ChallengeRun | null, now: number): { run: ChallengeRun | null; ok: boolean; reason?: 'not_ready' | 'counts_later' } {
  if (!run || run.status !== 'ready') return { run, ok: false, reason: 'not_ready' };
  if (run.countsAt != null && now < run.countsAt) return { run, ok: false, reason: 'counts_later' };
  return { run: { ...run, status: 'redeemed' }, ok: true };
}

export type ViewStatus = 'none' | 'active' | 'pending' | 'ready' | 'broken' | 'redeemed' | 'closed';
export interface ChallengeView {
  status: ViewStatus;
  /** Day of the challenge today (1-based, clamped to days) and days covered so far. */
  day: number;
  done: number;
  days: number;
  toGo: number;
  todayDone: boolean;
  countsAt: number | null;
  restLeft: number;
  /** A miss today would end the streak (the evening reminder goes only to these). */
  endsTonight: boolean;
  startDay: number | null;
  /** ISO date of the last day (absolute). */
  lastDay: string | null;
}

/** What the card, the counter and the reminder show for a run right now (does not mutate). */
export function viewOf(run: ChallengeRun | null, cfg: RuleCfg, now: number, tz: string): ChallengeView {
  const today = localDay(tz, now);
  const days = run?.days ?? cfg.days;
  const closed = isClosed(cfg, today);
  if (!run) return { status: closed ? 'closed' : 'none', day: 0, done: 0, days, toGo: days, todayDone: false, countsAt: null, restLeft: cfg.restTotal, endsTonight: false, startDay: null, lastDay: null };
  const r = { ...run };
  if (r.status === 'active') advance(r, cfg, today);
  const d = Math.max(0, Math.min(r.days, done(r)));
  const todayDone = r.checkinDay === today;
  const pending = todayDone && r.countsAt != null && now < r.countsAt;
  let status: ViewStatus = r.status;
  if (r.status === 'active') status = pending ? 'pending' : closed ? 'closed' : 'active';
  if (r.status === 'ready' && pending) status = 'pending';
  const endsTonight = r.status === 'active' && !closed && !todayDone && !restAvailable(r, cfg, today);
  return {
    status, day: Math.max(1, Math.min(r.days, today - r.startDay + 1)), done: d, days: r.days, toGo: r.days - d, todayDone,
    countsAt: todayDone ? r.countsAt : null, restLeft: cfg.restTotal - r.restUsed, endsTonight, startDay: r.startDay, lastDay: isoDay(r.startDay + r.days - 1),
  };
}

/** Local clock time ("7:05 pm") of an instant in the shop zone, en-IE style. */
export function clockIn(tz: string, ms: number): string {
  return new Intl.DateTimeFormat('en-IE', { timeZone: tz, hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(ms)).replace(/\s?([ap])\.?m\.?/i, ' $1m').toLowerCase();
}

// ------------------------------------------------------------------------------------------------ previews

/** Every preview shows a sample member on day 12 (or the day before the last for short challenges). */
export const SAMPLE_DAY = 12;
export const sampleDone = (days: number) => Math.max(1, Math.min(SAMPLE_DAY, days - 1));
/** The sample scan time on the preview: 06:05 shop time, so "counts at" reads like a real morning. */
export const SAMPLE_SCAN = { hour: 6, minute: 5 };
export function sampleCountsAt(minutes: number): string {
  const t = SAMPLE_SCAN.hour * 60 + SAMPLE_SCAN.minute + minutes;
  const h = Math.floor(t / 60) % 24, m = t % 60;
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

/** Plain-words summary of the closed weekdays ("Open every day." / "Closed on Sunday."). */
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
export function closedSummary(closed: readonly number[]): string {
  if (!closed.length) return 'Open every day.';
  const names = [...closed].sort((a, b) => a - b).map((d) => WEEKDAYS[d]!);
  return `Closed on ${names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`}.`;
}

/** True when an evening reminder at `hour` would fall inside the shop's quiet hours (then it is not offered). */
export function hourInQuiet(hour: number, q: { quietFrom: number; quietUntil: number }): boolean {
  if (q.quietFrom === q.quietUntil) return false;
  return q.quietFrom > q.quietUntil ? hour >= q.quietFrom || hour < q.quietUntil : hour >= q.quietFrom && hour < q.quietUntil;
}
/** The evening reminder on the lock screen; {days} is the streak so far (filled from the card's own data). */
export const STREAK_REMINDER = 'Your {days}-day streak ends tonight. Come in before closing to keep it.';
export const streakReminder = (days: number) => STREAK_REMINDER.replace('{days}', String(days));
export function hourLabel(h: number): string {
  return `${((h + 11) % 12) + 1} ${h < 12 ? 'am' : 'pm'}`;
}
