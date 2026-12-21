/**
 * What they earn (/app/programs), card spec §3: one page per card kind. Each case edits that kind's own tiles, checks
 * the live "What customers see" summary, saves once and reads the saved config back from the server.
 */
import { expect, test, type Page } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

const id = (page: Page, hpId: string) => page.locator(`[data-hp-id="${hpId}"]`);
const summary = (page: Page) => id(page, 'programs.summary.lines');
const save = (page: Page) => id(page, 'programs.actions.save');
const status = (page: Page) => id(page, 'programs.actions.status');
async function saved(page: Page, text: RegExp | string = 'Saved.') {
  await save(page).click();
  await expect(status(page)).toContainText(text);
  await expect(save(page)).toBeDisabled();
}
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

test('Stamps: per amount, double days and a lower stamp count (impact confirm), then counter and customer card agree', async ({ context, page, browser }) => {
  const shop = await seedShop({ config: { stamps: 8 }, customers: [{ name: 'Aoife', visits: 7 }, { name: 'Orla', visits: 1 }] });
  await signIn(context, shop.api);
  await page.goto('/app/programs');
  await expect(page.getByRole('heading', { name: 'What they earn' })).toBeVisible();
  await expect(id(page, 'programs.header.not-yet')).toHaveCount(0);
  await expect(save(page)).toBeDisabled();
  await id(page, 'programs.stamps.model-per-amount').click();
  const amount = id(page, 'programs.stamps.amount');
  await amount.fill('0.50');
  await expect(amount).toHaveAttribute('aria-invalid', 'true');
  await expect(save(page)).toBeDisabled();
  await amount.fill('7,50');
  await expect(summary(page)).toContainText('1 stamp per €7.50 spent');
  await id(page, 'programs.stamps.double-day-2').click();
  await expect(summary(page)).toContainText('Double stamps on Tuesdays');
  await id(page, 'programs.stamps.stamps-range').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(summary(page)).toContainText('7 stamps for a free coffee');
  await expect(page.locator('.hp-earn-back-line')).toContainText('A free coffee after 7 stamps. One stamp for every €7.50 spent.');
  await noSideScroll(page);
  await save(page).click();
  const dialog = page.locator('dialog');
  await expect(dialog).toContainText('1 customer will have a reward ready right away');
  await dialog.getByRole('button', { name: 'Use 7 stamps' }).click();
  await expect(status(page)).toContainText('Saved. Customers see it on their next visit. Cards already in progress keep their stamps.');
  const { program } = await shop.api.call('GET', `/api/t/${shop.tid}/program`);
  expect(program.revision.config).toMatchObject({ stamps: 7, earn: { model: 'per_amount', amountPerStampCents: 750, doubleDays: [2] } });
  await page.reload();
  await expect(summary(page)).toContainText('Double stamps on Tuesdays');
  await page.goto('/app/stamp');
  await expect(page.getByRole('button', { name: /^Aoife, 7 of 7 stamps/ })).toBeVisible();
  const guest = await browser.newContext();
  try {
    const card = await guest.newPage();
    await card.goto('/card#' + shop.members[1]!.token); // Orla: not full, so no reward moment over the page
    await card.getByText('How you earn stamps', { exact: true }).click();
    await expect(card.getByText('1 stamp per €7.50 spent', { exact: true })).toBeVisible();
  } finally { await guest.close(); }
});

test('Stamps: discard puts every tile back; a cancelled impact confirm saves nothing', async ({ context, page }) => {
  const shop = await seedShop({ customers: [{ name: 'Cian', visits: 7 }] });
  await signIn(context, shop.api);
  await page.goto('/app/programs');
  await id(page, 'programs.stamps.reward-text').fill('A free flat white');
  await expect(summary(page)).toContainText('8 stamps for a free flat white');
  await id(page, 'programs.actions.discard').click();
  await expect(id(page, 'programs.stamps.reward-text')).toHaveValue('A free coffee');
  await expect(save(page)).toBeDisabled();
  await id(page, 'programs.stamps.stamps-range').focus();
  await page.keyboard.press('Home');
  await save(page).click();
  await page.locator('dialog').getByRole('button', { name: 'Cancel' }).click();
  expect((await shop.api.call('GET', `/api/t/${shop.tid}/program`)).program.revision.config.stamps).toBe(8);
});

