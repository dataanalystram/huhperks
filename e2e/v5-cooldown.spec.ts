/** v5 D2: the wait between stamps never blocks an owner: off, custom, override with an explanation, idempotent retry. */
import { expect, test } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

async function setWait(page: import('@playwright/test').Page, on: boolean, amount?: number, unit?: 'minutes' | 'hours') {
  await page.goto('/app/settings/counter');
  const sw = page.locator('#counter').getByRole('switch', { name: 'Wait between stamps' });
  if ((await sw.getAttribute('aria-checked')) !== String(on)) await sw.click();
  if (on && amount !== undefined) {
    await page.locator('[data-hp-id="settings.counter.unit"]').selectOption(unit ?? 'minutes');
    await page.locator('[data-hp-id="settings.counter.amount"]').fill(String(amount));
  }
  await page.locator('[data-hp-id="settings.counter.save"]').click();
  await expect(page.locator('#counter').getByRole('status').filter({ hasText: /Saved/ })).toBeVisible();
}
async function pick(page: import('@playwright/test').Page, name: string) {
  await page.goto('/app/stamp');
  await page.getByRole('button', { name: new RegExp(name) }).first().click();
}

test('off: back-to-back stamps both count', async ({ page, context }) => {
  const s = await seedShop({ customers: [{ name: 'Cool Off', visits: 0 }] });
  await signIn(context, s.api);
  await setWait(page, false);
  await pick(page, 'Cool Off');
  await page.locator('[data-hp-id="counter.stamp.give"]').click();
  await expect(page.getByRole('status').filter({ hasText: /got a stamp/ })).toBeVisible();
  await page.locator('[data-hp-id="counter.stamp.give"]').click();
  await expect(page.getByRole('status').filter({ hasText: /got a stamp/ })).toBeVisible();
  const m = await s.api.call('GET', `/api/t/${s.tid}/members/${s.members[0]!.id}`);
  expect(m.customer.stamps).toBe(2);
});

test('custom 30 minutes: the counter explains the wait and the owner overrides; the override is logged', async ({ page, context }) => {
  const s = await seedShop({ customers: [{ name: 'Cool Custom', visits: 0 }] });
  await signIn(context, s.api);
  await setWait(page, true, 30, 'minutes');
  await pick(page, 'Cool Custom');
  await page.locator('[data-hp-id="counter.stamp.give"]').click();
  await expect(page.getByRole('status').filter({ hasText: /got a stamp/ })).toBeVisible();
  await page.locator('[data-hp-id="counter.stamp.give"]').click();
  await expect(page.getByRole('status').filter({ hasText: /waits 30 minutes between stamps/ })).toBeVisible();
  await page.locator('[data-hp-id="counter.stamp.again"]').click();
  await expect(page.getByRole('status').filter({ hasText: /got a stamp/ })).toBeVisible();
  const audit = await s.api.call('GET', `/api/t/${s.tid}/audit`);
  expect(JSON.stringify(audit)).toContain('visit.cooldown_override');
  // design pass 1: the owner sees the override where the counter promised, in the counter feed and the customer history
  await page.goto('/app/stamp');
  await expect(page.locator('[data-hp-id^="activity.feed.override-"]').first()).toHaveText('Stamp again (override)');
  await page.goto(`/app/customers/${s.members[0]!.id}`);
  await expect(page.locator('.profile-history [data-hp-id^="activity.feed.override-"]')).toHaveCount(1);
  await expect(page.locator('.profile-history').getByText('Stamp again (override)')).toBeVisible();
});

test('idempotent retry: the same checkout sent twice is one stamp, with the wait off', async ({ page, context }) => {
  const s = await seedShop({ customers: [{ name: 'Cool Retry', visits: 0 }] });
  await signIn(context, s.api);
  await setWait(page, false);
  const body = { memberId: s.members[0]!.id, checkoutRef: `retry-${Date.now()}` };
  const a = await s.api.call('POST', `/api/t/${s.tid}/visits`, body, { 'idempotency-key': `k1-${Date.now()}` });
  const b = await s.api.call('POST', `/api/t/${s.tid}/visits`, body, { 'idempotency-key': `k2-${Date.now()}` });
  expect(a.duplicate).toBe(false);
  expect(b.duplicate).toBe(true);
  expect(b.member.stamps).toBe(1);
});
