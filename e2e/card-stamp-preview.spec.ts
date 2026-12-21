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
  await page.getByRole('radio', { name: 'Name initials', exact: true }).click();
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
  await page.getByRole('radio', { name: 'Name initials', exact: true }).click();
  for (const wallet of ['Apple Wallet','Google Wallet']) {
    await live.getByRole('button', { name: wallet }).click();
    await expect(live.locator('.programme-points-meter .hp-points-stamp')).toHaveText('EM');
    await expect(live.locator('.programme-points-meter')).toHaveCount(1);
  }
});

test('stamp studio uploads a sample PNG inline and saves the real logo after publishing', async ({ context, page, request }, info) => {
  if (info.project.name === 'iphone') await page.setViewportSize({ width: 320, height: 700 });
  const shop = await seedShop({ design: { symbol: 'bag', stampStyle: 'symbol' } });
  await signIn(context, shop.api);
  const read = async () => (await shop.api.call('GET', '/api/t/' + shop.tid + '/program')).program.revision;
  const before = await read();
  await page.goto('/app/card/design/stamp');
  const stage = page.getByTestId('stamp-stage');
  const preview = page.getByRole('article', { name: 'Live preview' });
  await expect(stage).toContainText('Shopping bag');
  await page.getByRole('button', { name: 'Next stamp template' }).click();
  await expect(stage).not.toContainText('Shopping bag');
  await page.getByRole('button', { name: 'Open book', exact: true }).click();
  await expect(stage).toContainText('Open book');
  await expect(page.locator('.studio-symbol-rail > button')).toHaveCount(24);
  await page.getByRole('button', { name: 'Open book', exact: true }).press('End');
  await expect(stage).toContainText('Lotus');
  await page.getByRole('button', { name: 'Match business type' }).click();
  await expect(stage).toContainText('Coffee cup');
  expect((await request.get('/brand/wallet/logo-book.png')).headers()['content-type']).toContain('image/png');
  if (process.env.STAMP_SCREENSHOTS && info.project.name === 'desktop') {
    await preview.getByRole('button', { name: 'Apple Wallet' }).click();
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.screenshot({path: process.env.STAMP_SCREENSHOTS + '/symbol.png'});
  }

  const logoMode = page.getByRole('radio', { name: 'Shop logo', exact: true });
  await expect(logoMode).toBeEnabled();
  await logoMode.click();
  await expect(stage).toHaveAttribute('data-logo-pending', 'true');
  await expect(page.getByRole('button', { name: 'Add your logo' })).toBeVisible();
  expect(await read()).toEqual(before);
  const input = page.getByLabel('Upload shop logo');
  await input.setInputFiles({ name: 'not-an-image.txt', mimeType: 'text/plain', buffer: Buffer.from('not a PNG') });
  await expect(page.getByRole('alert')).toContainText('Use a PNG');
  await expect(stage).toHaveAttribute('data-logo-pending', 'true');
  const sample = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 140;
    const c = canvas.getContext('2d')!;
    c.fillStyle = '#222837';
    c.beginPath(); c.roundRect(16, 16, 108, 108, 26); c.fill();
    c.strokeStyle = '#d7fa58'; c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = 5;
    c.beginPath(); c.moveTo(70, 38); c.quadraticCurveTo(61, 64, 40, 70);
    c.quadraticCurveTo(61, 76, 70, 102); c.quadraticCurveTo(79, 76, 100, 70);
    c.quadraticCurveTo(79, 64, 70, 38); c.stroke();
    return canvas.toDataURL('image/png').split(',')[1]!;
  }), 'base64');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Add your logo' }).click();
  await (await chooser).setFiles({ name: 'sample-stamp.png', mimeType: 'image/png', buffer: sample });
  const image = stage.locator('img');
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(140);
  const url = (await image.getAttribute('src'))!;
  for (const wallet of ['Apple Wallet', 'Google Wallet']) {
    await preview.getByRole('button', { name: wallet }).click();
    await expect(preview.locator(`[href="${url}"], [src="${url}"]`).first()).toBeVisible();
  }
  expect(await stage.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return r.left >= -1 && r.right <= innerWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1;
  })).toBe(true);
  if (process.env.STAMP_SCREENSHOTS) {
    await preview.getByRole('button', { name: 'Apple Wallet' }).click();
    const path = process.env.STAMP_SCREENSHOTS + '/logo-' + info.project.name + '.png';
    if (info.project.name === 'desktop') {
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await page.screenshot({path});
    } else await stage.screenshot({path});
  }
  expect(await read()).toEqual(before);
  await page.getByRole('button', { name: /Done: publish these settings/ }).click();
  await expect(page).toHaveURL(/\/app\/card\/design$/);
  expect(await read()).toMatchObject({ design: { stampStyle: 'logo' }, logoUrl: url });
  await page.goto('/app/card/setup/stamps/stamp');
  await expect(stage.locator('img')).toHaveAttribute('src', url);
  await expect(page.getByRole('button', { name: 'Change your logo' })).toBeEnabled();
  await page.goto('/app/card/setup/stamps/colours');
  await page.getByRole('switch', { name: 'Watermark' }).click();
  const watermark = page.getByRole('complementary', { name: 'Live preview' }).locator('[data-stamp-watermark="logo"] image');
  await expect(watermark).toHaveAttribute('href', url);
});
