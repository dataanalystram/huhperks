import { cardView } from '../../shared/rules';
import { ApiError } from '../lib/errors';
import type { MemberSnapshot, WalletProvider } from '../wallet/provider';
import { challengeState } from './challenge';
import { consentedFirstName, loadProgramSnapshot, type CardRow } from './programs';
import { syncClass } from './wallet-class';
import { logAutoFailure, logAutoReport, sendAutoMessages } from './wallet-auto';
import { drainMember } from './outbox';

/**
 * Prepare a member's pass and return the provider's save URL.
 * Creates/updates the Class (whenever the program or shop details changed) and the Object (with the CURRENT balance),
 * then records the stable member -> object mapping. Safe to call repeatedly.
 */
export async function prepareSave(db: D1Database, provider: WalletProvider, origin: string, m: CardRow): Promise<string> {
  const program = await loadProgramSnapshot(db, m.tenant_id, m.program_id, origin);
  if (!program) throw new ApiError(404, 'NOT_FOUND', 'Card not found');
  const r = await syncClass(db, provider, program);
  if (!r.ok) throw new ApiError(503, 'WALLET_UNAVAILABLE', `${provider.mode === 'google' ? 'Google Wallet' : 'The simulated wallet'} is not reachable right now. Your card still works — show this page at the counter.`, undefined, r.retryable);
  // v3.2 fix: a card first prepared while the server ran the SIMULATED wallet kept its mock ref (fake issuer ids) after
  // the server switched to real Google Wallet, so its stamps went to an object id whose class never existed
  // ("object insert 404", dead jobs). A ref from another provider is now re-pointed to this provider's ids.
  await db
    .prepare(
      `INSERT INTO wallet_refs (member_id, tenant_id, provider, class_id, object_id, created_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(member_id) DO UPDATE SET provider = excluded.provider, class_id = excluded.class_id, object_id = excluded.object_id,
         created_at = excluded.created_at, saved_at = NULL
       WHERE wallet_refs.provider <> excluded.provider OR wallet_refs.object_id <> excluded.object_id`,
    )
    .bind(m.id, m.tenant_id, provider.mode, provider.classId(m.tenant_id, m.program_id), provider.objectId(m.tenant_id, m.id), Date.now())
    .run();
  // Push current state under the same lease the outbox uses, so this never races a newer job.
  const fresh = await db.prepare(`SELECT stamps, version FROM members WHERE id = ?`).bind(m.id).first<{ stamps: number; version: number }>();
  const snap: MemberSnapshot = { tenantId: m.tenant_id, memberId: m.id, memberCode: m.member_code, firstName: await consentedFirstName(db, m.tenant_id, m.id), stamps: fresh!.stamps, version: fresh!.version, view: cardView(fresh!.stamps, program.stampsRequired) };
  const now = Date.now();
  // design-2 fix: a Challenge pass gets its day layout hero from the first save (the outbox adds the same fields on
  // every later sync); without it the first object showed the generic badge hero until the first check-in.
  if (program.wallet?.kind === 'challenge') {
    const ch = await challengeState(db, m.tenant_id, m.id, now).catch(() => null);
    if (ch) snap.challenge = { done: ch.done, days: ch.days, status: ch.status, countsAtText: ch.countsAtText, todayDone: ch.todayDone, startWeekday: ch.startWeekday, toGo: ch.toGo };
  }
  const lease = await db.prepare(`UPDATE members SET wallet_lock_until = ? WHERE id = ? AND wallet_lock_until <= ?`).bind(now + 30_000, m.id, now).run();
  if (lease.meta.changes > 0) {
    try {
      const r = await provider.upsertObject(program, snap);
      if (!r.ok) throw new ApiError(503, 'WALLET_UNAVAILABLE', `${provider.mode === 'google' ? 'Google Wallet' : 'The simulated wallet'} is not reachable right now. Your card still works — show this page at the counter.`, undefined, r.retryable);
      await db.prepare(`UPDATE members SET wallet_synced_version = ? WHERE id = ? AND wallet_synced_version < ?`).bind(snap.version, m.id, snap.version).run();
      // N14: the pass exists at the provider and the customer has the save link: mark it saved (mock and google alike)
      await db.prepare(`UPDATE wallet_refs SET saved_at = COALESCE(saved_at, ?) WHERE member_id = ? AND tenant_id = ? AND provider = ?`).bind(now, m.id, m.tenant_id, provider.mode).run();
      // Welcome message on the first save (and reward-ready if the card is already full); de-duplicated by id.
      await sendAutoMessages(db, provider, program, snap, { welcome: true, now }).then(logAutoReport, (e: unknown) => logAutoFailure('save', e));
    } finally {
      await db.prepare(`UPDATE members SET wallet_lock_until = 0 WHERE id = ? AND wallet_lock_until = ?`).bind(m.id, now + 30_000).run();
    }
  }
  // #12: a stamp that arrived while this save held the lease is pushed now, not at the next cron
  if (lease.meta.changes > 0) await drainMember(db, provider, origin, m.tenant_id, m.id).catch((e: unknown) => logAutoFailure('drain', e));
  return provider.saveUrl(program, snap);
}
