import { expect, test } from '@playwright/test';
import { PROGRAM_KINDS } from '../src/shared/schemas/programs';
import { KIND_META } from '../src/shared/card-model';
import { seedShop, signIn } from './v2-seed';

test('card type icons are distinct, follow the selection and fit their tile after saving', async ({ context, page }, info) => {
  if (info.project.name === 'desktop') await page.setViewportSize({ width: 1191, height: 794 });
  if (info.project.name === 'iphone') await page.setViewportSize({ width: 320, height: 700 });
  const shop = await seedShop();
  await signIn(context, shop.api);
  const shapes = new Set<string>();
  for (const kind of PROGRAM_KINDS) await test.step(kind, async () => {
    const name = KIND_META[kind].name;
    await page.goto('/app/card/design/kind');
    const picker = page.getByRole('region', { name: 'Card type carousel' });
    await picker.getByRole('button', { name: name + ' card', exact: true }).click();
    const picked = picker.locator('.hp-kind-chooser-title > svg');
    await expect(picked).toHaveAttribute('data-card-kind-icon', kind);
    const art = await picked.innerHTML();
    shapes.add(art);
    await picker.getByRole('button', { name: /^(Keep|Use) this card$/ }).click();
    await page.getByRole('button', { name: /^Done:/ }).click();
    await expect(page).toHaveURL(/\/app\/card\/design$/);
    const tile = page.locator('[data-part="kind"]');
    await expect(tile).toContainText(name);
    const icon = tile.locator('svg');
    await expect(icon).toBeVisible();
    await expect(icon).toHaveAttribute('data-card-kind-icon', kind);
    await expect(icon).toHaveAttribute('aria-hidden', 'true');
    expect(await icon.innerHTML()).toBe(art);
    expect(await tile.evaluate((el) => {
      const t = el.getBoundingClientRect();
      const p = el.querySelector('svg')!.getBoundingClientRect();
      const text = el.querySelector('strong')!.getBoundingClientRect();
      return p.width >= 28 && p.left >= t.left && p.right <= t.right && p.bottom <= t.bottom
        && text.right <= p.left && document.documentElement.scrollWidth <= innerWidth + 1;
    })).toBe(true);
    if (kind === 'challenge' && process.env.KIND_ICON_SHOTS) {
      await tile.screenshot({path: process.env.KIND_ICON_SHOTS + '/kind-challenge-' + info.project.name + '.png'});
    }
  });
  expect(shapes.size).toBe(PROGRAM_KINDS.length);
  await page.reload();
  await expect(page.locator('[data-part="kind"] svg')).toHaveAttribute('data-card-kind-icon', 'coupon');
});
