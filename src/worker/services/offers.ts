/**
 * Tracked offers (v3.2, FV parity: "dated offers marked used by staff with redemption counts"). A message sent with an
 * offer adds it to each card in the audience, for one use, until its last day. It shows on the card page and at the
 * counter; staff mark it used once. Stored in customer_rewards (source_type 'campaign').
 * A reward that was ready when the shop switched card kind is carried over the same way (source_type 'rule',
 * services/card-switch.ts), so it shows and is used exactly like an offer.
 */
import { id as newId } from '../lib/crypto';

export interface OpenOffer { id: string; title: string; expiresAt: number | null; issuedAt: number }

export async function issueCampaignOffers(db: D1Database, a: { tenantId: string; campaignId: string; title: string; expiresAt: number | null; members: { id: string; customer_id: string | null }[]; now: number }) {
  const stmts = a.members
    .filter((m) => m.customer_id)
    .map((m) =>
      db.prepare(`INSERT INTO customer_rewards (id, tenant_id, customer_id, member_id, title, source_type, source_id, status, issued_at, expires_at) VALUES (?, ?, ?, ?, ?, 'campaign', ?, 'issued', ?, ?) ON CONFLICT DO NOTHING`)
        .bind(newId('cof'), a.tenantId, m.customer_id, m.id, a.title.slice(0, 120), a.campaignId, a.now, a.expiresAt),
    );
  for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));
  return stmts.length;
}

export async function openOffers(db: D1Database, tenantId: string, memberId: string, now = Date.now()): Promise<OpenOffer[]> {
  const r = await db.prepare(`SELECT id, title, expires_at, issued_at FROM customer_rewards WHERE tenant_id = ? AND member_id = ? AND status = 'issued' AND source_type IN ('campaign', 'rule') AND (expires_at IS NULL OR expires_at >= ?) ORDER BY issued_at DESC LIMIT 10`)
    .bind(tenantId, memberId, now).all<{ id: string; title: string; expires_at: number | null; issued_at: number }>();
  return r.results.map((x) => ({ id: x.id, title: x.title, expiresAt: x.expires_at, issuedAt: x.issued_at }));
}

export async function useOffer(db: D1Database, tenantId: string, memberId: string, offerId: string, now = Date.now()): Promise<boolean> {
  const r = await db.prepare(`UPDATE customer_rewards SET status = 'redeemed', redeemed_at = ? WHERE id = ? AND tenant_id = ? AND member_id = ? AND status = 'issued' AND (expires_at IS NULL OR expires_at >= ?)`).bind(now, offerId, tenantId, memberId, now).run();
  return r.meta.changes > 0;
}

/** Offer end: the last day, end of day in the shop's time zone (approximated to the UTC offset at that moment). */
export function offerExpiry(lastDay: string, tz: string): number | null {
  const base = Date.parse(`${lastDay}T23:59:59Z`);
  if (!Number.isFinite(base)) return null;
  const local = new Date(new Date(base).toLocaleString('en-US', { timeZone: tz }));
  const utc = new Date(new Date(base).toLocaleString('en-US', { timeZone: 'UTC' }));
  return base - (local.getTime() - utc.getTime());
}
