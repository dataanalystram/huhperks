// Retest C: data-hp-id on the customer's card page and the counter must not change with the stamp count, the
// customer's name or the date (analytics and tests select by them). A derived id once took the "4 to go." heading:
// the delete control was card.4-to-go.delete-my-card-2 at 0 stamps and card.3-to-go.delete-my-card-2 at 1.
import { expect, test } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

const rnd = () => Math.random().toString(36).slice(2, 8);
const ids = (page: import('@playwright/test').Page) =>
  page.evaluate(() => [...document.querySelectorAll('[data-hp-id]')].map((e) => e.getAttribute('data-hp-id')!).sort());

// Keep feedback eligibility the same before and after the first stamp.
async function ageCard(page: import('@playwright/test').Page) {
  await page.route('**/api/public/card', async route => {
    const response = await route.fetch();
    const json = await response.json();
    json.card.joinedAt = Date.now() - 172_800_000;
    await route.fulfill({ response, json });
  });
}

test('customer card page: the same ids at 0 and 1 stamps, none carrying a count or a name', async ({ page }) => {
  const s = await seedShop({ customers: [{ name: 'Nia Synthetic', visits: 0 }] });
  const m = s.members[0]!;
  await ageCard(page);
  await page.goto(`/card#${m.token}`);
  await expect(page.locator('[data-hp-id="customer-card.manage.delete-foot"]')).toBeVisible();
  await expect(page.locator('[data-hp-id="customer-card.title"]')).toHaveText('E2E Milk Bar');
  const before = await ids(page);
  await s.api.call('POST', `/api/t/${s.tid}/visits`, { memberId: m.id, checkoutRef: `ids-${rnd()}` }, { 'idempotency-key': `k-${rnd()}${rnd()}` });
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('7 to go.');
  expect(await ids(page)).toEqual(before);
  for (const id of before) expect(id, id).not.toMatch(/\d+-to-go|nia|synthetic|\d{4}-\d{2}-\d{2}/);
});

test('customer card page: the title is the card name, the shop name stays on what is the shop\'s', async ({ page }) => {
  const s = await seedShop({ design: { cardName: 'Bean Club' }, customers: [{ name: 'Nia', visits: 0 }] });
  await ageCard(page);
  await page.goto(`/card#${s.members[0]!.token}`);
  await expect(page.locator('[data-hp-id="customer-card.title"]')).toHaveText('Bean Club');
  await expect(page.locator('[data-hp-id="customer-card.rate.send"]')).toHaveText('Send to E2E Milk Bar');
});

test('counter: the selected customer\'s controls keep their ids whoever is chosen', async ({ page, context }) => {
  const s = await seedShop({ customers: [{ name: 'Ana Synthetic', visits: 1 }, { name: 'Liam Synthetic', visits: 3 }] });
  await signIn(context, s.api);
  await page.goto('/app/stamp');
  const chosen = page.locator('.hp-counter-selected');
  const pick = async (name: string) => {
    await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
    await expect(chosen.getByRole('heading', { level: 2 })).toHaveText(name);
    return chosen.evaluate((el) => [...el.querySelectorAll('[data-hp-id]')].map((e) => e.getAttribute('data-hp-id')!).sort());
  };
  const a = await pick('Ana Synthetic');
  const b = await pick('Liam Synthetic');
  expect(b).toEqual(a);
  for (const id of a) expect(id, id).not.toMatch(/ana|liam|synthetic/);
});
