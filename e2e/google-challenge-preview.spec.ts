import { expect,test } from '@playwright/test';
import { seedShop,signIn } from './v2-seed';

test('Google Challenge hub keeps its rich designer artwork on both platforms', async ({ context,page }) => {
  const shop = await seedShop({ kind: 'challenge', config: { days: 30, layout: 'weeks', reward: 'A free bath', closedWeekdays: [1, 2, 3] }, design: { cardColor: '#171A33', stampColor: '#19D1EC', symbol: 'dumbbell' } });
  await signIn(context, shop.api);
  await page.goto('/app/card');
  await page.getByRole('button', {name:'Google Wallet', exact:true}).click();
  const phone = page.getByRole('region', {name:/Google Wallet preview/});
  const strip = phone.locator('svg.challenge-art[data-challenge-layout="weeks"]');
  await expect(strip).toBeVisible();
  await expect(strip).toHaveAttribute('aria-label','Day 12 of 30');
  await expect(strip.locator('text[data-weekday]')).toHaveCount(7);
  await expect(strip.getByText('STREAK',{exact:true})).toBeVisible();
  await expect(phone.getByText(/free bath/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
  await page.getByRole('button', {name:'Apple Wallet', exact:true}).click();
  await expect(page.locator('.card-hub svg.challenge-art text[data-weekday]')).toHaveCount(7);
});
