/**
 * "When it's full" — Ram's reward screen and its live phone preview, PORTED from the prototype (desk.js: celebrationOptions,
 * rewardEffectIcons, rewardLineIcon, fullParticles, arcadeFinale, fullTicketCard, celebrationPaint, fullCopy). The markup,
 * class names, data attributes and particle maths are the prototype's own, so desk/proto.css (its CSS, keyframes included)
 * animates them exactly as the prototype does. Only the data plumbing is ours: the shop's saved card and moment settings.
 *
 * Shop text goes through esc(); everything else is numbers and constants.
 */
import type { CardDesign } from '../../../shared/schemas/design';
import { PROTO_SYMBOLS, esc, renderStampArt, safeImageUrl } from '../../../shared/proto-card';

/** Prototype effect keys. Ours stores 'stamp_rain' for the prototype's 'rain'. */
export type ProtoEffect = 'finale' | 'foil' | 'confetti' | 'rain' | 'fireworks' | 'sparkle' | 'burst' | 'arcade' | 'quiet';
export const toProto = (e: string): ProtoEffect => (e === 'stamp_rain' ? 'rain' : (e as ProtoEffect));
export const fromProto = (e: ProtoEffect): string => (e === 'rain' ? 'stamp_rain' : e);

export const celebrationOptions: Record<ProtoEffect, { name: string; mark: string; desc: string }> = {
  finale: { name: 'Arcade Finale', mark: '✷', desc: 'A gold prize medallion, a burst of foil and a proper victory reveal.' },
  foil: { name: 'Foil stamp', mark: '✦', desc: 'A brass press leaves your mark in gold before the reward appears.' },
  confetti: { name: 'Confetti', mark: '✦', desc: 'Champagne and violet foil from both sides.' },
  rain: { name: 'Stamp rain', mark: '↓', desc: 'Your own stamp falls from the top.' },
  fireworks: { name: 'Fireworks', mark: '✺', desc: 'Icy-blue rockets burst over a dark sky.' },
  sparkle: { name: 'Sparkle', mark: '✧', desc: 'Soft, slow twinkling stars.' },
  burst: { name: 'Burst', mark: '✹', desc: 'One bright pop from the centre.' },
  arcade: { name: 'Level up', mark: '↑', desc: 'Pixel trails and a phosphor-green badge.' },
  quiet: { name: 'Quiet gold seal', mark: '✓', desc: 'A still, gold reward seal.' },
};
export const rewardCoreEffects: ProtoEffect[] = ['confetti', 'rain', 'fireworks', 'sparkle', 'burst'];
export const rewardExtraEffects: ProtoEffect[] = ['finale', 'foil', 'arcade', 'quiet'];
export const rewardTokens: [string, string][] = [['name', 'Their first name'], ['visits', 'Number of visits'], ['reward', 'Your reward']];

const rewardEffectIcons: Record<ProtoEffect | 'gift', string> = {
  confetti: '<path d="m3 20 4-10 7 7-11 3Zm9-12 2-3m3 6 3-2m-3 6 3 1"/><circle cx="18" cy="5" r="1"/>',
  rain: '<circle cx="8" cy="14" r="4"/><path d="M17 3v6m-2-2 2 2 2-2m-11-3v3m5 13h6m-3-7v4"/>',
  fireworks: '<path d="M12 2v5m0 10v5M2 12h5m10 0h5M5 5l3 3m8 8 3 3M5 19l3-3m8-8 3-3"/><circle cx="12" cy="12" r="1"/>',
  sparkle: '<path d="M11 3c0 5-2 7-7 7 5 0 7 2 7 7 0-5 2-7 7-7-5 0-7-2-7-7Zm8 12v6m-3-3h6"/>',
  burst: '<path d="m12 2 2.4 6.4L21 6l-3.1 6 4.1 5-6.7.1L12 22l-3.3-4.9L2 17l4.1-5L3 6l6.6 2.4L12 2Z"/>',
  finale: '<circle cx="12" cy="11" r="8"/><path d="m8 18-2 4 6-2 6 2-2-4m-7-7 2 2 4-4"/>',
  foil: '<path d="M8 16h8l2 3H6l2-3Zm1-3v-2l1-2V6a2 2 0 0 1 4 0v3l1 2v2m-9 9h12"/>',
  arcade: '<path d="M12 3l7 7h-5v7h-4v-7H5l7-7ZM5 21h14"/>',
  quiet: '<circle cx="12" cy="12" r="8"/><path d="m9 12 2 2 4-4"/>',
  gift: '<rect x="4" y="10" width="16" height="11" rx="2"/><rect x="3" y="7" width="18" height="5" rx="1"/><path d="M12 7v14m0-14c-2-5-7-5-6-2 .4 1.4 2.3 2 6 2Zm0 0c2-5 7-5 6-2-.4 1.4-2.3 2-6 2Z"/>',
};
export const rewardLineIcon = (key: ProtoEffect | 'gift') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${rewardEffectIcons[key]}</svg>`;
const studioGlyph = (path: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;

/** The shop's card as the moment needs it (prototype deskProgram + studioAppearance). */
export interface MomentCard { name: string; reward: string; count: number; design: CardDesign; logoUrl?: string | null }
/** The moment's words (prototype celebrationDraft). */
export interface MomentCopy { effect: ProtoEffect; headline: string; message: string; bonus: number }

const symbolOf = (p: MomentCard) => PROTO_SYMBOLS[p.design.symbol] ?? PROTO_SYMBOLS.custom;
/** Prototype hpMerchantBranding(p, 'stamp'): the shop's logo, else its stamp symbol. */
const merchantMark = (p: MomentCard) => (safeImageUrl(p.logoUrl) ? `<img class="hp-merchant-logo" alt="" src="${esc(safeImageUrl(p.logoUrl))}">` : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${symbolOf(p)}</svg>`);

