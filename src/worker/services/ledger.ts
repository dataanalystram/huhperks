/**
 * Paid-visit ledger, rewards and the provider outbox.
 *
 * Every state change is ONE D1 batch (a single SQLite transaction):
 *   ledger row  ->  member stamps/version  ->  outbox job  ->  audit event
 * Later statements are guarded by EXISTS on the row the first statement wrote, so a guard that
 * fails (duplicate checkout, no reward, already reversed) leaves the whole batch a no-op.
 * Unique constraints turn concurrent duplicates into a constraint error that rolls the batch back.
 */
import { settleGift } from './gifts';
import { ApiError, notFound } from '../lib/errors';
import { id as newId } from '../lib/crypto';
import { blocksStampFallback, ODDS_WEIGHT, parseKindConfig } from '../../shared/schemas/programs';

export interface VisitInput {
  tenantId: string;
  locationId: string;
  memberId: string;
  checkoutRef: string;
  staffUserId: string;
  actorRole: 'owner' | 'manager' | 'staff';
  /** stamps for this visit, 1..6 (+2/+3 at the counter, doubled on double-stamp days). Default 1. */
  quantity?: number;
  reason?: 'double_day' | 'bonus' | 'override_cooldown' | null;
  now?: number;
}

export interface VisitRow {
  id: string;
  tenant_id: string;
  location_id: string;
  member_id: string;
  checkout_ref: string;
  staff_user_id: string;
  status: 'recorded' | 'reversed';
  member_version: number;
  created_at: number;
  reversed_at: number | null;
  quantity: number;
}

export interface RedemptionRow {
  id: string;
  tenant_id: string;
  location_id: string;
  member_id: string;
  redemption_ref: string;
  stamps_used: number;
  reward_text: string;
  status: 'redeemed' | 'reversed';
  member_version: number;
  created_at: number;
  /** v3.2: thank-you stamps put on the next card with this redemption */
  bonus_stamps?: number;
  source?: 'staff' | 'customer';
}

export interface MemberState {
  id: string;
  tenant_id: string;
  program_id: string;
  stamps: number;
  version: number;
  wallet_synced_version: number;
  status: 'active' | 'deleted';
}

const isUnique = (e: unknown, table: string) =>
  e instanceof Error && /UNIQUE constraint failed/i.test(e.message) && e.message.includes(table);

function outboxFor(db: D1Database, memberIdSql: string, bind: unknown[], now: number) {
  // Inserts one wallet_sync job for the member chosen by memberIdSql, at its NEW version, or nothing.
  return db
    .prepare(
      `INSERT INTO outbox (id, tenant_id, member_id, kind, target_version, status, attempts, next_attempt_at, created_at, updated_at)
       SELECT ?, tenant_id, id, 'wallet_sync', version, 'pending', 0, ?, ?, ? FROM members WHERE id = (${memberIdSql})`,
    )
    .bind(newId('obx'), now, now, now, ...bind);
}

function auditFor(
  db: D1Database,
  a: { tenantId: string; actorUserId: string | null; actorRole: string; action: string; subjectType: string },
  subjectSql: string,
  bind: unknown[],
  detail: Record<string, unknown>,
  now: number,
) {
  return db
    .prepare(
      `INSERT INTO audit_events (id, tenant_id, actor_user_id, actor_role, action, subject_type, subject_id, detail_json, created_at)
       SELECT ?, ?, ?, ?, ?, ?, x.sid, ?, ? FROM (SELECT (${subjectSql}) AS sid) x WHERE x.sid IS NOT NULL`,
    )
    .bind(newId('aud'), a.tenantId, a.actorUserId, a.actorRole, a.action, a.subjectType, JSON.stringify(detail), now, ...bind);
}

export async function getMember(db: D1Database, tenantId: string, memberId: string): Promise<MemberState | null> {
  return db
    .prepare(
      `SELECT id, tenant_id, program_id, stamps, version, wallet_synced_version, status FROM members WHERE id = ? AND tenant_id = ?`,
    )
    .bind(memberId, tenantId)
    .first<MemberState>();
}

export type RecordVisitResult = { visit: VisitRow; duplicate: boolean; member: MemberState };

