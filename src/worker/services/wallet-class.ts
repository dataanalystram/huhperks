/**
 * Keeps each program's Wallet class in step with the shop: program revision, card design, logo, Shop details
 * (address, hours, website), review prompt and location coordinates all feed the class body. A SHA-256 of the
 * snapshot is stored per (program, provider); a changed hash means the class is PATCHed (created if missing).
 */
import { sha256Hex } from '../lib/crypto';
import type { ProgramSnapshot, ProviderResult, WalletProvider } from '../wallet/provider';
import { loadProgramSnapshot } from './programs';
import { BODY_VERSION } from '../wallet/google';
import { blocksStampFallback } from '../../shared/schemas/programs';

export async function snapshotHash(provider: WalletProvider, p: ProgramSnapshot): Promise<string> {
  return sha256Hex(`${provider.mode}|v${BODY_VERSION}|${JSON.stringify(p)}`);
}

/** Push the class when it is new, failed last time, or the snapshot changed (or `force`). */
export async function syncClass(db: D1Database, provider: WalletProvider, p: ProgramSnapshot, opts: { force?: boolean; now?: number } = {}): Promise<ProviderResult & { pushed: boolean }> {
  const now = opts.now ?? Date.now();
  const hash = await snapshotHash(provider, p);
  const cls = await db
    .prepare(`SELECT verified_at, body_hash FROM wallet_classes WHERE program_id = ? AND provider = ? AND tenant_id = ?`)
    .bind(p.programId, provider.mode, p.tenantId)
    .first<{ verified_at: number | null; body_hash: string | null }>();
  if (!opts.force && cls && cls.verified_at && cls.body_hash === hash) return { ok: true, retryable: false, detail: 'class unchanged', pushed: false };
  const r = await provider.ensureClass(p);
  await db
    .prepare(
      `INSERT INTO wallet_classes (program_id, provider, tenant_id, class_id, revision_id, verified_at, last_error, body_hash, pushed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(program_id, provider) DO UPDATE SET class_id = excluded.class_id, revision_id = excluded.revision_id,
         verified_at = COALESCE(excluded.verified_at, wallet_classes.verified_at), last_error = excluded.last_error,
         body_hash = CASE WHEN excluded.last_error IS NULL THEN excluded.body_hash ELSE NULL END, pushed_at = excluded.pushed_at`,
    )
    .bind(p.programId, provider.mode, p.tenantId, provider.classId(p.tenantId, p.programId), p.revisionId, r.ok ? now : null, r.ok ? null : r.detail.slice(0, 300), r.ok ? hash : null, now)
    .run();
  return { ...r, pushed: true };
}

/**
 * After a shop edit: re-push the classes of this shop's programs that already exist on the provider
 * (a class nobody has saved yet is created on first save instead). Bounded to 10 programs per call.
 */
export async function resyncTenantClasses(db: D1Database, provider: WalletProvider, tenantId: string, origin: string): Promise<number> {
  const rows = await db
    .prepare(`SELECT program_id FROM wallet_classes WHERE tenant_id = ? AND provider = ? AND verified_at IS NOT NULL LIMIT 10`)
    .bind(tenantId, provider.mode)
    .all<{ program_id: string }>();
  let pushed = 0;
  for (const r of rows.results) {
    const p = await loadProgramSnapshot(db, tenantId, r.program_id, origin);
    // N9: a design-only kind (older data where it is the active revision) never pushes its text to saved passes
    if (!p || blocksStampFallback(p.wallet?.kind)) continue;
    const res = await syncClass(db, provider, p);
    if (res.pushed && res.ok) pushed++;
  }
  return pushed;
}
