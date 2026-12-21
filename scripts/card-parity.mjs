#!/usr/bin/env node
/**
 * Card parity gate: Ram's chatgpt/ prototype (chatgpt/dist, served here) vs our app, SAME demo card, SAME viewport.
 *
 * Demo card (prototype localStorage seed / our synthetic shop): Open Shelf Books, shopping-bag stamp, 7 stamps, 3 shown,
 * reward "Free accessory", lime stamps, "Original artwork" background, member Ram, Arcade Finale.
 *
 * For each surface it crops the same card region (a CSS selector) on both sides, scales ours to the prototype crop's
 * size when they differ by more than a few pixels (pads/crops otherwise), masks the QR modules and the member code
 * under them (and the Google pass's Member ID field, the same code) (the prototype encodes its practice member HP-TEST-RAM, ours a sample member's code: different data), the reward
 * reveal's headline ("{name}, you made it!": the prototype's member Ram, ours the sample Aoife) and counts differing pixels with pixelmatch. A surface fails when
 * more than THRESHOLD (default 3 %) of its pixels differ.
 *
 * Reward surfaces (/app/reward vs #dashboard/card/full) crop the phone's SCREEN and compare the ported Wallet pass at the
 * end of the preview (the celebration itself is the Reward Studio's, owner decision 2026-12-19, and not under parity).
 *
 * Phone screens (owner decision 2026-12-19, card spec §1.9): the phone FRAME is ours (src/web/components/DevicePhone)
 * and is not under parity; the ported screen inside it is. Surfaces with `screen` compare the prototype phone's
 * padding box (inside its navy border, notch hidden) with our DevicePhone screen, chrome hidden (status bar, camera,
 * home indicator, glass), laid out at the prototype screen's size and corner radius so the same content is measured at
 * the same width. Below 900 px our join phone sits in a bottom sheet; the capture shows it inline instead.
 *
 *   node scripts/card-parity.mjs                         # every surface, 1440x900 and 390x844
 *   ONLY=hub,designer-google node scripts/card-parity.mjs
 *   BASE=http://localhost:8788 OUT=test-results/card-parity node scripts/card-parity.mjs
 *
 * Needs the app on BASE (wrangler dev) and Playwright's Chromium (CHROMIUM_PATH to use a system build).
 * Writes OUT/<w>/<surface>.png (prototype | ours | diff) and OUT/report.json. Exit 1 when any surface fails.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import sharp from 'sharp';

const BASE = process.env.BASE ?? 'http://localhost:8788';
const OUT = process.env.OUT ?? 'test-results/card-parity';
const THRESHOLD = Number(process.env.THRESHOLD ?? 0.03);
const PROTO_PORT = Number(process.env.PROTO_PORT ?? 4190);
const ROOT = path.resolve('chatgpt/dist');
const TT = 'XXXX.DUMMY.TOKEN.XXXX';
const CK = process.env.CK ?? 'test-results/card-parity/.cookie';

export const DEMO = { shopName: 'Open Shelf Books', stamps: 7, reward: 'Free accessory', member: 'Ram', design: { cardColor: '#14141A', stampColor: '#D5FF39', background: 'pattern', pattern: 'legacy', symbol: 'bag', stampStyle: 'symbol' } };
const PROTO_SEED = { step: 8, version: 2, tpl: 'retail', shop: DEMO.shopName, count: DEMO.stamps, reward: DEMO.reward, color: '#d5ff39', mark: 'custom', look: 'arcade', cardDesign: { mode: 'legacy' }, done: true, qualify: 'Eligible purchase', weeks: 3, days: 21, progress: 'progress' };

const click = (sel) => async (p) => { await p.locator(sel).first().click({ timeout: 4000 }); };
const EFFECTS = ['finale', 'foil', 'confetti', 'rain', 'fireworks', 'sparkle', 'burst', 'arcade', 'quiet'];
/** Pick an effect: the extra ones sit in the "More HuhPerks effects" disclosure; open it (never toggle it shut). */
const chooseEffect = (k) => async (p, side) => {
  await p.evaluate(() => { for (const d of document.querySelectorAll('.full-more')) d.open = true; });
  await p.locator(`[data-celebration-choice="${k}"]`).first().click({ timeout: 4000 });
  // ours: hovering an effect tile previews it on the phone; park the pointer so the capture shows the chosen one
  if (side === 'ours') await p.mouse.move(1, 1);
};
/** Enter on the swipe (the prototype's keyboard redeem), then wait. */
/** "When it's full": walk the preview to its Wallet pass step (a select of steps; older builds had one button per step). */
const toWallet = async (p) => { const sel = p.locator('select[data-hp-id="reward.preview.state"]:visible'); if (await sel.count()) await sel.first().selectOption('wallet'); else await click('[data-hp-id="reward.preview.state-wallet"]')(p); };
const redeemKey = (ms) => async (p) => { await p.locator('#reward-swipe-input').first().focus(); await p.keyboard.press('Enter'); if (ms) await p.waitForTimeout(ms); };
/** Drag the swipe knob to a fraction of the track and hold it there (pointer still down). */
const swipeTo = (f) => async (p) => {
  await p.locator('.reward-phone').first().evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await p.waitForTimeout(300);
  const el = p.locator('#reward-swipe-input').first();
  const b = await el.boundingBox();
  const y = b.y + b.height / 2, x0 = b.x + 24;
  await p.mouse.move(x0, y); await p.mouse.down();
  for (let i = 1; i <= 8; i++) await p.mouse.move(x0 + ((b.width - 49) * f * i) / 8, y);
};
/** Pause every running animation at the same moment after its start. */
const freeze = (p, ms) => p.evaluate((t) => { for (const a of document.getAnimations()) { a.pause(); a.currentTime = t; } }, ms);
export const JOIN_DEMO = { headline: 'Get your stamp card', welcome: 'One stamp every time you visit. The first one is on us.', hours: 'Tue–Sat, 9am–6pm', instagram: 'openshelfbooks', address: '12 Market Street, Limerick', welcomeStamp: true, birthday: true, email: false };
/** Type the join page settings into the editor form (same ids on both sides), switches included. */
const fillJoin = (over = {}) => async (p) => {
  const v = { ...JOIN_DEMO, ...over };
  // clear first: retyping the saved value fires no React change, while the prototype marks any input 'Not saved yet.'
  for (const k of ['headline', 'welcome', 'hours', 'instagram', 'address']) { const f = p.locator(`#join-settings-${k}`); await f.fill('', { timeout: 4000 }); await f.fill(v[k]); }
  for (const k of ['welcomeStamp', 'birthday', 'email']) await p.locator(`#join-manager-settings input[name="${k}"]`).setChecked(v[k], { force: true, timeout: 4000 });
  // no field keeps focus (our focus ring is the a11y floor's, the prototype draws its own): compare the resting form
  await p.evaluate(() => document.activeElement?.blur?.());
  await p.waitForTimeout(300);
};
/** Fill the settings, then join on the phone as Ram (consent ticked). */
const joinIn = () => async (p) => {
  await fillJoin()(p);
  await p.locator('[data-join-phone] input[name="firstName"]').fill(DEMO.member);
  await p.locator('[data-join-phone] input[name="consent"]').setChecked(true, { force: true });
  await p.locator('[data-join-phone] [type="submit"]').click();
  await p.waitForTimeout(500);
  await p.locator('[data-join-phone]').evaluate((el) => { el.scrollTop = 0; });
};
/** Save the settings, then open the customer join screen (prototype #join-preview; ours the shop's join link). */
const joinCustomer = async (p, side) => {
  await fillJoin()(p);
  // ours: Save is off when nothing changed (the values are already saved)
  const save = p.locator('#join-manager-settings [type="submit"]');
  if (await save.isEnabled()) await save.click();
  await p.waitForTimeout(1200);
  const url = side === 'ours' ? await p.locator('.join-manager-url').inputValue() : p.url().replace(/#.*$/, '#join-preview');
  await p.goto('about:blank');
  await p.goto(url, { waitUntil: 'load' });
  await p.waitForTimeout(1500);
};
/** name, prototype hash, our path, crop selector (same class on both sides: the port keeps the prototype markup), action. */
export const SURFACES = [
  { name: 'hub', platform: 'apple', proto: 'dashboard/card', ours: '/app/card', crop: '.card-hub-preview .studio-phone' },
  // The prototype's hub draws the Apple card only (desk.js deskCardHome: studioFrame(p, {platform:'apple', editor,
  // designOnly})); our hub also has a Google switch. Its reference is that same hub call with platform 'google': the
  // prototype's studioFrame draws the Google phone (no designer viewport, title "<Shop> stamp card"). The act swaps the
  // platform in the prototype's own studioFrame and draws the hub again; nothing else on the page changes.
  { name: 'hub-google', platform: 'google', proto: 'dashboard/card', ours: '/app/card', crop: '.card-hub-preview .studio-phone', snap: true, unstick: true,
    act: async (p, side) => {
      if (side !== 'proto') return;
      await p.evaluate(() => { const o = window.studioFrame; window.studioFrame = (q, opt = {}) => o(q, { ...opt, platform: 'google' }); location.hash = '#dashboard/today'; });
      await p.waitForTimeout(500);
      await p.evaluate(() => { location.hash = '#dashboard/card'; });
      await p.locator('.card-hub-preview .studio-phone[data-device="android"]').first().waitFor({ timeout: 4000 });
      // the prototype's generic Google preview rule (desk.css width:min(100%,400px)) would fill the hub column (347 px at
      // 1440); our previews keep the prototype's compact 328 px everywhere (fit.css). Compare the drawing at that width.
      await p.locator('.card-hub-preview .studio-phone').first().evaluate((el) => { el.style.width = '328px'; });
      await p.waitForTimeout(300);
    } },
  { name: 'designer-google', platform: 'google', proto: 'dashboard/card/design', ours: '/app/card/design', crop: '.studio-shared-preview .studio-phone' },
  { name: 'designer-apple', platform: 'apple', proto: 'dashboard/card/design', ours: '/app/card/design', crop: '.studio-shared-preview .studio-phone', act: click('[data-card-preview="apple"]:visible') },
  // "When it's full" (/app/reward vs #dashboard/card/full). Crop = the phone itself (.reward-phone: frame, notch, the
  // Wallet card underneath and the #full-effect overlay on top), the same element on both sides.
  //   motion 'reduce'  : prefers-reduced-motion (the prototype draws the still reveal, no particles)
  //   motion 'frame'   : motion allowed, every running animation paused at the same moment (frameMs after its start)
  //   motion 'end'     : motion allowed, finite animations run to their last frame (Playwright animations: 'disabled')
  // Owner decision 2026-12-19: the owner page offers Reward Studio celebrations only (no classic moment), so the
  // classic moment rows (reward-moment*, reward-<effect>*, swipe, confirming, redeemed) no longer apply. The Wallet
  // pass at the end of the preview is still the ported pass and stays gated (ours: the journey's Wallet pass step).
  { name: 'reward-card', platform: 'apple', proto: 'dashboard/card/full', ours: '/app/reward', crop: '.reward-phone', snap: true, act: async (p, side) => (side === 'ours' ? toWallet(p) : click('[data-reward-dismiss]:visible')(p)) },
  // ours: the Wallet pass is the last step of the preview's journey (the platform is pinned like every surface); the
  // Google alert our preview slides over the pass is ours, not the prototype's, and is hidden for the capture
  { name: 'reward-google', platform: 'google', proto: 'dashboard/card/full', ours: '/app/reward', crop: '.reward-phone', snap: true, act: async (p, side) => { if (side !== 'ours') return click('[data-celebration-wallet="android"]')(p); await toWallet(p); await p.addStyleTag({ content: '.rw-alert{display:none!important}' }); } },
  { name: 'reward-apple', platform: 'apple', proto: 'dashboard/card/full', ours: '/app/reward', crop: '.reward-phone', snap: true, act: async (p, side) => { if (side === 'ours') return toWallet(p); await click('[data-celebration-wallet="android"]')(p); await p.waitForTimeout(300); await click('[data-celebration-wallet="apple"]')(p); } },
  // The effect picker beside the phone: the Effect fieldset (five effects, "More HuhPerks effects" shut, then open).
  // The effect picker is ours (owner decision 2026-12-19: the 21 Reward Studio effects on the bento page), not a
  // ported card face: drawn for the eye (info), not counted.
  { name: 'reward-effects', platform: 'apple', info: true, proto: 'dashboard/card/full', ours: '/app/reward', crop: '#full-card-form fieldset', cropOurs: '.rw-gallery', snap: true },
  { name: 'reward-effects-more', platform: 'apple', info: true, proto: 'dashboard/card/full', ours: '/app/reward', crop: '#full-card-form fieldset', cropOurs: '.rw-gallery', snap: true, act: async (p) => { await p.evaluate(() => { for (const d of document.querySelectorAll('.full-more')) d.open = true; }); } },
  // "Which card fits your shop?" coverflow: the centre card of each of the nine kinds (a dot brings it to the middle), then the
  // whole showcase (neighbours, reflections, "Your card now" chip, title, arrows and dots).
  { name: 'kinds', platform: 'apple', proto: 'dashboard/card/kinds', ours: '/app/card/design/kind', crop: '.studio-kind-pass[data-position="0"]', snap: 'translate' },
  ...['challenge', 'spin', 'points', 'levels', 'prepaid', 'membership', 'visit_pack', 'coupon'].map((k, i) => ({ name: `kinds-${k}`, platform: 'apple', proto: 'dashboard/card/kinds', ours: '/app/card/design/kind', crop: '.studio-kind-pass[data-position="0"]', snap: 'translate', act: click(`[data-studio-kind-dot="${i + 1}"]`) })),
  // The showcase is as wide as the page: the prototype's document shows a classic 15 px scrollbar where our app shell
  // shows none, so both sides hide the document scrollbar first (same page width, same coverflow geometry).
  { name: 'kinds-gallery', platform: 'apple', proto: 'dashboard/card/kinds', ours: '/app/card/design/kind', crop: '.studio-kind-gallery', snap: true, act: async (p) => { await p.addStyleTag({ content: 'html{scrollbar-width:none}' }); await p.waitForTimeout(300); } },
  // "The page they join on" (/app/join-page vs #dashboard/card/join). Both sides get the same settings typed into the
  // form (fillJoin), so the live phone shows the same page. join-editor = the settings form, join-preview* = the phone
  // in each state the prototype has (form, form asking for email, "You're in" with the Apple and the Google card).
  { name: 'join-hero', platform: 'apple', proto: 'dashboard/card/join', ours: '/app/join-page', crop: '.join-manager-hero', snap: true },
  { name: 'join-link', platform: 'apple', unstick: true, proto: 'dashboard/card/join', ours: '/app/join-page', crop: '.join-manager-link-panel', snap: true },
  // Website buttons: drawn for the eye (info), not counted. Card spec §4.3 fixed the prototype's hard-coded practice
  // brand (navy #17263d, lime #b7ef20, "x/12 stamps"): every style now draws the shop's real card (its colours, the
  // real Wallet picture, kind-correct progress), so it differs from the prototype by design. The panel around it is
  // still the ported markup; tests/unit/join-widgets.test.ts and e2e/join-widgets.spec.ts gate the widgets themselves.
  { name: 'join-widgets', platform: 'apple', info: true, unstick: true, proto: 'dashboard/card/join', ours: '/app/join-page', crop: '.join-manager-widget-panel', snap: true },
  ...['button', 'outline', 'banner', 'corner'].map((k) => ({ name: `join-widgets-${k}`, platform: 'apple', info: true, unstick: true, proto: 'dashboard/card/join', ours: '/app/join-page', crop: '.join-manager-widget-panel', snap: true, act: click(`[data-join-widget="${k}"]`) })),
  { name: 'join-editor', platform: 'apple', proto: 'dashboard/card/join', ours: '/app/join-page', crop: '#join-manager-settings', snap: true, unstick: true, act: fillJoin() },
  { name: 'join-preview', platform: 'apple', proto: 'dashboard/card/join', ours: '/app/join-page', crop: '.join-manager-phone', snap: true, act: fillJoin() },
  { name: 'join-preview-plain', platform: 'apple', proto: 'dashboard/card/join', ours: '/app/join-page', crop: '.join-manager-phone', snap: true, act: fillJoin({ welcomeStamp: false, birthday: false, hours: '', instagram: '', address: '' }) },
  { name: 'join-preview-email', platform: 'apple', proto: 'dashboard/card/join', ours: '/app/join-page', crop: '.join-manager-phone', snap: true, act: fillJoin({ email: true }) },
  { name: 'join-preview-in', platform: 'apple', proto: 'dashboard/card/join', ours: '/app/join-page', crop: '.join-manager-phone', snap: true, act: joinIn() },
  // starts on Apple and its act picks Google on the phone, as the prototype's capture does (a press on the Wallet already
  // shown changes nothing, so the phone would stay scrolled to the buttons)
  { name: 'join-preview-in-google', platform: 'apple', proto: 'dashboard/card/join', ours: '/app/join-page', crop: '.join-manager-phone', snap: true, act: async (p) => { await joinIn()(p); await p.waitForTimeout(300); await click('[data-join-phone] [data-join-wallet="android"]')(p); } },
  // the customer's own join screen (what the poster QR opens): the prototype's #join-preview vs our /j/<code>, after
  // both sides saved the same settings. Ours opens the shop's real join link (the editor's link field).
  // The real page asks for the shop's own consent (shared/messaging-policy.ts joinConsentText, three lines) where the
  // prototype's practice page has one practice line, and first name is optional on ours: everything below the consent sits
  // lower. So the whole screen is a sheet to look at (info: drawn, not counted) and each part is gated on its own.
  { name: 'join-customer', platform: 'apple', info: true, proto: 'dashboard/card/join', ours: '/app/join-page', crop: '.join-preview-stack', snap: true, act: joinCustomer },
  { name: 'join-customer-hero', platform: 'apple', proto: 'dashboard/card/join', ours: '/app/join-page', crop: '.hp-customer-join .join-hero', snap: true, act: joinCustomer },
  { name: 'join-customer-name', platform: 'apple', proto: 'dashboard/card/join', ours: '/app/join-page', crop: '.hp-customer-join .join-field', snap: true, act: joinCustomer },
  { name: 'join-customer-birthday', platform: 'apple', proto: 'dashboard/card/join', ours: '/app/join-page', crop: '.hp-customer-join .join-birthday', snap: true, act: joinCustomer },
  { name: 'join-customer-button', platform: 'apple', proto: 'dashboard/card/join', ours: '/app/join-page', crop: '.hp-customer-join .join-primary', snap: true, act: joinCustomer },
  { name: 'join-customer-visit', platform: 'apple', proto: 'dashboard/card/join', ours: '/app/join-page', crop: '.hp-customer-join .join-visit', snap: true, act: joinCustomer },
];

// Phone screens (see the header): the prototype's phone padding box vs our DevicePhone screen.
for (const sf of SURFACES) {
  // unstick: on a phone our sticky app header would otherwise sit over the centred screen (both sides alike)
  if (sf.crop === '.reward-phone' || sf.crop === '.join-manager-phone') Object.assign(sf, { cropOurs: '.hp-phone__screen', screen: true, unstick: true });
}
// card-section (join), owner decision 2026-12-19: the join page AROUND the card is redesigned (bento editor, one
// JoinScreen for /j/<code> and the editor's phone, a "You're in" screen), so every join-* row is drawn for the eye
// (info) on the new markup, not counted. The card faces on it are the ported ones, gated by the card-* rows;
// e2e/join-success.spec.ts and e2e/join-widgets.spec.ts gate the page itself.
const JOIN_OURS = { 'join-hero': 'header.k-hero', 'join-link': '.jp-tile--link', 'join-customer': '.hpj', 'join-customer-hero': '.hpj-head', 'join-customer-name': '.hpj-field', 'join-customer-birthday': '.hpj-birthday', 'join-customer-button': '.hpj-primary', 'join-customer-visit': '.hpj-visit' };
for (const sf of SURFACES.filter((s) => s.name.startsWith('join-'))) {
  sf.info = true;
  if (JOIN_OURS[sf.name]) sf.cropOurs = JOIN_OURS[sf.name];
  // ours has no Apple/Google switch inside the phone: the wallet step follows the server's Wallet mode
  if (sf.name === 'join-preview-in-google') { const proto = sf.act; sf.act = (p, side) => (side === 'ours' ? joinIn()(p) : proto(p, side)); }
}
/** Our side of a `screen` surface: chrome hidden, the phone inline at every width, the screen at the prototype's size. */
const screenStyle = (inner) => [
  '.hp-phone__status,.hp-phone__camera,.hp-phone__home,.hp-phone__glass{visibility:hidden!important}',
  '.hp-phone-slot[data-sheet]{display:contents!important}.hp-phone-bar{display:none!important}',
  inner ? `.hp-phone__screen{width:${inner.w}px!important;height:${inner.h}px!important;max-width:none!important;max-height:none!important;right:auto!important;bottom:auto!important;border-radius:${inner.r}!important}` : '',
].join('');
const PROTO_NOTCH = '.reward-phone-notch,.join-manager-notch{visibility:hidden!important}';

// ------------------------------------------------------------------------------------------------ programme phones
// card port step 5: the eight kinds that are not Stamps (chatgpt/dist program-studio.js programmeWallet). A second test
// shop takes each kind's demo settings (src/web/app/desk/programme-demo.json: the prototype's defaults written as our
// saved config + design), published right before that kind's captures.
//   hub-<kind>               our /app/card (Apple card)            vs the prototype's setup phone (Apple) at the hub card's width
//   setup-<kind>-google|apple our /app/card/setup/<kind>          vs #dashboard/program/<id>/setup
//   designer-<kind>-google   our /app/card/design (start state)    vs #dashboard/program/<id> (the dashboard face)
// The prototype's hub only ever draws a stamp card, hence the setup phone for hub-<kind>. On a phone the 624 px Google
// phone, centred, sits right under our sticky app header, whose bottom rule then covers its top row: the setup
// captures pin sticky chrome in place (unstick), on both sides alike.
export const PROGRAMME_DEMO = JSON.parse(fs.readFileSync(path.resolve('src/web/app/desk/programme-demo.json'), 'utf8'));
export const PROGRAMME_KINDS = ['challenge', 'spin', 'points', 'levels', 'prepaid', 'membership', 'visit_pack', 'coupon'];
const protoId = (k) => (k === 'spin' ? 'wheel' : k === 'visit_pack' ? 'pack' : k);
/** The prototype hub card's width (desk.js #dashboard/card: the Apple studio phone). */
const HUB_WIDTH = 324;
const protoApple = async (p) => { await p.locator('[data-setup-platform="apple"]').first().click({ timeout: 4000 }); await p.waitForTimeout(300); };
const oursSetupApple = async (p) => { await p.locator('[data-hp-id="card.setup.preview-apple"]').first().click({ timeout: 4000 }); await p.waitForTimeout(300); };
SURFACES.push(...PROGRAMME_KINDS.flatMap((k) => {
  const id = protoId(k), shop = { kind: k, id };
  return [
    { name: `hub-${k}`, platform: 'apple', shop, proto: `dashboard/program/${id}/setup`, ours: '/app/card', crop: '[data-setup-preview] .studio-phone', cropOurs: '.card-hub-preview .studio-phone', snap: true,
      act: async (p, side) => { if (side !== 'proto') return; await protoApple(p); await p.locator('[data-setup-preview] .studio-phone').first().evaluate((el, w) => { el.style.width = `${w}px`; }, HUB_WIDTH); await p.waitForTimeout(300); } },
    // our hub's Google switch for this kind: the prototype's Google setup phone (its own Google card for the kind)
    { name: `hub-${k}-google`, platform: 'google', shop, proto: `dashboard/program/${id}/setup`, ours: '/app/card', crop: '[data-setup-preview] .studio-phone', cropOurs: '.card-hub-preview .studio-phone', snap: true },
    { name: `setup-${k}-google`, platform: 'google', shop, unstick: true, proto: `dashboard/program/${id}/setup`, ours: `/app/card/setup/${k}`, crop: '[data-setup-preview] .studio-phone', snap: true },
    { name: `setup-${k}-apple`, platform: 'apple', shop, unstick: true, proto: `dashboard/program/${id}/setup`, ours: `/app/card/setup/${k}`, crop: '[data-setup-preview] .studio-phone', snap: true, act: async (p, side) => (side === 'proto' ? protoApple(p) : oursSetupApple(p)) },
    { name: `designer-${k}-google`, platform: 'google', shop, proto: `dashboard/program/${id}`, ours: '/app/card/design', crop: '[data-programme-wallet] .studio-phone', snap: true },
  ];
}));

// feat/customer-detail: the customer's own card page (/card#…) for the same eight kinds. Ours draws the prototype's Apple
// card (desk/protoProgramme.ts customerProgrammePhone) for a real customer of the programme shop, first name 'Ram (sample)'
// like the prototype's member; the prototype side is its dashboard face (#dashboard/program/<id>, Apple) at the same
// 324 px. The prototype's dashboard face is its START state, the state a new customer of these kinds is really in.
//   Spin: the prototype draws 3 of 6 stamps as its preview, so our customer gets 3 stamps (one visit of +3) first.
//   Challenge: the prototype's dashboard face shows its sample customer on day 12; a real new customer is on day 0, so
//   that sheet is drawn for the eye (info) and not counted: the data differ, not the face.
export const CARD_CUSTOMER = { firstName: 'Ram (sample)' };
let cardCustomer = null; // { token, memberId, code }
SURFACES.push(...PROGRAMME_KINDS.map((k) => {
  const id = protoId(k), shop = { kind: k, id };
  return {
    name: `card-${k}`, platform: 'apple', shop, card: true, snap: true, ...(k === 'challenge' ? { info: true } : {}),
    proto: `dashboard/program/${id}`, ours: () => `/card#${cardCustomer.token}`,
    crop: '[data-programme-wallet] .studio-phone', cropOurs: '[data-hp-id="customer-card.plan.face"] .studio-phone',
    act: async (p, side) => {
      if (side === 'proto') {
        await p.locator('[data-programme-platform="apple"]').first().click({ timeout: 4000 });
        await p.waitForTimeout(300);
        await p.locator('[data-programme-wallet] .studio-phone').first().evaluate((el, w) => { el.style.width = `${w}px`; }, HUB_WIDTH);
        await p.waitForTimeout(300);
        return;
      }
      if (k === 'spin' && cardCustomer.spun !== true) {
        await pcall(cardCustomer.shop, 'POST', `/api/t/${cardCustomer.shop.tid}/visits`, { memberId: cardCustomer.memberId, checkoutRef: `parity-spin-${cardCustomer.memberId.slice(-8)}`, quantity: 3 }, { 'idempotency-key': `parity-spin-${cardCustomer.memberId.slice(-8)}` }).catch(() => undefined);
        cardCustomer.spun = true;
        await p.reload({ waitUntil: 'load' }); await p.waitForTimeout(1500);
      }
    },
  };
}));

async function pcall(shop, m, pth, b, extra = {}) {
  const r = await fetch(BASE + pth, { method: m, headers: { origin: BASE, 'content-type': 'application/json', cookie: shop.cookie, ...extra }, body: b ? JSON.stringify(b) : undefined });
  const t = await r.text();
  if (!r.ok) throw new Error(`${m} ${pth} ${r.status} ${t.slice(0, 200)}`);
  return t ? JSON.parse(t) : null;
}
/** A real customer of the programme shop (consented first name 'Ram (sample)'), for the card-<kind> surfaces. */
async function seedCardCustomer(shop) {
  const prog = (await pcall(shop, 'GET', `/api/t/${shop.tid}/program`)).program;
  const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
  const j = await fetch(`${BASE}/api/public/join/${prog.joinCode}`, { method: 'POST', headers: { origin: BASE, 'content-type': 'application/json', 'cf-connecting-ip': `10.78.${crypto.getRandomValues(new Uint8Array(1))[0] % 250}.9` }, body: JSON.stringify({ cardToken: token, turnstileToken: TT, details: { firstName: CARD_CUSTOMER.firstName, consent: true } }) }).then((r) => r.json());
  const m = (await pcall(shop, 'POST', `/api/t/${shop.tid}/lookup`, { code: j.card.memberCode })).member;
  return { token, memberId: m.id, code: j.card.memberCode, shop };
}

/**
 * Every preview opens on the owner's last Apple / Google pick (localStorage, Google by default), so each surface pins
 * the Wallet it compares: written into this browser context before our page loads. A surface without one fails here.
 */
const PLATFORM_KEY = 'huhperks.preview-platform';
for (const s of SURFACES) if (s.platform !== 'apple' && s.platform !== 'google') throw new Error(`surface ${s.name} pins no platform`);
async function pinPlatform(page, platform) {
  if (!page.url().startsWith(BASE)) await page.goto(BASE + '/healthz', { waitUntil: 'load' });
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [PLATFORM_KEY, platform]);
}

