import { expect, test } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

test('save bar: hidden until something changes, then Save and Discard stay in reach; nothing clips sideways', async ({ context, page }, testInfo) => {
  if (testInfo.project.name === 'desktop') await page.setViewportSize({ width: 320, height: 640 });
  const shop = await seedShop();
  await signIn(context, shop.api);
  await page.goto('/app/programs');
  const save = page.locator('[data-hp-id="programs.actions.save"]');
  const bar = page.locator('[data-hp-id="programs.actions.bar"]');
  await expect(bar).toBeHidden();
  await page.getByRole('button', { name: 'Add a pass' }).click();
  await page.getByLabel('Pass name', { exact: true }).fill('Ten coffees');
  await expect(save).toBeInViewport();
  await expect(page.locator('[data-hp-id="programs.actions.discard"]')).toBeInViewport();
  await expect(page.locator('[data-hp-id="programs.actions.status"]')).toHaveText('Unsaved changes');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
  // the summary is a collapsible block at the top on phones, open by default
  const toggle = page.locator('[data-hp-id="programs.summary.toggle"]');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await toggle.click();
  await expect(page.locator('[data-hp-id="programs.summary.lines"]')).toBeHidden();
  await toggle.click();
  await page.screenshot({ path: testInfo.outputPath('save-bar.png') });
  await save.click();
  await expect(page.locator('[data-hp-id="programs.actions.status"]')).toContainText('Saved.');
  await page.reload();
  await expect(page.getByLabel('Pass name', { exact: true })).toHaveValue('Ten coffees');
  await expect(bar).toBeHidden();
});

test('desktop: the save bar and the live summary stay in view while the tiles scroll', async ({ context, page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'desktop layout');
  await page.setViewportSize({ width: 1440, height: 900 });
  const shop = await seedShop();
  await signIn(context, shop.api);
  await page.goto('/app/programs');
  await page.locator('[data-hp-id="programs.stamps.vip-on"]').click();
  await page.mouse.wheel(0, 900);
  await expect(page.locator('[data-hp-id="programs.actions.save"]')).toBeInViewport();
  await expect(page.locator('[data-hp-id="programs.summary.lines"]')).toBeInViewport();
  await expect(page.locator('[data-hp-id="programs.summary.lines"]')).toContainText('Silver after 10 visits');
  await page.screenshot({ path: testInfo.outputPath('earn-desktop.png') });
});
