/**
 * "The page they join on" — Ram's join page editor, its live customer phone preview and the customer join screen,
 * PORTED from the prototype (chatgpt/dist desk.js: hpJoinPageSettings, hpJoinSwitch, hpCustomerJoinMarkup,
 * hpJoinSuccessMarkup, hpJoinWalletCard, hpJoinWidgetOptions / hpJoinWidgetHints / hpJoinWidgetCard / hpJoinWidgetCode /
 * hpJoinWidgetPreview, hpJoinText, hpJoinInstagram, hpJoinMonths, hpJoinOptions; practice-brand.js hpMerchantBranding).
 * The markup, class names and data attributes are the prototype's own, so desk/proto.css draws them. Only the data
 * plumbing is ours: the shop's saved join_page + details settings and its card.
 *
 * Every shop value goes through esc(); every URL goes through safeImageUrl()/safeLinkUrl() first (https: only, or a
 * same-site path), and the Maps / Instagram links are fixed https: origins with an encodeURIComponent()'d tail.
 * Everything else is numbers and constants.
 */
import { heroColorOf, heroPatternOf, inkOn, mixHex, type CardDesign } from '../../../shared/schemas/design';
import { lowerFirst } from '../../../shared/card-model';
import { genSpecFor, genUrl, heroBandOf, logoAssetOf, type DayLayout } from '../../../shared/card-scene';
import type { Settings } from '../../../shared/schemas/settings';
import { PROTO_SYMBOLS, esc, safeImageUrl, safeLinkUrl } from '../../../shared/proto-card';
import { studioFrameParts } from './studio';
import { programmeConfig, programmePhone, setupSampleState } from './protoProgramme';
import { UI } from '../../../shared/ui-ids';

/** The prototype's join page settings (hpJoinPageSettings). */
export interface JoinSettings { headline: string; welcome: string; welcomeStamp: boolean; birthday: boolean; email: boolean; hours: string; instagram: string; address: string }
/** The shop as the join page needs it (prototype deskProgram + studioAppearance). */
export interface JoinCard { name: string; reward: string; count: number; design: CardDesign; logoUrl?: string | null }

/** Our API limits (src/shared/schemas/settings.ts). The prototype allows 160 for hours; our details.hours is 80. */
export const JOIN_LIMITS = { headline: 60, welcome: 200, hours: 80, instagram: 120, address: 160 } as const;

/** Prototype hpJoinText. */
export const joinText = (value: unknown, limit: number) => (typeof value === 'string' ? value.trim().slice(0, limit) : '');
/** Prototype hpJoinInstagram: '@handle', 'handle' or an instagram.com profile link -> 'handle' ('' when not one). */
export function joinInstagram(value: unknown): string {
  const v = joinText(value, 120);
  if (!v) return '';
  const m = /^(?:@|https:\/\/(?:www\.)?instagram\.com\/)?([a-z0-9._]{1,30})\/?$/i.exec(v);
  return m ? m[1]! : '';
}

/** Our saved sections -> the prototype's settings shape (field names: birthday = askBirthday, email = askEmail). */
export function joinSettingsFrom(jp: Settings['join_page'], det: Settings['details']): JoinSettings {
  return {
    headline: joinText(jp.headline, 60), welcome: joinText(jp.welcome, 200),
    welcomeStamp: jp.welcomeStamp === true, birthday: jp.askBirthday !== false, email: jp.askEmail === true,
    hours: joinText(det.hours, 160), instagram: joinInstagram(det.instagram), address: joinText(det.address, 160),
  };
}
/** The prototype's settings -> our two API sections. An empty headline saves our default (the API needs one). */
export function joinSettingsTo(s: JoinSettings, det: Settings['details']): { join_page: Settings['join_page']; details: Settings['details'] } {
  return {
    join_page: { headline: joinText(s.headline, 60) || 'Get your stamp card', welcome: joinText(s.welcome, 200), welcomeStamp: s.welcomeStamp, askBirthday: s.birthday, askEmail: s.email },
    details: { ...det, hours: joinText(s.hours, JOIN_LIMITS.hours), instagram: joinInstagram(s.instagram), address: joinText(s.address, 160) },
  };
}

