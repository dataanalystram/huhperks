/**
 * End-to-end click-through on desktop (1280x800) and phone (Pixel 7). Synthetic data only.
 * Covers: template switch, draft refresh, sign-in-on-save + draft restore, launch checklist, counter QR,
 * customer join (retry-safe), simulated wallet save, staff invite, camera denied -> manual code,
 * confirm visit, undo, redeem once + second-redemption denial, provider failure/recovery,
 * cross-shop denial, export, customer delete. Wallet here is the SIMULATED adapter — not Google.
 */
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { resetLocal } from './reset';
import { stubTurnstile, TURNSTILE_TEST_TOKEN } from './turnstile-stub';

const SHOTS = process.env.SHOTS === '1';
const dlg = (p: Page) => p.locator('[role=dialog],[role=alertdialog]');
const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

async function shot(page: Page, name: string, projectName: string) {
  await page.screenshot({ path: `test-results/shots/${projectName}-${name}.png`, fullPage: true });
  if (SHOTS && projectName === 'phone') {
    // Landing-page product shots: same screens, minus the test-site ribbon (the product itself always shows it).
    const tag = await page.addStyleTag({ content: '.hp-env{display:none!important}' });
    await page.screenshot({ path: `public/shots/${name}.png`, fullPage: false, animations: 'disabled' });
    await tag.evaluate((n) => (n as Element).remove());
  }
}

