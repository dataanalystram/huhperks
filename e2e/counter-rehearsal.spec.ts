import { expect, test } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

test('counter rehearsal cancels, blocks replay, and redeems once without writes', async ({ context, page }) => {
  const shop = await seedShop({ config: { stamps: 4, reward: 'A sample tea' }, customers: [{ name: 'Existing customer', visits: 1 }] });
  await signIn(context, shop.api);
  const before = await shop.api.call('GET', `/api/t/${shop.tid}/today`);
  await page.goto('/app');
  await page.getByRole('link', { name: 'Rehearse a visit' }).click();
  await expect(page).toHaveURL(/\/app\/stamp\/rehearsal$/);
  await expect(page.getByRole('heading', { name: 'Rehearse a visit' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => document.documentElement.clientWidth));
  const requests: string[] = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname.startsWith('/api/')) requests.push(`${request.method()} ${new URL(request.url()).pathname}`);
  });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const progress = page.getByRole('progressbar', { name: 'Practice stamp progress' });
  await button('Save sample card').click();
  await expect(button('Open checkout')).toBeFocused();
  await button('Open checkout').press('Enter');
  await expect(progress).toHaveAttribute('value', '0');
  await button('Cancel checkout').click();
  await expect(page.getByRole('status')).toContainText('No stamp was added');
  await expect(progress).toHaveAttribute('value', '0');
  await button('Open checkout').click();
  await button('Confirm paid visit').click();
  await expect(progress).toHaveAttribute('value', '1');
  await button('Check repeat confirmation').click();
  await expect(page.getByRole('status')).toContainText('Repeat confirmation blocked');
  await expect(progress).toHaveAttribute('value', '1');
  for (let i = 1; i < 4; i++) {
    await button('Open next checkout').click();
    await button('Confirm paid visit').click();
  }
  await expect(progress).toHaveAttribute('value', '4');
  await button('Redeem sample reward').click();
  await expect(page.getByText('Redeemed once', { exact: true })).toBeVisible();
  await expect(button('Redeem sample reward')).toHaveCount(0);
  await expect(progress).toHaveAttribute('value', '0');
  await button('Start a fresh rehearsal').click();
  await expect(button('Save sample card')).toBeVisible();
  expect(requests).toEqual([]);
  const after = await shop.api.call('GET', `/api/t/${shop.tid}/today`);
  expect(after.counter).toEqual(before.counter);
  expect(after.totals).toEqual(before.totals);

  const deepLink = await page.reload();
  expect(deepLink?.status()).toBe(200);
  await expect(button('Save sample card')).toBeVisible();
});
