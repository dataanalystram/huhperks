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
import type { CardDesign } from '../../../shared/schemas/design';
import type { KindConfig, ProgramKind } from '../../../shared/schemas/programs';
import { UI } from '../../../shared/ui-ids';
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
  membership: { name: 'Membership', color: '#2d6455', stat: 'Visits available' },
  visit_pack: { name: 'Visit pack', color: '#83523c', stat: 'Visits remaining' },
  coupon: { name: 'Coupon', color: '#8a4c42', stat: 'Coupon status' },
  points: { name: 'Points', color: '#384f83', stat: 'Points balance' },
  levels: { name: 'Levels', color: '#2d6354', stat: 'Current level' },
  spin: { name: 'Spin to win', color: '#67517d', stat: 'Qualification' },
};
const DAYS_OF_WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const HEX = /^#[0-9a-fA-F]{6}$/;
/** A checked #rrggbb colour (lower case), else the fallback. Nothing else ever reaches a style attribute. */
export const hex = (v: unknown, fallback: string) => (typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : fallback);
/** ProgramRules.money (en-IE euros from cents). */
export const money = (c: number) => new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' }).format((Number(c) || 0) / 100);
const int = (v: unknown, f: number) => (Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : f);
const str = (v: unknown, f = '') => (typeof v === 'string' ? v : v == null ? f : String(v));

// ------------------------------------------------------------------------------------------------ config model

/** The prototype's checked config (ProgramRules.validate(...).config), per kind. */
export interface ProtoProgrammeConfig {
  // challenge
  length: number; challengeReward: string; delay: string; weeklyRest: number; totalRest: number; closed: boolean[]; reminder: string; layout: string;
  // prepaid
  topup: number; sale: number; presets: number[]; preset1: number; bonus: number; bonusCap: number;
  // membership / pack / coupon
  price: number; period: string; visits: number; roll: string; days: number | null; service: string;
  discountType: 'percent' | 'fixed'; percent: number; fixed: number; minimum: number; offer: string;
  // points
  earnMode: 'spend' | 'visit'; rate: number; visitRate: number; tiers: { cost: number; name: string }[];
  // levels (ours: 2–5 levels; level 0 is where everyone starts)
  levels: { name: string; after: number; perk: string }[];
  // wheel
  target: number; gift?: PreviewStampGift; joiningStamp: 'on' | 'off'; tagline: string; prizes: { name: string; frequency: string }[];
}

