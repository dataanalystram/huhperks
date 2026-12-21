import { expect, test } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

/** The card hub opens "What they earn" for the shop's own kind, with that kind's tiles and exact customer lines. */
const examples = [
  { kind: 'challenge', name: 'Challenge', config: { days: 14, reward: 'One free guest pass', countAfterMinutes: 45, restPerWeek: 2, restTotal: 3, closedWeekdays: [6], reminderHour: null }, lines: ['Come in 14 days in a row', 'A day counts 45 minutes after the scan', '3 rest days, up to 2 a week', 'Closed Sundays: these still count', 'Finish for one free guest pass'], tile: 'programs.challenge.length' },
  { kind: 'points', name: 'Points', config: { earnBy: 'visit', pointsPerVisit: 4, rewards: [{ title: 'Free tea', points: 20 }] }, lines: ['4 points per visit', '20 points: Free tea'], tile: 'programs.points.rewards' },
  { kind: 'levels', name: 'Levels', config: { levels: [{ name: 'Member', after: 0 }, { name: 'Silver', after: 3, perk: 'Free topping' }] }, lines: ['Member: from the first visit', 'Silver: from visit 3, free topping'], tile: 'programs.levels.levels' },
  { kind: 'prepaid', name: 'Prepaid', config: { amountsCents: [1250, 2500], bonusPercent: 20 }, lines: ['Top up €12.50, get €15', 'Top up €25, get €30'], tile: 'programs.prepaid.topups' },
  { kind: 'membership', name: 'Membership', config: { period: 'week', visits: 2, priceCents: 1500, planName: 'Weekly yoga' }, lines: ['Weekly yoga: €15 a week', '2 visits each week'], tile: 'programs.membership.price' },
  { kind: 'visit_pack', name: 'Visit pack', config: { visits: 6, priceCents: 3500, validDays: null, packName: 'Swim pack' }, lines: ['6 visits for €35', 'No end date'], tile: 'programs.visit-pack.price' },
  { kind: 'coupon', name: 'Coupon', config: { offer: 'Free topping', days: 1 }, lines: ['Free topping', 'Valid 1 day from joining', 'Show this card at the counter.'], tile: 'programs.coupon.offer' },
] as const;

for (const e of examples) {
  test(`${e.name}: the hub opens its own earning page with exact customer lines`, async ({ page, context }) => {
    const s = await seedShop({ kind: e.kind, config: e.config });
    await signIn(context, s.api);
    await page.goto('/app/card');
    await page.getByRole('link', { name: /What they earn/ }).click();
    await expect(page).toHaveURL(/\/app\/programs$/);
    await expect(page.locator('.hp-earn-kind strong')).toHaveText(e.name);
    await expect(page.locator('[data-hp-id="programs.summary.lines"] li')).toHaveText([...e.lines]);
    await expect(page.locator(`[data-hp-id="${e.tile}"]`)).toBeVisible();
    await expect(page.locator('[data-hp-id="programs.header.not-yet"]')).toHaveCount(e.kind === 'challenge' ? 0 : 1);
    await expect(page.locator('[data-hp-id="programs.actions.save"]')).toBeDisabled();
    await expect(page.locator('.hp-earn-tiles')).not.toContainText('Double stamp days');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
    await page.locator('[data-hp-id="programs.header.change-kind"]').click();
    await expect(page).toHaveURL(/\/app\/card\/design\/kind$/);
  });
}

for (const kind of ['stamps', 'spin'] as const) {
  test(`${kind} keeps its stamp extras and publishes to the same card kind`, async ({ page, context }) => {
    const s = await seedShop({ kind, config: { stamps: 7, reward: 'Free tea' } });
    await signIn(context, s.api);
    await page.goto('/app/card');
    await page.getByRole('link', { name: /What they earn/ }).click();
    const summary = page.locator('[data-hp-id="programs.summary.lines"]');
    await expect(summary).toContainText(kind === 'stamps' ? '7 stamps for free tea' : '7 stamps unlock a spin');
    if (kind === 'spin') await expect(summary).toContainText('Prizes:');
    await page.locator(`[data-hp-id="programs.${kind}.model-per-amount"]`).click();
    await page.getByRole('group', { name: 'Double stamp days' }).getByRole('button', { name: 'Tue' }).click();
    await expect(summary).toContainText('1 stamp per €10 spent');
    await expect(summary).toContainText('Double stamps on Tuesdays');
    await page.locator('[data-hp-id="programs.actions.save"]').click();
    await expect(page.locator('[data-hp-id="programs.actions.status"]')).toContainText('Saved.');
    await page.reload();
    await expect(summary).toContainText('Double stamps on Tuesdays');
    const { program } = await s.api.call('GET', `/api/t/${s.tid}/program`);
    expect(program.revision).toMatchObject({ kind, config: { stamps: 7, earn: { model: 'per_amount', doubleDays: [2] } } });
  });
}
