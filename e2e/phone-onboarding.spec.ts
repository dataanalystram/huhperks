// v3.2 (Ram, 12 Dec): onboarding on phones. Template gallery taps and scrolls, every step has Save & exit, the draft
// survives leaving, and nothing overflows sideways.
import { expect, test } from '@playwright/test';

const shots = process.env.SHOTS_DIR;
const noSideScroll = async (page: import('@playwright/test').Page) => {
  const [sw, w] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(sw, 'no horizontal overflow').toBeLessThanOrEqual(w);
};
// tap on touch projects (Pixel 7, iPhone 14), click on desktop (no touch support there)
const press = (l: import('@playwright/test').Locator) => (test.info().project.use.hasTouch ? l.tap() : l.click());

test('template gallery: scroll, filter, tap a template; Save & exit keeps the draft', async ({ page }, info) => {
  await page.goto('/create');
  await page.evaluate(() => localStorage.removeItem('huhperks.wizard.v2'));
  await page.reload();
  await expect(page.getByRole('heading', { name: /What kind of shop is it/ })).toBeVisible();
  await noSideScroll(page);
  if (shots) await page.screenshot({ path: `${shots}/${info.project.name}-wiz-templates.png`, fullPage: true });
  // the last template is reachable by scrolling the page (no fixed-height trap)
  const last = page.getByTestId('tpl-other');
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
  // design-3: exactly Ram's 11 templates, in his order, Start from scratch last
  await expect(page.locator('[data-template]')).toHaveCount(11);
  expect(await page.locator('[data-template]').evaluateAll((els) => els.map((e) => e.getAttribute('data-template')))).toEqual(['barber', 'cafe', 'beauty', 'bakery', 'fitness', 'pet', 'restaurant', 'retail', 'florist', 'auto', 'custom']);
  await press(page.getByTestId('tpl-pet'));
  await expect(page).toHaveURL(/\/create\/kind$/);
  await noSideScroll(page);
  const cta = page.getByRole('button', { name: 'Choose this card' });
  await cta.scrollIntoViewIfNeeded();
  if (shots) await page.screenshot({ path: `${shots}/${info.project.name}-wiz-kind.png` });
  await press(cta);
  await expect(page).toHaveURL(/\/create\/name$/);
  await page.getByLabel('Business name').fill('Waggy Tails Phone');
  await expect(page.getByRole('button', { name: /^Next/ })).toBeInViewport();
  if (shots) await page.screenshot({ path: `${shots}/${info.project.name}-wiz-name.png` });
  await page.waitForTimeout(300); // debounced draft write
  await press(page.getByRole('button', { name: /Save and go to the home page/ }));
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/create/name');
  await expect(page.getByLabel('Business name')).toHaveValue('Waggy Tails Phone');
  await press(page.getByRole('button', { name: /^Next/ }));
  await expect(page).toHaveURL(/\/create\/goal$/);
  await expect(page.getByRole('button', { name: /Save and go to/ })).toBeVisible();
  await noSideScroll(page);
});
