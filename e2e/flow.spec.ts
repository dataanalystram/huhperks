/**
 * End-to-end click-through on every Playwright project (desktop 1280, Pixel 7, iPhone 14 viewport). Synthetic data.
 * Covers the v2 routes: arcade landing + card lab -> onboarding wizard (/create/<step>, draft survives reload,
 * no PII in storage) -> sign up on save (one request per press) -> /app; customer join in the shop's design with
 * consent-gated details (retry-safe), card page, simulated wallet; staff invite -> /app/stamp; camera unsupported ->
 * typed code; stamp, undo, reward once + second-redemption denial; provider failure/recovery; cross-shop denial;
 * CSV export; customer deletes the card. The wallet here is the SIMULATED adapter, not Google.
 */
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { resetLocal } from './reset';
import { stubTurnstile, TURNSTILE_TEST_TOKEN } from './turnstile-stub';

const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const origin = (p: Page) => ({ origin: new URL(p.url()).origin });

async function newCtx(browser: Browser, android: boolean): Promise<BrowserContext> {
  return stubTurnstile(await browser.newContext(
    android
      ? { viewport: { width: 412, height: 839 }, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36' }
      : { viewport: { width: 390, height: 844 } },
  ));
}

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

test('owner makes a card in the wizard; customer joins; staff stamps, undoes, gives the reward', async ({ page, browser }, info) => {
  const shopName = `Flow Cafe ${uniq()}`;
  const email = `owner-${uniq()}@example.test`;
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  // 1. Landing (arcade) -> card lab -> "Use this design" seeds the wizard
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('See you');
  await page.locator('#maker').scrollIntoViewIfNeeded();
  await page.getByLabel('What kind of business?').selectOption('cafe');
  await page.getByLabel('Shop name').fill(shopName);
  await page.getByLabel('Paid visits to earn it').fill('5');
  await page.getByRole('button', { name: 'Add a stamp' }).click();
  await expect(page.locator('#maker').getByText('3 of 5 stamps')).toBeVisible();
  await page.getByRole('button', { name: 'Use this design' }).click();
  await expect(page).toHaveURL(/\/create\/goal$/);

  // 2. Wizard: goal, the kind's own steps, look, address, walk-by message
  await page.getByRole('button', { name: 'Bring customers back more often' }).click();
  for (let g = 0; g < 6 && !/\/create\/look$/.test(page.url()); g++) await page.getByRole('button', { name: /^Next/ }).click();
  await expect(page).toHaveURL(/\/create\/look$/);
  await page.getByRole('button', { name: /^Next/ }).click();
  await page.getByLabel("Your shop's address").fill('12 Market Street, Ennis');
  await page.getByRole('button', { name: /^Next/ }).click();
  await page.getByRole('button', { name: /A reminder/ }).click();
  await page.getByRole('button', { name: /Make my card/ }).click();
  await expect(page).toHaveURL(/\/create\/save$/, { timeout: 15_000 });

  // 3. Draft survives reload; storage holds card design only (no email/password)
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Your card is ready. Where should we keep it?' })).toBeVisible();
  await expect(page.getByRole('figure').or(page.locator('.k-wiz-side')).first()).toContainText(shopName);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toMatch(/@|password/i);

  // 4. Sign up on save: one request per press, then the card is saved and Today opens
  const signups: string[] = [];
  page.on('request', (r) => r.method() === 'POST' && r.url().endsWith('/api/auth/signup') && signups.push(r.url()));
  await page.getByLabel(/^Email/).fill(email);
  await page.getByLabel(/^Password/).fill('synthetic-pass-123');
  await page.getByRole('button', { name: 'Create account and continue' }).click();
  await page.getByRole('button', { name: 'Save my card' }).click();
  await expect(page).toHaveURL(/\/app\/card$/); // setup Done lands on the card hub (first setup included)
  await page.goto('/app');
  expect(signups).toHaveLength(1); // Turnstile tokens are single-use
  // v4 Today: the greeting is the heading; the shop name is the eyebrow above it
  await expect(page.getByText(`Today at ${shopName}`)).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Good (morning|afternoon|evening)\.$/);
  const me = await (await page.request.get('/api/auth/me')).json();
  const tid = me.shops[0].tenantId as string;
  const prog = await (await page.request.get(`/api/t/${tid}/program`)).json();
  expect(prog.program.status).toBe('test');
  const joinPath = `/j/${prog.program.joinCode}`;

  // 5. Posters page renders the counter QR
  await page.goto('/app/poster');
  await expect(page.locator('main img, main svg').first()).toBeVisible();

  // 6. Customer joins on Android in the shop's design; details only with consent; retry never makes a second card
  const custCtx = await newCtx(browser, true);
  const cust = await custCtx.newPage();
  cust.on('pageerror', (e) => errors.push(`customer: ${e.message}`));
  await cust.goto(joinPath);
  await expect(cust.getByRole('heading', { level: 1 })).toHaveText('Get your stamp card');
  await expect(cust.getByText(shopName).first()).toBeVisible();
  await cust.getByLabel('First name').fill('Maya');
  // a typed name needs the consent tick: the button says so inline instead of being greyed out
  await cust.getByRole('button', { name: 'Get my card' }).click();
  await expect(cust.getByRole('alert')).toHaveText(/Tick the box to keep your name/);
  await cust.getByRole('checkbox', { name: /may keep these details/ }).check();
  await cust.getByRole('button', { name: 'Get my card' }).click();
  await expect(cust).toHaveURL(/\/card#/);
  // "You're in" shows once right after joining (card spec §5.3), then the card page
  await expect(cust.getByRole('heading', { level: 1 })).toHaveText('You’re in, Maya!');
  await cust.getByRole('button', { name: 'Not now, show my card' }).click();
  // a new shop's join page gives 1 welcome stamp (on by default, not a paid visit)
  await expect(cust.getByRole('heading', { level: 1 })).toHaveText('4 to go.');
  const code = (await cust.locator('.k-pass').first().innerText()).match(/HP[A-Z0-9]{10}/)![0];
  await cust.goto(joinPath);
  await cust.getByRole('button', { name: 'Open my card' }).click();
  await cust.getByRole('button', { name: 'Preview Wallet pass' }).click();
  await expect(cust).toHaveURL(/\/mock-wallet\?object=/);
  await expect(cust.getByTestId('mock-balance')).toHaveText('1/5');
  const mockUrl = cust.url();

  // 7. Owner invites staff from Team; staff accepts on a phone and lands on Stamp a card
  await page.goto('/app/team');
  await page.getByRole('button', { name: 'Make an invite link' }).click();
  const inviteUrl = await page.getByLabel('Invite link').inputValue();
  const staffCtx = await newCtx(browser, true);
  const staff = await staffCtx.newPage();
  staff.on('pageerror', (e) => errors.push(`staff: ${e.message}`));
  await staff.goto(new URL(inviteUrl).pathname + new URL(inviteUrl).hash);
  await expect(staff.getByRole('heading', { name: `Join ${shopName} as staff` })).toBeVisible();
  await staff.getByLabel(/^Your first name/).fill('Aoife');
  await staff.getByLabel(/^Email/).fill(`staff-${uniq()}@example.test`);
  await staff.getByLabel(/^Password/).fill('synthetic-pass-456');
  await staff.getByRole('button', { name: 'Create staff account' }).click();
  await expect(staff).toHaveURL(/\/app\/stamp$/);
  await staff.goto('/app/card'); // owner-only: staff are sent back to the counter
  await expect(staff).toHaveURL(/\/app\/stamp$/);

  // 8. Camera unsupported in headless Chromium -> typed code; finding a card never stamps
  await staff.getByRole('button', { name: /^Scan a card/ }).click();
  await expect(staff.getByText(/No camera was found|Camera access is blocked|cannot open the camera/)).toBeVisible();
  await staff.getByLabel('Card code').fill(code);
  await staff.getByRole('button', { name: 'Find', exact: true }).click();
  await expect(staff.getByRole('heading', { name: 'Maya' })).toBeVisible();
  await expect(staff.getByRole('group', { name: 'Their card' })).toContainText('1/5');
  await staff.getByRole('button', { name: 'Give a stamp' }).click();
  await expect(staff.getByRole('status').filter({ hasText: 'Maya got a stamp.' })).toBeVisible();
  await expect(staff.getByRole('group', { name: 'Their card' })).toContainText('2/5');

  // the simulated pass updates in place (same object), 1 -> 2
  await page.request.post(`/api/t/${tid}/wallet/process`, { headers: origin(page), data: {} });
  await cust.goto(mockUrl);
  await expect(cust.getByTestId('mock-balance')).toHaveText('2/5', { timeout: 15_000 });

  // 9. Undo with confirmation
  await staff.getByRole('button', { name: 'Undo the last stamp' }).click();
  await staff.getByRole('dialog').getByRole('button', { name: 'Undo stamp' }).click();
  await expect(staff.getByRole('status').filter({ hasText: 'Stamp undone.' })).toBeVisible();
  await expect(staff.getByRole('group', { name: 'Their card' })).toContainText('1/5'); // back to the welcome stamp

  // the card from the wizard waits 4 hours between stamps; the owner turns that off for the rest of the visit
  await noWait(page);
  // 10. Fill the card (+2, +2 on top of the welcome stamp), give the reward once; a second redemption is refused
  await staff.getByRole('button', { name: 'Give 2 stamps' }).click();
  await expect(staff.getByRole('group', { name: 'Their card' })).toContainText('3/5');
  await staff.getByRole('button', { name: 'Give 2 stamps' }).click();
  await expect(staff.getByRole('status').filter({ hasText: 'The reward is ready' })).toBeVisible();
  await staff.getByRole('button', { name: 'Give the reward' }).click();
  await expect(staff.getByRole('status').filter({ hasText: /^Maya got / })).toBeVisible();
  const member = (await (await staff.request.post(`/api/t/${tid}/lookup`, { data: { code }, headers: origin(staff) })).json()).member;
  const again = await staff.request.post(`/api/t/${tid}/redemptions`, { data: { memberId: member.id, redemptionRef: `again-${uniq()}` }, headers: { ...origin(staff), 'idempotency-key': `again-${uniq()}` } });
  expect(again.status()).toBe(409);
  expect((await again.json()).error.code).toBe('NO_REWARD_AVAILABLE');

  // 11. Provider failure: the visit is recorded, the pass waits, then recovers on retry
  expect((await page.request.post(`/api/t/${tid}/dev/mock-wallet-faults`, { headers: origin(page), data: { remaining: 3 } })).ok()).toBeTruthy();
  await staff.getByRole('button', { name: 'Give a stamp' }).click();
  await expect(staff.getByRole('status').filter({ hasText: 'Maya got a stamp.' })).toBeVisible();
  for (let i = 0; i < 4; i++) await page.request.post(`/api/t/${tid}/wallet/process`, { headers: origin(page), data: {} });
  await page.request.post(`/api/t/${tid}/wallet/retry`, { headers: origin(page), data: {} });
  await page.request.post(`/api/t/${tid}/wallet/process`, { headers: origin(page), data: {} });
  await cust.goto(mockUrl);
  await expect(cust.getByTestId('mock-balance')).toHaveText('1/5', { timeout: 15_000 });

  // 12. Owner sees the customer and the numbers; CSV export downloads
  await page.goto('/app/customers');
  await expect(page.getByText('Maya').first()).toBeVisible();
  await page.goto('/app/numbers');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const csv = await page.request.get(`/api/t/${tid}/export?format=csv`);
  expect(csv.status()).toBe(200);

  // 13. Cross-shop: a second owner cannot reach this shop
  const otherCtx = await newCtx(browser, false);
  const other = await otherCtx.newPage();
  await other.goto('/signin');
  await other.request.post('/api/auth/signup', { data: { email: `other-${uniq()}@example.test`, password: 'synthetic-pass-789', turnstileToken: TURNSTILE_TEST_TOKEN }, headers: origin(other) });
  expect((await other.request.get(`/api/t/${tid}/dashboard`)).status()).toBe(404);
  expect((await other.request.post(`/api/t/${tid}/lookup`, { data: { code }, headers: origin(other) })).status()).toBe(404);

  // 14. Customer deletes the card (and the details given at join)
  await cust.goto(joinPath);
  await cust.getByRole('button', { name: 'Open my card' }).click();
  await cust.getByText('Manage card', { exact: true }).click();
  await cust.getByRole('button', { name: 'Delete my card' }).first().click();
  await cust.locator('[role=dialog],[role=alertdialog]').getByRole('button', { name: 'Delete card' }).click();
  await expect(cust.getByRole('heading', { name: 'Card deleted' })).toBeVisible();
  const list = await (await page.request.get(`/api/t/${tid}/members?q=Maya`)).json();
  expect(list.members ?? []).toHaveLength(0);

  expect(errors).toEqual([]);
  info.annotations.push({ type: 'wallet', description: 'simulated adapter only' });
  await custCtx.close();
  await staffCtx.close();
  await otherCtx.close();
});

test('every public page fits the screen without sideways scroll', async ({ page }) => {
  for (const path of ['/', '/create', '/create/place', '/create/name', '/create/look', '/create/save', '/signin', '/privacy', '/credits', '/staff']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});

test('old routes forward to the v2 app', async ({ page }) => {
  await page.goto('/dashboard/qr');
  await expect(page).toHaveURL(/\/(app|signin)/);
  await page.goto('/staff');
  await expect(page).toHaveURL(/\/(app\/stamp|signin)/);
});

test('keyboard: skip link and visible focus on the main CTA', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'keyboard check on desktop');
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  const cta = page.getByRole('link', { name: 'Design your loyalty card' });
  await cta.focus();
  const ring = await cta.evaluate((el) => getComputedStyle(el).outlineStyle + '|' + getComputedStyle(el).boxShadow);
  expect(ring).not.toBe('none|none');
});

test('credits and privacy name what they must', async ({ page }) => {
  await page.goto('/credits');
  for (const t of ['Astryx', 'Figtree', 'unslop', 'Damir Sokolovsky', 'Trail of Bits', 'CC BY 4.0', 'CC BY-SA 4.0', 'MIT', 'SIL Open Font License']) await expect(page.getByText(t, { exact: false }).first()).toBeVisible();
  await page.goto('/privacy');
  await expect(page.getByText(/first name, your birthday/)).toBeVisible();
  await expect(page.getByText(/consent box/).first()).toBeVisible();
});
