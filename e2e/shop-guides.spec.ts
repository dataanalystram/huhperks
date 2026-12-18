import { expect, test } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

test('shop guide links open real walkthroughs and phone steps without writing shop data', async ({ context, page }) => {
  const shop = await seedShop();
  await signIn(context, shop.api);
  const writes: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.includes(`/api/t/${shop.tid}/`) && !['GET', 'HEAD', 'OPTIONS'].includes(request.method())) {
      writes.push(request.url());
    }
  });

  await page.goto('/app/shop');
  await page.getByRole('link', { name: /How-to guides/ }).click();
  await expect(page.getByRole('heading', { name: 'How-to guides', exact: true })).toBeVisible();
  const steps = page.getByRole('list', { name: 'Getting started' });
  await expect(steps.getByRole('listitem')).toHaveCount(4);
  await expect(steps.getByRole('link', { name: /Make a card/ })).toHaveAttribute('href', '/app/card');
  await expect(steps.getByRole('link', { name: /Put out your join code/ })).toHaveAttribute('href', '/app/poster');
  await expect(steps.getByRole('link', { name: /Check redemption/ })).toHaveAttribute('href', '/app/reward/studio');
  await steps.getByRole('link', { name: /Rehearse a paid visit/ }).click();
  await expect(page.getByRole('heading', { name: 'Rehearse a visit', exact: true })).toBeVisible();

  await page.goto('/app/shop');
  await page.getByRole('link', { name: /How-to videos/ }).click();
  await expect(page.getByText('Recorded videos aren’t available.', { exact: false })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open interactive walkthrough' })).toHaveAttribute('href', '/app/stamp/rehearsal');
  await page.getByRole('link', { name: 'Open Reward Studio' }).click();
  await expect(page.getByRole('heading', { name: 'Reward Studio', exact: true })).toBeVisible();

  await page.goto('/app/shop');
  await page.getByRole('link', { name: 'Show setup steps' }).click();
  await expect(page).toHaveURL(/\/app\/settings\/phone$/);
  await page.reload();
  const setup = page.getByRole('article', { name: 'Use it as an app' });
  await expect(setup.getByRole('heading', { name: 'iPhone' })).toBeVisible();
  await expect(setup.getByRole('heading', { name: 'Android' })).toBeVisible();
  await expect(setup.getByText('not a customer Wallet pass', { exact: false })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  expect(writes).toEqual([]);
});
