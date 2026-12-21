/**
 * "A gift on the way" (v3.2): when a card reaches the shop's gift stamp (Card > Gift on the way), the customer earns
 * the gift once for that card (reward cycle). It shows on their card page and at the counter until staff give it.
 */
import { id as newId } from '../lib/crypto';
import { getRevision, revisionV2 } from './programs';

export interface GiftState { id: string; text: string; atStamp: number; earnedAt: number; usedAt: number | null }

async function giftConfig(db: D1Database, tenantId: string, programId: string): Promise<{ revisionId: string; text: string; atStamp: number } | null> {
  const p = await db.prepare(`SELECT current_revision_id FROM programs WHERE id = ? AND tenant_id = ?`).bind(programId, tenantId).first<{ current_revision_id: string | null }>();
  if (!p?.current_revision_id) return null;
  const rev = await getRevision(db, p.current_revision_id);
  if (!rev) return null;
  const v2 = revisionV2(rev);
  if (v2.kind !== 'stamps' && v2.kind !== 'spin') return null;
  const g = (v2.config as { gift?: { on: boolean; text: string; atStamp: number | null }; stamps?: number }).gift;
  if (!g?.on) return null;
  const stamps = (v2.config as { stamps?: number }).stamps ?? 8;
  return { revisionId: rev.id, text: g.text, atStamp: g.atStamp ?? Math.max(2, Math.round(stamps / 2)) };
}

/** After a stamp: earn the gift if the card just reached the gift stamp. Returns the gift when it was earned now. */
export async function settleGift(db: D1Database, tenantId: string, memberId: string, now = Date.now()): Promise<GiftState | null> {
  const m = await db.prepare(`SELECT program_id, stamps FROM members WHERE id = ? AND tenant_id = ? AND status = 'active'`).bind(memberId, tenantId).first<{ program_id: string; stamps: number }>();
  if (!m) return null;
  const g = await giftConfig(db, tenantId, m.program_id);
  if (!g || m.stamps < g.atStamp) return null;
  const id = newId('gft');
  // Compute the cycle and re-check the live balance in the same statement as the insert.
  const r = await db.prepare(`INSERT INTO gifts (id, tenant_id, member_id, cycle, gift_text, at_stamp, earned_at)
    SELECT ?, m.tenant_id, m.id, (SELECT COUNT(*) FROM redemptions r WHERE r.tenant_id = m.tenant_id AND r.member_id = m.id AND r.status = 'redeemed'), ?, ?, ?
    FROM members m JOIN programs p ON p.id = m.program_id AND p.tenant_id = m.tenant_id
    WHERE m.id = ? AND m.tenant_id = ? AND m.status = 'active' AND m.stamps >= ? AND p.current_revision_id = ?
    ON CONFLICT(tenant_id, member_id, cycle) DO NOTHING`)
    .bind(id, g.text, g.atStamp, now, memberId, tenantId, g.atStamp, g.revisionId).run();
  return r.meta.changes > 0 ? { id, text: g.text, atStamp: g.atStamp, earnedAt: now, usedAt: null } : null;
}

/** The next gift the counter can give. If a stamp was undone, the current-cycle gift waits for the threshold again.
 * A previous cycle's earned gift remains claimable after the main reward is used. */
export async function openGift(db: D1Database, tenantId: string, memberId: string): Promise<GiftState | null> {
  const r = await db.prepare(`WITH state AS (
    SELECT m.stamps, (SELECT COUNT(*) FROM redemptions r WHERE r.tenant_id = m.tenant_id AND r.member_id = m.id AND r.status = 'redeemed') AS cycle
    FROM members m WHERE m.tenant_id = ? AND m.id = ? AND m.status = 'active'
  ) SELECT g.id, g.gift_text, g.at_stamp, g.earned_at, g.used_at FROM gifts g CROSS JOIN state s
    WHERE g.tenant_id = ? AND g.member_id = ? AND g.used_at IS NULL
      AND (g.cycle < s.cycle OR (g.cycle = s.cycle AND s.stamps >= g.at_stamp))
    ORDER BY g.cycle ASC LIMIT 1`)
    .bind(tenantId, memberId, tenantId, memberId).first<{ id: string; gift_text: string; at_stamp: number; earned_at: number; used_at: number | null }>();
  return r ? { id: r.id, text: r.gift_text, atStamp: r.at_stamp, earnedAt: r.earned_at, usedAt: r.used_at } : null;
}

/** Only an already-collected gift in this reward cycle, so an old receipt cannot conceal a new milestone. */
export async function collectedGift(db: D1Database, tenantId: string, memberId: string, cycle: number): Promise<{ text: string; atStamp: number } | null> {
  const row = await db.prepare(`SELECT gift_text, at_stamp FROM gifts WHERE tenant_id = ? AND member_id = ? AND cycle = ? AND used_at IS NOT NULL`)
    .bind(tenantId, memberId, cycle).first<{ gift_text: string; at_stamp: number }>();
  return row ? { text: row.gift_text, atStamp: row.at_stamp } : null;
}

/** Staff give the gift once. Re-check the active card, balance and cycle atomically against undo and duplicate claims. */
export async function useGift(db: D1Database, tenantId: string, memberId: string, giftId: string, userId: string, now = Date.now()): Promise<boolean> {
  const r = await db.prepare(`WITH state AS (
    SELECT m.stamps, (SELECT COUNT(*) FROM redemptions r WHERE r.tenant_id = m.tenant_id AND r.member_id = m.id AND r.status = 'redeemed') AS cycle
    FROM members m WHERE m.tenant_id = ? AND m.id = ? AND m.status = 'active'
  ) UPDATE gifts SET used_at = ?, used_by = ?
    WHERE id = ? AND tenant_id = ? AND member_id = ? AND used_at IS NULL
      AND EXISTS (SELECT 1 FROM state s WHERE gifts.cycle < s.cycle OR (gifts.cycle = s.cycle AND s.stamps >= gifts.at_stamp))`)
    .bind(tenantId, memberId, now, userId, giftId, tenantId, memberId).run();
  return r.meta.changes > 0;
}
