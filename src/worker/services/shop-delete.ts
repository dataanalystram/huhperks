/**
 * Close a shop (owner only, v5) — export first, then close, then purge after 30 days.
 *  1. The owner downloads the shop's export (GET /api/t/:tid/export writes a `tenant.exported` audit row).
 *  2. Close: refused unless an export was taken in the last 24 hours and the owner types the shop's name.
 *     tenants.deleted_at is set (every tenant route then answers 404 for everyone, requireRole), programs are paused
 *     (joins stop), staff access, invites, counter tablets and webhooks are switched off.
 *  3. Purge (cron, 30 days after closing): personal data and media are removed: customers' details, card codes and
 *     links scrubbed, uploaded logos/photos deleted, settings, tablets, webhooks, Apple registrations deleted.
 *     The pseudonymous, append-only ledger and event rows remain (no names, codes or links); how long they stay is a
 *     legal decision (docs/privacy/RETENTION-DELETION-EXPORT.md).
 */
import { id as newId } from '../lib/crypto';

export const CLOSE_EXPORT_WINDOW_MS = 24 * 3600_000;
export const PURGE_AFTER_MS = 30 * 24 * 3600_000;

export async function exportedRecently(db: D1Database, tenantId: string, now = Date.now()): Promise<boolean> {
  const r = await db.prepare(`SELECT 1 FROM audit_events WHERE tenant_id = ? AND action = 'tenant.exported' AND created_at > ? LIMIT 1`).bind(tenantId, now - CLOSE_EXPORT_WINDOW_MS).first();
  return !!r;
}

export async function closeShop(db: D1Database, a: { tenantId: string; userId: string; now?: number }) {
  const now = a.now ?? Date.now();
  const t = a.tenantId;
  const res = await db.batch([
    db.prepare(`UPDATE tenants SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL`).bind(now, t),
    db.prepare(`UPDATE programs SET status = 'paused' WHERE tenant_id = ?`).bind(t),
    db.prepare(`UPDATE tenant_users SET revoked_at = ? WHERE tenant_id = ? AND role <> 'owner' AND revoked_at IS NULL`).bind(now, t),
    db.prepare(`UPDATE invites SET revoked_at = ? WHERE tenant_id = ? AND accepted_at IS NULL AND revoked_at IS NULL`).bind(now, t),
    db.prepare(`UPDATE stations SET revoked_at = ? WHERE tenant_id = ? AND revoked_at IS NULL`).bind(now, t),
    db.prepare(`UPDATE webhook_endpoints SET status = 'disabled', updated_at = ? WHERE tenant_id = ?`).bind(now, t),
    db.prepare(`INSERT INTO audit_events (id, tenant_id, actor_user_id, actor_role, action, subject_type, subject_id, detail_json, created_at) VALUES (?, ?, ?, 'owner', 'tenant.closed', 'tenant', ?, '{}', ?)`).bind(newId('aud'), t, a.userId, t, now),
  ]);
  return (res[0]?.meta.changes ?? 0) > 0;
}

/** Scrub shops closed more than 30 days ago (a few per cron run). Returns how many were purged. */
export async function purgeClosedShops(db: D1Database, now = Date.now(), limit = 2): Promise<number> {
  const due = await db.prepare(`SELECT id FROM tenants WHERE deleted_at IS NOT NULL AND deleted_at < ? AND id NOT IN (SELECT subject_id FROM audit_events WHERE action = 'tenant.purged') LIMIT ?`)
    .bind(now - PURGE_AFTER_MS, limit).all<{ id: string }>();
  for (const { id: t } of due.results) {
    await db.batch([
      db.prepare(`UPDATE members SET status = 'deleted', deleted_at = COALESCE(deleted_at, ?), member_code = 'purged-' || id, link_token_hash = 'purged-' || id WHERE tenant_id = ?`).bind(now, t),
      db.prepare(`UPDATE customers SET first_name = NULL, email = NULL, birthday_month = NULL, birthday_day = NULL, notes = NULL, consent_at = NULL, marketing_consent_at = NULL, marketing_consent_version = NULL, deleted_at = COALESCE(deleted_at, ?) WHERE tenant_id = ?`).bind(now, t),
      db.prepare(`DELETE FROM media_chunks WHERE tenant_id = ?`).bind(t),
      db.prepare(`UPDATE media SET deleted_at = COALESCE(deleted_at, ?) WHERE tenant_id = ?`).bind(now, t),
      db.prepare(`DELETE FROM apple_registrations WHERE tenant_id = ?`).bind(t),
      db.prepare(`DELETE FROM apple_devices WHERE tenant_id = ?`).bind(t),
      db.prepare(`DELETE FROM webhook_deliveries WHERE tenant_id = ?`).bind(t),
      db.prepare(`DELETE FROM feedback WHERE tenant_id = ?`).bind(t),
      db.prepare(`UPDATE tenants SET name = 'Closed shop' WHERE id = ?`).bind(t),
      db.prepare(`INSERT INTO audit_events (id, tenant_id, actor_user_id, actor_role, action, subject_type, subject_id, detail_json, created_at) VALUES (?, ?, NULL, 'system', 'tenant.purged', 'tenant', ?, '{}', ?)`).bind(newId('aud'), t, t, now),
    ]);
  }
  return due.results.length;
}
