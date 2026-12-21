import { expect, test } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

for (const kind of ['stamps', 'spin'] as const) {
  test(kind + ': set a midway gift, collect it once, redeem the main reward and earn a new gift', async ({ context, page, browser }, info) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    if (info.project.name === 'iphone') await page.setViewportSize({ width: 320, height: 700 });
    const shop = await seedShop({ kind, customers: [{ name: 'Gift Sample', visits: 3 }, { name: 'Other Sample', visits: 0 }] });
    const member = shop.members[0]!;
    await signIn(context, shop.api);
    const giftPath = '/api/t/' + shop.tid + '/members/' + member.id + '/gift';
    const memberApi = async () => (await shop.api.call('POST', '/api/t/' + shop.tid + '/lookup', { code: member.code })).member;

    await page.goto('/app/card/setup/' + kind + '/gift');
    await page.getByRole('button', { name: 'Yes, add a gift', exact: true }).click();
    await page.getByRole('textbox', { name: 'What is the gift?' }).fill('A free milk');
    await expect(page.getByRole('complementary', { name: 'Live preview' }).getByText(/Halfway gift.*A free milk/i)).toBeAttached();
    await page.getByRole('button', { name: /Done: publish these settings/ }).click();
    await expect(page).toHaveURL(/\/app\/card\/design$/);
    const merchantPreview = page.getByRole('article', { name: 'Live preview' });
    await merchantPreview.getByRole('button', { name: 'Google Wallet' }).click();
    await expect(merchantPreview.locator('[data-preview-gift-stamp]')).toHaveAttribute('data-preview-gift-stamp', '4');
    await expect(merchantPreview.getByText('Halfway gift', { exact: true })).toBeVisible();

    const guest = await browser.newContext({ viewport: page.viewportSize() ?? undefined });
    try {
      const customer = await guest.newPage();
      const reloadCard = () => customer.reload();
      await customer.goto(new URL('/card#' + member.token, page.url()).href);
      await expect(customer.getByTestId('card-gift-upcoming')).toContainText('stamp 4');
      await expect(customer.locator('[data-preview-gift-stamp]')).toHaveAttribute('data-gift-state', 'upcoming');
      await expect(customer.getByTestId('card-gift')).toHaveCount(0);
      expect((await shop.api.call('GET', giftPath)).gift).toBeNull();

      await page.goto('/app/stamp');
      const pick = () => page.getByRole('button', { name: /Gift Sample, .*stamps/ }).click();
      await pick();
      const giveStamp = page.getByRole('button', { name: 'Give a stamp', exact: true });
      const claim = page.getByRole('button', { name: 'Give the gift', exact: true });
      await expect(claim).toHaveCount(0);
      await giveStamp.click();
      await expect(claim).toBeVisible();
      const gift = (await shop.api.call('GET', giftPath)).gift;
      expect(gift).toMatchObject({ text: 'A free milk', atStamp: 4 });
      await reloadCard();
      await expect(customer.getByTestId('card-gift')).toContainText('Show this card’s QR at the counter');
      await expect(customer.locator('[data-preview-gift-stamp]')).toHaveAttribute('data-gift-state', 'reached');

      await page.getByRole('button', { name: 'Undo the last stamp' }).click();
      await page.getByRole('button', { name: 'Undo stamp', exact: true }).click();
      await expect(claim).toHaveCount(0);
      expect((await memberApi()).stamps).toBe(3);
      await expect(shop.api.call('POST', giftPath + '/use', { giftId: gift.id })).rejects.toThrow('404');
      await reloadCard();
      await expect(customer.getByTestId('card-gift-upcoming')).toBeVisible();

      await giveStamp.click();
      await expect(claim).toBeVisible();
      expect((await shop.api.call('GET', giftPath)).gift.id).toBe(gift.id);

      await page.getByRole('button', { name: /Other Sample, .*stamps/ }).click();
      await expect(claim).toHaveCount(0);
      await pick();
      await expect(claim).toBeVisible();
      // A stamp can also be given from the customer profile. Both staff surfaces must read the same gift state.
      if (kind === 'spin') {
        await page.goto('/app/customers/' + member.id);
        await expect(page.getByTestId('profile-gift')).toContainText('A free milk');
      }
      await claim.click();
      await expect(page.getByText(/A free milk given to Gift Sample/)).toBeVisible();
      await expect(claim).toHaveCount(0);
      if (kind === 'spin') {
        await page.goto('/app/stamp');
        await pick();
        await expect(claim).toHaveCount(0);
      }
      expect((await memberApi()).stamps).toBe(4);
      await expect(shop.api.call('POST', giftPath + '/use', { giftId: gift.id })).rejects.toThrow('404');
      await reloadCard();
      await expect(customer.getByTestId('card-gift-collected')).toContainText('Gift collected: A free milk');
      await expect(customer.locator('[data-preview-gift-stamp]')).toHaveAttribute('data-gift-state', 'collected');
      expect((await shop.api.call('GET', giftPath)).gift).toBeNull();
      await giveStamp.click();
      await expect(page.getByRole('group', { name: 'Their card' })).toContainText('5/8');
      await expect(claim).toHaveCount(0);
      expect((await shop.api.call('GET', giftPath)).gift).toBeNull();

      // Finish the first card and bank four more stamps before claiming its main reward.
      const giveThree = page.getByRole('button', { name: 'Give 3 stamps', exact: true });
      const pass = page.getByRole('group', { name: 'Their card' });
      await giveThree.click();
      await expect(pass).toContainText('8/8');
      await giveThree.click();
      await giveStamp.click();
      await expect.poll(async () => (await memberApi()).stamps).toBe(12);
      await expect(claim).toHaveCount(0);
      await page.getByRole('button', { name: kind === 'spin' ? 'Spin the wheel' : 'Give the reward', exact: true }).click();
      if (kind === 'spin') await page.getByRole('dialog').getByRole('button', { name: 'Done', exact: true }).click();
      await expect(pass).toContainText('4/8');
      // Opening the next card at its milestone must make its gift ready without another visit.
      await expect(claim).toBeVisible();
      const next = (await shop.api.call('GET', giftPath)).gift;
      expect(next).toMatchObject({ text: 'A free milk', atStamp: 4 });
      expect(next.id).not.toBe(gift.id);
      await reloadCard();
      await expect(customer.getByTestId('card-gift')).toContainText('Gift ready: A free milk');
      await claim.click();
      await expect(claim).toHaveCount(0);
      expect((await memberApi()).stamps).toBe(4);
      await reloadCard();
      await expect(customer.getByTestId('card-gift-collected')).toContainText('Gift collected: A free milk');
    } finally { await guest.close(); }
  });
}

