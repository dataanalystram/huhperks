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