test('Challenge: length, wait, closed days and reminder', async ({ context, page }) => {
  const shop = await seedShop({ kind: 'challenge' });
  await signIn(context, shop.api);
  await page.goto('/app/programs');
  await expect(page.locator('.hp-earn')).not.toContainText('Double stamp');
  await id(page, 'programs.challenge.days').focus();
  await page.keyboard.press('End');
  await expect(summary(page)).toContainText('Come in 42 days in a row');
  await id(page, 'programs.challenge.delay-30').click();
  await expect(summary(page)).toContainText('A day counts 30 minutes after the scan');
  await id(page, 'programs.challenge.closed-day-6').click();
  await expect(summary(page)).toContainText('Closed Sundays: these still count');
  for (let d = 0; d < 6; d++) await id(page, `programs.challenge.closed-day-${d}`).click();
  await expect(page.getByText('Keep at least one day open.')).toBeVisible();
  await expect(save(page)).toBeDisabled();
  for (let d = 0; d < 6; d++) await id(page, `programs.challenge.closed-day-${d}`).click();
  await id(page, 'programs.challenge.reminder-hour-off').click();
  await saved(page);
  const { program } = await shop.api.call('GET', `/api/t/${shop.tid}/program`);
  expect(program.revision.config).toMatchObject({ days: 42, countAfterMinutes: 30, closedWeekdays: [6], reminderHour: null });
});

test('Spin: prize odds show their percentages and save with the wheel line', async ({ context, page }) => {
  const shop = await seedShop({ kind: 'spin' });
  await signIn(context, shop.api);
  await page.goto('/app/programs');
  await expect(id(page, 'programs.spin.reward')).toHaveCount(0);
  await expect(summary(page)).toContainText('8 stamps unlock a spin');
  const pct = page.locator('.hp-earn-pct');
  await expect(pct).toHaveText(['72.7%', '18.2%', '9.1%']);
  await id(page, 'programs.spin.prize-1-odds').selectOption('rarely');
  await expect(pct).toHaveText(['25%', '50%', '25%']);
  await id(page, 'programs.spin.prize-add').click();
  await id(page, 'programs.spin.prize-4-title').fill('A tote bag');
  await expect(summary(page)).toContainText('Prizes: A free coffee, A free pastry, Your next visit free, A tote bag');
  await saved(page);
  const { program } = await shop.api.call('GET', `/api/t/${shop.tid}/program`);
  expect(program.revision.config.prizes).toHaveLength(4);
  expect(program.revision.config.prizes[0].odds).toBe('rarely');
});

test('Points: by visit with rewards sorted, honest about the counter', async ({ context, page }) => {
  const shop = await seedShop({ kind: 'points' });
  await signIn(context, shop.api);
  await page.goto('/app/programs');
  await expect(id(page, 'programs.header.not-yet')).toContainText('Not at the counter yet');
  await expect(page.locator('.hp-earn')).not.toContainText('Double stamp');
  await id(page, 'programs.points.earn-by-visit').click();
  await id(page, 'programs.points.per-visit').fill('4');
  await expect(summary(page)).toContainText('4 points per visit');
  await id(page, 'programs.points.reward-1-points').fill('200');
  await expect(summary(page)).toHaveText(/150 points: .*200 points: /s);
  await id(page, 'programs.points.reward-1-points').fill('0');
  await expect(page.getByText('Use 1 to 100,000 points.')).toBeVisible();
  await id(page, 'programs.points.reward-1-points').fill('40');
  await expect(page.locator('.hp-earn-row--reward').first()).toContainText('10 visits');
  await saved(page, 'This card is not at the counter yet');
  const { program } = await shop.api.call('GET', `/api/t/${shop.tid}/program`);
  expect(program.revision.config).toMatchObject({ earnBy: 'visit', pointsPerVisit: 4, rewards: [{ points: 40 }, { points: 150 }] });
});

test('Levels: each level needs more visits than the one before', async ({ context, page }) => {
  const shop = await seedShop({ kind: 'levels' });
  await signIn(context, shop.api);
  await page.goto('/app/programs');
  await id(page, 'programs.levels.level-3-after').fill('4');
  await expect(page.getByText('Each level needs more visits than the one before.').first()).toBeVisible();
  await expect(save(page)).toBeDisabled();
  await id(page, 'programs.levels.level-3-after').fill('20');
  await id(page, 'programs.levels.level-2-perk').fill('A free cookie');
  await expect(summary(page)).toContainText('Silver: from visit 5, a free cookie');
  await saved(page);
  expect((await shop.api.call('GET', `/api/t/${shop.tid}/program`)).program.revision.config.levels[2].after).toBe(20);
});

