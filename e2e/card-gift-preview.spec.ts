import { expect, test } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

for (const kind of ['stamps', 'spin'] as const) {
  test(kind + ' setup previews the halfway gift in Apple and Google without awarding it', async ({ context, page }, info) => {
    if (info.project.name === 'desktop') await page.setViewportSize({ width: 1191, height: 794 });
    if (info.project.name === 'iphone') await page.setViewportSize({ width: 320, height: 700 });
    const shop = await seedShop({ kind, config: { gift: { on: false, text: 'A small treat' } } });
    await signIn(context, shop.api);
    const read = async () => (await shop.api.call('GET', '/api/t/' + shop.tid + '/program')).program.revision;
    const before = await read();
    await page.goto('/app/card/setup/' + kind + '/gift');
    const left = page.getByRole('complementary', { name: 'Live preview' });
    const strip = left.locator('svg.stamp-panel');
    const gift = strip.locator('[data-preview-gift-stamp]');
    const giftSlider = page.getByRole('slider', { name: 'The stamp that earns the gift' });
    const on = page.getByRole('button', { name: 'Yes, add a gift', exact: true });
    const off = page.getByRole('button', { name: 'No gift', exact: true });
    await expect(gift).toHaveCount(0);
    await on.click();
    await page.getByRole('textbox', { name: 'What is the gift?' }).fill('A free milk');
    await expect(gift).toHaveAttribute('data-preview-gift-stamp', '4');
    await expect(strip).toHaveAttribute('aria-label', '4 of 8 stamps, gift at stamp 4: A free milk');
    for (const wallet of ['Apple Wallet', 'Google Wallet']) {
      await left.getByRole('button', { name: wallet }).click();
      await expect(gift).toBeVisible();
      await expect(gift).toHaveAttribute('data-gift-state', 'reached');
      await expect(strip.locator('[data-slot="4"]')).toHaveAttribute('data-state', 'filled');
      await expect(strip.locator('[data-slot="8"]')).toHaveAttribute('data-state', 'reward');
    }
    await giftSlider.press('End');
    await expect(strip).toHaveAttribute('aria-label', '7 of 8 stamps, gift at stamp 7: A free milk');
    await expect(gift).toHaveAttribute('data-preview-gift-stamp', '7');
    await expect(gift).toHaveCount(1);
    if (info.project.name === 'desktop') {
      expect(await strip.evaluate(el => {
        const bounds = el.getBoundingClientRect();
        const viewport = el.closest('.wallet-google-viewport')!.getBoundingClientRect();
        return bounds.top >= viewport.top && bounds.bottom <= viewport.bottom + 1;
      })).toBe(true);
    }
    expect(await strip.evaluate(el => {
      const r = el.getBoundingClientRect();
      return r.left >= -1 && r.right <= innerWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1;
    })).toBe(true);
    await off.click();
    await expect(gift).toHaveCount(0);
    await expect(strip).not.toHaveAttribute('aria-label', /gift at stamp/);
    await on.click();
    await expect(gift).toHaveAttribute('data-preview-gift-stamp', '7');
    expect(await read()).toEqual(before);
    if (process.env.GIFT_SHOTS && info.project.name === 'desktop') {
      await giftSlider.press('Home');
      await giftSlider.press('ArrowRight');
      await giftSlider.press('ArrowRight');
      await expect(gift).toHaveAttribute('data-preview-gift-stamp', '4');
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await page.screenshot({path: process.env.GIFT_SHOTS + '/' + kind + '-gift.png'});
      await giftSlider.press('End');
    }
    await page.getByRole('button', { name: /Done: publish these settings/ }).click();
    await expect(page).toHaveURL(/\/app\/card\/design$/);
    expect((await read()).config.gift).toMatchObject({ on: true, atStamp: 7, text: 'A free milk' });

    // Stamps uses the designer panel, Spin routes into the setup step. Both must reopen the saved milestone.
    await page.locator('[data-part="gift"]').click();
    const card = page.locator('#card-editor-live-preview, #card-setup-live-preview');
    await expect(card.locator('[data-preview-gift-stamp]')).toHaveAttribute('data-preview-gift-stamp', '7');
    await expect(card.locator('[data-preview-gift-stamp]')).toHaveAttribute('data-gift-state', 'reached');
  });
}
