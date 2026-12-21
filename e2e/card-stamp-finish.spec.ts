import { expect, test, type Locator } from '@playwright/test';
import jsQR from 'jsqr';
import { seedShop, signIn } from './v2-seed';

const readBand = (strip: Locator) => strip.evaluate((svg) => {
  const clean = svg.cloneNode(true) as Element;
  clean.setAttribute('role', 'img');
  // The Wallet preview crops the same artwork to its own viewport. Compare all of the drawing itself.
  clean.removeAttribute('viewBox');
  clean.removeAttribute('data-preview-artwork');
  for (const slot of clean.querySelectorAll('[data-studio-slot]')) {
    slot.querySelector('circle[fill="transparent"]')?.remove();
    for (const key of ['role', 'tabindex', 'aria-label', 'data-studio-slot', 'data-hp-id']) slot.removeAttribute(key);
  }
  return clean.outerHTML;
});

test('one finished strip across the designer, Apple/Google previews and the real customer web card', async ({ context, page }, info) => {
  if (info.project.name === 'iphone') await page.setViewportSize({ width: 320, height: 700 });
  const s = await seedShop({
    design: { cardColor: '#1B2A41', lineColor: '#6A7B94', lineSame: false, lineOpacity: 25, pattern: 'grid', symbol: 'bolt', watermark: true },
    customers: [{ name: 'Sample Member', visits: 1 }],
  });
  const customer = s.members[0]!;
  await signIn(context, s.api);
  await page.goto('/app/card/design');
  const studio = page.getByRole('article', { name: 'Live preview' });
  const strip = studio.locator('svg.stamp-panel');
  await studio.getByRole('button', { name: 'Apple Wallet' }).click();
  await expect(strip.locator('[data-stamp-bevel]')).toHaveCount(3);
  await expect(strip.locator('[data-state=reward]')).toHaveCount(1);
  await expect(strip.locator('[data-state=empty] text')).toHaveText(['4', '5', '6', '7']);
  await expect(strip.locator('[data-stamp-watermark=symbol]')).toHaveCount(1);
  const apple = await readBand(strip);
  await studio.getByRole('button', { name: 'Google Wallet' }).click();
  await expect.poll(() => readBand(strip)).toBe(apple);

  await studio.getByRole('button', { name: 'Apple Wallet' }).click();
  await strip.getByRole('button', { name: 'Preview 1 of 8 stamps' }).press('Enter');
  await expect(strip).toHaveAttribute('aria-label', '1 of 8 stamps');
  const oneStamp = await readBand(strip);
  await strip.getByRole('button', { name: 'Preview 8 of 8 stamps' }).click();
  await expect(strip.locator('[data-stamp-bevel]')).toHaveCount(8);
  await expect(strip.locator('[data-state=reward]')).toHaveCount(0);

  await context.clearCookies();
  await page.goto('/card#' + customer.token);
  const card = page.locator('.k-pass--web-stamps');
  const customerStrip = card.locator('svg.stamp-panel');
  await expect(customerStrip).toHaveAttribute('aria-label', '1 of 8 stamps');
  await expect.poll(() => readBand(customerStrip)).toBe(oneStamp);
  await expect(customerStrip.getByRole('button')).toHaveCount(0);
  expect(await customerStrip.evaluate((el) => {
    const rect = el.getBoundingClientRect();
    return rect.left >= -1 && rect.right <= innerWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1;
  })).toBe(true);
  await expect(card).toContainText(customer.code);
  const qr = card.locator('.k-pass-code img');
  await expect(qr).toBeVisible();
  const data = await qr.evaluate(async (img: HTMLImageElement) => {
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const c = canvas.getContext('2d')!;
    c.imageSmoothingEnabled = false;
    c.drawImage(img, 0, 0, 256, 256);
    return Array.from(c.getImageData(0, 0, 256, 256).data);
  });
  expect(jsQR(new Uint8ClampedArray(data), 256, 256)?.data).toBe(customer.code);
  if (process.env.STAMP_FINISH_SHOTS) {
    await card.screenshot({path: process.env.STAMP_FINISH_SHOTS + '/customer-' + info.project.name + '.png'});
  }
  // Sample taps are not visits; the customer view still has exactly the one paid visit seeded above.
  await page.reload();
  await expect(customerStrip).toHaveAttribute('aria-label', '1 of 8 stamps');
});
