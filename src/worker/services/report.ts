/**
 * design-3: the Numbers report for a reporting period (Ram's hpOpsReport, chatgpt/dist merchant-operations.js), on
 * real data: staff-confirmed visits that were not undone, counted by the shop's local day. Ported test intents:
 * check_numbers_reconciliation (undone visits never count; buckets add up to the period total; the previous period
 * has the same length) and check_custom_reporting_period (inclusive days; historical ends are complete days).
 */
import { zoneParts, dayStartIn } from '../../shared/tz';
import { bucketStarts, shiftDay, dayDiff, type ReportRange } from '../../shared/report';
import { MEMBER_FROM } from './audience';
import { ApiError } from '../lib/errors';

const DAY = 86_400_000;
const MAX_REPORT_VISITS = 100_000;
/** Second-visit window (the prototype's default "30-day second visit"). */
export const RETURN_DAYS = 30;
/** A reward waiting at least this long counts as old in the Rewards waiting card. */
export const OLD_WAIT_DAYS = 14;

export function dayKeyIn(tz: string, ms: number): string {
  const p = zoneParts(tz, ms);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}
/** Earliest instant at the local date boundary. The noon offset can differ from midnight on a DST change. */
export function dayStartMs(tz: string, day: string): number {
  const utcNoon = Date.parse(`${day}T12:00:00Z`);
  const noonOffsetGuess = dayStartIn(tz, utcNoon);
  if (dayKeyIn(tz, noonOffsetGuess) === day && dayKeyIn(tz, noonOffsetGuess - 1) < day) return noonOffsetGuess;
  // Search for the first instant whose local day is at least this date. If the time zone skipped
  // a date entirely, adjacent date boundaries meet and that skipped date contains no visits.
  let lo = utcNoon - 2 * DAY;
  let hi = utcNoon + 2 * DAY;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (dayKeyIn(tz, mid) < day) lo = mid;
    else hi = mid;
  }
  return hi;
}

export interface PeriodReport {
  range: ReportRange & { today: string };
  visits: number; previousVisits: number; active: number; previousActive: number; returningInPeriod: number;
  weeks: { weekStart: number; visits: number; afterMessage: number }[];
  buckets: { day: string; visits: number; previous: number }[];
  secondVisit: { horizon: number; eligible: number; repeated: number; priorEligible: number; priorRepeated: number };
  rewardsWaiting: number; rewardsWaitingOld: number;
  funnel: { saved: number; firstVisit: number; secondVisit: number };
}

