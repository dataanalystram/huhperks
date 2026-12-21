/**
 * celebration-lottie (15 Dec 2026): the short LottieFiles animations (public/lottie/, src/web/lib/lottie.ts).
 *  - customer card: "stamp added" plays the stamp press; it draws an <svg> that is removed when it ends, recoloured
 *    from the shop's colours, never in the way of a tap
 *  - a full card opens the Reward Studio celebration (owner decision 2026-12-19: the classic moment, with its gift and
 *    receipt Lotties, is no longer shown), drawn on a canvas that is gone once it closes
 *  - owner /app/reward: the preview walks to the ticket without fetching any Lottie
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

test('customer card: stamp added plays the stamp press (an svg removed after); a full card opens the studio celebration', async ({ page }) => {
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

  // fill the card -> the studio celebration opens over the card (a canvas, never in the way), and closes cleanly
  await give();
  await give();
  const flow = page.getByTestId('reward-flow');
  await expect(flow).toHaveAttribute('data-state', 'celebrating', { timeout: 9000 });
  await expect(page.locator('[data-hp-id="customer-card.studio.particles"] canvas')).toHaveCount(1);
  await page.locator('[data-hp-id="customer-card.studio.keep"]').click();
  await expect(flow).toHaveCount(0);
  await expect(page.locator('canvas[data-hp-celebration]')).toHaveCount(0);

  expect(w.errors).toEqual([]);
  expect(await w.csp()).toEqual([]);
  expect(w.lottieRequests.some((u) => /lottie_light-[^/]+\.js$/.test(u))).toBe(true);
});

test('owner /app/reward: the preview walks to the sample ticket with no Lottie and no errors', async ({ page, context }) => {
  const w = await watch(page);
  const { s } = await shopWithCustomer('confetti', 4);
  await signIn(context, s.api);
  await page.goto('/app/reward');
  if ((page.viewportSize()?.width ?? 1280) < 900) await page.locator('[data-hp-id="reward.preview.open-sheet"]').click(); // the phone is in a sheet
  await page.locator('[data-hp-id="reward.preview.state"]').selectOption('redeemed');
  const flow = page.locator('[data-testid="studio-phone"] [data-testid="reward-flow"]');
  await expect(flow).toHaveAttribute('data-state', 'redeemed');
  await expect(flow.locator('[data-testid="metal-status"]')).toHaveText(/Sample/);
  await page.waitForTimeout(600);
  await expect(page.locator('[data-hp-id="reward.preview.lottie-redeemed"]')).toHaveCount(0);
  expect(w.lottieRequests.filter((u) => /\/lottie\//.test(u))).toEqual([]);
  expect(w.errors).toEqual([]);
  expect(await w.csp()).toEqual([]);
});

test('reduced motion: no animation is fetched or drawn on the card, the celebration or the sample ticket', async ({ browser }, info) => {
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
  const flow = page.getByTestId('reward-flow');
  await expect(flow).toBeVisible({ timeout: 9000 });
  await page.waitForTimeout(800);
  await expect(page.locator('[data-hp-id="customer-card.studio.particles"]')).toHaveAttribute('data-state', 'idle');
  await expect(page.locator('canvas[data-hp-celebration]')).toHaveCount(0);
  await page.locator('[data-hp-id="customer-card.studio.keep"]').click();

  await signIn(ctx, s.api);
  await page.goto('/app/reward');
  if ((page.viewportSize()?.width ?? 1280) < 900) await page.locator('[data-hp-id="reward.preview.open-sheet"]').click(); // the phone is in a sheet
  await page.locator('[data-hp-id="reward.preview.state"]').selectOption('redeemed');
  await expect(page.locator('[data-testid="studio-phone"] [data-testid="reward-flow"]')).toHaveAttribute('data-state', 'redeemed');
  await page.waitForTimeout(800);
  await expect(page.locator('[data-hp-id="reward.preview.lottie-redeemed"]')).toHaveCount(0);

  expect(w.lottieRequests).toEqual([]);
  expect(w.errors).toEqual([]);
  expect(await w.csp()).toEqual([]);
  await ctx.close();
});

test('reward screens on a dark card: headline, message and shop name use the screen ink, not the page ink', async ({ page }) => {
  const { token, give } = await shopWithCustomer('finale', 4, { card: '#17301F', stamp: '#C6F135' });
  for (let i = 0; i < 4; i++) await give();
  await page.goto(`/card#${token}`);
  const flow = page.getByTestId('reward-flow');
  await expect(flow).toHaveAttribute('data-state', 'celebrating', { timeout: 9000 });
  const c = await flow.evaluate((m) => {
    const col = (sel: string) => getComputedStyle(m.querySelector(sel) as Element).color;
    return { ink: getComputedStyle(m).color, h2: col('h2'), shop: col('.hp-rf-kicker'), msg: col('.hp-rf-line') };
  });
  expect(c.ink).toBe('rgb(255, 255, 255)');
  expect(c.h2).toBe(c.ink);
  expect(c.shop).toBe(c.ink);
  expect(c.msg).toBe(c.ink);
});
