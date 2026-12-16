/**
 * celebration-lottie (15 Dec 2026): the short LottieFiles animations (public/lottie/, src/web/lib/lottie.ts).
 *  - customer card: "stamp added" plays the stamp press, "reward ready" opens the gift over the seal; each draws an
 *    <svg> that is removed when it ends, recoloured from the shop's colours, never in the way of a tap
 *  - owner /app/reward: the sample "Redeemed" receipt plays the tick; Done works while it plays
 *  - the shop's effect choice decides: Quiet gold seal plays nothing
 *  - prefers-reduced-motion: nothing is fetched or drawn
 *  - no console errors and no CSP violation anywhere (the player is lottie_light: no eval, no wasm, no workers)
 * Synthetic data, local Worker on :8788.
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { resetLocal } from './reset';
import { stubTurnstile } from './turnstile-stub';
import { Api, BASE, seedShop, signIn } from './v2-seed';

test.describe.configure({ timeout: 120_000 });
test.beforeEach(async ({ context }) => {
  resetLocal();
  await stubTurnstile(context);
});

const rnd = () => crypto.randomUUID().replace(/-/g, '').slice(0, 10);
const STAMP = '#1F7A4D';
const CARD = '#F4F1E8';

/** Record console errors, page errors and CSP violations (the event fires in the page; collected on window). */
async function watch(page: Page) {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await page.addInitScript(() => {
    (window as unknown as { __csp: string[] }).__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => (window as unknown as { __csp: string[] }).__csp.push(`${e.violatedDirective} ${e.blockedURI} ${e.sourceFile}:${e.lineNumber}:${e.columnNumber} ${e.sample}`));
  });
  const lottieRequests: string[] = [];
  page.on('request', (r) => { if (/\/lottie\/|lottie_light/.test(r.url())) lottieRequests.push(r.url()); });
  return {
    errors,
    lottieRequests,
    csp: () => page.evaluate(() => (window as unknown as { __csp: string[] }).__csp),
  };
}