/** Publish one kind's demo settings to the programme test shop (the same body the designer's Publish sends). */
async function publishDemo(shop, kind) {
  const h = { origin: BASE, 'content-type': 'application/json', cookie: shop.cookie };
  const g = await fetch(`${BASE}/api/t/${shop.tid}/program`, { headers: h });
  if (!g.ok) throw new Error(`GET program ${g.status}`);
  const rev = (await g.json()).program.revision;
  const k = PROGRAMME_DEMO.kinds[kind];
  const design = { ...PROGRAMME_DEMO.design, ...(k.design ?? {}), cardName: PROGRAMME_DEMO.shopName };
  const body = { program: { template: rev.template, shopName: PROGRAMME_DEMO.shopName, accent: rev.accent, stampIcon: rev.stampIcon, stampsRequired: rev.stampsRequired, rewardText: rev.rewardText, rewardTerms: rev.rewardTerms, bookingUrl: rev.bookingUrl }, v2: { kind, config: k.config, design, placeType: rev.placeType ?? 'retail' } };
  const r = await fetch(`${BASE}/api/t/${shop.tid}/program`, { method: 'PUT', headers: h, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`PUT program ${kind} ${r.status} ${(await r.text()).slice(0, 300)}`);
}

/** True when the programme shop's current card is that kind with exactly its demo settings. */
async function demoLive(shop, kind) {
  const g = await fetch(`${BASE}/api/t/${shop.tid}/program`, { headers: { origin: BASE, cookie: shop.cookie } });
  if (!g.ok) return false;
  const rev = (await g.json()).program.revision;
  const want = PROGRAMME_DEMO.kinds[kind].config;
  return rev.kind === kind && Object.keys(want).every((k) => JSON.stringify(rev.config[k]) === JSON.stringify(want[k]));
}

function serveProto() {
  const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.gif': 'image/gif', '.json': 'application/json' };
  return http.createServer((q, r) => {
    let p = decodeURIComponent(q.url.split('?')[0]);
    if (p === '/' || p === '/reward') p = '/index.html';
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': T[path.extname(f)] ?? 'application/octet-stream' });
    fs.createReadStream(f).pipe(r);
  }).listen(PROTO_PORT);
}

async function seedOurs(ck = CK, withTid = false) {
  let cookie = fs.existsSync(ck) ? fs.readFileSync(ck, 'utf8').trim() : '';
  let saved = null;
  if (withTid && cookie) { try { saved = JSON.parse(cookie); cookie = saved.cookie; } catch { cookie = ''; } }
  if (cookie) {
    const r = await fetch(`${BASE}/api/auth/me`, { headers: { cookie, origin: BASE } });
    if (r.ok) return withTid ? saved : cookie;
    cookie = '';
  }
  // Test-only seed values (a unique sign-up email, an idempotency key, a private 10.77.x.y address for the local rate
  // limiter), drawn from the Web Crypto CSPRNG anyway so the gate script carries no insecure-random pattern.
  const rnd = () => crypto.randomUUID().replace(/-/g, '').slice(0, 6);
  const [o3, o4] = crypto.getRandomValues(new Uint8Array(2));
  const ip = `10.77.${o3 % 250}.${o4 % 250}`;
  const call = async (m, p, b, extra = {}, own = true) => {
    const r = await fetch(BASE + p, { method: m, headers: { origin: BASE, 'content-type': 'application/json', 'cf-connecting-ip': ip, ...(own && cookie ? { cookie } : {}), ...extra }, body: b ? JSON.stringify(b) : undefined });
    const sc = r.headers.get('set-cookie');
    if (own && sc && /hp_session=/.test(sc)) cookie = sc.split(';')[0];
    const t = await r.text();
    if (!r.ok) throw new Error(`${m} ${p} ${r.status} ${t.slice(0, 200)}`);
    return t ? JSON.parse(t) : null;
  };
  await call('POST', '/api/auth/signup', { email: `parity-${Date.now()}${rnd()}@example.test`, password: `pw-${crypto.randomUUID()}`, displayName: 'Demo Owner', turnstileToken: TT });
  const program = { template: 'cafe', shopName: DEMO.shopName, accent: DEMO.design.stampColor, stampIcon: 'cup', stampsRequired: DEMO.stamps, rewardText: DEMO.reward, rewardTerms: 'One stamp per eligible purchase.', bookingUrl: null };
  const moment = { effect: 'finale', headline: '{name}, you made it!', message: 'Thanks for coming back {visits} times. Your reward: {reward}.', thankYouStamps: 0, selfRedeem: true };
  const shop = await call('POST', '/api/shops', { program, v2: { kind: 'stamps', config: { stamps: DEMO.stamps, reward: DEMO.reward, earn: { cooldownHours: 0 }, moment }, design: DEMO.design, placeType: 'retail' } }, { 'idempotency-key': `k-${rnd()}${rnd()}` });
  const st = await call('POST', `/api/t/${shop.tenantId}/program/status`, { status: 'test' });
  const tok = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
  await call('POST', `/api/public/join/${st.program.joinCode}`, { cardToken: tok, turnstileToken: TT, details: { firstName: DEMO.member, consent: true } }, {}, false);
  fs.mkdirSync(path.dirname(ck), { recursive: true });
  fs.writeFileSync(ck, withTid ? JSON.stringify({ cookie, tid: shop.tenantId }) : cookie, { mode: 0o600 });
  return withTid ? { cookie, tid: shop.tenantId } : cookie;
}

/** Element box (page coords) and the QR boxes inside it, relative to the element. */
async function grab(page, sel, s = {}) {
  const loc = page.locator(sel).filter({ visible: true }).first();
  await loc.waitFor({ timeout: 8000 });
  // a crop taller than the screen (the join settings form) scrolls under sticky chrome (our app header): pin that chrome
  // in place (relative keeps its spot in the flow) so it scrolls away instead of covering the crop. Both sides alike.
  // The capture of such a crop also draws the prototype's off-screen skip link (fixed, top:-8rem) over it: hide that link.
  if (s.unstick) await loc.evaluate((el) => {
    for (const x of document.querySelectorAll('*')) if (!x.contains(el) && !el.contains(x) && getComputedStyle(x).position === 'sticky') x.style.position = 'relative';
    for (const x of document.querySelectorAll('a.skip')) x.style.visibility = 'hidden';
  });
  if (!s.fast) {
    await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => undefined);
    // centre it (a sticky column, like the reward phone, can otherwise sit half below the fold)
    const centre = () => loc.evaluate((el) => el.scrollIntoView({ block: el.getBoundingClientRect().height < innerHeight ? 'center' : 'start' }));
    if (!s.still) await centre();
    await page.waitForTimeout(600);
    if (!s.still) await centre();
  }
  // sub-pixel snap: each page puts the element at its own fractional y (what sits above it differs), which shifts how
  // every glyph inside rasterises. Move it by that fraction (< 1 px) to a whole pixel on both sides; nothing inside moves.
  // an absolutely placed element (the coverflow card) keeps its left/top: nudge it with the independent CSS translate instead
  if (s.snap === 'translate') await loc.evaluate((el) => { const r = el.getBoundingClientRect(); el.style.translate = `${-(r.x % 1)}px ${-(r.y % 1)}px`; });
  // (an element that already sits at a left/top offset, like our absolutely placed phone screen, keeps it: the fraction is
  // taken off its own offset)
  else if (s.snap) await loc.evaluate((el) => {
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el), at = (v) => (cs.position === 'static' || !Number.isFinite(parseFloat(v)) ? 0 : parseFloat(v));
    const left = at(cs.left), top = at(cs.top);
    if (cs.position === 'static') el.style.position = 'relative';
    el.style.left = `${left - (r.x % 1)}px`; el.style.top = `${top - (r.y % 1)}px`;
  });
  if (s.motion === 'frame') await freeze(page, s.frameMs ?? 500);
  // a `screen` surface on the prototype side: the phone's padding box (inside its border), as our screen has no border
  const inner = s.inner ? await loc.evaluate((el) => {
    const b = el.getBoundingClientRect(), cs = getComputedStyle(el), bw = parseFloat(cs.borderTopWidth) || 0;
    return { x: b.x + el.clientLeft, y: b.y + el.clientTop, w: el.clientWidth, h: el.clientHeight, r: `${Math.max(0, (parseFloat(cs.borderTopLeftRadius) || 0) - bw)}px` };
  }) : null;
  const png = inner
    ? await page.screenshot({ clip: { x: inner.x, y: inner.y, width: inner.w, height: inner.h }, animations: s.motion === 'frame' ? 'allow' : 'disabled' })
    : await loc.screenshot({ animations: s.motion === 'frame' ? 'allow' : 'disabled' });
  const masks = await loc.evaluate((el, inside) => {
    const b = inside ? { x: el.getBoundingClientRect().x + el.clientLeft, y: el.getBoundingClientRect().y + el.clientTop } : el.getBoundingClientRect();
    return [...el.querySelectorAll('.studio-scan-paper > svg, .studio-scan-paper > img, .kind-demo-code > svg, .kind-demo-code > img, .studio-scan span, .studio-scan small, .wallet-google-fields > div:nth-child(2) dd, .reward-ticket-reveal h2')].map((q) => { const r = q.getBoundingClientRect(); return [r.x - b.x, r.y - b.y, r.width, r.height]; });
  }, !!inner);
  return { png, masks, inner };
}

