// Website buttons on /app/join-page (card spec §4.3): every style draws the shop's real current card, never the
// prototype's practice brand (navy #17263d, lime #b7ef20, "x/12 stamps"). "Your card" is the hub's own pass
// (owner decision 2026-12-19: it must look like /app/card), drawn by the editor and written out as self-contained
// inline-styled HTML: no class, no script, no sample QR, no sample person.
import { expect, test, type Page } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

const STYLES = ['card', 'button', 'outline', 'banner', 'corner'] as const;
const rgb = (hex: string) => `rgb(${hex.slice(1).match(/../g)!.map((x) => parseInt(x, 16)).join(', ')})`;

async function widget(page: Page, key: (typeof STYLES)[number]) {
  await page.locator(`[data-join-widget="${key}"]`).click();
  // card-section (join): the button sits on a sample site in a sandboxed iframe (no scripts, no same-origin)
  const frame = page.locator('[data-hp-id="join-page.widgets.preview-frame"]');
  await expect(frame).toHaveAttribute('sandbox', /^(?!.*allow-same-origin)(?!.*allow-scripts).*/);
  const a = page.frameLocator('[data-hp-id="join-page.widgets.preview-frame"]').locator('main > a');
  await expect(a).toBeVisible();
  return a;
}

test('website buttons use the card colours and its real picture (stamps)', async ({ page, context }) => {
  const s = await seedShop({ design: { cardColor: '#7A1F3D', stampColor: '#F2C14E', symbol: 'cup' } });
  await signIn(context, s.api);
  await page.goto('/app/join-page');
  for (const key of STYLES) {
    const a = await widget(page, key);
    const html = await page.locator('[data-join-snippet]').inputValue();
    expect(html, key).not.toMatch(/#17263d|#b7ef20|#c5f747|#192840/i);
    expect(html, key).toMatch(/href="[^"]+\/j\/[A-Z0-9]+\?src=website"/);
    expect(html, key).not.toMatch(/<script|\/card#/i);
    // "Your card": the pass (the snapshot root) is in the card colour; the other styles colour the link itself
    const bg = await (key === 'card' ? a.locator(':scope > span > span').first() : a).evaluate((el) => getComputedStyle(el).backgroundColor);
    if (key === 'outline') expect(await a.evaluate((el) => getComputedStyle(el).borderTopColor)).toBe(rgb('#7A1F3D'));
    else expect(bg, key).toBe(rgb(key === 'button' ? '#F2C14E' : '#7A1F3D'));
  }
  const a = await widget(page, 'card');
  // the hub's Stamps pass: header, balance and the ported stamp strip, "You" as the member
  await expect(a).toContainText('E2E Milk Bar');
  await expect(a).toContainText(/STAMPS/i);
  await expect(a).toContainText(/\d+\s*\/\s*8/);
  await expect(a).toContainText('You');
  await expect(a).toContainText('Get your card');
  const html = await page.locator('[data-join-snippet]').inputValue();
  expect(html).not.toMatch(/\sclass=|\son\w+=|<script|<style|<foreignObject|javascript:|HP-SAMPLE|NOT SCANNABLE|Aoife/i);
  // it matches the hub: drawn at the width of /app/card's Apple card (and shrinks on a narrower website column)
  const passWidth = Number(/width:min\(100%,([\d.]+)px\)/.exec(html)?.[1]);
  await page.goto('/app/card');
  await page.locator('[data-hp-id="card.hub.preview-apple"]').click();
  const hubWidth = await page.locator('.card-hub-preview .studio-phone').first().evaluate((el) => (el as HTMLElement).offsetWidth);
  if ((page.viewportSize()?.width ?? 1280) >= 900) expect(Math.abs(passWidth - hubWidth) / hubWidth).toBeLessThan(0.03); // the hub may fit its column a few px narrower
});

test('a Challenge card is the hub challenge pass (day 12 of 30), not stamps', async ({ page, context }) => {
  const s = await seedShop({ kind: 'challenge', config: { days: 30, reward: 'A free coffee', layout: 'count' }, design: { cardColor: '#17301F', stampColor: '#C6F135' } });
  await signIn(context, s.api);
  await page.goto('/app/join-page');
  const a = await widget(page, 'card');
  await expect(a).toContainText(/12\s*\/\s*30/);
  await expect(a).toContainText('30-DAY CHALLENGE', { ignoreCase: true });
  await expect(a).not.toContainText(/\d+\/\d+ stamps/);
  const art = a.locator('[data-challenge-layout]');
  await expect(art).toHaveAttribute('data-challenge-layout', 'count');
  await expect(art).toContainText('Day 12');
  await expect(art).toContainText('DAY 30');
  await expect(art.locator('[data-day]')).toHaveCount(30);
  const html = await page.locator('[data-join-snippet]').inputValue();
  expect(html).toContain('data-challenge-layout="count"');
  expect(html).not.toMatch(/<script|checkout QR|\/card#/i);
  const banner = await widget(page, 'banner');
  await expect(banner).toContainText('A free coffee after 30 days');
});
