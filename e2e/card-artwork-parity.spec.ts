import { expect, test } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

test('background artwork matches the selected Wallet in Challenge, Spin and Stamps', async ({ context, page }) => {
  const shop = await seedShop();
  await signIn(context, shop.api);
  const strip = page.getByTestId('live-strip');
  const left = page.getByRole('complementary', { name: 'Live preview' });
  const match = async (selector: string) => {
    const chosen = strip.locator(selector), wallet = left.locator(selector);
    await expect(chosen).toBeVisible();
    await expect(wallet).toHaveCount(1);
    const art = () => chosen.evaluate((el) => {
      const copy = el.cloneNode(true) as Element;
      for (const slot of copy.querySelectorAll('[data-studio-slot]')) {
        slot.querySelector('circle[fill="transparent"]')?.remove();
        for (const attr of ['role', 'tabindex', 'aria-label', 'data-studio-slot', 'data-hp-id']) slot.removeAttribute(attr);
      }
      if (copy.getAttribute('role') === 'group') copy.setAttribute('role', 'img');
      return copy.outerHTML;
    });
    const onWallet = () => wallet.evaluate((el) => {
      const copy = el.cloneNode(true) as Element;
      for (const slot of copy.querySelectorAll('[data-studio-slot]')) {
        slot.querySelector('circle[fill="transparent"]')?.remove();
        for (const attr of ['role', 'tabindex', 'aria-label', 'data-studio-slot', 'data-hp-id']) slot.removeAttribute(attr);
      }
      if (copy.getAttribute('role') === 'group') copy.setAttribute('role', 'img');
      return copy.outerHTML;
    });
    await expect.poll(art).toBe(await onWallet());
    expect(await chosen.evaluate(el => el.getBoundingClientRect().right <= innerWidth + 1)).toBe(true);
    return art();
  };

  await page.goto('/app/card/setup/challenge/background');
  await left.getByRole('button', { name: 'Apple Wallet' }).click();
  await expect(strip.getByRole('img', { name: 'Day 12 of 30' })).toBeVisible();
  expect(await strip.locator('[data-day]').count()).toBe(30);
  const prior = await match('svg.challenge-art');
  await page.getByRole('radio', { name: 'Arcade Rings', exact: true }).click();
  await page.goto('/app/card/setup/challenge/colours');
  const intensity = page.getByRole('slider', { name: 'Line intensity' });
  await intensity.press('End');
  await page.goto('/app/card/setup/challenge/background');
  await left.getByRole('button', { name: 'Apple Wallet' }).click();
  expect(await match('svg.challenge-art')).not.toBe(prior);
  await left.getByRole('button', { name: 'Google Wallet' }).click();
  await match('svg.challenge-art');
  await page.getByRole('button', { name: 'Photo or gallery' }).click();
  await page.getByRole('slider', { name: 'Tint strength' }).press('End');
  await match('svg.challenge-art');

  await page.goto('/app/card/setup/spin/background');
  await match('.programme-art-strip');
  await page.goto('/app/card/setup/stamps/background');
  await match('svg.stamp-panel');
});
