import { expect, test } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

for (const layout of ['weeks', 'calendar', 'count', 'ring', 'stamps'] as const) {
  test(`Today Challenge artwork fills the card with a truthful new-member sample: ${layout}`, async ({ page, context }, info) => {
    if (info.project.name === 'iphone') await page.setViewportSize({ width: 320, height: 700 });
    const s = await seedShop({
      kind: 'challenge',
      config: { days: 30, layout, reward: 'One free yoga class', countAfterMinutes: 60, closedWeekdays: [6] },
      design: { pattern: 'halftone', watermark: true },
      customers: [{ name: 'Register Test Customer', visits: 0 }],
    });
    await signIn(context, s.api);
    await page.goto('/app');
    const card = page.getByRole('link', { name: 'Open Your card' });
    const face = card.locator('[data-today-face="challenge"]');
    const art = face.locator('svg.challenge-art');
    await expect(art).toHaveAttribute('data-challenge-layout', layout);
    await expect(art).toHaveAttribute('aria-label', 'Day 0 of 30');
    await expect(face).toContainText('Not started');
    await expect(face).not.toContainText(/counts at|sample scan|Register Test Customer/i);
    await expect(face).toContainText('One free yoga class');
    await expect(face).toContainText('Aoife Murphy');
    await expect(face.locator('.studio-scan')).toHaveCount(0);
    await expect(card).toContainText('Card preview');
    await expect(card.locator('.k-pass-scene, .studio-status, .wallet-google-nav, button')).toHaveCount(0);
    if (layout === 'weeks') await expect(art.locator('[data-weekday]')).toHaveText(['M', 'T', 'W', 'T', 'F', 'S', 'S']);
    const measure = await art.evaluate(el => {
      const area = el.getBoundingClientRect();
      const whole = el.closest('.studio-pass')!.getBoundingClientRect();
      return { relative: area.width / whole.width, ratio: area.height / area.width, overflow: document.documentElement.scrollWidth - innerWidth };
    });
    expect(measure.relative).toBeGreaterThan(.97);
    expect(measure.ratio).toBeGreaterThan(.33);
    expect(measure.ratio).toBeLessThan(.39);
    expect(measure.overflow).toBeLessThanOrEqual(1);
    await card.click();
    await expect(page).toHaveURL(/\/app\/card$/);
  });
}