/** Prototype fullCopy: {name}, {visits} and {reward}. */
export function fullCopy(template: string, p: MomentCard, person: string, visits = p.count): string {
  const fields: Record<string, string | number> = { name: person, visits, reward: p.reward };
  return template.replace(/\{(name|visits|reward)\}/g, (_, k: string) => String(fields[k]));
}

const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Prototype fullParticles. */
export function fullParticles(key: ProtoEffect, p: MomentCard): string {
  if (['quiet', 'foil', 'finale'].includes(key) || reduced()) return '';
  const size = key === 'confetti' ? 32 : key === 'rain' ? 13 : 24;
  const mark = studioGlyph(symbolOf(p));
  return Array.from({ length: size }, (_, i) => {
    const a = (i / size) * Math.PI * 2;
    const x = Math.round(Math.cos(a) * (72 + (i % 4) * 19)), y = Math.round(Math.sin(a) * (44 + (i % 3) * 17));
    return `<i style="--x:${x}px;--y:${y}px;--i:${i};--start:${key === 'rain' ? (i * 37) % 95 : key === 'confetti' ? (i % 2 ? 7 : 91) : 50}%">${key === 'rain' ? mark : key === 'sparkle' ? '✧' : ''}</i>`;
  }).join('');
}

/** Prototype arcadeFinale. */
export function arcadeFinale(p: MomentCard, motion: boolean): string {
  const foil = motion ? Array.from({ length: 38 }, (_, i) => {
    const angle = (i * 137.508 * Math.PI) / 180, r = 77 + ((i * 29) % 113);
    const x = Math.round(Math.cos(angle) * r), y = Math.round(Math.sin(angle) * (r * 0.71));
    return `<i style="--dx:${x}px;--dy:${y}px;--spin:${(i % 2 === 0 ? 1 : -1) * (110 + ((i * 19) % 360))}deg;--delay:${(i * 31) % 130}ms;--fall:${30 + ((i * 17) % 60)}px"></i>`;
  }).join('') : '';
  return `<div class="arcade-finale" data-motion="${motion}" aria-hidden="true"><div class="finale-beams"></div><svg class="finale-orbits" viewBox="0 0 270 146" fill="none" xmlns="http://www.w3.org/2000/svg"><ellipse cx="135" cy="72" rx="104" ry="39" transform="rotate(-13 135 72)" stroke="#f6ce83" stroke-opacity=".44"/><ellipse cx="135" cy="72" rx="112" ry="43" transform="rotate(13 135 72)" stroke="#a99aff" stroke-opacity=".32" stroke-dasharray="2 5"/><path d="M37 39v14m-7-7h14m197 42v14m-7-7h14M198 24v10m-5-5h10M65 107v10m-5-5h10" stroke="#f8dfa3" stroke-linecap="round"/><circle cx="36" cy="98" r="2" fill="#b5a6ff"/><circle cx="233" cy="42" r="2" fill="#b5a6ff"/></svg><div class="finale-ring"></div><div class="finale-medal"><div class="finale-medal-face">${studioGlyph(symbolOf(p))}</div></div><div class="finale-foil">${foil}</div></div>`;
}

/** Prototype fullTicketCard (the full card, and for Foil stamp the brass press on the last slot). */
export function fullTicketCard(p: MomentCard, animate: boolean, foil = false): string {
  const art = (n: number) => renderStampArt({ design: p.design, n, count: p.count, shopName: p.name, logoUrl: p.logoUrl, finishWithStamp: true });
  const logo = safeImageUrl(p.logoUrl);
  const emblem = logo ? `<img alt="" src="${esc(logo)}">` : studioGlyph(symbolOf(p));
  // Match the exact last-slot geometry used by renderStampArt (480 × 185).
  const cols = Math.ceil(p.count / 2), gap = Math.min(122, Math.floor(432 / cols)), r = Math.min(28, Math.round(gap * 0.34));
  const x = 240 + ((p.count - cols - 1) / 2) * gap, y = p.count > 1 ? 127 : 57;
  const mark = logo ? emblem : merchantMark(p);
  const seal = foil ? `<div class="hp-foil-target" aria-hidden="true" style="--foil-x:${x / 4.8}%;--foil-y:${y / 1.85}%;--foil-size:${r / 2.4}%"><div class="hp-foil-imprint"><span>${mark}</span><i></i></div>${animate ? `<div class="hp-foil-die"><div class="hp-foil-die-face">${mark}</div></div>` : ''}</div>` : '';
  return `<article class="reward-ticket-card" data-foil="${foil}" data-press="${animate}"><header><span class="reward-ticket-brand">${emblem}</span><strong>${esc(p.name)}</strong><b aria-label="${p.count} of ${p.count} stamps"><span aria-hidden="true">${animate ? `<i class="reward-count-before">${p.count - 1}</i>` : ''}<i class="reward-count-after">${p.count}</i> / ${p.count}</span></b></header><div class="reward-ticket-art"><div class="reward-art-after">${art(p.count)}</div>${animate ? `<div class="reward-art-before" aria-hidden="true">${art(p.count - 1)}</div><i class="reward-art-sheen" aria-hidden="true"></i>` : ''}${seal}</div></article>`;
}