/** Prototype hpMerchantBranding(p): the shop's logo, else its stamp symbol. */
export function merchantBranding(p: JoinCard): string {
  const logo = safeImageUrl(p.logoUrl);
  if (logo) return `<img class="hp-merchant-logo" alt="" src="${esc(logo)}">`;
  const art = PROTO_SYMBOLS[p.design.symbol] ?? PROTO_SYMBOLS.custom;
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${art}</svg>`;
}

export const JOIN_MONTHS = Array.from({ length: 12 }, (_, i) => new Intl.DateTimeFormat('en', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, i, 1))));
/** Prototype hpJoinOptions. */
export const joinOptions = (count: number, labels?: string[]) => Array.from({ length: count }, (_, i) => `<option value="${i + 1}">${esc(labels?.[i] ?? i + 1)}</option>`).join('');
/** Days in a month (the prototype rebuilds the Day list when the month changes). */
export const daysIn = (month: number | null) => (month ? new Date(Date.UTC(2024, month, 0)).getUTCDate() : 31);

/** The default welcome line when the shop leaves it empty (prototype hpCustomerJoinMarkup). */
export const joinWelcomeLine = (s: JoinSettings, p: JoinCard) => s.welcome || `Collect a stamp every paid visit. ${p.reward} after ${p.count}${p.count === 1 ? ' stamp.' : ' stamps.'}`;
export const WELCOME_BADGE = '✦ 1 welcome stamp on your first card';

/** Prototype hpJoinWalletCard: the sample Wallet card on the "You're in" screen (rewardEmbedded face, illustrative QR). */
export function joinWalletCard(p: JoinCard, o: { firstName: string; balance: number; platform?: 'apple' | 'google' }): string {
  const n = Math.max(0, Math.min(p.count, Number(o.balance) || 0));
  const f = studioFrameParts({ platform: o.platform ?? 'apple', design: p.design, shopName: p.name, title: p.name, reward: p.reward, rule: '', logoUrl: p.logoUrl, n, count: p.count, member: o.firstName, code: 'HP-SAMPLE', compact: true });
  const style = Object.entries(f.style).map(([k, v]) => `${k}:${v}`).join(';');
  return `<div class="${f.cls}" data-device="${f.device}"${style ? ` style="${esc(style)}"` : ''}>${f.inner}</div>`;
}

/** Prototype hpJoinSuccessMarkup: "You're in, {name}!" with the sample card, Wallet choice and reward tile. */
export function joinSuccessMarkup(p: JoinCard, o: { surface: 'phone' | 'page'; firstName: string; balance: number; bonus: boolean; platform?: 'apple' | 'google'; backHref?: string }): string {
  const phone = o.surface === 'phone', heading = phone ? 'h3' : 'h1', id = phone ? 'phone-join-heading' : 'join-heading';
  const n = Math.max(0, Math.min(p.count, Number(o.balance) || 0)), remaining = Math.max(0, p.count - n);
  const rewardInfo = remaining === 0 ? 'Reward ready in this preview' : `${remaining} ${remaining === 1 ? 'stamp' : 'stamps'} to go`;
  const platform = o.platform ?? 'apple';
  const choice = (key: 'apple' | 'android', name: string) => `<button type="button" class="hp-join-wallet-button" data-join-wallet="${key}" data-hp-id="${key === 'apple' ? UI.joinPage.preview.walletApple : UI.joinPage.preview.walletGoogle}" aria-label="Preview in ${name} Wallet" aria-pressed="${(key === 'apple') === (platform === 'apple')}"><i class="hp-join-wallet-symbol" aria-hidden="true"></i><strong>${name} Wallet</strong></button>`;
  const first = esc(o.firstName);
  return `<section class="hp-join-success${phone ? ' hp-join-success-phone' : ''}" aria-labelledby="${id}"><div class="hp-join-success-inner join-preview-shell join-saved">`
    + `<header class="hp-join-success-head"><div class="hp-join-success-eyebrow"><span class="hp-join-success-tag">Practice card</span><span class="hp-join-success-merchant">${esc(p.name)}</span></div>`
    + `<${heading} id="${id}">You’re in, ${first}!</${heading}><p>Here’s your stamp card preview.</p></header>`
    + `<div class="hp-join-card-stage" role="region" aria-label="Wallet card preview"><div class="studio-workspace hp-join-card-face" data-join-wallet-card>${joinWalletCard(p, { firstName: o.firstName, balance: n, platform })}</div></div>`
    + `<div class="hp-join-platform-tile"><div class="hp-join-tile-kicker">Wallet preview</div><div class="hp-join-wallet-actions" role="group" aria-label="Choose a Wallet preview">${choice('apple', 'Apple')}${choice('android', 'Google')}</div>`
    + `<p class="hp-join-wallet-feedback sr-only" aria-live="polite">Showing ${platform === 'apple' ? 'Apple' : 'Google'} Wallet preview</p></div>`
    + `<div class="hp-join-reward-tile"><div class="hp-join-tile-kicker">Your reward</div><strong>${esc(p.reward)}</strong><span>${esc(rewardInfo)}</span></div>`
    + `<div class="hp-join-success-bottom"><p class="hp-join-success-status" role="status" tabindex="-1"><span class="sr-only">Sample card ready for ${first}. </span>No real account, Wallet pass or stamp was created.${o.bonus ? '<span class="sr-only"> One welcome stamp is shown on your sample. No paid visit was recorded.</span>' : ''}</p>`
    + `<div class="hp-join-success-links"><button type="button" data-join-restart="${o.surface}" data-hp-id="${UI.joinPage.preview.tryAgain}">Try again</button>${phone ? '' : `<a href="${esc(safeLinkUrl(o.backHref) || '/app/card')}">Back to Your card</a>`}</div></div></div></section>`;
}

/**
 * Prototype hpCustomerJoinMarkup(p, {surface:'phone'}): the customer join screen inside the editor's phone. This phone
 * is a practice preview (submitting it creates nothing), so it keeps the prototype's practice wording.
 */
export function customerJoinPhoneMarkup(p: JoinCard, s: JoinSettings): string {
  const prefix = 'phone-', { address, hours, instagram } = s;
  const visit = hours || address || instagram
    ? `<aside class="join-visit" aria-labelledby="${prefix}join-visit-title"><h3 id="${prefix}join-visit-title">Visit us</h3><dl>`
      + (hours ? `<div><dt>Opening hours</dt><dd>${esc(hours)}</dd></div>` : '')
      + (address ? `<div><dt>Address</dt><dd><a href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(address)}" target="_blank" rel="noopener noreferrer">${esc(address)}</a></dd></div>` : '')
      + (instagram ? `<div><dt>Instagram</dt><dd><a href="https://www.instagram.com/${encodeURIComponent(instagram)}/" target="_blank" rel="noopener noreferrer">@${esc(instagram)}</a></dd></div>` : '')
      + '</dl></aside>'
    : '';
  const form = `<form id="${prefix}join-preview-form" data-join-form="phone">`
    + `<div class="join-field"><label for="${prefix}join-first-name">First name</label><input id="${prefix}join-first-name" name="firstName" required maxlength="40" autocomplete="off" placeholder="Sample first name" data-hp-id="${UI.joinPage.preview.firstName}"></div>`
    + (s.birthday ? '<fieldset class="join-field join-birthday"><legend>Birthday <small>Optional</small></legend><div>'
      + `<select name="month" aria-label="Birthday month" data-hp-id="${UI.joinPage.preview.birthdayMonth}"><option value="">Month</option>${joinOptions(12, JOIN_MONTHS)}</select>`
      + `<select name="day" aria-label="Birthday day" data-hp-id="${UI.joinPage.preview.birthdayDay}"><option value="">Day</option>${joinOptions(31)}</select></div></fieldset>` : '')
    + (s.email ? `<div class="join-field"><label for="${prefix}join-email">Email <small>Optional</small></label><input id="${prefix}join-email" name="customerEmail" type="email" placeholder="you@example.test" autocomplete="off" maxlength="254" data-hp-id="${UI.joinPage.preview.email}"></div>` : '')
    + `<label class="join-consent"><input type="checkbox" name="consent" required data-hp-id="${UI.joinPage.preview.consent}"><span>This is a practice card, not a real sign-up.</span></label>`
    + `<button class="join-primary" type="submit" id="${prefix}join-preview-save" data-hp-id="${UI.joinPage.preview.getCard}">Get my card</button>`
    + '<p class="join-wallet-note">No extra app needed. Wallet saving is simulated here.</p>'
    + `<details class="join-privacy"><summary data-hp-id="${UI.joinPage.preview.privacy}">Preview privacy</summary><p>Use a sample name. We don’t send or save the details you enter.</p></details>`
    + '</form>';
  return `<section class="join-preview-page hp-customer-join hp-join-embedded" aria-labelledby="${prefix}join-heading"><div class="join-preview-stack">`
    + `<header class="join-hero"><div class="join-merchant-mark">${merchantBranding(p)}</div><p class="join-merchant">${esc(p.name)}</p>`
    + `<h3 id="${prefix}join-heading" class="join-screen-title">${esc(s.headline || 'Get your stamp card')}</h3>`
    + `<p>${esc(joinWelcomeLine(s, p))}</p>`
    + (s.welcomeStamp ? `<span class="join-welcome-badge">${WELCOME_BADGE}</span>` : '') + '</header>'
    + `<article class="join-preview-shell">${form}${visit}<footer><span><b>HuhPerks</b> stamp card</span><span>Private practice preview</span></footer></article>`
    + '</div></section>';
}

