/**
 * Wallet outbox processor: bounded, versioned, retry-safe.
 *
 * Guarantees
 *  - A job never pushes an older balance over a newer one: the push always reads the member's CURRENT
 *    state, under a per-member lease, and only advances wallet_synced_version upwards.
 *  - Jobs whose target_version is already synced are marked `superseded` without calling the provider.
 *  - Retry is bounded: MAX_ATTEMPTS with exponential backoff, then `dead` (visible on the dashboard).
 *  - A crashed worker's lease expires after LEASE_MS, so a stale job can be picked up again safely.
 */
import { syncClass } from './wallet-class';
import { cardView } from '../../shared/rules';
import type { MemberSnapshot, ProgramSnapshot, WalletProvider } from '../wallet/provider';
import { challengeState } from './challenge';
import { consentedFirstName, loadProgramSnapshot } from './programs';
import { logAutoFailure, logAutoReport, sendAutoMessages } from './wallet-auto';
import { blocksStampFallback } from '../../shared/schemas/programs';

export const MAX_ATTEMPTS = 8;
export const LEASE_MS = 30_000;
export const BATCH = 25;

export function backoffMs(attempt: number): number {
  // 30s, 1m, 2m, 4m ... capped at 1h
  return Math.min(30_000 * 2 ** Math.max(0, attempt - 1), 3_600_000);
}

interface Job {
  id: string;
  tenant_id: string;
  member_id: string;
  target_version: number;
  attempts: number;
}

export interface ProcessReport {
  picked: number;
  done: number;
  superseded: number;
  retried: number;
  dead: number;
  skipped: number;
}

export async function processOutbox(
  db: D1Database,
  provider: WalletProvider,
  origin: string,
  opts: { now?: number; limit?: number; memberId?: string } = {},
): Promise<ProcessReport> {
  const now = opts.now ?? Date.now();
  const report: ProcessReport = { picked: 0, done: 0, superseded: 0, retried: 0, dead: 0, skipped: 0 };
  const jobs = await db
    .prepare(
      `SELECT id, tenant_id, member_id, target_version, attempts FROM outbox
       WHERE status = 'pending' AND next_attempt_at <= ? AND (? IS NULL OR member_id = ?)
       ORDER BY next_attempt_at, created_at LIMIT ?`,
    )
    .bind(now, opts.memberId ?? null, opts.memberId ?? null, opts.limit ?? BATCH)
    .all<Job>();
  for (const job of jobs.results) {
    report.picked++;
    const outcome = await processOne(db, provider, origin, job, now);
    report[outcome]++;
  }
  return report;
}

type Outcome = 'done' | 'superseded' | 'retried' | 'dead' | 'skipped';

/** How many newer versions the lock holder pushes itself after its own push (bounded; the cron catches the rest). */
export const DRAIN_ROUNDS = 3;

/**
 * #12 (real Wallet test): a job that finds the member's lease held is put back "in 5 seconds", but only the 5-minute
 * cron picked it up again, so 4 stamps in a second left the pass at 1/4. Now the lease HOLDER, after releasing, looks
 * for a pending job of the same member at a version newer than what it pushed and pushes it straight away (ignoring
 * that job's backoff), up to DRAIN_ROUNDS times. The skipper's job is always written before its lease attempt, and the
 * holder looks only after it released, so the newest version always reaches the provider promptly. Still versioned:
 * every push reads the member's CURRENT state, so only the newest balance wins.
 */
async function processOne(db: D1Database, provider: WalletProvider, origin: string, job: Job, now: number): Promise<Outcome> {
  const outcome = await processOnce(db, provider, origin, job, now);
  if (outcome === 'done') await drainMember(db, provider, origin, job.tenant_id, job.member_id, now);
  return outcome;
}

