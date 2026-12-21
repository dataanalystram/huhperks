/**
 * Owner data export (portability). Contains the shop's own business records.
 * Excludes secrets: card link token hashes, session data, password hashes, full member codes
 * (only the last 4 characters, enough to match a customer at the counter).
 */
export async function exportTenant(db: D1Database, tenantId: string) {
  const all = async <T = Record<string, unknown>>(sql: string) => (await db.prepare(sql).bind(tenantId).all<T>()).results;
  const tenant = await db.prepare(`SELECT id, name, country, language, currency, timezone, created_at FROM tenants WHERE id = ?`).bind(tenantId).first();
  return {
    format: 'huhperks-export/1',
    exportedAt: new Date().toISOString(),
    tenant,
    locations: await all(`SELECT id, name, address, created_at, archived_at FROM locations WHERE tenant_id = ?`),
    programs: await all(`SELECT id, status, join_code, current_revision_id, created_at FROM programs WHERE tenant_id = ?`),
    programRevisions: await all(
      `SELECT id, program_id, revision, template, shop_name, accent, stamp_icon, stamps_required, reward_text, reward_terms, booking_url, created_at
       FROM program_revisions WHERE tenant_id = ? ORDER BY revision`,
    ),
    // ROADMAP-2 Phase 1: each card's consent status (details kept / separate marketing consent with its wording version)
    members: await all(
      `SELECT m.id, substr(m.member_code, -4) AS member_code_tail, m.stamps, m.status, m.created_at, m.deleted_at,
              cu.consent_at AS details_consent_at, cu.marketing_consent_at, cu.marketing_consent_version
       FROM members m LEFT JOIN customers cu ON cu.id = m.customer_id AND cu.tenant_id = m.tenant_id WHERE m.tenant_id = ?`,
    ),
    visits: await all<{ id: string; member_code_tail: string; location_id: string; checkout_ref: string; status: string; created_at: number; marketing_consent_at: number | null; marketing_consent_version: string | null }>(
      `SELECT v.id, v.member_id, substr(m.member_code, -4) AS member_code_tail, v.location_id, v.checkout_ref, v.status, v.created_at, v.reversed_at, v.reversal_reason,
              cu.marketing_consent_at, cu.marketing_consent_version
       FROM visits v JOIN members m ON m.id = v.member_id AND m.tenant_id = v.tenant_id
       LEFT JOIN customers cu ON cu.id = m.customer_id AND cu.tenant_id = m.tenant_id AND cu.deleted_at IS NULL
       WHERE v.tenant_id = ? ORDER BY v.created_at`,
    ),
    redemptions: await all(
      `SELECT id, member_id, location_id, redemption_ref, stamps_used, reward_text, status, created_at, reversed_at FROM redemptions WHERE tenant_id = ? ORDER BY created_at`,
    ),
    bookingLinkOpens: await all(`SELECT id, created_at FROM booking_clicks WHERE tenant_id = ? ORDER BY created_at`),
    audit: await all(`SELECT id, actor_role, action, subject_type, subject_id, detail_json, created_at FROM audit_events WHERE tenant_id = ? ORDER BY created_at`),
  };
}
