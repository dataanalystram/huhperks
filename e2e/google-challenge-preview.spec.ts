import { expect,test } from '@playwright/test';
import { seedShop,signIn } from './v2-seed';

test('Google Challenge preview shows its issued artwork and native progress, not the web SVG', async ({ context,page }) => {
  const shop = await seedShop({ kind: 'challenge', config: { days: 30, layout: 'weeks', reward: 'A free bath', closedWeekdays: [1, 2, 3] }, design: { cardColor: '#171A33', stampColor: '#19D1EC', symbol: 'dumbbell' } });
  await signIn(context, shop.api);
  await page.goto('/app/card');
  await page.getByRole('button', {name:'Google Wallet', exact:true}).click();
  const phone = page.getByRole('region', {name:/Google Wallet preview/});
  await expect(phone.getByText('30-Day Challenge')).toBeVisible();
  await expect(phone.locator('#programme-balance')).toHaveText('12/30');
  await expect(phone.getByText('12 days', {exact:true})).toBeVisible();
  await expect(phone.getByText(/free bath/)).toBeVisible();
  const hero = phone.getByRole('img', { name: /Day 12 of 30/ });
  await expect(hero).toHaveAttribute('src', /\/brand\/wallet\/gen\/v4\/c-.*-30-12-.*\.png$/);
  await expect.poll(() => hero.evaluate((el: HTMLImageElement) => [el.naturalWidth, el.naturalHeight])).toEqual([1032,812]);
  await expect(phone.locator('svg.challenge-art')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
  await page.getByRole('button', {name:'Apple Wallet', exact:true}).click();
  await expect(page.locator('.card-hub svg.challenge-art text[data-weekday]')).toHaveCount(7);
});
