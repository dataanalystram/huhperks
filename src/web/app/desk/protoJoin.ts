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
import type { CardDesign } from '../../../shared/schemas/design';
import type { Settings } from '../../../shared/schemas/settings';
import { PROTO_SYMBOLS, esc, safeImageUrl, safeLinkUrl } from '../../../shared/proto-card';
import { studioFrameParts } from './studio';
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
  ['card', 'Your card', 'Get your stamp card'],
  ['button', 'Button', 'Get my stamp card'],
  ['outline', 'Outline', 'Get my stamp card'],
  ['banner', 'Banner', 'Get your stamp card'],
  ['corner', 'Corner', 'Get my stamp card'],
];
export const joinWidgetHints: Record<JoinWidget, string> = { card: 'Show a sample card and its reward before visitors join.', button: 'A bright button for an existing section of your site.', outline: 'A quieter button for a page with another main action.', banner: 'A full-width strip with your shop name and reward.', corner: 'A small floating button in the bottom-right corner.' };
const widgetFont = 'font:700 15px/1.35 system-ui,sans-serif;box-sizing:border-box;text-decoration:none;';
const widgetStyles: Record<JoinWidget, string> = {
  card: 'display:block;width:min(100%,400px);background:#17263d;color:#fff;border:1px solid #293d59;border-radius:20px;overflow:hidden;text-align:left;box-shadow:0 12px 30px #17263d29;',
  button: 'display:inline-flex;align-items:center;gap:12px;padding:13px 22px;min-height:46px;background:#b7ef20;color:#192840;border-radius:10px;',
  outline: 'display:inline-flex;align-items:center;gap:12px;padding:12px 21px;min-height:46px;border:1.5px solid #192840;color:#192840;background:#fff;border-radius:10px;',
  banner: 'display:flex;width:100%;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:11px;padding:14px 18px;background:#17263d;color:#fff;border-radius:10px;',
  corner: 'position:fixed;right:16px;bottom:16px;z-index:10;display:inline-flex;align-items:center;gap:10px;max-width:calc(100% - 32px);min-height:46px;padding:11px 17px;background:#17263d;color:#fff;border:1px solid #31435b;border-radius:999px;box-shadow:0 6px 20px #17263d33;',
};
const widgetArrow = '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h9m-4-4 4 4-4 4"/></svg>';
function widgetCard(p: JoinCard): string {
  const total = Math.max(2, Math.min(12, Number(p.count) || 6)), earned = Math.min(3, total - 1);
  // a logo is a remote image: the copied HTML draws the stamp symbol instead (prototype hpMerchantBranding(p,'stamp'))
  const mark = merchantBranding({ ...p, logoUrl: null }).replace('<svg ', '<svg style="width:100%;height:100%" ');
  const slots = Array.from({ length: total }, (_, i) => {
    const filled = i < earned, last = i === total - 1;
    return `<span class="join-widget-slot" style="position:relative;display:grid;place-items:center;width:min(100%,52px);aspect-ratio:1;border-radius:50%;border:1px ${filled ? 'solid #b7ef20;background:#b7ef20;color:#17263d' : 'dashed #8092aa;color:#e6edf6'};font:700 11px system-ui">${filled ? `<span style="display:grid;width:49%;aspect-ratio:1">${mark}</span>` : last ? '&#10022;' : i + 1}</span>`;
  }).join('');
  const cols = Math.ceil(total / 2);
  return `<span style="display:flex;justify-content:space-between;gap:12px;align-items:center;padding:16px 19px"><strong style="font-size:17px;overflow-wrap:anywhere">${esc(p.name)}</strong><span style="font-size:12px;white-space:nowrap;color:#c5f747">${earned}/${total} stamps</span></span>`
    + `<span aria-hidden="true" style="display:grid;grid-template-columns:repeat(${cols},minmax(0,1fr));justify-items:center;gap:11px;padding:14px 19px;background-color:#1d304b;background-image:linear-gradient(90deg,#ffffff10 1px,transparent 1px),linear-gradient(#ffffff10 1px,transparent 1px);background-size:15px 15px">${slots}</span>`
    + `<span style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:14px 19px;color:#c5f747"><span style="color:#e4ebf6;font-size:13px">${esc(p.reward)}</span><span style="display:inline-flex;align-items:center;gap:7px">Get your card ${widgetArrow}</span></span>`;
}
/** Prototype hpJoinWidgetCode, pointing at the shop's real join link (?src=website, so joins count as Your website). */
export function joinWidgetCode(key: JoinWidget, joinUrl: string, p: JoinCard): string {
  const opt = joinWidgetOptions.find((r) => r[0] === key) ?? joinWidgetOptions[0]!;
  const safe = safeLinkUrl(joinUrl);
  // a join link that is not https: (or our own path) is never written into code a shop pastes into its website
  const url = safe ? `${safe}${safe.includes('?') ? '&' : '?'}src=website` : '#';
  const text = opt[2];
  const content = key === 'card' ? widgetCard(p)
    : key === 'banner' ? `<span style="min-width:0;overflow-wrap:anywhere"><strong>${esc(p.name)}</strong><small style="display:block;color:#d4deed;font-size:12px;font-weight:500">${esc(p.reward)} after ${esc(p.count)} paid visits</small></span><span style="display:inline-flex;align-items:center;gap:8px;background:#b7ef20;color:#17263d;border-radius:7px;padding:8px 11px">${text}${widgetArrow}</span>`
    : text + widgetArrow;
  return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" style="${widgetFont}${widgetStyles[opt[0]]}">${content}</a>`;
}
/** Prototype hpJoinWidgetPreview: the button on a sample site. */
export function joinWidgetPreview(key: JoinWidget, joinUrl: string, p: JoinCard): string {
  return `<div class="join-widget-demo" data-join-widget-view="${key}">`
    + `<div class="join-widget-toolbar" aria-hidden="true"><b>${esc(p.name)}</b><span><i></i><i></i><i></i></span></div>`
    + `<div class="join-widget-canvas">${key === 'card' ? '' : '<div class="join-widget-placeholder" aria-hidden="true"><b>Good to see you.</b><i></i><i></i><i></i></div>'}`
    + `<div class="join-widget-insert">${joinWidgetCode(key, joinUrl, p)}</div></div></div>`;
}