/** Award exactly one stamp for one paid checkout. Retrying the same checkout_ref is a no-op. */
export async function recordVisit(db: D1Database, v: VisitInput): Promise<RecordVisitResult> {
  const now = v.now ?? Date.now();
  const visitId = newId('vis');
  const qty = v.quantity ?? 1;
  if (!Number.isInteger(qty) || qty < 1 || qty > 6) throw new ApiError(400, 'VALIDATION_FAILED', 'quantity must be 1 to 6', [{ field: 'quantity', message: '1 to 6' }]);
  try {
    const res = await db.batch([
      db
        .prepare(
          `INSERT INTO visits (id, tenant_id, location_id, member_id, checkout_ref, staff_user_id, status, member_version, created_at, quantity, reason)
           SELECT ?, m.tenant_id, l.id, m.id, ?, ?, 'recorded', m.version + 1, ?, ?, ?
           FROM members m JOIN locations l ON l.tenant_id = m.tenant_id AND l.id = ? AND l.archived_at IS NULL
           JOIN programs p ON p.id = m.program_id AND p.tenant_id = m.tenant_id
           JOIN program_revisions pr ON pr.id = p.current_revision_id AND pr.tenant_id = p.tenant_id
           WHERE m.id = ? AND m.tenant_id = ? AND m.status = 'active' AND pr.kind NOT IN ('points','levels','prepaid','membership','visit_pack','coupon')`,
        )
        .bind(visitId, v.checkoutRef, v.staffUserId, now, qty, v.reason ?? null, v.locationId, v.memberId, v.tenantId),
      db
        .prepare(
          `UPDATE members SET stamps = stamps + ?, version = version + 1
           WHERE id = ? AND tenant_id = ? AND EXISTS (SELECT 1 FROM visits WHERE id = ?)`,
        )
        .bind(qty, v.memberId, v.tenantId, visitId),
      outboxFor(db, 'SELECT member_id FROM visits WHERE id = ?', [visitId], now),
      auditFor(
        db,
        { tenantId: v.tenantId, actorUserId: v.staffUserId, actorRole: v.actorRole, action: 'visit.recorded', subjectType: 'visit' },
        'SELECT id FROM visits WHERE id = ?',
        [visitId],
        { location_id: v.locationId, member_id: v.memberId, quantity: qty, ...(v.reason ? { reason: v.reason } : {}) },
        now,
      ),
    ]);
    if ((res[0]?.meta.changes ?? 0) === 0) {
      const current = await db.prepare(`SELECT pr.kind FROM members m JOIN programs p ON p.id = m.program_id AND p.tenant_id = m.tenant_id
        JOIN program_revisions pr ON pr.id = p.current_revision_id AND pr.tenant_id = p.tenant_id
        WHERE m.id = ? AND m.tenant_id = ? AND m.status = 'active'`).bind(v.memberId, v.tenantId).first<{ kind: string }>();
      if (current && blocksStampFallback(current.kind)) throw new ApiError(409, 'CONFLICT', 'This card is design-only. This checkout did not add any stamps.');
      throw notFound('Card not found for this shop');
    }
  } catch (e) {
    if (!isUnique(e, 'visits')) throw e;
    const existing = await db
      .prepare(`SELECT * FROM visits WHERE tenant_id = ? AND location_id = ? AND checkout_ref = ?`)
      .bind(v.tenantId, v.locationId, v.checkoutRef)
      .first<VisitRow>();
    if (!existing) throw e;
    if (existing.member_id !== v.memberId) {
      throw new ApiError(409, 'CONFLICT', 'This checkout was already stamped on a different card.');
    }
    const member = (await getMember(db, v.tenantId, v.memberId))!;
    return { visit: existing, duplicate: true, member };
  }
  const visit = (await db.prepare(`SELECT * FROM visits WHERE id = ?`).bind(visitId).first<VisitRow>())!;
  const member = (await getMember(db, v.tenantId, v.memberId))!;
  return { visit, duplicate: false, member };
}

export interface ReverseInput {
  tenantId: string;
  id: string;
  actorUserId: string;
  actorRole: 'owner' | 'manager' | 'staff';
  reason: string;
  /** staff may only reverse visits at their own location */
  locationScope?: string | null;
  now?: number;
}

