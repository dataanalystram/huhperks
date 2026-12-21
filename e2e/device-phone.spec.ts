// DevicePhone (card spec §1): /app/reward and /app/join-page draw their preview in the shared phone. The device follows
// the Wallet pick on Reward; Join uses one phone without a Wallet picker. Chrome is decorative; below 900 px Join
// opens the phone in a bottom sheet from a "Preview" bar, and the same phone (never remounted) keeps working.
import { expect, test } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

test('Reward follows the Wallet pick; Join uses one interactive phone', async ({ page, context }, info) => {
  const s = await seedShop();
  await signIn(context, s.api);
  await page.goto('/app/reward');
  const phone = page.locator('figure.hp-phone[data-hp-id="reward.preview.phone"]');
  await expect(phone).toHaveAttribute('aria-label', /customer/);
  // below 900 px the reward preview opens in a bottom sheet too
  const rewardSheet = page.locator('[data-hp-id="reward.preview.open-sheet"]');
  if ((page.viewportSize()?.width ?? 1280) < 900) await rewardSheet.click();
  await page.locator('[data-hp-id="reward.preview.state"]').selectOption('wallet');
  await page.locator('[data-hp-id="reward.preview.device-iphone"]').click();
  await expect(phone).toHaveAttribute('data-device', 'iphone');
  await expect(phone.locator('.hp-phone__time')).toHaveText('9:41');
  await page.locator('[data-hp-id="reward.preview.device-pixel"]').click();
  await expect(phone).toHaveAttribute('data-device', 'pixel');
  await expect(phone.locator('.hp-phone__time')).toHaveText('12:30');
  for (const sel of ['.hp-phone__status', '.hp-phone__camera', '.hp-phone__keys', '.hp-phone__home', '.hp-phone__glass']) await expect(phone.locator(sel)).toHaveAttribute('aria-hidden', 'true');
  // the ported screen fills the display: the Wallet card is inside the phone's screen
  const screen = await phone.locator('.hp-phone__screen').boundingBox();
  const wallet = await phone.locator('#full-wallet-frame').boundingBox();
  expect(Math.abs(screen!.width - wallet!.width)).toBeLessThan(1.5);
  // screen keeps the Pixel viewport aspect
  expect(screen!.height / screen!.width).toBeCloseTo(915 / 412, 1);

  await page.goto('/app/join-page');
  const join = page.locator('figure.hp-phone[data-hp-id="join-page.preview.device"]');
  const narrow = (page.viewportSize()?.width ?? 1280) < 900;
  if (!narrow) {
    await expect(page.locator('[data-hp-id="join-page.preview.open-sheet"]')).toHaveCount(0);
    await expect(join).toBeVisible();
  } else {
    await expect(join).toBeHidden();
    await page.locator('[data-hp-id="join-page.preview.open-sheet"]').click();
    await expect(join).toBeVisible();
  }
  await expect(join).toHaveAttribute('data-device', 'iphone');
  await expect(join.locator('.hp-phone__footer')).toHaveCount(0);
  // the practice form inside the phone still works (its listeners survived the move into the sheet)
  await join.locator('input[name="firstName"]').fill('Lena');
  await join.locator('input[name="consent"]').check();
  await join.locator('[data-join-form] [type="submit"]').click();
  await expect(join.locator('[data-join-phone]')).toContainText('You’re in, Lena!');
  await expect(join.getByRole('group', { name: 'Save your card' })).toHaveCount(0);
  if (narrow) {
    await page.locator('[data-hp-id="join-page.preview.close-sheet"]').click();
    await expect(join).toBeHidden();
    await expect(page.locator('[data-hp-id="join-page.preview.open-sheet"]')).toBeFocused();
  }
  expect(info.project.name).toBeTruthy();
});

test('Join form fills the scaled phone screen at narrow widths and short desktop heights', async ({ context, page }) => {
  const shop = await seedShop({ kind: 'spin', design: { cardColor: '#17171B', stampColor: '#C6F135' } });
  await signIn(context, shop.api);
  const phone = page.locator('figure.hp-phone[data-hp-id="join-page.preview.device"]');
  const open = page.locator('[data-hp-id="join-page.preview.open-sheet"]');
  const close = page.locator('[data-hp-id="join-page.preview.close-sheet"]');
  for (const [width, height] of [[506, 771], [320, 650], [390, 844], [768, 840], [1191, 771], [1191, 650]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto('/app/join-page');
    if (width < 900) await open.click();
    await expect(phone.getByRole('heading', { name: 'Get your spin card' })).toBeVisible();
    const dimensions = () => phone.evaluate(el => {
      const w = (sel: string) => el.querySelector(sel)!.getBoundingClientRect().width;
      const glass = w('.hp-phone__screen');
      return Math.max(Math.abs(glass - w('.hp-phone__viewport')), Math.abs(glass - w('.hpj-sheet')));
    });
    await expect.poll(dimensions, { message: `Phone glass and form must agree at ${width}×${height}`, timeout: 2500 }).toBeLessThan(1.5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width === 506) {
      await phone.locator('input[name="firstName"]').fill('Aoife');
      await phone.locator('input[name="consent"]').check();
      await phone.getByRole('button', { name: 'Get my card' }).click();
      await expect(phone.getByRole('heading', { name: 'You’re in, Aoife!' })).toBeVisible();
      await phone.getByRole('button', { name: 'Back to join form' }).click();
      await expect.poll(dimensions).toBeLessThan(1.5);
    }
    if (width < 900) await close.click();
  }
});
