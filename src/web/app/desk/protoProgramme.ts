/**
 * The Wallet phone for the eight kinds that are not Stamps, PORTED from Ram's chatgpt/ prototype:
 *   chatgpt/dist/program-studio.js  programmeWallet, programmeArt (defaults), setupSampleState, challengeSampleTime
 *   chatgpt/dist/program-rules.js   ProgramRules.start / view / money (the parts the phone reads)
 *
 * The markup, class names and order are the prototype's, so desk/proto.css (the prototype's desk.css scoped under
 * .hp-desk) draws it. Only the data plumbing is ours: programmeConfig() maps each kind's SAVED settings
 * (src/shared/schemas/programs.ts) onto the prototype's config model, and programmeArt() maps our saved CardDesign.
 * Where our API has no field for a prototype setting, the prototype's own default stands in (docs/cards/REVIEW.md lists
 * them); the phone never shows those defaults as something the shop chose.
 *
 * Safety: every value that reaches markup goes through esc(); the logo goes through safeImageUrl() (https: or same-site,
 * or an inline raster data: URL); colours are only used when they pass the #rrggbb check (hex()), otherwise the
 * prototype default. tests/unit/proto-markup-xss.test.ts drives every kind and both platforms with hostile values.
 */
import { googleChallengeFields, googleChallengeImage, googleChallengeTitle } from '../../../shared/google-challenge';
import { passFirstName, rewardLine, walletBackground } from '../../../shared/wallet-rules';
import { heroColorOf, heroPatternOf } from '../../../shared/schemas/design';
import { pointsPreview } from '../../../shared/points-preview';
import { previewVector } from './preview-artwork';
import { membershipRenewal, membershipSampleRemaining, type MembershipPracticeState } from '../../../shared/membership-preview';
import { couponWindow, sampleCouponIssueDay } from '../../../shared/coupon-calendar';
import type { CardDesign } from '../../../shared/schemas/design';
import { prepaidBonusCents, type ChallengeLayout, type KindConfig, type ProgramKind } from '../../../shared/schemas/programs';
import { UI } from '../../../shared/ui-ids';
import { normaliseStampEdge, stampEdgePath } from '../../../shared/stamp-edge';
import { PROTO_SYMBOLS, cardInitials, cardBackdropMarkup, cardTextInk, challengeProgress, esc, protoDesign, previewStampGift, renderStampArt, safeImageUrl, studioSampleQR, type PreviewStampGift, type ProtoDesign } from '../../../shared/proto-card';

/** Our kinds that draw the programme phone (every kind but Stamps). */
export type ProgrammeKind = Exclude<ProgramKind, 'stamps'>;
export const PROGRAMME_KINDS: ProgrammeKind[] = ['challenge', 'spin', 'points', 'levels', 'prepaid', 'membership', 'visit_pack', 'coupon'];
export const isProgrammeKind = (k: string): k is ProgrammeKind => (PROGRAMME_KINDS as string[]).includes(k);
/** The prototype's programme id ('wheel' is our 'spin', 'pack' our 'visit_pack'); proto.css keys rules on it. */
export const programmeId = (k: ProgrammeKind) => (k === 'spin' ? 'wheel' : k === 'visit_pack' ? 'pack' : k);

/** ProgramRules.catalog name / colour / stat (only what the phone reads). */
export const PROGRAMME_CATALOG: Record<ProgrammeKind, { name: string; color: string; stat: string }> = {
  challenge: { name: 'Challenge', color: '#26344e', stat: 'Challenge' },
  prepaid: { name: 'Prepaid', color: '#504174', stat: 'Available balance' },
  membership: { name: 'Membership', color: '#2d6455', stat: 'Visits left' },
  visit_pack: { name: 'Visit pack', color: '#83523c', stat: 'Visits left' },
  coupon: { name: 'Coupon', color: '#8a4c42', stat: 'Coupon' },
  points: { name: 'Points', color: '#384f83', stat: 'Points balance' },
  levels: { name: 'Levels', color: '#2d6354', stat: 'Current level' },
  spin: { name: 'Spin to win', color: '#67517d', stat: 'Qualification' },
};
export const prepaidPreviewHint = (bonus: number) => bonus ? `Top up at the counter and get ${bonus}% extra` : 'Top up at the counter';
const DAYS_OF_WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const HEX = /^#[0-9a-fA-F]{6}$/;
/** A checked #rrggbb colour (lower case), else the fallback. Nothing else ever reaches a style attribute. */
export const hex = (v: unknown, fallback: string) => (typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : fallback);
/** ProgramRules.money (en-IE euros from cents). */
export const money = (c: number, currency = 'EUR') => new Intl.NumberFormat('en-IE', { style: 'currency', currency: /^[A-Z]{3}$/.test(currency) ? currency : 'EUR' }).format((Number(c) || 0) / 100);
const int = (v: unknown, f: number) => (Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : f);
const str = (v: unknown, f = '') => (typeof v === 'string' ? v : v == null ? f : String(v));

// ------------------------------------------------------------------------------------------------ config model

