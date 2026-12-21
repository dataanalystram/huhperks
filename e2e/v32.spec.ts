/**
 * v3.2 (12 Dec 2026): Ram's report.
 *  (a) every designer kind / colour / symbol gets a Wallet hero URL that answers 200 image/png (his groomer pass had none)
 *  (b) the counter keeps working across several customers after a cooldown refusal (the reused-key bug)
 *  (c) the web-only reward moment: appears when the card fills, once per reward, skipped motion under reduced motion,
 *      swipe -> live ticket with a ticking clock and thank-you stamps; staff confirm moment; card-page extras.
 * Synthetic data, local Worker (simulated wallet). SHOTS_DIR=<dir> also writes screenshots.
 */
import { expect, test, type Page } from '@playwright/test';
import { resetLocal } from './reset';
import { stubTurnstile } from './turnstile-stub';
import { Api, BASE, signIn } from './v2-seed';
import { PRESETS, STAMP_SYMBOLS } from '../src/shared/schemas/design';
import { COUNTER_READY_KINDS, PROGRAM_KINDS } from '../src/shared/schemas/programs';

test.describe.configure({ timeout: 150_000 });
test.beforeEach(async ({ context }) => {
  resetLocal();
  await stubTurnstile(context);
});

const TT = 'XXXX.DUMMY.TOKEN.XXXX';
const rnd = () => crypto.randomUUID().replace(/-/g, '').slice(0, 10);
const shots = process.env.SHOTS_DIR;
const shot = async (page: Page, name: string, project: string) => { if (shots) await page.screenshot({ path: `${shots}/${project}-${name}.png`, fullPage: false }); };

async function groomer(o: { thankYouStamps?: number; selfRedeem?: boolean; cooldownHours?: number; vip?: boolean; kind?: string; preset?: (typeof PRESETS)[number]; symbol?: string; stamps?: number } = {}) {
  const a = new Api();
  await a.call('POST', '/api/auth/signup', { email: `v32-${rnd()}@example.test`, password: 'correct-horse-9', displayName: 'Owner', turnstileToken: TT });
  const preset = o.preset ?? PRESETS.find((p) => p.id === 'forest')!;
  const stamps = o.stamps ?? 6;
  const program = { template: 'beauty', shopName: 'Waggy Tails E2E', accent: preset.stamp, stampIcon: 'mark', stampsRequired: stamps, rewardText: 'A free nail trim', rewardTerms: 'One stamp per paid visit. No cash value.', bookingUrl: null };
  const config = { stamps, reward: 'A free nail trim', firstStampFree: false, earn: { cooldownHours: o.cooldownHours ?? 0, vip: { on: o.vip ?? false, silverAfter: 3, silverPerk: '5% off every visit', goldAfter: 20, goldPerk: '10% off' } }, moment: { effect: 'confetti', thankYouStamps: o.thankYouStamps ?? 1, selfRedeem: o.selfRedeem ?? true } };
  const kind = o.kind ?? 'stamps';
  const shop = await a.call('POST', '/api/shops', { program, v2: { kind, config: kind === 'stamps' ? config : {}, design: { cardColor: preset.card, stampColor: preset.stamp, background: 'pattern', pattern: 'rings', symbol: o.symbol ?? 'paw' }, placeType: 'pet' } }, { 'idempotency-key': `k-${rnd()}` });
  const tid = shop.tenantId as string;
  const st = await a.call('POST', `/api/t/${tid}/program/status`, { status: 'test' });
  await a.call('PUT', `/api/t/${tid}/settings/join_page`, { value: { welcomeStamp: false } }); // these count paid stamps from 0 (no join welcome stamp)
  return { a, tid, joinCode: st.program.joinCode as string };
}
async function customer(joinCode: string, name: string) {
  const c = new Api();
  const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
  const j = await c.call('POST', `/api/public/join/${joinCode}`, { cardToken: token, turnstileToken: TT, details: { firstName: name, consent: true, marketing: true } });
  return { c, token, code: j.card.memberCode as string };
}
const lookup = async (s: { a: Api; tid: string }, code: string) => (await s.a.call('POST', `/api/t/${s.tid}/lookup`, { code })).member.id as string;
const give = (s: { a: Api; tid: string }, id: string, again = false) =>
  s.a.call('POST', `/api/t/${s.tid}/visits`, { memberId: id, checkoutRef: `chk-${rnd()}`, stampAgain: again }, { 'idempotency-key': `k-${rnd()}` });

