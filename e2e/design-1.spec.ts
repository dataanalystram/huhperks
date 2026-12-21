/** Design pass 1: full-bleed studio pages (P1), one card picture on every screen (P2–P5), the poster studio (P6). */
import { expect, test, type Page } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

/** The ported prototype stamp band (renderStampArt) in a scope: its label, backdrop and each slot's state and fill. */
async function bandOf(page: Page, scope: string): Promise<{ label: string; bg: string; slots: string[] }> {
  const el = page.locator(`${scope} svg.stamp-panel`).first();
  await expect(el).toBeVisible();
  return el.evaluate((n) => ({
    label: n.getAttribute('aria-label') ?? '',
    bg: n.querySelector(':scope > rect')?.getAttribute('fill') ?? '',
    slots: [...n.querySelectorAll(':scope > g[data-slot]')].map((g) => `${g.getAttribute('data-slot')} ${g.getAttribute('data-state')} ${g.querySelector('circle')?.getAttribute('fill')} ${g.querySelector('text')?.textContent ?? ''}`),
  }));
}

test('P1: the card designer, card hub, shop and poster run full width; the preview clears the sticky nav', async ({ page, context }, info) => {
  const s = await seedShop();
  await signIn(context, s.api);
  await page.goto('/app/card/design');
  // design-3: the studio runs edge to edge in the column beside the workspace rail
  const main = await page.locator('main#main').boundingBox();
  const bento = await page.locator('.card-editor-bento').boundingBox();
  expect(bento!.width).toBeGreaterThanOrEqual(main!.width * 0.98);
  await expect(page.locator('.k-app')).toHaveAttribute('data-layout', 'bleed');
  const top = await page.locator('.k-app').evaluate((n) => getComputedStyle(n).getPropertyValue('--k-sticky-top'));
  const head = await page.locator('.hp-deck').boundingBox();
  expect(top).toBe(`${Math.round(head!.height)}px`);
  if (info.project.name === 'desktop') {
    for (const wallet of ['google', 'apple'] as const) {
      await page.locator(`[data-card-preview="${wallet}"]`).click();
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.mouse.move(950, 450); // Scroll settings, not the Wallet's own viewport.
      await page.mouse.wheel(0, 600);
      await expect.poll(async () => {
        const prev = await page.locator('#card-editor-live-preview').boundingBox();
        const nav = await page.locator('.hp-deck').boundingBox();
        return prev!.y - (nav!.y + nav!.height);
      }).toBeGreaterThanOrEqual(-1);
    }
  }
  for (const path of ['/app/card', '/app/shop', '/app/poster']) {
    await page.goto(path);
    await expect(page.locator('.k-app')).toHaveAttribute('data-layout', 'bleed');
  }
  await page.goto('/app/customers');
  await expect(page.locator('.k-app')).toHaveAttribute('data-layout', 'boxed');
});

test('P2–P4: the Card tab and the designer show the same card picture at the same sample balance; Today shows the card with a real customer\'s progress', async ({ page, context }) => {
  // design-3: Today, the hub and both designer faces are the PORTED prototype studio (StudioFrame), so each draws the
  // prototype's stamp band (svg.stamp-panel, renderStampArt), not <CardScene>. Same design + balance -> same band.
  const s = await seedShop({ design: { stampStyle: 'seal', watermark: true } });
  await signIn(context, s.api);
  await page.goto('/app');
  const today = await bandOf(page, '.arcade-card-shelf');
  await page.goto('/app/card');
  const hub = await bandOf(page, '.card-hub-preview');
  await page.goto('/app/card/design');
  const google = await bandOf(page, '#studio-frame');
  await page.locator('[data-card-preview="apple"]').click();
  const apple = await bandOf(page, '#studio-frame');
  expect(google).toEqual(hub);
  expect(apple).toEqual(hub);
  expect(hub.label).toBe('3 of 8 stamps');
  // design-3 (Ram's deskTodayCard): Today draws the same band, at the most recent customer's balance or a sample member at 0
  expect(today.label).toBe('0 of 8 stamps');
  expect(today.slots.map((x) => x.split(' ')[1])).toEqual(hub.slots.map((_, i) => (i === 7 ? 'reward' : 'empty')));
  expect(today.bg).toBe(hub.bg);
});

test('P6: Arcade is the default poster, the table tent shows both faces, and choices are saved', async ({ page, context }) => {
  const s = await seedShop();
  await signIn(context, s.api);
  await page.goto('/app/poster');
  await expect(page.locator('[data-hp-id="poster.style.arcade"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.hp-poster-sheet[data-style="arcade"] .counter-arcade-drawing')).toHaveCount(1);
  await page.locator('[data-hp-id="poster.format.tent"]').click();
  await expect(page.locator('[data-hp-id="poster.preview.back"]')).toBeVisible();
  await expect(page.locator('[data-hp-id="poster.preview.front"]')).toBeVisible();
  await page.locator('[data-hp-id="poster.style.bold"]').click();
  await page.locator('[data-hp-id="poster.tools.headline"]').fill('Collect stamps here');
  await expect(page.locator('[data-poster-feedback]')).toHaveText('Saved for next time.', { timeout: 10_000 });
  await page.reload();
  await expect(page.locator('[data-hp-id="poster.format.tent"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-hp-id="poster.style.bold"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-hp-id="poster.tools.headline"]')).toHaveValue('Collect stamps here');
  await expect(page.locator('[data-hp-id="poster.preview.front"] h2')).toHaveText('Collect stamps here');
  const st = await s.api.call('GET', `/api/t/${s.tid}/settings`);
  expect(st.settings.poster).toMatchObject({ format: 'tent', style: 'bold', headline: 'Collect stamps here', line: '' });
});