/** The prototype's checked config (ProgramRules.validate(...).config), per kind. */
export interface ProtoProgrammeConfig {
  // challenge
  length: number; challengeReward: string; delay: string; weeklyRest: number; totalRest: number; closed: boolean[]; reminder: string; layout: string;
  // prepaid
  topup: number; sale: number; presets: number[]; preset1: number; bonus: number; bonusCap: number;
  smallPrint: string;
  // membership / pack / coupon
  price: number; period: string; visits: number; roll: string; days: number | null; service: string;
  minimum: number; offer: string;
  // points
  earnMode: 'spend' | 'visit'; rate: number; visitRate: number; tiers: { cost: number; name: string }[];
  // levels (ours: 2–5 levels; level 0 is where everyone starts)
  levels: { name: string; after: number; perk: string }[];
  // wheel
  target: number; gift?: PreviewStampGift; joiningStamp: 'on' | 'off'; tagline: string; prizes: { name: string; frequency: string }[];
}

/** Prototype defaults (ProgramRules.defaults) for the settings our API has no field for. */
const PROTO_DEFAULTS = { topup: 2000, sale: 800, bonusCap: 500, roll: 'none', service: 'Standard class', pointsMinimum: 100 } as const;

/**
 * Map one kind's SAVED config (our schema) onto the prototype's config model. Unknown or broken values fall back to
 * the prototype's defaults; strings stay raw here and are escaped where they are drawn.
 */
export function programmeConfig(kind: ProgrammeKind, raw: unknown): ProtoProgrammeConfig {
  const c = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>;
  const base: ProtoProgrammeConfig = {
    length: 30, challengeReward: 'A free coffee', delay: '60', weeklyRest: 1, totalRest: 3, closed: Array(7).fill(false), reminder: '19', layout: 'weeks',
    topup: PROTO_DEFAULTS.topup, sale: PROTO_DEFAULTS.sale, presets: [2500, 5000, 7500, 10000], preset1: 2500, bonus: 10, bonusCap: PROTO_DEFAULTS.bonusCap,
    price: 3000, period: 'month', visits: 4, roll: PROTO_DEFAULTS.roll, days: 90, service: PROTO_DEFAULTS.service,
    minimum: 0, offer: '', smallPrint: '',
    earnMode: 'spend', rate: 10, visitRate: 10, tiers: [{ cost: 200, name: 'Free coffee' }],
    levels: [{ name: 'Starter', after: 0, perk: '' }, { name: 'Regular', after: 3, perk: 'Free size upgrade' }, { name: 'VIP', after: 8, perk: 'Free pastry with a coffee' }],
    target: 6, joiningStamp: 'off', tagline: '', prizes: [{ name: 'Free coffee', frequency: 'very' }, { name: 'Free pastry', frequency: 'sometimes' }, { name: 'Free upgrade', frequency: 'rarely' }],
  };
  switch (kind) {
    case 'challenge': {
      const closed = Array.isArray(c.closedWeekdays) ? c.closedWeekdays : [];
      return { ...base, length: Math.max(1, int(c.days, 30)), challengeReward: str(c.reward, base.challengeReward), delay: String(Math.max(0, int(c.countAfterMinutes, 60))), weeklyRest: int(c.restPerWeek, 1), totalRest: int(c.restTotal, 3),
        closed: DAYS_OF_WEEK.map((_, i) => closed.includes(i)), reminder: c.reminderHour == null ? 'off' : String(int(c.reminderHour, 19)), layout: ['weeks', 'calendar', 'count', 'ring', 'stamps'].includes(c.layout) ? c.layout : 'weeks' };
    }
    case 'prepaid': {
      const presets = (Array.isArray(c.amountsCents) ? c.amountsCents : []).map((v: unknown) => Math.max(0, int(v, 0))).filter((v: number) => v > 0);
      const list = Array.isArray(c.amountsCents) ? presets : base.presets;
      return { ...base, presets: list, preset1: list[0] ?? 0, topup: list[0] ?? 0, bonus: Math.max(0, Math.min(30, Math.round(int(c.bonusPercent, 10) / 5) * 5)) };
    }
    case 'membership':
      return { ...base, price: Math.max(0, int(c.priceCents, 3000)), period: c.period === 'week' ? 'week' : 'month', visits: Math.max(1, Math.min(30, int(c.visits, 4))), service: str(c.planName, c.period === 'week' ? 'Weekly membership' : 'Monthly membership') };
    case 'visit_pack':
      return { ...base, price: Math.max(0, int(c.priceCents, 6000)), visits: Math.min(20, Math.max(2, int(c.visits, 10))), days: c.validDays === null ? null : int(c.validDays, 180), service: str(c.packName, base.service) };
    case 'coupon':
      return { ...base, offer: str(c.offer, ''), smallPrint: str(c.smallPrint, ''), days: c.days == null ? null : Math.max(1, int(c.days, 30)) };
    case 'points': {
      const rows = (Array.isArray(c.rewards) ? c.rewards : []).map((r: any) => ({ cost: Math.max(1, int(r?.points, 1)), name: str(r?.title, '') })).sort((a: { cost: number }, b: { cost: number }) => a.cost - b.cost);
      return { ...base, earnMode: c.earnBy === 'visit' ? 'visit' : 'spend', rate: Math.max(1, int(c.pointsPerEuro, 10)), visitRate: Math.max(1, int(c.pointsPerVisit, 10)), minimum: PROTO_DEFAULTS.pointsMinimum, tiers: rows.length ? rows : base.tiers };
    }
    case 'levels': {
      const ls = (Array.isArray(c.levels) ? c.levels : []).map((l: any) => ({ name: str(l?.name, ''), after: Math.max(0, int(l?.after, 0)), perk: str(l?.perk, '') }));
      return { ...base, levels: ls.length >= 2 ? ls : base.levels };
    }
    case 'spin': {
      const freq: Record<string, string> = { very_often: 'very', often: 'often', sometimes: 'sometimes', rarely: 'rarely' };
      const prizes = (Array.isArray(c.prizes) ? c.prizes : []).map((p: any) => ({ name: str(p?.title, ''), frequency: freq[p?.odds] ?? 'often' }));
      const target = Math.max(1, Math.min(12, int(c.stamps, 6)));
      return { ...base, target, gift: previewStampGift(c.gift, target), joiningStamp: c.firstStampFree ? 'on' : 'off', tagline: str(c.line, ''), prizes: prizes.length ? prizes : base.prizes };
    }
  }
}