// ------------------------------------------------------------------------------------------------ (a)
test('(a) issuable cards have valid Wallet artwork; design-only kinds cannot issue a pass', async ({ request }, info) => {
  test.skip(info.project.name !== 'desktop', 'server-side check, once is enough');
  test.setTimeout(480_000); // ~770 generated PNGs on a local workerd
  const urls = new Set<string>();
  // one real shop per kind (join + save through the simulated wallet = the exact Google body)
  for (const [i, kind] of PROGRAM_KINDS.entries()) {
    const s = await groomer({ kind, preset: PRESETS[i % PRESETS.length], symbol: STAMP_SYMBOLS[i % STAMP_SYMBOLS.length] });
    const p = await customer(s.joinCode, 'Kim');
    const saveRequest = p.c.call('POST', '/api/public/card/save', { cardToken: p.token });
    if (!COUNTER_READY_KINDS.includes(kind)) {
      await expect(saveRequest).rejects.toThrow(/409.*design-only/);
      continue;
    }
    const save = await saveRequest;
    const objectId = new URL(save.saveUrl, BASE).searchParams.get('object')!;
    const w = await p.c.call('GET', `/api/public/mock-wallet/${encodeURIComponent(objectId)}`);
    const hero = w.object.heroImage?.sourceUri?.uri ?? w.class.heroImage?.sourceUri?.uri;
    expect(hero, `${kind} has a hero`).toBeTruthy();
    urls.add(hero);
    urls.add(w.class.programLogo.sourceUri.uri);
    if (w.class.heroImage) urls.add(w.class.heroImage.sourceUri.uri);
  }
  // and every colour preset x symbol x stamp count the designer offers, balance 0 / half / full
  for (const pr of PRESETS) for (const sym of STAMP_SYMBOLS) for (const n of [4, 6, 9, 12]) for (const f of [0, n])
    urls.add(`${BASE}/brand/wallet/gen/v1/s-${pr.card.slice(1).toLowerCase()}-${pr.stamp.slice(1).toLowerCase()}-${sym}-${n}-${f}.png`);
  const list = [...urls];
  for (let i = 0; i < list.length; i += 24) {
    const res = await Promise.all(list.slice(i, i + 24).map(async (u) => { const r = await request.get(u.replace(/^https?:\/\/[^/]+/, BASE)); return [u, r.status(), r.headers()['content-type']] as const; }));
    for (const [u, st, ct] of res) { expect(st, u).toBe(200); expect(ct, u).toMatch(/^image\/(png|jpeg)/); }
  }
  expect(list.length).toBeGreaterThan(760);
});

