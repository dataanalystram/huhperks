/**
 * Card model shared by the designer, the onboarding wizard, the pass previews and the counter:
 * kind metadata, place-type defaults, designer parts per kind and the fields a pass shows per kind.
 * Kind list/order and the field sets follow the reference product; all wording is HuhPerks' own.
 * Ported in spirit from the prototype's card-kind.js / program-rules.js (studioKindTypes, ProgramRules).
 */
import type { ProgramKind, KindConfig, AnyKindConfig, ChallengeLayout } from './schemas/programs';
import { prizeChances } from './schemas/programs';
import type { PresetId, StampSymbol } from './schemas/design';
import type { TemplateId } from './program';
import { sampleFilled } from './card-scene';
import { membershipRenewal, membershipSampleRemaining } from './membership-preview';
import { couponWindow, sampleCouponIssueDay } from './coupon-calendar';
import { closedSummary, hourLabel, sampleCountsAt, sampleDone, weekdayOf } from './challenge';

export const KIND_META: Record<ProgramKind, { name: string; blurb: string; preset: PresetId }> = {
  stamps: { name: 'Stamps', blurb: 'One stamp per visit. Fill the card and the reward is theirs.', preset: 'black' },
  challenge: { name: 'Challenge', blurb: 'A check-in every day keeps the streak going. The last day earns the reward.', preset: 'navy' },
  spin: { name: 'Spin to win', blurb: 'One stamp per visit. A full card earns a spin for one of your prizes.', preset: 'black' },
  points: { name: 'Points', blurb: 'Points for every euro they spend, swapped for rewards you pick.', preset: 'black' },
  levels: { name: 'Levels', blurb: 'Visits move them up a level, with optional perks along the way.', preset: 'navy' },
  prepaid: { name: 'Prepaid', blurb: 'They add credit at the till and spend it on later visits.', preset: 'plum' },
  membership: { name: 'Membership', blurb: 'A set number of visits each month or each week.', preset: 'forest' },
  visit_pack: { name: 'Visit pack', blurb: 'A bundle of visits paid upfront, like ten classes.', preset: 'brick' },
  coupon: { name: 'Coupon', blurb: 'One offer they can use once, like 20% off a first visit.', preset: 'sand' },
};
export const KIND_ORDER: ProgramKind[] = ['stamps', 'challenge', 'spin', 'points', 'levels', 'prepaid', 'membership', 'visit_pack', 'coupon'];