async function shopWithCustomer(effect: string, stamps = 4, colours: { card: string; stamp: string } = { card: CARD, stamp: STAMP }) {
  stamps = Math.max(4, stamps);
  const s = await seedShop({ config: { stamps, reward: 'A free coffee', moment: { effect, headline: '{name}, the card is full!', message: 'Thanks for {visits} visits. Enjoy {reward}.', thankYouStamps: 0, selfRedeem: true } }, design: { cardColor: colours.card, stampColor: colours.stamp, background: 'pattern', pattern: 'rings', symbol: 'cup' } });
  const c = new Api();
  const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
  const j = await c.call('POST', `/api/public/join/${s.joinCode}`, { cardToken: token, turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX', details: { firstName: 'Lena', consent: true } });
  const m = await s.api.call('POST', `/api/t/${s.tid}/lookup`, { code: j.card.memberCode });
  const give = () => s.api.call('POST', `/api/t/${s.tid}/visits`, { memberId: m.member.id, checkoutRef: `chk-${rnd()}` }, { 'idempotency-key': `k-${rnd()}` });
  return { s, token, give };
}

const rgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;
/** fills/strokes the lottie svg uses, normalised by the browser */
const svgColours = (page: Page, hpId: string) =>
  page.locator(`[data-hp-id="${hpId}"]`).evaluate((host) => {
    const out = new Set<string>();
    host.querySelectorAll('path, rect, ellipse, circle, g').forEach((n) => {
      for (const a of ['fill', 'stroke']) {
        const v = n.getAttribute(a);
        if (v && v !== 'none' && !v.startsWith('url')) { const p = document.createElement('i'); p.style.color = v; document.body.appendChild(p); out.add(getComputedStyle(p).color); p.remove(); }
      }
    });
    return [...out];
  });

test('customer card: stamp added plays the stamp press, reward ready opens the gift; both draw an svg that is removed after', async ({ page }) => {
  const w = await watch(page);
  const { token, give } = await shopWithCustomer('confetti', 4);
  await give();
  await page.goto(`/card#${token}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('3 to go.');
  const stampHost = page.locator('[data-hp-id="customer-card.lottie.stamp"]');
  await expect(stampHost).toHaveAttribute('aria-hidden', 'true');
  expect(await stampHost.evaluate((e) => getComputedStyle(e).pointerEvents)).toBe('none');
  await expect(stampHost.locator('svg')).toHaveCount(0);

  // a stamp at the counter -> toast + stamp press
  await give();
  await expect(page.getByTestId('stamp-toast')).toBeVisible({ timeout: 9000 });
  const stampSvg = page.locator('[data-hp-id="customer-card.lottie.stamp-stamp-press-svg"]');
  await expect(stampSvg).toBeVisible({ timeout: 5000 });
  expect(await page.locator('[data-hp-id="customer-card.lottie.stamp-stamp-press"]').evaluate((e) => getComputedStyle(e).pointerEvents)).toBe('none');
  // recoloured to the shop's stamp colour (the --hp-lottie-accent token), none of the creator's purple left
  const cols = await svgColours(page, 'customer-card.lottie.stamp');
  expect(cols).toContain(rgb(STAMP));
  expect(cols).not.toContain(rgb('#8E4BBE'));
  // the page stays usable while it plays: the "Delete my card" link still takes a click
  await page.getByRole('button', { name: 'Delete my card' }).click();
  const dlg = page.getByRole('alertdialog').or(page.getByRole('dialog'));
  await expect(dlg).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dlg).toBeHidden();
  // then it is gone
  await expect(stampSvg).toHaveCount(0, { timeout: 5000 });
  await expect(stampHost).toHaveAttribute('data-lottie-result', 'played');
  await expect(stampHost.locator('.hp-lottie-layer')).toHaveCount(0);

  // fill the card -> reward moment, gift over the seal, then removed; the swipe works while it plays
  await give();
  await give();
  const moment = page.getByTestId('reward-moment');
  await expect(moment).toBeVisible({ timeout: 9000 });
  const giftSvg = page.locator('[data-hp-id="customer-card.lottie.reward-gift-unlock-svg"]');
  await expect(giftSvg).toBeVisible({ timeout: 5000 });
  const giftCols = await svgColours(page, 'customer-card.lottie.reward');
  expect(giftCols).not.toContain(rgb('#FC812F')); // the creator's orange is replaced by the seal ink token
  await expect(giftSvg).toHaveCount(0, { timeout: 6000 });
  await expect(page.locator('[data-hp-id="customer-card.lottie.reward"]')).toHaveAttribute('data-lottie-result', 'played');
  await moment.getByRole('button', { name: 'Not now, back to my card' }).click();
  await expect(moment).toBeHidden();

  expect(w.errors).toEqual([]);
  expect(await w.csp()).toEqual([]);
  expect(w.lottieRequests.some((u) => /lottie_light-[^/]+\.js$/.test(u))).toBe(true);
});

test('owner /app/reward: the sample receipt plays the tick, Done works while it plays, Quiet plays nothing', async ({ page, context }) => {
  const w = await watch(page);
  const { s } = await shopWithCustomer('confetti', 4);
  await signIn(context, s.api);
  await page.goto('/app/reward');
  await page.locator('[data-celebration-choice="confetti"]').click();
  const swipe = page.locator('#reward-swipe-input');
  await swipe.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-ticket-stage="redeemed"]')).toBeVisible();
  const tick = page.locator('[data-hp-id="reward.preview.lottie-redeemed-check-success-svg"]');
  await expect(tick).toBeVisible({ timeout: 5000 });
  const cols = await svgColours(page, 'reward.preview.lottie-redeemed');
  expect(cols).not.toContain(rgb('#2FBF71'));
  expect(cols.length).toBeGreaterThan(0);
  await expect(tick).toHaveCount(0, { timeout: 5000 });
  await expect(page.locator('[data-hp-id="reward.preview.lottie-redeemed"]')).toHaveAttribute('data-lottie-result', 'played');

  // replay and press Done while the tick is still drawing: it answers at once
  await page.locator('.full-play-moment').click();
  await swipe.focus();
  await page.keyboard.press('Enter');
  await expect(tick).toBeVisible({ timeout: 5000 });
  const t0 = Date.now();
  await page.locator('[data-hp-id="reward.preview.done"]').click();
  await expect(page.locator('[data-ticket-stage="redeemed"]')).toHaveCount(0);
  expect(Date.now() - t0).toBeLessThan(1500);
  await expect(tick).toHaveCount(0);

  // Quiet gold seal: the receipt has no animation slot at all
  await page.locator('summary[data-hp-id="reward.effect.more"]').click();
  await page.locator('[data-celebration-choice="quiet"]').click();
  await swipe.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-ticket-stage="redeemed"]')).toBeVisible();
  await page.waitForTimeout(600);
  await expect(page.locator('[data-hp-id="reward.preview.lottie-redeemed"]')).toHaveCount(0);

  expect(w.errors).toEqual([]);
  expect(await w.csp()).toEqual([]);
});

test('reduced motion: no animation is fetched or drawn on the card, the reward moment or the receipt', async ({ browser }, info) => {
  const ctx: BrowserContext = await browser.newContext({ ...(info.project.use as object), reducedMotion: 'reduce', baseURL: BASE });
  await stubTurnstile(ctx);
  const page = await ctx.newPage();
  const w = await watch(page);
  const { s, token, give } = await shopWithCustomer('finale', 4);
  await give();
  await page.goto(`/card#${token}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('3 to go.');
  await give();
  await expect(page.getByTestId('stamp-toast')).toBeVisible({ timeout: 9000 });
  await page.waitForTimeout(1500);
  await expect(page.locator('[data-hp-id="customer-card.lottie.stamp"]')).toHaveAttribute('data-lottie-result', 'reduced-motion');
  await expect(page.locator('[data-hp-id="customer-card.lottie.stamp"] svg')).toHaveCount(0);
  await give();
  await give();
  const moment = page.getByTestId('reward-moment');
  await expect(moment).toBeVisible({ timeout: 9000 });
  await page.waitForTimeout(1500);
  await expect(moment.locator('.hp-lottie svg')).toHaveCount(0);
  await expect(moment.locator('.hp-seal > svg')).toBeVisible(); // the still gift stays
  await moment.getByRole('button', { name: 'Not now, back to my card' }).click();

  await signIn(ctx, s.api);
  await page.goto('/app/reward');
  await page.locator('[data-celebration-choice="confetti"]').click();
  await page.locator('#reward-swipe-input').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-ticket-stage="redeemed"]')).toBeVisible();
  await page.waitForTimeout(800);
  await expect(page.locator('[data-hp-id="reward.preview.lottie-redeemed"]')).toHaveCount(0);

  expect(w.lottieRequests).toEqual([]);
  expect(w.errors).toEqual([]);
  expect(await w.csp()).toEqual([]);
  await ctx.close();
});

test('reward moment on a dark card: headline, message and shop name use the moment ink, not the page ink', async ({ page }) => {
  const { token, give } = await shopWithCustomer('finale', 4, { card: '#17301F', stamp: '#C6F135' });
  for (let i = 0; i < 4; i++) await give();
  await page.goto(`/card#${token}`);
  const moment = page.getByTestId('reward-moment');
  await expect(moment).toBeVisible({ timeout: 9000 });
  const c = await moment.evaluate((m) => {
    const col = (sel: string) => getComputedStyle(m.querySelector(sel) as Element).color;
    return { ink: getComputedStyle(m).color, h2: col('h2'), shop: col('.hp-moment-shop'), msg: col('h2 + p') };
  });
  expect(c.ink).toBe('rgb(255, 255, 255)');
  expect(c.h2).toBe(c.ink);
  expect(c.shop).toBe(c.ink);
  expect(c.msg).toBe(c.ink);
});
