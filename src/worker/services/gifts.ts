/**
 * "A gift on the way" (v3.2): when a card reaches the shop's gift stamp (Card > Gift on the way), the customer earns
 * the gift once for that card (reward cycle). It shows on their card page and at the counter until staff give it.
 */
import { id as newId } from '../lib/crypto';
import { getRevision, revisionV2 } from './programs';

export interface GiftState { id: string; text: string; atStamp: number; earnedAt: number; usedAt: number | null }

async function giftConfig(db: D1Database, programId: string): Promise<{ on: boolean; text: string; atStamp: number } | null> {
  const p = await db.prepare(`SELECT current_revision_id FROM programs WHERE id = ?`).bind(programId).first<{ current_revision_id: string | null }>();
  if (!p?.current_revision_id) return null;
  const rev = await getRevision(db, p.current_revision_id);
  if (!rev) return null;
  const v2 = revisionV2(rev);
  if (v2.kind !== 'stamps' && v2.kind !== 'spin') return null;
  const g = (v2.config as { gift?: { on: boolean; text: string; atStamp: number | null }; stamps?: number }).gift;
  if (!g?.on) return null;
  const stamps = (v2.config as { stamps?: number }).stamps ?? 8;
  return { on: true, text: g.text, atStamp: g.atStamp ?? Math.max(2, Math.round(stamps / 2)) };
}

const cycleOf = async (db: D1Database, tenantId: string, memberId: string) =>
  (await db.prepare(`SELECT COUNT(*) AS n FROM redemptions WHERE tenant_id = ? AND member_id = ? AND status = 'redeemed'`).bind(tenantId, memberId).first<{ n: number }>())?.n ?? 0;

/** After a stamp: earn the gift if the card just reached the gift stamp. Returns the gift when it was earned now. */
export async function settleGift(db: D1Database, tenantId: string, memberId: string, now = Date.now()): Promise<GiftState | null> {
  const m = await db.prepare(`SELECT program_id, stamps FROM members WHERE id = ? AND tenant_id = ? AND status = 'active'`).bind(memberId, tenantId).first<{ program_id: string; stamps: number }>();
  if (!m) return null;
  const g = await giftConfig(db, m.program_id);
  if (!g || m.stamps < g.atStamp) return null;
  const cycle = await cycleOf(db, tenantId, memberId);
  const id = newId('gft');
  const r = await db.prepare(`INSERT INTO gifts (id, tenant_id, member_id, cycle, gift_text, at_stamp, earned_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(tenant_id, member_id, cycle) DO NOTHING`)
    .bind(id, tenantId, memberId, cycle, g.text, g.atStamp, now).run();
  return r.meta.changes > 0 ? { id, text: g.text, atStamp: g.atStamp, earnedAt: now, usedAt: null } : null;
}

/** The gift waiting on this card (earned, not yet given), if any. */
export async function openGift(db: D1Database, tenantId: string, memberId: string): Promise<GiftState | null> {
  const r = await db.prepare(`SELECT id, gift_text, at_stamp, earned_at, used_at FROM gifts WHERE tenant_id = ? AND member_id = ? AND used_at IS NULL ORDER BY earned_at DESC LIMIT 1`)
    .bind(tenantId, memberId).first<{ id: string; gift_text: string; at_stamp: number; earned_at: number; used_at: number | null }>();
  return r ? { id: r.id, text: r.gift_text, atStamp: r.at_stamp, earnedAt: r.earned_at, usedAt: r.used_at } : null;
}

/** Staff give the gift: once. */
export async function useGift(db: D1Database, tenantId: string, memberId: string, giftId: string, userId: string, now = Date.now()): Promise<boolean> {
  const r = await db.prepare(`UPDATE gifts SET used_at = ?, used_by = ? WHERE id = ? AND tenant_id = ? AND member_id = ? AND used_at IS NULL`).bind(now, userId, giftId, tenantId, memberId).run();
  return r.meta.changes > 0;
}
