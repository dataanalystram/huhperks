/**
 * The card-kind showcase ("Which card fits your shop?"), PORTED from the chatgpt/ prototype (chatgpt/dist/card-kind.js:
 * studioKindTypes, studioKindSample, studioKindArt, studioKindChooser). The markup, class names, data attributes and the
 * sample values of the eight kinds a shop is not using yet are the prototype's own, so desk/proto.css (the prototype's
 * desk.css, scoped under .hp-desk) draws the coverflow, its reflections and its motion exactly as the prototype does.
 *
 * Only the data plumbing is ours: the Stamps face reads the shop's card (name, stamps, reward, design, logo) and our kind
 * ids stand in for the prototype's ('wheel' is our 'spin', 'pack' our 'visit_pack').
 *
 * Every shop value goes through esc(); everything else is constants from this file and the ported card art.
 */
import type { CardDesign } from '../../../shared/schemas/design';
import type { ProgramKind } from '../../../shared/schemas/programs';
import { PROTO_SYMBOLS, cardTextInk, challengeProgress, esc, protoDesign, renderStampArt, safeImageUrl, studioSampleQR } from '../../../shared/proto-card';

/** Prototype studioKindTypes: [our kind, title, description] in the prototype's order. */
export const studioKindTypes: [ProgramKind, string, string][] = [
  ['stamps', 'Stamps', 'One stamp per qualifying visit. Fill the card to unlock the reward.'],
  ['challenge', 'Challenge', 'A daily check-in keeps a streak going. Finish the challenge to earn the reward.'],
  ['spin', 'Spin to win', 'A full card would unlock a prize reveal.'],
  ['points', 'Points', 'A balance that would grow with qualifying purchases.'],
  ['levels', 'Levels', 'More visits would move a member into a new tier.'],
  ['prepaid', 'Prepaid', 'A prepaid balance could be used on later visits.'],
  ['membership', 'Membership', 'A recurring allowance could cover a set number of visits.'],
  ['visit_pack', 'Visit pack', 'A bundle could track a fixed number of visits or classes.'],
  ['coupon', 'Coupon', 'A single-use offer could reward the next visit.'],
];

/** The prototype's kind id (desk.css keys each face's colours and the slot grid on data-kind-type). */
export const protoKindId = (k: ProgramKind) => (k === 'spin' ? 'wheel' : k === 'visit_pack' ? 'pack' : k);

/** Prototype studioKindSample: the demo values each other kind's face shows. */
const studioKindSample: Partial<Record<ProgramKind, [string, string, [string, string][]]>> = {
  challenge: ['Day', '12 / 30', [['Today', 'Check in'], ['To go', '18 days']]],
  spin: ['Stamps', '3 / 8', [['Prizes', 'Spin for a treat'], ['To go', '5 to go']]],
  points: ['Points', '240', [['Next reward', 'Free coffee'], ['To go', '10 points']]],
  levels: ['Level', 'Regular', [['Your perk', 'Free size upgrade'], ['Next level', '2 visits']]],
  prepaid: ['Balance', '€20.00', [['Top up', '10% extra'], ['Pay', 'With balance']]],
  membership: ['Visits left', '4', [['Plan', 'Monthly club'], ['Renews', '1 Jan']]],
  visit_pack: ['Visits left', '5 / 10', [['Pack', '10-visit pack'], ['Valid until', '30 Jun']]],
  coupon: ['Coupon', 'Ready', [['Offer', '20% off'], ['Valid until', '31 Jan']]],
};

/** The shop's card as the showcase needs it (prototype deskProgram + studioAppearance). */
export interface KindCard { name: string; count: number; reward: string; design: CardDesign; logoUrl?: string | null; member: string }

const studioGlyph = (path: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
/** Prototype hpMerchantBranding(p): the shop's logo, else its stamp symbol. */
const merchantBranding = (p: KindCard) => (safeImageUrl(p.logoUrl)
  ? `<img class="hp-merchant-logo" alt="" src="${esc(safeImageUrl(p.logoUrl))}">`
  : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PROTO_SYMBOLS[p.design.symbol] ?? PROTO_SYMBOLS.custom}</svg>`);

/** Prototype studioKindArt(p, i): one kind's face. */
export function studioKindArt(p: KindCard, i: number): string {
  const [id] = studioKindTypes[i]!, n = Math.min(3, p.count - 1);
  const sample: [string, string, [string, string][]] = id === 'stamps' ? ['Stamps', `${n} / ${p.count}`, [['Reward', p.reward], ['To go', `${p.count - n} to go`]]] : studioKindSample[id]!;
  const [metric, value, fields] = sample;
  const badge = `<span class="kind-pass-logo">${merchantBranding(p)}</span>`;
  const isStamp = id === 'stamps', isWheel = id === 'spin', grid = id === 'visit_pack' || isWheel;
  const { mode, base } = protoDesign(p.design);
  const colour = isStamp ? (mode === 'legacy' ? '#181c24' : base) : '';
  const stamp = isStamp ? renderStampArt({ design: p.design, n, count: p.count, shopName: p.name, logoUrl: p.logoUrl }) : '';
  const icon = isWheel ? merchantBranding(p) : studioGlyph(PROTO_SYMBOLS[id === 'points' ? 'bolt' : id === 'coupon' ? 'gift' : 'custom']);
  const slots = grid ? `<span class="kind-member-slots">${Array.from({ length: isWheel ? 8 : 10 }, (_, j) => `<i${j < (isWheel ? 3 : 5) ? ' data-earned' : ''}>${j < (isWheel ? 3 : 5) ? (isWheel ? icon : '✓') : isWheel && j === 7 ? '✦' : j + 1}</i>`).join('')}</span>` : '';
  const art = id === 'challenge' ? `<span class="kind-stamp-art">${challengeProgress('weeks', 30, 12, { base: '#1c2a42', accent: '#d5ff39', pattern: 'grid' })}</span>`
    : isStamp ? `<span class="kind-stamp-art">${stamp}</span>`
    : `<span class="kind-member-strip">${grid ? slots : `<span class="kind-member-signal"><b>${esc(value)}</b><small>${esc(metric)}</small></span><i class="kind-member-motif">${icon}</i>`}</span>`;
  return `<span class="kind-pass-face"${colour ? ` style="--kind-active-base:${colour};--kind-active-ink:${cardTextInk(colour)}"` : ''} aria-hidden="true"><span class="kind-pass-head">${badge}<strong>${esc(p.name)}</strong><span>${esc(metric)}<b>${esc(value)}</b></span></span>${art}` +
    `<span class="kind-art-values">${[...fields, ['Member', p.member]].map(([label, v]) => `<span><small>${esc(label)}</small><strong>${esc(v)}</strong></span>`).join('')}</span><span class="kind-pass-footer"><span class="kind-demo-code">${studioSampleQR}</span><small>HP-DEMO · NOT SCANNABLE</small></span></span>`;
}

/** Prototype studioKindPaint: a card's place on the ring, the nearest way round. */
export function kindPosition(i: number, index: number, total = studioKindTypes.length): number {
  let d = i - index;
  if (d > total / 2) d -= total;
  if (d < -total / 2) d += total;
  return d;
}
