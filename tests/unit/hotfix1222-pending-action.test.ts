/** Hotfix 22 Dec 2026 (counter refresh gap): the unresolved press survives a refresh and is cleared on an answer. */
import { describe, expect, it } from 'vitest';
import { PENDING_TTL_MS, clearPending, keepAfterFailure, peekPending, pendingSlot, takePending, type PendingStore } from '../../src/web/lib/pendingAction';

function mapStore(): PendingStore & { m: Map<string, string> } {
  const m = new Map<string, string>();
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
}
let n = 0;
const fresh = () => ({ key: `visit-${++n}`, ref: `chk-${n}` });

describe('pendingAction', () => {
  it('slots are per shop + customer + action', () => {
    expect(pendingSlot('ten_a', 'mbr_1')).not.toBe(pendingSlot('ten_b', 'mbr_1'));
    expect(pendingSlot('ten_a', 'mbr_1')).not.toBe(pendingSlot('ten_a', 'mbr_2'));
    expect(pendingSlot('ten_a', 'mbr_1', 'visit')).toBe(pendingSlot('ten_a', 'mbr_1'));
  });

  it('an unanswered press is reused after a "refresh" (same storage, new page state)', () => {
    const s = mapStore();
    const slot = pendingSlot('ten_a', 'mbr_1');
    const first = takePending(slot, { qty: 1 }, fresh, 1_000, s);
    expect(first.reused).toBe(false);
    // page reloads: nothing in memory, the storage still holds the press
    const again = takePending(slot, { qty: 1 }, fresh, 31_000, s);
    expect(again.reused).toBe(true);
    expect([again.key, again.ref]).toEqual([first.key, first.ref]);
  });

  it('a confirmed answer clears it, so the next press is a new visit (no cooldown)', () => {
    const s = mapStore();
    const slot = pendingSlot('ten_a', 'mbr_1');
    const first = takePending(slot, { qty: 1 }, fresh, 1_000, s);
    clearPending(slot, s);
    const next = takePending(slot, { qty: 1 }, fresh, 2_000, s);
    expect(next.reused).toBe(false);
    expect(next.ref).not.toBe(first.ref);
  });

  it('expires after the TTL and never reuses a different press', () => {
    const s = mapStore();
    const slot = pendingSlot('ten_a', 'mbr_1');
    const first = takePending(slot, { qty: 1 }, fresh, 1_000, s);
    expect(peekPending(slot, 1_000 + PENDING_TTL_MS, s)).toBeNull();
    expect(s.m.has(slot)).toBe(false);
    const a = takePending(slot, { qty: 1 }, fresh, 5_000, s);
    expect(takePending(slot, { qty: 2 }, fresh, 6_000, s).ref).not.toBe(a.ref);
    expect(takePending(slot, { qty: 2, spendCents: 450 }, fresh, 7_000, s).reused).toBe(false);
    expect(first.ref).not.toBe(a.ref);
  });

  it('garbage in storage is dropped, not sent', () => {
    const s = mapStore();
    const slot = pendingSlot('ten_a', 'mbr_1');
    s.setItem(slot, '{not json');
    expect(peekPending(slot, 1, s)).toBeNull();
    expect(s.m.has(slot)).toBe(false);
  });

  it('keeps the press only when the answer was not a decision', () => {
    expect(keepAfterFailure({ status: 503, code: 'INTERNAL', retryable: true })).toBe(true);
    expect(keepAfterFailure({ status: 0, code: 'OFFLINE', retryable: true })).toBe(true);
    expect(keepAfterFailure({ status: 409, code: 'IDEMPOTENCY_IN_PROGRESS', retryable: true })).toBe(true);
    expect(keepAfterFailure({ status: 409, code: 'COOLDOWN' })).toBe(false);
    expect(keepAfterFailure({ status: 422, code: 'IDEMPOTENCY_KEY_REUSED' })).toBe(false);
  });
});
