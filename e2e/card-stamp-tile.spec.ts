import { expect, test } from '@playwright/test';
import { PROGRAM_KINDS } from '../src/shared/schemas/programs';
import { PARTS } from '../src/shared/card-model';
import { seedShop, signIn } from './v2-seed';

test('stamp tile keeps edge and mark centred, and preview uses that edge across the nine kinds', async ({ context, page }, info) => {
  test.setTimeout(110_000);
  if (info.project.name === 'desktop') await page.setViewportSize({ width: 1191, height: 794 });
  if (info.project.name === 'iphone') await page.setViewportSize({ width: 320, height: 700 });
  const kinds = ['prepaid', ...PROGRAM_KINDS.filter((kind) => kind !== 'prepaid')] as const;
  for (const [i, kind] of kinds.entries()) await test.step(kind, async () => {
    const edge = i % 2 ? 'scalloped' : 'rosette';
    const face = i % 3 ? 'symbol' : 'seal';
    await context.clearCookies();
    const shop = await seedShop({ kind, ...(kind === 'challenge' ? { config: { layout: 'stamps' } } : {}), design: { symbol: 'cup', stampEdge: edge, stampStyle: kind === 'prepaid' ? 'symbol' : face } });
    await signIn(context, shop.api);
    await page.goto('/app/card/design');
    const tile = page.locator('[data-part="stamp"]');
    if (!PARTS[kind].includes('stamp')) {
      // Text-led designs intentionally have no stamp tile on the approved layout.
      await expect(tile).toHaveCount(0);
      return;
    }
    const seal = tile.locator('[data-stamp-edge-art]');
    await expect(seal).toBeVisible();
    await expect(seal).toHaveAttribute('data-stamp-edge-art', edge);
    expect(await seal.evaluate((s) => {
      const silhouette = s.querySelector('svg')!.getBoundingClientRect();
      const mark = s.querySelector(':scope > span')!.getBoundingClientRect();
      const tile = s.closest('button')!.getBoundingClientRect();
      const centre = (r: DOMRect) => [r.x + r.width / 2, r.y + r.height / 2];
      const [x = 0, y = 0] = centre(silhouette), [cx = 0, cy = 0] = centre(mark);
      return { centresMatch: Math.abs(x - cx) < 1 && Math.abs(y - cy) < 1, shapeFits: silhouette.left >= tile.left && silhouette.right <= tile.right && silhouette.top >= tile.top && silhouette.bottom <= tile.bottom };
    })).toEqual({ centresMatch: true, shapeFits: true });
    if (kind === 'points') await tile.click(); // Points shows the stamp mark only while editing it.
    const preview = page.getByRole(kind === 'points' ? 'complementary' : 'article', { name: 'Live preview' });
    for (const wallet of ['Apple', 'Google']) {
      await preview.getByRole('button', { name: wallet + ' Wallet' }).click();
      await expect(preview.locator('[data-stamp-edge="' + edge + '"]').first()).toBeVisible();
    }
    if (kind === 'prepaid' && process.env.STAMP_TILE_SHOTS) {
      await tile.screenshot({path: process.env.STAMP_TILE_SHOTS + '/prepaid-stamp-tile-' + info.project.name + '.png'});
    }
  });
});
