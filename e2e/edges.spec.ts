/**
 * Edge cases on every project: sign in to an EXISTING account at the wizard's save step and keep the draft,
 * copy the join link from Today, staff role limits, a reused invite, two concurrent submits for one checkout,
 * a join retry with the same card token, and measured staff checkout time on /app/stamp (<5 s).
 * Synthetic data only; the wallet is the SIMULATED adapter.
 */
import { expect, test, type Page } from '@playwright/test';
import { resetLocal } from './reset';
import { stubTurnstile, TURNSTILE_TEST_TOKEN } from './turnstile-stub';

/** Owner turns the wait between stamps off on "What they earn" (the wizard's default card has a 4-hour wait). */
async function noWait(page: Page) {
  await page.goto('/app/programs');
  const fewer = page.getByRole('button', { name: 'Fewer: Wait between stamps in hours' });
  while (await fewer.isEnabled()) await fewer.click();
  await page.locator('[data-hp-id="programs.actions.save"]').click();
  await expect(page.getByRole('status').filter({ hasText: /Saved/ }).first()).toBeVisible();
}

test.describe.configure({ timeout: 240_000 });
test.beforeEach(async ({ context }) => {
  resetLocal();
  await stubTurnstile(context);
});

const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const origin = (p: Page) => ({ origin: new URL(p.url()).origin });