test('the annotated Stamps step uses the new etched watermark in both Wallet designs', async ({ context, page }, info) => {
  if (info.project.name === 'desktop') await page.setViewportSize({ width: 1191, height: 794 });
  const shop = await seedShop({
    design: { symbol: 'cup', watermark: true, cardColor: '#111111', pattern: 'halftone' },
    config: { gift: { on: true, atStamp: 4, text: 'A free milk' } },
  });
  await signIn(context, shop.api);
  await page.goto('/app/card/setup/stamps/stamps');
  const left = page.getByRole('complementary', { name: 'Live preview' });
  const mark = left.locator('[data-stamp-watermark="symbol"]');
  const strip = left.locator('svg.stamp-panel');
  let art = '';
  for (const wallet of ['Apple Wallet', 'Google Wallet']) {
    await left.getByRole('button', { name: wallet }).click();
    await expect(mark).toBeVisible();
    await expect(left.locator('[data-linework=dots]')).toBeAttached();
    await expect(mark.locator('circle')).toHaveCount(0);
    await expect(mark.locator('svg')).toHaveAttribute('fill', 'none');
    const markup = await mark.evaluate((node) => node.outerHTML);
    if (art) expect(markup).toBe(art);
    art = markup;
    await expect(strip.locator('[data-slot="4"] [data-preview-gift-stamp]')).toHaveAttribute('data-gift-state', 'upcoming');
    if (process.env.GIFT_SHOTS && info.project.name === 'desktop') {
      await strip.screenshot({path: process.env.GIFT_SHOTS + '/etched-' + wallet.split(' ')[0] + '.png'});
    }
  }
});
