/**
 * "When it's full" (/app/reward, the Reward Studio merged in; 19 Dec 2026), on desktop, Pixel 7 and iPhone 14:
 *  - /app/reward/studio redirects; the page never scrolls sideways, and every one of the 21 studio effects and the
 *    8 metal finishes renders (screenshot smoke, attached to the report); presets set effect + finish together
 *  - the phone preview (beside the page on desktop, in a bottom sheet on a phone) swipes physically through every
 *    state and NEVER calls the redeem API, a message or Wallet
 *  - draft + publish: a draft survives a reload, leaving with unsaved changes asks first
 *  - publish -> a real customer: full-screen celebration, swipe, processing until the server confirms, the metal card
 *    with the server's reference; one POST for a double submit; a failed redeem recovers with the same ref
 *  - reduced motion draws no particles; closing leaves no canvas and no animation frame behind
 *  - a shop that never published a studio look gets the studio celebration of its saved classic effect (read path)
 *  - spin: the customer swipes to spin, the wheel lands on the server's prize, and the ticket names it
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

/** On a phone the preview lives in a bottom sheet: open it, run `fn`, close it again. */
async function inPhone(page: Page, fn: () => Promise<void>) {
  const open = page.locator('[data-hp-id="reward.preview.open-sheet"]');
  const narrow = (page.viewportSize()?.width ?? 1280) < 900;
  if (narrow) { await open.click(); await expect(page.locator('[data-hp-id="reward.preview.close-sheet"]')).toBeVisible(); }
  await fn();
  if (narrow) { await page.locator('[data-hp-id="reward.preview.close-sheet"]').click(); await expect(page.locator('[data-hp-id="reward.preview.close-sheet"]')).toBeHidden(); }
}
/** Save draft / Publish sit in the header on desktop and in the bottom dock on a phone. */
const action = (page: Page, name: 'publish' | 'save-draft' | 'status') => page.locator(`[data-hp-id="reward.header.${name}"]:visible, [data-hp-id="reward.dock.${name}"]:visible`).first();

test('celebration choices save without losing the fallback; preview does not save', async ({ context, page }) => {
  const shop = await studioShop(STUDIO);
  await signIn(context, shop.api);
  await page.goto('/app/reward');
  const mode = page.getByRole('combobox', { name: 'How it plays' });
  const gallery = page.locator('.rw-gallery');
  const writes: string[] = [];
  page.on('request', (r) => { if (r.method() !== 'GET' && new URL(r.url()).pathname.startsWith('/api/')) writes.push(r.url()); });
  await expect(mode.locator('option')).toHaveText(['Use one effect', 'Confetti or seasonal', 'Vary the effect', 'Seasonal effects', 'No celebration']);
  await expect(mode).toHaveValue('pick');
  const all = page.locator('.rw-all-effects');
  await expect(all).not.toHaveAttribute('open', '');
  await all.locator(':scope > summary').click();
  await expect(all).toHaveAttribute('open', '');
  const effect = (id: string) => page.locator(`[data-hp-id="reward.effect.studio-${id}"]`);
  await effect('fireworks').click();
  await expect(effect('fireworks')).toHaveAttribute('aria-checked', 'true');
  await mode.selectOption('seasonal');
  await expect(gallery).toContainText('Effect on ordinary days');
  await expect(effect('fireworks')).toHaveAttribute('aria-checked', 'true');
  for (const value of ['auto', 'surprise', 'none', 'seasonal', 'pick']) {
    await mode.selectOption(value);
    if (value === 'none') {
      await expect(page.getByText('Motion and vibration', { exact: true })).toHaveCount(0);
      await inPhone(page, async () => {
        await expect(page.getByRole('button', { name: 'Play celebration' })).toHaveCount(0);
        await expect(page.getByRole('combobox', { name: 'Preview screen' }).locator('option[value="celebrating"]')).toHaveCount(0);
        await page.getByRole('combobox', { name: 'Preview screen' }).selectOption('message');
        await expect(page.getByTestId('studio-phone').getByRole('heading', { name: 'Aoife, the card is full!' })).toBeVisible();
        await expect(page.getByTestId('studio-phone').locator('canvas')).toHaveCount(0);
      });
    }
    if (['auto', 'surprise', 'none'].includes(value)) await expect(gallery).toHaveCount(0);
    else await expect(effect('fireworks')).toHaveAttribute('aria-checked', 'true');
    expect(writes).toEqual([]);
    await action(page, 'save-draft').click();
    await expect(action(page, 'save-draft')).toBeDisabled();
    await page.reload();
    await expect(mode).toHaveValue(value);
    writes.length = 0;
  }
  expect(await noSideways(page)).toBeLessThanOrEqual(0);
});

