/** v2 app click-through, tab by tab (synthetic data; simulated Wallet). */
import { expect, test } from '@playwright/test';
import { resetLocal } from './reset';
import { stubTurnstile } from './turnstile-stub';
import { seedShop, signIn } from './v2-seed';

test.describe.configure({ timeout: 120_000 });
test.beforeEach(async ({ context }) => {
  resetLocal();
  await stubTurnstile(context);
});

test('Today: greeting, join QR share, in today, 7 days, card, stamp shortcut', async ({ page, context }) => {
  const s = await seedShop({ customers: [{ name: 'Lena', visits: 2 }] });
  await signIn(context, s.api);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/app');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('E2E Milk Bar');
  await expect(page.getByRole('link', { name: /1 in today\. See who/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /2 visits in the last seven days/ })).toBeVisible();
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:8787' });
  await page.getByRole('button', { name: 'Share it', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Link copied' })).toBeVisible();
  await page.getByRole('link', { name: 'Stamp a card' }).last().click();
  await expect(page).toHaveURL(/\/app\/stamp$/);
  expect(errors).toEqual([]);
});

test('Stamp: find, +1, +3, regular banner, reward ready, give reward, undo', async ({ page, context }) => {
  const s = await seedShop({ customers: [{ name: 'Aoife', visits: 2 }] });
  await signIn(context, s.api);
  await page.goto('/app/stamp');
  await page.getByRole('searchbox', { name: 'Search customers' }).fill('Aoi');
  await page.getByRole('button', { name: /^Aoife, 2 of 8 stamps/ }).click();
  await expect(page.getByRole('heading', { name: 'Aoife' })).toBeVisible();
  await page.getByRole('button', { name: 'Give a stamp' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Aoife got a stamp.' })).toBeVisible();
  await page.getByRole('button', { name: 'Give 3 stamps' }).click();
  await expect(page.getByRole('status').filter({ hasText: /Fourth visit! Aoife is now a regular\./ })).toBeVisible();
  await page.getByRole('button', { name: 'Give 2 stamps' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'The reward is ready' })).toBeVisible();
  await page.getByRole('button', { name: 'Undo the last stamp' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Undo stamp' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Stamp undone.' })).toBeVisible();
  await page.getByRole('button', { name: 'Give 2 stamps' }).click();
  await page.getByRole('button', { name: 'Give the reward' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Aoife got a free coffee.' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Their card' })).toContainText('0/8');
});

test('Stamp: cooldown asks "Stamp again"', async ({ page, context }) => {
  const s = await seedShop({ config: { earn: { cooldownHours: 4 } }, customers: [{ name: 'Cian', visits: 1 }] });
  await signIn(context, s.api);
  await page.goto('/app/stamp');
  await page.getByRole('button', { name: /^Cian/ }).click();
  await page.getByRole('button', { name: 'Give a stamp' }).click();
  await expect(page.getByRole('status').filter({ hasText: /inside your 4-hour wait/ })).toBeVisible();
  await page.getByRole('button', { name: 'Stamp again' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Cian got a stamp.' })).toBeVisible();
});
