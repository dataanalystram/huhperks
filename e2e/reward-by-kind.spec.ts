import { expect, test } from '@playwright/test';
import { program, seedShop, signIn } from './v2-seed';

const draftOnly = ['points', 'levels', 'prepaid', 'membership', 'visit_pack', 'coupon'] as const;
const programmeHeadings = {
  challenge: 'When they finish',
  points: 'When a reward unlocks',
  levels: 'When they reach a level',
  prepaid: 'When they use prepaid credit',
  membership: 'What members see',
  visit_pack: 'When they use a visit',
  coupon: 'When they use a coupon',
} as const;

test('all nine card types have the right reward page; saving a design does not replace Spin', async ({ context, page }) => {
  test.setTimeout(120_000);
  const spin = await seedShop({ kind: 'spin', config: { moment: { selfRedeem: false } } });
  await signIn(context, spin.api);
  await page.goto('/app/reward');
  await expect(page.getByRole('heading', { level: 1, name: 'When it’s full' })).toBeVisible();
  await expect(page.locator('.rw-lede')).toContainText('spin for a prize');
  const template = { program, v2: { kind: 'spin', config: {}, design: {}, placeType: 'cafe' } };
  const path = '/api/t/' + spin.tid + '/program';
  for (const kind of draftOnly) {
    const saved = await spin.api.call('PUT', path, { ...template, v2: { ...template.v2, kind } });
    expect(saved.savedAs).toBe('design');
    expect(saved.program.revision.kind).toBe('spin');
  }
  await page.reload();
  await expect(page.locator('[data-hp-id="reward.page.root"]')).toHaveAttribute('data-kind', 'spin');

  await spin.api.call('PUT', path, { ...template, v2: { ...template.v2, kind: 'stamps', config: { reward: 'A free nail trim' } } });
  await page.reload();
  await expect(page.locator('[data-hp-id="reward.page.root"]')).toHaveAttribute('data-kind', 'stamps');
  await expect(page.locator('.rw-lede')).toContainText('last stamp');
  await expect(page.locator('.rw-lede')).not.toContainText('spin');

  await spin.api.call('PUT', path, { ...template, v2: { ...template.v2, kind: 'challenge', config: { days: 14, reward: 'A free guest pass', reminderHour: null } } });
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: programmeHeadings.challenge })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Sample card preview' }).locator('#programme-balance')).toHaveText('14 / 14');
  await expect(page.getByRole('link', { name: 'What they earn' })).toHaveAttribute('href', '/app/programs');

  // Exercise old/new shops that have only the design-only kind, without overwriting Gym or a live Spin card.
  for (const kind of draftOnly) {
    const shop = await seedShop({ kind });
    await signIn(context, shop.api);
    await page.goto('/app/reward');
    await expect(page.getByRole('heading', { level: 1, name: programmeHeadings[kind] })).toBeVisible();
    await expect(page.getByText(/Preview only|design-only/).first()).toBeVisible();
    const phone = page.getByRole('complementary', { name: /(?:Sample card|Points phone) preview/ });
    for (const name of ['Apple Wallet', 'Google Wallet']) {
      await phone.getByRole('button', { name }).click();
      await expect(phone.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
      await expect(phone.locator('.studio-pass')).toBeVisible();
    }
    await expect(page.getByRole('button', { name: /Publish|Save draft|Try a sample swipe/ })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
  }
});

for (const kind of ['stamps', 'spin'] as const) {
  test(`${kind}: staff redemption stays off while sample swipe shows the correct ticket`, async ({ page, context }) => {
    const shop = await seedShop({ kind, config: { reward: 'A free nail trim', moment: { selfRedeem: false } } });
    await signIn(context, shop.api);
    const path = '/api/t/' + shop.tid + '/program';
    const before = (await shop.api.call('GET', path)).program.revision;
    const writes: string[] = [];
    page.on('request', r => { if (new URL(r.url()).pathname.startsWith('/api/') && !['GET', 'HEAD', 'OPTIONS'].includes(r.method())) writes.push(r.method()); });
    await page.goto('/app/reward');
    const toggle = page.getByRole('switch', { name: kind === 'spin' ? 'Customers can swipe to spin' : 'Customers can swipe to use it' });
    await expect(toggle).not.toBeChecked();
    const opener = page.locator('[data-hp-id="reward.preview.open-sheet"]');
    if (await opener.isVisible()) await opener.click();
    const phone = page.locator('[data-testid="studio-phone"]');
    const preview = page.getByLabel('Preview screen');
    await preview.selectOption({ label: 'At the counter' });
    await expect(phone.locator('.hp-rf-reward-mark')).toBeVisible();
    await expect(phone.locator('.hp-sw-knob')).toHaveCount(0);
    await page.getByRole('button', { name: 'Try a sample swipe' }).click();
    await expect(phone.locator('.hp-sw-knob')).toBeVisible();
    await expect(phone.locator('[data-testid="metal-status"]')).toHaveCount(0);
    await phone.locator('.hp-sw-knob').press('Enter');
    if (kind === 'spin') await expect(phone.getByText('Spinning…')).toBeVisible();
    else await expect(phone.getByText('Spinning…')).toHaveCount(0);
    await expect(phone.locator('[data-testid="metal-status"]')).toHaveText(/Sample/, { timeout: 8000 });
    if (kind === 'stamps') await expect(phone.locator('.hp-rf-ticket')).toContainText('A free nail trim');
    await page.getByRole('button', { name: 'Back to counter preview' }).click();
    await expect(phone.locator('.hp-sw-knob')).toHaveCount(0);
    await expect(phone.locator('.hp-rf-reward-mark')).toBeVisible();
    await expect(toggle).not.toBeChecked();
    expect(writes).toEqual([]);
    expect((await shop.api.call('GET', path)).program.revision).toEqual(before);
  });
}
