/**
 * Reward Studio (16 Dec 2026), on desktop, Pixel 7 and iPhone 14:
 *  - the studio fits the desktop screen, never scrolls sideways on a phone, and every one of the 21 effects and the
 *    8 metal finishes renders (screenshot smoke, attached to the report)
 *  - the phone preview swipes physically through all six states and NEVER calls the redeem API, a message or Wallet
 *  - publish -> a real customer: full-screen celebration, swipe, processing until the server confirms, the metal card
 *    with the server's reference; one POST for a double submit; a failed redeem recovers with the same ref
 *  - reduced motion draws no particles; closing leaves no canvas and no animation frame behind
 *  - a shop that never published keeps the legacy reward moment
 * Synthetic data, local Worker on :8788.
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { resetLocal } from './reset';
import { stubTurnstile } from './turnstile-stub';
import { Api, BASE, seedShop, signIn } from './v2-seed';

test.describe.configure({ timeout: 180_000 });
test.beforeEach(async ({ context }) => {
  resetLocal();
  await stubTurnstile(context);
});

const EFFECTS = ['fireworks', 'confetti', 'gold-rain', 'streamers', 'magic-stars', 'balloons', 'petals', 'shooting-stars', 'hearts', 'bubbles', 'coins', 'butterflies', 'aurora', 'light-burst', 'snow', 'shamrocks', 'pumpkins', 'ghosts', 'ripple', 'stamp', 'grand'];
const FINISHES = ['champagne-gold', 'brushed-silver', 'black-titanium', 'rose-gold', 'holographic', 'brushed-copper', 'midnight-chrome', 'lavender-titanium'];
const STUDIO = { v: 1, preset: 'signature', celebration: { mode: 'pick', effect: 'confetti', intensity: 'medium', duration: 3, haptics: true, sound: false }, palette: { mode: 'brand', custom: [] }, card: { finish: 'lavender-titanium', seal: true, pattern: true }, events: { mode: 'simple', overrides: {} } };
const rnd = () => crypto.randomUUID().replace(/-/g, '').slice(0, 10);
const MOMENT = { effect: 'confetti', headline: '{name}, the card is full!', message: 'Thanks for {visits} visits.', thankYouStamps: 1, selfRedeem: true };

async function studioShop(studio: unknown = null) {
  return seedShop({ config: { stamps: 4, reward: 'A free coffee', moment: studio ? { ...MOMENT, studio } : MOMENT }, design: { cardColor: '#1E1B2E', stampColor: '#C9B6FF', background: 'pattern', pattern: 'rings', symbol: 'cup' } });
}
async function fullCustomer(s: Awaited<ReturnType<typeof seedShop>>) {
  const c = new Api();
  const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
  const j = await c.call('POST', `/api/public/join/${s.joinCode}`, { cardToken: token, turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX', details: { firstName: 'Lena', consent: true } });
  const m = await s.api.call('POST', `/api/t/${s.tid}/lookup`, { code: j.card.memberCode });
  for (let i = 0; i < 4; i++) await s.api.call('POST', `/api/t/${s.tid}/visits`, { memberId: m.member.id, checkoutRef: `chk-${rnd()}` }, { 'idempotency-key': `k-${rnd()}` });
  return { token, code: j.card.memberCode as string };
}
const noSideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** Count every requestAnimationFrame call from now on (installed before the page's scripts). */
async function countFrames(ctx: BrowserContext) {
  await ctx.addInitScript(() => {
    const w = window as unknown as { __raf: number };
    w.__raf = 0;
    const orig = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => { w.__raf++; return orig(cb); };
  });
}
const frames = (page: Page) => page.evaluate(() => (window as unknown as { __raf: number }).__raf);
async function swipe(page: Page, scope = page.locator('body')) {
  const knob = scope.locator('.hp-sw-knob');
  const track = scope.locator('.hp-sw');
  // wait for the knob to settle: after a short drag it snaps back with a CSS transition, and the screen itself
  // fades in; grabbing it mid-move can miss it (seen once in CI)
  let k = (await knob.boundingBox())!;
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(100);
    const n = (await knob.boundingBox())!;
    if (Math.abs(n.x - k.x) < 0.5 && Math.abs(n.y - k.y) < 0.5) break;
    k = n;
  }
  const t = (await track.boundingBox())!;
  await page.mouse.move(k.x + k.width / 2, k.y + k.height / 2);
  await page.mouse.down();
  for (let x = 0; x <= t.width + 20; x += 18) await page.mouse.move(k.x + k.width / 2 + x, k.y + k.height / 2, { steps: 1 });
  await page.mouse.up();
}

