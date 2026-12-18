// Real Google Wallet test findings B1/B2 (16 Dec 2026): deleting a card must take the customer's details off the pass
// and the expire must reach the wallet even when the first call fails.
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { MockWalletProvider } from '../../src/worker/wallet/mock';
import { joinedCustomer, ownerWithShop } from './client';

const mock = () => new MockWalletProvider(env.DB, 'https://perks.test', 'tst');

async function savedCard(name: string) {
  const o = await ownerWithShop(name);
  const j = await joinedCustomer(o.joinCode, { firstName: 'Aoife', consent: true });
  expect((await j.cust.post('/api/public/card/save', { cardToken: j.token })).status).toBe(200);
  const m = await env.DB.prepare(`SELECT id FROM members WHERE member_code = ?`).bind(j.code).first<{ id: string }>();
  const objectId = mock().objectId(o.tid, m!.id);
  const obj = async () => {
    const r = await env.DB.prepare(`SELECT state, body_json FROM mock_wallet_objects WHERE object_id = ?`).bind(objectId).first<{ state: string; body_json: string }>();
    return { state: r!.state, body: JSON.parse(r!.body_json) as Record<string, unknown> };
  };
  return { o, j, memberId: m!.id, objectId, obj };
}

describe('B1: card delete clears personal details on the pass', () => {
  it('customer delete: pass EXPIRED and the first name is gone', async () => {
    const { j, obj } = await savedCard('Delete Name Shop');
    expect((await obj()).body.accountName).toBe('Aoife');
    expect((await j.cust.post('/api/public/card/delete', { cardToken: j.token })).status).toBe(200);
    const after = await obj();
    expect(after.state).toBe('EXPIRED');
    expect(after.body.state).toBe('EXPIRED');
    expect(after.body).not.toHaveProperty('accountName');
    expect(after.body).not.toHaveProperty('textModulesData');
    expect(after.body).not.toHaveProperty('messages');
  });

  it('owner delete: the same', async () => {
    const { o, memberId, obj } = await savedCard('Owner Delete Name Shop');
    expect((await o.c.post(`/api/t/${o.tid}/members/${memberId}/delete`)).status).toBe(200);
    const after = await obj();
    expect(after.state).toBe('EXPIRED');
    expect(after.body).not.toHaveProperty('accountName');
  });
});

const faults = (tid: string, n: number) => env.DB.prepare(`INSERT INTO mock_wallet_faults_t (tenant_id, remaining) VALUES (?, ?) ON CONFLICT(tenant_id) DO UPDATE SET remaining = excluded.remaining`).bind(tid, n).run();
const pending = (memberId: string) => env.DB.prepare(`SELECT attempts, next_attempt_at, last_error FROM wallet_expiries WHERE member_id = ?`).bind(memberId).first<{ attempts: number; next_attempt_at: number; last_error: string | null }>();

describe('B2: the expire on delete is retried until the wallet confirms', () => {
  it('one failed call: the request retries with backoff and the pass is expired; nothing left pending', async () => {
    const { o, j, memberId, obj } = await savedCard('Retry Once Shop');
    await faults(o.tid, 1);
    expect((await j.cust.post('/api/public/card/delete', { cardToken: j.token })).status).toBe(200);
    expect((await obj()).state).toBe('EXPIRED');
    expect(await pending(memberId)).toBeNull();
  });

  it('the wallet keeps failing: a durable pending expire survives the request and the cron finishes it', async () => {
    const { o, j, memberId, obj } = await savedCard('Retry Cron Shop');
    await faults(o.tid, 3 + 1); // every inline try fails, and the first cron try too
    const t0 = Date.now();
    expect((await j.cust.post('/api/public/card/delete', { cardToken: j.token })).status).toBe(200);
    expect((await obj()).state).toBe('ACTIVE'); // not expired yet...
    const p1 = await pending(memberId);
    expect(p1).toMatchObject({ attempts: 1, last_error: 'mock 503 (injected)' }); // ...but recorded
    expect(p1!.next_attempt_at).toBeGreaterThanOrEqual(t0 + 30_000);
    // not due yet: the cron leaves it alone
    const { runMaintenance } = await import('../../src/worker/index');
    await runMaintenance(env as never, t0 + 1_000);
    expect((await pending(memberId))!.attempts).toBe(1);
    // due: the cron tries, fails once more (backoff doubles), then succeeds and clears the row
    await runMaintenance(env as never, t0 + 40_000);
    const p2 = await pending(memberId);
    expect(p2!.attempts).toBe(2);
    expect(p2!.next_attempt_at).toBeGreaterThanOrEqual(t0 + 40_000 + 60_000);
    await runMaintenance(env as never, t0 + 40_000 + 61_000);
    expect(await pending(memberId)).toBeNull();
    const after = await obj();
    expect(after.state).toBe('EXPIRED');
    expect(after.body).not.toHaveProperty('accountName');
  });

  it('owner delete records the same pending expire; a card with no pass records nothing', async () => {
    const { o, memberId } = await savedCard('Owner Retry Shop');
    await faults(o.tid, 3);
    expect((await o.c.post(`/api/t/${o.tid}/members/${memberId}/delete`)).status).toBe(200);
    expect((await pending(memberId))!.attempts).toBe(1);
    const k = await joinedCustomer(o.joinCode); // never saved to a wallet
    const m2 = await env.DB.prepare(`SELECT id FROM members WHERE member_code = ?`).bind(k.code).first<{ id: string }>();
    expect((await k.cust.post('/api/public/card/delete', { cardToken: k.token })).status).toBe(200);
    expect(await pending(m2!.id)).toBeNull();
  });

  it('another shop cannot create a pending expire for a card it does not own', async () => {
    const a = await savedCard('Victim Shop');
    const b = await ownerWithShop('Other Shop');
    expect((await b.c.post(`/api/t/${b.tid}/members/${a.memberId}/delete`)).status).toBe(404);
    expect(await pending(a.memberId)).toBeNull();
    expect((await a.obj()).state).toBe('ACTIVE');
  });
});
