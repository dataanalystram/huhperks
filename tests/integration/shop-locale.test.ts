// v3.2: the shop's own time zone and currency (no fixed place).
import { describe, expect, it } from 'vitest';
import { ownerWithShop } from './client';

describe('shop time zone and currency', () => {
  it('a new shop answers with its own values; saving changes them; junk is refused', async () => {
    const o = await ownerWithShop('Zone Cafe');
    const s0 = await o.c.get(`/api/t/${o.tid}/settings`);
    expect(s0.json.settings.money.timezone).toMatch(/\//);
    expect(s0.json.settings.money.currency).toMatch(/^[A-Z]{3}$/);
    const put = await o.c.put(`/api/t/${o.tid}/settings/money`, { value: { avgSpendCents: 900, currency: 'GBP', timezone: 'Europe/London' } });
    expect(put.status).toBe(200);
    expect(put.json.value).toMatchObject({ currency: 'GBP', timezone: 'Europe/London' });
    const s1 = await o.c.get(`/api/t/${o.tid}/settings`);
    expect(s1.json.settings.money).toMatchObject({ currency: 'GBP', timezone: 'Europe/London', avgSpendCents: 900 });
    expect((await o.c.put(`/api/t/${o.tid}/settings/money`, { value: { timezone: 'Atlantis/Lost' } })).status).toBe(400);
    expect((await o.c.get(`/api/t/${o.tid}/today`)).status).toBe(200);
    expect((await o.c.get(`/api/t/${o.tid}/members`)).status).toBe(200);
  });
});
