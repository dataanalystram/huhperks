/**
 * design-3: the Numbers report for a reporting period (Ram's hpOpsReport, chatgpt/dist merchant-operations.js), on
 * real data: staff-confirmed visits that were not undone, counted by the shop's local day. Ported test intents:
 * check_numbers_reconciliation (undone visits never count; buckets add up to the period total; the previous period
 * has the same length) and check_custom_reporting_period (inclusive days; historical ends are complete days).
 */
import { zoneParts, dayStartIn } from '../../shared/tz';
import { bucketStarts, shiftDay, dayDiff, RETURN_WINDOWS, type ReportRange, type ReturnWindow } from '../../shared/report';
import { MEMBER_FROM } from './audience';
import { ApiError } from '../lib/errors';

const DAY = 86_400_000;
const MAX_REPORT_VISITS = 100_000;
const MAX_REWARD_HISTORY = 100_000;
/** Second-visit window (the prototype's default "30-day second visit"). */
export const RETURN_DAYS = RETURN_WINDOWS[0];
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
  secondVisit: { horizon: ReturnWindow; start: string; end: string; priorStart: string; priorEnd: string; eligible: number; repeated: number; priorEligible: number; priorRepeated: number };
  rewardsWaiting: number; rewardsWaitingOld: number; rewardsUnlocked: number | null; rewardsRedeemed: number;
  funnel: { saved: number; firstVisit: number; secondVisit: number };
}

export async function periodReport(db: D1Database, t: string, tz: string, r: ReportRange, today: string, now: number, returnDays: ReturnWindow = RETURN_DAYS): Promise<PeriodReport> {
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
  // Cohorts end far enough back for the full selected follow-up. Today, if partial, does not mature a cohort.
  const asOfComplete = r.partial ? shiftDay(today, -1) : r.end;
  const cohortEnd = shiftDay(asOfComplete, -returnDays);
  const cohortStart = shiftDay(cohortEnd, 1 - r.days);
  const priorEnd = shiftDay(cohortStart, -1);
  const priorStart = shiftDay(cohortStart, -r.days);
  const sinceMs = dayStartMs(tz, r.start);
  const firsts = (await db.prepare(
    `WITH saved AS (
       SELECT id FROM members WHERE tenant_id = ?1 AND status = 'active' AND created_at >= ?3 AND created_at < ?4
     ), candidates AS (
       SELECT id AS member_id FROM saved
       UNION SELECT member_id FROM visits WHERE tenant_id = ?1 AND status = 'recorded' AND created_at >= ?5 AND created_at < ?6
     ), first_paid AS MATERIALIZED (
       SELECT c.member_id, (SELECT MIN(v.created_at) FROM visits v WHERE v.tenant_id = ?1 AND v.member_id = c.member_id
         AND v.status = 'recorded' AND v.created_at <= ?2) AS "at"
       FROM candidates c
     )
     SELECT f.member_id, f."at", s.id IS NOT NULL AS saved FROM first_paid f LEFT JOIN saved s ON s.id = f.member_id
     WHERE f."at" IS NOT NULL AND ((f."at" >= ?5 AND f."at" < ?6) OR s.id IS NOT NULL)`,
  ).bind(t, now, sinceMs, toMs, dayStartMs(tz, priorStart), dayStartMs(tz, shiftDay(cohortEnd, 1))).all<{ member_id: string; at: number; saved: number }>()).results;
  const saved = (await db.prepare(`SELECT COUNT(*) AS n FROM members WHERE tenant_id = ? AND status = 'active' AND created_at >= ? AND created_at < ?`).bind(t, sinceMs, toMs).first<{ n: number }>())?.n ?? 0;
  let eligible = 0, repeated = 0, priorEligible = 0, priorRepeated = 0, firstVisit = 0, secondVisit = 0;
  const nextDayStarts = new Map<string, number>();
  for (let i = 0; i < firsts.length; i += 500) {
    const batch = firsts.slice(i, i + 500).map(f => {
      const firstDay = dayKeyIn(tz, f.at);
      let next = nextDayStarts.get(firstDay);
      if (next === undefined) {
        next = dayStartMs(tz, shiftDay(firstDay, 1));
        nextDayStarts.set(firstDay, next);
      }
      return { ...f, firstDay, next };
    });
    // Seek the first paid visit on a later local day; a busy first day must not hide a genuine second visit.
    const returns = (await db.prepare(
      `SELECT j.key AS i, (SELECT MIN(v.created_at) FROM visits v WHERE v.tenant_id = ?1
        AND v.member_id = json_extract(j.value, '$[0]') AND v.status = 'recorded'
        AND v.created_at >= json_extract(j.value, '$[1]') AND v.created_at <= ?2) AS second
       FROM json_each(?3) j`,
    ).bind(t, now, JSON.stringify(batch.map(f => [f.member_id, f.next]))).all<{ i: number; second: number | null }>()).results;
    for (const { i: index, second } of returns) {
      const f = batch[index]!;
      const returned = second !== null && dayDiff(f.firstDay, dayKeyIn(tz, second)) <= returnDays;
      if (f.saved) { firstVisit++; if (second !== null) secondVisit++; }
      if (f.firstDay >= cohortStart && f.firstDay <= cohortEnd) { eligible++; if (returned) repeated++; }
      else if (f.firstDay >= priorStart && f.firstDay <= priorEnd) { priorEligible++; if (returned) priorRepeated++; }
    }
  }
  // nosemgrep: huhperks-sql-template-interpolation -- reviewed: MEMBER_FROM is a constant SQL fragment; values are ? bindings
  const waitingRows = (await db.prepare(`SELECT m.last_visit_at AS at ${MEMBER_FROM} AND pr.kind IN ('stamps','spin') AND m.stamps >= pr.stamps_required AND pr.stamps_required > 0`).bind(t).all<{ at: number | null }>()).results;
  const rewardsWaitingOld = waitingRows.filter((w) => w.at !== null && now - w.at >= OLD_WAIT_DAYS * DAY).length;
  const { unlocked: rewardsUnlocked, redeemed: rewardsRedeemed } = await cardRewardActivity(db, t, sinceMs, toMs);
  return {
    range: { ...r, today }, visits, previousVisits, active: active.size, previousActive: previousActive.size,
    returningInPeriod: [...active.values()].filter(count => count >= 2).length, weeks, buckets,
    secondVisit: { horizon: returnDays, start: cohortStart, end: cohortEnd, priorStart, priorEnd, eligible, repeated, priorEligible, priorRepeated },
    rewardsWaiting: waitingRows.length, rewardsWaitingOld, rewardsUnlocked, rewardsRedeemed,
    funnel: { saved, firstVisit, secondVisit },
  };
}