/** Push this member's newest pending version now, if one is newer than what the pass holds (see processOne). */
export async function drainMember(db: D1Database, provider: WalletProvider, origin: string, tenantId: string, memberId: string, now = Date.now()): Promise<void> {
  const job = { tenant_id: tenantId, member_id: memberId };
  for (let round = 0; round < DRAIN_ROUNDS; round++) {
    const next = await db
      .prepare(
        `SELECT o.id, o.tenant_id, o.member_id, o.target_version, o.attempts FROM outbox o JOIN members m ON m.id = o.member_id AND m.tenant_id = o.tenant_id
         WHERE o.member_id = ? AND o.tenant_id = ? AND o.status = 'pending' AND o.target_version > m.wallet_synced_version
         ORDER BY o.target_version DESC LIMIT 1`,
      )
      .bind(job.member_id, job.tenant_id)
      .first<Job>();
    if (!next) break;
    const t = Date.now();
    if ((await processOnce(db, provider, origin, next, Math.max(t, now))) !== 'done') break;
  }
}

async function processOnce(db: D1Database, provider: WalletProvider, origin: string, job: Job, now: number): Promise<Outcome> {
  // 1. Supersede cheaply if a newer push already landed.
  const sup = await db
    .prepare(
      `UPDATE outbox SET status = 'superseded', updated_at = ?
       WHERE id = ? AND status = 'pending'
         AND target_version <= (SELECT wallet_synced_version FROM members WHERE id = ?)`,
    )
    .bind(now, job.id, job.member_id)
    .run();
  if (sup.meta.changes > 0) return 'superseded';
  // An earlier job in this run may already have pushed a newer state and closed this one.
  const still = await db.prepare(`SELECT status FROM outbox WHERE id = ?`).bind(job.id).first<{ status: string }>();
  if (still?.status !== 'pending') return 'superseded';

  // 2. Take the per-member lease. Another worker holding it -> try again shortly.
  const lease = await db
    .prepare(`UPDATE members SET wallet_lock_until = ? WHERE id = ? AND wallet_lock_until <= ?`)
    .bind(now + LEASE_MS, job.member_id, now)
    .run();
  if (lease.meta.changes === 0) {
    await db.prepare(`UPDATE outbox SET next_attempt_at = ?, updated_at = ? WHERE id = ?`).bind(now + 5_000, now, job.id).run();
    return 'skipped';
  }
  try {
    const m = await db
      .prepare(
        `SELECT m.id, m.tenant_id, m.program_id, m.member_code, m.stamps, m.version, m.wallet_synced_version, m.status,
                w.object_id, w.provider AS ref_provider
         FROM members m LEFT JOIN wallet_refs w ON w.member_id = m.id
         WHERE m.id = ? AND m.tenant_id = ?`,
      )
      .bind(job.member_id, job.tenant_id)
      .first<{
        id: string;
        tenant_id: string;
        program_id: string;
        member_code: string;
        stamps: number;
        version: number;
        wallet_synced_version: number;
        status: string;
        object_id: string | null;
        ref_provider: string | null;
      }>();
    // v3.2: a ref made by another provider (card prepared while the server ran the simulated wallet) has no pass on
    // this provider yet; the next save re-points it and pushes the current state. Never push to it (that was the
    // "object insert 404" dead-job loop on staging).
    if (m && m.object_id && m.ref_provider && m.ref_provider !== provider.mode) {
      await db.prepare(`UPDATE outbox SET status = 'done', last_error = ?, updated_at = ? WHERE id = ?`)
        .bind(`pass not saved in ${provider.mode} yet (ref from ${m.ref_provider})`, now, job.id).run();
      return 'done';
    }
    if (!m || m.status !== 'active' || !m.object_id) {
      // No pass saved yet (or deleted): nothing to push. The save flow creates the object with current state.
      await db.prepare(`UPDATE outbox SET status = 'done', last_error = ?, updated_at = ? WHERE id = ?`)
        .bind(m?.object_id ? 'member inactive' : 'no wallet object yet', now, job.id).run();
      return 'done';
    }
    const program = await loadProgramSnapshot(db, m.tenant_id, m.program_id, origin);
    if (!program) throw new Error('program missing');
    if (blocksStampFallback(program.wallet?.kind)) {
      // N9: a design-only kind is never pushed to a saved pass (its text and balance do not exist at the counter)
      await db.prepare(`UPDATE outbox SET status = 'done', last_error = ?, updated_at = ? WHERE id = ?`).bind('design-only card: pass left as it was', now, job.id).run();
      return 'done';
    }
    const snap: MemberSnapshot = {
      tenantId: m.tenant_id,
      memberId: m.id,
      memberCode: m.member_code,
      firstName: await consentedFirstName(db, m.tenant_id, m.id),
      stamps: m.stamps,
      version: m.version,
      view: cardView(m.stamps, program.stampsRequired),
    };
    if (program.wallet?.kind === 'challenge') {
      const ch = await challengeState(db, m.tenant_id, m.id, now).catch(() => null);
      if (ch) snap.challenge = { done: ch.done, days: ch.days, status: ch.status, countsAtText: ch.countsAtText, todayDone: ch.todayDone, startWeekday: ch.startWeekday, toGo: ch.toGo };
    }
    // The class must exist before the object can be written (Google answers 404 otherwise). Cheap: no API call
    // when the stored class hash is unchanged.
    const cls = await syncClass(db, provider, program, { now });
    const r = cls.ok ? await provider.upsertObject(program, snap) : cls;
    if (r.ok) {
      await db.batch([
        db
          .prepare(`UPDATE members SET wallet_synced_version = ? WHERE id = ? AND wallet_synced_version < ?`)
          .bind(snap.version, m.id, snap.version),
        db
          .prepare(
            // QA 21 Dec 2026: a job that failed before and then landed keeps no stale last_error
            `UPDATE outbox SET status = CASE WHEN id = ? THEN 'done' ELSE 'superseded' END, last_error = NULL, updated_at = ?
             WHERE member_id = ? AND status = 'pending' AND target_version <= ?`,
          )
          .bind(job.id, now, m.id, snap.version),
      ]);
      // Reward-ready message when this push filled the card (once per reward cycle; never fails the sync).
      await sendAutoMessages(db, provider, program, snap, { now }).then(logAutoReport, (e: unknown) => logAutoFailure('sync', e));
      return 'done';
    }
    return await fail(db, job, now, r.retryable, r.detail);
  } catch (e) {
    return await fail(db, job, now, true, e instanceof Error ? e.message : 'unknown error');
  } finally {
    await db.prepare(`UPDATE members SET wallet_lock_until = 0 WHERE id = ? AND wallet_lock_until = ?`)
      .bind(job.member_id, now + LEASE_MS).run();
  }
}

async function fail(db: D1Database, job: Job, now: number, retryable: boolean, detail: string): Promise<Outcome> {
  const attempts = job.attempts + 1;
  const dead = !retryable || attempts >= MAX_ATTEMPTS;
  await db
    .prepare(`UPDATE outbox SET attempts = ?, status = ?, next_attempt_at = ?, last_error = ?, updated_at = ? WHERE id = ?`)
    .bind(attempts, dead ? 'dead' : 'pending', now + backoffMs(attempts), detail.slice(0, 300), now, job.id)
    .run();
  return dead ? 'dead' : 'retried';
}

/** Manual retry of dead jobs for one tenant (owner action). Resets attempts. */
export async function requeueDead(db: D1Database, tenantId: string, now = Date.now()): Promise<number> {
  const r = await db
    .prepare(`UPDATE outbox SET status = 'pending', attempts = 0, next_attempt_at = ?, updated_at = ? WHERE tenant_id = ? AND status = 'dead'`)
    .bind(now, now, tenantId)
    .run();
  return r.meta.changes;
}

export type { ProgramSnapshot };