// ------------------------------------------------------------------------------------------------ ProgramRules state

export interface ProgrammeState {
  paid: number; bonus: number; visits: number; points: number; day: number; issued: boolean; redeemed: boolean; issueDay: number; carry: number; current: number; reveals: number; last: string;
  progress?: number; pendingDay?: number | null; countedDay?: number | null; ready?: boolean; broken?: boolean;
}
/** ProgramRules.empty + start. */
export function programmeStart(kind: ProgrammeKind, c: ProtoProgrammeConfig): ProgrammeState {
  const s: ProgrammeState = { paid: 0, bonus: 0, visits: 0, points: 0, day: 0, issued: false, redeemed: false, issueDay: 0, carry: 0, current: 0, reveals: 0, last: '' };
  if (kind === 'spin' && c.joiningStamp === 'on') s.visits = 1;
  return s;
}
/** program-studio.js setupSampleState: the sample customer the setup stepper's phone shows. */
export function setupSampleState(kind: ProgrammeKind, c: ProtoProgrammeConfig): ProgrammeState {
  const s = programmeStart(kind, c);
  if (kind === 'points') s.points = Math.min(35, Math.max(0, c.tiers[0]!.cost - 1));
  if (kind === 'levels') s.visits = 3;
  if (kind === 'prepaid') { s.paid = Math.max(0, ...c.presets); s.bonus = prepaidBonusCents(s.paid, c.bonus); }
  if (kind === 'membership') { s.issued = true; s.current = membershipSampleRemaining(c.visits); }
  if (kind === 'visit_pack') { s.issued = true; s.visits = c.visits - Math.min(3, c.visits - 1); }
  if (kind === 'coupon') s.issued = true;
  if (kind === 'challenge') { s.issued = true; s.progress = Math.min(12, c.length - 1); s.day = s.progress; }
  return s;
}
/** program-studio.js challengeSampleTime: when a 6:05 am sample scan counts. */
export function challengeSampleTime(delay: string | number): string {
  const minutes = 365 + Math.max(0, Number(delay) || 0), hour = Math.floor(minutes / 60), minute = String(minutes % 60).padStart(2, '0');
  return `${hour % 12 || 12}:${minute} ${hour < 12 ? 'am' : 'pm'}`;
}
const expired = (s: ProgrammeState, c: ProtoProgrammeConfig) => s.issued && c.days != null && s.day - s.issueDay >= c.days;
/** The level a member with `visits` visits sits on (ours generalises the prototype's three to 2–5). */
const levelAt = (c: ProtoProgrammeConfig, visits: number) => {
  let i = 0;
  c.levels.forEach((l, j) => { if (j > 0 && visits >= l.after) i = j; });
  return i;
};
/** Use the same visit scale in the picker and in both programme previews. */
export function levelPreview(c: ProtoProgrammeConfig, visits: number) {
  const index = levelAt(c, visits), current = c.levels[index]!, next = c.levels[index + 1];
  const left = next ? Math.max(0, next.after - visits) : 0;
  const name = next?.name.trim() || 'the next level';
  return { current, next: next ? `${left} to ${name}` : 'Top level', hint: next ? `${left} more ${left === 1 ? 'visit' : 'visits'} to ${name}` : 'Top level reached',
    maximum: c.levels.at(-1)!.after, stops: c.levels.slice(1).map(l => l.after) };
}
/** A compact, noninteractive track. Coordinates come from the validated numeric plan, not merchant copy. */
export function previewMeter(value: number, max: number, stops: number[] = []): string {
  const x = (n: number) => `${(2 + 96 * Math.min(1, Math.max(0, n / Math.max(1, max)))).toFixed(2)}%`;
  return `<svg class="hp-preview-meter" width="100%" height="10" aria-hidden="true"><line class="hp-meter-rail" x1="2%" x2="98%" y1="5" y2="5"/><line class="hp-meter-fill" x1="2%" x2="${x(value)}" y1="5" y2="5"/>${stops.map(stop => `<circle class="hp-meter-stop"${value >= stop ? ' data-earned' : ''} cx="${x(stop)}" cy="5" r="3.2"/>`).join('')}</svg>`;
}