async function toRaw(png, w, h) {
  const m = await sharp(png).metadata();
  // A few pixels of rounding: pad or crop at the bottom/right instead of rescaling (rescaling blurs every edge).
  const img = Math.abs(m.width - w) <= 4 && Math.abs(m.height - h) <= 4
    ? sharp(await sharp(png).extend({ right: Math.max(0, w - m.width), bottom: Math.max(0, h - m.height), background: '#ffffff' }).png().toBuffer()).extract({ left: 0, top: 0, width: w, height: h })
    : sharp(png).resize(w, h, { fit: 'fill' });
  const { data, info } = await sharp(await img.png().toBuffer()).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
}
function paintMasks(raw, masks, sx = 1, sy = 1) {
  for (const [x, y, w, h] of masks) {
    for (let yy = Math.max(0, Math.floor(y * sy)); yy < Math.min(raw.h, Math.ceil((y + h) * sy)); yy++)
      for (let xx = Math.max(0, Math.floor(x * sx)); xx < Math.min(raw.w, Math.ceil((x + w) * sx)); xx++) {
        const i = (yy * raw.w + xx) * 4;
        raw.data[i] = 255; raw.data[i + 1] = 0; raw.data[i + 2] = 255; raw.data[i + 3] = 255;
      }
  }
}

