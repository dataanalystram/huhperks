/**
 * Hotfix 22 Dec 2026 (counter refresh gap): a stamp press that got no clear answer (network error, 5xx such as a
 * Cloudflare 1102/503 that can arrive AFTER the stamp committed, 409 "still running") is remembered per
 * shop + customer + action, so the next press for that customer is the SAME checkout (same Idempotency-Key and
 * checkoutRef) even after a page refresh or re-opening the card. The server then answers it from its stored result
 * or its checkoutRef dedupe (`duplicate: true`) instead of stamping twice.
 *
 * - Stored in sessionStorage: it survives a reload of the same tab, and other tabs/devices never inherit it.
 *   Falls back to memory when storage is unavailable (private mode, quota).
 * - Cleared on any confirmed answer (2xx) and on a final refusal.
 * - Not a cooldown: once the press is resolved, the next press is a new visit with a new ref.
 *
 * Expiry (22 Dec 2026): within PENDING_TTL_MS the same press resends the same Idempotency-Key. After that, or when
 * the next press differs (quantity, bill), the press is NOT dropped: a new press would carry a new checkoutRef, and if
 * the unanswered one had committed that is a silent second stamp whenever the cooldown is off or overridden. Instead
 * the next press RECONCILES: it reuses the unresolved checkoutRef with a fresh Idempotency-Key, so the server's
 * checkoutRef dedupe (runs before the cooldown, kept forever) answers `duplicate: true` when it had committed, or
 * commits it exactly once when it had not. The page then says so; a genuinely new visit presses again and gets its
 * own stamp. The marker is kept for PENDING_KEEP_MS from the first unanswered press.
 */
export const PENDING_TTL_MS = 2 * 60_000;
export const PENDING_KEEP_MS = 24 * 3600_000;
const PREFIX = 'hp:pending:v1:';

export type PendingKind = 'visit';
/** `since`: when the first unanswered press of this checkout was made (kept across reconciling presses). */
export type PendingPress = { key: string; ref: string; qty: number; spendCents?: number; at: number; since?: number };
export type PendingStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const memory = new Map<string, string>();
const memoryStore: PendingStore = {
  getItem: (k) => memory.get(k) ?? null,
  setItem: (k, v) => void memory.set(k, v),
  removeItem: (k) => void memory.delete(k),
};

/** sessionStorage when it works, otherwise an in-memory map (still covers retries without a reload). */
export function defaultStore(): PendingStore {
  try {
    const s = globalThis.sessionStorage;
    if (!s) return memoryStore;
    const probe = PREFIX + 'probe';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return memoryStore;
  }
}

export const pendingSlot = (tid: string, memberId: string, kind: PendingKind = 'visit') => `${PREFIX}${kind}:${tid}:${memberId}`;

/**
 * The unresolved press for this slot. `expired` once PENDING_TTL_MS has passed: it is then reconciled, not resent.
 * An unreadable entry, or one older than PENDING_KEEP_MS, is removed.
 */
export function peekPending(slot: string, now = Date.now(), store: PendingStore = defaultStore()): (PendingPress & { expired: boolean }) | null {
  let raw: string | null = null;
  try { raw = store.getItem(slot); } catch { return null; }
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as PendingPress;
    const since = typeof p.since === 'number' ? p.since : p.at;
    if (typeof p.key === 'string' && typeof p.ref === 'string' && typeof p.qty === 'number' && typeof p.at === 'number' && now - p.at >= 0 && now - since < PENDING_KEEP_MS) {
      return { ...p, expired: now - p.at >= PENDING_TTL_MS };
    }
  } catch { /* fall through */ }
  clearPending(slot, store);
  return null;
}

/**
 * The press to send:
 *  - the stored unresolved one, as is, when it is still fresh and the same press (same quantity and bill);
 *  - a RECONCILING press when there is an unresolved one that expired or differs: its checkoutRef, a fresh key
 *    (`reconcile: true`), so a committed earlier press answers `duplicate: true` instead of stamping again;
 *  - otherwise a new one made by `fresh()`.
 * It is (re)stored before the request goes out, so a refresh mid-request keeps it.
 */
export function takePending(
  slot: string,
  press: { qty: number; spendCents?: number },
  fresh: () => { key: string; ref: string },
  now = Date.now(),
  store: PendingStore = defaultStore(),
): PendingPress & { reused: boolean; reconcile: boolean } {
  const prev = peekPending(slot, now, store);
  if (prev && !prev.expired && prev.qty === press.qty && (prev.spendCents ?? null) === (press.spendCents ?? null)) {
    const { expired: _e, ...same } = prev;
    return { ...same, reused: true, reconcile: false };
  }
  const made = fresh();
  const next: PendingPress = {
    key: made.key,
    ref: prev ? prev.ref : made.ref,
    qty: press.qty,
    ...(press.spendCents === undefined ? {} : { spendCents: press.spendCents }),
    at: now,
    ...(prev ? { since: prev.since ?? prev.at } : {}),
  };
  try { store.setItem(slot, JSON.stringify(next)); } catch { memoryStore.setItem(slot, JSON.stringify(next)); }
  return { ...next, reused: !!prev, reconcile: !!prev };
}

export function clearPending(slot: string, store: PendingStore = defaultStore()) {
  try { store.removeItem(slot); } catch { /* ignore */ }
  memory.delete(slot);
}

/** Keep the press only when the answer was not a decision: offline, 5xx, 408/429, or "still running". */
export function keepAfterFailure(f: { status: number; code: string; retryable?: boolean }): boolean {
  return !!f.retryable || f.status === 0 || f.status >= 500 || f.code === 'IDEMPOTENCY_IN_PROGRESS';
}
