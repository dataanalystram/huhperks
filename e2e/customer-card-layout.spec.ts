import { expect, test } from '@playwright/test';
import { seedShop } from './v2-seed';

test('customer card puts the QR, feedback and clearly marked Wallet preview before secondary details', async ({ page }) => {
  const shop = await seedShop({ kind: 'spin', customers: [{ name: 'Aoife', visits: 1 }] });
  await page.route('**/api/public/card', async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    json.card.shopNote = { text: 'See you next time.', at: Date.now() };
    await route.fulfill({ response, json });
  });
  const member = shop.members[0]!;
  await page.goto('/card#' + member.token);
  const card = page.getByRole('main');
  const feedback = card.getByRole('form', { name: 'How did today go?' });
  const wallet = card.getByRole('region', { name: 'Save to your phone' });
  const note = card.getByRole('region', { name: 'A note from E2E Milk Bar' });
  const details = card.getByRole('region', { name: 'Card details' });
  await expect(feedback.getByRole('button', { name: 'Send to E2E Milk Bar' })).toBeDisabled();
  await expect(note.getByText('See you next time.')).toBeVisible();
  await expect(wallet.getByText(/opens a sample in your browser/i)).toBeVisible();
  await expect(wallet.getByRole('button', { name: 'Add to Apple Wallet' })).toHaveCount(0);
  await expect(wallet.getByRole('button', { name: 'Add to Google Wallet' })).toHaveCount(0);
  const positions = await Promise.all([card.getByText(member.code, { exact: true }).first(), feedback, wallet, note, details].map(async (item) => (await item.boundingBox())!.y));
  expect(positions).toEqual([...positions].sort((a, b) => a - b));
  for (const name of ['How you earn stamps', 'Prizes and chances']) {
    const row = details.getByText(name, { exact: true });
    const disclosure = row.locator('..');
    await expect(disclosure).not.toHaveAttribute('open', '');
    await row.click();
    await expect(disclosure).toHaveAttribute('open', '');
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
  await wallet.getByRole('button', { name: 'Preview Wallet pass' }).click();
  await expect(page).toHaveURL(/\/mock-wallet\?object=/);
});

test('a design-only card never advertises Wallet saving', async ({ page }) => {
  const shop = await seedShop({ kind: 'coupon', customers: [{ name: 'Aoife', visits: 0 }] });
  await page.goto('/card#' + shop.members[0]!.token);
  await expect(page.getByText(/Coupon test card. It cannot be redeemed or saved to Wallet/)).toBeVisible();
  await expect(page.getByRole('region', { name: 'Save to your phone' })).toHaveCount(0);
});