test('page: the old studio URL redirects, no sideways scroll, every effect and finish renders, presets set everything', async ({ page, context }, info) => {
  const s = await studioShop();
  await signIn(context, s.api);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/app/reward/studio');
  await expect(page).toHaveURL(/\/app\/reward(#celebration)?$/);
  await expect(page.getByRole('heading', { level: 1, name: 'When it’s full' })).toBeVisible();
  expect(await noSideways(page)).toBeLessThanOrEqual(0);
  // desktop: the phone sits beside the page and stays in view while the page scrolls
  if (info.project.name === 'desktop') {
    const phone = page.locator('[data-hp-id="reward.preview.phone"]');
    await expect(phone).toBeVisible();
    await page.mouse.wheel(0, 1600);
    await expect.poll(async () => (await phone.boundingBox())!.y).toBeLessThan(300);
    await page.mouse.wheel(0, -1600);
  }
  const bento = page.locator('.rw-bento');
  const bounds = await bento.boundingBox();
  for (const tile of await bento.locator(':scope > .rw-tile').all()) {
    const box = await tile.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(bounds!.x - 1);
    expect(box!.x + box!.width).toBeLessThanOrEqual(bounds!.x + bounds!.width + 1);
  }
  // 21 effects: each studio tile plays its own small canvas when chosen, and choosing it switches to the studio moment
  for (const e of EFFECTS) {
    const tile = page.locator(`[data-hp-id="reward.effect.studio-${e}"]`);
    const category = tile.locator("xpath=ancestor::details[contains(@class, 'rw-category')]");
    if (await category.count()) {
      const all = page.locator('.rw-all-effects');
      if (await all.getAttribute('open') === null) await all.locator(':scope > summary').click();
      if (await category.getAttribute('open') === null) await category.locator('summary').click();
    }
    await tile.scrollIntoViewIfNeeded();
    await tile.click();
    await expect(tile).toHaveAttribute('aria-checked', 'true');
    await expect(tile.locator('canvas')).toHaveCount(1);
    expect(await tile.locator('canvas').evaluate((c: HTMLCanvasElement) => getComputedStyle(c).pointerEvents)).toBe('none');
    await info.attach(`effect-${e}`, { body: await tile.screenshot(), contentType: 'image/png' });
  }
  await expect(action(page, 'status')).toContainText('Not saved');
  // the phone's particle canvas never exceeds 2x the CSS size (DPR cap)
  const ratio = await page.locator('[data-testid="studio-phone"] canvas').first().evaluate((c: HTMLCanvasElement) => (c.clientWidth ? c.width / c.clientWidth : 1)).catch(() => 1);
  expect(ratio).toBeLessThanOrEqual(2);
  await page.locator('[data-hp-id="reward.ticket.panel"] > summary').click();
  // 8 finishes: real metal previews; choosing one shows it on the phone's redeemed card
  for (const f of FINISHES) {
    const tile = page.locator(`[data-hp-id="reward.ticket.finish-${f}"]`);
    await tile.scrollIntoViewIfNeeded();
    await tile.click();
    await expect(tile).toHaveAttribute('aria-checked', 'true');
    const card = page.locator('[data-testid="studio-phone"] .hp-mc');
    await expect(card).toHaveAttribute('data-studio-finish', f);
    await expect(card.locator('[data-testid="metal-ref"]')).toHaveText('SMPL 0000');
  }
  await inPhone(page, async () => { await info.attach('phone-redeemed', { body: await page.locator('[data-hp-id="reward.preview.phone"]').screenshot(), contentType: 'image/png' }); });
  // presets set effect + finish together
  await page.locator('[data-hp-id="reward.presets.preset-executive"]').click();
  await expect(page.locator('[data-hp-id="reward.presets.preset-executive"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('[data-hp-id="reward.effect.studio-light-burst"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('[data-hp-id="reward.ticket.finish-black-titanium"]')).toHaveAttribute('aria-checked', 'true');
  expect(await noSideways(page)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('words: tokens go into the focused field at the caret; turning swipe off shows the counter instead', async ({ page, context }) => {
  const s = await studioShop();
  await signIn(context, s.api);
  await page.goto('/app/reward');
  const head = page.locator('[data-hp-id="reward.words.headline"]');
  const msg = page.locator('[data-hp-id="reward.words.message"]');
  await head.fill('Well done !');
  await head.focus();
  await head.evaluate((el: HTMLInputElement) => el.setSelectionRange(10, 10));
  await page.locator('[data-hp-id="reward.words.token-name"]').click();
  await expect(head).toHaveValue('Well done {name}!');
  await expect(msg).toHaveValue('Thanks for {visits} visits.');
  await msg.focus();
  await msg.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(0, 0));
  await page.locator('[data-hp-id="reward.words.token-reward"]').click();
  await expect(msg).toHaveValue('{reward}Thanks for {visits} visits.');
  // swipe off: the phone shows "show this at the counter" and no swipe control
  await page.locator('[data-hp-id="ui.reward.self-redeem.toggle"], [data-hp-id="reward.self-redeem.toggle"]').first().click();
  await expect(page.locator('[data-hp-id="reward.preview.state-swipe"]')).toHaveText(/At the counter/);
  await inPhone(page, async () => {
    const phone = page.locator('[data-testid="studio-phone"]');
    await expect(phone.locator('[data-testid="reward-flow"]')).toHaveAttribute('data-state', 'swipe');
    await expect(phone.locator('.hp-sw-knob')).toHaveCount(0);
    await expect(phone.locator('.hp-rf-line')).toContainText('at the counter');
  });
});

test('draft and publish: a draft survives a reload, leaving asks first, publish goes live and clears the draft', async ({ page, context }) => {
  const s = await studioShop();
  await signIn(context, s.api);
  await page.goto('/app/reward');
  await page.locator('[data-hp-id="reward.words.headline"]').fill('Draft headline {name}');
  await expect(action(page, 'status')).toContainText('Not saved');
  // leaving with unsaved changes asks; dismissing keeps the page
  page.once('dialog', (d) => d.dismiss());
  await page.locator('[data-hp-id="reward.header.back"]').click();
  await expect(page).toHaveURL(/\/app\/reward/);
  await action(page, 'save-draft').click();
  await expect(action(page, 'status')).toContainText('Draft');
  await page.reload();
  await expect(page.locator('[data-hp-id="reward.words.headline"]')).toHaveValue('Draft headline {name}');
  const before = await s.api.call('GET', `/api/t/${s.tid}/program`);
  expect(JSON.stringify(before)).not.toContain('Draft headline');
  await action(page, 'publish').click();
  await expect(action(page, 'status')).toContainText('Published');
  const after = await s.api.call('GET', `/api/t/${s.tid}/program`);
  expect(JSON.stringify(after)).toContain('Draft headline {name}');
  const settings = await s.api.call('GET', `/api/t/${s.tid}/settings`);
  expect(JSON.stringify(settings)).toContain('"reward_studio":{"draft":null,"savedAt":null,"moment":null,"pass":null}');
});

test('preview: walks every state and never redeems, messages or touches Wallet', async ({ page, context }) => {
  const s = await studioShop();
  await signIn(context, s.api);
  const calls: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/api/')) calls.push(`${r.method()} ${new URL(r.url()).pathname}`); });
  await page.goto('/app/reward');
  await page.locator('[data-hp-id="reward.presets.preset-signature"]').click();
  await inPhone(page, async () => {
    const phone = page.locator('[data-testid="studio-phone"]');
    const flow = phone.locator('[data-testid="reward-flow"]');
    await page.locator('[data-hp-id="reward.preview.state"]').selectOption('available');
    await expect(flow).toHaveAttribute('data-state', 'available');
    // one dot per stamp on this shop's card (4), not a fixed 8
    await expect(phone.locator('.hp-rf-dots i')).toHaveCount(4);
    await phone.locator('[data-hp-id="reward-studio.preview.open"]').click();
    await expect(flow).toHaveAttribute('data-state', 'celebrating');
    await phone.locator('[data-hp-id="reward-studio.preview.continue"]').click();
    await expect(flow).toHaveAttribute('data-state', 'swipe');
    await expect(phone.locator('[data-testid="metal-status"]')).toHaveCount(0);
    await expect(phone.locator('.hp-mc')).toHaveCount(0);
    // a short drag snaps back and changes nothing
    const knob = phone.locator('.hp-sw-knob');
    const k = (await knob.boundingBox())!;
    await page.mouse.move(k.x + k.width / 2, k.y + k.height / 2); await page.mouse.down(); await page.mouse.move(k.x + k.width / 2 + 20, k.y + k.height / 2, { steps: 4 }); await page.mouse.up();
    await expect(flow).toHaveAttribute('data-state', 'swipe');
    await swipe(page, phone);
    await expect(flow).toHaveAttribute('data-state', /processing|redeemed/);
    await expect(flow).toHaveAttribute('data-state', 'redeemed', { timeout: 5000 });
    await expect(phone.locator('[data-testid="metal-status"]')).toHaveText(/Sample/);
    await page.locator('[data-hp-id="reward.preview.state"]').selectOption('expired');
    await expect(flow).toHaveAttribute('data-state', 'expired');
    await expect(phone.locator('[data-testid="metal-remaining"]')).toContainText('Expired');
    // the keyboard route works in the preview too
    await page.locator('[data-hp-id="reward.preview.state"]').selectOption('swipe');
    await phone.locator('.hp-sw-knob').focus();
    await page.keyboard.press('Enter');
    await expect(flow).toHaveAttribute('data-state', /processing|redeemed/);
    // the Wallet pass state draws the pass, on both phones
    await page.locator('[data-hp-id="reward.preview.state"]').selectOption('wallet');
    await expect(page.locator('[data-hp-id="reward.preview.wallet"]')).toBeVisible();
    await page.click('[data-hp-id="reward.preview.device-iphone"]');
    await page.click('[data-hp-id="reward.preview.device-pixel"]');
    await page.locator('[data-hp-id="reward.preview.state"]').selectOption({ label: 'Celebration' });
    await expect(flow).toHaveAttribute('data-state', 'celebrating');
  });
  const bad = calls.filter((c) => /card\/redeem|\/redemptions|\/campaigns|\/wallet|\/automations|\/messages|\/visits/.test(c) || (/^(POST|PUT|DELETE)/.test(c)));
  expect(bad).toEqual([]);
});

test('publish -> customer: celebration, swipe, server-confirmed metal card; double submit sends one request; failure recovers', async ({ page, context }) => {
  const s = await studioShop();
  await signIn(context, s.api);
  // the owner publishes from "When it's full"
  await page.goto('/app/reward');
  await page.click('[data-hp-id="reward.presets.preset-boutique"]');
  await action(page, 'publish').click();
  await expect(action(page, 'status')).toContainText(/Published/);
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

test('a shop that never published a studio look plays the studio celebration of its classic effect', async ({ page }) => {
  const s = await studioShop();
  const before = await s.api.call('GET', `/api/t/${s.tid}/program`);
  expect(JSON.stringify(before)).not.toContain('"studio"');
  const cust = await fullCustomer(s);
  await page.goto(`/card#${cust.token}`);
  const flow = page.locator('[data-testid="reward-flow"]');
  await expect(flow).toHaveAttribute('data-state', 'celebrating');
  await expect(page.locator('[data-testid="reward-moment"]')).toHaveCount(0);
  // the saved confetti plays as the studio's confetti; nothing was written to the shop
  await expect(page.locator('[data-hp-id="customer-card.studio.particles"]')).toHaveAttribute('data-effect', 'confetti');
  const after = await s.api.call('GET', `/api/t/${s.tid}/program`);
  expect(JSON.stringify(after)).not.toContain('"studio"');
});

test('spin: swipe to spin, the wheel lands on the server’s prize and the ticket names it; one spin only', async ({ page }) => {
  const s = await seedShop({ kind: 'spin', config: { stamps: 4, prizes: [{ title: 'Test espresso', odds: 'very_often' }, { title: 'Test biscuit', odds: 'often' }], moment: MOMENT }, design: { cardColor: '#1E1B2E', stampColor: '#C9B6FF', background: 'pattern', pattern: 'rings', symbol: 'cup' } });
  const cust = await fullCustomer(s);
  let redeem: { ticket: { reward: string } } | null = null;
  page.on('response', async (r) => { if (r.url().endsWith('/api/public/card/redeem') && r.ok()) redeem = await r.json(); });
  await page.goto(`/card#${cust.token}`);
  const flow = page.locator('[data-testid="reward-flow"]');
  await expect(flow).toHaveAttribute('data-state', 'celebrating');
  await page.locator('[data-hp-id="customer-card.studio.continue"]').click();
  await expect(flow).toHaveAttribute('data-state', 'swipe');
  await expect(page.locator('.hp-sw')).toContainText('Swipe to spin');
  await swipe(page);
  await expect(page.locator('[data-hp-id="customer-card.studio.wheel"]')).toBeVisible();
  await expect(flow).toHaveAttribute('data-state', 'redeemed', { timeout: 10_000 });
  // the prize is whatever the server drew in the redeem call; the page only shows it
  expect(redeem).not.toBeNull();
  const prize = redeem!.ticket.reward;
  expect(['Test espresso', 'Test biscuit']).toContain(prize);
  await expect(page.locator('.hp-rf-ticket .hp-mc')).toContainText(prize);
  await expect(page.locator('.hp-rf-lead')).toContainText('You won');
  // a second spin with a fresh reference is refused by the server
  const again = await fetch(`${BASE}/api/public/card/redeem`, { method: 'POST', headers: { origin: BASE, 'content-type': 'application/json' }, body: JSON.stringify({ cardToken: cust.token, ref: `cr-${rnd()}${rnd()}` }) });
  expect(again.status).toBe(409);
});

test('all Reward settings groups persist from the editor to the intended backend and public card', async ({ context, page }) => {
  const s = await studioShop(STUDIO);
  await signIn(context, s.api);
  await page.goto('/app/reward');
  const hp = (id: string) => page.locator(`[data-hp-id="${id}"]`);
  for (const [preset, effect, finish] of [
    ['signature', 'confetti', 'lavender-titanium'], ['luxury', 'gold-rain', 'champagne-gold'],
    ['executive', 'light-burst', 'black-titanium'], ['boutique', 'petals', 'rose-gold'],
    ['modern', 'magic-stars', 'brushed-silver'], ['playful', 'streamers', 'holographic'],
    ['minimal', 'ripple', 'midnight-chrome'], ['grand', 'grand', 'champagne-gold'],
  ]) {
    await hp(`reward.presets.preset-${preset}`).click();
    await expect(hp(`reward.presets.preset-${preset}`)).toHaveAttribute('aria-checked', 'true');
    await expect(hp(`reward.effect.studio-${effect}`)).toHaveAttribute('aria-checked', 'true');
    await expect(hp(`reward.ticket.finish-${finish}`)).toHaveAttribute('aria-checked', 'true');
  }
  await page.getByText('Motion and vibration', { exact: true }).click();
  for (const intensity of ['low', 'medium', 'high']) {
    await hp(`reward.celebration.intensity-${intensity}`).click();
    await expect(hp(`reward.celebration.intensity-${intensity}`)).toHaveAttribute('aria-checked', 'true');
  }
  await hp('reward.celebration.length').press('Home');
  await expect(hp('reward.celebration.length')).toHaveValue('2');
  await hp('reward.celebration.length').press('End');
  await expect(hp('reward.celebration.length')).toHaveValue('8');
  await hp('reward.celebration.haptics').click();
  await hp('reward.words.headline').fill('   Lovely   work, {name}! ');
  await hp('reward.words.message').fill('Your prize: ');
  await hp('reward.words.token-reward').click();
  await hp('reward.words.token-visits').click();
  await expect(hp('reward.words.message')).toHaveValue('Your prize: {reward}{visits}');
  await hp('reward.thanks.less').click();
  await expect(hp('reward.thanks.less')).toBeDisabled();
  for (let i = 0; i < 3; i++) await hp('reward.thanks.more').click();
  await expect(hp('reward.thanks.more')).toBeDisabled();
  await hp('reward.pass.toggle').click();
  await expect(hp('reward.pass.message')).toBeDisabled();
  await hp('reward.pass.toggle').click();
  await hp('reward.pass.message').fill('x'.repeat(80));
  await expect(action(page, 'publish')).toBeDisabled();
  await hp('reward.pass.message').fill('Thanks   for visiting {name}.\nYour reward is ready.');
  await inPhone(page, async () => {
    await hp('reward.preview.device-pixel').click();
    await expect(hp('reward.preview.alert')).toContainText('Thanks for visiting {name}.');
    await hp('reward.preview.device-iphone').click();
    await expect(hp('reward.preview.alert')).toHaveCount(0);
  });
  await hp('reward.ticket.panel').locator('summary').click();
  await hp('reward.ticket.finish-brushed-copper').click();
  await hp('reward.ticket.seal').click();
  await hp('reward.ticket.pattern').click();
  await hp('reward.colours.panel').locator('summary').click();
  for (const palette of ['original', 'brand', 'custom']) {
    await hp(`reward.colours.mode-${palette}`).click();
    await expect(hp(`reward.colours.mode-${palette}`)).toHaveAttribute('aria-checked', 'true');
  }
  const colours = ['#ffcc11', '#229944', '#1166aa', '#bb5599'];
  for (const [i, colour] of colours.entries()) await hp(`reward.colours.custom-${i + 1}`).fill(colour);
  await hp('reward.moments.panel').locator('summary').click();
  await hp('reward.events.mode-advanced').click();
  const events = ['first-stamp', 'halfway', 'one-left', 'unlocked', 'redeemed', 'birthday', 'level-up', 'anniversary', 'visit-milestone'];
  for (const ev of events) {
    await hp(`reward.events.${ev}-effect`).selectOption('none');
    await expect(hp(`reward.events.${ev}-intensity`)).toBeDisabled();
    await hp(`reward.events.${ev}-effect`).selectOption('ripple');
    await hp(`reward.events.${ev}-intensity`).selectOption('low');
  }
  await hp('reward.events.mode-simple').click();
  await expect(hp('reward.events.halfway-effect')).toHaveCount(0);
  await hp('reward.events.mode-advanced').click();
  await expect(hp('reward.events.halfway-effect')).toHaveValue('ripple');
  await action(page, 'save-draft').click();
  await expect(action(page, 'status')).toContainText('Draft saved');
  const sk = `/api/t/${s.tid}/settings`;
  const liveDraft = (await s.api.call('GET', sk)).settings.reward_studio;
  expect(liveDraft.moment).toMatchObject({ headline: 'Lovely work, {name}!', thankYouStamps: 3 });
  expect(liveDraft.draft).toMatchObject({
    celebration: { intensity: 'high', duration: 8, haptics: false },
    card: { finish: 'brushed-copper', seal: false, pattern: false },
    palette: { mode: 'custom', custom: colours.map(c => c.toUpperCase()) },
    events: { mode: 'advanced', overrides: Object.fromEntries(events.map(ev => [ev.replace(/-/g, '_'), { effect: 'ripple', intensity: 'low' }])) },
  });
  const cust = await fullCustomer(s);
  const api = new Api();
  const publicCard = () => api.call('POST', '/api/public/card', { cardToken: cust.token });
  expect((await publicCard()).card.moment.headline).not.toContain('Lovely work');
  await action(page, 'publish').click();
  await expect(action(page, 'status')).toContainText('Published');
  expect((await publicCard()).card.moment).toMatchObject({ headline: 'Lovely work, {name}!', studio: liveDraft.draft });
  expect((await s.api.call('GET', sk)).automations.reward_ready).toMatchObject({ enabled: true, config: { message: 'Thanks for visiting {name}. Your reward is ready.' } });
});

test('settings failures do not open an editor with guessed values; a partial publish retries only the unfinished step', async ({ context, page }) => {
  const s = await studioShop(STUDIO);
  await signIn(context, s.api);
  let blockSettings = true;
  let blockWallet = true;
  let blockDraftClear = true;
  let programWrites = 0;
  let walletWrites = 0;
  let settingsReads = 0;
  // The app shell first needs shop settings to mount the editor. Fail the editor's separate Wallet settings read.
  await page.route('**/api/t/*/settings', r => ++settingsReads > 1 && blockSettings ? r.fulfill({ status: 503, body: 'Unavailable' }) : r.continue());
  await page.route('**/api/t/*/program', r => { if (r.request().method() === 'PUT') programWrites++; return r.continue(); });
  await page.route('**/api/t/*/automations/reward_ready', r => {
    walletWrites++;
    return blockWallet ? r.fulfill({ status: 503, body: 'Unavailable' }) : r.continue();
  });
  await page.route('**/api/t/*/settings/reward_studio', r => {
    const value = r.request().postDataJSON().value;
    return blockDraftClear && value.savedAt === null ? r.fulfill({ status: 503, body: 'Unavailable' }) : r.continue();
  });
  await page.goto('/app/reward');
  await expect(page.getByText('Couldn’t load the Wallet message settings. Nothing has changed.')).toBeVisible();
  await expect(page.locator('[data-hp-id="reward.words.headline"]')).toHaveCount(0);
  for (const publish of await page.locator('[data-hp-id="reward.header.publish"]:visible, [data-hp-id="reward.dock.publish"]:visible').all()) {
    await expect(publish).toBeDisabled();
  }
  blockSettings = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  const headline = page.locator('[data-hp-id="reward.words.headline"]');
  await headline.fill('Ready for you, {name}!');
  await page.locator('[data-hp-id="reward.pass.message"]').fill('');
  await page.locator('[data-hp-id="reward.pass.toggle"]').click();
  await action(page, 'save-draft').click();
  await expect(action(page, 'status')).toContainText('Draft saved');
  await action(page, 'publish').click();
  await expect(page.getByText('The reward was published, but the Wallet message was not confirmed.', { exact: false })).toBeVisible();
  blockWallet = false;
  await action(page, 'publish').click();
  await expect(page.getByText('The customer settings are published, but the saved draft could not be cleared.', { exact: false })).toBeVisible();
  blockDraftClear = false;
  await action(page, 'publish').click();
  await expect(action(page, 'status')).toContainText('Published');
  await expect(action(page, 'publish')).toBeDisabled();
  expect(programWrites).toBe(1);
  expect(walletWrites).toBe(2);
  await page.reload();
  await expect(action(page, 'status')).toContainText('Published');
  await expect(page.locator('[data-hp-id="reward.pass.message"]')).toBeDisabled();
});

test('discard preserves published settings; enabling customer swipe requires a separate confirmation', async ({ context, page }) => {
  const s = await seedShop({ config: { stamps: 4, reward: 'A free coffee', moment: { ...MOMENT, selfRedeem: false } } });
  await signIn(context, s.api);
  await page.goto('/app/reward');
  const hp = (id: string) => page.locator(`[data-hp-id="${id}"]`);
  await hp('reward.words.headline').fill('Discard this headline');
  await action(page, 'save-draft').click();
  await expect(action(page, 'status')).toContainText('Draft saved');
  await hp('reward.header.discard').click();
  await page.getByRole('button', { name: 'Keep editing' }).click();
  await expect(hp('reward.words.headline')).toHaveValue('Discard this headline');
  await hp('reward.header.discard').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Discard', exact: true }).click();
  await expect(action(page, 'status')).toContainText('Published');
  await expect(hp('reward.words.headline')).toHaveValue(MOMENT.headline);
  const redemption = page.locator('[data-hp-id="ui.reward.self-redeem.toggle"], [data-hp-id="reward.self-redeem.toggle"]').first();
  await redemption.click();
  await action(page, 'publish').click();
  await page.getByRole('button', { name: 'Keep staff only' }).click();
  const programPath = `/api/t/${s.tid}/program`;
  expect((await s.api.call('GET', programPath)).program.revision.config.moment.selfRedeem).toBe(false);
  await action(page, 'publish').click();
  await page.getByRole('button', { name: 'Turn on swipe' }).click();
  await expect(action(page, 'status')).toContainText('Published');
  expect((await s.api.call('GET', programPath)).program.revision.config.moment.selfRedeem).toBe(true);
});
