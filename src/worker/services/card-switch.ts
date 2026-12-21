/**
 * What a card change does to the people already holding the card (card-section fixes 4 and 5, 19 Dec 2026).
 *
 * Stamp count change (N6). Rule, consistent with the ledger ("changing stamps_required never changes anyone's stamp
 * count"): balances are KEPT, never capped. A member whose stamps reach the new count becomes reward-ready at once
 * (floor(stamps / count) rewards); redeeming spends the new count and the rest carries over. stampImpact counts this
 * before the save so the designer can ask the owner to confirm.
 *
 * Kind switch between counter kinds (N7). Stamps/spin and Challenge keep separate progress (stamps vs days), so a
 * reward that was READY on the old card would vanish from the new one. switchCarry turns each ready reward into a
 * tracked offer on the card (customer_rewards, source_type 'rule', source_id 'carry:<new revision id>', one per card,
 * idempotent) that staff mark used at the counter and the customer sees on their card page:
 *   - stamps/spin -> challenge: the full cards' stamps are spent into the offer (ledger 'adjust', ref per card), the
 *     partial progress stays for a later switch back;
 *   - challenge -> stamps/spin: a run whose last day counted is closed as given (status 'redeemed') into the offer.
 * Cards without a customer row (no offers possible) keep their balance untouched.
 */
import { id as newId } from '../lib/crypto';
import type { ProgramKind } from '../../shared/schemas/programs';
import { challengeDays } from './challenge';

export interface StampImpact {
  currentStamps: number;
  proposedStamps: number;
  /** Active cards on this program. */
  members: number;
  /** Already reward-ready at the current count. */
  readyNow: number;
  /** Not ready now, ready the moment the new count is saved. */
  becomeReady: number;
  /** Holding more stamps than the new count (they keep them; the extra carries over after a redeem). */
  aboveNew: number;
  rule: 'keep';
}

export async function stampImpact(db: D1Database, a: { tenantId: string; programId: string; currentStamps: number; proposedStamps: number }): Promise<StampImpact> {
  const r = await db
    .prepare(
      `SELECT COUNT(*) AS members,
              COALESCE(SUM(CASE WHEN stamps >= ?1 THEN 1 ELSE 0 END), 0) AS ready_now,
              COALESCE(SUM(CASE WHEN stamps < ?1 AND stamps >= ?2 THEN 1 ELSE 0 END), 0) AS become_ready,
              COALESCE(SUM(CASE WHEN stamps > ?2 THEN 1 ELSE 0 END), 0) AS above_new
       FROM members WHERE tenant_id = ?3 AND program_id = ?4 AND status = 'active'`,
    )
    .bind(a.currentStamps, a.proposedStamps, a.tenantId, a.programId)
    .first<{ members: number; ready_now: number; become_ready: number; above_new: number }>();
  return {
    currentStamps: a.currentStamps,
    proposedStamps: a.proposedStamps,
    members: r?.members ?? 0,
    readyNow: r?.ready_now ?? 0,
    becomeReady: a.proposedStamps < a.currentStamps ? (r?.become_ready ?? 0) : 0,
    aboveNew: r?.above_new ?? 0,
    rule: 'keep',
  };
}

const STAMP_KINDS = new Set<ProgramKind>(['stamps', 'spin']);
export const carriesAcross = (from: ProgramKind | null, to: ProgramKind) =>
  !!from && from !== to && ((STAMP_KINDS.has(from) && to === 'challenge') || (from === 'challenge' && STAMP_KINDS.has(to)));

/** Challenge cards whose latest run is ready (last day counted, reward not given). Read BEFORE the kind changes. */
export async function readyChallengeRuns(db: D1Database, tenantId: string, now = Date.now()): Promise<{ memberId: string; runId: string }[]> {
  const runs = await db
    .prepare(
      `SELECT r.id, r.member_id FROM challenge_runs r JOIN members m ON m.id = r.member_id AND m.tenant_id = r.tenant_id
       WHERE r.tenant_id = ? AND m.status = 'active' AND m.customer_id IS NOT NULL AND r.status IN ('active', 'ready')
         AND r.rowid = (SELECT r2.rowid FROM challenge_runs r2 WHERE r2.tenant_id = r.tenant_id AND r2.member_id = r.member_id ORDER BY r2.created_at DESC, r2.rowid DESC LIMIT 1)
       LIMIT 5000`,
    )
    .bind(tenantId)
    .all<{ id: string; member_id: string }>();
  if (!runs.results.length) return [];
  const states = await challengeDays(db, tenantId, runs.results.map((r) => r.member_id), now);
  return runs.results.filter((r) => states.get(r.member_id)?.status === 'ready').map((r) => ({ memberId: r.member_id, runId: r.id }));
}

export interface CarryReport { offers: number }

