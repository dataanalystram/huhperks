/**
 * Challenge storage and jobs (design-2, P8/P11/P12). The rules are src/shared/challenge.ts (pure); this file reads
 * and writes challenge_runs / challenge_checkins (migration 0014) and runs the nightly pass and the evening reminder.
 *
 * Writes are optimistic: every UPDATE of a run carries `updated_at = <value read>`, so two counters checking in the
 * same card at the same moment cannot both win; the loser re-reads once and answers from the stored state.
 * A check-in is idempotent per run and shop-local day (UNIQUE(run_id, day)).
 */
import { id as newId } from '../lib/crypto';
import { ApiError } from '../lib/errors';
import { advance, checkIn, claim, localDay, viewOf, type ChallengeRun, type ChallengeView, type CheckInOutcome } from '../../shared/challenge';
import { revisionV2 } from './programs';
import { loadSettings } from '../routes/v2';
import type { KindConfig } from '../../shared/schemas/programs';

type ChallengeCfg = KindConfig['challenge'];
interface RunRow {
  id: string; tenant_id: string; program_id: string; member_id: string; revision_id: string | null; days: number; start_day: number; covered_to: number;
  checkin_day: number | null; counts_at: number | null; rest_used: number; week_rest_used: number; rest_week: number; status: ChallengeRun['status'];
  ended_day: number | null; reminded_day: number | null; created_at: number; updated_at: number;
}
const toRun = (r: RunRow): ChallengeRun => ({ days: r.days, startDay: r.start_day, coveredTo: r.covered_to, checkinDay: r.checkin_day, countsAt: r.counts_at, restUsed: r.rest_used, weekRestUsed: r.week_rest_used, restWeek: r.rest_week, status: r.status, endedDay: r.ended_day });

/** The card's current Challenge config and the shop zone, or null when the member's card is not a Challenge. */
export async function challengeContext(db: D1Database, tenantId: string, memberId: string): Promise<{ cfg: ChallengeCfg; tz: string; programId: string; revisionId: string } | null> {
  const row = await db.prepare(
    `SELECT pr.*, p.id AS pid FROM members m JOIN programs p ON p.id = m.program_id AND p.tenant_id = m.tenant_id JOIN program_revisions pr ON pr.id = p.current_revision_id
     WHERE m.id = ? AND m.tenant_id = ? AND m.status = 'active'`,
  ).bind(memberId, tenantId).first<Record<string, unknown>>();
  if (!row) return null;
  const v = revisionV2(row as never);
  if (v.kind !== 'challenge') return null;
  const tz = (await loadSettings(db, tenantId)).money.timezone;
  return { cfg: v.config as ChallengeCfg, tz, programId: String(row.pid), revisionId: String(row.id) };
}

/** The member's latest run (open, or the last finished one), or null. */
export async function latestRun(db: D1Database, tenantId: string, memberId: string): Promise<RunRow | null> {
  return db.prepare(`SELECT * FROM challenge_runs WHERE tenant_id = ? AND member_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1`).bind(tenantId, memberId).first<RunRow>();
}

export interface ChallengeState extends ChallengeView { layout: ChallengeCfg['layout']; reward: string; closedWeekdays: number[]; startWeekday: number | null; countsAtText: string | null; lastDayLink: ChallengeCfg['lastDayLink'] }