/** ProgramRules.view: [the big value, the line under it]. */
export function programmeView(kind: ProgrammeKind, s: ProgrammeState, c: ProtoProgrammeConfig, currency?: string): [string, string] {
  if (kind === 'challenge') return [`${s.progress || 0} / ${c.length}`, s.redeemed ? 'Redeemed' : s.ready ? 'Reward ready' : s.pendingDay === s.day ? `Counts after ${c.delay} min` : s.broken ? 'Streak ended' : c.closed[s.day % 7] ? 'Shop closed' : s.countedDay === s.day ? 'Today counted' : 'Check in today'];
  if (kind === 'prepaid') return [money(s.paid + s.bonus, currency), 'With your balance'];
  if (kind === 'membership') return [s.issued ? String(s.current + s.carry) : 'Not started', `${money(c.price, currency)} per ${c.period}`];
  if (kind === 'visit_pack') return [expired(s, c) ? 'Expired' : s.issued ? `${s.visits}/${c.visits}` : 'Not issued', c.service];
  if (kind === 'coupon') return [s.redeemed ? 'Redeemed' : expired(s, c) ? 'Expired' : s.issued ? 'Ready' : 'Not issued', couponOffer(c)];
  if (kind === 'points') { const n = c.tiers.find((t) => t.cost > s.points); return [String(s.points), n ? `${n.cost} points unlock ${n.name}` : `${c.tiers.length} reward tier(s) available`]; }
  if (kind === 'levels') {
    const level = levelPreview(c, s.visits);
    return [level.current.name, level.next];
  }
  return [`${s.visits} / ${c.target}`, s.last ? `Last sample prize: ${s.last}` : 'One reveal per full sample card'];
}
/** Show the entire saved offer without guessing discounts or minimum spend. */
function couponOffer(c: ProtoProgrammeConfig): string {
  return c.offer.trim() || 'Offer not set';
}

// ------------------------------------------------------------------------------------------------ art

/** programmeArt: the card's look on the programme phone, from our saved design (checked colours only). */
export interface ProgrammeArt { name: string; base: string; accent: string; pattern: string; design: ProtoDesign; symbol: string; logo: string; previewTiming?: { time: string; atScan: boolean } | null }
export function programmeArt(design: CardDesign, shopName: string, logoUrl?: string | null): ProgrammeArt {
  const d = protoDesign(design);
  const pd: ProtoDesign = { ...d, base: hex(d.base, '#191918'), fill: hex(d.fill, '#d5ff39'), line: hex(d.line, hex(d.fill, '#d5ff39')) };
  const symbol = Object.hasOwn(PROTO_SYMBOLS, design.symbol) ? design.symbol : 'custom';
  return { name: String(shopName || '').trim().slice(0, 45) || 'Your shop', base: pd.base, accent: pd.fill, pattern: pd.mode, design: pd, symbol, logo: safeImageUrl(logoUrl) };
}

// ------------------------------------------------------------------------------------------------ the phone

