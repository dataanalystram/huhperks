import { expect, test } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

test('notification title previews live and survives saving a draft', async ({ context, page }) => {
  const shop = await seedShop();
  await signIn(context, shop.api);
  await page.goto('/app/campaigns');
  await page.getByRole('button', { name: 'Add title', exact: true }).click();
  await page.getByLabel('Notification title').fill('Weekend offer');
  await page.getByLabel('Your message').fill('Come in for a treat this weekend.');
  await expect(page.getByRole('region', { name: 'Sample Wallet notification' })).toContainText('Weekend offer');
  await page.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Message history' })).toContainText('Weekend offer');
  await page.reload();
  await expect(page.getByRole('list', { name: 'Message history' })).toContainText('Weekend offer');
});
