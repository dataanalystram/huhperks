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
  // a numbered step opens the named step at that position
  await page.goto('/app/card/setup/challenge/1');
  await expect(page).toHaveURL(/\/app\/card\/setup\/challenge\/length$/);
  await expect(kicker).toHaveText(`Step 1 of ${total}`);
  await page.goto('/app/card/setup/challenge/2');
  await expect(page).toHaveURL(/\/app\/card\/setup\/challenge\/reward$/);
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
  const j = await cust.call('POST', `/api/public/join/${s.joinCode}`, { cardToken: token, turnstileToken: TT, details: { firstName: 'Maeve', consent: true, marketing: true } });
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

// design-2 viewport fit: the other signed-in studio pages fill the screen on desktop sizes (no page scroll); nothing is
// ever wider than the screen. The ported card pages (hub, designer, kind picker, reward, join page) scroll like the
// prototype (Ram, design-3), so for them only the no-sideways-overflow half holds. Runs once (desktop project) and sets
// each size itself.
const FIT = [[1280, 720], [1440, 900], [1920, 1080], [2000, 1093]] as const;
const PHONES = [[390, 844], [360, 740]] as const;
test('fit: studio pages fit desktop screens, card pages scroll; nothing overflows sideways on any size', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'desktop', 'sets its own viewport sizes');
  const s = await seedShop();
  await signIn(context, s.api);
  const SCROLLS = new Set(['/app/card', '/app/card/design', '/app/card/design/kind', '/app/reward', '/app/join-page', '/app/poster']);
  const pages = [...SCROLLS, '/app/card/setup/challenge/length', '/app/poster'];
  const wide = () => page.evaluate(() => {
    const vw = innerWidth;
    // an element clipped by an on-screen overflow:hidden/clip ancestor (the kind picker's coverflow ring) is not wider than the screen
    const clipped = (el: Element) => { for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) { const ox = getComputedStyle(a).overflowX; if (ox === 'hidden' || ox === 'clip') { const b = a.getBoundingClientRect(); if (b.left >= -1 && b.right <= vw + 1) return true; } } return false; };
    const out = [...document.querySelectorAll('body *')].filter((el) => { if (el instanceof SVGElement && el.tagName.toLowerCase() !== 'svg') return false; const r = el.getBoundingClientRect(); return r.width > 0 && (r.right > vw + 1 || r.left < -1) && getComputedStyle(el).position !== 'fixed' && !el.closest('[aria-hidden="true"]') && !clipped(el); });
    return { scrollW: document.scrollingElement!.scrollWidth, vw, n: out.length, first: out.slice(0, 3).map((e) => e.className.toString()) };
  });
  for (const [w, h] of [...FIT, ...PHONES]) {
    await page.setViewportSize({ width: w, height: h });
    for (const path of pages) {
      await page.goto(path);
      await expect(page.locator('main#main')).not.toHaveAttribute('aria-busy', 'true');
      await page.waitForTimeout(400);
      const m = await page.evaluate(() => ({ sh: document.scrollingElement!.scrollHeight, ih: innerHeight }));
      if (w >= 900 && h >= 700 && !SCROLLS.has(path)) expect(m.sh, `${w}x${h} ${path} page height`).toBeLessThanOrEqual(m.ih);
      const o = await wide();
      expect(o.scrollW, `${w}x${h} ${path} scroll width`).toBeLessThanOrEqual(o.vw);
      expect(o.n, `${w}x${h} ${path} wider than the screen: ${o.first.join(', ')}`).toBe(0);
    }
  }
  // the whole card preview (header to QR) is inside the hub's preview column on desktop
  await page.setViewportSize({ width: 2000, height: 1093 });
  await page.goto('/app/card');
  const col = await page.locator('.card-hub-preview').boundingBox();
  const card = await page.locator('.card-hub-preview .studio-wallet-preview').boundingBox();
  expect(card!.y).toBeGreaterThanOrEqual(col!.y);
  expect(card!.y + card!.height).toBeLessThanOrEqual(col!.y + col!.height + 1);
  expect(card!.width).toBeLessThanOrEqual(328 * 1.12 + 1);
  // no test-mode banner
  await expect(page.locator('.k-test-ribbon')).toHaveCount(0);
});

