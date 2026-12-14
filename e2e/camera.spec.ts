/**
 * Stamp page camera, end to end in Chromium with a FAKE camera: Chromium plays a Y4M file we write with the
 * customer's real card QR, the page opens the back camera from the button press, decodes it (BarcodeDetector is
 * not available in headless Linux Chromium, so this exercises the bundled jsQR fallback) and opens the card.
 * Real phones still need Ram's check (OPEN-ISSUES T1).
 */
import { expect, test } from '@playwright/test';
import { resetLocal } from './reset';
import { stubTurnstile } from './turnstile-stub';
import { seedShop, signIn } from './v2-seed';
import { Y4M, writeQrVideo } from './fake-camera';

// test.use replaces the config's launchOptions, so keep the sandbox's Chromium path (CHROMIUM_PATH) here too.
test.use({ launchOptions: { ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--no-proxy-server', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${Y4M}`, '--use-fake-ui-for-media-stream'] } });
test.beforeEach(async ({ context }) => {
  resetLocal();
  await stubTurnstile(context);
});

  test('Scan a card opens the back camera, reads the card QR and opens the customer', async ({ page, context, baseURL }) => {
    const s = await seedShop({ customers: [{ name: 'Siobhan', visits: 1 }] });
    writeQrVideo(s.members[0]!.code);
    await signIn(context, s.api);
    await context.grantPermissions(['camera'], { origin: baseURL });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/app/stamp');
    await page.getByRole('button', { name: /^Scan a card/ }).click();
    await expect(page.getByRole('heading', { name: 'Siobhan' })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('group', { name: 'Their card' })).toContainText('1/8');
    // the camera is released after a read
    expect(await page.evaluate(() => (document.querySelector('video.k-scanvideo') as HTMLVideoElement | null)?.srcObject ?? null)).toBeNull();
    // scanning only finds the card: no stamp until staff confirm
    await page.getByRole('button', { name: 'Give a stamp' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Siobhan got a stamp.' })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('the preview shows the live stream (same video element that holds it)', async ({ page, context, baseURL }) => {
    const s = await seedShop({ customers: [] });
    writeQrVideo('NOT-A-CARD');
    await signIn(context, s.api);
    await context.grantPermissions(['camera'], { origin: baseURL });
    await page.goto('/app/stamp');
    await page.getByRole('button', { name: /^Scan a card/ }).click();
    const video = page.locator('video.k-scanvideo');
    await expect(video).toBeVisible();
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.videoWidth > 0 && !v.paused && v.srcObject !== null)).toBe(true);
    await expect(page.locator('[data-cam="on"]')).toHaveAttribute('data-engine', /native|jsqr/);
    await page.getByRole('button', { name: 'Stop camera' }).click();
    await expect(page.getByRole('button', { name: /^Scan a card/ })).toBeVisible();
  });
