/**
 * Hotfix 22 Dec 2026 (counter refresh gap, verified by Ram on staging): a stamp that COMMITTED but answered 503
 * (Cloudflare 1102), followed by a page refresh and a second press, used to add a second stamp. The unresolved press
 * is now kept per shop + customer + action (sessionStorage), so the press after the refresh is the same checkout.
 *
 * 503s are simulated with route interception:
 *   (a) committed: the request reaches the Worker (route.fetch), the browser is answered 503 anyway;
 *   (b) not committed: the browser is answered 503 and the request never reaches the Worker;
 *   (c) a genuinely new visit after the press was resolved gets its own stamp (no blanket cooldown).
 * Each case runs on the counter Stamp page and on the customer page quick-stamp. The wait between stamps is off.
 */
import { expect, test, type Page, type Route } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

const VISITS = /\/api\/t\/[^/]+\/visits$/;
type Mode = 'committed' | 'lost';

/** Answer the NEXT POST /visits with a bare 503 (as Cloudflare's 1102 page does); later ones pass through. */
async function fail503Once(page: Page, mode: Mode) {
  let done = false;
  await page.route(VISITS, async (route: Route) => {
    if (done || route.request().method() !== 'POST') return route.fallback();
    done = true;
    if (mode === 'committed') await route.fetch(); // the Worker commits the stamp ...
    await route.fulfill({ status: 503, contentType: 'text/html', body: '<h1>Error 1102</h1>' }); // ... the browser sees 503
  });
  return () => done;
}

async function stamps(s: Awaited<ReturnType<typeof seedShop>>) {
  const m = await s.api.call('GET', `/api/t/${s.tid}/members/${s.members[0]!.id}`);
  return m.customer.stamps as number;
}

const surfaces = {
  counter: {
    open: async (page: Page, name: string) => {
      await page.goto('/app/stamp');
      await page.getByRole('button', { name: new RegExp(name) }).first().click();
    },
    press: (page: Page) => page.locator('[data-hp-id="counter.stamp.give"]').click(),
    ok: (page: Page) => expect(page.getByRole('status').filter({ hasText: /got a stamp|already saved/i }).first()).toBeVisible(),
  },
  customer: {
    open: async (page: Page, _name: string, id: string) => { await page.goto(`/app/customers/${id}`); },
    press: (page: Page) => page.locator('[data-hp-id="customer-detail.till.give-1"]').click(),
    ok: async (page: Page) => { await expect(page.locator('[data-hp-id="customer-detail.till.give-1"]')).toBeEnabled(); },
  },
} as const;

for (const [where, ui] of Object.entries(surfaces)) {
  test.describe(`${where}: refresh after an unanswered stamp`, () => {
    test(`(a) committed + 503 -> refresh -> press again = exactly one stamp`, async ({ page, context }) => {
      const s = await seedShop({ customers: [{ name: `Refresh A ${where}`, visits: 0 }] });
      await signIn(context, s.api);
      const id = s.members[0]!.id;
      const hit = await fail503Once(page, 'committed');
      await ui.open(page, `Refresh A ${where}`, id);
      await ui.press(page);
      await expect.poll(hit).toBe(true);
      await expect.poll(() => stamps(s)).toBe(1); // the stamp DID commit
      await page.reload();
      await ui.open(page, `Refresh A ${where}`, id);
      if (where === 'counter') await expect(page.getByRole('status').filter({ hasText: /did not get an answer/ })).toBeVisible();
      await ui.press(page);
      await ui.ok(page);
      await page.waitForLoadState('networkidle');
      expect(await stamps(s)).toBe(1);
    });

    test(`(b) not committed + 503 -> refresh -> press again = exactly one stamp`, async ({ page, context }) => {
      const s = await seedShop({ customers: [{ name: `Refresh B ${where}`, visits: 0 }] });
      await signIn(context, s.api);
      const id = s.members[0]!.id;
      const hit = await fail503Once(page, 'lost');
      await ui.open(page, `Refresh B ${where}`, id);
      await ui.press(page);
      await expect.poll(hit).toBe(true);
      expect(await stamps(s)).toBe(0);
      await page.reload();
      await ui.open(page, `Refresh B ${where}`, id);
      await ui.press(page);
      await ui.ok(page);
      await expect.poll(() => stamps(s)).toBe(1);
    });

    test(`(c) after the press is resolved, a new visit gets its own stamp`, async ({ page, context }) => {
      const s = await seedShop({ customers: [{ name: `Refresh C ${where}`, visits: 0 }] });
      await signIn(context, s.api);
      const id = s.members[0]!.id;
      const hit = await fail503Once(page, 'committed');
      await ui.open(page, `Refresh C ${where}`, id);
      await ui.press(page);
      await expect.poll(hit).toBe(true);
      await page.reload();
      await ui.open(page, `Refresh C ${where}`, id);
      await ui.press(page); // resolves the unanswered press (duplicate) and clears it
      await ui.ok(page);
      await expect.poll(() => stamps(s)).toBe(1);
      await page.waitForLoadState('networkidle');
      await page.reload();
      await ui.open(page, `Refresh C ${where}`, id);
      await ui.press(page); // a genuinely new visit
      await ui.ok(page);
      await expect.poll(() => stamps(s)).toBe(2);
    });
  });
}
