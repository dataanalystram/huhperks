import { expect, test } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

test('customer profile Challenge artwork has the same readable proportions as their card', async ({ context, page, browser }) => {
  const layouts = ['weeks', 'calendar', 'count', 'ring', 'stamps'];
  for (const layout of layouts) {
    const shop = await seedShop({ kind: 'challenge', config: { days: 30, layout, reward: 'A free bath' },
      customers: [{ name: 'Aoife Test', visits: 0 }] });
    await signIn(context, shop.api);
    await page.goto('/app/customers/' + shop.members[0]!.id);
    const card = page.getByRole('group', { name: 'Their card' });
    const art = card.locator('svg.challenge-art');
    await expect(art).toBeVisible();
    const geometry = await art.evaluate(node => ({ width: node.getBoundingClientRect().width, height: node.getBoundingClientRect().height, slot: node.parentElement!.getBoundingClientRect().width }));
    expect(geometry.width, layout + ' width').toBeGreaterThan(geometry.slot * .98);
    expect(geometry.height / geometry.width, layout + ' aspect ratio').toBeCloseTo(185 / 480, 2);
    await expect(art.locator('[data-day]')).toHaveCount(30);
    await expect(art.locator('[data-weekday]')).toHaveCount(layout === 'weeks' ? 7 : 0);
    const code = card.locator('.studio-scan-paper svg');
    await expect(code).toBeVisible();
    expect((await code.boundingBox())!.width).toBeGreaterThanOrEqual(105);
    if (layout === 'weeks') {
      const guest = await browser.newContext({ viewport: page.viewportSize() ?? undefined });
      try {
        const customer = await guest.newPage();
        await customer.goto('/card#' + shop.members[0]!.token);
        const customerArt = customer.locator('svg.challenge-art');
        await expect(customerArt).toBeVisible();
        const size = (await customerArt.boundingBox())!;
        expect(geometry.height / geometry.width).toBeCloseTo(size.height / size.width, 2);
      } finally { await guest.close(); }
    }
  }
});