test('Prepaid: computed credit and unique amounts', async ({ context, page }) => {
  const shop = await seedShop({ kind: 'prepaid' });
  await signIn(context, shop.api);
  await page.goto('/app/programs');
  await expect(page.locator('.hp-earn-row--topup').first()).toContainText('Pay €20, get €22');
  await id(page, 'programs.prepaid.topup-2').fill('20');
  await expect(page.getByText('Use a different amount for each top-up.')).toBeVisible();
  await id(page, 'programs.prepaid.topup-2').fill('40');
  await id(page, 'programs.prepaid.bonus-range').focus();
  await page.keyboard.press('ArrowRight');
  await expect(summary(page)).toContainText('Top up €40, get €46');
  await saved(page);
  expect((await shop.api.call('GET', `/api/t/${shop.tid}/program`)).program.revision.config).toMatchObject({ amountsCents: [2000, 4000, 10000], bonusPercent: 15 });
});

test('Membership: price per visit is computed', async ({ context, page }) => {
  const shop = await seedShop({ kind: 'membership' });
  await signIn(context, shop.api);
  await page.goto('/app/programs');
  await id(page, 'programs.membership.price-amount').fill('30');
  await id(page, 'programs.membership.period-pick-week').click();
  await expect(page.locator('[data-hp-id="programs.membership.price"] .hp-earn-computed')).toHaveText('€7.50 a visit');
  await expect(summary(page)).toContainText('Monthly membership: €30 a week');
  await saved(page);
  expect((await shop.api.call('GET', `/api/t/${shop.tid}/program`)).program.revision.config).toMatchObject({ priceCents: 3000, period: 'week' });
});

test('Visit pack: per-visit price and validity', async ({ context, page }) => {
  const shop = await seedShop({ kind: 'visit_pack' });
  await signIn(context, shop.api);
  await page.goto('/app/programs');
  await expect(page.locator('[data-hp-id="programs.visit-pack.price"] .hp-earn-computed')).toHaveText('€9.00 per visit');
  await id(page, 'programs.visit-pack.valid-days-0').click();
  await expect(summary(page)).toContainText('No end date');
  await saved(page);
  expect((await shop.api.call('GET', `/api/t/${shop.tid}/program`)).program.revision.config.validDays).toBeNull();
});

test('Coupon: offer, no end date and small print', async ({ context, page }) => {
  const shop = await seedShop({ kind: 'coupon' });
  await signIn(context, shop.api);
  await page.goto('/app/programs');
  await id(page, 'programs.coupon.offer-text').fill('A free cookie with any coffee');
  await id(page, 'programs.coupon.no-end').click();
  await id(page, 'programs.coupon.print-text').fill('One per customer.');
  await expect(summary(page)).toHaveText(/A free cookie with any coffee.*No end date.*One per customer\./s);
  await saved(page);
  expect((await shop.api.call('GET', `/api/t/${shop.tid}/program`)).program.revision.config).toMatchObject({ offer: 'A free cookie with any coffee', days: null, smallPrint: 'One per customer.' });
});

test('A saved design of another kind opens beside the active card and saves as a design', async ({ context, page }) => {
  const shop = await seedShop();
  await shop.api.call('PUT', `/api/t/${shop.tid}/program`, {
    program: { template: 'cafe', shopName: 'E2E Milk Bar', accent: '#B8F000', stampIcon: 'cup', stampsRequired: 8, rewardText: 'A free coffee', rewardTerms: 'One stamp per paid visit. No cash value.', bookingUrl: null },
    v2: { kind: 'coupon', config: { offer: '10% off' }, design: {}, placeType: 'cafe' },
  });
  await signIn(context, shop.api);
  await page.goto('/app/programs');
  await page.locator('[data-hp-id="programs.designs.open-coupon"]').click();
  await expect(page).toHaveURL(/\/app\/programs\?kind=coupon$/);
  await expect(page.locator('.hp-earn-design-note')).toContainText('Your active card is still the stamp card');
  await id(page, 'programs.coupon.offer-text').fill('15% off');
  await saved(page, 'Saved as a design. Your active card is still the stamp card.');
  const { program } = await shop.api.call('GET', `/api/t/${shop.tid}/program`);
  expect(program.revision.kind).toBe('stamps');
  expect(program.kindDesigns.coupon.config.offer).toBe('15% off');
});
