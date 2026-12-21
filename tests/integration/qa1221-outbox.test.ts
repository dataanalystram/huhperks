/**
 * QA 21 Dec 2026 (P0 #2): Google answers 400 "Image cannot be loaded" while our artwork cannot be served (cold
 * render, Cloudflare 1102). Such a push is retried with backoff instead of going dead after one try, and a job that
 * lands later keeps no stale last_error.
 */
import { describe, expect, it } from 'vitest';
import { recordVisit } from '../../src/worker/services/ledger';
import { processOutbox } from '../../src/worker/services/outbox';
import { classify } from '../../src/worker/wallet/google';
import { MockWalletProvider } from '../../src/worker/wallet/mock';
import type { ProviderResult, WalletProvider } from '../../src/worker/wallet/provider';
import { db, makeMember, makeShop } from './fixtures';

const ORIGIN = 'https://perks.test';

describe('outbox: transient Google artwork failures (QA 21 Dec 2026)', () => {
  it('"Image cannot be loaded" is retried with backoff, then succeeds and clears last_error', async () => {
    const shop = await makeShop();
    const m = await makeMember(shop);
    const mock = new MockWalletProvider(db(), ORIGIN, 'tst');
    await db().prepare(`INSERT INTO wallet_refs (member_id, tenant_id, provider, class_id, object_id, created_at) VALUES (?, ?, 'mock', ?, ?, ?)`)
      .bind(m.memberId, shop.tenantId, mock.classId(shop.tenantId, shop.programId), mock.objectId(shop.tenantId, m.memberId), Date.now()).run();
    await recordVisit(db(), { tenantId: shop.tenantId, locationId: shop.locationId, memberId: m.memberId, checkoutRef: 'qa1221-o1', staffUserId: shop.staffId, actorRole: 'staff' });
    let failing = true;
    const flaky: WalletProvider = {
      ...mock, mode: mock.mode, classId: mock.classId.bind(mock), objectId: mock.objectId.bind(mock),
      ensureClass: mock.ensureClass.bind(mock), saveUrl: mock.saveUrl.bind(mock), expireObject: mock.expireObject.bind(mock),
      addMessage: mock.addMessage.bind(mock), removeMessage: mock.removeMessage.bind(mock), readBack: mock.readBack.bind(mock), verifyIssuer: mock.verifyIssuer.bind(mock),
      upsertObject: async (p, s): Promise<ProviderResult> => (failing ? classify(400, 'object patch 400: Image cannot be loaded') : mock.upsertObject(p, s)),
    };
    const t = Date.now();
    const r1 = await processOutbox(db(), flaky, ORIGIN, { now: t });
    expect(r1.retried).toBe(1);
    const j1 = await db().prepare(`SELECT status, attempts, last_error, next_attempt_at FROM outbox WHERE member_id = ?`).bind(m.memberId).first<{ status: string; attempts: number; last_error: string; next_attempt_at: number }>();
    expect(j1).toMatchObject({ status: 'pending', attempts: 1, last_error: 'object patch 400: Image cannot be loaded' });
    expect(j1!.next_attempt_at).toBeGreaterThan(t);
    // the cron before the backoff is due leaves it alone
    expect((await processOutbox(db(), flaky, ORIGIN, { now: t + 1_000 })).picked).toBe(0);
    failing = false;
    const r2 = await processOutbox(db(), flaky, ORIGIN, { now: t + 60_000 });
    expect(r2.done).toBe(1);
    const j2 = await db().prepare(`SELECT status, last_error FROM outbox WHERE member_id = ?`).bind(m.memberId).first();
    expect(j2).toEqual({ status: 'done', last_error: null });
  });
});
