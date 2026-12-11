/**
 * Edge cases on desktop + phones: sign in to an EXISTING account mid-draft and get the draft back, copy the join
 * link, staff role limits, two concurrent submits for one checkout, and measured staff checkout time (<5 s).
 * Synthetic data only; the wallet is the SIMULATED adapter.
 */
import { expect, test, type Page } from '@playwright/test';
import { resetLocal } from './reset';
import { stubTurnstile, TURNSTILE_TEST_TOKEN } from './turnstile-stub';

test.describe.configure({ timeout: 240_000 });
test.beforeEach(async ({ context }) => {
  resetLocal();
  await stubTurnstile(context);
});

const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const origin = (p: Page) => ({ origin: new URL(p.url()).origin });

test('existing-account sign-in resumes the draft; copy link; staff limits; concurrent submits; checkout timing', async ({ page, browser, context }, info) => {
  const shopName = `Edge Barbers ${uniq()}`;
  const email = `edge-owner-${uniq()}@example.test`;
  const password = 'synthetic-pass-321';
  await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => undefined);

  // Existing account (made through the API, then signed out)
  await page.goto('/');
  expect((await page.request.post('/api/auth/signup', { data: { email, password, turnstileToken: TURNSTILE_TEST_TOKEN }, headers: origin(page) })).status()).toBe(201);
  await page.request.post('/api/auth/logout', { headers: origin(page), data: {} });

  // Draft while signed out, then "I have an account" -> the same draft is saved
  await page.goto('/create');
  await page.getByRole('radio', { name: /Barber/ }).click();
  await page.getByRole('button', { name: 'Next: Brand' }).click();
  await page.getByLabel('Shop name').fill(shopName);
  await page.getByRole('button', { name: 'Next: Reward' }).click();
  await page.getByLabel('Paid visits to earn the reward').fill('6');
  await page.getByRole('button', { name: 'Next: Save & launch' }).click();
  await page.getByText('I have an account', { exact: true }).click();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in and continue' }).click();
  await page.getByRole('button', { name: 'Save my card' }).click();
  await expect(page.getByRole('heading', { name: 'Launch checklist' })).toBeVisible();
  await expect(page.getByText(shopName).first()).toBeVisible();
  await expect(page.getByText(/after 6 paid visits/)).toBeVisible();

  // Copy join link (clipboard granted); the button says so, or the honest fallback appears
  await page.getByRole('button', { name: 'Copy link' }).click();
  await expect(page.getByRole('button', { name: 'Copied' }).or(page.getByText(/Copy is blocked/))).toBeVisible();
  const joinPath = new URL((await page.locator('code.hp-mono').first().textContent())!.trim()).pathname;

  const me = await (await page.request.get('/api/auth/me')).json();
  const tid = me.shops[0].tenantId as string;

  // Customer joins on a non-Android browser: web card is the fallback, code shown
  const custCtx = await stubTurnstile(await browser.newContext({ viewport: { width: 390, height: 844 } }));
  const cust = await custCtx.newPage();
  await cust.goto(joinPath);
  await cust.getByRole('button', { name: `Get my ${shopName} card` }).click();
  await expect(cust).toHaveURL(/\/card#/);
  const code = (await cust.locator('.hp-webcard-code .hp-mono').textContent())!.replace(/\s/g, '');

  // Staff joins via an invite (API), then tries owner-only things
  const inv = await (await page.request.post(`/api/t/${tid}/invites`, { data: { label: 'Edge chair' }, headers: origin(page) })).json();
  const token = new URL(inv.inviteUrl).hash.slice(1);
  const staffCtx = await stubTurnstile(await browser.newContext({ viewport: page.viewportSize() ?? undefined }));
  const staff = await staffCtx.newPage();
  await staff.goto('/');
  const acc = await staff.request.post(`/api/auth/invite/${token}/accept`, { data: { displayName: 'Niamh', email: `edge-staff-${uniq()}@example.test`, password: 'synthetic-pass-654' }, headers: origin(staff) });
  expect(acc.ok()).toBeTruthy();
  for (const [m, path] of [['GET', 'dashboard'], ['GET', 'export'], ['GET', 'audit'], ['GET', 'staff'], ['POST', 'invites'], ['POST', 'wallet/retry']] as const) {
    const r = m === 'GET' ? await staff.request.get(`/api/t/${tid}/${path}`) : await staff.request.post(`/api/t/${tid}/${path}`, { data: {}, headers: origin(staff) });
    expect([403, 404], `${m} ${path}`).toContain(r.status());
  }
  // A reused invite link is refused
  const reuse = await staff.request.post(`/api/auth/invite/${token}/accept`, { data: { displayName: 'X', email: `edge-x-${uniq()}@example.test`, password: 'synthetic-pass-654' }, headers: origin(staff) });
  expect(reuse.ok()).toBeFalsy();

  // Two concurrent submits for the same checkout -> exactly one stamp
  const member = (await (await staff.request.post(`/api/t/${tid}/lookup`, { data: { code }, headers: origin(staff) })).json()).member;
  const ref = `edge-race-${uniq()}`;
  const rs = await Promise.all([1, 2].map((i) => staff.request.post(`/api/t/${tid}/visits`, { data: { memberId: member.id, checkoutRef: ref }, headers: { ...origin(staff), 'idempotency-key': `${ref}-${i}` } })));
  expect(rs.map((r) => r.status()).sort()).toEqual([200, 201]);
  const after = (await (await staff.request.post(`/api/t/${tid}/lookup`, { data: { code }, headers: origin(staff) })).json()).member;
  expect(after.stamps).toBe(1);

  // Measured checkout: type code -> confirm -> recorded (what trained staff do with manual entry)
  await staff.goto('/staff');
  const times: number[] = [];
  for (let i = 0; i < 3; i++) {
    const t0 = Date.now();
    await staff.getByLabel('Or type the card code').fill(code);
    await staff.getByRole('button', { name: 'Find card' }).click();
    await staff.getByRole('button', { name: /Confirm paid visit/ }).click();
    await expect(staff.getByRole('heading', { name: 'Paid visit recorded.' })).toBeVisible();
    times.push(Date.now() - t0);
    await staff.getByRole('button', { name: 'Next customer' }).click();
  }
  const median = times.sort((a, b) => a - b)[1];
  console.log(`[checkout-timing] ${info.project.name}: ${times.join(', ')} ms (median ${median} ms)`);
  test.info().annotations.push({ type: 'checkout-ms', description: times.join(',') });
  expect(median).toBeLessThan(5000);

  await custCtx.close();
  await staffCtx.close();
});
