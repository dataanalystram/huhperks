import { expect, test, type Locator } from '@playwright/test';
import { seedShop, signIn } from './v2-seed';

async function readable(locator: Locator, threshold = 4.5, pseudo?: string) {
  await expect(locator).toBeVisible();
  expect(await locator.evaluate((node, arg) => {
    const rgba = (str: string) => (str.match(/[\d.]+/g) ?? []).map(Number);
    const lum = (rgb: number[]) => rgb.slice(0, 3).map(n => n / 255).map(n => n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4)
      .reduce((sum, n, i) => sum + n * [.2126, .7152, .0722][i]!, 0);
    const ink = rgba(getComputedStyle(node, arg.pseudo).color);
    let bg = [255, 255, 255];
    let opacity = ink[3] ?? 1;
    for (let el: Element | null = node; el; el = el.parentElement) {
      const css = getComputedStyle(el);
      opacity *= Number(css.opacity);
      const c = rgba(css.backgroundColor);
      if ((c[3] ?? 1) === 1 && c.length >= 3) { bg = c; break; }
    }
    const a = lum(bg);
    const b = lum(ink.map((n, i) => n * opacity + bg[i]! * (1 - opacity)));
    return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
  }, { pseudo }), await locator.textContent() ?? 'text contrast').toBeGreaterThanOrEqual(threshold);
}

for (const [kind, cardColor] of [
  ['stamps', '#111111'], ['challenge', '#111111'], ['spin', '#777777'],
  ['points', '#F6F4EE'], ['levels', '#15243B'], ['prepaid', '#606B79'],
  ['membership', '#D6EB72'], ['visit_pack', '#463728'], ['coupon', '#FFF1E7'],
] as const) {
  test(`customer contrast: ${kind} support panels and branded text`, async ({ page }) => {
    const shop = await seedShop({ kind, design: { cardColor }, customers: [{ name: 'Aoife', visits: 0 }] });
    await page.route('**/api/public/card', async route => {
      const response = await route.fetch();
      const json = await response.json();
      json.card.shopNote = { text: 'Your next visit earns a reward.', at: Date.now() };
      // the rating ask is not shown right after joining (card spec §5): make this member a day old
      json.card.joinedAt = Date.now() - 86_400_000;
      await route.fulfill({ response, json });
    });
    await page.goto('/card#' + shop.members[0]!.token);
    await readable(page.getByRole('heading', { level: 1 }));
    const note = page.getByRole('region', { name: /A note from/ });
    await readable(note.locator('.hp-note-from'));
    await readable(note.getByText('Your next visit earns a reward.'));
    const form = page.getByRole('form', { name: 'How did today go?' });
    await readable(form.getByRole('heading'));
    await readable(form.getByText(/Your stars go straight/));
    await readable(form.getByRole('button', { name: /Send to/ }));
    await readable(form.getByRole('button', { name: '1 star', exact: true }), 3);
    await form.getByRole('button', { name: '3 stars', exact: true }).click();
    await readable(form.getByRole('button', { name: '3 stars', exact: true }), 3);
    const comment = form.getByRole('textbox');
    await readable(comment, 4.5, '::placeholder');
    await comment.fill('Everything was great');
    await readable(comment);
    await readable(form.getByRole('button', { name: /Send to/ }));
    // the Apple line is an iPhone-only note now (card spec §5.3); check it where it shows
    const appleNote = page.getByText(/Apple Wallet is coming soon/);
    if (await appleNote.count()) await readable(appleNote);
    await page.getByText('If you lose this link', { exact: true }).click();
    await readable(page.getByText(/We don't ask who you are/));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
  });
}

test('merchant contrast: Programs, Card colours and Customers', async ({ context, page }) => {
  const shop = await seedShop({ customers: [{ name: 'Aoife', visits: 0 }] });
  await signIn(context, shop.api);
  await page.goto('/app/programs');
  await readable(page.getByRole('group', { name: 'How customers earn stamps' }).getByText('Per visit', { exact: true }));
  await readable(page.locator('[data-hp-id="programs.summary.lines"]').getByText(/8 stamps for/));
  await page.goto('/app/card/design/colours');
  await readable(page.getByRole('heading', { name: 'Lines and watermark' }));
  await page.goto('/app/customers');
  await readable(page.getByRole('region', { name: 'Customer list' }).getByText('Aoife', { exact: true }));
});
