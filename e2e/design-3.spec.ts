/** Design pass 3: Today's Wallet face link, Messages More disclosure, Numbers custom range, the Challenge chip and the desktop rail. */
import { expect, test } from '@playwright/test';
import { Api, seedShop, signIn } from './v2-seed';

const TT = 'XXXX.DUMMY.TOKEN.XXXX';
const shift = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

test('Today: the card is the Wallet face and one link to Your card (check_today_wallet_preview)', async ({ page, context }) => {
  const s = await seedShop({ customers: [{ name: 'Niamh', visits: 3 }] });
  await signIn(context, s.api);
  // The full Wallet preference must not pull phone chrome into the Today tile.
  await page.addInitScript(() => localStorage.setItem('huhperks.preview-platform', 'google'));
  await page.goto('/app');
  const card = page.locator('[data-hp-id="today.card.open"]');
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute('href', '/app/card');
  await expect(card).toHaveAccessibleName('Open Your card');
  const face = card.locator('.studio-wallet-preview');
  await expect(face).toHaveAttribute('data-device', 'apple');
  await expect(face.locator('.studio-status, .wallet-google-nav')).toHaveCount(0);
  await expect(face.getByRole('img', { name: '3 of 8 stamps' })).toBeVisible();
  await expect(face).toContainText('PREVIEW · NOT SCANNABLE');
  const ticket = page.locator('.arcade-ticket');
  const joinQR = ticket.getByRole('img', { name: 'QR code customers scan to get your card' });
  await expect(joinQR).toBeVisible();
  const layout = await page.evaluate(() => {
    const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
    const shelf = rect('.hp-today-card'), face = rect('.hp-today-card > .studio-wallet-preview');
    const qr = rect('.hp-today-card .studio-scan-paper'), ticket = rect('.arcade-ticket');
    const scan = rect('.arcade-ticket-scan'), cover = rect('.arcade-cover'), join = rect('.arcade-ticket .desk-qr-real');
    return {
      overflow: document.documentElement.scrollWidth - innerWidth,
      faceDrift: Math.abs(face.width - shelf.width),
      qrDrift: Math.abs((qr.left + qr.right - face.left - face.right) / 2),
      joinSquare: Math.abs(join.width - join.height),
      joinSize: join.width,
      spareScanSpace: ticket.height - (scan.height + (innerWidth <= 520 ? cover.height : 0)),
      stacked: scan.top >= cover.bottom - 1,
      narrow: innerWidth <= 520,
    };
  });
  expect(layout.overflow).toBeLessThanOrEqual(1);
  expect(layout.faceDrift).toBeLessThan(2);
  expect(layout.qrDrift).toBeLessThan(2);
  expect(layout.joinSquare).toBeLessThan(2);
  expect(layout.joinSize).toBeGreaterThanOrEqual(140);
  expect(layout.spareScanSpace).toBeLessThan(4);
  if (layout.narrow) expect(layout.stacked).toBe(true);
  // read-only: no buttons or inputs inside the face
  await expect(card.locator('button, input, select, textarea')).toHaveCount(0);
  await card.click();
  await expect(page).toHaveURL(/\/app\/card$/);
});

test('Messages: More starts collapsed with the extra audiences hidden, and keeps the selection (check_merchant_messaging)', async ({ page, context }) => {
  const s = await seedShop({ customers: [{ name: 'Orla', visits: 1 }] });
  await signIn(context, s.api);
  await page.goto('/app/campaigns');
  const more = page.locator('button[data-hp-more]');
  await expect(more).toBeVisible();
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await expect(more).toHaveAttribute('aria-controls', 'hp-more-audiences');
  const extra = page.locator('#hp-more-audiences');
  await expect(extra).toBeHidden();
  await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  await expect(extra).toBeVisible();
  const pick = extra.locator('button').first();
  await pick.click();
  await expect(pick).toHaveAttribute('aria-pressed', 'true');
  await more.click();
  await expect(extra).toBeHidden();
  await more.click();
  await expect(extra.locator('button').first()).toHaveAttribute('aria-pressed', 'true');
});