/** Undo one paid visit. Fails if the stamp was already spent on a redeemed reward. */
export async function reverseVisit(db: D1Database, r: ReverseInput): Promise<{ visit: VisitRow; member: MemberState }> {
  const now = r.now ?? Date.now();
  const rid = newId('vrv');
  const loc = r.locationScope ?? null;
  const res = await db.batch([
    db
      .prepare(
        `UPDATE visits SET status = 'reversed', reversed_at = ?, reversed_by = ?, reversal_reason = ?, reversal_id = ?
         WHERE id = ? AND tenant_id = ? AND status = 'recorded' AND (? IS NULL OR location_id = ?)
           AND (SELECT stamps FROM members m WHERE m.id = visits.member_id AND m.tenant_id = visits.tenant_id) >= visits.quantity`,
      )
      .bind(now, r.actorUserId, r.reason, rid, r.id, r.tenantId, loc, loc),
    db
      .prepare(
        `UPDATE members SET stamps = stamps - (SELECT quantity FROM visits WHERE reversal_id = ?), version = version + 1
         WHERE id = (SELECT member_id FROM visits WHERE reversal_id = ?) AND tenant_id = ?`,
      )
      .bind(rid, rid, r.tenantId),
    outboxFor(db, 'SELECT member_id FROM visits WHERE reversal_id = ?', [rid], now),
    auditFor(
      db,
      { tenantId: r.tenantId, actorUserId: r.actorUserId, actorRole: r.actorRole, action: 'visit.reversed', subjectType: 'visit' },
      'SELECT id FROM visits WHERE reversal_id = ?',
      [rid],
      { reason: r.reason },
      now,
    ),
  ]);
  const visit = await db
    .prepare(`SELECT * FROM visits WHERE id = ? AND tenant_id = ?`)
    .bind(r.id, r.tenantId)
    .first<VisitRow & { reversal_id: string | null }>();
  if (!visit || (loc && visit.location_id !== loc)) throw notFound('Visit not found');
  if ((res[0]?.meta.changes ?? 0) === 0) {
    if (visit.status === 'reversed') throw new ApiError(409, 'ALREADY_REVERSED', 'This visit was already reversed.');
    throw new ApiError(
      409,
      'STAMP_ALREADY_SPENT',
      'This stamp was already used for a redeemed reward. Reverse the reward first (owner only).',
    );
  }
  const member = (await getMember(db, r.tenantId, visit.member_id))!;
  return { visit, member };
}

export interface RedeemInput {
  tenantId: string;
  locationId: string;
  memberId: string;
  redemptionRef: string;
  /** the staff user, or CUSTOMER_ACTOR for the customer's own swipe on the card page */
  staffUserId: string;
  actorRole: 'owner' | 'manager' | 'staff' | 'customer';
  /** v3.2: the shop's thank-you stamps (moment.thankYouStamps), capped at stamps_required - 1 by the SQL */
  bonusStamps?: number;
  now?: number;
}

/** staff_user_id of a redemption the customer made themselves (card page swipe); there is no users row for it. */
export const CUSTOMER_ACTOR = 'customer';

/** An unbiased draw from the published prize weights, held entirely on the server. */
function pickSpinPrize(raw: string | null): string {
  let input: unknown;
  try { input = JSON.parse(raw ?? '{}'); } catch { input = null; }
  const config = input == null ? null : parseKindConfig('spin', input);
  if (!config || !config.ok) throw new ApiError(409, 'CONFLICT', 'The published prize list could not be read. Ask the owner to review it.');
  const prizes = config.value.prizes;
  const total = prizes.reduce((sum, p) => sum + ODDS_WEIGHT[p.odds], 0);
  const ceiling = Math.floor(2 ** 32 / total) * total;
  const sample = new Uint32Array(1);
  do { crypto.getRandomValues(sample); } while (sample[0]! >= ceiling);
  let ticket = sample[0]! % total;
  for (const prize of prizes) {
    ticket -= ODDS_WEIGHT[prize.odds];
    if (ticket < 0) return prize.title;
  }
  throw new Error('Invalid published spin weights');
}