/** Prototype defaults (ProgramRules.defaults) for the settings our API has no field for. */
const PROTO_DEFAULTS = { topup: 2000, sale: 800, bonusCap: 500, roll: 'none', service: 'Standard class', couponMinimum: 1000, pointsMinimum: 100 } as const;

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
    discountType: 'percent', percent: 20, fixed: 500, minimum: PROTO_DEFAULTS.couponMinimum, offer: '',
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
      const list = presets.length ? presets : base.presets;
      return { ...base, presets: list, preset1: list[0]!, topup: list[0]!, bonus: Math.max(0, int(c.bonusPercent, 10)) };
    }
    case 'membership':
      return { ...base, price: Math.max(0, int(c.priceCents, 3000)), period: c.period === 'week' ? 'week' : 'month', visits: Math.max(0, int(c.visits, 4)) };
    case 'visit_pack':
      return { ...base, price: Math.max(0, int(c.priceCents, 6000)), visits: Math.max(0, int(c.visits, 10)), days: Math.max(1, int(c.validDays, 90)), service: str(c.packName, base.service) };
    case 'coupon': {
      // Our offer is one line of text. The prototype has a structured percent / fixed offer: read it from the line.
      const offer = str(c.offer, '');
      const pct = offer.match(/(\d{1,3})\s*%/), eur = offer.match(/€\s*(\d{1,6})(?:[.,](\d{1,2}))?/);
      const fixed = eur ? Number(eur[1]) * 100 + Number((String(eur[2] ?? '') + '00').slice(0, 2)) : 0;
      return { ...base, offer, discountType: !pct && eur ? 'fixed' : 'percent', percent: pct ? Math.min(100, Number(pct[1])) : 0, fixed, days: c.days == null ? null : Math.max(1, int(c.days, 14)) };
    }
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
  if (kind === 'levels') s.visits = c.levels[1]?.after ?? 0;
  if (kind === 'prepaid') s.paid = c.preset1 || c.topup;
  if (kind === 'membership') { s.issued = true; s.current = Math.min(c.visits, 4); }
  if (kind === 'visit_pack') { s.issued = true; s.visits = Math.min(c.visits, 5); }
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
/** ProgramRules.view: [the big value, the line under it]. */
export function programmeView(kind: ProgrammeKind, s: ProgrammeState, c: ProtoProgrammeConfig): [string, string] {
  if (kind === 'challenge') return [`${s.progress || 0} / ${c.length}`, s.redeemed ? 'Redeemed' : s.ready ? 'Reward ready' : s.pendingDay === s.day ? `Counts after ${c.delay} min` : s.broken ? 'Streak ended' : c.closed[s.day % 7] ? 'Shop closed' : s.countedDay === s.day ? 'Today counted' : 'Check in today'];
  if (kind === 'prepaid') return [money(s.paid + s.bonus), `Paid ${money(s.paid)} · extra ${money(s.bonus)}`];
  if (kind === 'membership') return [s.issued ? String(s.current + s.carry) : 'Not started', `${money(c.price)} per ${c.period} · ${s.carry} carried visit(s)`];
  if (kind === 'visit_pack') return [expired(s, c) ? 'Expired' : s.issued ? String(s.visits) : 'Not issued', s.issued ? `Issued on day ${s.issueDay}${c.days != null ? ` · expires at start of day ${s.issueDay + c.days}` : ''}` : `${c.visits} visits · ${c.days} days`];
  if (kind === 'coupon') return [s.redeemed ? 'Redeemed' : expired(s, c) ? 'Expired' : s.issued ? 'Ready' : 'Not issued', `${couponOffer(c)} · minimum ${money(c.minimum)}`];
  if (kind === 'points') { const n = c.tiers.find((t) => t.cost > s.points); return [String(s.points), n ? `${n.cost} points unlock ${n.name}` : `${c.tiers.length} reward tier(s) available`]; }
  if (kind === 'levels') {
    const i = levelAt(c, s.visits), here = c.levels[i]!, next = c.levels[i + 1];
    return [here.name, i > 0 ? here.perk : `${next?.after ?? 0} visits unlock ${next?.name ?? ''}`];
  }
  return [`${s.visits} / ${c.target}`, s.last ? `Last sample prize: ${s.last}` : 'One reveal per full sample card'];
}
/** The offer the prototype draws ("20% off" / "€5.00 off"); ours falls back to the saved offer line. */
function couponOffer(c: ProtoProgrammeConfig): string {
  if (c.discountType === 'fixed' && c.fixed > 0) return `${money(c.fixed)} off`;
  if (c.percent > 0) return `${c.percent}% off`;
  return c.offer;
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
  kind: ProgrammeKind; platform: 'apple' | 'google'; art: ProgrammeArt; stampDesign: CardDesign; view: [string, string]; config: ProtoProgrammeConfig;
  /** The sample run's state (the stepper's practice run and the spin rehearsal); none = the start state. */
  state?: ProgrammeState | null;
  /** Only sample merchant cards show the configured gift; customer cards do not issue this reward. */
  previewPerks?: boolean;
  earnedGift?: PreviewStampGift;
  /** programmeWallet `editor`: the studio's Google face (logo badge, card title, scrolling viewport). */
  editor?: boolean;
  member: string;
  /** The customer's own card (/card#…): a real, scannable QR (an SVG from the qrcode library, built from the card's
   * code only) and the code under it, in place of the prototype's sample QR and its "SAMPLE · NOT SCANNABLE" line. */
  qr?: { svg: string; code: string } | null;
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
  const motif = `<div class="programme-pass-motif" aria-hidden="true">${face}</div>`;
  const pointsValue = kind === 'points' ? Number(view[0]) || 0 : 0;
  const goal = kind === 'points' ? (config.tiers.find((t) => t.cost > pointsValue) ?? config.tiers.at(-1)!).cost : 1;
  const pointsStrip = `<div class="programme-points-meter"><div class="programme-pass-motif hp-points-stamp" aria-hidden="true">${face}</div><small>POINTS</small><strong>${esc(view[0])}</strong><span style="--points-progress:${Math.min(100, Math.round((pointsValue / goal) * 100))}%"></span></div>`;
  const gift = wheel ? (p.previewPerks ? config.gift : p.earnedGift) : undefined;
  const challenge = kind === 'challenge';
  const progress = challenge ? Number(String(view[0]).split('/')[0]) || 0 : 0;
  const closed = challenge ? config.closed.map((_, i) => config.closed[(i + (sample?.issueDay || 0)) % 7]!) : [];
  const strip = challenge
    ? challengeProgress(config.layout, config.length, progress, { base: art.base, accent: art.accent, pattern: art.pattern, design: art.design, name: art.name, mark: art.symbol, branding: art.logo, previewTiming: art.previewTiming ?? null }, closed)
    : wheel
      ? `<div class="programme-strip programme-art-strip programme-stamp-band" data-pattern="${esc(art.pattern)}">${renderStampArt({ design: p.stampDesign, n: filled, count: target, shopName: art.name, logoUrl: art.logo, endMark: 'wheel', previewGift: gift })}</div>`
      : `<div class="programme-strip programme-art-strip" data-pattern="${esc(art.pattern)}"><svg class="programme-art-underlay" viewBox="0 0 480 185" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${cardBackdropMarkup({ ...art.design, base: art.base }, art.accent, art.name, art.symbol, art.logo)}</svg>${kind === 'points' ? pointsStrip : motif}</div>`;
  // a real card never shows the sample QR: an SVG that fails the check is drawn as an empty square, the code stays
  const real = p.qr ? { code: p.qr.code, svg: /^<svg[\s>]/.test(p.qr.svg) && !/<script|<foreignobject|\son\w+\s*=|javascript:/i.test(p.qr.svg) ? p.qr.svg : '<svg viewBox="0 0 29 29" aria-hidden="true"></svg>' } : null;
  const qr = real
    ? `<div class="studio-scan${editor && !apple ? ' wallet-google-code' : ''}" aria-label="Your card code, show it at the counter"><div class="studio-scan-paper">${real.svg}</div><small>${esc(real.code)}</small></div>`
    : `<div class="studio-scan${editor && !apple ? ' wallet-google-code' : ''}" aria-label="Sample checkout QR, not scannable"><div class="studio-scan-paper">${studioSampleQR}</div><small>SAMPLE · NOT SCANNABLE</small></div>`;
  const field = (title: string, value: string) => `<div><dt>${esc(title)}</dt><dd>${esc(value)}</dd></div>`;
  const amount = Number(view[0]) || 0;
  const next = kind === 'points' ? config.tiers.find((t) => t.cost > amount) ?? config.tiers.at(-1)! : null;
  const left = config.length - progress;
  const offer = couponOffer(config);
  const details: Record<ProgrammeKind, [string, string][]> = {
    challenge: challenge ? [['Today', view[1]], ['To go', `${Math.max(0, left)}${left === 1 ? ' day' : ' days'}`], ['Reward', config.challengeReward]] : [],
    points: next ? [['Next reward', next.name], ['To go', amount >= next.cost ? 'Ready' : `${next.cost - amount} points`]] : [],
    levels: [['Your perk', view[1]], ['Level', view[0]]],
    prepaid: [['Top up', `${config.bonus}% extra`], ['Pay', view[1]]],
    membership: [['Plan', config.period === 'week' ? 'Weekly membership' : 'Monthly membership'], ['Cycle', view[1]]],
    visit_pack: [['Pack', `${config.visits} visits`], ['Valid for', config.days == null ? 'No end date' : `${config.days} days`]],
    coupon: [['Offer', offer], ['Valid for', config.days == null ? 'No end date' : `${config.days} days`]],
    spin: [['Prizes', config.tagline || config.prizes.map((x) => x.name).join(' · ')], ['To go', filled === target ? 'Ready to spin' : `${target - filled} to go`]],
  };
  const list = challenge && apple ? details.challenge.slice(0, 2) : details[kind];
  const fields = `<dl class="${apple ? 'programme-apple-fields wallet-apple-fields' : 'wallet-google-fields'}" id="programme-card-note">${list.map(([l, v]) => field(l, v)).join('')}${field('Member', p.member)}${gift && !apple ? field('Halfway gift', `${gift.text} · Stamp ${gift.at}`) : ''}</dl>`;
  const challengeRewardLine = challenge && apple ? `<p class="challenge-preview-reward"><span aria-hidden="true">◇</span> Day ${config.length}: ${esc(config.challengeReward)}</p>` : '';
  const appleGift = apple && p.previewPerks && gift ? `<p class="hp-halfway-pass-note">Halfway gift · ${esc(gift.text)} · stamp ${gift.at}</p>` : '';
  const header = `<div class="studio-pass-head"><span class="${editor && !apple ? 'studio-logo' : 'programme-pass-icon'}">${logo || svgMark(art.symbol)}</span><strong>${esc(art.name)}</strong>${apple ? score : editor ? `<p>${esc(`${art.name} ${d.name.toLowerCase()} card`)}</p>` : ''}</div>`;
  const style = { '--wallet-base': art.base, '--wallet-text': cardTextInk(art.base), '--merchant-ink': art.accent };
  const content = `<article class="studio-pass" aria-label="${esc(real ? `${art.name} ${d.name.toLowerCase()} card` : `${d.name} sample Wallet pass`)}">${header}${apple ? strip + challengeRewardLine + fields + appleGift + qr : qr + score + strip + fields}</article>`;
  if (!apple && editor) return { cls: 'studio-phone studio-wallet-preview wallet-google wallet-google-editor', device: 'android', style, artwork: strip, inner: `<div class="wallet-google-viewport" role="region" aria-label="Google Wallet preview, scroll for card details" tabindex="0" data-hp-id="${UI.card.programme.viewport}">${STATUS}${content}</div>` };
  return { cls: `studio-phone studio-wallet-preview ${apple ? 'wallet-apple' : 'wallet-google'}`, device: apple ? 'apple' : 'android', style, artwork: strip, inner: content };
}

