import { expect, it } from 'vitest';
import { ownerWithShop } from './client';

it('rejects invalid offers before writing a D1 draft and preserves the fields of valid offers', async () => {
  const shop = await ownerWithShop('Campaign guardrails');
  const path = `/api/t/${shop.tid}/campaigns`;
  const lastDay = '2099-12-31';
  for (const offer of [
    { kind: 'percent_off', value: 101, lastDay },
    { kind: 'amount_off', value: 1000, lastDay },
    { kind: 'bonus_stamps', value: 6, lastDay },
    { kind: 'free_item', value: 1, onWhat: '  ', lastDay },
    { kind: 'percent_off', value: 10, lastDay: '2099-02-29' },
    { kind: 'percent_off', value: 10, lastDay: '2099-04-31' },
  ]) {
    const draft = await shop.c.post(path, { message: 'A treat.', offer });
    expect(draft.status, draft.text).toBe(400);
  }
  expect((await shop.c.get(path)).json.history.total).toBe(0);
  const offer = { kind: 'free_item', value: 1, onWhat: 'Tea', lastDay };
  const draft = await shop.c.post(path, { message: 'A treat.', title: 'Winter offer', offer });
  expect(draft.status, draft.text).toBe(201);
  expect((await shop.c.get(path)).json.campaigns[0]).toMatchObject({ status: 'draft', title: 'Winter offer', offer });
});

it('rejects a near-time schedule rather than silently sending immediately', async () => {
  const { c, tid } = await ownerWithShop();
  const path = `/api/t/${tid}/campaigns`;
  const r = await c.post(path, { message: 'Sample message', sendAt: Date.now() + 10_000, send: true });
  expect(r.status).toBe(400);
  expect((await c.get(path)).json.campaigns).toHaveLength(0);
});
