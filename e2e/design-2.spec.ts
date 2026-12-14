/** Design pass 2: the card-type setup stepper (P7) and a Challenge check-in at the counter and on the customer card (P11). */
import { expect, test } from '@playwright/test';
import { Api, seedShop, signIn } from './v2-seed';

const TT = 'XXXX.DUMMY.TOKEN.XXXX';
const CH = { days: 7, reward: 'A free coffee', countAfterMinutes: 0, restPerWeek: 1, restTotal: 2, closedWeekdays: [], reminderHour: null, layout: 'weeks' };

test('P7: the Challenge stepper walks its steps by URL, keeps choices in the preview and publishes them', async ({ page, context }) => {
  const s = await seedShop();
  await signIn(context, s.api);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/app/card/setup/challenge/length');
  const root = page.locator('[data-hp-id="card.setup.page"]');
  await expect(root).toHaveAttribute('data-kind', 'challenge');
  await expect(root).toHaveAttribute('data-step', 'length');
  const kicker = page.locator('[data-hp-id="card.setup.kicker"]');
  await expect(kicker).toHaveText(/^Step 1 of \d+$/);
  const total = Number((await kicker.textContent())!.match(/of (\d+)/)![1]);
  expect(total).toBeGreaterThanOrEqual(10);
  await page.locator('[data-hp-id="card.setup.next"]').click();
  await expect(page).toHaveURL(/\/app\/card\/setup\/challenge\/reward$/);
  await expect(kicker).toHaveText(`Step 2 of ${total}`);
  // an unknown step falls back to the first one
  await page.goto('/app/card/setup/challenge/nope');
  await expect(page).toHaveURL(/\/app\/card\/setup\/challenge\/length$/);
  // the layout step: picking a layout is pressed, and the review lists it before publishing
  await page.goto('/app/card/setup/challenge/layout');
  const second = page.locator('[data-hp-id="card.setup.control-layout-layout-2"]');
  await second.click();
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/app/card/setup/challenge/review');
  await expect(page.locator('[data-hp-id="card.setup.review"]')).toBeVisible();
  await expect(page.locator('[data-hp-id="card.setup.practice"]')).toBeVisible();
  const publish = page.locator('[data-hp-id="card.setup.review-publish"]');
  await expect(publish).toBeEnabled();
  await publish.click();
  await expect(publish).toHaveText('Published', { timeout: 15_000 });
  const prog = await s.api.call('GET', `/api/t/${s.tid}/program`);
  const rev = prog.program?.revision ?? prog.revision;
  expect(rev.kind).toBe('challenge');
  expect(rev.config.layout).toBe('calendar');
  expect(errors).toEqual([]);
});

test('P11: a Challenge check-in at the counter shows on the counter and on the customer card', async ({ page, context }) => {
  const s = await seedShop({ kind: 'challenge', config: CH });
  // one customer joins with their own private card link
  const cust = new Api();
  const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
  const j = await cust.call('POST', `/api/public/join/${s.joinCode}`, { cardToken: token, turnstileToken: TT, details: { firstName: 'Maeve', consent: true } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  // before: the customer card says how to begin
  await page.goto(`/card#${token}`);
  const line = page.locator('[data-hp-id="customer-card.challenge.line"]');
  await expect(line).toHaveAttribute('data-status', /^(none|closed)$/);
  await expect(page.locator('[data-hp-id="customer-card.challenge.state"]')).toHaveCount(1);

  // the counter: choose Maeve, check in once; a second tap is not possible today
  await signIn(context, s.api);
  await page.goto('/app/stamp');
  await page.getByRole('button', { name: /^Maeve,/ }).click();
  const state = page.locator('[data-hp-id="counter.challenge.state"]');
  await expect(state).toHaveCount(1);
  const status = await state.getAttribute('data-status');
  test.skip(status === 'closed', 'the seeded shop is closed today');
  const checkin = page.locator('[data-hp-id="counter.challenge.checkin"]');
  await checkin.click();
  await expect(page.getByText('Day 1. The challenge has started.')).toBeVisible();
  await expect(state).toHaveAttribute('data-status', 'active');
  await expect(checkin).toBeDisabled();
  await expect(checkin).toHaveText('Checked in today');

  // the API agrees, and repeating the check-in is idempotent
  const again = await s.api.call('POST', `/api/t/${s.tid}/members/${(await s.api.call('POST', `/api/t/${s.tid}/lookup`, { code: j.card.memberCode })).member.id}/checkin`, {});
  expect(again.outcome).toBe('already');
  expect(again.challenge.done).toBe(1);

  // after: the customer card shows day 1 with today on it
  await page.goto(`/card#${token}`);
  await expect(line).toHaveAttribute('data-status', 'active');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Day 1 of 7.');
  await expect(line).toContainText('Today is on your card.');
  expect(errors).toEqual([]);
});