/** Everything a programme phone needs, from the saved kind, config and design. */
export interface ProgrammePhoneInput {
  kind: ProgrammeKind; config: unknown; design: CardDesign; shopName: string; logoUrl?: string | null; member: string; platform: 'apple' | 'google';
  /** 'setup' = the stepper's sample customer (setupSampleState); 'start' = the dashboard's start state. */
  mode: 'setup' | 'start';
  editor?: boolean;
  /** The stepper's practice run: how far the sample customer got (days for Challenge, the kind's count otherwise). */
  practice?: number | null;
}
export function programmePhone(p: ProgrammePhoneInput): ProgrammePhoneParts {
  const c = programmeConfig(p.kind, p.config);
  const art = programmeArt(p.design, p.shopName, p.logoUrl);
  let s = p.mode === 'setup' ? setupSampleState(p.kind, c) : programmeStart(p.kind, c);
  const run = p.mode === 'setup' && p.kind === 'spin';
  if (p.practice != null) s = practiceState(p.kind, c, s, p.practice);
  let v: [string, string];
  if (p.mode === 'setup' || p.kind === 'challenge') {
    if (p.mode === 'start' && p.kind === 'challenge') s = setupSampleState(p.kind, c);
    v = programmeView(p.kind, s, c);
    if (p.kind === 'challenge' && p.mode === 'setup') {
      const time = challengeSampleTime(c.delay);
      v[1] = c.delay === '0' ? 'Counts at the scan' : `Counts at ${time}`;
      art.previewTiming = { time, atScan: c.delay === '0' };
    }
  } else if (p.kind === 'spin' && p.practice == null) {
    v = [`${Math.min(c.target - 1, 3)} / ${c.target}`, programmeView(p.kind, s, c)[1]];
  } else v = programmeView(p.kind, s, c);
  return programmeWallet({ kind: p.kind, platform: p.platform, art, stampDesign: p.design, view: v, config: c, previewPerks: true, state: run || p.practice != null ? s : null, editor: p.editor ?? true, member: p.member });
}
/** The stepper's practice count, as the prototype's sample state. */
function practiceState(kind: ProgrammeKind, c: ProtoProgrammeConfig, s: ProgrammeState, n: number): ProgrammeState {
  const k = Math.max(0, Math.trunc(n));
  const x = { ...s };
  if (kind === 'challenge') { x.issued = k > 0; x.progress = Math.min(c.length, k); x.day = x.progress; x.ready = k >= c.length; }
  else if (kind === 'spin') x.visits = Math.min(c.target, k);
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
export function customerProgrammeState(kind: ProgrammeKind, c: ProtoProgrammeConfig, card: CustomerCardProgress): { state: ProgrammeState; view: [string, string] } {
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
  return { state: s, view: programmeView(kind, s, c) };
}

/** The customer card page's face: the prototype's Apple Wallet pass for this kind, in the customer's real state. */
export function customerProgrammePhone(p: { kind: ProgrammeKind; config: unknown; design: CardDesign; shopName: string; logoUrl?: string | null; member: string; progress: CustomerCardProgress; qr: { svg: string; code: string } | null }): ProgrammePhoneParts {
  const c = programmeConfig(p.kind, p.config);
  const art = programmeArt(p.design, p.shopName, p.logoUrl);
  const { state, view } = customerProgrammeState(p.kind, c, p.progress);
  return programmeWallet({ kind: p.kind, platform: 'apple', art, stampDesign: p.design, view, config: c, state, earnedGift: p.progress.gift, editor: false, member: p.member, qr: p.qr });
}