export async function compare(protoShot, ourShot, outFile) {
  const pm = await sharp(protoShot.png).metadata();
  const om = await sharp(ourShot.png).metadata();
  const w = pm.width, h = pm.height;
  const a = await toRaw(protoShot.png, w, h);
  const b = await toRaw(ourShot.png, w, h);
  paintMasks(a, protoShot.masks);
  const near = Math.abs(om.width - w) <= 4 && Math.abs(om.height - h) <= 4;
  paintMasks(b, ourShot.masks, near ? 1 : w / om.width, near ? 1 : h / om.height);
  const diff = new PNG({ width: w, height: h });
  const bad = pixelmatch(a.data, b.data, diff.data, w, h, { threshold: 0.1, includeAA: false });
  const pct = bad / (w * h);
  const gap = 12;
  const sheet = sharp({ create: { width: w * 3 + gap * 2, height: h, channels: 4, background: '#ffffff' } }).composite([
    { input: a.data, raw: { width: w, height: h, channels: 4 }, left: 0, top: 0 },
    { input: b.data, raw: { width: w, height: h, channels: 4 }, left: w + gap, top: 0 },
    { input: PNG.sync.write(diff), left: (w + gap) * 2, top: 0 },
  ]);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  await sheet.png().toFile(outFile);
  return { pct, proto: [pm.width, pm.height], ours: [om.width, om.height] };
}