/** Spend `stamps_required` stamps on one reward (plus the shop's thank-you stamps on the next card). Same redemption_ref twice = one redemption. */
export async function redeemReward(
  db: D1Database,
  r: RedeemInput,
): Promise<{ redemption: RedemptionRow; duplicate: boolean; member: MemberState }> {
  const now = r.now ?? Date.now();
  const rid = newId('red');
  const current = await db.prepare(
    `SELECT pr.id, pr.kind, pr.config_json FROM members m
     JOIN programs p ON p.id = m.program_id AND p.tenant_id = m.tenant_id
     JOIN program_revisions pr ON pr.id = p.current_revision_id AND pr.tenant_id = p.tenant_id AND pr.program_id = p.id
     WHERE m.id = ? AND m.tenant_id = ? AND m.status = 'active'`,
  ).bind(r.memberId, r.tenantId).first<{ id: string; kind: string; config_json: string | null }>();
  // The prize and the stamp deduction commit in the same batch. The revision
  // condition prevents applying a draw from rules that changed before commit.
  const prize = current?.kind === 'spin' ? pickSpinPrize(current.config_json) : null;
  try {
    const res = await db.batch([
      db
        .prepare(
          `INSERT INTO redemptions (id, tenant_id, location_id, member_id, redemption_ref, stamps_used, reward_text, staff_user_id, status, member_version, created_at, bonus_stamps, source)
           SELECT ?, m.tenant_id, l.id, m.id, ?, pr.stamps_required, COALESCE(?, pr.reward_text), ?, 'redeemed', m.version + 1, ?, MIN(?, pr.stamps_required - 1), ?
           FROM members m
           JOIN programs p ON p.id = m.program_id AND p.tenant_id = m.tenant_id
           JOIN program_revisions pr ON pr.id = p.current_revision_id
           JOIN locations l ON l.tenant_id = m.tenant_id AND l.id = ? AND l.archived_at IS NULL
           WHERE m.id = ? AND m.tenant_id = ? AND m.status = 'active' AND pr.id = ? AND pr.kind NOT IN ('points','levels','prepaid','membership','visit_pack','coupon') AND m.stamps >= pr.stamps_required`,
        )
        .bind(rid, r.redemptionRef, prize, r.staffUserId, now, Math.max(0, Math.min(5, Math.floor(r.bonusStamps ?? 0))), r.actorRole === 'customer' ? 'customer' : 'staff', r.locationId, r.memberId, r.tenantId, current?.id ?? null),
      db
        .prepare(
          `UPDATE members SET stamps = stamps - (SELECT stamps_used - bonus_stamps FROM redemptions WHERE id = ?), version = version + 1
           WHERE id = ? AND tenant_id = ? AND EXISTS (SELECT 1 FROM redemptions WHERE id = ?)`,
        )
        .bind(rid, r.memberId, r.tenantId, rid),
      outboxFor(db, 'SELECT member_id FROM redemptions WHERE id = ?', [rid], now),
      auditFor(
        db,
        { tenantId: r.tenantId, actorUserId: r.staffUserId, actorRole: r.actorRole, action: 'reward.redeemed', subjectType: 'redemption' },
        'SELECT id FROM redemptions WHERE id = ?',
        [rid],
        { location_id: r.locationId, member_id: r.memberId },
        now,
      ),
    ]);
    if ((res[0]?.meta.changes ?? 0) === 0) {
      // A replay of an already-applied redemption no longer passes the stamps guard, so it inserts
      // nothing instead of hitting the unique key: treat an existing ref as the idempotent result.
      const prior = await db
        .prepare(`SELECT * FROM redemptions WHERE tenant_id = ? AND redemption_ref = ?`)
        .bind(r.tenantId, r.redemptionRef)
        .first<RedemptionRow>();
      if (prior) {
        if (prior.member_id !== r.memberId) throw new ApiError(409, 'CONFLICT', 'This redemption reference belongs to a different card.');
        return { redemption: prior, duplicate: true, member: (await getMember(db, r.tenantId, r.memberId))! };
      }
      if (current && blocksStampFallback(current.kind)) throw new ApiError(409, 'CONFLICT', 'This card is design-only. No reward was redeemed.');
      const m = await getMember(db, r.tenantId, r.memberId);
      if (!m || m.status !== 'active') throw notFound('Card not found for this shop');
      const loc = await db
        .prepare(`SELECT 1 FROM locations WHERE id = ? AND tenant_id = ? AND archived_at IS NULL`)
        .bind(r.locationId, r.tenantId)
        .first();
      if (!loc) throw notFound('Location not found');
      const latest = await db.prepare('SELECT current_revision_id FROM programs WHERE id = ? AND tenant_id = ?')
        .bind(m.program_id, r.tenantId).first<{ current_revision_id: string }>();
      if (latest?.current_revision_id !== current?.id) {
        throw new ApiError(409, 'CONFLICT', 'The shop changed its card. Check the latest settings before trying again.');
      }
      throw new ApiError(409, 'NO_REWARD_AVAILABLE', 'No reward is ready on this card yet.');
    }
  } catch (e) {
    if (!isUnique(e, 'redemptions')) throw e;
    const existing = await db
      .prepare(`SELECT * FROM redemptions WHERE tenant_id = ? AND redemption_ref = ?`)
      .bind(r.tenantId, r.redemptionRef)
      .first<RedemptionRow>();
    if (!existing) throw e;
    if (existing.member_id !== r.memberId) {
      throw new ApiError(409, 'CONFLICT', 'This redemption reference belongs to a different card.');
    }
    return { redemption: existing, duplicate: true, member: (await getMember(db, r.tenantId, r.memberId))! };
  }
  const redemption = (await db.prepare(`SELECT * FROM redemptions WHERE id = ?`).bind(rid).first<RedemptionRow>())!;
  const member = (await getMember(db, r.tenantId, r.memberId))!;
  // Claiming the main reward starts the next gift cycle. Carried stamps may
  // already meet its milestone, even when no thank-you stamps were added.
  // settleGift checks the active member, current rules and unique cycle again.
  if ((current?.kind === 'stamps' || current?.kind === 'spin') && member.stamps >= 2) {
    await settleGift(db, r.tenantId, r.memberId, now).catch(() => null);
  }
  return { redemption, duplicate: false, member };
}

