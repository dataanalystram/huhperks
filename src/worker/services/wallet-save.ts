import { cardView } from '../../shared/rules';
import { ApiError } from '../lib/errors';
import type { WalletProvider } from '../wallet/provider';
import { loadProgramSnapshot, type CardRow } from './programs';

/**
 * Prepare a member's pass and return the provider's save URL.
 * Creates/updates the Class (once per program revision) and the Object (with the CURRENT balance),
 * then records the stable member -> object mapping. Safe to call repeatedly.
 */
export async function prepareSave(db: D1Database, provider: WalletProvider, origin: string, m: CardRow): Promise<string> {
  const program = await loadProgramSnapshot(db, m.tenant_id, m.program_id, origin);
  if (!program) throw new ApiError(404, 'NOT_FOUND', 'Card not found');
  const cls = await db
    .prepare(`SELECT revision_id, verified_at FROM wallet_classes WHERE program_id = ? AND provider = ?`)
    .bind(m.program_id, provider.mode)
    .first<{ revision_id: string; verified_at: number | null }>();
  if (!cls || cls.revision_id !== program.revisionId || !cls.verified_at) {
    const r = await provider.ensureClass(program);
    await db
      .prepare(
        `INSERT INTO wallet_classes (program_id, provider, tenant_id, class_id, revision_id, verified_at, last_error) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(program_id, provider) DO UPDATE SET class_id = excluded.class_id, revision_id = excluded.revision_id,
           verified_at = excluded.verified_at, last_error = excluded.last_error`,
      )
      .bind(m.program_id, provider.mode, m.tenant_id, provider.classId(m.program_id), program.revisionId, r.ok ? Date.now() : null, r.ok ? null : r.detail)
      .run();
    if (!r.ok) throw new ApiError(503, 'WALLET_UNAVAILABLE', `${provider.mode === 'google' ? 'Google Wallet' : 'The simulated wallet'} is not reachable right now. Your card still works — show this page at the counter.`, undefined, r.retryable);
  }
  await db
    .prepare(
      `INSERT INTO wallet_refs (member_id, tenant_id, provider, class_id, object_id, created_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(member_id) DO NOTHING`,
    )
    .bind(m.id, m.tenant_id, provider.mode, provider.classId(m.program_id), provider.objectId(m.id), Date.now())
    .run();
  // Push current state under the same lease the outbox uses, so this never races a newer job.
  const fresh = await db.prepare(`SELECT stamps, version FROM members WHERE id = ?`).bind(m.id).first<{ stamps: number; version: number }>();
  const snap = { tenantId: m.tenant_id, memberId: m.id, memberCode: m.member_code, stamps: fresh!.stamps, version: fresh!.version, view: cardView(fresh!.stamps, program.stampsRequired) };
  const now = Date.now();
  const lease = await db.prepare(`UPDATE members SET wallet_lock_until = ? WHERE id = ? AND wallet_lock_until <= ?`).bind(now + 30_000, m.id, now).run();
  if (lease.meta.changes > 0) {
    try {
      const r = await provider.upsertObject(program, snap);
      if (!r.ok) throw new ApiError(503, 'WALLET_UNAVAILABLE', `${provider.mode === 'google' ? 'Google Wallet' : 'The simulated wallet'} is not reachable right now. Your card still works — show this page at the counter.`, undefined, r.retryable);
      await db.prepare(`UPDATE members SET wallet_synced_version = ? WHERE id = ? AND wallet_synced_version < ?`).bind(snap.version, m.id, snap.version).run();
    } finally {
      await db.prepare(`UPDATE members SET wallet_lock_until = 0 WHERE id = ? AND wallet_lock_until = ?`).bind(m.id, now + 30_000).run();
    }
  }
  return provider.saveUrl(program, snap);
}
