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

test('inline offer calendar works by keyboard without leaving the composer', async ({ context, page }) => {
  const shop = await seedShop();
  await signIn(context, shop.api);
  await page.goto('/app/campaigns');
  await page.getByRole('button', { name: 'Add an offer' }).click();
  const field = page.getByLabel('Last day of offer');
  const trigger = page.getByRole('button', { name: 'Calendar', exact: true });
  const calendar = page.getByRole('dialog', { name: 'Offer expiry calendar' });
  for (const kind of ['Percent off', 'Amount off', 'Something free', 'Bonus stamps']) {
    await page.getByRole('radio', { name: kind }).check();
    const before = await field.inputValue();
    await trigger.click();
    await expect(calendar).toBeVisible();
    await expect(calendar.locator('[data-active="true"]')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    const next = new Date(`${before}T12:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    await expect(field).toHaveValue(next.toISOString().slice(0, 10));
    await expect(trigger).toBeFocused();
  }
  await trigger.click();
  await page.keyboard.press('Escape');
  await expect(calendar).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth + 1));
});