test('studio: fits the screen, every effect and finish renders, presets set everything', async ({ page, context }, info) => {
  const s = await studioShop();
  await signIn(context, s.api);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/app/reward/studio');
  await expect(page.getByRole('heading', { level: 1, name: 'Reward Studio' })).toBeVisible();
  expect(await noSideways(page)).toBeLessThanOrEqual(0);
  if (info.project.name === 'desktop') {
    const fit = await page.evaluate(() => ({ doc: document.documentElement.scrollHeight, vh: innerHeight }));
    expect(fit.doc).toBeLessThanOrEqual(fit.vh);
  }
  // 21 effects: each tile plays its own canvas when hovered / tapped, and selecting it previews on the phone
  for (const e of EFFECTS) {
    const tile = page.locator(`[data-hp-id="reward-studio.celebration.effect-${e}"]`);
    await tile.scrollIntoViewIfNeeded();
    await tile.click();
    await expect(tile).toHaveAttribute('aria-pressed', 'true');
    await expect(tile.locator('canvas[data-hp-celebration="overlay"]')).toHaveCount(1);
    expect(await tile.locator('canvas').evaluate((c: HTMLCanvasElement) => getComputedStyle(c).pointerEvents)).toBe('none');
    await info.attach(`effect-${e}`, { body: await tile.screenshot(), contentType: 'image/png' });
  }
  // the phone's particle canvas never exceeds 2x the CSS size (DPR cap)
  const ratio = await page.locator('[data-testid="studio-phone"] canvas').first().evaluate((c: HTMLCanvasElement) => c.width / c.clientWidth).catch(() => 1);
  expect(ratio).toBeLessThanOrEqual(2);
  // 8 finishes: real metal previews; choosing one shows it on the phone's redeemed card
  await page.click('[data-hp-id="reward-studio.sections.tab-card"]');
  for (const f of FINISHES) {
    await page.click(`[data-hp-id="reward-studio.card.finish-${f}"]`);
    const card = page.locator('[data-testid="studio-phone"] .hp-mc');
    await expect(card).toHaveAttribute('data-studio-finish', f);
    await expect(card.locator('[data-testid="metal-ref"]')).toHaveText('SMPL 0000');
    await info.attach(`finish-${f}`, { body: await card.screenshot(), contentType: 'image/png' });
  }
  // presets set effect + finish together
  await page.click('[data-hp-id="reward-studio.presets.preset-executive"]');
  await page.click('[data-hp-id="reward-studio.sections.tab-celebration"]');
  await expect(page.locator('[data-hp-id="reward-studio.celebration.effect-light-burst"]')).toHaveAttribute('aria-pressed', 'true');
  await page.click('[data-hp-id="reward-studio.sections.tab-card"]');
  await expect(page.locator('[data-hp-id="reward-studio.card.finish-black-titanium"]')).toHaveAttribute('aria-checked', 'true');
  expect(await noSideways(page)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('studio preview: swipes through all six states and never redeems, messages or touches Wallet', async ({ page, context }) => {
  const s = await studioShop();
  await signIn(context, s.api);
  const calls: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/api/')) calls.push(`${r.method()} ${new URL(r.url()).pathname}`); });
  await page.goto('/app/reward/studio');
  const phone = page.locator('[data-testid="studio-phone"]');
  const flow = phone.locator('[data-testid="reward-flow"]');
  await page.click('[data-hp-id="reward-studio.preview.state-available"]');
  await expect(flow).toHaveAttribute('data-state', 'available');
  // one dot per stamp on this shop's card (4), not a fixed 8
  await expect(phone.locator('.hp-rf-dots i')).toHaveCount(4);
  await phone.locator('[data-hp-id="reward-studio.preview.open"]').click();
  await expect(flow).toHaveAttribute('data-state', 'celebrating');
  await phone.locator('[data-hp-id="reward-studio.preview.continue"]').click();
  await expect(flow).toHaveAttribute('data-state', 'swipe');
  // a short drag snaps back and changes nothing
  const knob = phone.locator('.hp-sw-knob');
  const k = (await knob.boundingBox())!;
  await page.mouse.move(k.x + 20, k.y + 20); await page.mouse.down(); await page.mouse.move(k.x + 80, k.y + 20, { steps: 4 }); await page.mouse.up();
  await expect(flow).toHaveAttribute('data-state', 'swipe');
  await swipe(page, phone);
  await expect(flow).toHaveAttribute('data-state', 'processing');
  await expect(flow).toHaveAttribute('data-state', 'redeemed', { timeout: 5000 });
  await expect(phone.locator('[data-testid="metal-status"]')).toHaveText(/Sample/);
  await page.click('[data-hp-id="reward-studio.preview.state-expired"]');
  await expect(flow).toHaveAttribute('data-state', 'expired');
  await expect(phone.locator('[data-testid="metal-remaining"]')).toContainText('Expired');
  // the keyboard route works in the preview too
  await page.click('[data-hp-id="reward-studio.preview.state-swipe"]');
  await phone.locator('.hp-sw-knob').focus();
  await page.keyboard.press('Enter');
  await expect(flow).toHaveAttribute('data-state', /processing|redeemed/);
  await page.click('[data-hp-id="reward-studio.preview.replay"]');
  await expect(flow).toHaveAttribute('data-state', 'celebrating');
  const bad = calls.filter((c) => /card\/redeem|\/redemptions|\/campaigns|\/wallet|\/automations|\/messages|\/visits/.test(c) || (/^(POST|PUT|DELETE)/.test(c)));
  expect(bad).toEqual([]);
});

test('publish -> customer: celebration, swipe, server-confirmed metal card; double submit sends one request; failure recovers', async ({ page, context }) => {
  const s = await studioShop();
  await signIn(context, s.api);
  // the owner publishes from the studio
  await page.goto('/app/reward/studio');
  await page.click('[data-hp-id="reward-studio.presets.preset-boutique"]');
  await page.click('[data-hp-id="reward-studio.header.publish"]');
  await expect(page.locator('[data-hp-id="reward-studio.header.status"]')).toContainText(/Published/);
  const cust = await fullCustomer(s);
  const cp = await context.newPage();
  let redeemPosts = 0;
  let failNext = true;
  await cp.route('**/api/public/card/redeem', async (route) => {
    redeemPosts++;
    if (failNext) { failNext = false; await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'UNAVAILABLE', message: 'The shop could not be reached.' } }) }); return; }
    await route.continue();
  });
  await cp.goto(`/card#${cust.token}`);
  const flow = cp.locator('[data-testid="reward-flow"]');
  await expect(flow).toHaveAttribute('data-state', 'celebrating');
  await cp.locator('[data-hp-id="customer-card.studio.continue"]').click();
  await expect(flow).toHaveAttribute('data-state', 'swipe');
  await swipe(cp);
  await expect(cp.locator('.hp-sw-err')).toContainText('Nothing was used');
  await expect(flow).toHaveAttribute('data-state', 'swipe');
  // retry: keyboard double press -> exactly one more request
  await cp.locator('.hp-sw-knob').focus();
  await cp.keyboard.press('Enter');
  await cp.keyboard.press('Enter').catch(() => undefined);
  await expect(flow).toHaveAttribute('data-state', 'redeemed', { timeout: 10_000 });
  expect(redeemPosts).toBe(2);
  const ref = (await cp.locator('[data-testid="metal-ref"]').textContent())!;
  expect(ref).toMatch(/^[0-9A-Z]{4} [0-9A-Z]{4}$/);
  const look = await s.api.call('GET', `/api/t/${s.tid}/redemptions/by-ref/${encodeURIComponent(ref)}`);
  expect(look.redemption.live).toBe(true);
  await expect(cp.locator('[data-testid="metal-used-at"]')).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}T/);
  // no big confetti after redemption: the reveal plays without a celebration canvas
  await expect(cp.locator('[data-hp-id="customer-card.studio.particles"] canvas')).toHaveCount(0);
  await cp.locator('[data-hp-id="customer-card.studio.done"]').click();
  await expect(flow).toHaveCount(0);
  await expect(cp.getByRole('button', { name: 'Show my reward ticket again' })).toBeVisible();
  expect(await noSideways(cp)).toBeLessThanOrEqual(0);
});

