/**
 * Bring a friend (v3.2) and join-source attribution.
 *  - Each customer gets one invite code (referrals row with referred_customer_id NULL), shown on their card page as
 *    <join link>?ref=CODE when the shop has Bring a friend on.
 *  - A friend who joins with ?ref=CODE is linked (status 'joined', customers.referred_by, source 'friend').
 *  - When staff (or the counter tablet) record the friend's FIRST stamp, both cards get the shop's extra stamps,
 *    once, while the inviter is under the shop's "most rewards per customer" cap (status 'rewarded').
 */
import { sha256Hex } from '../lib/crypto';
import { id as newId } from '../lib/crypto';
import { loadSettings } from '../routes/v2';
import { grantBonus } from './auto-run';

export const JOIN_SOURCES = ['poster', 'website', 'story', 'station', 'friend', 'direct'] as const;
export type JoinSource = (typeof JOIN_SOURCES)[number];
export const sourceOf = (s: unknown): JoinSource => (JOIN_SOURCES as readonly string[]).includes(String(s)) ? (s as JoinSource) : 'direct';
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
export const REF_CODE_RE = /^[A-Z2-9]{6}$/;

export async function countJoinView(db: D1Database, tenantId: string, source: JoinSource, now = Date.now()) {
  const day = new Date(now).toISOString().slice(0, 10);
  await db.prepare(`INSERT INTO join_views (tenant_id, source, day, n) VALUES (?, ?, ?, 1) ON CONFLICT(tenant_id, source, day) DO UPDATE SET n = n + 1`).bind(tenantId, source, day).run();
}

/** The customer's own invite code (stable; created on first use). */
export async function inviteCode(db: D1Database, tenantId: string, customerId: string, now = Date.now()): Promise<string> {
  const hit = await db.prepare(`SELECT code FROM referrals WHERE tenant_id = ? AND referrer_customer_id = ? AND referred_customer_id IS NULL LIMIT 1`).bind(tenantId, customerId).first<{ code: string }>();
  if (hit) return hit.code;
  for (let attempt = 0; attempt < 4; attempt++) {
    const h = await sha256Hex(`${tenantId}|${customerId}|${attempt}`);
    const code = Array.from({ length: 6 }, (_, i) => CODE_ALPHABET[parseInt(h.slice(i * 2, i * 2 + 2), 16) % CODE_ALPHABET.length]).join('');
    const r = await db.prepare(`INSERT INTO referrals (id, tenant_id, referrer_customer_id, referred_customer_id, code, status, created_at) VALUES (?, ?, ?, NULL, ?, 'invited', ?) ON CONFLICT DO NOTHING`)
      .bind(newId('ref'), tenantId, customerId, code, now).run();
    if (r.meta.changes > 0) return code;
    const again = await db.prepare(`SELECT code FROM referrals WHERE tenant_id = ? AND referrer_customer_id = ? AND referred_customer_id IS NULL LIMIT 1`).bind(tenantId, customerId).first<{ code: string }>();
    if (again) return again.code;
  }
  throw new Error('invite code collision');
}

/** Link a new customer to the inviter behind ?ref=CODE (same shop, not themselves, Bring a friend on). */
export async function linkReferral(db: D1Database, tenantId: string, newCustomerId: string, code: string, now = Date.now()): Promise<boolean> {
  if (!REF_CODE_RE.test(code)) return false;
  const s = await loadSettings(db, tenantId);
  if (!s.friends.on) return false;
  const inv = await db.prepare(`SELECT referrer_customer_id FROM referrals WHERE tenant_id = ? AND code = ? AND referred_customer_id IS NULL`).bind(tenantId, code).first<{ referrer_customer_id: string }>();
  if (!inv || inv.referrer_customer_id === newCustomerId) return false;
  await db.batch([
    db.prepare(`INSERT INTO referrals (id, tenant_id, referrer_customer_id, referred_customer_id, code, status, created_at) VALUES (?, ?, ?, ?, ?, 'joined', ?) ON CONFLICT DO NOTHING`)
      .bind(newId('ref'), tenantId, inv.referrer_customer_id, newCustomerId, code, now),
    db.prepare(`UPDATE customers SET referred_by = ?, source = 'friend' WHERE id = ? AND tenant_id = ? AND referred_by IS NULL`).bind(inv.referrer_customer_id, newCustomerId, tenantId),
  ]);
  return true;
}

/** After a recorded visit: the friend's first stamp gives both of them the extra stamps (once, under the cap). */
export async function settleReferral(db: D1Database, tenantId: string, memberId: string, now = Date.now()): Promise<{ rewarded: boolean; referrerMemberId?: string }> {
  const row = await db.prepare(
    `SELECT r.id, r.referrer_customer_id, m.customer_id FROM members m JOIN referrals r ON r.tenant_id = m.tenant_id AND r.referred_customer_id = m.customer_id
     WHERE m.id = ? AND m.tenant_id = ? AND r.status = 'joined' LIMIT 1`,
  ).bind(memberId, tenantId).first<{ id: string; referrer_customer_id: string; customer_id: string }>();
  if (!row) return { rewarded: false };
  const s = await loadSettings(db, tenantId);
  if (!s.friends.on) return { rewarded: false };
  const done = (await db.prepare(`SELECT COUNT(*) AS n FROM referrals WHERE tenant_id = ? AND referrer_customer_id = ? AND status = 'rewarded'`).bind(tenantId, row.referrer_customer_id).first<{ n: number }>())?.n ?? 0;
  // Claim the referral first (one winner under concurrency), then add the stamps.
  const claim = await db.prepare(`UPDATE referrals SET status = ?, rewarded_at = ? WHERE id = ? AND status = 'joined'`).bind(done < s.friends.maxRewards ? 'rewarded' : 'visited', now, row.id).run();
  if (claim.meta.changes === 0 || done >= s.friends.maxRewards) return { rewarded: false };
  const inviter = await db.prepare(`SELECT id FROM members WHERE tenant_id = ? AND customer_id = ? AND status = 'active' ORDER BY created_at LIMIT 1`).bind(tenantId, row.referrer_customer_id).first<{ id: string }>();
  const q = s.friends.extraStamps;
  await grantBonus(db, { tenantId, memberId, quantity: q, ref: `friend:${row.id}:new`, sourceId: row.id, reason: 'friend_joined', now });
  if (inviter) await grantBonus(db, { tenantId, memberId: inviter.id, quantity: q, ref: `friend:${row.id}:inviter`, sourceId: row.id, reason: 'brought_a_friend', now });
  return { rewarded: true, referrerMemberId: inviter?.id };
}
