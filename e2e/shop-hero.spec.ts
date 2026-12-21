import { expect, test } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

const pages = [
  ['/app/settings', 'Shop details'], ['/app/feedback', 'Reviews'],
  ['/app/station', 'Counter tablet'], ['/app/friends', 'Bring a friend'],
  ['/app/team', 'Team'], ['/app/locations', 'Locations'],
  ['/app/account', 'Your account'], ['/app/billing', 'Plan'],
  ['/app/poster', 'Posters and stories'],
] as const;

test('Shop detail pages share one navy hero, merchant badge and working back link', async ({ context, page }) => {
  const shop = await seedShop();
  await signIn(context, shop.api);
  const routes = new Set<string>();
  page.on('request', (r) => { if (!['GET', 'HEAD', 'OPTIONS'].includes(r.method()) && new URL(r.url()).pathname.startsWith('/api/')) routes.add(r.url()); });
  for (const [url, title] of pages) {
    await page.goto(url);
    const header = page.locator('[data-hp-id="shop.detail.header"]');
    await expect(header).toHaveCount(1);
    await expect(header.getByRole('heading', { name: title, exact: true })).toBeVisible();
    await expect(header.getByRole('link', { name: 'Shop' })).toHaveAttribute('href', '/app/shop');
    await expect(header.locator('.hp-shop-medal')).toHaveAttribute('aria-hidden', 'true');
    const m = await header.evaluate((h) => {
      const r = h.getBoundingClientRect(), badge = h.querySelector('.hp-shop-medal')!, b = badge.getBoundingClientRect();
      const words = Array.from(h.querySelectorAll('h1, p, a')).map((n) => n.getBoundingClientRect());
      return {
        canvas: getComputedStyle(h).backgroundImage,
        badge: getComputedStyle(badge).backgroundColor,
        contained: b.left >= r.left && b.right <= r.right && b.top >= r.top && b.bottom <= r.bottom,
        readable: words.every((w) => w.right <= b.left + 1 || w.bottom <= b.top || w.top >= b.bottom),
        overflows: document.documentElement.scrollWidth > innerWidth,
      };
    });
    expect(m.canvas).toContain('rgb(25, 25, 43)');
    expect(m.badge).toBe('rgb(35, 77, 255)');
    expect(m.contained, url).toBeTruthy();
    expect(m.readable, url).toBeTruthy();
    expect(m.overflows, url).toBeFalsy();
  }
  await page.locator('[data-hp-id="shop.detail.header"]').getByRole('link', { name: 'Shop' }).click();
  await expect(page.getByRole('navigation', { name: 'Shop settings' })).toBeVisible();
  expect([...routes]).toEqual([]);
});

test('Counter tablet hero fits at 320px and keeps the existing setup action', async ({ context, page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  const shop = await seedShop();
  await signIn(context, shop.api);
  await page.goto('/app/station');
  const header = page.locator('[data-hp-id="shop.detail.header"]');
  await expect(header.getByRole('heading', { name: 'Counter tablet' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Use this device' })).toBeVisible();
  expect(await header.evaluate((h) => {
    const title = h.querySelector('h1')!.getBoundingClientRect();
    const medal = h.querySelector('.hp-shop-medal')!.getBoundingClientRect();
    return title.right <= medal.left && medal.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth;
  })).toBe(true);
});

test('Join reuses the Shop banner and keeps its cool bento on a white page', async ({ context, page }, info) => {
  const shop = await seedShop();
  await signIn(context, shop.api);
  await page.goto('/app/station');
  const merchantStyle = (el: HTMLElement) => {
    const css = getComputedStyle(el), title = getComputedStyle(el.querySelector('h1')!);
    const badge = getComputedStyle(el.querySelector('.hp-shop-medal')!);
    return [css.backgroundImage, css.borderRadius, title.fontFamily, title.fontSize, title.fontWeight, badge.borderTopColor];
  };
  const shared = await page.locator('[data-merchant-banner]').evaluate(merchantStyle);
  await page.goto('/app/join-page');
  const banner = page.locator('[data-hp-id="join-page.header.banner"]');
  await expect(banner.getByRole('heading', { name: 'The page they join on' })).toBeVisible();
  await expect(banner.getByRole('link', { name: 'Your card' })).toHaveAttribute('href', '/app/card');
  expect(await banner.evaluate(merchantStyle)).toEqual(shared);
  const form = page.getByRole('form', { name: 'Join page settings' });
  await expect(form.locator('h2').first()).toHaveText('Your join link');
  await expect(form.locator('h2').nth(1)).toHaveText('Buttons for your website');
  const palette = await form.evaluate(el => {
    const surface = (n: Element) => getComputedStyle(n).backgroundColor;
    return {
      canvas: surface(el.closest('.jp')!),
      tile: surface(el.querySelector('.jp-tile--widgets')!),
      titleFont: getComputedStyle(el.querySelector('.jp-tile__title')!).fontFamily,
      boxFits: document.documentElement.scrollWidth <= innerWidth,
    };
  });
  expect(palette.canvas).toBe('rgb(255, 255, 255)');
  expect(palette.tile).toBe('rgb(238, 242, 248)');
  expect(palette.titleFont).toBe(shared[2]);
  expect(palette.boxFits).toBe(true);
  await expect(form.getByRole('button', { name: 'Copy link' })).toBeEnabled();
  await expect(form.getByRole('button', { name: 'Save join page' })).toBeDisabled();
  if (info.project.name === 'desktop') {
    await page.setViewportSize({ width: 320, height: 720 });
    await expect(banner.getByRole('heading', { name: 'The page they join on' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});
