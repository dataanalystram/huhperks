/** Stamp page: camera permission denied (fake camera device, no auto-accept) and typed-code entry. */
import { expect, test } from '@playwright/test';
import { resetLocal } from './reset';
import { stubTurnstile } from './turnstile-stub';
import { seedShop, signIn } from './v2-seed';
import { Y4M } from './fake-camera';

// test.use replaces the config's launchOptions, so keep the sandbox's Chromium path (CHROMIUM_PATH) here too.
test.use({ launchOptions: { ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--no-proxy-server', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${Y4M}`] } });
test.beforeEach(async ({ context }) => {
  resetLocal();
  await stubTurnstile(context);
});
  test('permission denied: clear message, Try again, typed code still finds the card', async ({ page, context }) => {
    const s = await seedShop({ customers: [{ name: 'Ruairi', visits: 0 }] });
    await signIn(context, s.api);
    // What Chrome/Safari raise when the person taps "Block" (headless Chromium has no permission prompt).
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
    });
    await page.goto('/app/stamp');
    await page.getByRole('button', { name: /^Scan a card/ }).click();
    await expect(page.getByRole('alert')).toContainText(/Camera access is blocked/);
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await page.getByLabel('Card code').fill(s.members[0]!.code.toLowerCase());
    await page.getByRole('button', { name: 'Find', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Ruairi' })).toBeVisible();
  });
  test('no camera prompt available (headless Chromium): explains and keeps typed entry', async ({ page, context }) => {
    const s = await seedShop({ customers: [] });
    await signIn(context, s.api);
    await page.goto('/app/stamp');
    await page.getByRole('button', { name: /^Scan a card/ }).click();
    await expect(page.getByRole('alert')).toContainText(/cannot open the camera|Camera access is blocked|No camera/);
    await expect(page.getByLabel('Card code')).toBeVisible();
  });
  test('typed code without opening the camera', async ({ page, context }) => {
    const s = await seedShop({ customers: [{ name: 'Nora', visits: 0 }] });
    await signIn(context, s.api);
    await page.goto('/app/stamp');
    await page.getByRole('button', { name: 'Type a card code instead' }).click();
    await page.getByLabel('Card code').fill(` ${s.members[0]!.code} `);
    await page.getByRole('button', { name: 'Find', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Nora' })).toBeVisible();
  });
