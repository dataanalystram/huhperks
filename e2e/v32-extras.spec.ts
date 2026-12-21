/** v3.2 extras: counter tablet polish (countdown bar, stop needs a second tap) and colours suggested from the logo. */
import { expect, test } from '@playwright/test';
import { resetLocal } from './reset';
import { stubTurnstile } from './turnstile-stub';
import { seedShop, signIn } from './v2-seed';

test.describe.configure({ timeout: 120_000 });
test.beforeEach(async ({ context }) => {
  resetLocal();
  await stubTurnstile(context);
});

test('counter tablet: code with a countdown bar; "Stop using this tablet" asks first', async ({ page, context }) => {
  const s = await seedShop();
  await signIn(context, s.api);
  await page.goto('/app/station');
  await page.getByTestId('station-use').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Use this device' }).click();
  await expect(page).toHaveURL(/\/station$/);
  await expect(page.getByTestId('station-qr')).toBeVisible();
  const bar = page.getByRole('progressbar', { name: 'Time until the code changes' });
  await expect(bar).toBeVisible();
  expect(Number(await bar.getAttribute('aria-valuenow'))).toBeLessThanOrEqual(Number(await bar.getAttribute('aria-valuemax')));
  // one stray tap does not end tablet mode
  await page.getByRole('button', { name: 'Stop using this tablet' }).click();
  await page.getByRole('button', { name: 'Keep it' }).click();
  await expect(page.getByTestId('station-qr')).toBeVisible();
  await page.getByRole('button', { name: 'Stop using this tablet' }).click();
  await page.getByTestId('station-off-yes').click();
  await expect(page).toHaveURL(/\/app\/station$|\/signin/);
  expect(await page.evaluate(() => localStorage.getItem('hp_station_token'))).toBeNull();
});

test('Colours step suggests card + stamp pairs from the uploaded logo', async ({ page, context }) => {
  const s = await seedShop();
  await signIn(context, s.api);
  await page.goto('/app/card/design?part=name');
  await expect(page.getByRole('heading', { name: 'Your card’s name and logo' })).toBeVisible();
  // a synthetic two-colour logo (deep green with an orange block), drawn in the page as a PNG
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 96;
    const g = c.getContext('2d')!;
    g.fillStyle = '#0F3B2E';
    g.fillRect(0, 0, 96, 96);
    g.fillStyle = '#F28C28';
    g.fillRect(24, 24, 48, 48);
    return c.toDataURL('image/png').split(',')[1]!;
  });
  await page.locator('input[type=file]').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') });
  await expect(page.getByRole('img', { name: 'Your logo' })).toBeVisible();
  // move inside the app (a page load would drop the unsaved draft and its logo)
  await page.getByRole('link', { name: 'Back to your card' }).click();
  await page.getByRole('button', { name: /^Colours/ }).first().click();
  await expect(page.getByRole('heading', { name: 'Which colours?' })).toBeVisible();
  const row = page.getByRole('group', { name: 'Colours from your logo' });
  await expect(row).toBeVisible();
  const first = row.getByRole('button').first();
  await first.click();
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  // the picked pair is the logo's own colours, now on the card swatches
  await expect(page.getByRole('radiogroup', { name: 'Card' })).toBeVisible();
  const card = await page.getByRole('radiogroup', { name: 'Card' }).locator('input[type=color]').inputValue();
  expect(['#0f3b2e', '#f28c28']).toContain(card);
});
