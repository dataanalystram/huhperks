/** The original staging coverflow art, populated from the draft that opens in setup. */
import { pointsPreview } from '../../../shared/points-preview';
import { membershipRenewal } from '../../../shared/membership-preview';
import { couponWindow, sampleCouponIssueDay } from '../../../shared/coupon-calendar';
import { sampleFilled } from '../../../shared/card-scene';
import type { CardDesign } from '../../../shared/schemas/design';
import type { AnyKindConfig, KindConfig, ProgramKind } from '../../../shared/schemas/programs';
import { PROTO_SYMBOLS, cardTextInk, challengeProgress, esc, previewStampGift, protoDesign, renderStampArt, safeImageUrl, studioSampleQR } from '../../../shared/proto-card';
import { challengeSampleTime, levelPreview, prepaidPreviewHint, previewMeter, programmeConfig, programmeView, setupSampleState } from './protoProgramme';

export const studioKindTypes: [ProgramKind, string, string][] = [
  ['stamps', 'Stamps', 'One stamp per qualifying visit. Fill the card to unlock the reward.'],
  ['challenge', 'Challenge', 'A daily check-in keeps a streak going. Finish the challenge to earn the reward.'],
  ['spin', 'Spin to win', 'A full card would unlock a prize reveal.'],
  ['points', 'Points', 'Earn points for spend or visits and trade them for rewards.'],
  ['levels', 'Levels', 'More visits would move a member into a new tier.'],
  ['prepaid', 'Prepaid', 'A prepaid balance could be used on later visits.'],
  ['membership', 'Membership', 'A recurring allowance could cover a set number of visits.'],
  ['visit_pack', 'Visit pack', 'A bundle could track a fixed number of visits or classes.'],
  ['coupon', 'Coupon', 'A single-use offer could reward the next visit.'],
];
export const protoKindId = (k: ProgramKind) => (k === 'spin' ? 'wheel' : k === 'visit_pack' ? 'pack' : k);
// Preview identities must never come from the shop's customers or member codes.
export const CARD_SAMPLE_MEMBER = 'Aoife Murphy';
export const CARD_SAMPLE_CODE = 'HP-SAMPLE';

/** The Today activity snapshot can use an actual member; design previews never call this. */
export function sampleNameForCard(who: { name: string; code: string }): string {
  const name = who.name.trim();
  return !name || who.code === CARD_SAMPLE_CODE || /^sample member$/i.test(name) ? CARD_SAMPLE_MEMBER : name;
}


export interface KindCard {
  name: string; count: number; reward: string; design: CardDesign; logoUrl?: string | null; member: string;
  config?: AnyKindConfig; currency?: string; couponIssueDay?: number;
}