test('publish preserves a newer draft and reports the revision as published', async ({ context, page }) => {
  const s = await studioShop();
  const base = `/api/t/${s.tid}`;
  await signIn(context, s.api);
  await page.goto('/app/reward/studio');
  const status = page.locator('[data-hp-id="reward-studio.header.status"]');
  await page.click('[data-hp-id="reward-studio.presets.preset-boutique"]');
  await page.click('[data-hp-id="reward-studio.header.save-draft"]');
  await expect(status).toContainText('Draft saved');
  await page.reload();
  await expect(status).toContainText('Draft saved');
  const loaded = await s.api.call('GET', `${base}/settings`);
  await s.api.call('PUT', `${base}/settings/reward_studio`, { value: {
    draft: { ...loaded.settings.reward_studio.draft, preset: 'signature' },
    savedAt: new Date(Date.now() + 1000).toISOString(),
  } });
  await page.click('[data-hp-id="reward-studio.header.publish"]');
  await expect(status).toContainText('Published.');
  await expect(status).toContainText('saved draft was kept');
  expect((await s.api.call('GET', `${base}/program`)).program.revision.config.moment.studio.preset).toBe('boutique');
  expect((await s.api.call('GET', `${base}/settings`)).settings.reward_studio.draft.preset).toBe('signature');
});