// ------------------------------------------------------------------ Buttons for your website (prototype widget panel)
export type JoinWidget = 'card' | 'button' | 'outline' | 'banner' | 'corner';
export const joinWidgetOptions: [JoinWidget, string, string][] = [
  ['card', 'Your card', 'Get your card'],
  ['button', 'Button', 'Get my card'],
  ['outline', 'Outline', 'Get my card'],
  ['banner', 'Banner', 'Get your card'],
  ['corner', 'Corner', 'Get my card'],
];
export const joinWidgetHints: Record<JoinWidget, string> = { card: 'A sample of your card’s design and progress, without a customer code. If you change your card, copy the HTML again.', button: 'A bright button for an existing section of your site.', outline: 'A quieter button for a page with another main action.', banner: 'A full-width strip with your shop name and reward.', corner: 'A small floating button in the bottom-right corner.' };
const widgetFont = 'font:700 15px/1.35 system-ui,sans-serif;box-sizing:border-box;text-decoration:none;';

/**
 * The shop's live card as the website buttons draw it (card spec §4.3). The prototype hard-coded its practice brand
 * (navy #17263d, lime #b7ef20, "x/12 stamps"); these are now the card's own colours, its kind-correct sample progress
 * and the real card picture (the public Google Wallet hero for this design).
 */
