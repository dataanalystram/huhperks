/**
 * Expire a deleted card's Wallet pass, reliably (real Google Wallet test finding B2, 16 Dec 2026).
 *
 *  - deleteMember() records a pending expire (wallet_expiries) in the same D1 batch as the delete, for a card with a pass.
 *  - The delete request then tries the expire now, a bounded number of times with backoff (expireWithRetry, in
 *    waitUntil). Confirmed -> the pending row is removed.
 *  - Anything still pending is retried by the 5-minute cron (retryPendingExpiries) with exponential backoff capped at
 *    1 h, until the wallet confirms. A 404 from Google means there is no pass to expire, which also counts as done.
 * Backoff matches the outbox (30 s doubling, capped at 1 h). Expiring is idempotent at Google (the same PATCH again), so the request and the cron racing is harmless.
 */
import type { WalletProvider } from '../wallet/provider';

export const EXPIRE_INLINE_DELAYS_MS = [0, 400, 1600] as const;
export const EXPIRE_CRON_BATCH = 20;

type Key = { tenantId: string; memberId: string };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function settle(db: D1Database, k: Key, ok: boolean, detail: string, now: number) {
  if (ok) {
    await db.prepare(`DELETE FROM wallet_expiries WHERE member_id = ? AND tenant_id = ?`).bind(k.memberId, k.tenantId).run();
    return;
  }
  await db
    .prepare(
      `UPDATE wallet_expiries SET attempts = attempts + 1, next_attempt_at = ? + (CASE WHEN attempts >= 7 THEN 3600000 ELSE 30000 * (1 << attempts) END),
         last_error = ?, updated_at = ? WHERE member_id = ? AND tenant_id = ?`,
    )
    .bind(now, detail.slice(0, 300), now, k.memberId, k.tenantId)
    .run();
}

/**
 * The delete request's own attempt: up to EXPIRE_INLINE_DELAYS_MS.length tries, backing off between retryable
 * failures. Never throws. Returns whether the wallet confirmed.
 */
export async function expireWithRetry(db: D1Database, provider: WalletProvider, k: Key, delays: readonly number[] = EXPIRE_INLINE_DELAYS_MS): Promise<boolean> {
  let last = 'not tried';
  for (const d of delays) {
    if (d) await sleep(d);
    const r = await provider.expireObject(k).catch(() => ({ ok: false, retryable: true, detail: 'expire threw' }));
    if (r.ok) {
      await settle(db, k, true, '', Date.now()).catch(() => undefined);
      return true;
    }
    last = r.detail;
    if (!r.retryable) break;
  }
  // Still pending: the cron picks it up (the row was written with the delete; bump it so the cron backs off).
  await settle(db, k, false, last, Date.now()).catch(() => undefined);
  return false;
}

export interface ExpireReport { picked: number; done: number; retried: number }

/** Cron: retry pending expires that are due, one call each, bounded per run. */
export async function retryPendingExpiries(db: D1Database, provider: WalletProvider, now = Date.now(), limit = EXPIRE_CRON_BATCH): Promise<ExpireReport> {
  const due = await db
    .prepare(`SELECT member_id, tenant_id FROM wallet_expiries WHERE next_attempt_at <= ? ORDER BY next_attempt_at LIMIT ?`)
    .bind(now, limit)
    .all<{ member_id: string; tenant_id: string }>();
  const rep: ExpireReport = { picked: 0, done: 0, retried: 0 };
  for (const row of due.results) {
    rep.picked++;
    const k = { tenantId: row.tenant_id, memberId: row.member_id };
    const r = await provider.expireObject(k).catch(() => ({ ok: false, retryable: true, detail: 'expire threw' }));
    await settle(db, k, r.ok, r.detail, now);
    rep[r.ok ? 'done' : 'retried']++;
  }
  return rep;
}
