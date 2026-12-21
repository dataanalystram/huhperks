import { describe, expect, it } from 'vitest';
import { recordVisit, reverseVisit } from '../../src/worker/services/ledger';
import { LEASE_MS, MAX_ATTEMPTS, processOutbox } from '../../src/worker/services/outbox';
import { loadProgramSnapshot } from '../../src/worker/services/programs';
import { MockWalletProvider } from '../../src/worker/wallet/mock';
import type { MemberSnapshot, ProgramSnapshot, ProviderResult, WalletProvider } from '../../src/worker/wallet/provider';
import { cardView } from '../../src/shared/rules';
import { db, makeMember, makeShop } from './fixtures';

const ORIGIN = 'https://perks.test';

async function setup() {
  const shop = await makeShop();
  const m = await makeMember(shop);
  const mock = new MockWalletProvider(db(), ORIGIN, 'tst');
  // a saved pass: wallet ref + initial object, as the save flow does
  await db().prepare(`INSERT INTO wallet_refs (member_id, tenant_id, provider, class_id, object_id, created_at) VALUES (?, ?, 'mock', ?, ?, ?)`)
    .bind(m.memberId, shop.tenantId, mock.classId(shop.tenantId, shop.programId), mock.objectId(shop.tenantId, m.memberId), Date.now()).run();
  const visit = (ref: string) => recordVisit(db(), { tenantId: shop.tenantId, locationId: shop.locationId, memberId: m.memberId, checkoutRef: ref, staffUserId: shop.staffId, actorRole: 'staff' });
  const obj = async () => db().prepare(`SELECT version, body_json FROM mock_wallet_objects WHERE object_id = ?`).bind(mock.objectId(shop.tenantId, m.memberId)).first<{ version: number; body_json: string }>();
  const member = async () => db().prepare(`SELECT stamps, version, wallet_synced_version FROM members WHERE id = ?`).bind(m.memberId).first<{ stamps: number; version: number; wallet_synced_version: number }>();
  return { shop, m, mock, visit, obj, member };
}

