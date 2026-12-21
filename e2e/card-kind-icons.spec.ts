import { expect, test } from '@playwright/test';
import { COUNTER_READY_KINDS, PROGRAM_KINDS } from '../src/shared/schemas/programs';
import { KIND_META } from '../src/shared/card-model';
import { seedShop, signIn } from './v2-seed';

test('card type icons are distinct, follow the selection and fit their tile after saving', async ({ context, page }, info) => {
  if (info.project.name === 'desktop') await page.setViewportSize({ width: 1191, height: 794 });
  if (info.project.name === 'iphone') await page.setViewportSize({ width: 320, height: 700 });
  test.setTimeout(110_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const shapes = new Set<string>();
  for (const kind of PROGRAM_KINDS) await test.step(kind, async () => {
    const name = KIND_META[kind].name;
    await context.clearCookies();
    const shop = await seedShop({ kind });
    await signIn(context, shop.api);
    await page.goto('/app/card/design/kind');
    const picker = page.getByRole('region', { name: 'Card type carousel' });
    await picker.getByRole('button', { name: name + ' card', exact: true }).click();
    await expect(picker.locator('[data-position="0"].studio-kind-pass')).toHaveAttribute('aria-label', 'Preview ' + name);
    await picker.getByRole('button', { name: 'Keep this card', exact: true }).click();
    const selected = page.getByLabel(/Card name/);
    await page.goto('/app/card/setup/' + kind + '/name');
    await expect(selected).toBeVisible();
    if (COUNTER_READY_KINDS.includes(kind)) await selected.fill('Test ' + name);
    await page.getByRole('button', { name: /^Done:/ }).click();
    await expect(page).toHaveURL(/\/app\/card\/design$/);
    const tile = page.locator('[data-part="kind"]');
    await expect(tile).toContainText(name);
    const icon = tile.locator('svg');
    await expect(icon).toBeVisible();
    await expect(icon).toHaveAttribute('data-card-kind-icon', kind);
    await expect(icon).toHaveAttribute('aria-hidden', 'true');
    shapes.add(await icon.innerHTML());
    expect(await tile.evaluate((el) => {
      const t = el.getBoundingClientRect();
      const p = el.querySelector('svg')!.getBoundingClientRect();
      const text = el.querySelector('strong')!.getBoundingClientRect();
      return p.width >= 20 && p.left >= t.left && p.right <= t.right && p.bottom <= t.bottom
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