/** Owner-only: put a mistaken redemption's stamps back. */
export async function reverseRedemption(
  db: D1Database,
  r: ReverseInput,
): Promise<{ redemption: RedemptionRow; member: MemberState }> {
  const now = r.now ?? Date.now();
  const rid = newId('rrv');
  const res = await db.batch([
    db
      .prepare(
        `UPDATE redemptions SET status = 'reversed', reversed_at = ?, reversed_by = ?, reversal_id = ?
         WHERE id = ? AND tenant_id = ? AND status = 'redeemed'`,
      )
      .bind(now, r.actorUserId, rid, r.id, r.tenantId),
    db
      .prepare(
        `UPDATE members SET stamps = MAX(0, stamps + (SELECT stamps_used - bonus_stamps FROM redemptions WHERE reversal_id = ?)), version = version + 1
         WHERE id = (SELECT member_id FROM redemptions WHERE reversal_id = ?) AND tenant_id = ?`,
      )
      .bind(rid, rid, r.tenantId),
    outboxFor(db, 'SELECT member_id FROM redemptions WHERE reversal_id = ?', [rid], now),
    auditFor(
      db,
      { tenantId: r.tenantId, actorUserId: r.actorUserId, actorRole: r.actorRole, action: 'reward.reversed', subjectType: 'redemption' },
      'SELECT id FROM redemptions WHERE reversal_id = ?',
      [rid],
      { reason: r.reason },
      now,
    ),
  ]);
  const red = await db
    .prepare(`SELECT * FROM redemptions WHERE id = ? AND tenant_id = ?`)
    .bind(r.id, r.tenantId)
    .first<RedemptionRow>();
  if (!red) throw notFound('Redemption not found');
  if ((res[0]?.meta.changes ?? 0) === 0) throw new ApiError(409, 'ALREADY_REVERSED', 'This reward was already reversed.');
  return { redemption: red, member: (await getMember(db, r.tenantId, red.member_id))! };
}

export async function audit(
  db: D1Database,
  e: {
    tenantId: string;
    actorUserId: string | null;
    actorRole: string;
    action: string;
    subjectType: string;
    subjectId: string;
    detail?: Record<string, unknown>;
  },
  now = Date.now(),
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO audit_events (id, tenant_id, actor_user_id, actor_role, action, subject_type, subject_id, detail_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(newId('aud'), e.tenantId, e.actorUserId, e.actorRole, e.action, e.subjectType, e.subjectId, JSON.stringify(e.detail ?? {}), now)
    .run();
}
