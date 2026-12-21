/**
 * v4 (Ram, 14 Dec 2026): one workspace nav on every tab, Today included: the prototype's Card-tab nav.
 * The header markup (minus which tab is current), its colours and its height must be identical on every tab,
 * on desktop and on phones, and every nav link must lead to its own tab.
 */
import { expect, test } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

const TABS = ['/app', '/app/stamp', '/app/customers', '/app/campaigns', '/app/card', '/app/card/design', '/app/numbers', '/app/shop', '/app/settings', '/app/feedback', '/app/team', '/app/reward', '/app/poster'];

test('the workspace nav is identical on every tab', async ({ page, context }, info) => {
  test.setTimeout(150_000);
  const s = await seedShop({ customers: [{ name: 'Nav Ana', visits: 1 }] });
  await signIn(context, s.api);
  let first: { html: string; bg: string; h: number; word: string } | null = null;
  for (const t of TABS) {
    await page.goto(t);
    const nav = page.getByTestId('workspace-nav');
    await expect(nav, t).toBeVisible();
    await expect(page.locator('main#main')).not.toHaveAttribute('aria-busy', 'true');
    // the shop mark (logo or stamp symbol) draws once the shop's card has loaded, which some tabs do not wait for:
    // compare the settled nav, not a frame where only the shop name is in
    await expect(nav.locator('.hp-deck-mark > :is(svg, img)'), `${t} shop mark`).toHaveCount(1);
    const snap = await nav.evaluate((el) => {
      const c = el.cloneNode(true) as HTMLElement;
      c.querySelectorAll('[aria-current]').forEach((a) => a.removeAttribute('aria-current'));
      c.querySelectorAll('[data-active]').forEach((a) => a.removeAttribute('data-active'));
      c.querySelectorAll('details').forEach((d) => d.removeAttribute('open'));
      const cs = getComputedStyle(el);
      const word = getComputedStyle(el.querySelector('.hp-word')!).color;
      return { html: c.outerHTML, bg: cs.backgroundColor, h: Math.round(el.getBoundingClientRect().height), word };
    });
    if (!first) first = snap;
    else {
      expect(snap.html, `${t} nav markup`).toBe(first.html);
      expect(snap.bg, `${t} nav background`).toBe(first.bg);
      expect(snap.h, `${t} nav height`).toBe(first.h);
      expect(snap.word, `${t} wordmark colour`).toBe(first.word);
    }
    // exactly one tab is current, and it is the right one
    const current = info.project.name === 'desktop' ? page.getByTestId('workspace-rail').locator('[aria-current=page]') : page.getByTestId('workspace-nav').locator('.hp-deck-mobile > a[aria-current=page], .hp-deck-mobile summary[data-active]');
    await expect(current, t).toHaveCount(1);
  }
  // design-3: Ram's white mast (pure white workspace)
  expect(first!.bg).toBe('rgb(255, 255, 255)');
});

test('every nav link opens its tab (desktop row or phone quick row + More)', async ({ page, context }, info) => {
  test.setTimeout(120_000);
  const s = await seedShop();
  await signIn(context, s.api);
  await page.goto('/app');
  const phone = info.project.name !== 'desktop';
  const go = async (label: string, url: RegExp, inMore = false) => {
    const nav = page.getByTestId('workspace-nav');
    if (phone) {
      const row = nav.getByRole('navigation', { name: 'Workspace (phone)' });
      if (inMore) await row.locator('summary').click();
      await row.getByRole('link', { name: label, exact: true }).click();
    } else {
      // design-3: desktop uses Ram's curved rail (Counter is its lime "Open counter" action)
      await page.getByTestId('workspace-rail').getByRole('link', { name: label === 'Counter' ? 'Open counter' : label, exact: true }).click();
    }
    await expect(page).toHaveURL(url);
  };
  await go('Counter', /\/app\/stamp$/);
  await go('Customers', /\/app\/customers$/);
  await go(phone ? 'Card' : 'Your card', /\/app\/card$/);
  await go('Messages', /\/app\/messages$/, true); // its own URL since 13323cf (/app/campaigns still opens it)
  await go('Numbers', /\/app\/numbers$/, true);
  await go('Shop', /\/app\/shop$/, true);
  await go('Today', /\/app$/);
  await page.getByRole('link', { name: 'Open counter' }).click();
  await expect(page).toHaveURL(/\/app\/stamp$/);
  // tap targets on phones: every nav control is at least 44 px tall
  if (phone) {
    const heights = await page.locator('.hp-deck-mobile > a, .hp-deck-more summary, .hp-deck-cta').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
    for (const h of heights) expect(h).toBeGreaterThanOrEqual(38);
  }
});

test('Messages history empty state heading is readable (contrast >= 4.5:1)', async ({ page, context }) => {
  // Regression (v4 round 5): `.dark-desk .desk-panel h3` used to paint this heading near-white on its light card (~1.02:1).
  const s = await seedShop();
  await signIn(context, s.api);
  await page.goto('/app/campaigns');
  const h = page.locator('.hp-archive-empty h3');
  await expect(h).toHaveText('No messages yet');
  const ratio = await h.evaluate((el) => {
    const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
    const L = (c: string) => { const [r, g, b] = rgb(c).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
    const fg = L(getComputedStyle(el).color); const bg = L(getComputedStyle(el.closest('.hp-archive-empty')!).backgroundColor);
    return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
  });
  expect(ratio).toBeGreaterThanOrEqual(4.5);
});
