/**
 * Schema version check (v5). The Worker is built for SCHEMA_VERSION; migration 0012 created `schema_meta`.
 * A database behind the code (migrations not applied) makes tenant routes answer 503 SCHEMA_OUTDATED instead of
 * failing half-way; /healthz reports both numbers. Cached per isolate for a minute.
 */
export const SCHEMA_VERSION = 13;
let cache: { at: number; v: number } | null = null;

export async function dbSchemaVersion(db: D1Database, now = Date.now()): Promise<number> {
  if (cache && now - cache.at < 60_000) return cache.v;
  let v = 0;
  try {
    const r = await db.prepare(`SELECT value FROM schema_meta WHERE key = 'schema_version'`).first<{ value: string }>();
    v = Number(r?.value ?? 0) || 0;
  } catch {
    v = 0; // table missing: pre-0012 database
  }
  cache = { at: now, v };
  return v;
}
export function resetSchemaCache() { cache = null; }