test('Numbers: the Custom date range applies an inclusive range and refuses an end before the start', async ({ page, context }) => {
  const s = await seedShop({ customers: [{ name: 'Cian', visits: 2 }] });
  await signIn(context, s.api);
  await page.goto('/app/numbers');
  await expect(page.locator('.hp-num-window strong')).not.toHaveText(/^\s*$/);
  const custom = page.locator('button[data-hp-num-date]');
  await custom.click();
  const dialog = page.locator('#hp-num-date-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Custom date range' })).toBeVisible();
  const start = dialog.locator('input[name="start"]'), end = dialog.locator('input[name="end"]');
  const today = (await end.getAttribute('max'))!;
  expect(today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  // end before start: refused, the dialog stays open
  await start.fill(today);
  await end.fill(shift(today, -1));
  await dialog.getByRole('button', { name: 'Apply dates' }).click();
  await expect(dialog.locator('.hp-ops-error')).toHaveText('Choose a start date on or before the end date.');
  await expect(dialog).toBeVisible();
  // a 3-day range ending today: applied, partial, the paid visits match the API
  await start.fill(shift(today, -2));
  await end.fill(today);
  await dialog.getByRole('button', { name: 'Apply dates' }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/app/numbers\\?from=${shift(today, -2)}&to=${today}$`));
  await expect(custom).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.hp-num-window small')).toContainText('Today is partial');
  const api = await s.api.call('GET', `/api/t/${s.tid}/numbers?from=${shift(today, -2)}&to=${today}`);
  expect(api.report.visits).toBe(2);
  await expect(page.locator('.hp-num-trend-total strong')).toHaveText('2');
  const horizons = page.getByRole('group', { name: 'Return window' });
  await expect(horizons.getByRole('button', { name: '30 days' })).toHaveAttribute('aria-pressed', 'true');
  await horizons.getByRole('button', { name: '60 days' }).click();
  await expect(horizons.getByRole('button', { name: '60 days' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: '60-day second visit' })).toBeVisible();
  const reportLink = page.getByRole('link', { name: 'Export CSV' });
  await expect(reportLink).toHaveAttribute('href', new RegExp(`from=${shift(today, -2)}&to=${today}&returnDays=60&format=csv$`));
  const file = await page.request.get((await reportLink.getAttribute('href'))!);
  expect(file.ok()).toBe(true);
  expect(await file.text()).toContain('"Current","60"');
  // a historical range is complete: no partial note
  await page.goto(`/app/numbers?from=${shift(today, -9)}&to=${shift(today, -3)}`);
  await expect(page.locator('.hp-num-window small')).not.toContainText('Today is partial');
  await expect(page.locator('.hp-num-trend-total strong')).toHaveText('0');
});

test('Counter: a Challenge customer shows a "Day n / N" chip, not stamps', async ({ page, context }) => {
  const s = await seedShop({ kind: 'challenge', config: { days: 7, reward: 'A free coffee', countAfterMinutes: 0, restPerWeek: 1, restTotal: 2, closedWeekdays: [], reminderHour: null, layout: 'weeks' } });
  const cust = new Api();
  const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
  await cust.call('POST', `/api/public/join/${s.joinCode}`, { cardToken: token, turnstileToken: TT, details: { firstName: 'Saoirse', consent: true, marketing: true } });
  await signIn(context, s.api);
  await page.goto('/app/stamp');
  const row = page.getByRole('button', { name: /^Saoirse,/ });
  await expect(row).toBeVisible();
  await expect(row.locator('.hp-counter-pill')).toHaveText('Day 0 / 7');
  await expect(row).not.toContainText('stamps');
});

test('Desktop rail: the toggle shows labels and is remembered across reloads', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'desktop', 'the rail is desktop only (phones keep the quick row + More)');
  const s = await seedShop();
  await signIn(context, s.api);
  await page.goto('/app');
  const rail = page.getByTestId('workspace-rail');
  await expect(rail).toBeVisible();
  const toggle = rail.locator('[data-hp-id="nav.rail.toggle"]');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  const narrow = (await rail.boundingBox())!.width;
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(toggle).toHaveAccessibleName('Collapse sidebar');
  expect(await page.evaluate(() => localStorage.getItem('huhperks.sidebar.expanded'))).toBe('1');
  await expect.poll(async () => (await rail.boundingBox())!.width).toBeGreaterThan(narrow + 60);
  await page.reload();
  await expect(rail.locator('[data-hp-id="nav.rail.toggle"]')).toHaveAttribute('aria-expanded', 'true');
  await rail.locator('[data-hp-id="nav.rail.customers"]').click();
  await expect(page).toHaveURL(/\/app\/customers$/);
  await expect(rail.locator('[data-hp-id="nav.rail.customers"]')).toHaveAttribute('aria-current', 'page');
  await expect(rail.locator('[data-hp-id="nav.rail.toggle"]')).toHaveAttribute('aria-expanded', 'true');
  await rail.locator('[data-hp-id="nav.rail.toggle"]').click();
  expect(await page.evaluate(() => localStorage.getItem('huhperks.sidebar.expanded'))).toBe('0');
  await page.reload();
  await expect(rail.locator('[data-hp-id="nav.rail.toggle"]')).toHaveAttribute('aria-expanded', 'false');
});
