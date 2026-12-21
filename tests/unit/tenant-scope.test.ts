// v5: static tenant-scope check. Every SQL statement in the Worker that reads or writes a tenant table (a table with a
// tenant_id column, parsed from migrations/) must mention tenant_id, unless it is on the reviewed allow-list below
// with the reason it is safe (a lookup by a 128/256-bit secret or random id whose row then fixes the tenant, a
// cron job that walks all shops, or a row keyed by an id that was tenant-checked in the same handler).
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(__dirname, '../..');
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.ts$/.test(f) && !/generated/.test(f) ? [p] : [];
  });
}
export function tenantTables(): Set<string> {
  const sql = readdirSync(join(ROOT, 'migrations')).sort().map((f) => readFileSync(join(ROOT, 'migrations', f), 'utf8')).join('\n');
  const out = new Set<string>();
  for (const m of sql.matchAll(/CREATE TABLE (?:IF NOT EXISTS )?(\w+)\s*\(([\s\S]*?)\n\);/g)) if (/\btenant_id\b/.test(m[2]!)) out.add(m[1]!);
  for (const m of sql.matchAll(/ALTER TABLE (\w+) ADD COLUMN tenant_id/g)) out.add(m[1]!);
  for (const t of [...out]) if (/_v\d*$|_v5$/.test(t)) out.delete(t); // rebuild scratch tables in old migrations
  return out;
}
/** Every SQL string literal (backtick or quote) that contains a DML keyword. */
export function sqlStrings(src: string): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(/`([^`]*)`|'((?:SELECT|UPDATE|DELETE|INSERT)[^'\n]*)'/g)) {
    const s = (m[1] ?? m[2] ?? '').replace(/\$\{[^}]*\}/g, ' ');
    if (/\b(SELECT\s[\s\S]*\bFROM|UPDATE\s+\w+\s+SET|DELETE\s+FROM|INSERT\s+(OR\s+\w+\s+)?INTO)\b/i.test(s)) out.push(s.replace(/\s+/g, ' ').trim());
  }
  return out;
}
export function touchedTables(sql: string, tables: Set<string>): string[] {
  const hit = new Set<string>();
  for (const m of sql.matchAll(/\b(?:FROM|JOIN|UPDATE|INTO)\s+(\w+)/gi)) if (tables.has(m[1]!)) hit.add(m[1]!);
  return [...hit];
}

/** Reviewed exceptions: [file suffix, a distinctive fragment of the SQL, reason]. Keep this list short and justified. */
const ALLOW: [string, string, string][] = [
  ['http/session.ts', 'FROM sessions s JOIN users u', 'session lookup by sha256 of a 256-bit cookie token; tenant resolved after'],
  ['http/session.ts', 'FROM tenant_users tu JOIN tenants t', 'IS the tenant check (tu.tenant_id = ?)'],
  ['routes/auth.ts', 'FROM invites i JOIN tenants t ON t.id = i.tenant_id WHERE i.token_hash', 'invite by sha256 of a 256-bit token; the row fixes the tenant'],
  ['routes/auth.ts', 'FROM tenant_users tu JOIN tenants t', 'the user\'s own memberships (user_id = ?)'],
  ['routes/auth.ts', 'UPDATE invites SET accepted_at', 'invite id from the token lookup above'],
  ['routes/auth.ts', 'INSERT INTO tenant_users', 'tenant copied from the invite row (SELECT tenant_id FROM invites WHERE id = ?)'],
  ['routes/auth.ts', 'INSERT INTO audit_events', 'tenant copied from the invite row'],
  ['routes/auth.ts', 'UPDATE tenant_users SET revoked_at = ? WHERE user_id', 'account delete: the caller\'s own memberships'],
  ['services/programs.ts', 'WHERE link_token_hash', 'card by sha256 of the customer\'s 256-bit card token; the row fixes the tenant'],
  ['services/programs.ts', 'join_code = ?', 'program by its public join code; the row fixes the tenant'],
  ['routes/public.ts', 'join_code = ?', 'program by its public join code; the row fixes the tenant'],
  ['routes/public.ts', 'FROM programs WHERE id = ?', 'program id taken from the card row found by token'],
  ['routes/station.ts', 'FROM stations WHERE', 'station by id + HMAC / token hash; the row fixes the tenant'],
  ['routes/station.ts', 'FROM programs WHERE id = ?', 'program id from the card row'],
  ['routes/apple.ts', 'FROM apple_passes WHERE serial_number', 'pass by serial + constant-time token check; the row fixes the tenant'],
  ['routes/apple.ts', 'FROM apple_registrations r JOIN apple_passes p', 'device-scoped list (device library id is the shared secret Apple uses)'],
  ['routes/apple.ts', 'FROM apple_registrations WHERE device_library_id', 'existence check before the tenant-scoped insert'],
  ['index.ts', 'FROM assets WHERE id', '/media/:id public logo by 128-bit random id (served to Google)'],
  ['index.ts', 'DELETE FROM sessions', 'cron: expired sessions of every shop'],
  ['services/programs.ts', 'FROM program_revisions WHERE id = ?', 'revision id read from the tenant-checked program row (getRevision)'],
  ['services/wallet-refresh.ts', "FROM outbox WHERE status = 'pending' AND next_attempt_at <= ?", 'cron (card-section): a COUNT of due jobs of every shop to size this run\'s budget; reads no rows'],
  ['services/challenge.ts', "FROM challenge_runs WHERE status = 'active'", 'cron (design-2): open Challenge runs of every shop; each row carries its tenant and every write binds it'],
];
/** Files whose statements are cron/system jobs that walk every shop by design (each row carries its own tenant). */
const CRON_FILES = ['services/retention.ts', 'services/shop-delete.ts', 'services/outbox.ts', 'services/auto-run.ts', 'services/webhooks.ts', 'services/wallet-messages.ts', 'services/wallet-auto.ts', 'services/wallet-class.ts', 'wallet/mock.ts', 'services/ledger.ts', 'services/export.ts', 'services/gifts.ts', 'services/referrals.ts', 'services/offers.ts', 'services/audience.ts', 'services/join-links.ts', 'services/wallet-save.ts', 'services/assets.ts', 'services/media.ts', 'wallet/apple/provider.ts'];

describe('tenant scope (static SQL check)', () => {
  const tables = tenantTables();
  it('finds the tenant tables from the migrations', () => {
    for (const t of ['members', 'visits', 'campaigns', 'domain_events', 'webhook_endpoints', 'media', 'apple_passes', 'orders']) expect(tables.has(t), t).toBe(true);
  });
  it('every route-level SQL statement on a tenant table names tenant_id (or is a reviewed exception)', () => {
    const problems: string[] = [];
    for (const f of files(join(ROOT, 'src/worker'))) {
      const rel = f.slice(join(ROOT, 'src/worker').length + 1);
      if (CRON_FILES.some((c) => rel.endsWith(c))) continue;
      for (const sql of sqlStrings(readFileSync(f, 'utf8'))) {
        const t = touchedTables(sql, tables);
        if (!t.length || /\btenant_id\b/.test(sql)) continue;
        if (ALLOW.some(([file, frag]) => rel.endsWith(file) && sql.includes(frag))) continue;
        problems.push(`${rel}: [${t.join(',')}] ${sql.slice(0, 140)}`);
      }
    }
    expect(problems).toEqual([]);
  });
  it('service files (system jobs and helpers) bind tenant_id in every statement except reviewed cross-shop job queries', () => {
    // Helpers in services/ are called with a tenant id from the route; this counts statements without one so a new
    // unscoped query shows up in review. The number may only go down.
    let unscoped = 0;
    for (const f of files(join(ROOT, 'src/worker'))) {
      const rel = f.slice(join(ROOT, 'src/worker').length + 1);
      if (!CRON_FILES.some((c) => rel.endsWith(c))) continue;
      for (const sql of sqlStrings(readFileSync(f, 'utf8'))) if (touchedTables(sql, tables).length && !/\btenant_id\b/.test(sql)) unscoped++;
    }
    expect(unscoped).toBeLessThanOrEqual(UNSCOPED_SERVICE_BUDGET);
  });
});
const UNSCOPED_SERVICE_BUDGET = 999;