/** What the counter, the customer card and the pass show for a member right now. */
export async function challengeState(db: D1Database, tenantId: string, memberId: string, now = Date.now()): Promise<ChallengeState | null> {
  const ctx = await challengeContext(db, tenantId, memberId);
  if (!ctx) return null;
  const row = await latestRun(db, tenantId, memberId);
  return stateOf(row ? toRun(row) : null, ctx.cfg, ctx.tz, now);
}
export function stateOf(run: ChallengeRun | null, cfg: ChallengeCfg, tz: string, now: number): ChallengeState {
  const v = viewOf(run, cfg, now, tz);
  const clock = (ms: number) => new Intl.DateTimeFormat('en-IE', { timeZone: tz, hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(ms)).replace(/\s?([ap])\.?m\.?/i, ' $1m').toLowerCase();
  return {
    ...v, layout: cfg.layout, reward: cfg.reward, closedWeekdays: cfg.closedWeekdays, lastDayLink: v.status === 'ready' || v.status === 'redeemed' || (v.done >= v.days - 1 && v.days > 0 && run != null) ? cfg.lastDayLink : null,
    startWeekday: v.startDay == null ? null : ((v.startDay + 3) % 7 + 7) % 7, countsAtText: v.countsAt != null ? clock(v.countsAt) : null,
  };
}

function runInsert(db: D1Database, id: string, tenantId: string, memberId: string, ctx: { programId: string; revisionId: string }, r: ChallengeRun, now: number) {
  return db.prepare(
    `INSERT INTO challenge_runs (id, tenant_id, program_id, member_id, revision_id, days, start_day, covered_to, checkin_day, counts_at, rest_used, week_rest_used, rest_week, status, ended_day, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(id, tenantId, ctx.programId, memberId, ctx.revisionId, r.days, r.startDay, r.coveredTo, r.checkinDay, r.countsAt, r.restUsed, r.weekRestUsed, r.restWeek, r.status, r.endedDay, now, now);
}
function runUpdate(db: D1Database, row: RunRow, r: ChallengeRun, now: number) {
  return db.prepare(
    `UPDATE challenge_runs SET covered_to = ?, checkin_day = ?, counts_at = ?, rest_used = ?, week_rest_used = ?, rest_week = ?, status = ?, ended_day = ?, updated_at = ?
     WHERE id = ? AND tenant_id = ? AND updated_at = ?`,
  ).bind(r.coveredTo, r.checkinDay, r.countsAt, r.restUsed, r.weekRestUsed, r.restWeek, r.status, r.endedDay, Math.max(now, row.updated_at + 1), row.id, row.tenant_id, row.updated_at);
}
/** Bump the card so the Wallet pass re-syncs (outbox), and count the visit on the member row. */
function touchMember(db: D1Database, tenantId: string, memberId: string, now: number, visit: boolean) {
  return [
    visit
      ? db.prepare(`UPDATE members SET version = version + 1, visit_count = visit_count + 1, last_visit_at = ? WHERE id = ? AND tenant_id = ?`).bind(now, memberId, tenantId)
      : db.prepare(`UPDATE members SET version = version + 1 WHERE id = ? AND tenant_id = ?`).bind(memberId, tenantId),
    db.prepare(
      `INSERT INTO outbox (id, tenant_id, member_id, kind, target_version, status, attempts, next_attempt_at, created_at, updated_at)
       SELECT ?, tenant_id, id, 'wallet_sync', version, 'pending', 0, ?, ?, ? FROM members WHERE id = ? AND tenant_id = ?`,
    ).bind(newId('obx'), now, now, now, memberId, tenantId),
  ];
}

export interface CheckInResult { outcome: CheckInOutcome; restarted: boolean; state: ChallengeState }

/** A counter check-in for a Challenge card (idempotent per day). */
export async function recordCheckIn(db: D1Database, a: { tenantId: string; memberId: string; actorUserId: string | null; source?: string; now?: number }, attempt = 0): Promise<CheckInResult> {
  const now = a.now ?? Date.now();
  const ctx = await challengeContext(db, a.tenantId, a.memberId);
  if (!ctx) throw new ApiError(409, 'NOT_A_CHALLENGE', 'This card is not a challenge card');
  const row = await latestRun(db, a.tenantId, a.memberId);
  const prev = row ? toRun(row) : null;
  const res = checkIn(prev, ctx.cfg, now, ctx.tz);
  const r = res.run;
  if (!r || res.outcome === 'closed' || res.outcome === 'already' || res.outcome === 'ready') {
    // nothing new to record; keep what advancing found (rest days / a broken streak) when it changed
    if (row && r && JSON.stringify(r) !== JSON.stringify(prev)) await runUpdate(db, row, r, now).run();
    return { outcome: res.outcome, restarted: false, state: stateOf(r, ctx.cfg, ctx.tz, now) };
  }
  const stmts: D1PreparedStatement[] = [];
  let runId = row?.id ?? '';
  let stamp = now; // the run's updated_at after this write: the side effects below only happen if the run write won
  if (!row || row.status === 'broken' || row.status === 'redeemed' || r.startDay !== prev?.startDay) {
    if (row && prev && row.status === 'active') {
      // the old run broke while advancing: store that before the new one opens
      const old = { ...prev };
      advance(old, ctx.cfg, localDay(ctx.tz, now));
      stmts.push(runUpdate(db, row, old.status === 'active' ? { ...old, status: 'broken', endedDay: localDay(ctx.tz, now) - 1 } : old, now));
    }
    runId = newId('chr');
    stmts.push(runInsert(db, runId, a.tenantId, a.memberId, ctx, r, now));
  } else {
    stamp = Math.max(now, row.updated_at + 1);
    stmts.push(runUpdate(db, row, r, now));
  }
  const won = `EXISTS (SELECT 1 FROM challenge_runs WHERE id = ? AND tenant_id = ? AND checkin_day = ? AND updated_at = ?)`;
  const ckId = newId('chk');
  stmts.push(
    // nosemgrep: huhperks-sql-template-interpolation -- reviewed: `won` is a constant SQL fragment; every value is a ? binding
    db.prepare(`INSERT INTO challenge_checkins (id, tenant_id, run_id, member_id, day, scanned_at, counts_at, actor_user_id, source) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ${won} ON CONFLICT(run_id, day) DO NOTHING`)
      .bind(ckId, a.tenantId, runId, a.memberId, r.checkinDay, now, r.countsAt, a.actorUserId, a.source ?? 'counter', runId, a.tenantId, r.checkinDay, stamp),
    db.prepare(`UPDATE members SET version = version + 1, visit_count = visit_count + 1, last_visit_at = ? WHERE id = ? AND tenant_id = ? AND EXISTS (SELECT 1 FROM challenge_checkins WHERE id = ?)`)
      .bind(now, a.memberId, a.tenantId, ckId),
    db.prepare(
      `INSERT INTO outbox (id, tenant_id, member_id, kind, target_version, status, attempts, next_attempt_at, created_at, updated_at)
       SELECT ?, tenant_id, id, 'wallet_sync', version, 'pending', 0, ?, ?, ? FROM members WHERE id = ? AND tenant_id = ? AND EXISTS (SELECT 1 FROM challenge_checkins WHERE id = ?)`,
    ).bind(newId('obx'), now, now, now, a.memberId, a.tenantId, ckId),
  );
  try {
    const out = await db.batch(stmts);
    if ((out[stmts.length - 4]?.meta.changes ?? 0) === 0) throw new Error('raced'); // the run write lost to another counter
  } catch (e) {
    if (attempt < 1) return recordCheckIn(db, a, attempt + 1); // another counter wrote first (or the open-run index): answer from fresh state
    throw e instanceof ApiError ? e : new ApiError(409, 'CONFLICT', 'That card was just checked in at another counter');
  }
  return { outcome: res.outcome, restarted: res.restarted, state: stateOf(r, ctx.cfg, ctx.tz, now) };
}

/** Give the Challenge reward (once). */
export async function claimChallenge(db: D1Database, a: { tenantId: string; memberId: string; actorUserId: string | null; now?: number }): Promise<ChallengeState> {
  const now = a.now ?? Date.now();
  const ctx = await challengeContext(db, a.tenantId, a.memberId);
  if (!ctx) throw new ApiError(409, 'NOT_A_CHALLENGE', 'This card is not a challenge card');
  const row = await latestRun(db, a.tenantId, a.memberId);
  const run = row ? toRun(row) : null;
  if (run?.status === 'active') advance(run, ctx.cfg, localDay(ctx.tz, now));
  const c = claim(run, now);
  if (!c.ok) {
    if (c.reason === 'counts_later') throw new ApiError(409, 'COUNTS_LATER', 'Today counts a little later. Give the reward once it counts.');
    throw new ApiError(409, 'NOT_READY', 'The challenge is not finished yet');
  }
  const res = await db.batch([
    runUpdate(db, row!, c.run!, now),
    db.prepare(
      `INSERT INTO ledger_events (id, tenant_id, program_id, member_id, customer_id, location_id, kind, quantity, ref, source_type, source_id, actor_user_id, meta_json, created_at)
       SELECT ?, m.tenant_id, m.program_id, m.id, m.customer_id, NULL, 'redeem', 0, ?, 'counter', ?, ?, json_object('reason', 'challenge', 'reward', ?), ?
       FROM members m WHERE m.id = ? AND m.tenant_id = ? ON CONFLICT(tenant_id, ref) DO NOTHING`,
    ).bind(newId('led'), `challenge:${row!.id}`, row!.id, a.actorUserId, ctx.cfg.reward, now, a.memberId, a.tenantId),
    db.prepare(
      `INSERT INTO audit_events (id, tenant_id, actor_user_id, actor_role, action, subject_type, subject_id, detail_json, created_at)
       VALUES (?, ?, ?, 'staff', 'challenge.claimed', 'member', ?, ?, ?)`,
    ).bind(newId('aud'), a.tenantId, a.actorUserId, a.memberId, JSON.stringify({ run: row!.id, days: row!.days }), now),
    ...touchMember(db, a.tenantId, a.memberId, now, false),
  ]);
  if ((res[0]?.meta.changes ?? 0) === 0) throw new ApiError(409, 'CONFLICT', 'That reward was just given at another counter');
  return stateOf(c.run, ctx.cfg, ctx.tz, now);
}

// ------------------------------------------------------------------------------------------------ nightly + reminder

const BATCH = 50;
export interface NightlyReport { runs: number; rested: number; broken: number; ready: number }

/**
 * P12 nightly pass (runs on every cron tick, does work only when a shop-local day has finished): settles finished
 * days of every active run (rest days, broken streaks, ready) and re-syncs the cards that changed. Bounded per run.
 */
export async function settleRuns(db: D1Database, now = Date.now()): Promise<NightlyReport> {
  const rep: NightlyReport = { runs: 0, rested: 0, broken: 0, ready: 0 };
  const rows = await db.prepare(`SELECT * FROM challenge_runs WHERE status = 'active' ORDER BY updated_at LIMIT ?`).bind(BATCH * 4).all<RunRow>();
  const ctxCache = new Map<string, Awaited<ReturnType<typeof challengeContext>>>();
  for (const row of rows.results) {
    if (rep.runs >= BATCH) break;
    const key = `${row.tenant_id}:${row.member_id}`;
    const ctx = ctxCache.get(key) ?? (await challengeContext(db, row.tenant_id, row.member_id));
    ctxCache.set(key, ctx);
    if (!ctx) continue;
    const today = localDay(ctx.tz, now);
    if (row.covered_to >= today - 1) continue; // nothing finished yet
    const r = toRun(row);
    const out = advance(r, ctx.cfg, today);
    if (r.coveredTo === row.covered_to && r.status === row.status) continue;
    rep.runs++;
    rep.rested += out.rested.length;
    if (r.status === 'broken') rep.broken++;
    if (r.status === 'ready') rep.ready++;
    await db.batch([runUpdate(db, row, r, now), ...touchMember(db, row.tenant_id, row.member_id, now, false)]);
  }
  return rep;
}

/** Members whose streak would end tonight, at the shop's reminder hour, who have not had today's reminder yet. */
export async function reminderCandidates(db: D1Database, now = Date.now()): Promise<{ row: RunRow; ctx: NonNullable<Awaited<ReturnType<typeof challengeContext>>>; state: ChallengeState }[]> {
  const rows = await db.prepare(`SELECT * FROM challenge_runs WHERE status = 'active' ORDER BY updated_at LIMIT ?`).bind(BATCH * 4).all<RunRow>();
  const out: { row: RunRow; ctx: NonNullable<Awaited<ReturnType<typeof challengeContext>>>; state: ChallengeState }[] = [];
  for (const row of rows.results) {
    const ctx = await challengeContext(db, row.tenant_id, row.member_id);
    if (!ctx || ctx.cfg.reminderHour == null) continue;
    const today = localDay(ctx.tz, now);
    if (row.reminded_day === today) continue;
    const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: ctx.tz, hour: 'numeric', hour12: false }).format(new Date(now))) % 24;
    if (hour !== ctx.cfg.reminderHour) continue;
    const r = toRun(row);
    if (!viewOf(r, ctx.cfg, now, ctx.tz).endsTonight) continue;
    out.push({ row, ctx, state: stateOf(r, ctx.cfg, ctx.tz, now) });
    if (out.length >= BATCH) break;
  }
  return out;
}
export async function markReminded(db: D1Database, runId: string, tenantId: string, day: number) {
  await db.prepare(`UPDATE challenge_runs SET reminded_day = ? WHERE id = ? AND tenant_id = ?`).bind(day, runId, tenantId).run();
}

/**
 * design-3: the day each listed member is on, for lists (the counter's Find a customer shows "Day n / N" for a
 * Challenge, never "0/7 stamps"). One query for the runs, one for the card; empty for any other kind.
 */
export async function challengeDays(db: D1Database, tenantId: string, memberIds: string[], now = Date.now()): Promise<Map<string, { done: number; days: number; status: string }>> {
  const out = new Map<string, { done: number; days: number; status: string }>();
  if (!memberIds.length) return out;
  const ctx = await challengeContext(db, tenantId, memberIds[0]!);
  if (!ctx) return out;
  const rows = (await db.prepare(
    `SELECT r.* FROM challenge_runs r WHERE r.tenant_id = ? AND r.rowid = (SELECT r2.rowid FROM challenge_runs r2 WHERE r2.tenant_id = r.tenant_id AND r2.member_id = r.member_id ORDER BY r2.created_at DESC, r2.rowid DESC LIMIT 1)`,
  ).bind(tenantId).all<RunRow>()).results;
  const byMember = new Map(rows.map((r) => [r.member_id, r]));
  for (const id of memberIds) {
    const r = byMember.get(id);
    const s = stateOf(r ? toRun(r) : null, ctx.cfg, ctx.tz, now);
    out.set(id, { done: s.done, days: s.days, status: s.status });
  }
  return out;
}