test('existing-account sign-in keeps the draft; copy link; staff limits; concurrent submits; checkout timing', async ({ page, browser, context }, info) => {
  const shopName = `Edge Barbers ${uniq()}`;
  const email = `edge-owner-${uniq()}@example.test`;
  const password = 'synthetic-pass-321';
  await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => undefined);

  // Existing account (made through the API, then signed out)
  await page.goto('/privacy');
  expect((await page.request.post('/api/auth/signup', { data: { email, password, turnstileToken: TURNSTILE_TEST_TOKEN }, headers: origin(page) })).status()).toBe(201);
  await page.request.post('/api/auth/logout', { headers: origin(page), data: {} });

  // Draft while signed out: Stamps, Barber, name, goal ... save
  await page.goto('/create');
  await page.getByTestId('tpl-barber').click();
  await expect(page).toHaveURL(/\/create\/kind$/);
  await page.getByRole('button', { name: 'Choose this card' }).click();
  await expect(page).toHaveURL(/\/create\/name$/);
  await page.getByLabel('Business name').fill(shopName);
  await page.getByRole('button', { name: /^Next/ }).click();
  await page.getByRole('button', { name: 'Fill my quiet days' }).click();
  for (let g = 0; g < 8 && !/\/create\/message$/.test(page.url()); g++) await page.getByRole('button', { name: /^(Next|Skip this)/ }).click();
  await page.getByRole('button', { name: /Make my card/ }).click();
  await expect(page).toHaveURL(/\/create\/save$/, { timeout: 15_000 });

  // Back from save keeps every answer (designing -> message), then forward again
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page).toHaveURL(/\/create\/designing$/);
  await page.goto('/create/name');
  await expect(page.getByLabel('Business name')).toHaveValue(shopName);
  await page.goto('/create/save');

  // "I have an account" -> sign in -> the same draft is saved
  await page.getByText('I have an account', { exact: true }).click();
  await page.getByLabel(/^Email/).fill(email);
  await page.getByLabel(/^Password/).fill(password);
  await page.getByRole('button', { name: 'Sign in and continue' }).click();
  await page.getByRole('button', { name: 'Save my card' }).click();
  await expect(page).toHaveURL(/\/app\/card$/); // setup Done lands on the card hub (first setup included)
  await page.goto('/app');
  await expect(page.getByText(`Today at ${shopName}`)).toBeVisible(); // v4 Today greets by time of day and names the shop above
  expect(await page.evaluate(() => localStorage.getItem('huhperks.wizard.v2'))).toBeNull(); // draft cleared once saved

  // v4 Today (arcade): the join link is on the first-shift panel
  await expect(page.getByRole('link', { name: 'Join on your phone' })).toHaveAttribute('href', /\/j\/[A-Z0-9]+$/);

  const me = await (await page.request.get('/api/auth/me')).json();
  const tid = me.shops[0].tenantId as string;
  const prog = await (await page.request.get(`/api/t/${tid}/program`)).json();
  const joinPath = `/j/${prog.program.joinCode}`;

  // Customer on a non-Android browser joins with no details; the web card is the fallback
  const custCtx = await stubTurnstile(await browser.newContext({ viewport: { width: 390, height: 844 } }));
  const cust = await custCtx.newPage();
  await cust.goto(joinPath);
  await cust.getByRole('button', { name: 'Get my card' }).click();
  await expect(cust).toHaveURL(/\/card#/);
  await expect(cust.getByText('Save to simulated wallet (test)').or(cust.getByText(/Google Wallet works on Android/))).toBeVisible();
  const token = new URL(cust.url()).hash.slice(1);
  const code = (await cust.locator('.k-pass').first().innerText()).match(/HP[A-Z0-9]{10}/)![0];
  // A retry with the same card token returns the same card (no silent duplicate)
  const retry = await cust.request.post(`/api/public/join/${prog.program.joinCode}`, { data: { cardToken: token, turnstileToken: TURNSTILE_TEST_TOKEN, details: {} }, headers: origin(cust) });
  expect(retry.status()).toBe(200);
  expect((await retry.json()).card.memberCode).toBe(code);
  // Details without the consent tick are refused or ignored, never kept
  const noConsent = await cust.request.post(`/api/public/join/${prog.program.joinCode}`, { data: { cardToken: `${token.slice(0, -4)}ZZZZ`, turnstileToken: TURNSTILE_TEST_TOKEN, details: { firstName: 'Secret' } }, headers: origin(cust) });
  expect([200, 201, 400]).toContain(noConsent.status());
  const found = await (await page.request.get(`/api/t/${tid}/members?q=Secret`)).json();
  expect(found.members ?? []).toHaveLength(0);

  // Staff joins via an invite (API), then tries owner-only things
  const inv = await (await page.request.post(`/api/t/${tid}/invites`, { data: { label: 'Edge chair' }, headers: origin(page) })).json();
  const inviteToken = new URL(inv.inviteUrl).hash.slice(1);
  const staffCtx = await stubTurnstile(await browser.newContext({ viewport: page.viewportSize() ?? undefined }));
  const staff = await staffCtx.newPage();
  await staff.goto('/privacy');
  const acc = await staff.request.post(`/api/auth/invite/${inviteToken}/accept`, { data: { displayName: 'Niamh', email: `edge-staff-${uniq()}@example.test`, password: 'synthetic-pass-654' }, headers: origin(staff) });
  expect(acc.ok()).toBeTruthy();
  for (const [m, path] of [['GET', 'dashboard'], ['GET', 'export'], ['GET', 'audit'], ['GET', 'staff'], ['POST', 'invites'], ['POST', 'wallet/retry'], ['PUT', 'program']] as const) {
    const r = m === 'GET' ? await staff.request.get(`/api/t/${tid}/${path}`) : m === 'PUT' ? await staff.request.put(`/api/t/${tid}/${path}`, { data: {}, headers: origin(staff) }) : await staff.request.post(`/api/t/${tid}/${path}`, { data: {}, headers: origin(staff) });
    expect([403, 404], `${m} ${path}`).toContain(r.status());
  }
  // A reused invite link is refused
  const reuse = await staff.request.post(`/api/auth/invite/${inviteToken}/accept`, { data: { displayName: 'X', email: `edge-x-${uniq()}@example.test`, password: 'synthetic-pass-654' }, headers: origin(staff) });
  expect(reuse.ok()).toBeFalsy();

  // Two concurrent submits for the same checkout -> exactly one stamp
  const member = (await (await staff.request.post(`/api/t/${tid}/lookup`, { data: { code }, headers: origin(staff) })).json()).member;
  expect(member.stamps, 'the join page welcome stamp (on by default) is on the new card').toBe(1);
  const ref = `edge-race-${uniq()}`;
  const rs = await Promise.all([1, 2].map((i) => staff.request.post(`/api/t/${tid}/visits`, { data: { memberId: member.id, checkoutRef: ref }, headers: { ...origin(staff), 'idempotency-key': `${ref}-${i}` } })));
  expect(rs.map((r) => r.status()).sort()).toEqual([200, 201]);
  const after = (await (await staff.request.post(`/api/t/${tid}/lookup`, { data: { code }, headers: origin(staff) })).json()).member;
  expect(after.stamps).toBe(member.stamps + 1);

  await noWait(page);
  // Measured checkout on /app/stamp: type code -> find -> give a stamp -> confirmed
  await staff.goto('/app/stamp');
  const times: number[] = [];
  for (let i = 0; i < 3; i++) {
    const t0 = Date.now();
    const scan = staff.getByRole('button', { name: /^Scan (a|the next) card/ });
    await expect(scan.or(staff.getByLabel('Card code'))).toBeVisible();
    if (await scan.isVisible()) await scan.click(); // after the first try the typed-code form stays open
    await staff.getByLabel('Card code').fill(code);
    await staff.getByRole('button', { name: 'Find', exact: true }).click();
    await staff.getByRole('button', { name: 'Give a stamp' }).click();
    await expect(staff.getByRole('status').filter({ hasText: /got a stamp[.!]$|is now a regular[.!]$/ })).toBeVisible();
    times.push(Date.now() - t0);
    await staff.getByRole('button', { name: 'Done with this card' }).click();
  }
  const median = times.sort((a, b) => a - b)[1]!;
  console.log(`[checkout-timing] ${info.project.name}: ${times.join(', ')} ms (median ${median} ms)`);
  test.info().annotations.push({ type: 'checkout-ms', description: times.join(',') });
  expect(median).toBeLessThan(5000);

  await custCtx.close();
  await staffCtx.close();
});