// ------------------------------------------------------------------------------------------------ (b)
test('(b) counter: a cooldown refusal never blocks the next customers (scan/type, list, stamp again)', async ({ page, context }) => {
  const s = await groomer({ cooldownHours: 4 });
  const people = [await customer(s.joinCode, 'Ann'), await customer(s.joinCode, 'Bo'), await customer(s.joinCode, 'Cy')];
  const ids = await Promise.all(people.map((p) => lookup(s, p.code)));
  await give(s, ids[0]!); // Ann was stamped a minute ago
  await signIn(context, s.a);
  await page.goto('/app/stamp');
  // Ann again: inside the 4-hour wait
  await page.getByRole('button', { name: /^Ann, 1 of 6 stamps/ }).click();
  await page.getByRole('button', { name: 'Give a stamp' }).click();
  await expect(page.getByRole('status').filter({ hasText: /waits 4 hours between stamps/ })).toBeVisible();
  // staff move on without "Stamp again": Bo, then Cy — each must get their stamp (v3.2 fix)
  await page.getByRole('button', { name: /^Bo, 0 of 6 stamps/ }).click();
  await page.getByRole('button', { name: 'Give a stamp' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Bo got a stamp.' })).toBeVisible();
  await page.getByRole('button', { name: /^Cy, 0 of 6 stamps/ }).click();
  await page.getByRole('button', { name: 'Give 2 stamps' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Cy got 2 stamps' })).toBeVisible();
  // back to Ann by typing her card code (manual entry), then the owner's "Stamp again"
  await page.getByRole('button', { name: 'Scan the next card' }).isVisible().catch(() => false);
  const typeBtn = page.getByRole('button', { name: 'Type a card code instead' });
  if (await typeBtn.isVisible().catch(() => false)) await typeBtn.click();
  else { await page.getByRole('button', { name: /Scan the next card/ }).click().catch(() => undefined); }
  await page.getByRole('textbox', { name: 'Card code' }).fill(people[0]!.code);
  await page.getByRole('button', { name: 'Find' }).click();
  await expect(page.getByRole('heading', { name: 'Ann' })).toBeVisible();
  await page.getByRole('button', { name: 'Give a stamp' }).click();
  await page.getByRole('button', { name: 'Stamp again' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Ann got a stamp.' })).toBeVisible();
  const stamps = await Promise.all(people.map(async (p) => (await p.c.call('POST', '/api/public/card', { cardToken: p.token })).card.stamps));
  expect(stamps).toEqual([2, 1, 2]);
});

// ------------------------------------------------------------------------------------------------ (c)
test('(c) card fills while the page is open -> studio celebration once; swipe -> live metal ticket ticks; thank-you stamp', async ({ page }, info) => {
  const s = await groomer({ thankYouStamps: 1, vip: true });
  const p = await customer(s.joinCode, 'Lena');
  const id = await lookup(s, p.code);
  for (let i = 0; i < 4; i++) await give(s, id);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`/card#${p.token}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('2 to go.');
  await expect(page.getByTestId('level-chip')).toContainText('Silver member · 5% off every visit');
  await expect(page.getByRole('heading', { name: 'How did today go?' })).toBeVisible();
  await expect(page.getByText('A note from Waggy Tails E2E')).toBeVisible();
  await shot(page, 'groomer-card', info.project.name);
  // a stamp at the counter shows up on its own (polling) with a toast
  await give(s, id);
  await expect(page.getByTestId('stamp-toast')).toContainText('One more and it is yours', { timeout: 9000 });
  // the last stamp: the studio celebration appears by itself (owner decision 2026-12-19: every stamp card plays one;
  // this shop never published a studio look, so it plays its saved effect's studio twin), with the particles playing
  await give(s, id);
  const flow = page.getByTestId('reward-flow');
  await expect(flow).toHaveAttribute('data-state', 'celebrating', { timeout: 9000 });
  await expect(flow.getByRole('heading')).toHaveText('Lena, the card is full!');
  await expect(page.locator('[data-hp-id="customer-card.studio.particles"] canvas')).toHaveCount(1, { timeout: 3000 });
  await page.waitForTimeout(500);
  await shot(page, 'celebration-full', info.project.name);
  await page.locator('[data-hp-id="customer-card.studio.continue"]').click();
  await expect(flow).toHaveAttribute('data-state', 'swipe');
  await expect(flow).toContainText('Plus 1 thank-you stamp on your next card.');
  await page.locator('[data-hp-id="customer-card.studio.keep"]').click();
  await expect(flow).toHaveCount(0);
  // once per reward: a reload does not replay it
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your reward is ready.');
  await page.waitForTimeout(5000);
  await expect(flow).toHaveCount(0);
  // reopening by hand goes straight to the reward, without replaying the celebration
  await page.getByRole('button', { name: 'Use my reward' }).click();
  await expect(flow).toHaveAttribute('data-state', 'swipe');
  // swipe (keyboard: focus the knob + Enter) -> the server's live ticket on the metal card
  await page.locator('[data-hp-id="customer-card.studio.swipe"] .hp-sw-knob, .hp-sw-knob').first().focus();
  await page.keyboard.press('Enter');
  await expect(flow).toHaveAttribute('data-state', 'redeemed', { timeout: 9000 });
  const card = flow.locator('.hp-mc');
  await expect(card).toContainText('A free nail trim');
  await expect(card.locator('[data-testid="metal-status"]')).toHaveText(/Live/);
  const c1 = await card.locator('[data-testid="metal-clock"]').textContent();
  await page.waitForTimeout(1300);
  const c2 = await card.locator('[data-testid="metal-clock"]').textContent();
  expect(c1).toMatch(/^\d\d:\d\d:\d\d$/);
  expect(c2).not.toBe(c1); // the clock ticks
  await shot(page, 'live-ticket', info.project.name);
  await page.locator('[data-hp-id="customer-card.studio.done"]').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('5 to go.'); // 6 used, 1 thank-you stamp
  await expect(page.getByRole('button', { name: 'Show my reward ticket again' })).toBeVisible();
  // the next full card celebrates again (new reward cycle)
  for (let i = 0; i < 5; i++) await give(s, id);
  await expect(flow).toHaveAttribute('data-state', 'celebrating', { timeout: 9000 });
  expect(errors).toEqual([]);
});

test('(c) reduced motion: the celebration and ticket appear, but no particles; the clock still ticks', async ({ browser }, info) => {
  const ctx = await browser.newContext({ ...(info.project.use as object), reducedMotion: 'reduce', baseURL: BASE });
  await stubTurnstile(ctx);
  const page = await ctx.newPage();
  const s = await groomer({ thankYouStamps: 0 });
  const p = await customer(s.joinCode, 'Noa');
  const id = await lookup(s, p.code);
  for (let i = 0; i < 6; i++) await give(s, id);
  await page.goto(`/card#${p.token}`);
  const flow = page.getByTestId('reward-flow');
  await expect(flow).toBeVisible();
  await page.waitForTimeout(800);
  await expect(page.locator('canvas[data-hp-celebration]')).toHaveCount(0);
  // with nothing to watch the celebration moves on to the reward by itself
  await expect(flow).toHaveAttribute('data-state', 'swipe', { timeout: 5000 });
  await page.locator('.hp-sw-knob').focus();
  await page.keyboard.press('Enter');
  await expect(flow).toHaveAttribute('data-state', 'redeemed', { timeout: 9000 });
  await expect(flow).not.toContainText('thank-you');
  const clock = flow.locator('[data-testid="metal-clock"]');
  const c1 = await clock.textContent();
  await page.waitForTimeout(1300);
  expect(await clock.textContent()).not.toBe(c1);
  await ctx.close();
});

test('(c) staff: the stamp that fills the card plays the confirm moment; the reward reports thank-you stamps', async ({ page, context }) => {
  const s = await groomer({ thankYouStamps: 1 });
  const p = await customer(s.joinCode, 'Oisin');
  const id = await lookup(s, p.code);
  for (let i = 0; i < 5; i++) await give(s, id);
  await signIn(context, s.a);
  await page.goto('/app/stamp');
  await page.getByRole('button', { name: /^Oisin, 5 of 6 stamps/ }).click();
  await page.getByRole('button', { name: 'Give a stamp' }).click();
  await expect(page.getByTestId('staff-full')).toContainText('Card full. A free nail trim is ready to hand over.');
  await page.getByRole('button', { name: 'Give the reward' }).click();
  await expect(page.getByRole('status').filter({ hasText: '1 thank-you stamp added to the new card.' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Their card' })).toContainText('1/6');
});

test('(c) a shop that keeps rewards at the counter shows no swipe; rating goes to the shop once', async ({ page }) => {
  const s = await groomer({ selfRedeem: false });
  const p = await customer(s.joinCode, 'Pia');
  const id = await lookup(s, p.code);
  for (let i = 0; i < 6; i++) await give(s, id);
  await page.goto(`/card#${p.token}`);
  const flow = page.getByTestId('reward-flow');
  await expect(flow).toBeVisible();
  await page.locator('[data-hp-id="customer-card.studio.continue"]').click();
  await expect(flow).toHaveAttribute('data-state', 'swipe');
  await expect(flow.locator('.hp-sw-knob')).toHaveCount(0);
  await expect(flow).toContainText('Show this screen at the counter');
  await page.locator('[data-hp-id="customer-card.studio.keep"]').click();
  await expect(flow).toHaveCount(0);
  await page.getByRole('button', { name: '4 stars' }).click();
  await page.getByRole('button', { name: 'Send to Waggy Tails E2E' }).click();
  await expect(page.getByText('Only Waggy Tails E2E sees your rating.')).toBeVisible();
  const reviews = await s.a.call('GET', `/api/t/${s.tid}/feedback`);
  expect(reviews.reviews[0]).toMatchObject({ rating: 4, first_name: 'Pia' });
  // footnote delete link opens the confirm dialog
  await page.getByRole('button', { name: 'Delete my card' }).last().click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
});

test('(b) join page: a test card lets the owner start another customer on the same phone', async ({ page }) => {
  const s = await groomer();
  await page.goto(`/j/${s.joinCode}`);
  await page.getByRole('button', { name: 'Get my card' }).click();
  await expect(page).toHaveURL(/\/card#/);
  await page.goto(`/j/${s.joinCode}`);
  await page.getByRole('button', { name: 'Test card: start another customer on this phone' }).click();
  await page.getByRole('button', { name: 'Get my card' }).click();
  await expect(page).toHaveURL(/\/card#/);
  const list = await s.a.call('GET', `/api/t/${s.tid}/members`);
  expect(list.members.length).toBe(2);
});