export type MomentStage = 'card' | 'reveal' | 'confirming' | 'redeemed';

/**
 * Prototype celebrationPaint: the markup of the #full-effect panel over the phone for a stage. Empty for 'card'.
 * `receiptTime` is the time shown on the receipt, already formatted for the shop.
 */
export function momentPanelHtml(o: { stage: MomentStage; card: MomentCard; copy: MomentCopy; person: string; animate: boolean; receiptTime: string; idPrefix?: string; /** celebration-lottie: an empty slot on the receipt the page plays the redeemed tick in (not under reduced motion or Quiet) */ lottieSlot?: boolean }): string {
  const { stage, card: p, copy: m, person } = o;
  if (stage === 'card') return '';
  const confirming = stage === 'confirming', redeemed = stage === 'redeemed', finale = m.effect === 'finale';
  const motion = o.animate && !reduced();
  const fx = motion && m.effect !== 'quiet';
  const id = (s: string) => `${o.idPrefix ?? 'reward.preview'}.${s}`;
  const headline = esc(fullCopy(m.headline || '{name}, you made it!', p, person));
  const message = esc(fullCopy(m.message || 'Thanks for coming back {visits} times. Your reward: {reward}.', p, person));
  return `<section class="reward-phone-moment full-moment reward-ticket-screen" data-celebration="${m.effect}" data-playing="${fx}" data-ticket-stage="${stage}" aria-label="${redeemed ? 'Sample redemption receipt' : confirming ? 'Sample confirmation' : 'Sample reward reveal'}">` +
    (m.effect === 'foil' || confirming ? fullTicketCard(p, fx && !redeemed, m.effect === 'foil') : '') +
    (confirming
      ? '<div class="reward-confirm-underlay" aria-hidden="true"><div class="reward-confirm-ambient"></div></div><div class="reward-confirm-wrap"><div class="reward-confirm-pop" role="status"><span class="reward-confirm-badge" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 4 4 10-10"/></svg></span><strong>Swipe confirmed</strong><small>Sample redemption</small></div></div>'
      : redeemed
        ? `<div class="reward-ticket-receipt" data-receipt-motion="${!reduced()}">${o.lottieSlot && !reduced() && m.effect !== 'quiet' ? `<span class="hp-lottie hp-lottie--receipt" aria-hidden="true" data-hp-id="${id('lottie-redeemed')}"></span>` : ''}<span class="reward-ticket-kicker">✓ &nbsp; Sample receipt</span><h2 tabindex="-1">Redeemed</h2><strong class="reward-ticket-prize">${esc(p.reward)}</strong><div class="reward-receipt-rule"></div><dl><div><dt>Shop</dt><dd>${esc(p.name)}</dd></div><div><dt>Time</dt><dd>${esc(o.receiptTime)}</dd></div></dl>${m.bonus ? `<p class="reward-next-bonus">+${m.bonus} ${m.bonus === 1 ? 'stamp' : 'stamps'} on your next card</p>` : ''}</div><button type="button" class="reward-ticket-done" data-reward-dismiss data-hp-id="${id('done')}">Done</button>`
        : `<div class="reward-ticket-reveal" data-reveal-motion="${fx && !finale}">${finale ? arcadeFinale(p, fx) : m.effect === 'foil' ? '' : `<span class="full-live-gift">${rewardLineIcon('gift')}</span>`}<div class="full-moment-effects" aria-hidden="true">${fx ? fullParticles(m.effect, p) : ''}</div><div class="reward-ticket-copy"><span class="reward-ticket-kicker">✦ &nbsp; Reward unlocked</span><h2 tabindex="-1">${headline}</h2><strong class="reward-ticket-prize">${esc(p.reward)}</strong><p>${message}</p></div></div><div class="reward-swipe" data-dragging="false"><span aria-hidden="true">Swipe to redeem</span><input id="reward-swipe-input" type="range" min="0" max="100" value="0" aria-label="Swipe to redeem, or press Enter" data-hp-id="${id('swipe')}"></div><button type="button" data-reward-dismiss data-hp-id="${id('not-now')}">Not now</button>`) +
    '</section>';
}