async function main() {
  const only = process.env.ONLY?.split(',');
  const sizes = (process.env.SIZES ?? '1440x900,390x844').split(',').map((s) => s.split('x').map(Number));
  const srv = serveProto();
  const cookie = await seedOurs();
  const wantProgramme = SURFACES.some((s) => s.shop && (!only || only.includes(s.name)));
  // the second test shop (programme phones): its own owner, so the stamp shop above keeps its card
  const pshop = wantProgramme ? await seedOurs(CK + '-programme', true) : null;
  // the card-<kind> customer lives in a third shop of its own: a second customer in the programme shop would change the
  // member name its hub/setup previews draw (they show the shop's newest customer, '<name> (sample)')
  const cshop = pshop && SURFACES.some((s) => s.card && (!only || only.includes(s.name))) ? await seedOurs(CK + '-cards', true) : null;
  if (cshop) cardCustomer = await seedCardCustomer(cshop);
  const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--no-proxy-server'] });
  const report = [];
  try {
    for (const [vw, vh] of sizes) {
      const mobile = vw < 600;
      for (const motion of ['reduce', 'motion']) {
        const list = SURFACES.filter((s) => (!only || only.includes(s.name)) && ((s.motion && s.motion !== 'reduce') ? 'motion' : 'reduce') === motion);
        if (!list.length) continue;
        const opts = { viewport: { width: vw, height: vh }, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1, reducedMotion: motion === 'reduce' ? 'reduce' : 'no-preference' };
        const pctx = await browser.newContext(opts);
        await pctx.addInitScript((s) => { try { if (!sessionStorage.getItem('hp-parity')) { localStorage.clear(); localStorage.setItem('huhperks-demo-v1', JSON.stringify(s)); sessionStorage.setItem('hp-parity', '1'); } } catch { /* storage off */ } }, PROTO_SEED);
        const octx = await browser.newContext(opts);
        const [cn, ...cv] = cookie.split('=');
        await octx.addCookies([{ name: cn, value: cv.join('='), url: BASE }]);
        const pp = await pctx.newPage(), op = await octx.newPage();
        let qctx = null, qp = null;
        const published = new Map(); // shop tid -> kind last published there
        if (pshop && list.some((s) => s.shop)) {
          qctx = await browser.newContext(opts);
          const [qn, ...qv] = pshop.cookie.split('=');
          await qctx.addCookies([{ name: qn, value: qv.join('='), url: BASE }]);
          // no card draft carries from one capture to the next (the designer and the stepper share one per tab)
          await qctx.addInitScript(() => { try { sessionStorage.clear(); } catch { /* storage off */ } });
          qp = await qctx.newPage();
        }
        for (const s of list) {
          const row = { surface: s.name, size: `${vw}x${vh}`, motion: s.motion ?? 'reduce' };
          try {
            // a fresh document every time: a hash-only goto would keep the prototype's in-memory state (last effect)
            await pp.goto('about:blank');
            await pp.goto(`http://127.0.0.1:${PROTO_PORT}/#${s.proto}`, { waitUntil: 'load' });
            await pp.waitForTimeout(1000);
            if (s.screen) await pp.addStyleTag({ content: PROTO_NOTCH });
            if (s.act) { await s.act(pp, 'proto'); if (!s.fast) await pp.waitForTimeout(700); }
            const a = await grab(pp, s.crop, s.screen ? { ...s, inner: true } : s);
            await pp.mouse.up().catch(() => undefined);
            const page = s.shop ? qp : op;
            const target = s.card ? cshop : pshop;
            if (s.shop && published.get(target.tid) !== s.shop.kind) { await publishDemo(target, s.shop.kind); published.set(target.tid, s.shop.kind); }
            if (s.shop) await page.goto('about:blank');
            await pinPlatform(page, s.platform);
            await page.goto(BASE + (typeof s.ours === 'function' ? s.ours() : s.ours), { waitUntil: 'load' });
            await page.waitForTimeout(1500);
            // the programme shop: make sure the page draws the kind just published (one reload if it raced the publish)
            if (s.shop && !(await demoLive(target, s.shop.kind) && await page.locator(`[data-programme-scope][data-programme="${s.shop.id}"]`).count())) {
              if (s.card) await page.waitForTimeout(2500); // the card page polls every 4 s: let it pick up the publish

              await publishDemo(target, s.shop.kind);
              await pinPlatform(page, s.platform);
              await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(1500);
            }
            // our floating "Preview" bar (DevicePhone, below 900 px) is page chrome, not ported: keep it off every capture
            await page.addStyleTag({ content: '.hp-phone-bar{visibility:hidden!important}' });
            if (s.screen) { await page.addStyleTag({ content: screenStyle(a.inner) }); await page.waitForTimeout(300); }
            if (s.act) { await s.act(page, 'ours'); if (!s.fast) await page.waitForTimeout(700); }
            const b = await grab(page, s.cropOurs ?? s.crop, s);
            await page.mouse.up().catch(() => undefined);
            const file = path.join(OUT, String(vw), `${s.name}.png`);
            Object.assign(row, await compare(a, b, file), { file });
            row.ok = row.pct <= THRESHOLD;
            if (s.info) row.info = true;
          } catch (e) {
            row.ok = false; row.error = String(e.message ?? e).slice(0, 300);
          }
          report.push(row);
          console.log(`${row.info ? 'INFO' : row.ok ? 'PASS' : 'FAIL'} ${row.size} ${s.name} ${row.pct != null ? (row.pct * 100).toFixed(2) + '%' : row.error}`);
        }
        await pctx.close(); await octx.close(); if (qctx) await qctx.close();
      }
    }
  } finally {
    await browser.close();
    srv.close();
  }
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, 'report.json');
  const prev = only && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).report ?? [] : [];
  const merged = [...prev.filter((r) => !report.some((n) => n.surface === r.surface && n.size === r.size)), ...report];
  fs.writeFileSync(file, JSON.stringify({ threshold: THRESHOLD, report: merged }, null, 1));
  if (report.some((r) => !r.ok && !r.info)) process.exit(1);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
