import { expect, test, type Page } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

const sizes = [
  { width: 1512, height: 792, fitsDesktop: true },
  { width: 1191, height: 792, fitsDesktop: true },
  { width: 1191, height: 794, fitsDesktop: true },
  { width: 1111, height: 792, fitsDesktop: true },
  { width: 1171, height: 792, fitsDesktop: true },
  { width: 1280, height: 720, fitsDesktop: true },
  { width: 1440, height: 900, fitsDesktop: true },
  { width: 320, height: 568, fitsDesktop: false },
  { width: 390, height: 844, fitsDesktop: false },
  { width: 768, height: 1024, fitsDesktop: false },
  { width: 844, height: 390, fitsDesktop: false },
];

async function layout(page: Page, wallet: 'apple' | 'google') {
  return page.locator(`.card-hub-preview .wallet-${wallet}.studio-phone`).evaluate((el, wallet) => {
    const rect = el.getBoundingClientRect();
    const tile = el.closest('.card-hub-preview')!.getBoundingClientRect();
    const qr = el.querySelector('.studio-scan-paper svg')!.getBoundingClientRect();
    const actions = document.querySelector('.card-hub-actions')!.getBoundingClientRect();
    const intro = el.closest('.card-hub-preview')!.querySelector('.card-hub-intro')!.getBoundingClientRect();
    const within = (inner: DOMRect, outer: DOMRect) => inner.left >= outer.left - 1
      && inner.right <= outer.right + 1 && inner.top >= outer.top - 1 && inner.bottom <= outer.bottom + 1;
    return {
      cardFitsTile: within(rect, tile),
      introFitsTile: within(intro, tile) && intro.bottom <= rect.top,
      previewOnLeft: tile.right <= actions.left + 1,
      actionsBelow: tile.bottom <= actions.top + 1,
      qrFitsCard: wallet === 'google' ? qr.left >= rect.left && qr.right <= rect.right : within(qr, rect),
      qrSquare: Math.abs(qr.width - qr.height) <= 2,
      ratio: rect.height / rect.width,
      cardBottom: rect.bottom,
      tileBottom: tile.bottom,
      actionsBottom: actions.bottom,
      widthOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      screenHeight: window.innerHeight,
    };
  }, wallet);
}

for (const kind of ['stamps', 'visit_pack'] as const) {
  test(`Both Wallet previews fit the Card hub for ${kind}`, async ({ page, context }, info) => {
    const shop = await seedShop({ kind });
    await signIn(context, shop.api);
    await page.goto('/app/card');
    const preview = page.locator('.card-hub-preview');
    await expect(page.getByRole('heading', { name: 'Your card', exact: true })).toHaveCount(1);
    await expect(preview.getByRole('heading', { name: 'Your card', exact: true })).toBeVisible();
    await expect(preview.getByText('0 people have it, 0 in their Wallet.')).toBeVisible();
    const google = page.getByRole('button', { name: 'Google Wallet', exact: true });
    const apple = page.getByRole('button', { name: 'Apple Wallet', exact: true });
    const viewport = page.getByRole('region', { name: /Google Wallet preview, scroll for card details/ });
    const dimensions = info.project.name === 'desktop' ? sizes : [{ ...page.viewportSize()!, fitsDesktop: false }];
    for (const {width, height, fitsDesktop} of dimensions) {
      await page.setViewportSize({ width, height });
      for (const [wallet, button] of [['apple', apple], ['google', google]] as const) {
        await button.click();
        await expect(button).toHaveAttribute('aria-pressed', 'true');
        await page.evaluate(() => window.scrollTo(0, 0));
        await expect(page.getByText('Sample only · Not scannable', { exact: wallet === 'apple' })).toBeVisible();
        const frame = page.locator(`.card-hub-preview .studio-phone.wallet-${wallet}`);
        await expect(frame).toBeVisible();
        const fit = await layout(page, wallet);
        const label = `${wallet} at ${width}×${height}`;
        expect(fit.cardFitsTile, label).toBe(true);
        expect(fit.introFitsTile, label).toBe(true);
        expect(width >= 851 ? fit.previewOnLeft : fit.actionsBelow, label).toBe(true);
        expect(fit.qrFitsCard, label).toBe(true);
        expect(fit.qrSquare, label).toBe(true);
        expect(fit.widthOverflow, label).toBeLessThanOrEqual(1);
        if (fitsDesktop) {
          expect(fit.cardBottom, label).toBeLessThanOrEqual(fit.screenHeight);
          expect(fit.tileBottom, label).toBeLessThanOrEqual(fit.screenHeight);
          expect(fit.actionsBottom, label).toBeLessThanOrEqual(fit.screenHeight);
        }
        if (wallet === 'apple') {
          if (width === 1512 && kind === 'stamps') expect(await frame.evaluate(el => el.getBoundingClientRect().width), label).toBeGreaterThanOrEqual(350);
          const qr = frame.locator('.studio-scan-paper svg');
          await qr.scrollIntoViewIfNeeded();
          await expect(qr).toBeInViewport({ ratio: 0.99 });
        } else {
          expect(fit.ratio, label).toBeCloseTo(2, 1);
          if (width === 1111 || width === 1171) expect(await frame.evaluate(el => el.getBoundingClientRect().width), label).toBeGreaterThanOrEqual(275);
          await viewport.focus();
          await page.keyboard.press('End');
          await expect.poll(() => viewport.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
          await expect(frame.locator('.wallet-google-fields')).toBeInViewport();
        }
      }
    }
  });
}

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test('Preview scroll control scrolls only the phone (' + reducedMotion + ')', async ({ page, context }, info) => {
    test.skip(info.project.name !== 'desktop', 'The dimensions suite covers phone and tablet overflow.');
    const shop = await seedShop({ kind: 'stamps' });
    await signIn(context, shop.api);
    await page.emulateMedia({ reducedMotion });
    await page.setViewportSize({ width: 1191, height: 794 });
    await page.addInitScript(() => {
      const scrollTo = Element.prototype.scrollTo;
      Element.prototype.scrollTo = function(...args: [ScrollToOptions?] | [number, number]) {
        if (this.matches('.wallet-google-viewport') && typeof args[0] === 'object') {
          this.setAttribute('data-test-scroll-behavior', String(args[0].behavior));
        }
        Reflect.apply(scrollTo, this, args);
      };
    });
    await page.goto('/app/card');
    await page.getByRole('button', { name: 'Google Wallet', exact: true }).click();
    const screen = page.getByRole('region', { name: /Google Wallet preview, scroll for card details/ });
    const details = page.getByRole('button', { name: 'Scroll for details' });
    await expect(details).toBeInViewport({ ratio: 1 });
    await expect(details).toHaveAttribute('aria-controls', 'card-hub-google-screen');
    const pageScroll = await page.evaluate(() => window.scrollY);
    const frame = await screen.boundingBox();
    await details.click();
    await expect(screen).toHaveAttribute('data-test-scroll-behavior', reducedMotion === 'reduce' ? 'instant' : 'smooth');
    const top = page.getByRole('button', { name: 'Back to top' });
    await expect(top).toBeFocused();
    await expect(screen.locator('.wallet-google-fields')).toBeInViewport();
    expect(await screen.boundingBox()).toEqual(frame);
    expect(await page.evaluate(() => window.scrollY)).toBe(pageScroll);
    await top.press('Enter');
    await expect.poll(() => screen.evaluate(el => el.scrollTop)).toBe(0);
    await expect(details).toBeFocused();
  });
}
