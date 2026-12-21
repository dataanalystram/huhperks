/**
 * Per-kind saved designs (tenant_settings section `kind_designs`, schema src/shared/schemas/kind-designs.ts).
 * Tenant-scoped: every statement binds the caller's tenant_id. Writes touch one kind's key only (json_set), so saving
 * a Points design never rewrites the stored Spin prizes.
 */
import { KIND_DESIGNS_SECTION, parseKindDesigns, type KindDesigns } from '../../shared/schemas/kind-designs';
import type { RevisionV2 } from './programs';

export async function loadKindDesigns(db: D1Database, tenantId: string): Promise<KindDesigns> {
  const row = await db.prepare(`SELECT json FROM tenant_settings WHERE tenant_id = ? AND section = ?`).bind(tenantId, KIND_DESIGNS_SECTION).first<{ json: string }>();
  if (!row) return {};
  try {
    return parseKindDesigns(JSON.parse(row.json));
  } catch {
    return {};
  }
}

/** One statement that stores `v2` as this kind's saved design (insert the section, or set just this kind's key). */
export function kindDesignStatement(db: D1Database, a: { tenantId: string; userId: string | null; v2: RevisionV2; now: number }): D1PreparedStatement {
  const entry = JSON.stringify({ config: a.v2.config, design: a.v2.design, placeType: a.v2.placeType, savedAt: new Date(a.now).toISOString() });
  // The kind comes from the PROGRAM_KINDS enum (parseV2), so the JSON path is one of nine fixed strings; still bound.
  const path = `$.${a.v2.kind}`;
  return db
    .prepare(
      `INSERT INTO tenant_settings (tenant_id, section, json, updated_by, updated_at) VALUES (?, ?, json_object(?, json(?)), ?, ?)
       ON CONFLICT(tenant_id, section) DO UPDATE SET json = json_set(tenant_settings.json, ?, json(?)), version = version + 1,
         updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    )
    .bind(a.tenantId, KIND_DESIGNS_SECTION, a.v2.kind, entry, a.userId, a.now, path, entry);
}
