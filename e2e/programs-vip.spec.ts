import { expect, test } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

test('VIP thresholds and perks persist, count each tier once and appear on the customer cards', async ({ context, page, browser }) => {
  const shop = await seedShop({ kind: 'stamps', config: { earn: { cooldownHours: 0, vip: {
    on: false, silverAfter: 2, goldAfter: 4, silverPerk: 'Free topping', goldPerk: 'Free drink',
  } } }, customers: [{ name: 'Aoife Byrne', visits: 2 }, { name: 'Niamh Murphy', visits: 4 }, { name: 'Siobhan Kelly', visits: 1 }] });
  await signIn(context, shop.api);
  await page.goto('/app/programs');
  await page.getByRole('switch', { name: 'VIP levels' }).click();
  await page.getByRole('textbox', { name: 'Silver perk' }).fill('Free small topping');
  await page.getByRole('textbox', { name: 'Gold perk' }).fill('Free large coffee');
  await expect(page.locator('[data-hp-id="programs.summary.lines"]')).toContainText('Silver after 2 visits: Free small topping');
  await expect(page.locator('[data-hp-id="programs.summary.lines"]')).toContainText('Gold after 4 visits: Free large coffee');
  await expect(page.getByText('1 customer now')).toHaveCount(0);
  await page.locator('[data-hp-id="programs.actions.save"]').click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible();
  expect(await shop.api.call('GET', `/api/t/${shop.tid}/programs/vip-counts`)).toMatchObject({ enabled: true, silver: 1, gold: 1 });
  await page.reload();
  for (const tier of ['silver', 'gold']) await expect(page.locator(`[data-tier="${tier}"]`)).toContainText('1 customer now');

  const guest = await browser.newContext();
  try {
    const card = await guest.newPage();
    for (const [index, label] of [[0, 'Silver member · Free small topping'], [1, 'Gold member · Free large coffee'], [2, null]] as const) {
      await card.goto('/card#' + shop.members[index]!.token);
      if (label) await expect(card.getByTestId('level-chip')).toHaveText(label);
      else {
        await expect(card.getByRole('heading', { level: 1 })).toHaveText(/to go/);
        await expect(card.getByTestId('level-chip')).toHaveCount(0);
      }
    }
  } finally { await guest.close(); }

  await page.getByRole('switch', { name: 'VIP levels' }).click();
  await expect(page.locator('[data-hp-id="programs.summary.lines"]')).not.toContainText('Silver after');
  await page.locator('[data-hp-id="programs.actions.save"]').click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible();
  expect(await shop.api.call('GET', `/api/t/${shop.tid}/programs/vip-counts`)).toMatchObject({ enabled: false, silver: 0, gold: 0 });
});

test('Challenge shows its own rules only: no stamp extras, no VIP switch, no prepaid passes', async ({ context, page }) => {
  const shop = await seedShop({ kind: 'challenge' });
  await signIn(context, shop.api);
  await page.goto('/app/programs');
  await expect(page.locator('[data-hp-id="programs.challenge.length"]')).toBeVisible();
  for (const gone of ['Double stamp days', 'VIP levels', 'Prepaid passes', 'Stamp programme extras', 'Wait between stamps']) await expect(page.locator('.hp-earn-tiles')).not.toContainText(gone);
  await expect(page.getByRole('switch', { name: 'VIP levels' })).toHaveCount(0);
  await expect(page.locator('[data-hp-id="programs.summary.lines"]')).not.toContainText('Double stamp');
  expect(await shop.api.call('GET', `/api/t/${shop.tid}/programs/vip-counts`)).toMatchObject({ enabled: false, silver: 0, gold: 0 });
});