describe('wallet outbox (D1 + mock provider)', () => {
  it('pushes the balance and marks synced; same pass goes 0 -> 1 without re-adding', async () => {
    const { mock, visit, obj, member } = await setup();
    await visit('a1');
    const rep = await processOutbox(db(), mock, ORIGIN);
    expect(rep).toMatchObject({ picked: 1, done: 1 });
    const o = await obj();
    expect(o!.version).toBe(1);
    expect(JSON.parse(o!.body_json).loyaltyPoints.balance.string).toBe('1/8');
    expect((await member())!.wallet_synced_version).toBe(1);
    const n = await db().prepare(`SELECT COUNT(*) AS n FROM mock_wallet_objects`).first<{ n: number }>();
    expect(n!.n).toBe(1);
  });

  it('several pending jobs collapse: one push of the latest state, older jobs superseded', async () => {
    const { mock, visit, obj } = await setup();
    await visit('b1');
    await visit('b2');
    await visit('b3');
    const rep = await processOutbox(db(), mock, ORIGIN);
    expect(rep.done).toBe(1);
    expect(rep.superseded).toBe(2);
    expect((await obj())!.version).toBe(3);
  });

  it('a stale job never overwrites a newer balance', async () => {
    const { mock, visit, obj, m } = await setup();
    await visit('c1');
    await visit('c2');
    await processOutbox(db(), mock, ORIGIN); // pushes v2
    // re-queue an old v1 job (e.g. a duplicate delivery / stale retry)
    await db().prepare(`INSERT INTO outbox (id, tenant_id, member_id, kind, target_version, status, attempts, next_attempt_at, created_at, updated_at)
      SELECT 'obx_stale', tenant_id, id, 'wallet_sync', 1, 'pending', 0, 0, 0, 0 FROM members WHERE id = ?`).bind(m.memberId).run();
    const rep = await processOutbox(db(), mock, ORIGIN);
    expect(rep.superseded).toBe(1);
    expect((await obj())!.version).toBe(2);
  });

  it('provider failure is retried with backoff, then recovers', async () => {
    const { mock, visit, obj, member } = await setup();
    await visit('d1');
    await db().prepare(`UPDATE mock_wallet_faults SET remaining = 2 WHERE id = 1`).run();
    const now = Date.now();
    expect((await processOutbox(db(), mock, ORIGIN, { now })).retried).toBe(1);
    // pending wallet sync is visible separately from the recorded visit
    const mm = (await member())!;
    expect(mm.stamps).toBe(1);
    expect(mm.wallet_synced_version).toBeLessThan(mm.version);
    // not due yet
    expect((await processOutbox(db(), mock, ORIGIN, { now: now + 1000 })).picked).toBe(0);
    expect((await processOutbox(db(), mock, ORIGIN, { now: now + 31_000 })).retried).toBe(1);
    expect((await processOutbox(db(), mock, ORIGIN, { now: now + 31_000 + 61_000 })).done).toBe(1);
    expect((await obj())!.version).toBe(1);
    expect((await member())!.wallet_synced_version).toBe(1);
  });

  it('retry is bounded: job goes dead after MAX_ATTEMPTS', async () => {
    const { mock, visit } = await setup();
    await visit('e1');
    await db().prepare(`UPDATE mock_wallet_faults SET remaining = 100 WHERE id = 1`).run();
    let t = Date.now();
    for (let i = 0; i < MAX_ATTEMPTS + 2; i++) {
      await processOutbox(db(), mock, ORIGIN, { now: t });
      t += 3_700_000;
    }
    const j = await db().prepare(`SELECT status, attempts FROM outbox`).first<{ status: string; attempts: number }>();
    expect(j).toEqual({ status: 'dead', attempts: MAX_ATTEMPTS });
  });

  it('permanent (non-retryable) provider errors go dead immediately with detail', async () => {
    const { shop, visit } = await setup();
    await visit('f1');
    const bad: WalletProvider = {
      mode: 'mock', label: 'x', classId: (_t, p) => p, objectId: (_t, m) => m,
      verifyIssuer: async () => ({ ok: true, retryable: false, detail: '' }),
      ensureClass: async () => ({ ok: true, retryable: false, detail: '' }),
      upsertObject: async (): Promise<ProviderResult> => ({ ok: false, retryable: false, detail: 'object patch 403' }),
      saveUrl: async () => '', expireObject: async () => ({ ok: true, retryable: false, detail: '' }),
      addMessage: async () => ({ ok: true, retryable: false, detail: '' }), removeMessage: async () => ({ ok: true, retryable: false, detail: '' }), readBack: async () => null,
    };
    await processOutbox(db(), bad, ORIGIN);
    const j = await db().prepare(`SELECT status, last_error FROM outbox WHERE tenant_id = ?`).bind(shop.tenantId).first();
    expect(j).toEqual({ status: 'dead', last_error: 'object patch 403' });
  });

  it('member lease: a second worker skips while the first holds it; an expired lease is reclaimed', async () => {
    const { mock, visit, m } = await setup();
    await visit('g1');
    const now = Date.now();
    await db().prepare(`UPDATE members SET wallet_lock_until = ? WHERE id = ?`).bind(now + LEASE_MS, m.memberId).run();
    expect((await processOutbox(db(), mock, ORIGIN, { now })).skipped).toBe(1);
    // crashed worker: lease expires, job is picked up again
    expect((await processOutbox(db(), mock, ORIGIN, { now: now + LEASE_MS + 10_000 })).done).toBe(1);
  });

  it('slow push racing a newer change: synced version only moves forward', async () => {
    const { shop, m, visit, member } = await setup();
    await visit('h1');
    const pushed: number[] = [];
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const slow: WalletProvider = {
      mode: 'mock', label: 'slow', classId: (_t, p) => p, objectId: (_t, x) => x,
      verifyIssuer: async () => ({ ok: true, retryable: false, detail: '' }),
      ensureClass: async () => ({ ok: true, retryable: false, detail: '' }),
      upsertObject: async (_p: ProgramSnapshot, s: MemberSnapshot) => { await gate; pushed.push(s.version); return { ok: true, retryable: false, detail: '' }; },
      saveUrl: async () => '', expireObject: async () => ({ ok: true, retryable: false, detail: '' }),
      addMessage: async () => ({ ok: true, retryable: false, detail: '' }), removeMessage: async () => ({ ok: true, retryable: false, detail: '' }), readBack: async () => null,
    };
    const first = processOutbox(db(), slow, ORIGIN);
    await new Promise((r) => setTimeout(r, 20));
    await visit('h2'); // v2 written while v1 push is in flight
    release();
    await first;
    // #12: the lease holder pushes the newer version itself right after its own push (no cron needed), in order
    expect(pushed).toEqual([1, 2]);
    let mm = (await member())!;
    expect(mm.version).toBe(2);
    expect(mm.wallet_synced_version).toBe(2);
    await processOutbox(db(), slow, ORIGIN, { now: Date.now() + 1 });
    mm = (await member())!;
    expect(mm.wallet_synced_version).toBe(2);
    expect(pushed).toEqual([1, 2]); // nothing left to push
    void shop;
  });

  it('undo propagates to the wallet (1 -> 0)', async () => {
    const { shop, mock, visit, obj } = await setup();
    const v = await visit('u1');
    await processOutbox(db(), mock, ORIGIN);
    await reverseVisit(db(), { tenantId: shop.tenantId, id: v.visit.id, actorUserId: shop.ownerId, actorRole: 'owner', reason: 'wrong card' });
    await processOutbox(db(), mock, ORIGIN);
    expect(JSON.parse((await obj())!.body_json).loyaltyPoints.balance.string).toBe('0/8');
  });

  it('jobs for members without a saved pass complete without a provider call', async () => {
    const shop = await makeShop();
    const m = await makeMember(shop);
    await recordVisit(db(), { tenantId: shop.tenantId, locationId: shop.locationId, memberId: m.memberId, checkoutRef: 'n1', staffUserId: shop.staffId, actorRole: 'staff' });
    const mock = new MockWalletProvider(db(), ORIGIN, 'tst');
    expect((await processOutbox(db(), mock, ORIGIN)).done).toBe(1);
    const n = await db().prepare(`SELECT COUNT(*) AS n FROM mock_wallet_objects`).first<{ n: number }>();
    expect(n!.n).toBe(0);
  });

  it('program snapshot feeds the card view used for the pass', async () => {
    const shop = await makeShop({ stampsRequired: 5 });
    const snap = await loadProgramSnapshot(db(), shop.tenantId, shop.programId, ORIGIN);
    expect(snap).toMatchObject({ stampsRequired: 5, privacyUrl: `${ORIGIN}/privacy` });
    expect(cardView(5, snap!.stampsRequired).state).toBe('reward_ready');
    expect(await loadProgramSnapshot(db(), 'ten_other', shop.programId, ORIGIN)).toBeNull();
  });
});
