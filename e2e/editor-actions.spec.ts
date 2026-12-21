import { expect, test } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

test('Join actions copy the link and selected website HTML without changing settings', async ({ context, page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Clipboard permissions are scoped to Chromium.');
  const shop = await seedShop();
  await signIn(context, shop.api);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const before = await shop.api.call('GET', `/api/t/${shop.tid}/settings`);
  await page.goto('/app/join-page');

  const link = page.getByRole('textbox', { name: 'Join link', exact: true });
  const url = await link.inputValue();
  const copy = page.getByRole('button', { name: 'Copy link', exact: true });
  await expect(page.getByRole('link', { name: 'Open', exact: true })).toHaveAttribute('href', url);
  await copy.focus();
  await expect(copy).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Join link copied.', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(url);

  const styles = page.getByRole('group', { name: 'Website button style' });
  for (const name of ['Your card', 'Button', 'Outline', 'Banner', 'Corner']) {
    await styles.getByRole('button', { name, exact: true }).click();
    await expect(styles.getByRole('button', { pressed: true })).toHaveText(name);
  }
  await page.getByText('Show HTML', { exact: true }).click();
  const code = page.getByRole('textbox', { name: 'Website button HTML' });
  await expect(code).toBeVisible();
  const html = await code.inputValue();
  expect(html).toContain(url + '?src=website');
  await page.getByRole('button', { name: 'Copy HTML', exact: true }).click();
  await expect(page.getByText(/HTML copied/)).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(html);
  await page.getByText('Hide HTML', { exact: true }).click();
  await expect(code).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
  expect(await shop.api.call('GET', `/api/t/${shop.tid}/settings`)).toEqual(before);
});

test('Reward preview is isolated; saving, publishing and related links stay distinct', async ({ context, page }) => {
  const shop = await seedShop();
  await signIn(context, shop.api);
  await page.goto('/app/reward');
  const previewOpen = page.locator('[data-hp-id="reward.preview.open-sheet"]');
  const narrow = (page.viewportSize()?.width ?? 1280) < 900;
  const action = (name: string) => page.locator(`[data-hp-id="reward.${narrow ? 'dock' : 'header'}.${name}"]`);
  await expect(action('publish')).toBeDisabled();
  await expect(action('save-draft')).toBeDisabled();

  const writes: string[] = [];
  page.on('request', (r) => { if (r.method() !== 'GET' && new URL(r.url()).pathname.startsWith('/api/')) writes.push(r.url()); });
  if (narrow) await previewOpen.click();
  const stage = page.getByRole('combobox', { name: 'Preview screen' });
  await stage.selectOption('wallet');
  for (const name of ['Google Wallet', 'Apple Wallet']) {
    const wallet = page.getByRole('group', { name: 'Wallet preview' }).getByRole('button', { name });
    await wallet.click();
    await expect(wallet).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('region', { name: name + ' preview, scroll for card details' })).toBeVisible();
  }
  if (!narrow) {
    // At laptop height every control, not just the phone, should fit in the sticky preview.
    await page.setViewportSize({ width: 1191, height: 771 });
    await expect(page.getByRole('group', { name: 'Wallet preview' })).toBeInViewport({ ratio: 1 });
    await page.setViewportSize({ width: 1280, height: 720 });
    await expect(page.getByRole('group', { name: 'Wallet preview' })).toBeInViewport({ ratio: 1 });
  }
  await expect(page.getByRole('button', { name: 'Play celebration' })).toHaveCount(0);
  for (let i = 0; i < 2; i++) {
    await stage.selectOption({ label: 'Celebration' });
    await expect(stage).toHaveValue('celebrating');
    await expect(page.getByTestId('studio-phone').locator('canvas')).toHaveCount(1);
    await stage.selectOption('available');
    await expect(page.getByTestId('studio-phone').locator('canvas')).toHaveCount(0);
  }
  await expect(page.getByRole('group', { name: 'Wallet preview' })).toHaveCount(0);
  expect(writes).toEqual([]);
  if (narrow) await page.locator('[data-hp-id="reward.preview.close-sheet"]').click();

  const headline = page.locator('[data-hp-id="reward.words.headline"]');
  await headline.fill('Ready for your reward!');
  await expect(action('publish')).toBeEnabled();
  await action('save-draft').click();
  await expect(action('save-draft')).toBeDisabled();
  expect(JSON.stringify(await shop.api.call('GET', `/api/t/${shop.tid}/program`))).not.toContain('Ready for your reward!');
  await page.reload();
  await expect(headline).toHaveValue('Ready for your reward!');
  await action('publish').click();
  await expect(action('publish')).toBeDisabled();
  expect(JSON.stringify(await shop.api.call('GET', `/api/t/${shop.tid}/program`))).toContain('Ready for your reward!');
  const related = page.getByRole('navigation', { name: 'Related card settings' });
  for (const [name, href] of [['What they earn', '/app/programs'], ['Join page', '/app/join-page'], ['Try at the counter', '/app/stamp']] as const) {
    const link = related.getByRole('link', { name, exact: true });
    await expect(link).toHaveAttribute('href', href);
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
  await related.getByRole('link', { name: 'Try at the counter' }).click();
  await expect(page).toHaveURL(/\/app\/stamp$/);
});

test('Reward form and preview controls fit at the marked size and 320 px', async ({ context, page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Local responsive regression.');
  const shop = await seedShop();
  await signIn(context, shop.api);
  await page.setViewportSize({ width: 1108, height: 771 });
  await page.goto('/app/reward');
  const mode = page.getByRole('combobox', { name: 'How it plays' });
  await mode.focus();
  await expect(mode).toBeFocused();
  await mode.press('Tab');
  await expect(mode).not.toBeFocused();
  await mode.selectOption('none');
  await expect(mode).toHaveValue('none');
  await mode.selectOption('pick');
  const stage = page.getByRole('combobox', { name: 'Preview screen' });
  for (const width of [1108, 320]) {
    await page.setViewportSize({ width, height: 771 });
    if (width === 320) await page.locator('[data-hp-id="reward.preview.open-sheet"]').click();
    await stage.selectOption('wallet');
    const panel = page.getByRole('group', { name: 'Sample preview controls' });
    const panelBox = (await panel.boundingBox())!;
    for (const control of [stage]) {
      const box = (await control.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x).toBeGreaterThanOrEqual(panelBox.x);
      expect(box.x + box.width).toBeLessThanOrEqual(panelBox.x + panelBox.width);
    }
    await expect(page.getByRole('button', { name: 'Play celebration' })).toHaveCount(0);
    expect((await stage.boundingBox())!.width).toBeGreaterThan(panelBox.width - 30);
    await expect(page.getByRole('group', { name: 'Wallet preview' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});