const studioGlyph = (path: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
const merchantBranding = (p: KindCard) => safeImageUrl(p.logoUrl)
  ? `<img class="hp-merchant-logo" alt="" src="${esc(safeImageUrl(p.logoUrl))}">`
  : studioGlyph(PROTO_SYMBOLS[p.design.symbol] ?? PROTO_SYMBOLS.custom);
type FaceDetails = { metric: string; value: string; hero: string; heroLabel: string; fields: [string, string][]; art?: string };

const stripLeads: ReadonlySet<ProgramKind> = new Set(['levels', 'prepaid', 'membership']);
const catalogueStrip = (label: string, value: string, mark: string, detail = '', meter = '') =>
  `<span class="kind-member-strip kind-points-strip kind-ledger-strip"><span class="kind-points-watermark">${mark}</span><span class="kind-points-kicker">${esc(label)}</span><span class="kind-points-balance"><b data-kind-balance>${esc(value)}</b>${esc(detail)}</span>${meter}</span>`;

function previewDetails(p: KindCard, id: ProgramKind): FaceDetails {
  if (id === 'stamps') {
    const n = sampleFilled(p.count);
    const gift = (p.config as KindConfig['stamps'] | undefined)?.gift;
    return { metric: 'Stamps', value: `${n} / ${p.count}`, hero: '', heroLabel: '',
      fields: [['Reward', p.reward], ['To go', `${p.count - n} to go`]],
      art: `<span class="kind-stamp-art">${renderStampArt({ design: p.design, n, count: p.count, shopName: p.name, logoUrl: p.logoUrl, previewGift: previewStampGift(gift, p.count) })}</span>`,
    };
  }
  const c = programmeConfig(id, p.config);
  const s = setupSampleState(id, c);
  const [value, line] = programmeView(id, s, c, p.currency);
  const icon = merchantBranding(p);
  switch (id) {
    case 'challenge': {
      const completed = s.progress ?? 0;
      const today = c.delay === '0' ? 'Counts at the scan' : `Counts at ${challengeSampleTime(c.delay)}`;
      // Keep the illustration about progress, with timing in its own row below.
      // Leave room for the ring even when a short reward uses wide glyphs.
      const reward = Array.from(c.challengeReward);
      const ringCaption = reward.length > 16 ? reward.slice(0, 15).join('') + '…' : c.challengeReward;
      return { metric: 'Day', value, hero: '', heroLabel: '', fields: [
        ['Today', today], ['To go', `${c.length-completed} days`],
      ], art: `<span class="kind-stamp-art">${challengeProgress(c.layout,c.length,completed,{ base:'#1c2a42',accent:'#d5ff39',pattern:'grid',statusLine:today,rewardLabel:c.layout === 'ring' ? ringCaption : c.challengeReward }, c.closed)}</span>` };
    }
    case 'spin':
      return { metric:'Stamps', value, hero:'', heroLabel:'', fields:[['Prizes',c.tagline || 'Spin the wheel for a prize'],['To go',`${Math.max(0,c.target-s.visits)} to go`]],
        art:`<span class="kind-member-strip"><span class="kind-member-slots">${Array.from({ length: c.target }, (_, j) => `<i${j < s.visits ? ' data-earned' : ''}>${j < s.visits ? icon : j === c.target-1 ? '✦' : j+1}</i>`).join('')}</span></span>` };
    case 'points': {
      const face = pointsPreview(c.tiers, s.points);
      const marks = face.stops.map(cost => `<i class="kind-points-mark" data-points-cost="${cost}" style="--kind-points-stop:${face.progress(cost).toFixed(2)}%"${s.points >= cost ? ' data-earned' : ''}></i>`).join('');
      return { metric:'Points', value, hero:'', heroLabel:'', fields: face.fields, art: `<span class="kind-member-strip kind-points-strip"><span class="kind-points-watermark">${icon}</span><span class="kind-points-kicker">Points</span><span class="kind-points-balance"><b>${esc(value)}</b> points</span><small class="kind-points-caption">${esc(face.hint)}</small><span class="kind-points-track" style="--kind-points-progress:${face.progress(s.points).toFixed(2)}%">${marks}</span></span>` };
    }
    case 'levels': {
      const level = levelPreview(c, s.visits);
      return { metric:'Levels', value, hero:'', heroLabel:'', fields: [
        ['Your perk',level.current.perk || 'No perk set'], ['Next level',level.next],
      ], art: catalogueStrip('Your level', value, icon, level.hint, previewMeter(s.visits, level.maximum, level.stops)) };
    }
    case 'prepaid':
      return { metric:'Prepaid',value,hero:'',heroLabel:'',fields:[
        ['Top up',c.bonus ? `${c.bonus}% extra` : 'No extra credit'],['Pay',line],
      ], art: catalogueStrip('Available balance', value, icon, prepaidPreviewHint(c.bonus)) };
    case 'membership': {
      const renews = membershipRenewal(p.couponIssueDay ?? sampleCouponIssueDay(), c.period);
      return { metric:'Membership',value,hero:'',heroLabel:'',fields:[['Plan',c.service],['Renews',renews.label]],
        art: catalogueStrip(c.service.trim() || 'Membership', value, icon,
          `of ${c.visits} visits left · Until ${renews.label}`, previewMeter(s.current, c.visits)) };
    }
    case 'visit_pack': {
      const used = Math.max(0,c.visits-s.visits);
      const until = couponWindow(c.days, p.couponIssueDay ?? sampleCouponIssueDay());
      return { metric:'Visits left',value,hero:'',heroLabel:'',
        fields:[['Pack',c.service],[c.days === null ? 'Valid' : 'Valid until',until?.label ?? (c.days === null ? 'No end date' : 'Not set')]],
        art: `<span class="kind-stamp-art">${renderStampArt({ design: p.design, n: used, count: c.visits, shopName: p.name, logoUrl: p.logoUrl, visitPack: true })}</span>` };
    }
    case 'coupon': {
      const until = couponWindow(c.days, p.couponIssueDay ?? sampleCouponIssueDay());
      return { metric:'Coupon',value,hero:'',heroLabel:'',fields:[['Use','Once per customer'],['Valid until',until?.label ?? 'No end date']],
        art: `<span class="kind-member-strip kind-points-strip kind-ledger-strip kind-coupon-strip"><span class="kind-points-watermark">${icon}</span><span class="kind-points-kicker">Your coupon</span><span class="kind-member-signal"><b>${esc(line)}</b></span><small class="kind-points-caption">${esc(until ? `Show this card by ${until.label}` : 'No end date')}</small></span>` };
    }
  }
}

/** All merchant text is escaped here; the art and carousel geometry remain the original staging version. */
export function studioKindArt(p: KindCard, i: number): string {
  const [id] = studioKindTypes[i]!;
  const { metric, value, fields, hero, heroLabel, art } = previewDetails(p,id);
  const badge = `<span class="kind-pass-logo">${merchantBranding(p)}</span>`;
  const { mode, base } = protoDesign(p.design);
  const colour = id === 'stamps' ? (mode === 'legacy' ? '#181c24' : base) : '';
  const motif = studioGlyph(PROTO_SYMBOLS[id === 'coupon' ? 'gift' : 'custom']);
  const artwork = art ?? `<span class="kind-member-strip"><span class="kind-member-signal"><b>${esc(hero)}</b><small>${esc(heroLabel)}</small></span><i class="kind-member-motif">${motif}</i></span>`;
  return `<span class="kind-pass-face"${colour ? ` style="--kind-active-base:${colour};--kind-active-ink:${cardTextInk(colour)}"` : ''} aria-hidden="true"><span class="kind-pass-head">${badge}<strong>${esc(p.name)}</strong><span>${esc(metric)}${stripLeads.has(id) ? '' : `<b>${esc(value)}</b>`}</span></span>${artwork}` +
    `<span class="kind-art-values">${[...fields, ['Member', p.member]].map(([label, v]) => `<span><small>${esc(label)}</small><strong>${esc(v)}</strong></span>`).join('')}</span><span class="kind-pass-footer"><span class="kind-demo-code">${studioSampleQR}</span><small>HP-DEMO · NOT SCANNABLE</small></span></span>`;
}

/** The nearest way around the coverflow ring. */
export function kindPosition(i: number, index: number, total = studioKindTypes.length): number {
  let d = i - index;
  if (d > total / 2) d -= total;
  if (d < -total / 2) d += total;
  return d;
}