export type PlaceId = 'barber' | 'hair' | 'nails' | 'beauty' | 'cafe' | 'bakery' | 'restaurant' | 'gym' | 'pet' | 'florist' | 'retail' | 'auto' | 'other';
export interface PlaceDef {
  id: PlaceId;
  label: string;
  stamps: number;
  rewards: [string, string, string];
  preset: PresetId;
  symbol: StampSymbol;
  template: TemplateId;
  sampleName: string;
  gift: string;
  reminder: string;
  offers: [string, string, string];
  prizes: [string, string, string];
  /** Template gallery (ported from the chatgpt/ prototype's templates): a short line and the filter it sits under. */
  hint: string;
  group: SegmentId;
}
/** Template gallery filters, from the prototype (app.js `segments`). */
export const SEGMENTS = [['all', 'All shops'], ['food', 'Food & drink'], ['appointments', 'Appointments'], ['sessions', 'Classes & services'], ['retail', 'Retail']] as const;
export type SegmentId = Exclude<(typeof SEGMENTS)[number][0], 'all'>;
export const PLACES: PlaceDef[] = [
  { id: 'barber', label: 'Barber', stamps: 10, rewards: ['A free haircut', 'A free beard trim', 'Half price cut'], preset: 'navy', symbol: 'scissors', template: 'barber', sampleName: 'Quay Street Barbers', gift: 'A free hot towel', reminder: 'Due a trim? We are around the corner.', offers: ['20% off your next visit', 'A free beard trim', 'Bring a friend for free'], prizes: ['A free hot towel', 'A free beard trim', 'A free haircut'], hint: 'Cuts & grooming', group: 'appointments' },
  { id: 'hair', label: 'Hair salon', stamps: 8, rewards: ['A free blow-dry', 'A free treatment', '20% off a colour'], preset: 'plum', symbol: 'sparkle', template: 'beauty', sampleName: 'Fern Hair Studio', gift: 'A free deep condition', reminder: 'Hair day? We are just here.', offers: ['20% off your next visit', 'A free blow-dry', 'Bring a friend for free'], prizes: ['A free treatment', 'A free blow-dry', '20% off a colour'], hint: 'Cuts, colour & styling', group: 'appointments' },
  { id: 'nails', label: 'Nails', stamps: 8, rewards: ['A free gel upgrade', '50% off a manicure', 'A free pedicure'], preset: 'blush', symbol: 'drop', template: 'beauty', sampleName: 'Lumen Nails', gift: 'A free top coat', reminder: 'Time for your nails? We are close by.', offers: ['20% off your next visit', 'A free gel upgrade', 'Bring a friend for free'], prizes: ['A free top coat', '50% off a manicure', 'A free gel upgrade'], hint: 'Nails & beauty', group: 'appointments' },
  { id: 'beauty', label: 'Beauty or lashes', stamps: 6, rewards: ['A free lash fill', 'A free brow tint', '20% off a facial'], preset: 'plum', symbol: 'heart', template: 'beauty', sampleName: 'Juniper Brow Bar', gift: 'A free brow tidy', reminder: 'Lashes due? We are nearby.', offers: ['20% off your next visit', 'A free lash fill', 'Bring a friend for free'], prizes: ['A free brow tidy', 'A free brow tint', 'A free lash fill'], hint: 'Lashes, brows & treatments', group: 'appointments' },
  { id: 'cafe', label: 'Café', stamps: 8, rewards: ['A free coffee', 'A free pastry', 'A free cake slice'], preset: 'black', symbol: 'cup', template: 'cafe', sampleName: 'Little Milk Bar', gift: 'A free cookie', reminder: 'Coffee time? We are right here.', offers: ['20% off your next visit', 'A free coffee', 'Bring a friend for free'], prizes: ['A free coffee', 'A free pastry', 'Your next visit free'], hint: 'Coffee & quick bites', group: 'food' },
  { id: 'bakery', label: 'Bakery', stamps: 8, rewards: ['A free pastry', 'A free loaf', 'A free coffee'], preset: 'black', symbol: 'croissant', template: 'cafe', sampleName: 'Rise Bakehouse', gift: 'A free cookie', reminder: 'Fresh out of the oven, just around the corner.', offers: ['20% off your next visit', 'A free pastry', 'Bring a friend for free'], prizes: ['A free cookie', 'A free pastry', 'A free loaf'], hint: 'Bakes & bread', group: 'food' },
  { id: 'restaurant', label: 'Restaurant', stamps: 8, rewards: ['A free dessert', 'A free starter', '20% off your bill'], preset: 'brick', symbol: 'cloche', template: 'cafe', sampleName: 'Harbour Kitchen', gift: 'A free side', reminder: 'Hungry? Your table is close by.', offers: ['20% off your next visit', 'A free dessert', 'Bring a friend for free'], prizes: ['A free side', 'A free dessert', 'A free starter'], hint: 'Meals & orders', group: 'food' },
  { id: 'gym', label: 'Gym or studio', stamps: 10, rewards: ['A free class', 'A free smoothie', 'A free PT session'], preset: 'black', symbol: 'dumbbell', template: 'barber', sampleName: 'North Wall Studio', gift: 'A free smoothie', reminder: 'Class time? The studio is near.', offers: ['20% off your next visit', 'A free class', 'Bring a friend for free'], prizes: ['A free smoothie', 'A free class', 'A free PT session'], hint: 'Studios & classes', group: 'sessions' },
  { id: 'pet', label: 'Pet groomer', stamps: 6, rewards: ['A free nail trim', 'A free bath', '20% off a groom'], preset: 'forest', symbol: 'paw', template: 'beauty', sampleName: 'Waggy Tails', gift: 'A free treat bag', reminder: 'Groom due? We are nearby.', offers: ['20% off your next visit', 'A free nail trim', 'Bring a friend for free'], prizes: ['A free treat bag', 'A free nail trim', 'A free bath'], hint: 'Grooming & care', group: 'appointments' },
  { id: 'florist', label: 'Florist', stamps: 8, rewards: ['A free bunch', 'A free vase', '20% off a bouquet'], preset: 'sage', symbol: 'flower', template: 'beauty', sampleName: 'Petal & Stem', gift: 'A free single stem', reminder: 'Fresh flowers are right around the corner.', offers: ['20% off your next visit', 'A free bunch', 'Bring a friend for free'], prizes: ['A free single stem', 'A free vase', 'A free bunch'], hint: 'Bouquets & arrangements', group: 'retail' },
  { id: 'retail', label: 'Independent retail', stamps: 8, rewards: ['€5 off an eligible purchase', 'A free accessory', 'Free gift wrap'], preset: 'plum', symbol: 'bag', template: 'cafe', sampleName: 'Open Shelf Books', gift: 'Free gift wrap', reminder: 'Something new on the shelves, just around the corner.', offers: ['20% off your next visit', 'A free accessory', 'Bring a friend for free'], prizes: ['Free gift wrap', 'A free accessory', '€5 off'], hint: 'Books, gifts & specialist shops', group: 'retail' },
  { id: 'auto', label: 'Car wash & care', stamps: 8, rewards: ['A free wheel clean', 'A free wash upgrade', '€5 off a full clean'], preset: 'navy', symbol: 'car', template: 'barber', sampleName: 'Rinse Club', gift: 'A free air freshener', reminder: 'Time for a wash? We are close by.', offers: ['20% off your next wash', 'A free wheel clean', 'Bring a friend for free'], prizes: ['A free air freshener', 'A free wheel clean', 'A free wash'], hint: 'Washes & repeat services', group: 'sessions' },
  { id: 'other', label: 'Something else', stamps: 8, rewards: ['A free visit', '20% off', 'A small gift'], preset: 'black', symbol: 'star', template: 'cafe', sampleName: 'Your business', gift: 'A small treat', reminder: 'Passing? We are right here.', offers: ['20% off your next visit', 'A free visit', 'Bring a friend for free'], prizes: ['A small gift', '20% off', 'A free visit'], hint: 'Any business with repeat customers', group: 'retail' },
];
export const placeById = (id: string | null | undefined): PlaceDef => PLACES.find((p) => p.id === id) ?? PLACES[4]!;