export interface ProgrammePhoneParts { cls: string; device: 'apple' | 'android'; style: Record<string, string>; inner: string; artwork: string }
export interface ProgrammeWalletInput {
  currency?: string;
  kind: ProgrammeKind; platform: 'apple' | 'google'; art: ProgrammeArt; stampDesign: CardDesign; view: [string, string]; config: ProtoProgrammeConfig;
  /** The sample run's state (the stepper's practice run and the spin rehearsal); none = the start state. */
  state?: ProgrammeState | null;
  /** Only sample merchant cards show the configured gift; customer cards do not issue this reward. */
  previewPerks?: boolean;
  showStampMark?: boolean;
  couponIssueDay?: number;
  membershipPractice?: MembershipPracticeState | null;
  earnedGift?: PreviewStampGift;
  /** programmeWallet `editor`: the studio's Google face (logo badge, card title, scrolling viewport). */
  editor?: boolean;
  pendingChallenge?: boolean;
  member: string;
  /** The customer's own card (/card#…): a real, scannable QR (an SVG from the qrcode library, built from the card's
   * code only) and the code under it, in place of the prototype's sample QR and its "SAMPLE · NOT SCANNABLE" line. */
  qr?: { svg: string; code: string } | null;
  /** Keep a merchant overview adjacent to a real join QR free of illustrative codes. */
  hideSampleQr?: boolean;
}
const svgMark = (mark: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">${PROTO_SYMBOLS[mark as keyof typeof PROTO_SYMBOLS] ?? PROTO_SYMBOLS.custom}</svg>`;
const STATUS = '<div class="studio-status" aria-hidden="true"><span>9:41</span><i></i><span>◢ ▰ ▮</span></div><div class="wallet-google-nav" aria-hidden="true"><span>←</span><span>☆</span></div>';

/** program-studio.js programmeWallet(kind, art, view, config, run, editor), as the phone element's parts. */
export function programmeWallet(p: ProgrammeWalletInput): ProgrammePhoneParts {
  const { kind, art, view, config } = p;
  const d = PROGRAMME_CATALOG[kind], apple = p.platform === 'apple', wheel = kind === 'spin', sample = p.state ?? null, editor = !!p.editor;
  const logo = art.logo ? `<img class="programme-shop-logo" src="${esc(art.logo)}" alt="">` : '';
  const face = art.design.badge === 'symbol' ? svgMark(art.symbol) : art.design.badge === 'logo' && logo ? logo : `<strong class="programme-seal-initials">${esc(cardInitials(art.name))}</strong>`;
  const score = `<div class="studio-balance"><span>${esc(wheel ? 'Stamps' : kind === 'challenge' ? 'DAY' : d.stat)}</span><b id="programme-balance" role="status">${esc(view[0])}</b></div>`;
  const target = config.target;
  const filled = wheel ? Math.min(target, Math.max(0, Number(String(view[0]).split('/')[0]!.trim()) || 0)) : 0;
  const date = (kind === 'coupon' || kind === 'visit_pack') && p.couponIssueDay != null ? couponWindow(config.days, p.couponIssueDay) : null;
  const couponDate = kind === 'coupon' ? date : null;
  const renews = kind === 'membership' && sample?.issued && p.couponIssueDay != null ? membershipRenewal(p.couponIssueDay, config.period, p.membershipPractice?.cycle) : null;
  const couponHint = couponDate ? `Show this card by ${couponDate.label}`
    : config.days == null ? 'No end date' : p.couponIssueDay == null ? 'No coupon issued' : 'Choose a valid duration';
  const edge = normaliseStampEdge(p.stampDesign.stampEdge);
  const motif = (extra = '') => edge === 'round'
    ? `<div class="programme-pass-motif${extra}" aria-hidden="true">${face}</div>`
    : `<div class="programme-pass-motif${extra}" data-stamp-edge="${edge}" aria-hidden="true"><svg class="programme-motif-edge" viewBox="-23 -23 46 46" width="46" height="46"><path d="${stampEdgePath(edge, 21)}" fill="${art.accent}"/><circle r="15.3" fill="none" stroke="${cardTextInk(art.accent)}" stroke-opacity=".62"/></svg><span class="programme-motif-centre" style="color:${cardTextInk(art.accent)}">${face}</span></div>`;
  const pointsValue = kind === 'points' ? Number(view[0]) || 0 : 0;
  const pointFace = kind === 'points' ? pointsPreview(config.tiers, pointsValue) : null;
  const stripLeads = kind === 'levels' || kind === 'prepaid' || kind === 'membership';
  const stripMetric = (label: string, extra = '') => `<div class="programme-feature programme-ledger" data-feature="${kind}"><small>${esc(label)}</small><b id="programme-balance" role="status">${esc(view[0])}</b>${extra}</div>`;
  let programmeFeature = motif();
  if (pointFace) {
    const progress = Math.round(pointFace.progress(pointsValue));
    const marks = pointFace.stops.map(cost => `<i style="--programme-progress:${Math.round(pointFace.progress(cost))}%" ${pointsValue >= cost ? 'data-earned' : ''}></i>`).join('');
    programmeFeature = `<div class="programme-points-meter"><small>Points</small><strong>${esc(view[0])}</strong><span style="--programme-progress:${progress}%" aria-hidden="true">${marks}</span>${p.showStampMark ? motif(' hp-points-stamp') : ''}</div>`;
  } else if (kind === 'levels') {
    const visits = sample?.visits ?? 0;
    const level = levelPreview(config, visits);
    programmeFeature = stripMetric('Your level', (p.previewPerks ? `<em>${esc(level.hint)}</em>` : '') + previewMeter(visits, level.maximum, level.stops));
  } else if (kind === 'prepaid') {
    programmeFeature = stripMetric('Available balance', p.previewPerks ? `<em>${esc(prepaidPreviewHint(config.bonus))}</em>` : '');
  } else if (kind === 'membership') {
    const remaining = sample?.issued ? Math.max(0, sample.current + sample.carry) : 0;
    const suffix = sample?.issued ? (remaining > config.visits ? '<em>visits left, including carryover</em>' : `<em>of ${config.visits} visits left</em>`) : `<em>${config.visits} visits included</em>`;
    programmeFeature = stripMetric(config.service.trim() || 'Membership', suffix + (renews ? `<em class="programme-membership-date">Until ${esc(renews.label)}</em>` : '') + previewMeter(remaining, Math.max(config.visits, remaining)));
  } else if (kind === 'coupon') {
    programmeFeature = `<div class="programme-feature programme-coupon-feature" data-feature="coupon"><small>Your coupon</small><strong class="programme-offer-text">${esc(couponOffer(config))}</strong><span class="programme-coupon-hint">${esc(couponHint)}</span></div>`;
  }
  const gift = wheel ? (p.previewPerks ? config.gift : p.earnedGift) : undefined;
  const challenge = kind === 'challenge';
  const progress = challenge ? Number(String(view[0]).split('/')[0]) || 0 : 0;
  const closed = challenge ? config.closed.map((_, i) => config.closed[(i + (sample?.issueDay || 0)) % 7]!) : [];
  const rawStrip = challenge
    ? challengeProgress(config.layout, config.length, progress, { base: art.base, accent: art.accent, pattern: art.pattern, design: art.design, name: art.name, mark: art.symbol, branding: art.logo, stampEdge: edge, startWeekday: sample?.issueDay ?? 0, statusLine: view[1], rewardLabel: config.challengeReward, previewTiming: art.previewTiming ?? null, pendingCheckIn: p.pendingChallenge }, closed)
    : wheel
      ? `<div class="programme-strip programme-art-strip programme-stamp-band" data-pattern="${esc(art.pattern)}">${renderStampArt({ design: p.stampDesign, n: filled, count: target, shopName: art.name, logoUrl: art.logo, endMark: 'wheel', previewGift: gift })}</div>`
      : kind === 'visit_pack'
        ? `<div class="programme-strip programme-art-strip programme-stamp-band">${renderStampArt({ design: p.stampDesign, n: sample?.issued ? config.visits - sample.visits : 0, count: config.visits, shopName: art.name, logoUrl: art.logo, visitPack: true })}</div>`
        : `<div class="programme-strip programme-art-strip"${p.previewPerks ? ' data-preview-artwork="content"' : ''} data-pattern="${esc(art.pattern)}"><svg class="programme-art-underlay" viewBox="0 0 480 185" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${cardBackdropMarkup({ ...art.design, base: art.base }, art.accent, art.name, art.symbol, art.logo)}</svg>${programmeFeature}</div>`;
  const strip = p.previewPerks && (challenge || wheel || kind === 'visit_pack') ? previewVector(rawStrip) : rawStrip;
  // a real card never shows the sample QR: an SVG that fails the check is drawn as an empty square, the code stays
  const real = p.qr ? { code: p.qr.code, svg: /^<svg[\s>]/.test(p.qr.svg) && !/<script|<foreignobject|\son\w+\s*=|javascript:/i.test(p.qr.svg) ? p.qr.svg : '<svg viewBox="0 0 29 29" aria-hidden="true"></svg>' } : null;
  const qr = real
    ? `<div class="studio-scan${editor && !apple ? ' wallet-google-code' : ''}" aria-label="Your card code, show it at the counter"><div class="studio-scan-paper">${real.svg}</div><small>${esc(real.code)}</small></div>`
    : p.hideSampleQr ? '' : `<div class="studio-scan${editor && !apple ? ' wallet-google-code' : ''}" aria-label="Sample checkout QR, not scannable"><div class="studio-scan-paper">${studioSampleQR}</div><small>SAMPLE · NOT SCANNABLE</small></div>`;
  const field = (title: string, value: string) => `<div><dt>${esc(title)}</dt><dd>${esc(value)}</dd></div>`;
  const left = config.length - progress;
  const details: Record<ProgrammeKind, [string, string][]> = {
    challenge: challenge ? [['Today', view[1]], ['To go', `${Math.max(0, left)}${left === 1 ? ' day' : ' days'}`], ['Reward', config.challengeReward]] : [],
    points: pointFace?.fields ?? [],
    levels: [['Your perk', config.levels[levelAt(config, p.state?.visits ?? 0)]?.perk || 'No perk set'], ['Next level', view[1]]],
    prepaid: [['Top up', config.bonus ? `${config.bonus}% extra` : 'No extra credit'], ['Pay', view[1]]],
    membership: [['Plan', config.service], renews ? ['Renews', renews.label] : ['Cycle', view[1]]],
    visit_pack: [['Pack', config.service], [config.days === null ? 'Valid' : 'Valid until', date?.label ?? (config.days === null ? 'No end date' : 'Not set')]],
    coupon: [['Offer', couponOffer(config)], ['Valid until', couponDate?.label ?? (config.days == null ? 'No end date' : 'Not set')]],
    spin: [['Prizes', config.tagline || config.prizes.map((x) => x.name).join(' · ')], ['To go', filled === target ? 'Ready to spin' : `${target - filled} to go`]],
  };
  const list = challenge && apple ? details.challenge.slice(0, 2) : details[kind];
  const fields = `<dl class="${apple ? 'programme-apple-fields wallet-apple-fields' : 'wallet-google-fields'}" id="programme-card-note">${list.map(([l, v]) => l === 'Renews' && renews ? `<div><dt>Renews</dt><dd><time datetime="${renews.date}">${esc(renews.label)}</time></dd></div>` : l === 'Valid until' && date ? `<div><dt>Valid until</dt><dd><time datetime="${date.date}">${esc(date.label)}</time></dd></div>` : field(l, v)).join('')}${field('Member', p.member)}${gift && !apple ? field('Halfway gift', `${gift.text} · Stamp ${gift.at}`) : ''}</dl>`;
  const terms = kind === 'coupon' && config.smallPrint.trim() ? `<details class="programme-coupon-terms"><summary>Small print</summary><p>${esc(config.smallPrint)}</p></details>` : '';
  const challengeRewardLine = challenge && apple ? `<p class="challenge-preview-reward"><span aria-hidden="true">◇</span> Day ${config.length}: ${esc(config.challengeReward)}</p>` : '';
  const appleGift = apple && p.previewPerks && gift ? `<p class="hp-halfway-pass-note">Halfway gift · ${esc(gift.text)} · stamp ${gift.at}</p>` : '';
  const header = `<div class="studio-pass-head"><span class="${editor && !apple ? 'studio-logo' : 'programme-pass-icon'}">${logo || svgMark(art.symbol)}</span><strong>${esc(art.name)}</strong>${apple ? (stripLeads ? '' : score) : editor ? `<p>${esc(`${art.name} ${d.name.toLowerCase()} card`)}</p>` : ''}</div>`;
  const style = { '--wallet-base': art.base, '--wallet-text': cardTextInk(art.base), '--merchant-ink': art.accent };
  const content = `<article class="studio-pass" aria-label="${esc(real ? `${art.name} ${d.name.toLowerCase()} card` : `${d.name} sample Wallet pass`)}">${header}${apple ? strip + challengeRewardLine + fields + terms + appleGift + qr : qr + (stripLeads ? '' : score) + strip + fields + terms}</article>`;
  if (!apple && editor) return { cls: 'studio-phone studio-wallet-preview wallet-google wallet-google-editor', device: 'android', style, artwork: strip, inner: `<div class="wallet-google-viewport" role="region" aria-label="Google Wallet preview, scroll for card details" tabindex="0" data-hp-id="${UI.card.programme.viewport}">${STATUS}${content}</div>` };
  return { cls: `studio-phone studio-wallet-preview ${apple ? 'wallet-apple' : 'wallet-google'}`, device: apple ? 'apple' : 'android', style, artwork: strip, inner: content };
}

/** Everything a programme phone needs, from the saved kind, config and design. */
export interface ProgrammePhoneInput {
  kind: ProgrammeKind; config: unknown; design: CardDesign; shopName: string; logoUrl?: string | null; member: string; platform: 'apple' | 'google';
  /** 'setup' = the stepper's sample customer (setupSampleState); 'start' = the dashboard's start state. */
  mode: 'setup' | 'start';
  editor?: boolean;
  googleChallenge?: { issuerName: string };
  /** The stepper's practice run: how far the sample customer got (days for Challenge, the kind's count otherwise). */
  practice?: number | null;
  currency?: string;
  practiceDay?: number;
  showStampMark?: boolean;
  couponIssueDay?: number;
  membershipPractice?: MembershipPracticeState | null;
}
export function programmePhone(p: ProgrammePhoneInput): ProgrammePhoneParts {
  const c = programmeConfig(p.kind, p.config);
  const art = programmeArt(p.design, p.shopName, p.logoUrl);
  // Merchant previews show sample issued cards; the real customer route never uses this sample state.
  let s = p.mode === 'setup' || p.kind === 'coupon' || p.kind === 'visit_pack' || p.kind === 'membership' || p.kind === 'prepaid' ? setupSampleState(p.kind, c) : programmeStart(p.kind, c);
  if (p.kind === 'membership' && p.membershipPractice) s.current = p.membershipPractice.remaining;
  if (p.practice != null) s = practiceState(p.kind, c, s, p.practice);
  if ((p.kind === 'visit_pack' || p.kind === 'coupon') && p.practiceDay != null) s.day = p.practiceDay;
  let v: [string, string];
  if (p.mode === 'setup' || p.kind === 'challenge') {
    if (p.mode === 'start' && p.kind === 'challenge') s = setupSampleState(p.kind, c);
    v = programmeView(p.kind, s, c, p.currency);
    if (p.kind === 'challenge' && p.mode === 'setup' && !s.ready) {
      const time = challengeSampleTime(c.delay);
      v[1] = c.delay === '0' ? 'Counts at the scan' : `Counts at ${time}`;
      art.previewTiming = { time, atScan: c.delay === '0' };
    }
  } else if (p.kind === 'spin' && p.practice == null) {
    v = [`${Math.min(c.target - 1, 3)} / ${c.target}`, programmeView(p.kind, s, c)[1]];
  } else v = programmeView(p.kind, s, c, p.currency);
  if (p.googleChallenge && p.platform === 'google' && p.kind === 'challenge') {
    // Google uses the PNG and native text fields, not the editor's illustrated SVG with text baked into the chart.
    const done = s.progress ?? 0;
    const state = { done, days: c.length, status: s.ready ? 'ready' : done > 0 ? 'active' : 'none',
      todayDone: done > 0, countsAtText: null, startWeekday: s.issueDay };
    const weeks = c.layout === 'weeks';
    const fields = googleChallengeFields(state, weeks);
    const hp = p.design.background === 'photo' ? null : heroPatternOf(p.design);
    const hero = googleChallengeImage('', {
      cardColor: heroColorOf(p.design), stampColor: p.design.stampColor, symbol: p.design.symbol,
      ...(hp ? { pattern: hp.generator, lineColor: hp.line, lineOpacity: hp.opacity } : {}),
      stampStyle: p.design.stampStyle, watermark: p.design.watermark, shopName: art.name, logoUrl: p.logoUrl,
      challenge: { layout: c.layout as ChallengeLayout, startWeekday: state.startWeekday, closedWeekdays: c.closed.flatMap((closed, i) => closed ? [i] : []) },
    }, state);
    const bg = walletBackground(art.base);
    const title = googleChallengeTitle(p.googleChallenge.issuerName, p.design.cardName ?? art.name, c.length);
    const reward = rewardLine({ kind: 'challenge', rewardText: c.challengeReward, stampsRequired: c.length, challengeDays: c.length });
    const firstName = passFirstName(p.member);
    const lab = (name: string, value: string) => `<div><dt>${esc(name)}</dt><dd>${esc(value)}</dd></div>`;
    const leader = art.logo ? `<img class="programme-shop-logo" src="${esc(art.logo)}" alt="">` : svgMark(art.symbol);
    const png = hero ? `<img class="google-challenge-hero" src="${esc(hero)}" alt="${esc(fields.alt)}" width="1032" height="812">` : '';
    return {
      cls: 'studio-phone studio-wallet-preview wallet-google wallet-google-editor', device: 'android',
      style: { '--wallet-base': bg, '--wallet-text': cardTextInk(bg), '--merchant-ink': art.accent }, artwork: png,
      inner: `<div class="wallet-google-viewport" role="region" aria-label="Google Wallet preview, scroll for card details" tabindex="0" data-hp-id="${UI.card.programme.viewport}">${STATUS}<article class="studio-pass google-challenge-pass" aria-label="Challenge sample Google Wallet pass">
        <div class="studio-pass-head"><span class="studio-logo">${leader}</span><strong>${esc(p.googleChallenge.issuerName)}</strong><p>${esc(title)}</p></div>
        <div class="studio-scan wallet-google-code" aria-label="Sample checkout QR, not scannable"><div class="studio-scan-paper">${studioSampleQR}</div><small>SAMPLE · NOT SCANNABLE</small></div>
        <dl class="google-challenge-row"><div><dt>Day</dt><dd id="programme-balance">${esc(fields.day)}</dd></div>${lab('Today', fields.today)}</dl>
        ${png}<dl class="google-challenge-row">${lab('Streak', fields.streak)}${firstName ? lab('Member', firstName) : ''}</dl>
        <dl class="wallet-google-fields" id="programme-card-note">${lab('Reward', reward)}</dl>
      </article></div>`,
    };
  }
  return programmeWallet({ kind: p.kind, platform: p.platform, art, stampDesign: p.design, view: v, config: c, currency: p.currency, previewPerks: true, couponIssueDay: (p.kind === 'coupon' || p.kind === 'visit_pack' || p.kind === 'membership') ? p.couponIssueDay ?? sampleCouponIssueDay() : undefined, showStampMark: p.showStampMark, membershipPractice: p.membershipPractice, state: s, editor: p.editor ?? true, member: p.member });
}
/** The stepper's practice count, as the prototype's sample state. */
function practiceState(kind: ProgrammeKind, c: ProtoProgrammeConfig, s: ProgrammeState, n: number): ProgrammeState {
  const k = Math.max(0, Math.trunc(n));
  const x = { ...s };
  if (kind === 'challenge') { x.issued = k > 0; x.progress = Math.min(c.length, k); x.day = x.progress; x.ready = k >= c.length; }
  else if (kind === 'spin') x.visits = Math.min(c.target, k);
  else if (kind === 'prepaid') { x.paid = k; x.bonus = 0; }
  else if (kind === 'membership') { x.issued = true; x.current = Math.max(0, c.visits - k); }
  else if (kind === 'coupon') { x.issued = true; x.redeemed = k > 0; }
  else if (kind === 'levels') x.visits = k;
  else if (kind === 'points') x.points = k;
  else if (kind === 'visit_pack') { x.issued = true; x.visits = Math.max(0, c.visits - k); }
  return x;
}

// ------------------------------------------------------------------------------------------------ the customer's card

/** What the customer's own card page knows about this card (POST /api/public/card). */
export interface CustomerCardProgress {
  /** paid visits on this card */
  visits: number;
  /** stamps on the card (Spin) */
  filled: number;
  gift?: PreviewStampGift;
  /** a Challenge card's days (null for other kinds) */
  challenge?: { status: 'none' | 'active' | 'pending' | 'ready' | 'broken' | 'redeemed' | 'closed'; done: number; days: number; todayDone: boolean; countsAtText: string | null; startWeekday: number | null } | null;
}
/**
 * The customer's REAL state on the prototype's state model (ProgramRules.empty + start, then what the server knows).
 * Points, Prepaid, Membership, Visit pack and Coupon have no counter flow yet (COUNTER_READY_KINDS), so nothing can
 * have been earned, loaded, started or issued on them: the card shows the prototype's start state (0 points, €0.00,
 * "Not started", "Not issued"), never a sample customer's made-up progress. Levels follow the card's paid visits,
 * Spin its stamps, Challenge its days.
 */
export function customerProgrammeState(kind: ProgrammeKind, c: ProtoProgrammeConfig, card: CustomerCardProgress, currency?: string): { state: ProgrammeState; view: [string, string] } {
  const s = programmeStart(kind, c);
  if (kind === 'levels') s.visits = Math.max(0, Math.trunc(card.visits) || 0);
  if (kind === 'spin') s.visits = Math.max(0, Math.min(c.target, Math.trunc(card.filled) || 0));
  if (kind === 'challenge') {
    const ch = card.challenge;
    const done = Math.max(0, Math.min(c.length, Math.trunc(ch?.done ?? 0) || 0));
    Object.assign(s, { issued: !!ch && ch.status !== 'none' && ch.status !== 'broken', progress: done, ready: ch?.status === 'ready', redeemed: ch?.status === 'redeemed', broken: ch?.status === 'broken', issueDay: ch?.startWeekday ?? 0 });
    // ProgramRules.view's words for each state; the server already knows today's (closed day, pending check-in, counted)
    const line = !ch ? 'Check in today'
      : ch.status === 'redeemed' ? 'Redeemed'
      : ch.status === 'ready' ? 'Reward ready'
      : ch.status === 'pending' ? (ch.countsAtText ? `Counts at ${ch.countsAtText}` : `Counts after ${c.delay} min`)
      : ch.status === 'broken' ? 'Streak ended'
      : ch.status === 'closed' ? 'Shop closed'
      : ch.todayDone ? 'Today counted' : 'Check in today';
    return { state: s, view: [`${done} / ${c.length}`, line] };
  }
  return { state: s, view: programmeView(kind, s, c, currency) };
}

/** The customer card page's face: the prototype's Apple Wallet pass for this kind, in the customer's real state. */
export function customerProgrammePhone(p: { kind: ProgrammeKind; config: unknown; design: CardDesign; shopName: string; logoUrl?: string | null; member: string; progress: CustomerCardProgress; currency?: string; qr: { svg: string; code: string } | null }): ProgrammePhoneParts {
  const c = programmeConfig(p.kind, p.config);
  if (p.kind === 'challenge' && p.progress.challenge?.days) c.length = p.progress.challenge.days;
  const art = programmeArt(p.design, p.shopName, p.logoUrl);
  const { state, view } = customerProgrammeState(p.kind, c, p.progress, p.currency);
  return programmeWallet({ kind: p.kind, platform: 'apple', art, stampDesign: p.design, view, config: c, currency: p.currency, state, earnedGift: p.progress.gift, pendingChallenge: p.progress.challenge?.status === 'pending', editor: false, member: p.member, qr: p.qr, hideSampleQr: p.qr === null });
}