export interface JoinWidgetLook {
  /** card surface (design.cardColor) and the ink that reads on it */
  card: string; ink: string;
  /** the stamp colour on the card surface (falls back to the ink when it does not read there) */
  accent: string;
  /** a button in the stamp colour on a white page and its text; `buttonEdge` is the border it gets when the stamp
   *  colour alone does not reach 3:1 against white (a light lime keeps its colour and gains a card-colour edge) */
  button: string; onButton: string; buttonEdge: string;
  /** card colour as text / border on a white page (darkened until 3:1 on white) */
  outline: string;
  /** secondary text and hairlines on the card surface */
  muted: string; line: string;
  /** "3/8 stamps", "Day 12 of 30", "50 points to a free coffee" … (sample progress) */
  progress: string;
  /** one line about the reward: "Free coffee after 8 paid visits", "A free coffee after 30 days" … */
  line2: string;
  /** absolute https: (or loopback http:) URL of the card picture, or '' for none */
  heroUrl: string;
  /** Challenge uses the same labelled vector as the card editor, not the text-free Wallet image. */
  challengeArtwork: string;
  /**
   * The hub's own pass (/app/card), drawn by the editor and snapshotted into self-contained inline-styled HTML
   * (app/pages/card/widgetSnapshot.ts snapshotCard: allow-listed tags and attributes, escaped, no script, https images
   * only). When set, "Your card" is that pass plus the call to action, so the website shows the card the hub shows.
   * Only snapshotCard output goes here: it is written into the widget as is.
   */
  cardHtml?: string;
}
const hexOk = (c: string | undefined, fb: string) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c.toUpperCase() : fb);
const lum = (hex: string) => {
  const [r, g, b] = hex.slice(1).match(/../g)!.map((x) => parseInt(x, 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** WCAG contrast ratio of two #RRGGBB colours. */
export const contrast = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/** `c` mixed toward `toward` in 10 % steps until it reaches `min`:1 against `bg` (the last step is `toward` itself). */
export function towardContrast(c: string, bg: string, toward: string, min = 3): string {
  for (let t = 0; t <= 1.0001; t += 0.1) { const m = mixHex(c, toward, Math.min(1, t)); if (contrast(m, bg) >= min) return m; }
  return toward;
}
const fmtMoney = (cents: number, currency = 'EUR') => new Intl.NumberFormat('en-IE', { style: 'currency', currency, maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
/** Kind-correct sample progress and reward line for the website card (the prototype's sample: 3 stamps in, day 12). */
export function joinWidgetProgress(kind: string, config: unknown, count: number, reward: string, currency = 'EUR'): { progress: string; line2: string } {
  const c = (config ?? {}) as Record<string, unknown>;
  const num = (v: unknown, fb: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fb);
  const str = (v: unknown, fb: string) => (typeof v === 'string' && v.trim() ? v.trim() : fb);
  switch (kind) {
    case 'challenge': {
      const challenge = programmeConfig('challenge', config);
      return { progress: `Day ${setupSampleState('challenge', challenge).day} of ${challenge.length}`, line2: `${str(c.reward, reward)} after ${challenge.length} days` };
    }
    case 'points': {
      const r = (Array.isArray(c.rewards) ? c.rewards[0] : null) as { title?: string; points?: number } | null;
      const pts = num(r?.points, 50), title = str(r?.title, reward);
      return { progress: `${pts} points to ${lowerFirst(title)}`, line2: c.earnBy === 'visit' ? `${num(c.pointsPerVisit, 10)} points every visit` : `${num(c.pointsPerEuro, 1)} ${num(c.pointsPerEuro, 1) === 1 ? 'point' : 'points'} for every ${fmtMoney(100, currency)}` };
    }
    case 'levels': {
      const ls = (Array.isArray(c.levels) ? c.levels : []) as { name?: string; after?: number; perk?: string }[];
      const next = ls[1];
      return { progress: `${ls.length || 3} levels`, line2: next ? `${str(next.name, 'Silver')} after ${num(next.after, 5)} visits` : reward };
    }
    case 'prepaid': {
      const amounts = (Array.isArray(c.amountsCents) ? c.amountsCents : [2000]) as number[];
      const bonus = num(c.bonusPercent, 0);
      return { progress: `Top up from ${fmtMoney(Math.min(...amounts), currency)}`, line2: bonus ? `${bonus}% extra on every top-up` : 'Pay from your card balance' };
    }
    case 'membership': {
      const visits = num(c.visits, 4);
      return { progress: `${visits} ${visits === 1 ? 'visit' : 'visits'} a ${c.period === 'week' ? 'week' : 'month'}`, line2: str(c.planName, reward) };
    }
    case 'visit_pack': {
      const visits = num(c.visits, 10);
      return { progress: `${visits}-visit pack`, line2: str(c.packName, reward) };
    }
    case 'coupon':
      return { progress: 'Coupon', line2: str(c.offer, reward) };
    default: { // stamps, spin
      const total = Math.max(2, Math.min(12, Math.round(count) || 6)), earned = Math.min(3, total - 1);
      return { progress: `${earned}/${total} stamps`, line2: kind === 'spin' ? `A spin after ${total} stamps` : `${reward} after ${total} paid visits` };
    }
  }
}
/**
 * The card picture for "Your card": the public, design-keyed Google Wallet hero (src/shared/card-scene.ts genUrl,
 * served by the Worker's hero-gen at /brand/wallet/gen/<v>/<file>.png), the same picture the pass carries, at the
 * sample progress. Text-free and nothing personal. '' when the design has no generated hero or the origin is unknown.
 */
export function joinHeroUrl(joinUrl: string, p: { kind: string; config: unknown; count: number; design: CardDesign; shopName: string; logoUrl?: string | null }): string {
  let origin: string;
  try { origin = new URL(joinUrl).origin; } catch { return ''; }
  const c = (p.config ?? {}) as { days?: number; layout?: string; closedWeekdays?: number[]; gift?: { on?: boolean; atStamp?: number | null; text?: string } };
  const d = p.design;
  const photo = d.background === 'photo';
  const hp = photo ? null : heroPatternOf(d);
  const challenge = p.kind === 'challenge' && c.layout ? { layout: c.layout as DayLayout, startWeekday: 0, closedWeekdays: Array.isArray(c.closedWeekdays) ? c.closedWeekdays : [] } : undefined;
  const total = p.kind === 'challenge' ? (c.days ?? 30) : Math.max(2, Math.min(12, Math.round(p.count) || 6));
  const filled = p.kind === 'challenge' ? Math.min(12, total - 1) : Math.min(3, total - 1);
  const spec = genSpecFor({
    kind: p.kind, cardColor: heroColorOf(d), stampColor: d.stampColor, symbol: d.symbol,
    ...(hp ? { pattern: hp.generator, lineColor: hp.line, lineOpacity: hp.opacity } : {}),
    stampStyle: d.stampStyle, watermark: d.watermark, shopName: p.shopName, logoAsset: logoAssetOf(p.logoUrl),
    ...(challenge ? { challenge } : {}),
    // roadmap3: the same band the pass carries (edge, halfway gift, Original artwork, photo)
    band: heroBandOf(d, p.kind === 'stamps' || p.kind === 'spin' ? c.gift ?? null : null, total),
  }, total, filled);
  return spec ? genUrl(origin, spec) : '';
}
/**
 * Reuse the artwork from the merchant's card preview. Unlike the native Wallet bitmap,
 * this includes the numbers, weekday initials or streak for the selected layout.
 * It carries no member fields or QR. Absolute asset paths also work on the merchant's site.
 */
function joinChallengeArtwork(originUrl: string, config: unknown, p: JoinCard): string {
  let origin: string;
  try {
    const url = new URL(originUrl);
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) return '';
    origin = url.origin;
  } catch { return ''; }
  const { artwork } = programmePhone({ kind: 'challenge', config, design: p.design, shopName: p.name,
    logoUrl: p.logoUrl, member: '', platform: 'google', mode: 'setup' });
  return artwork
    .replace(/^<svg /, '<svg style="display:block;width:100%;height:auto;font-family:inherit" ')
    .replace(/href="\/(?!\/)([^"]+)"/g, (_match, path: string) => `href="${esc(origin)}/${path}"`);
}
/** The colours, progress and picture the website buttons draw with, from the shop's current card. */
export function joinWidgetLook(p: { kind: string; config: unknown; count: number; reward: string; design: Pick<CardDesign, 'cardColor' | 'stampColor'>; heroUrl?: string | null; currency?: string; challengeCard?: { card: JoinCard; joinUrl: string } }): JoinWidgetLook {
  const card = hexOk(p.design.cardColor, '#14141A'), stamp = hexOk(p.design.stampColor, '#D5FF39');
  const ink = inkOn(card);
  const accent = contrast(stamp, card) >= 3 ? stamp : ink;
  const button = stamp;
  const outline = towardContrast(card, '#FFFFFF', '#111111');
  const hero = safeImageUrl(p.heroUrl ?? '');
  return {
    card, ink, accent, button, onButton: inkOn(button), outline,
    buttonEdge: contrast(stamp, '#FFFFFF') >= 3 ? stamp : outline,
    muted: towardContrast(mixHex(ink, card, 0.25), card, ink, 4.5), line: mixHex(card, ink, 0.16),
    ...joinWidgetProgress(p.kind, p.config, p.count, p.reward, p.currency),
    challengeArtwork: p.kind === 'challenge' && p.challengeCard ? joinChallengeArtwork(p.challengeCard.joinUrl, p.config, p.challengeCard.card) : '',
    heroUrl: /^(https:|http:\/\/(localhost|127\.0\.0\.1)[:/])/.test(hero) ? hero : '',
  };
}
/** The look for the prototype's own practice card (tests and callers without a shop card). */
export const defaultWidgetLook = (p: JoinCard): JoinWidgetLook => joinWidgetLook({ kind: 'stamps', config: {}, count: p.count, reward: p.reward, design: p.design });

const widgetStyles = (key: JoinWidget, l: JoinWidgetLook): string => ({
  card: l.cardHtml ? `display:block;width:100%;max-width:${cardWidth(l.cardHtml)}px;color:inherit;text-align:left;` : `display:block;width:min(100%,400px);background:${l.card};color:${l.ink};border:1px solid ${l.line};border-radius:20px;overflow:hidden;text-align:left;box-shadow:0 18px 40px -14px rgba(0,0,0,.45);`,
  button: `display:inline-flex;align-items:center;gap:12px;padding:13px 22px;min-height:46px;background:${l.button};color:${l.onButton};border:1.5px solid ${l.buttonEdge};border-radius:10px;`,
  outline: `display:inline-flex;align-items:center;gap:12px;padding:12px 21px;min-height:46px;border:1.5px solid ${l.outline};color:${l.outline};background:#fff;border-radius:10px;`,
  banner: `display:flex;width:100%;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:11px;padding:14px 18px;background:${l.card};color:${l.ink};border-radius:10px;`,
  corner: `position:fixed;right:16px;bottom:16px;z-index:10;display:inline-flex;align-items:center;gap:10px;max-width:calc(100% - 32px);min-height:46px;padding:11px 17px;background:${l.card};color:${l.ink};border:1px solid ${l.line};border-radius:999px;box-shadow:0 6px 20px rgba(0,0,0,.2);`,
})[key];
/** The pass's drawn width, from the snapshot root's `width:min(100%,<n>px)` (snapshotCard writes it). */
const cardWidth = (html: string) => { const n = Number(/^<span style="[^"]*?width:min\(100%,([\d.]+)px\)/.exec(html)?.[1]); return Number.isFinite(n) && n > 0 ? Math.round(n) : 370; };
const widgetArrow = '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h9m-4-4 4 4-4 4"/></svg>';
/** "Your card": the shop name and sample progress, the real card picture, the reward line and the call to action. */
function widgetCard(p: JoinCard, l: JoinWidgetLook): string {
  if (l.cardHtml) {
    return `<span aria-hidden="true" style="display:block;max-width:100%">${l.cardHtml}</span>`
      + `<span style="display:flex;align-items:center;justify-content:center;gap:8px;margin-top:12px;min-height:46px;padding:12px 18px;border-radius:12px;background:${l.button};color:${l.onButton};border:1.5px solid ${l.buttonEdge}">Get your card ${widgetArrow}</span>`;
  }
  const picture = l.challengeArtwork || (l.heroUrl
    ? `<img src="${esc(l.heroUrl)}" width="1032" height="812" alt="${esc(`${p.name} loyalty card`)}" style="display:block;width:100%;height:auto;aspect-ratio:1032/812;border:0">`
    : '');
  return `<span style="display:flex;justify-content:space-between;gap:12px;align-items:center;padding:16px 19px"><strong style="font-size:17px;overflow-wrap:anywhere">${esc(p.name)}</strong><span style="font-size:12px;white-space:nowrap;color:${l.accent}">${esc(l.progress)}</span></span>`
    + picture
    + `<span style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:14px 19px;color:${l.accent}"><span style="color:${l.muted};font-size:13px">${esc(l.line2)}</span><span style="display:inline-flex;align-items:center;gap:7px">Get your card ${widgetArrow}</span></span>`;
}
/**
 * Prototype hpJoinWidgetCode, pointing at the shop's real join link (?src=website, so joins count as Your website),
 * drawn in the shop's current card (`look`). Copy-paste HTML: every shop value is esc()'d, the link is https: only
 * (safeLinkUrl), there is no script and no customer token. A design change needs the code copied again.
 */
export function joinWidgetCode(key: JoinWidget, joinUrl: string, p: JoinCard, look: JoinWidgetLook = defaultWidgetLook(p)): string {
  const opt = joinWidgetOptions.find((r) => r[0] === key) ?? joinWidgetOptions[0]!;
  const safe = safeLinkUrl(joinUrl);
  // a join link that is not https: (or our own path) is never written into code a shop pastes into its website
  const url = safe ? `${safe}${safe.includes('?') ? '&' : '?'}src=website` : '#';
  const text = opt[2];
  const content = opt[0] === 'card' ? widgetCard(p, look)
    : opt[0] === 'banner' ? `<span style="min-width:0;overflow-wrap:anywhere"><strong>${esc(p.name)}</strong><small style="display:block;color:${look.muted};font-size:12px;font-weight:500">${esc(look.line2)}</small></span><span style="display:inline-flex;align-items:center;gap:8px;background:${look.accent};color:${inkOn(look.accent)};border-radius:7px;padding:8px 11px">${text}${widgetArrow}</span>`
    : text + widgetArrow;
  return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" style="${widgetFont}${widgetStyles(opt[0], look)}">${content}</a>`;
}
/** Prototype hpJoinWidgetPreview: the button on a sample site. */
export function joinWidgetPreview(key: JoinWidget, joinUrl: string, p: JoinCard, look: JoinWidgetLook = defaultWidgetLook(p)): string {
  return `<div class="join-widget-demo" data-join-widget-view="${key}">`
    + `<div class="join-widget-toolbar" aria-hidden="true"><b>${esc(p.name)}</b><span><i></i><i></i><i></i></span></div>`
    + `<div class="join-widget-canvas">${key === 'card' ? '' : '<div class="join-widget-placeholder" aria-hidden="true"><b>Good to see you.</b><i></i><i></i><i></i></div>'}`
    + `<div class="join-widget-insert">${joinWidgetCode(key, joinUrl, p, look)}</div></div></div>`;
}