/** Designer parts per kind, in "Next:" order. `kind` is first for every kind. */
export type PartId =
  | 'kind' | 'stamps' | 'reward' | 'prizes' | 'gift' | 'earn' | 'rewards' | 'levels' | 'topups' | 'bonus'
  | 'visits' | 'price' | 'pack' | 'offer' | 'days' | 'print' | 'colours' | 'background' | 'stamp' | 'name'
  // design-2: Challenge steps
  | 'length' | 'link' | 'timer' | 'rest' | 'closed' | 'reminder' | 'layout' | 'points-welcome' | 'points-expiry';
// Appearance is shared by the designer tiles and the setup steps for every card kind.
const APPEARANCE_PARTS = ['colours', 'background', 'stamp', 'name'] as const;
export const PARTS: Record<ProgramKind, PartId[]> = {
  stamps: ['kind', 'stamps', 'reward', 'gift', ...APPEARANCE_PARTS],
  challenge: ['kind', 'length', 'reward', 'link', 'timer', 'rest', 'closed', 'reminder', 'layout', ...APPEARANCE_PARTS],
  spin: ['kind', 'stamps', 'prizes', 'gift', ...APPEARANCE_PARTS],
  points: ['kind', 'earn', 'rewards', 'points-welcome', 'points-expiry', ...APPEARANCE_PARTS],
  levels: ['kind', 'levels', 'colours', 'background', 'name'],
  prepaid: ['kind', 'topups', 'bonus', 'colours', 'background', 'name'],
  membership: ['kind', 'visits', 'price', 'colours', 'background', 'name'],
  visit_pack: ['kind', 'pack', 'price', 'days', ...APPEARANCE_PARTS],
  coupon: ['kind', 'offer', 'days', 'print', 'colours', 'background', 'name'],
};
export const PART_LABEL: Record<PartId, string> = {
  kind: 'Kind of card', stamps: 'Stamps', reward: 'Reward', prizes: 'Prizes', gift: 'Gift on the way', earn: 'How they earn', rewards: 'Rewards',
  'points-welcome': 'For joining', 'points-expiry': 'Points end',
  levels: 'Levels', topups: 'Top-ups', bonus: 'Extra credit', visits: 'Visits', price: 'Price', pack: 'Visits in a pack', offer: 'Offer',
  days: 'Time to use it', print: 'Small print', colours: 'Colours', background: 'Background', stamp: 'Stamp', name: 'Name and logo',
  length: 'Days in a row', link: 'Last-day link', timer: 'When a day counts', rest: 'Rest days', closed: 'Closed days', reminder: 'Evening reminder', layout: 'How days are drawn',
};
/** design-2: Challenge day layouts, in picker order, with their names. */
export const LAYOUT_LABEL = { weeks: 'Weeks', calendar: 'Calendar', count: 'Count', ring: 'Ring', stamps: 'Stamps' } as const;
export const delayLabel = (m: number) => (m === 0 ? 'At the scan' : m === 60 ? 'After an hour' : m === 120 ? 'After two hours' : `After ${m} minutes`);

