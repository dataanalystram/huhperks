/**
 * Hotfix 22 Dec 2026 (counter refresh gap): Ram verified on staging that refreshing the page after a stamp that
 * committed but answered 503 made a second stamp. The web client now keeps the unresolved press per shop + customer
 * (src/web/lib/pendingAction.ts, sessionStorage); these tests drive that module against the real /visits route:
 *   (a) first request committed -> retry after "refresh" leaves exactly one stamp (stored answer, and the 1102 case
 *       where the isolate died before the answer was stored);
 *   (b) first request did not commit -> the retry adds exactly one;
 *   (c) a genuinely new visit after resolution gets its own stamp (no blanket cooldown).
 */
import { describe, expect, it } from 'vitest';
import { env } from 'cloudflare:test';
import { IN_FLIGHT_MS } from '../../src/worker/http/idempotency';
import { PENDING_TTL_MS, clearPending, keepAfterFailure, pendingSlot, takePending, type PendingStore } from '../../src/web/lib/pendingAction';
import { joinedCustomer, ownerWithShop } from './client';

const DB = () => (env as unknown as { DB: D1Database }).DB;
/** sessionStorage of one browser tab: survives a reload, so it is shared by "before" and "after refresh". */
function tab(): PendingStore {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
}
let seq = 0;
const fresh = () => ({ key: `visit-hotfix-${Date.now()}-${++seq}`, ref: `chk-hotfix-${Date.now()}-${seq}` });

async function setup(cooldownMinutes = 0) {
  const o = await ownerWithShop();
  expect((await o.c.put(`/api/t/${o.tid}/settings/counter`, { value: { cooldownMinutes } })).status).toBe(200);
  const { code } = await joinedCustomer(o.joinCode);
  const memberId = (await o.c.post(`/api/t/${o.tid}/lookup`, { code })).json.member.id as string;
  const stamps = async () => (await o.c.post(`/api/t/${o.tid}/lookup`, { code })).json.member.stamps as number;
  /** One press exactly as Stamp.tsx/Customers.tsx send it. */
  const press = async (store: PendingStore, now = Date.now(), qty = 1, stampAgain = false) => {
    const slot = pendingSlot(o.tid, memberId);
    const p = takePending(slot, { qty }, fresh, now, store);
    const r = await o.c.post(`/api/t/${o.tid}/visits`, { memberId, checkoutRef: p.ref, quantity: qty, ...(stampAgain ? { stampAgain } : {}) }, { 'idempotency-key': p.key });
    if (r.status < 300) clearPending(slot, store);
    else if (!keepAfterFailure({ status: r.status, code: r.json?.error?.code ?? 'INTERNAL', retryable: r.json?.error?.retryable })) clearPending(slot, store);
    return { r, p };
  };
  return { o, memberId, stamps, press };
}

describe('counter: refresh after an unanswered stamp (hotfix 22 Dec 2026)', () => {
  it('(a) committed, 503 lost on the way back -> refresh -> press again = exactly one stamp', async () => {
    const { stamps, press, o, memberId } = await setup();
    const store = tab();
    const slot = pendingSlot(o.tid, memberId);
    // first press: the Worker commits, the browser gets a 503 -> the client keeps the press
    const p = takePending(slot, { qty: 1 }, fresh, Date.now(), store);
    expect((await o.c.post(`/api/t/${o.tid}/visits`, { memberId, checkoutRef: p.ref, quantity: 1 }, { 'idempotency-key': p.key })).status).toBe(201);
    expect(keepAfterFailure({ status: 503, code: 'INTERNAL', retryable: true })).toBe(true);
    // refresh, press again: same key + ref -> stored answer replayed, still one stamp
    const again = await press(store);
    expect(again.p.reused).toBe(true);
    expect(again.p.ref).toBe(p.ref);
    expect(again.r.status).toBe(201);
    expect(again.r.headers.get('idempotent-replayed')).toBe('true');
    expect(await stamps()).toBe(1);
  });

  it('(a) committed, isolate killed before the answer was stored (1102) -> "still running" then one stamp', async () => {
    const { stamps, press, o, memberId } = await setup();
    const store = tab();
    const slot = pendingSlot(o.tid, memberId);
    const p = takePending(slot, { qty: 1 }, fresh, Date.now(), store);
    expect((await o.c.post(`/api/t/${o.tid}/visits`, { memberId, checkoutRef: p.ref, quantity: 1 }, { 'idempotency-key': p.key })).status).toBe(201);
    const kill = (age: number) => DB().prepare(`UPDATE idempotency_keys SET status_code = NULL, response_body = NULL, created_at = ? WHERE idem_key = ?`).bind(Date.now() - age, p.key).run();
    await kill(1_000);
    const soon = await press(store);
    expect(soon.r.status).toBe(409);
    expect(soon.r.json.error.code).toBe('IDEMPOTENCY_IN_PROGRESS');
    await kill(IN_FLIGHT_MS + 1_000);
    const later = await press(store); // the press was kept through the 409
    expect(later.p.ref).toBe(p.ref);
    expect(later.r.status).toBe(200);
    expect(later.r.json.duplicate).toBe(true);
    expect(await stamps()).toBe(1);
  });

  it('(b) not committed -> refresh -> press again = exactly one stamp', async () => {
    const { stamps, press, o, memberId } = await setup();
    const store = tab();
    // first press never reached the Worker (or died before its batch): only the client-side record exists
    const p = takePending(pendingSlot(o.tid, memberId), { qty: 1 }, fresh, Date.now(), store);
    expect(await stamps()).toBe(0);
    const again = await press(store);
    expect(again.p.ref).toBe(p.ref);
    expect(again.r.status).toBe(201);
    expect(again.r.json.duplicate).toBe(false);
    expect(await stamps()).toBe(1);
  });

  it('(c) after the press is resolved, a genuinely new visit gets its own stamp', async () => {
    const { stamps, press } = await setup();
    const store = tab();
    const first = await press(store);
    expect(first.r.status).toBe(201);
    const second = await press(store);
    expect(second.p.reused).toBe(false);
    expect(second.p.ref).not.toBe(first.p.ref);
    expect(second.r.status).toBe(201);
    expect(await stamps()).toBe(2);
  });
});

