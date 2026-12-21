import { expect, test } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

test('Today leaves the non-Challenge card preview paths intact', async ({ context, page }) => {
  for (const kind of ['stamps', 'spin', 'points', 'levels', 'prepaid', 'membership', 'visit_pack', 'coupon'] as const) {
    await context.clearCookies();
    const s = await seedShop({ kind });
    await signIn(context, s.api);
    await page.goto('/app');
    const card = page.getByRole('link', { name: 'Open Your card' });
    await expect(card).toBeVisible();
    await expect(card).toHaveAttribute('href', '/app/card');
    await expect(card.locator('[data-today-face="challenge"], .challenge-art')).toHaveCount(0);
    await expect(card.locator(kind === 'stamps' || kind === 'spin' ? '.studio-wallet-preview' : '.k-pass')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth) + 1);
  }
});