/** Apply the carry-over after the new revision is saved (see the file header). Idempotent per new revision. */
export async function switchCarry(
  db: D1Database,
  a: {
    tenantId: string; programId: string; from: ProgramKind; to: ProgramKind; toRevisionId: string;
    /** stamps/spin -> challenge: the old card's count and reward. */
    oldRequired?: number; oldReward?: string;
    /** challenge -> stamps/spin: ready runs read before the switch, and the challenge reward. */
    readyRuns?: { memberId: string; runId: string }[]; challengeReward?: string;
    now?: number;
  },
): Promise<CarryReport> {
  const now = a.now ?? Date.now();
  const source = `carry:${a.toRevisionId}`;
  if (STAMP_KINDS.has(a.from) && a.to === 'challenge' && a.oldRequired && a.oldRequired > 0) {
    // D1 may bind a JS number as REAL: every division below casts, so 5 stamps / 4 is 1 reward, not 1.25
    const req = Math.trunc(a.oldRequired);
    const title = (a.from === 'spin' ? 'A spin of the prize wheel' : (a.oldReward ?? 'Your reward')).slice(0, 100);
    const who = `FROM members m WHERE m.tenant_id = ? AND m.program_id = ? AND m.status = 'active' AND m.customer_id IS NOT NULL AND m.stamps >= ?`;
    const res = await db.batch([
      // nosemgrep: huhperks-sql-template-interpolation -- reviewed: `who` is a constant SQL fragment; every value is a ? binding
      db.prepare(
        `INSERT INTO customer_rewards (id, tenant_id, customer_id, member_id, title, source_type, source_id, status, issued_at)
         SELECT 'cof_' || lower(hex(randomblob(12))), m.tenant_id, m.customer_id, m.id,
                ? || CASE WHEN m.stamps / CAST(? AS INTEGER) >= 2 THEN ' (x' || (m.stamps / CAST(? AS INTEGER)) || ')' ELSE '' END, 'rule', ?, 'issued', ? ${who}
         ON CONFLICT DO NOTHING`,
      ).bind(title, req, req, source, now, a.tenantId, a.programId, req),
      // nosemgrep: huhperks-sql-template-interpolation -- reviewed: `who` is a constant SQL fragment; every value is a ? binding
      db.prepare(
        `INSERT INTO ledger_events (id, tenant_id, program_id, member_id, customer_id, location_id, kind, quantity, ref, source_type, source_id, actor_user_id, meta_json, created_at)
         SELECT 'led_' || lower(hex(randomblob(12))), m.tenant_id, m.program_id, m.id, m.customer_id, NULL, 'adjust', -((m.stamps / CAST(? AS INTEGER)) * CAST(? AS INTEGER)), ? || ':' || m.id, 'system', ?, NULL,
                json_object('reason', 'kind_switch', 'reward', ?, 'rewards', m.stamps / CAST(? AS INTEGER)), ? ${who}
           AND EXISTS (SELECT 1 FROM customer_rewards cr WHERE cr.tenant_id = m.tenant_id AND cr.member_id = m.id AND cr.source_type = 'rule' AND cr.source_id = ?)
         ON CONFLICT(tenant_id, ref) DO NOTHING`,
      ).bind(req, req, source, a.toRevisionId, title, req, now, a.tenantId, a.programId, req, source),
      // only cards whose ledger row was written in this batch (a retry of the same switch spends nothing twice)
      db.prepare(
        `UPDATE members SET stamps = stamps - (stamps / CAST(? AS INTEGER)) * CAST(? AS INTEGER), version = version + 1
         WHERE tenant_id = ? AND program_id = ? AND status = 'active' AND stamps >= ?
           AND EXISTS (SELECT 1 FROM ledger_events le WHERE le.tenant_id = members.tenant_id AND le.ref = ? || ':' || members.id AND le.created_at = ?)`,
      ).bind(req, req, a.tenantId, a.programId, req, source, now),
      db.prepare(
        `INSERT INTO outbox (id, tenant_id, member_id, kind, target_version, status, attempts, next_attempt_at, created_at, updated_at)
         SELECT 'obx_' || lower(hex(randomblob(12))), m.tenant_id, m.id, 'wallet_sync', m.version, 'pending', 0, ?, ?, ?
         FROM members m WHERE m.tenant_id = ? AND EXISTS (SELECT 1 FROM ledger_events le WHERE le.tenant_id = m.tenant_id AND le.ref = ? || ':' || m.id AND le.created_at = ?)`,
      ).bind(now, now, now, a.tenantId, source, now),
    ]);
    return { offers: res[0]?.meta.changes ?? 0 };
  }
  if (a.from === 'challenge' && STAMP_KINDS.has(a.to) && a.readyRuns?.length) {
    const title = (a.challengeReward ?? 'Your challenge reward').slice(0, 100);
    let offers = 0;
    for (let i = 0; i < a.readyRuns.length; i += 25) {
      const slice = a.readyRuns.slice(i, i + 25);
      const stmts = slice.flatMap((r) => [
        db.prepare(
          `INSERT INTO customer_rewards (id, tenant_id, customer_id, member_id, title, source_type, source_id, status, issued_at)
           SELECT ?, m.tenant_id, m.customer_id, m.id, ?, 'rule', ?, 'issued', ? FROM members m
           WHERE m.id = ? AND m.tenant_id = ? AND m.status = 'active' AND m.customer_id IS NOT NULL
           ON CONFLICT DO NOTHING`,
        ).bind(newId('cof'), title, source, now, r.memberId, a.tenantId),
        db.prepare(`UPDATE challenge_runs SET status = 'redeemed', updated_at = ? WHERE id = ? AND tenant_id = ? AND member_id = ? AND status IN ('active', 'ready')`)
          .bind(now, r.runId, a.tenantId, r.memberId),
      ]);
      const res = await db.batch(stmts);
      offers += res.filter((_, k) => k % 2 === 0).reduce((n, x) => n + (x.meta.changes ?? 0), 0);
    }
    return { offers };
  }
  return { offers: 0 };
}