/** design-2 (P7): the setup stepper for every kind: its own parts in order, then a review. */
export type SetupStep = Exclude<PartId, 'kind'> | 'review';
export const SETUP_KINDS = KIND_ORDER;
export const setupSteps = (kind: ProgramKind): SetupStep[] => [...PARTS[kind].filter((p): p is Exclude<PartId, 'kind'> => p !== 'kind'), 'review'];
/** The step a setup URL segment names: a step name, or its 1-based number (/1 is the first step). Anything else is the first step. */
export function setupStepFromUrl(kind: ProgramKind, seg: string | undefined): SetupStep {
  const steps = setupSteps(kind);
  if (seg && /^[1-9][0-9]?$/.test(seg)) return steps[Number(seg) - 1] ?? steps[0]!;
  return (steps as string[]).includes(seg ?? '') ? (seg as SetupStep) : steps[0]!;
}

export const euro = (cents: number) => `€${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;

/** Short value line for a designer tile. */
export function partValue(part: PartId, kind: ProgramKind, cfg: AnyKindConfig, extra: { name: string; currency?: string }): string {
  const c = cfg as any;
  const days = kind === 'visit_pack' ? c.validDays : c.days;
  switch (part) {
    case 'kind': return KIND_META[kind].name;
    case 'stamps': return String(c.stamps);
    case 'reward': return c.reward;
    case 'length': return `${c.days} days`;
    case 'link': return c.lastDayLink ? c.lastDayLink.label : 'None';
    case 'timer': return delayLabel(c.countAfterMinutes);
    case 'rest': return `${c.restPerWeek} a week, ${c.restTotal} in all`;
    case 'closed': return closedSummary(c.closedWeekdays).replace(/\.$/, '');
    case 'reminder': return c.reminderHour == null ? 'No reminder' : hourLabel(c.reminderHour);
    case 'layout': return LAYOUT_LABEL[c.layout as keyof typeof LAYOUT_LABEL] ?? '';
    case 'prizes': return `${c.prizes.length} prizes`;
    case 'gift': return c.gift?.on ? `${c.gift.text}, stamp ${c.gift.atStamp ?? Math.round(c.stamps / 2)}` : 'None';
    case 'earn': return c.earnBy === 'spend' ? `${c.pointsPerEuro} per €1` : `${c.pointsPerVisit} a visit`;
    case 'points-welcome': return c.welcomePoints ? `${c.welcomePoints} points` : 'None';
    case 'points-expiry': return c.expiryMonths == null ? 'Never' : `After ${c.expiryMonths} months`;
    case 'rewards': return `${c.rewards.length} ${c.rewards.length === 1 ? 'reward' : 'rewards'}`;
    case 'levels': return `${c.levels.length} levels`;
    case 'topups': return c.amountsCents.filter((n: number) => n > 0).map((n: number) => new Intl.NumberFormat('en-IE', { style: 'currency', currency: extra.currency ?? 'EUR', minimumFractionDigits: n % 100 ? 2 : 0 }).format(n / 100)).join(' · ') || 'No amounts set';
    case 'bonus': return `${c.bonusPercent}% extra`;
    case 'visits': return `${c.visits} a ${c.period} · ${c.planName || 'Unnamed plan'}`;
    case 'price': return kind === 'membership' ? `${c.priceCents > 0 ? new Intl.NumberFormat('en-IE', { style: 'currency', currency: extra.currency ?? 'EUR' }).format(c.priceCents / 100) : 'Price not set'} a ${c.period}` : kind === 'visit_pack' ? (c.priceCents > 0 ? new Intl.NumberFormat('en-IE', { style: 'currency', currency: extra.currency ?? 'EUR' }).format(c.priceCents / 100) : 'Price not set') : euro(c.priceCents);
    case 'pack': return `${c.packName || 'Unnamed pack'} · ${c.visits} visits`;
    case 'offer': return c.offer;
    case 'days': return days == null ? 'No end date' : days < 1 ? 'Validity not set' : `${days} ${days === 1 ? 'day' : 'days'}`;
    case 'print': return c.smallPrint || 'None';
    case 'name': return extra.name;
    default: return '';
  }
}

export interface PassField { label: string; value: string }
export interface PassModel {
  headLabel: string;
  headValue: string;
  /** stamp row: total slots and filled; null for kinds without stamps */
  slots: { total: number; filled: number; giftAt: number | null; last: 'reward' | 'wheel' | 'number' } | null;
  /** big block for non-stamp kinds */
  block: { eyebrow: string; big: string; sub: string; progress: number | null } | null;
  /** design-2: Challenge days for the shared card scene (layout, length, days done, weekday of day 1, closed days). */
  days?: { total: number; done: number; layout: ChallengeLayout; startWeekday: number; closedWeekdays: number[] };
  fields: PassField[];
  passName: string;
  alt: string;
}

/** What a pass shows for a kind, for a sample customer at a sample progress. */
export function passModel(kind: ProgramKind, cfg: AnyKindConfig, o: { shopName: string; member: string; filled?: number; now?: number; startWeekday?: number }): PassModel {
  const now = o.now ?? Date.now();
  const member = { label: 'Member', value: o.member };
  const passName = `${o.shopName} ${KIND_META[kind].name.toLowerCase()} card`;
  switch (kind) {
    case 'stamps':
    case 'spin': {
      const c = cfg as KindConfig['stamps'] & Partial<KindConfig['spin']>;
      const filled = Math.min(o.filled ?? sampleFilled(c.stamps), c.stamps);
      const toGo = c.stamps - filled;
      const fields: PassField[] = [
        kind === 'spin' ? { label: 'Prizes', value: c.line ?? 'Spin the wheel for a prize' } : { label: 'Reward', value: c.reward },
        { label: 'To go', value: toGo === 0 ? (kind === 'spin' ? 'Spin ready' : 'Reward ready') : `${toGo} to go` },
        member,
      ];
      if (c.gift.on) fields.splice(1, 0, { label: 'Gift on the way', value: c.gift.text });
      return {
        headLabel: 'Stamps', headValue: `${filled}/${c.stamps}`,
        slots: { total: c.stamps, filled, giftAt: c.gift.on ? (c.gift.atStamp ?? Math.round(c.stamps / 2)) : null, last: kind === 'spin' ? 'wheel' : 'reward' },
        block: null, fields, passName, alt: `${filled} of ${c.stamps}`,
      };
    }
    case 'challenge': {
      const c = cfg as KindConfig['challenge'];
      const d = Math.min(o.filled ?? sampleDone(c.days), c.days);
      const toGo = c.days - d;
      return {
        headLabel: 'Day', headValue: `${d}/${c.days}`, slots: null,
        block: { eyebrow: `${c.days}-day challenge`, big: `Day ${d}`, sub: toGo === 0 ? 'Reward ready' : `${toGo} ${toGo === 1 ? 'day' : 'days'} to go`, progress: d / c.days },
        // sample member: day 1 was (done - 1) days before today
        days: { total: c.days, done: d, layout: c.layout, startWeekday: o.startWeekday ?? weekdayOf(Math.floor(now / 86400_000) - Math.max(0, d - 1)), closedWeekdays: c.closedWeekdays },
        fields: [{ label: 'Reward', value: c.reward }, { label: 'Today', value: `Counts at ${sampleCountsAt(c.countAfterMinutes)}` }, { label: 'To go', value: toGo === 0 ? 'Reward ready' : `${toGo} ${toGo === 1 ? 'day' : 'days'}` }, member],
        passName, alt: `Day ${d} of ${c.days}`,
      };
    }
    case 'points': {
      const c = cfg as KindConfig['points'];
      const sorted = [...c.rewards].sort((a, b) => a.points - b.points);
      const next = sorted[0]!;
      const have = Math.round(next.points * 0.7);
      return {
        headLabel: 'Points', headValue: String(have), slots: null,
        block: { eyebrow: 'Points', big: `${have} points`, sub: `${next.points - have} to ${next.title.charAt(0).toLowerCase()}${next.title.slice(1)}`, progress: have / next.points },
        fields: [{ label: 'Next reward', value: next.title }, { label: 'To go', value: `${next.points - have} points` }, member],
        passName, alt: `${have} points`,
      };
    }
    case 'levels': {
      const c = cfg as KindConfig['levels'];
      const [a, b] = [c.levels[0]!, c.levels[1]!];
      const left = Math.max(1, Math.min(2, b.after));
      return {
        headLabel: 'Level', headValue: a.name, slots: null,
        block: { eyebrow: 'Your level', big: a.name, sub: `${left} more ${left === 1 ? 'visit' : 'visits'} to ${b.name}`, progress: 1 - left / Math.max(b.after, 1) },
        fields: [{ label: 'Your perk', value: a.perk || 'Thanks for coming back' }, { label: 'Next level', value: `${left} to ${b.name}` }, member],
        passName, alt: `Level ${a.name}`,
      };
    }
    case 'prepaid': {
      const c = cfg as KindConfig['prepaid'];
      const top = Math.max(...c.amountsCents);
      const bal = Math.round((top * (100 + c.bonusPercent)) / 100 / 2 / 100) * 100;
      const topLine = c.bonusPercent ? `${c.bonusPercent}% extra on every top-up` : 'Top up at the counter';
      return {
        headLabel: 'Balance', headValue: euro(bal), slots: null,
        block: { eyebrow: 'Balance', big: euro(bal), sub: c.bonusPercent ? `Top up at the counter and get ${c.bonusPercent}% extra` : 'Top up at the counter', progress: null },
        fields: [{ label: 'Top up', value: topLine }, { label: 'Pay', value: 'With your balance' }, member],
        passName, alt: `Balance ${euro(bal)}`,
      };
    }
    case 'membership': {
      const c = cfg as KindConfig['membership'];
      const left = membershipSampleRemaining(c.visits);
      const renews = membershipRenewal(sampleCouponIssueDay('UTC', now), c.period).label;
      return {
        headLabel: 'Visits left', headValue: String(left), slots: null,
        block: { eyebrow: c.planName, big: `${left} ${left === 1 ? 'visit' : 'visits'} left`, sub: `until ${renews}`, progress: left / c.visits },
        fields: [{ label: 'Plan', value: c.planName }, { label: 'Renews', value: renews }, member],
        passName, alt: `${c.planName}: ${left} visits left`,
      };
    }
    case 'visit_pack': {
      const c = cfg as KindConfig['visit_pack'];
      const used = Math.min(3, c.visits - 1);
      return {
        headLabel: 'Visits left', headValue: `${c.visits - used}/${c.visits}`,
        slots: { total: c.visits, filled: used, giftAt: null, last: 'number' }, block: null,
        fields: [{ label: 'Pack', value: c.packName }, { label: 'Valid until', value: couponWindow(c.validDays, sampleCouponIssueDay('UTC', now))?.label ?? 'No end date' }, member],
        passName, alt: `${used} of ${c.visits} used`,
      };
    }
    case 'coupon': {
      const c = cfg as KindConfig['coupon'];
      const until = couponWindow(c.days, sampleCouponIssueDay('UTC', now))?.label ?? 'No end date';
      return {
        headLabel: 'Coupon', headValue: 'Ready', slots: null,
        block: { eyebrow: 'Your coupon', big: c.offer, sub: c.days == null ? 'Use it any time' : `Show this card by ${until}`, progress: null },
        fields: [{ label: 'Offer', value: c.offer }, { label: 'Valid until', value: until }, member],
        passName, alt: `Your coupon: ${c.offer}`,
      };
    }
  }
}

/** "What they earn" headline on the card hub tile. */
export function earnSummary(kind: ProgramKind, cfg: AnyKindConfig): { big: string; line: string } {
  const c = cfg as any;
  switch (kind) {
    case 'stamps': return { big: String(c.stamps), line: `stamps, then ${lowerFirst(c.reward)}` };
    case 'challenge': return { big: String(c.days), line: `days in a row, then ${lowerFirst(c.reward)}` };
    case 'spin': return { big: String(c.stamps), line: `stamps, then ${lowerFirst(c.line)}` };
    case 'points': return { big: String(c.earnBy === 'spend' ? c.pointsPerEuro : c.pointsPerVisit), line: c.earnBy === 'spend' ? 'points per euro spent' : 'points a visit' };
    case 'levels': return { big: String(c.levels.length), line: 'levels, by visits' };
    case 'prepaid': return { big: `${c.bonusPercent}%`, line: 'extra on every top-up' };
    case 'membership': return { big: String(c.visits), line: `visits a ${c.period}` };
    case 'visit_pack': return { big: String(c.visits), line: 'visits in a pack' };
    case 'coupon': return { big: '1', line: lowerFirst(c.offer) };
  }
  return { big: '', line: '' };
}
/** Common opening words of a reward or offer that read lower-case mid-sentence ("6 stamps, then a free lash fill"). */
const MID_SENTENCE_LOWER = new Set(['a', 'an', 'the', 'free', 'one', 'two', 'three', 'half', 'any', 'your', 'our', 'extra', 'complimentary', 'bonus', 'buy', 'get', 'save', 'off', 'up', 'double', 'second', 'next', 'small', 'large', 'regular', 'mini', 'every', 'all']);

/**
 * A reward or offer as it reads mid-sentence: lower-cases only the first letter of the first word, and only when that
 * word is a common one or the text is in sentence case. A proper noun or acronym at the start stays as typed
 * ("VIP lounge pass", "McGrath's pint", "Costa Coffee voucher"), and later words are never touched.
 */
export function rewardMidSentence(s: string): string {
  if (!s) return s;
  const m = /^(\s*)(\S+)(.*)$/s.exec(s);
  if (!m) return s;
  const [, lead, first, rest] = m as unknown as [string, string, string, string];
  const word = first.replace(/[^\p{L}\p{N}'’-]/gu, '');
  if (!word || !/^\p{Lu}/u.test(word)) return s; // already lower-case, a digit or a symbol
  const lowerWord = word.toLowerCase();
  if (word.length > 1 && word === word.toUpperCase() && /\p{L}{2}/u.test(word)) return s; // acronym: VIP, BOGO
  if (/\p{Lu}/u.test(word.slice(1))) return s; // inner capital: McGrath, iPhone-style names
  const lower = () => lead + first.charAt(0).toLowerCase() + first.slice(1) + rest;
  if (MID_SENTENCE_LOWER.has(lowerWord)) return lower();
  // Any other capitalised word is a proper noun unless the whole text is sentence case ("Coffee on us").
  return /\p{Lu}/u.test(rest) ? s : lower();
}
/** Kept for callers: every mid-sentence reward now uses the shared rule. */
export const lowerFirst = rewardMidSentence;

export function prizeLines(cfg: KindConfig['spin']): string[] {
  const ch = prizeChances(cfg.prizes);
  return cfg.prizes.map((p, i) => `${p.title}, ${ch[i]}%`);
}

/** Resolve {name} {visits} {reward} placeholders. */
export function fillPlaceholders(t: string, v: { name: string; visits: number; reward: string }) {
  return t.replace(/\{name\}/g, v.name).replace(/\{visits\}/g, String(v.visits)).replace(/\{reward\}/g, lowerFirst(v.reward));
}
