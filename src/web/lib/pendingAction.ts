/**
 * Hotfix 22 Dec 2026 (counter refresh gap): a stamp press that got no clear answer (network error, 5xx such as a
 * Cloudflare 1102/503 that can arrive AFTER the stamp committed, 409 "still running") is remembered per
 * shop + customer + action, so the next press for that customer is the SAME checkout (same Idempotency-Key and
 * checkoutRef) even after a page refresh or re-opening the card. The server then answers it from its stored result
 * or its checkoutRef dedupe (`duplicate: true`) instead of stamping twice.
 *
 * - Stored in sessionStorage: it survives a reload of the same tab, and other tabs/devices never inherit it.
 *   Falls back to memory when storage is unavailable (private mode, quota).
 * - Short TTL (PENDING_TTL_MS). Cleared on any confirmed answer (2xx) and on a final refusal.
 * - Not a cooldown: once the press is resolved, the next press is a new visit with a new ref.
 */
export const PENDING_TTL_MS = 2 * 60_000;
const PREFIX = 'hp:pending:v1:';

export type PendingKind = 'visit';
export type PendingPress = { key: string; ref: string; qty: number; spendCents?: number; at: number };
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

/** The unresolved press for this slot, if it is still fresh. A stale or unreadable entry is removed. */
export function peekPending(slot: string, now = Date.now(), store: PendingStore = defaultStore()): PendingPress | null {
  let raw: string | null = null;
  try { raw = store.getItem(slot); } catch { return null; }
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as PendingPress;
    if (typeof p.key === 'string' && typeof p.ref === 'string' && typeof p.qty === 'number' && typeof p.at === 'number' && now - p.at >= 0 && now - p.at < PENDING_TTL_MS) return p;
  } catch { /* fall through */ }
  clearPending(slot, store);
  return null;
}

/**
 * The press to send: the stored unresolved one when it is the same press (same quantity and bill), otherwise a new one
 * made by `fresh()`. Either way it is (re)stored before the request goes out, so a refresh mid-request keeps it.
 */
export function takePending(
  slot: string,
  press: { qty: number; spendCents?: number },
  fresh: () => { key: string; ref: string },
  now = Date.now(),
  store: PendingStore = defaultStore(),
): PendingPress & { reused: boolean } {
  const prev = peekPending(slot, now, store);
  if (prev && prev.qty === press.qty && (prev.spendCents ?? null) === (press.spendCents ?? null)) return { ...prev, reused: true };
  const next: PendingPress = { ...fresh(), qty: press.qty, ...(press.spendCents === undefined ? {} : { spendCents: press.spendCents }), at: now };
  try { store.setItem(slot, JSON.stringify(next)); } catch { memoryStore.setItem(slot, JSON.stringify(next)); }
  return { ...next, reused: false };
}

export function clearPending(slot: string, store: PendingStore = defaultStore()) {
  try { store.removeItem(slot); } catch { /* ignore */ }
  memory.delete(slot);
}

/** Keep the press only when the answer was not a decision: offline, 5xx, 408/429, or "still running". */
export function keepAfterFailure(f: { status: number; code: string; retryable?: boolean }): boolean {
  return !!f.retryable || f.status === 0 || f.status >= 500 || f.code === 'IDEMPOTENCY_IN_PROGRESS';
}