/**
 * Completed stamp/Spin rewards (not campaign offers or challenge claims). Replay the append-only
 * quantity ledger, keeping valid stamp credits and redemptions. A reversed debit and its thank-you
 * credit are removed together; excluding the corresponding credits for reversed visits avoids
 * counting voided reward unlocks. The revision effective on a credit provides its historic target.
 */
async function cardRewardActivity(db: D1Database, tenantId: string, start: number, end: number) {
  const count = await db.prepare(
    `WITH candidates AS (
       SELECT DISTINCT member_id FROM ledger_events
       WHERE tenant_id = ?1 AND member_id IS NOT NULL AND created_at >= ?2 AND created_at < ?3
         AND kind IN ('stamp', 'bonus')
     ), history AS MATERIALIZED (
       SELECT l.member_id, l.program_id, l.created_at, l.rowid AS seq, l.quantity, l.kind
       FROM candidates c JOIN ledger_events l ON l.tenant_id = ?1 AND l.member_id = c.member_id
       LEFT JOIN visits v ON v.tenant_id = ?1 AND l.kind = 'stamp' AND v.id = l.source_id
       LEFT JOIN redemptions r ON r.tenant_id = ?1 AND r.id = l.source_id
         AND (l.kind = 'redeem' OR (l.kind = 'bonus' AND l.ref = 'redemption-bonus:' || r.id))
       WHERE l.created_at < ?3 AND
       ((l.kind = 'stamp' AND v.status = 'recorded') OR (l.kind = 'redeem' AND r.status = 'redeemed')
        OR (l.kind = 'bonus' AND (l.ref NOT LIKE 'redemption-bonus:%' OR r.status = 'redeemed')))
       LIMIT ?4
     ), effective AS (
       SELECT member_id, created_at, seq, quantity,
              CASE WHEN kind IN ('stamp', 'bonus') AND created_at >= ?2 THEN (
                SELECT CASE WHEN p.kind IN ('stamps','spin') THEN p.stamps_required ELSE 0 END
                FROM program_revisions p WHERE p.tenant_id = ?1 AND p.program_id = h.program_id AND p.created_at <= h.created_at
                ORDER BY p.created_at DESC, p.revision DESC LIMIT 1
              ) ELSE 0 END AS goal
       FROM history h
     ), balances AS (
       SELECT goal, quantity, SUM(quantity) OVER (PARTITION BY member_id ORDER BY created_at, seq ROWS UNBOUNDED PRECEDING) AS balance
       FROM effective
     )
     SELECT CASE WHEN COUNT(*) >= ?4 OR COUNT(CASE WHEN goal IS NULL THEN 1 END) > 0 THEN NULL
         ELSE COALESCE(SUM(CASE WHEN goal > 0 AND quantity > 0 THEN MAX(0, balance) / goal - MAX(0, balance - quantity) / goal ELSE 0 END), 0)
       END AS unlocked,
       (SELECT COUNT(*) FROM redemptions WHERE tenant_id = ?1 AND status = 'redeemed' AND created_at >= ?2 AND created_at < ?3) AS redeemed
     FROM balances`,
  ).bind(tenantId, start, end, MAX_REWARD_HISTORY + 1).first<{ unlocked: number | null; redeemed: number }>();
  return count ?? { unlocked: 0, redeemed: 0 };
}
