/** v5: every tab, sub-page, designer part, settings section and history page opens directly by URL; back/forward work; unknown URLs show a real not-found page. */
import { expect, test } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

const URLS: [string, RegExp][] = [
  ['/app', /Today|HuhPerks/], ['/app/stamp', /Stamp a card/], ['/app/customers', /Customers/], ['/app/messages', /Messages/],
  ['/app/messages/history?page=1', /Message history/], ['/app/campaigns', /Messages/], ['/app/card', /Your card/], ['/app/card/design', /Change your card/],
  ['/app/card/design/stamps', /Change your card/], ['/app/card/design/reward', /Change your card/], ['/app/card/design/colours', /Change your card/],
  ['/app/programs', /What they earn/], ['/app/reward', /Reward moment/], ['/app/join-page', /Join page/], ['/app/poster', /Posters/], ['/app/numbers', /numbers/i],
  ['/app/shop', /Your shop/], ['/app/settings', /Shop details/], ['/app/settings/counter', /Shop details/], ['/app/settings/photos', /Shop details/],
  ['/app/feedback', /Reviews/], ['/app/station', /Counter tablet/], ['/app/friends', /Bring a friend/], ['/app/team', /Team/], ['/app/locations', /Locations/],
  ['/app/account', /Your account/], ['/app/billing', /Plan/],
];

test('each app URL opens directly with its own page title', async ({ page, context }) => {
  test.setTimeout(240_000);
  const s = await seedShop({ customers: [{ name: 'Deep Ana', visits: 1 }] });
  await signIn(context, s.api);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  for (const [u, title] of URLS) {
    await page.goto(u);
    await expect(page.locator('main#main')).not.toHaveAttribute('aria-busy', 'true');
    await expect(page, u).toHaveTitle(title);
    await expect(page.getByText("We couldn't find that page")).toHaveCount(0);
  }
  await page.goto(`/app/customers/${s.members[0]!.id}`);
  await expect(page.getByText('Deep Ana').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('designer parts and message history pages are real history entries (back and forward)', async ({ page, context }) => {
  const s = await seedShop();
  await signIn(context, s.api);
  await page.goto('/app/card/design');
  await page.locator('[data-part="stamps"]').first().click();
  await expect(page).toHaveURL(/\/app\/card\/design\/stamps$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/app\/card\/design$/);
  await page.goForward();
  await expect(page).toHaveURL(/\/app\/card\/design\/stamps$/);
  await page.goto('/app/settings/counter');
  await expect(page.locator('#counter')).toBeInViewport();
});

test('unknown URLs show a proper not-found page', async ({ page, context, request }) => {
  const s = await seedShop();
  await signIn(context, s.api);
  await page.goto('/app/this-does-not-exist');
  await expect(page.getByRole('heading', { name: "We couldn't find that page" })).toBeVisible();
  await expect(page.locator('[data-hp-id="not-found.links.app"]')).toBeVisible();
  await page.goto('/nothing-here-at-all');
  await expect(page.getByRole('heading', { name: "We couldn't find that page" })).toBeVisible();
  // unknown paths get the app shell with HTTP 404 (Static Assets with not_found_handling "none" + the Worker's page
  // fallback, and the embedded build alike); a missing hashed file is a 404, never the HTML shell
  const r = await request.get('/nothing-here-at-all');
  expect(r.status()).toBe(404);
  expect((await request.get('/app/card')).status()).toBe(200);
  const js = await request.get('/assets/does-not-exist.js');
  expect(js.status()).toBe(404);
});