export async function periodReport(db: D1Database, t: string, tz: string, r: ReportRange, today: string, now: number): Promise<PeriodReport> {
  const fromMs = dayStartMs(tz, r.prev);
  const periodEndMs = dayStartMs(tz, shiftDay(r.end, 1));
  const toMs = r.partial ? Math.min(periodEndMs, now + 1) : periodEndMs;
  const rows = (await db.prepare(`SELECT member_id, created_at FROM visits WHERE tenant_id = ? AND status = 'recorded' AND created_at >= ? AND created_at < ? LIMIT ?`).bind(t, fromMs, toMs, MAX_REPORT_VISITS + 1).all<{ member_id: string; created_at: number }>()).results;
  if (rows.length > MAX_REPORT_VISITS) throw new ApiError(400, 'VALIDATION_FAILED', 'Too many visits in this comparison. Choose a shorter date range.');
  const starts = bucketStarts(r);
  const step = starts.length > 1 ? dayDiff(starts[0]!, starts[1]!) : r.days;
  const buckets = starts.map((day) => ({ day, visits: 0, previous: 0 }));
  const weeks = Array.from({ length: Math.ceil(r.days / 7) }, (_, i) => ({ weekStart: dayStartMs(tz, shiftDay(r.start, i * 7)), visits: 0, afterMessage: 0 }));
  const active = new Map<string, number>();
  const previousActive = new Set<string>();
  let visits = 0, previousVisits = 0;
  for (const v of rows) {
    const day = dayKeyIn(tz, v.created_at);
    if (day >= r.start && day <= r.end) {
      visits++;
      active.set(v.member_id, (active.get(v.member_id) ?? 0) + 1);
      const offset = dayDiff(r.start, day);
      weeks[Math.floor(offset / 7)]!.visits++;
      buckets[Math.min(buckets.length - 1, Math.floor(offset / step))]!.visits++;
    } else if (day >= r.prev && day <= r.prevEnd) {
      previousVisits++;
      previousActive.add(v.member_id);
      buckets[Math.min(buckets.length - 1, Math.floor(dayDiff(r.prev, day) / step))]!.previous++;
    }
  }
  // First and second paid visit days of every customer (distinct shop-local days), for the cohort and the funnel.
  const firsts = (await db.prepare(
    `SELECT member_id, created_at FROM (SELECT v.member_id, v.created_at, ROW_NUMBER() OVER (PARTITION BY v.member_id ORDER BY v.created_at) AS k FROM visits v WHERE v.tenant_id = ? AND v.status = 'recorded') WHERE k <= 6 ORDER BY member_id, created_at`,
  ).bind(t).all<{ member_id: string; created_at: number }>()).results;
  const visitDays = new Map<string, string[]>();
  for (const f of firsts) {
    const d = dayKeyIn(tz, f.created_at), list = visitDays.get(f.member_id) ?? [];
    if (list.at(-1) !== d) list.push(d);
    visitDays.set(f.member_id, list);
  }
  // A cohort is complete when its follow-up window ended before the period's last complete day.
  const asOfComplete = r.partial ? shiftDay(today, -1) : r.end;
  const cohort = (start: string, end: string) => {
    const lastFirst = shiftDay(asOfComplete, -RETURN_DAYS);
    let eligible = 0, repeated = 0;
    for (const days of visitDays.values()) {
      const first = days[0]!;
      if (first < start || first > end || first > lastFirst) continue;
      eligible++;
      if (days[1] && dayDiff(first, days[1]) <= RETURN_DAYS) repeated++;
    }
    return { eligible, repeated };
  };
  const now30 = cohort(shiftDay(asOfComplete, -RETURN_DAYS - r.days + 1), shiftDay(asOfComplete, -RETURN_DAYS));
  const prior = cohort(shiftDay(asOfComplete, -RETURN_DAYS - 2 * r.days + 1), shiftDay(asOfComplete, -RETURN_DAYS - r.days));
  // nosemgrep: huhperks-sql-template-interpolation -- reviewed: MEMBER_FROM is a constant SQL fragment; values are ? bindings
  const waitingRows = (await db.prepare(`SELECT m.last_visit_at AS at ${MEMBER_FROM} AND m.stamps >= pr.stamps_required AND pr.stamps_required > 0`).bind(t).all<{ at: number | null }>()).results;
  const rewardsWaitingOld = waitingRows.filter((w) => w.at !== null && now - w.at >= OLD_WAIT_DAYS * DAY).length;
  // Funnel: cards saved in the period, and how many of them came for a first and a second paid visit (until today).
  const saved = (await db.prepare(`SELECT id FROM members WHERE tenant_id = ? AND status = 'active' AND created_at >= ? AND created_at < ?`).bind(t, dayStartMs(tz, r.start), toMs).all<{ id: string }>()).results;
  let firstVisit = 0, secondVisit = 0;
  for (const m of saved) {
    const d = visitDays.get(m.id);
    if (d?.length) firstVisit++;
    if ((d?.length ?? 0) >= 2) secondVisit++;
  }
  return {
    range: { ...r, today }, visits, previousVisits, active: active.size, previousActive: previousActive.size,
    returningInPeriod: [...active.values()].filter(count => count >= 2).length, weeks, buckets,
    secondVisit: { horizon: RETURN_DAYS, eligible: now30.eligible, repeated: now30.repeated, priorEligible: prior.eligible, priorRepeated: prior.repeated },
    rewardsWaiting: waitingRows.length, rewardsWaitingOld,
    funnel: { saved: saved.length, firstVisit, secondVisit },
  };
}
