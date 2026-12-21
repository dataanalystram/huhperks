import { expect, test } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

test('Points reward page rehearses saved thresholds without changing the card or issuing anything', async ({ context, page }) => {
  const shop = await seedShop({ kind: 'points', config: { rewards: [{ title: 'Coffee', points: 50 }, { title: 'Lunch', points: 150 }] } });
  await signIn(context, shop.api);
  const programPath = '/api/t/' + shop.tid + '/program';
  const before = (await shop.api.call('GET', programPath)).program.revision;
  const writes: string[] = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname.startsWith('/api/') && !['GET', 'HEAD', 'OPTIONS'].includes(request.method())) writes.push(request.method());
  });
  await page.goto('/app/reward');
  await expect(page.getByRole('heading', { name: 'When a reward unlocks' })).toBeVisible();
  await expect(page.getByText(/^Preview only/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Publish|Save draft/ })).toHaveCount(0);
  const rewardEdit = page.getByRole('link', { name: 'Edit Points rewards' });
  await expect(rewardEdit).toHaveAttribute('href', '/app/card/setup/points/rewards');
  const stage = page.getByLabel('Preview screen');
  await page.getByLabel('Reward to preview').selectOption({ label: 'Lunch · 150 points' });
  const phone = page.getByRole('complementary', { name: 'Points phone preview' });
  for (const wallet of ['Apple Wallet', 'Google Wallet']) {
    await phone.getByRole('button', { name: wallet }).click();
    for (const [phase, balance] of [['progress', '149'], ['ready', '150'], ['used', '0']] as const) {
      await stage.selectOption(phase);
      await expect(phone.locator('#programme-balance')).toHaveText(balance);
      if (phase === 'ready') await expect(phone.locator('#programme-card-note')).toContainText('Lunch');
    }
  }
  expect(writes).toEqual([]);
  expect((await shop.api.call('GET', programPath)).program.revision).toEqual(before);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
  await rewardEdit.click();
  await expect(page).toHaveURL(/\/app\/card\/setup\/points\/rewards$/);
  await expect(page.getByLabel('Reward 2', { exact: true })).toHaveValue('Lunch');
});
