import { expect, test } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

test('Challenge Stamps layout and Points display the selected mark without publishing the draft', async ({ context, page }) => {
  const challenge = await seedShop({ kind: 'challenge', config: { layout: 'stamps' } });
  await signIn(context, challenge.api);
  await page.goto('/app/card/design');
  await page.locator('[data-part="stamp"]').click();
  await expect(page).toHaveURL(/\/challenge\/stamp$/);
  let live = page.getByRole('complementary', { name: 'Live preview' });
  await live.getByRole('button', { name: 'Apple Wallet' }).click();
  await page.getByRole('radio', { name: 'Name seal', exact: true }).click();
  await expect(live.locator('svg.challenge-art')).toHaveAttribute('data-challenge-layout', 'stamps');
  await expect(live.locator('[data-day="1"] text')).toContainText('EM');
  const before = (await challenge.api.call('GET', '/api/t/' + challenge.tid + '/program')).program.revision;
  expect(before.design.stampStyle).not.toBe('seal');
  await page.getByRole('button', { name: /Done: publish these settings/ }).click();
  await expect(page).toHaveURL(/\/app\/card\/design$/);
  const after = (await challenge.api.call('GET', '/api/t/' + challenge.tid + '/program')).program.revision;
  expect(after.design.stampStyle).toBe('seal');
  expect(after.config.layout).toBe('stamps');
  await page.goto('/app/card/setup/points/stamp');
  live = page.getByRole('complementary', { name: 'Live preview' });
  await page.getByRole('radio', { name: 'Name seal', exact: true }).click();
  await expect(live.locator('.hp-points-stamp')).toContainText('EM');
});