/**
 * 22 Dec 2026 follow-up: the 2-minute expiry of the unresolved press must never turn into a silent second stamp.
 * Before this, an expired press was dropped and the next press went out with a NEW checkoutRef; with the cooldown off
 * (or overridden with "Stamp again") a committed-but-unanswered stamp was then stamped twice with no warning.
 */
describe('counter: the unresolved press expires (2 min) -> the next press reconciles, never a silent second stamp', () => {
  const LATER = PENDING_TTL_MS + 60_000;
  /** first press committed on the server but the browser got a 503: the client keeps it */
  async function committedUnanswered(o: { tid: string; c: any }, memberId: string, store: PendingStore, t0: number) {
    const p = takePending(pendingSlot(o.tid, memberId), { qty: 1 }, fresh, t0, store);
    expect((await o.c.post(`/api/t/${o.tid}/visits`, { memberId, checkoutRef: p.ref, quantity: 1 }, { 'idempotency-key': p.key })).status).toBe(201);
    return p;
  }

  it('expired + committed (cooldown off) -> next press answers "already saved", still exactly one stamp', async () => {
    const { stamps, press, o, memberId } = await setup(0);
    const store = tab();
    const t0 = Date.now();
    const p = await committedUnanswered(o, memberId, store, t0);
    const again = await press(store, t0 + LATER);
    expect(again.p.reconcile).toBe(true);
    expect(again.p.ref).toBe(p.ref);
    expect(again.p.key).not.toBe(p.key);
    expect(again.r.status).toBe(200);
    expect(again.r.json.duplicate).toBe(true);
    expect(await stamps()).toBe(1);
  });

  it('expired + committed, staff pick a different quantity -> still reconciled, exactly one stamp', async () => {
    const { stamps, press, o, memberId } = await setup(0);
    const store = tab();
    const t0 = Date.now();
    await committedUnanswered(o, memberId, store, t0);
    const again = await press(store, t0 + LATER, 2);
    expect(again.r.json.duplicate).toBe(true);
    expect(await stamps()).toBe(1);
  });

  it('expired + committed, 4 h cooldown overridden with "Stamp again" -> still exactly one stamp', async () => {
    const { stamps, press, o, memberId } = await setup(240);
    const store = tab();
    const t0 = Date.now();
    await committedUnanswered(o, memberId, store, t0);
    const again = await press(store, t0 + LATER, 1, true);
    expect(again.r.status).toBe(200);
    expect(again.r.json.duplicate).toBe(true);
    expect(await stamps()).toBe(1);
  });

  it('expired + NOT committed -> the next press adds exactly one stamp', async () => {
    const { stamps, press, o, memberId } = await setup(0);
    const store = tab();
    const t0 = Date.now();
    const p = takePending(pendingSlot(o.tid, memberId), { qty: 1 }, fresh, t0, store); // never reached the Worker
    const again = await press(store, t0 + LATER);
    expect(again.p.ref).toBe(p.ref);
    expect(again.r.status).toBe(201);
    expect(again.r.json.duplicate).toBe(false);
    expect(await stamps()).toBe(1);
  });

  it('a genuinely new visit after the reconcile gets its own stamp (no blanket cooldown)', async () => {
    const { stamps, press, o, memberId } = await setup(0);
    const store = tab();
    const t0 = Date.now();
    const p = await committedUnanswered(o, memberId, store, t0);
    expect((await press(store, t0 + LATER)).r.json.duplicate).toBe(true); // reconciled, marker cleared
    const visit = await press(store, t0 + LATER + 1_000);
    expect(visit.p.reconcile).toBe(false);
    expect(visit.p.ref).not.toBe(p.ref);
    expect(visit.r.status).toBe(201);
    expect(await stamps()).toBe(2);
  });
});
