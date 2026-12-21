import { expect, test } from '@playwright/test';
import { PROGRAM_KINDS } from '../src/shared/schemas/programs';
import { seedShop, signIn } from './v2-seed';

test('Colours owns line styling and watermark for all nine card kinds', async ({ context, page }, info) => {
  test.setTimeout(120_000);
  if (info.project.name === 'iphone') await page.setViewportSize({ width: 320, height: 700 });
  const shop = await seedShop({ design: { background: 'pattern', pattern: 'rings', lineSame: true } });
  await signIn(context, shop.api);
  const line = page.getByLabel('Line colour', { exact: true });
  const intensity = page.getByRole('slider', { name: 'Line intensity' });
  const watermark = page.getByRole('switch', { name: 'Watermark' });
  const match = page.getByRole('switch', { name: 'Match line colour to stamp colour' });

  for (const kind of PROGRAM_KINDS) await test.step(kind, async () => {
    await page.goto('/app/card/setup/' + kind + '/background');
    await expect(page.getByRole('radio', { name: 'Arcade Rings', exact: true })).toBeVisible();
    await expect(match).toHaveCount(0);
    await expect(intensity).toHaveCount(0);
    await expect(watermark).toHaveCount(0);
    await page.goto('/app/card/setup/' + kind + '/colours');
    const heading = page.getByRole('heading', { name: 'Lines and watermark' });
    await expect(heading).toBeVisible();
    const contrast = await heading.evaluate((el) => {
      const luminance = (colour: string) => {
        const [r = 0, g = 0, b = 0] = colour.match(/[\d.]+/g)!.slice(0, 3).map((part) => {
          const v = Number(part) / 255;
          return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
        });
        return .2126 * r + .7152 * g + .0722 * b;
      };
      const ink = luminance(getComputedStyle(el).color);
      const paper = luminance(getComputedStyle(el.closest('.hp-setup-panel')!).backgroundColor);
      return (Math.max(ink, paper) + .05) / (Math.min(ink, paper) + .05);
    });
    expect(contrast).toBeGreaterThanOrEqual(4.5);
    await expect(match).toBeVisible();
    await expect(intensity).toBeVisible();
    await expect(watermark).toBeVisible();
    expect(await intensity.evaluate((el) => {
      const box = el.getBoundingClientRect();
      return box.left >= -1 && box.right <= innerWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1;
    })).toBe(true);
  });

  // Browsing another kind keeps its draft in this tab. Discard explicitly before editing the active Stamps card.
  await page.goto('/app/card/design');
  await page.getByRole('button', { name: 'Discard edits' }).click();
  await expect(page.locator('[data-part="kind"]')).toContainText('Stamps');
  await page.goto('/app/card/design/colours');
  await expect(match).toHaveAttribute('aria-checked', 'true');
  await expect(line).toHaveCount(0);
  await match.click();
  await line.fill('#41658a');
  await intensity.press('End');
  await expect(intensity).toHaveValue('85');
  await watermark.click();
  await expect(watermark).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: 'Done: publish these settings and finish' }).click();
  await expect(page).toHaveURL(/\/app\/card\/design$/);
  const { program } = await shop.api.call('GET', '/api/t/' + shop.tid + '/program');
  expect(program.revision.design).toMatchObject({
    background: 'pattern', pattern: 'rings', lineSame: false, lineColor: '#41658A', lineOpacity: 85, watermark: true,
  });
  await page.goto('/app/card/design/colours');
  await expect(line).toHaveValue('#41658a');
  await expect(intensity).toHaveValue('85');
  await expect(watermark).toHaveAttribute('aria-checked', 'true');
});

test('Background still owns photo tint and crop; Colours only shows relevant artwork controls', async ({ context, page }) => {
  const shop = await seedShop({ design: { background: 'pattern', pattern: 'rings' } });
  await signIn(context, shop.api);
  const base = '/app/card/setup/stamps/';
  const intensity = page.getByRole('slider', { name: 'Line intensity' });
  const watermark = page.getByRole('switch', { name: 'Watermark' });

  await page.goto(base + 'background');
  await page.getByRole('button', { name: 'Photo or gallery' }).click();
  await expect(page.getByRole('slider', { name: 'Tint strength' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Crop focus' })).toBeVisible();
  await page.goto(base + 'colours');
  await expect(intensity).toHaveCount(0);
  await expect(watermark).toHaveCount(0);
  await expect(page.getByText('Photos use tint and crop instead.', { exact: false })).toBeVisible();
  await page.goto(base + 'background');
  await page.getByRole('button', { name: 'Pattern', exact: true }).click();
  await page.getByRole('radio', { name: 'Solid ink', exact: true }).click();
  await page.goto(base + 'colours');
  await expect(intensity).toHaveCount(0);
  await expect(watermark).toBeVisible();
  await page.goto(base + 'background');
  await page.getByRole('radio', { name: 'Original artwork', exact: true }).click();
  await page.goto(base + 'colours');
  await expect(intensity).toHaveCount(0);
  await expect(page.getByText('Original artwork keeps its own card and line colours.', { exact: false })).toBeVisible();
});

test('Spin watermark uses the selected stamp, stays in the artwork and matches both Wallet views', async ({ context, page }, info) => {
  const shop = await seedShop({ kind: 'spin', design: { symbol: 'heart', cardColor: '#111111', pattern: 'halftone', watermark: false } });
  await signIn(context, shop.api);
  const base = '/app/card/setup/spin/';
  await page.goto(base + 'colours');
  const left = page.getByRole('complementary', { name: 'Live preview' });
  const switcher = page.getByRole('switch', { name: 'Watermark' });
  const mark = left.locator('[data-stamp-watermark]');
  await expect(mark).toHaveCount(0);
  await switcher.click();
  const expectedPath = 'M12 21 3.8 13A5 5 0 0 1 12 7a5 5 0 0 1 8.2 6Z';
  for (const wallet of ['Apple Wallet', 'Google Wallet']) {
    await left.getByRole('button', { name: wallet }).click();
    await expect(mark).toHaveAttribute('data-stamp-watermark', 'symbol');
    await expect(mark.locator('path')).toHaveAttribute('d', expectedPath);
    await expect(mark.locator('g')).toHaveAttribute('opacity', '.25');
  }
  if (process.env.STAMP_SCREENSHOTS && info.project.name === 'desktop') {
    await left.getByRole('button', { name: 'Apple Wallet' }).click();
    await left.screenshot({ path: process.env.STAMP_SCREENSHOTS + '/watermark.png' });
  }
  await page.goto(base + 'stamp');
  await page.getByRole('radio', { name: 'Name initials', exact: true }).click();
  await expect(mark).toHaveAttribute('data-stamp-watermark', 'initials');
  await expect(mark).toContainText('EM');
  await page.goto(base + 'background');
  await page.getByRole('radio', { name: 'Original artwork', exact: true }).click();
  const strip = page.getByTestId('live-strip').locator('[data-stamp-watermark]');
  await expect(strip).toHaveAttribute('data-stamp-watermark', 'initials');
  await expect(strip).toHaveJSProperty('outerHTML', await mark.evaluate((node) => node.outerHTML));
  await page.getByRole('button', { name: 'Done: publish these settings and finish' }).click();
  await expect(page).toHaveURL(/\/app\/card\/design$/);
  const saved = (await shop.api.call('GET', '/api/t/' + shop.tid + '/program')).program.revision;
  expect(saved.design).toMatchObject({ pattern: 'legacy', stampStyle: 'seal', watermark: true });
});