async function newCtx(browser: Browser, mobile: boolean): Promise<BrowserContext> {
  return stubTurnstile(await browser.newContext(
    mobile
      ? { viewport: { width: 412, height: 839 }, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36' }
      : { viewport: { width: 1280, height: 800 } },
  ));
}

test.describe.configure({ timeout: 240_000 });
test.beforeEach(async ({ context }) => {
  resetLocal();
  await stubTurnstile(context);
});
test('owner designs, saves, launches; customer joins; staff stamps, undoes, redeems', async ({ page, browser }, info) => {
  const mobile = info.project.name !== 'desktop';
  const shopName = SHOTS ? 'Little Milk Bar' : `E2E Cafe ${uniq()}`; // a real-looking name for the landing screenshots
  const email = `owner-${uniq()}@example.test`;
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  // 1. Landing -> preset chip carried into the builder
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText("The stamp card your regulars can't lose.");
  await shot(page, 'landing', info.project.name);
  await page.getByText('Café', { exact: true }).click();
  await page.getByRole('button', { name: 'Design your loyalty card' }).click();
  await expect(page).toHaveURL(/\/create\/brand$/);
  await expect(page.getByText('Step 2 of 4')).toBeVisible();
  await expect(page.getByLabel('Shop name')).toHaveValue('Little Milk Bar');

  // 2. Draft survives refresh; storage holds no email/password
  await page.getByLabel('Shop name').fill(shopName);
  await expect(page.getByText('Draft saved on this device')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Shop name')).toHaveValue(shopName);
  const stored = await page.evaluate(() => JSON.stringify(localStorage));
  expect(stored).not.toMatch(/@|password/i);

  // 3. Template switching from the template step (each template is complete), then back
  await page.goto('/create');
  await page.getByRole('radio', { name: /Beauty/ }).click();
  await page.getByRole('button', { name: 'Next: Brand' }).click();
  await expect(page.getByLabel('Shop name')).toHaveValue('Juniper Brow Studio');
  await page.getByRole('button', { name: 'Back: Template' }).click();
  await page.getByRole('radio', { name: /Café/ }).click();
  await page.getByRole('button', { name: 'Next: Brand' }).click();
  await page.getByLabel('Shop name').fill(shopName);
  await shot(page, 'editor-brand', info.project.name);
  await page.getByRole('button', { name: 'Next: Reward' }).click();
  await expect(page).toHaveURL(/\/create\/reward$/);
  await page.getByLabel('Paid visits to earn the reward').fill('5');
  await page.getByRole('button', { name: 'Next: Save & launch' }).click();

  // 4. Sign-in-on-save; the draft is restored after auth
  await expect(page.getByRole('heading', { name: 'Save your card' })).toBeVisible();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('synthetic-pass-123');
  const signups: string[] = [];
  page.on('request', (r) => r.method() === 'POST' && r.url().endsWith('/api/auth/signup') && signups.push(r.url()));
  await page.getByRole('button', { name: 'Create account and continue' }).click();
  await page.getByRole('button', { name: 'Save my card' }).click();
  expect(signups).toHaveLength(1); // one press = one request (Turnstile tokens are single-use)
  await expect(page.getByRole('heading', { name: 'Launch checklist' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Test mode' })).toBeVisible();
  await expect(page.getByText(/after 5 paid visits/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Go live' })).toBeDisabled(); // live needs a verified Google issuer
  await shot(page, 'launch-checklist', info.project.name);
  const joinUrl = (await page.locator('code.hp-mono').first().textContent())!.trim();
  expect(joinUrl).toMatch(/\/j\/J[A-Z0-9]{11}$/);
  const joinPath = new URL(joinUrl).pathname;

  // 5. Printable counter QR
  await page.goto('/dashboard/qr-print');
  await expect(page.getByRole('img', { name: 'Scan to join' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Get your stamp card' })).toBeVisible();

  // 6. Customer joins on an Android phone; a retry never creates a second card
  const custCtx = await newCtx(browser, true);
  const cust = await custCtx.newPage();
  await cust.goto(joinPath);
  await expect(cust.getByRole('heading', { level: 1, name: shopName })).toBeVisible();
  await expect(cust.getByText('Powered by')).toBeVisible();
  await shot(cust, 'customer-join', 'phone');
  await cust.getByRole('button', { name: `Get my ${shopName} card` }).click();
  await expect(cust).toHaveURL(/\/card#/);
  const code = (await cust.locator('.hp-webcard-code .hp-mono').textContent())!.replace(/\s/g, '');
  expect(code).toMatch(/^HP[A-Z0-9]{10}$/);
  await shot(cust, 'customer-card', 'phone');
  await cust.goto(joinPath);
  await expect(cust.getByRole('button', { name: 'Open my card' })).toBeVisible();
  await cust.getByRole('button', { name: 'Open my card' }).click();
  await cust.getByRole('button', { name: 'Save to simulated wallet (test)' }).click();
  await expect(cust).toHaveURL(/\/mock-wallet\?object=/);
  await expect(cust.getByText('Simulated wallet', { exact: false }).first()).toBeVisible();
  await expect(cust.getByTestId('mock-balance')).toHaveText('0/5');
  const mockUrl = cust.url();

  // 7. Owner invites staff; staff accepts on a phone
  await page.goto('/dashboard/staff');
  await page.getByRole('button', { name: 'Create invite link' }).click();
  const banner = page.getByText(/\/invite#/);
  await expect(banner).toBeVisible();
  const inviteUrl = (await banner.textContent())!.match(/https?:\/\/\S+\/invite#[A-Za-z0-9_-]{43}/)![0];
  const staffCtx = await newCtx(browser, true);
  const staff = await staffCtx.newPage();
  await staff.goto(new URL(inviteUrl).pathname + new URL(inviteUrl).hash);
  await expect(staff.getByRole('heading', { name: `Join ${shopName} as staff` })).toBeVisible();
  await staff.getByLabel('Your first name').fill('Aoife');
  await staff.getByLabel('Email').fill(`staff-${uniq()}@example.test`);
  await staff.getByLabel('Password').fill('synthetic-pass-456');
  await staff.getByRole('button', { name: 'Create staff account' }).click();
  await expect(staff).toHaveURL(/\/staff$/);

  // 8. Camera denied/unsupported in headless -> manual code; looking up never stamps
  await staff.getByRole('button', { name: 'Start camera' }).click();
  await expect(staff.getByText(/can't scan codes|permission was refused|didn't start/)).toBeVisible();
  await shot(staff, 'counter-scan', 'phone');
  await staff.getByLabel('Or type the card code').fill(code);
  await staff.getByRole('button', { name: 'Find card' }).click();
  await expect(staff.getByRole('heading', { name: '0 of 5 stamps' })).toBeVisible();
  await shot(staff, 'counter-confirm', 'phone');
  await staff.getByRole('button', { name: /Confirm paid visit/ }).click();
  await expect(staff.getByRole('heading', { name: 'Paid visit recorded.' })).toBeVisible();
  await expect(staff.getByText('1 of 5 stamps')).toBeVisible();
  await shot(staff, 'counter-done', 'phone');

  // simulated pass updates in place (same object), 0 -> 1
  await cust.goto(mockUrl);
  await expect(cust.getByTestId('mock-balance')).toHaveText('1/5', { timeout: 15_000 });

  // 9. Undo with confirmation
  await staff.getByRole('button', { name: 'Undo this visit' }).click();
  await dlg(staff).getByRole('button', { name: 'Undo visit' }).click();
  await expect(staff.getByRole('heading', { name: /Visit undone/ })).toBeVisible();
  await expect(staff.getByText('0 of 5 stamps')).toBeVisible();

  // 10. Five paid visits through the counter API as staff, then redeem once in the UI
  const tid = (await (await staff.request.get('/api/auth/me')).json()).shops[0].tenantId as string;
  const member = (await (await staff.request.post(`/api/t/${tid}/lookup`, { data: { code }, headers: { origin: new URL(page.url()).origin } })).json()).member;
  for (let i = 0; i < 5; i++) {
    const r = await staff.request.post(`/api/t/${tid}/visits`, { data: { memberId: member.id, checkoutRef: `e2e-${uniq()}` }, headers: { origin: new URL(page.url()).origin, 'idempotency-key': `e2e-${uniq()}-${i}` } });
    expect(r.status()).toBe(201);
  }
  await staff.getByRole('button', { name: 'Next customer' }).click();
  await staff.getByLabel('Or type the card code').fill(code);
  await staff.getByRole('button', { name: 'Find card' }).click();
  await expect(staff.getByText('Reward ready', { exact: true }).first()).toBeVisible();
  await staff.getByRole('button', { name: 'Redeem reward' }).click();
  await dlg(staff).getByRole('button', { name: 'Redeem now' }).click();
  await expect(staff.getByRole('heading', { name: /Reward redeemed/ })).toBeVisible();
  // second redemption is denied
  const again = await staff.request.post(`/api/t/${tid}/redemptions`, { data: { memberId: member.id, redemptionRef: `again-${uniq()}` }, headers: { origin: new URL(page.url()).origin, 'idempotency-key': `again-${uniq()}` } });
  expect(again.status()).toBe(409);
  expect((await again.json()).error.code).toBe('NO_REWARD_AVAILABLE');

  // 11. Provider failure -> visit recorded, pass pending, then recovery
  await page.goto('/dashboard/data');
  await page.getByRole('button', { name: 'Simulate 3 failures' }).click();
  await expect(page.getByText(/next 3 simulated wallet updates will fail/)).toBeVisible();
  await staff.getByRole('button', { name: 'Next customer' }).click();
  await staff.getByLabel('Or type the card code').fill(code);
  await staff.getByRole('button', { name: 'Find card' }).click();
  await staff.getByRole('button', { name: /Confirm paid visit/ }).click();
  await expect(staff.getByRole('heading', { name: 'Paid visit recorded.' })).toBeVisible();
  await expect(staff.getByText(/Wallet pass updating/)).toBeVisible();
  for (let i = 0; i < 4; i++) await page.request.post(`/api/t/${tid}/wallet/process`, { headers: { origin: new URL(page.url()).origin }, data: {} });
  await page.request.post(`/api/t/${tid}/wallet/retry`, { headers: { origin: new URL(page.url()).origin }, data: {} });
  await page.request.post(`/api/t/${tid}/wallet/process`, { headers: { origin: new URL(page.url()).origin }, data: {} });
  await cust.goto(mockUrl);
  await expect(cust.getByTestId('mock-balance')).toHaveText('1/5', { timeout: 15_000 });

  // 12. Dashboard shows paid visits separately from booking-link taps; activity + audit render
  await page.goto('/dashboard');
  await expect(page.getByText('Paid visits', { exact: true })).toBeVisible();
  await expect(page.getByText('Booking-link taps')).toBeVisible();
  await shot(page, 'dashboard', info.project.name);
  await page.goto('/dashboard/activity');
  await expect(page.getByText('Undone').first()).toBeVisible();
  await page.goto('/dashboard/audit');
  await expect(page.getByText('visit.reversed').first()).toBeVisible();

  // 13. Export downloads a JSON file
  await page.goto('/dashboard/data');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download everything (JSON)' }).click()]);
  expect(dl.suggestedFilename()).toBe('huhperks-export.json');

  // 14. Cross-shop: a second owner cannot reach shop A
  const otherCtx = await newCtx(browser, mobile);
  const other = await otherCtx.newPage();
  await other.goto('/signin');
  const sameOrigin = { origin: new URL(page.url()).origin };
  await other.request.post('/api/auth/signup', { data: { email: `other-${uniq()}@example.test`, password: 'synthetic-pass-789', turnstileToken: TURNSTILE_TEST_TOKEN }, headers: sameOrigin });
  expect((await other.request.get(`/api/t/${tid}/dashboard`)).status()).toBe(404);
  expect((await other.request.post(`/api/t/${tid}/lookup`, { data: { code }, headers: sameOrigin })).status()).toBe(404);

  // 15. Customer deletes their card
  await cust.goto(joinPath);
  await cust.getByRole('button', { name: 'Open my card' }).click();
  await cust.getByText('Manage card', { exact: true }).click();
  await cust.getByRole('button', { name: 'Delete my card' }).click();
  await dlg(cust).getByRole('button', { name: 'Delete card' }).click();
  await expect(cust.getByRole('heading', { name: 'Card deleted' })).toBeVisible();

  expect(errors).toEqual([]);
  await custCtx.close();
  await staffCtx.close();
  await otherCtx.close();
});

test('every page fits the screen without sideways scroll', async ({ page }) => {
  for (const path of ['/', '/create', '/create/brand', '/create/reward', '/create/launch', '/signin', '/privacy', '/staff', '/dashboard']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});

test('keyboard: skip link and visible focus on the main CTA', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'keyboard check on desktop');
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  const cta = page.getByRole('button', { name: 'Design your loyalty card' });
  await cta.focus();
  const outline = await cta.evaluate((el) => getComputedStyle(el).outlineStyle + getComputedStyle(el).boxShadow);
  expect(outline).not.toBe('none' + 'none');
});