test('kind picker: one card in the middle, and it is the kind the page names (nine kinds round the ring)', async ({ page, context }) => {
  // design-3: the prototype's coverflow (KindChooser, card-kind.js): data-position 0 is the middle card
  const s = await seedShop();
  await signIn(context, s.api);
  await page.goto('/app/card/design/kind');
  const mid = page.locator('.studio-kind-pass[data-position="0"]');
  const seen = new Set<string>();
  for (let n = 0; n < 9; n++) {
    await expect(mid).toHaveCount(1);
    await expect(page.locator('.studio-kind-pass[aria-current="true"]')).toHaveCount(1);
    const name = (await page.locator('#studio-kind-name').textContent())!.trim();
    await expect(mid).toHaveAttribute('aria-label', `Preview ${name}`);
    await expect(mid).toHaveAttribute('aria-current', 'true');
    seen.add(name);
    await page.getByRole('button', { name: 'Next card type' }).click();
  }
  expect(seen.size).toBe(9);
});

test('Done on a setup step publishes what is set (defaults for the rest) without walking every step', async ({ page, context }) => {
  const s = await seedShop(); // a Stamps card
  await signIn(context, s.api);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const kicker = page.locator('[data-hp-id="card.setup.kicker"]');
  const done = page.locator('[data-hp-id="card.setup.done"]');
  const rev = async () => { const p = await s.api.call('GET', `/api/t/${s.tid}/program`); return p.program?.revision ?? p.revision; };
  await page.goto('/app/card/setup/visit_pack');
  await expect(kicker).toHaveText(/^Step 1 of \d+$/);
  // Back and Next stay as they were, Done sits beside Next on every step
  await expect(page.locator('[data-hp-id="card.setup.back"]')).toBeVisible();
  await expect(page.locator('[data-hp-id="card.setup.next"]')).toBeVisible();
  await expect(done).toBeVisible();
  // change one thing on step 1, then Done returns to the card designer even on first setup
  await page.locator('[data-hp-id="card.setup.page"] input[type="range"]').first().fill('12');
  await done.click();
  await expect(page).toHaveURL(/\/app\/card\/design$/, { timeout: 15_000 });
  // the server's own sentence is shown where Done lands, not lost with the page it left
  await expect(page.locator('[data-hp-id="card.designer.flash"]')).toContainText('Saved as a design. Your active card is still the stamp card.');
  // card-section fix 2: a design-only kind never replaces the shop's counter-ready Stamps card; it is kept as that
  // kind's saved design (program.kindDesigns) and the Stamps card stays active
  const design = async () => (await s.api.call('GET', `/api/t/${s.tid}/program`)).program.kindDesigns.visit_pack;
  let r = await rev();
  expect(r.kind).toBe('stamps');
  let d = await design();
  expect(d.config.visits).toBe(12);
  expect(d.config.validDays).toBe(180); // the price step was never opened: its defaults stand
  expect(d.config.priceCents).toBe(9000);
  // a later edit of the same kind: Done on a middle step goes back to the designer, with nothing to publish
  await page.goto('/app/card/setup/visit_pack/2');
  await expect(kicker).toHaveText(/^Step 2 of \d+$/);
  await expect(done).toBeVisible();
  const savedAt = d.savedAt;
  await done.click();
  await expect(page).toHaveURL(/\/app\/card\/design$/);
  d = await design();
  expect(d.config.visits).toBe(12);
  expect(d.savedAt).toBe(savedAt); // nothing changed, so nothing was saved again
  expect((await rev()).kind).toBe('stamps');
  // the phone layout keeps the actions inside the screen
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('Done in the signed-out wizard keeps the suggested settings and goes on to make the card', async ({ page }) => {
  await page.goto('/create/name');
  await page.evaluate(() => localStorage.removeItem('huhperks.wizard.v2'));
  await page.goto('/create/name');
  const done = page.locator('[data-hp-id="wizard.actions.done"]');
  await expect(done).toBeDisabled(); // the name is the one thing without a default
  await page.getByLabel('Business name').fill('Synthetic Done Cafe');
  await expect(done).toBeEnabled();
  await done.click();
  await expect(page).toHaveURL(/\/create\/(designing|save)$/);
});

test('every preview opens on Google Wallet, and the owner\'s last pick follows them to every other preview', async ({ page, context }) => {
  const s = await seedShop({ kind: 'visit_pack' });
  await signIn(context, s.api);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/app/card');
  const hubGoogle = page.locator('[data-hp-id="card.hub.preview-google"]');
  const hubApple = page.locator('[data-hp-id="card.hub.preview-apple"]');
  await expect(hubGoogle).toHaveAttribute('aria-pressed', 'true'); // Android first: Google until Apple is picked
  await expect(page.locator('.card-hub-preview .studio-phone.wallet-google')).toBeVisible();
  await page.goto('/app/card/setup/visit_pack');
  await expect(page.locator('[data-hp-id="card.setup.preview-google"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-hp-id="card.setup.preview-apple"]').click();
  // the pick is remembered in this browser: the hub, the designer and the reward preview open on Apple
  await page.goto('/app/card');
  await expect(hubApple).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.card-hub-preview .studio-phone.wallet-apple')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('huhperks.preview-platform'))).toBe('apple');
  await page.goto('/app/card/design');
  await expect(page.locator('[data-card-preview="apple"]')).toHaveAttribute('aria-pressed', 'true');
  // this shop's card is a visit pack: "When it's full" says it isn't at the counter yet and draws no preview
  await page.goto('/app/reward');
  await expect(page.locator('[data-hp-id="reward.empty.panel"]')).toBeVisible();
  await expect(page.locator('[data-hp-id="reward.preview.phone"]')).toHaveCount(0);
  await page.goto('/app/card');
  await hubGoogle.click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('huhperks.preview-platform'))).toBe('google');
  await page.goto('/app/card');
  await expect(hubGoogle).toHaveAttribute('aria-pressed', 'true');
  await hubApple.click();
  await expect(hubApple).toHaveAttribute('aria-pressed', 'true');
  await hubGoogle.click();
  await page.goto('/app/card/setup/visit_pack');
  await expect(page.locator('[data-hp-id="card.setup.preview-google"]')).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('Shop banners keep the seal whole inside the banner, the words clear of it, and nothing wider than the screen', async ({ page, context }) => {
  const s = await seedShop();
  await signIn(context, s.api);
  for (const p of ['/app/feedback', '/app/settings', '/app/station', '/app/friends', '/app/team', '/app/locations', '/app/account', '/app/billing']) { // /app/programs (What they earn) has the card section's own header, no shop banner
    await page.goto(p);
    const hero = page.locator('header.k-hero').first();
    await expect(hero).toBeVisible();
    const m = await hero.evaluate((h) => {
      const r = h.getBoundingClientRect(), c = h.querySelector('.k-coin')!.getBoundingClientRect();
      const words = [...h.querySelectorAll('h1, p, .k-back')].map((e) => e.getBoundingClientRect());
      return { inside: c.left >= r.left && c.right <= r.right + 0.5 && c.top >= r.top && c.bottom <= r.bottom + 0.5, clear: words.every((w) => w.right <= c.left + 0.5 || w.bottom <= c.top || w.top >= c.bottom), wide: document.documentElement.scrollWidth - innerWidth };
    });
    expect(m.inside, `${p}: seal inside the banner`).toBe(true);
    expect(m.clear, `${p}: words clear of the seal`).toBe(true);
    expect(m.wide, `${p}: no sideways scroll`).toBeLessThanOrEqual(0);
  }
});
