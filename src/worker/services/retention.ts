/**
 * Retention jobs (v5) that make the privacy draft true (docs/privacy/RETENTION-DELETION-EXPORT.md, P1/P2):
 *  - a card with no visit for 24 months (and created more than 24 months ago) is deleted the same way a customer
 *    deletes it: code and link scrubbed, personal details cleared, pseudonymous ledger kept (decision pending legal)
 *  - operational logs older than 30 days: finished webhook deliveries, booking-link clicks, checkout timings,
 *    wallet message send records, rate-limit buckets / idempotency keys / sessions (already shorter)
 *  - shops closed by their owner (tenants.deleted_at) are purged 30 days after closing (services/shop-delete.ts)
 * Runs from the 5-minute cron in small batches so one run never exceeds the Worker's CPU budget.
 * Shop activity (audit_events) is NOT in "logs": its period is a legal decision (OPEN-ISSUES O2/O3), proposed 24 months.
 */
import { deleteMember } from './programs';
import { purgeClosedShops } from './shop-delete';

export const CARD_INACTIVE_MS = 730 * 24 * 3600_000; // 24 months (730 days)
export const LOG_RETENTION_MS = 30 * 24 * 3600_000;
export const RETENTION_BATCH = 50;

export interface RetentionReport { cardsDeleted: number; logsDeleted: number; shopsPurged: number }

export async function runRetention(db: D1Database, now = Date.now()): Promise<RetentionReport> {
  const cutoff = now - CARD_INACTIVE_MS;
  const stale = await db.prepare(
    `SELECT id, tenant_id FROM members WHERE status = 'active' AND created_at < ? AND COALESCE(last_visit_at, created_at) < ? LIMIT ?`,
  ).bind(cutoff, cutoff, RETENTION_BATCH).all<{ id: string; tenant_id: string }>();
  let cardsDeleted = 0;
  for (const m of stale.results) {
    await deleteMember(db, { tenantId: m.tenant_id, memberId: m.id, actorRole: 'system', actorUserId: null, now });
    cardsDeleted++;
  }
  const logCut = now - LOG_RETENTION_MS;
  const res = await db.batch([
    db.prepare(`DELETE FROM webhook_deliveries WHERE status IN ('succeeded','dead') AND created_at < ?`).bind(logCut),
    db.prepare(`DELETE FROM booking_clicks WHERE created_at < ?`).bind(logCut),
    db.prepare(`DELETE FROM checkout_timings WHERE created_at < ?`).bind(logCut),
    db.prepare(`DELETE FROM wallet_messages WHERE created_at < ? AND status <> 'sent'`).bind(logCut),
    // ROADMAP-2 Phase 1: a used tablet code only matters for ~40 s; keep a day for support, then drop it
    db.prepare(`DELETE FROM station_code_uses WHERE created_at < ?`).bind(now - 86400_000),
  ]);
  const logsDeleted = res.reduce((n, r) => n + (r.meta.changes ?? 0), 0);
  const shopsPurged = await purgeClosedShops(db, now);
  return { cardsDeleted, logsDeleted, shopsPurged };
}
