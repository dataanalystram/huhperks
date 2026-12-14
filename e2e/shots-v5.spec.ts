/**
 * v5 screenshots of the new screens (synthetic data). Runs only with SHOTS_DIR set:
 *   SHOTS_DIR=/abs/dir npx playwright test e2e/shots-v5.spec.ts --project=desktop --project=iphone
 * Writes <dir>/<width>-<name>.png (desktop = 1280, iphone = 390). Not part of the normal suite.
 */
import { expect, test } from '@playwright/test';
import { stubTurnstile } from './turnstile-stub';
import { seedShop, signIn } from './v2-seed';

const DIR = process.env.SHOTS_DIR;
test.skip(!DIR, 'set SHOTS_DIR to take screenshots');
test.describe.configure({ timeout: 180_000 });
test.beforeEach(async ({ context }) => stubTurnstile(context));

test('v5 screens', async ({ page, context }, info) => {
  const w = info.project.name === 'desktop' ? 1280 : 390;
  const shot = async (name: string, section?: string) => {
    await expect(page.locator('main#main')).not.toHaveAttribute('aria-busy', 'true');
    await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => undefined);
    // scroll the section below the sticky workspace nav, so its heading is not hidden under it
    if (section) await page.locator(`#${section}`).evaluate((el) => { el.scrollIntoView({ block: 'start' }); const h = document.querySelector('[data-testid="workspace-nav"]')?.getBoundingClientRect().height ?? 0; window.scrollBy(0, -(h + 16)); });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${DIR}/${w}-${name}.png`, fullPage: !section });
  };
  const s = await seedShop({ customers: [{ name: 'Aoife', visits: 3 }, { name: 'Niamh', visits: 0 }] });
  await signIn(context, s.api);
  await page.goto('/app/settings/counter');
  await shot('settings-counter', 'counter');
  await page.goto('/app/settings/photos');
  await shot('settings-photos', 'photos');
  await page.goto('/app/settings/close');
  await shot('settings-close', 'close');
  await page.goto('/app/settings');
  await shot('settings-full');
  await page.goto('/app/account');
  await shot('account');
  await page.goto('/app/messages');
  await shot('messages');
  await page.locator('[data-hp-section="service-notice"] input[type=checkbox]').check();
  await shot('messages-service-notice');
  await page.goto('/app/card/design/stamps');
  await shot('designer-stamps-part');
  // counter: cooldown notice and "Stamp again"
  await s.api.call('PUT', `/api/t/${s.tid}/settings/counter`, { value: { cooldownMinutes: 30 } });
  await page.goto('/app/stamp');
  await page.getByRole('button', { name: /Niamh/ }).first().click(); // no recent visit, so the first stamp counts
  await page.locator('[data-hp-id="counter.stamp.give"]').click();
  await expect(page.getByRole('status').filter({ hasText: /got a stamp/ })).toBeVisible();
  await page.locator('[data-hp-id="counter.stamp.give"]').click();
  await expect(page.getByRole('status').filter({ hasText: /between stamps/ })).toBeVisible();
  await shot('counter-cooldown');
  await page.goto('/app/no-such-page');
  await shot('app-404');
  await page.goto('/nothing-here-at-all');
  await shot('public-404');
});
