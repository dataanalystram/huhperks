import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

test('scalloped and rosette change only earned stamp icons and persist to the customer card', async ({ context, page }, info) => {
  if (info.project.name === 'iphone') await page.setViewportSize({ width: 320, height: 700 });
  const shop = await seedShop({
    design: { symbol: 'cup', pattern: 'halftone', stampStyle: 'symbol', watermark: true },
    customers: [{ name: 'Sample Member', visits: 1 }],
  });
  const member = shop.members[0]!;
  await signIn(context, shop.api);
  await page.goto('/app/card/design/stamp');
  const studio = page.getByRole('article', { name: 'Live preview' });
  const strip = studio.locator('svg.stamp-panel');
  const edges = page.getByRole('group', { name: 'Stamp edge' });
  const stage = page.getByTestId('stamp-stage');
  await studio.getByRole('button', { name: 'Apple Wallet' }).click();
  await expect(edges.getByRole('button', { name: 'Round' })).toHaveAttribute('aria-pressed', 'true');
  await expect(strip.locator('[data-stamp-edge]')).toHaveCount(0);
  const slotPositions = await strip.locator('[data-slot]').evaluateAll((slots) => slots.map((s) => s.getAttribute('transform')));
  const shape = async (label: 'Scalloped' | 'Rosette') => {
    await edges.getByRole('button', { name: label }).click();
    const id = label.toLowerCase();
    await expect(stage.locator('[data-stamp-edge-art]')).toHaveAttribute('data-stamp-edge-art', id);
    await expect(strip.locator('[data-state=filled] [data-stamp-edge]')).toHaveCount(3);
    await expect(strip.locator('[data-slot="1"] [data-stamp-edge]')).toHaveAttribute('data-stamp-edge', id);
    await expect(strip.locator(':is([data-state=empty],[data-state=reward]) [data-stamp-edge]')).toHaveCount(0);
    expect(await strip.locator('[data-slot]').evaluateAll((slots) => slots.map((s) => s.getAttribute('transform')))).toEqual(slotPositions);
    await expect(strip.locator('[data-stamp-watermark="symbol"]')).toHaveCount(1);
    return strip.locator('[data-slot="1"] [data-stamp-edge]').getAttribute('d');
  };
  const scalloped = await shape('Scalloped');
  expect(scalloped).toContain('C');
  await studio.getByRole('button', { name: 'Google Wallet' }).click();
  await expect(strip.locator('[data-slot="1"] [data-stamp-edge]')).toHaveAttribute('d', scalloped!);
  const rosette = await shape('Rosette');
  expect(rosette).not.toEqual(scalloped);
  expect(rosette).toContain('L');
  if (process.env.STAMP_EDGE_SHOTS && info.project.name === 'desktop') {
    await stage.screenshot({path: process.env.STAMP_EDGE_SHOTS + '/rosette-stage.png'});
    await edges.getByRole('button', { name:'Scalloped' }).click();
    await expect(stage).toHaveAttribute('data-stamp-edge', 'scalloped');
    await stage.screenshot({path: process.env.STAMP_EDGE_SHOTS + '/scalloped-stage.png'});
    await edges.getByRole('button', { name:'Rosette' }).click();
  }
  await page.getByRole('button', { name: 'Done: publish these settings and finish' }).click();
  await expect(page).toHaveURL(/\/app\/card\/design$/);
  const { program } = await shop.api.call('GET', '/api/t/' + shop.tid + '/program');
  expect(program.revision.design).toMatchObject({ stampEdge: 'rosette', stampStyle: 'symbol', symbol: 'cup', watermark: true });
  await page.goto('/app/card/design/stamp');
  await expect(edges.getByRole('button', { name: 'Rosette' })).toHaveAttribute('aria-pressed', 'true');
  await context.clearCookies();
  await page.goto('/card#' + member.token);
  const actual = page.locator('.k-pass--web-stamps svg.stamp-panel');
  await expect(actual).toHaveAttribute('aria-label', '1 of 8 stamps');
  await expect(actual.locator('[data-stamp-edge="rosette"]')).toHaveCount(1);
  await expect(actual.locator('[data-slot="1"] [data-stamp-edge]')).toHaveAttribute('d', rosette!);
});

test('stamp showcase visibly paints all nine edge and face combinations', async ({ context, page }, info) => {
  if (info.project.name === 'desktop') await page.setViewportSize({ width: 1191, height: 794 });
  if (info.project.name === 'iphone') await page.setViewportSize({ width: 320, height: 700 });
  const shop = await seedShop({ design: { symbol: 'cup', stampEdge: 'rosette', stampColor: '#B8F000', stampStyle: 'seal' } });
  await signIn(context, shop.api);
  await page.goto('/app/card/design/stamp');
  const stage = page.getByTestId('stamp-stage');
  const modes = page.getByRole('radiogroup', { name: 'Stamp style' });
  const choices = page.getByRole('group', { name: 'Stamp edge' });
  await expect(modes.getByRole('radio', { name: 'Name initials' })).toHaveAttribute('aria-checked', 'true');
  await expect(choices.getByRole('button', { name: 'Rosette' })).toHaveAttribute('aria-pressed', 'true');

  async function checkInk(edge: string, face: string, screenshot = false) {
    await expect(stage).toHaveAttribute('data-stamp-edge', edge);
    await expect(stage).toHaveAttribute('data-stamp-face', face);
    const art = stage.locator(edge === 'round' ? '.studio-press-seal' : '[data-stamp-edge-art]');
    await expect(art).toBeVisible();
    const box = (await art.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThan(65);
    const inner = art.locator('svg, img, span').first();
    await expect(inner).toBeVisible();
    if (screenshot) {
      // Paint check, not just DOM presence: the accent has to be visible on the panel.
      const { PNG } = createRequire(import.meta.url)('pngjs') as { PNG: { sync: { read(bytes: Buffer): { data: Buffer; width: number; height: number } } } };
      const png = PNG.sync.read(await art.screenshot({ animations: 'disabled' }));
      let lime = 0;
      for (let i = 0; i < png.data.length; i += 4) {
        const r = png.data[i]!, g = png.data[i + 1]!, b = png.data[i + 2]!;
        if (g > 175 && r > 105 && g > r && b < 85) lime++;
      }
      expect(lime / (png.width * png.height)).toBeGreaterThan(.15);
    }
  }

  await checkInk('rosette', 'initials', true);
  await expect(stage.locator('[data-stamp-edge-art] > span')).toContainText('EM');
  for (const [label, face] of [['Name initials', 'initials'], ['Symbol', 'symbol'], ['Shop logo', 'logo']] as const) {
    await modes.getByRole('radio', { name: label }).click();
    if (face === 'logo') {
      await expect(stage).toHaveAttribute('data-logo-pending', 'true');
      const logo = await page.evaluate(() => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 96;
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#18243a';
        ctx.fillRect(6, 6, 84, 84);
        ctx.fillStyle = '#fff';
        ctx.fillRect(41, 22, 14, 52);
        ctx.fillRect(22, 41, 52, 14);
        return canvas.toDataURL('image/png').split(',')[1]!;
      });
      await page.getByLabel('Upload shop logo').setInputFiles({ name: 'stamp-logo.png', mimeType: 'image/png', buffer: Buffer.from(logo, 'base64') });
      await expect.poll(() => stage.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(96);
    }
    for (const edge of ['Round', 'Scalloped', 'Rosette']) {
      await choices.getByRole('button', { name: edge }).click();
      await checkInk(edge.toLowerCase(), face, edge !== 'Round');
    }
  }
});
