// roadmap3 bug 8 (21 Dec 2026): on a phone the live preview scrolls out of view while a part is edited. A compact copy
// (Card.tsx MiniPreview) rides under the app header while the preview is off screen, mirrors every change, takes you
// back to the full preview, never overflows sideways, and never shows on a wide screen.
import { expect, test } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

test('phone: a compact preview follows the form while the live preview is out of view', async ({ context, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const shop = await seedShop({ design: { symbol: 'cup', pattern: 'grid', stampStyle: 'symbol' } });
  await signIn(context, shop.api);
  await page.goto('/app/card/design/gift');
  const mini = page.locator('[data-hp-id="card.designer.mini-preview"]');
  const live = page.getByRole('article', { name: 'Live preview' });
  // opening a part focuses its question, which scrolls the preview away: the compact copy shows
  await expect(page.getByRole('button', { name: 'Yes, add a gift' })).toBeVisible();
  await page.evaluate(() => document.getElementById('desk-card-form')!.scrollIntoView({ block: 'start' }));
  await expect(mini).toBeVisible();
  const header = await page.locator('.hp-deck').boundingBox();
  const box = (await mini.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(Math.floor(header!.y + header!.height));
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  // it draws the same band as the live preview, and follows a change made in the form
  const band = () => live.locator('svg.stamp-panel').getAttribute('aria-label');
  await expect(mini.locator('svg.stamp-panel-mini')).toHaveAttribute('aria-label', (await band())!);
  await page.getByRole('button', { name: 'Yes, add a gift' }).click();
  await expect(mini.locator('[data-preview-gift-stamp]')).toHaveCount(1);
  await expect(mini.locator('svg.stamp-panel-mini')).toHaveAttribute('aria-label', (await band())!);
  await expect(mini).toContainText('gift at stamp');
  // still under the header after scrolling further down the form
  await page.mouse.wheel(0, 400);
  await expect(mini).toBeVisible();
  expect((await mini.boundingBox())!.y).toBeGreaterThanOrEqual(Math.floor(header!.y + header!.height));
  // "Preview" goes back to the full preview, and the compact copy steps aside
  await mini.getByRole('button', { name: 'Preview' }).click();
  await expect(live.locator('#studio-frame')).toBeInViewport({ ratio: 0.2 });
  await expect(mini).toBeHidden();
  // the full preview sits just under the app header, not tucked beneath it
  const head = (await page.locator('.hp-deck').boundingBox())!;
  await expect.poll(async () => Math.round((await live.boundingBox())!.y - (head.y + head.height))).toBeGreaterThanOrEqual(0);
  expect(Math.round((await live.boundingBox())!.y - (head.y + head.height))).toBeLessThanOrEqual(16);
  // the Stamp part has its own stamp stage and its choices at the top of the form: the compact copy stays away
  await page.goto('/app/card/design/stamp');
  await expect(page.getByRole('group', { name: 'Stamp edge' })).toBeVisible();
  await page.evaluate(() => document.getElementById('desk-card-form')!.scrollIntoView({ block: 'start' }));
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(300);
  await expect(mini).toBeHidden();
});

test('wide screens never show the compact preview', async ({ context, page }, info) => {
  test.skip(info.project.name !== 'desktop', 'one wide check is enough');
  await page.setViewportSize({ width: 1440, height: 900 });
  const shop = await seedShop({ design: { symbol: 'cup', pattern: 'grid' } });
  await signIn(context, shop.api);
  await page.goto('/app/card/design/colours');
  await page.mouse.wheel(0, 1200);
  await page.waitForTimeout(300);
  await expect(page.locator('[data-hp-id="card.designer.mini-preview"]')).toBeHidden();
});