test('cleanup and reduced motion: no canvas or animation frame left after close; reduced motion draws nothing', async ({ browser }, info) => {
  const s = await studioShop(STUDIO);
  for (const motion of ['no-preference', 'reduce'] as const) {
    const cust = await fullCustomer(s);
    const ctx = await browser.newContext({ ...(info.project.use as object), reducedMotion: motion, baseURL: BASE });
    await stubTurnstile(ctx);
    await countFrames(ctx);
    const p = await ctx.newPage();
    await p.goto(`/card#${cust.token}`);
    const flow = p.locator('[data-testid="reward-flow"]');
    await expect(flow).toHaveAttribute('data-state', 'celebrating');
    const layer = p.locator('[data-hp-id="customer-card.studio.particles"]');
    if (motion === 'reduce') {
      await p.waitForTimeout(400);
      await expect(layer).toHaveAttribute('data-state', 'idle');
      const f0 = await frames(p);
      await p.waitForTimeout(500);
      expect(await frames(p)).toBe(f0); // the library never schedules a frame under reduced motion
    } else {
      await expect(layer.locator('canvas')).toHaveCount(1);
    }
    await p.locator('[data-hp-id="customer-card.studio.keep"]').click();
    await expect(flow).toHaveCount(0);
    await expect(p.locator('canvas[data-hp-celebration]')).toHaveCount(0);
    await p.waitForTimeout(200);
    const before = await frames(p);
    await p.waitForTimeout(700);
    expect(await frames(p), `${motion}: animation frames after close`).toBe(before);
    // reopening shows the reward again without a second automatic celebration (once per cycle)
    await p.getByRole('button', { name: 'Use my reward' }).click();
    await expect(flow).toHaveAttribute('data-state', 'swipe');
    await ctx.close();
  }
});

test('a shop that never published keeps the legacy reward moment', async ({ page }) => {
  const s = await studioShop();
  const cust = await fullCustomer(s);
  await page.goto(`/card#${cust.token}`);
  await expect(page.locator('[data-testid="reward-moment"]')).toBeVisible();
  await expect(page.locator('[data-testid="reward-flow"]')).toHaveCount(0);
});
