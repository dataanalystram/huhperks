/**
 * tenant_settings sections, automations, campaigns, venue-page modules, menus, links, feedback, customers.
 * Every JSON column in migration 0002 has a schema here. The Worker validates before writing.
 */
import { isCurrency, isTimeZone, zoneParts } from '../tz';
import { isDay } from '../report';
import { z } from 'zod';
import { rewardStudioSection } from './studio';
import { WALLET_LIMITS, notificationBody } from '../wallet-rules';
import { counterSection } from './v5';

const clean = (max: number, min = 0) =>
  z
    .string()
    .transform((s) => s.trim().replace(/\s+/g, ' '))
    .pipe(z.string().min(min).max(max).refine((s) => !/[<>]/.test(s), 'Angle brackets are not allowed'));
const https = z
  .string()
  .trim()
  .max(300)
  .refine((u) => {
    try {
      const x = new URL(u);
      return x.protocol === 'https:' && !x.username && !x.password;
    } catch {
      return false;
    }
  }, 'Use a full https:// link');
const optHttps = z.union([https, z.literal('')]).default('');

// ------------------------------------------------------------------ tenant_settings sections
export const SHOP_WEBSITE_MAX_LENGTH = 120;
export const detailsSection = z
  .object({
    address: clean(160).default(''),
    hours: clean(80).default(''),
    instagram: z
      .string()
      .trim()
      .max(31)
      .regex(/^(@?[A-Za-z0-9._]{0,30})$/, 'Use your handle, like @yourshop')
      .default(''),
    // Stored values remain tolerant of legacy text. Settings validates edits; Wallet omits non-HTTPS values.
    website: clean(SHOP_WEBSITE_MAX_LENGTH).default(''),
  })
  .prefault({});
export const moneySection = z
  .object({
    avgSpendCents: z.number().int().min(0).max(100_000).default(1200),
    // '' = the shop's own, from the tenants row (set when the shop is made); loadSettings fills it in.
    currency: z.string().refine((v) => v === '' || isCurrency(v), 'Use a three-letter currency code, like EUR').default(''),
    timezone: z.string().refine((v) => v === '' || isTimeZone(v), 'Pick a time zone from the list').default(''),
  })
  .prefault({});
export const joinPageSection = z
  .object({
    headline: clean(60, 1).default('Get your stamp card'),
    welcome: clean(200).default('One stamp every time you visit. The first one is on us.'),
    welcomeStamp: z.boolean().default(true),
    askBirthday: z.boolean().default(true),
    askEmail: z.boolean().default(false),
  })
  .prefault({});
export const messagingSection = z
  .object({
    quietFrom: z.number().int().min(0).max(23).default(21),
    quietUntil: z.number().int().min(0).max(23).default(9),
    maxPerWeek: z.number().int().min(1).max(3).default(3),
  })
  .prefault({});
export const friendsSection = z
  .object({ on: z.boolean().default(true), extraStamps: z.number().int().min(1).max(5).default(1), maxRewards: z.union([z.literal(3), z.literal(5), z.literal(10), z.literal(20), z.literal(50), z.literal(100)]).default(10) })
  .prefault({});
/**
 * ROADMAP-2 Phase 1 (16 Dec 2026): the Google review ask is NOT gated on the rating. Google's Business Profile rules
 * forbid asking only happy customers ("selectively soliciting positive reviews") and any reward for a review. So every
 * card holder with at least `afterVisits` visits is asked once, whatever stars they gave privately, and nothing is
 * ever given for it. The old `happyFrom` key is dropped (zod strips it from saved settings and old clients).
 */
export const reviewsSection = z
  .object({ askGoogle: z.boolean().default(false), afterVisits: z.number().int().min(1).max(50).default(3), googleLink: optHttps })
  .prefault({});

/** Design pass 1 (P6): the poster studio's saved choices. Empty text means the default headline / line. */
export const POSTER_FORMATS = ['a4', 'a5', 'tent'] as const;
export const POSTER_STYLES = ['arcade', 'paper', 'brand', 'bold'] as const;
export const posterSection = z
  .object({
    format: z.enum(POSTER_FORMATS).default('a5'),
    style: z.enum(POSTER_STYLES).default('arcade'),
    headline: clean(65).default(''),
    line: clean(135).default(''),
  })
  .prefault({});

export const SETTINGS_SECTIONS = {
  details: detailsSection,
  money: moneySection,
  join_page: joinPageSection,
  messaging: messagingSection,
  friends: friendsSection,
  reviews: reviewsSection,
  counter: counterSection,
  poster: posterSection,
  /** Reward Studio draft (src/shared/schemas/studio.ts) */
  reward_studio: rewardStudioSection,
} as const;
export type SettingsSection = keyof typeof SETTINGS_SECTIONS;
export type Settings = { [K in SettingsSection]: z.infer<(typeof SETTINGS_SECTIONS)[K]> };

export function parseSection<K extends SettingsSection>(section: K, raw: unknown) {
  const r = SETTINGS_SECTIONS[section].safeParse(raw ?? {});
  return r.success
    ? ({ ok: true, value: r.data as Settings[K] } as const)
    : ({ ok: false, errors: r.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })) } as const);
}
export function defaultSettings(): Settings {
  return Object.fromEntries(Object.entries(SETTINGS_SECTIONS).map(([k, s]) => [k, s.parse({})])) as Settings;
}

// ------------------------------------------------------------------ automations
/** D3 (decided 14 Dec 2026): a birthday adds at most one bonus stamp per customer per year, consent required. */
export const BIRTHDAY_BONUS_MAX = 1;
export const AUTOMATION_KINDS = ['welcome', 'birthday', 'win_back', 'review_request', 'reward_ready', 'slipping_away', 'referral_thanks'] as const;
export const automationConfig = z.object({
  // Sent as a Wallet notification: Google's expanded body limit is < 80 characters.
  message: clean(WALLET_LIMITS.notifyExpanded - 1, 1),
  bonusStamps: z.number().int().min(0).max(5).default(0),
  afterDays: z.number().int().min(1).max(365).optional(),
});
export const AUTOMATION_DEFAULTS: Record<(typeof AUTOMATION_KINDS)[number], { enabled: boolean; config: z.infer<typeof automationConfig> }> = {
  welcome: { enabled: true, config: { message: 'Thanks for joining. Show this card at the counter on every visit.', bonusStamps: 0 } },
  birthday: { enabled: true, config: { message: 'Happy birthday! There is a bonus stamp on your card.', bonusStamps: 1 } },
  win_back: { enabled: false, config: { message: 'It has been a while. Come by and we will add a bonus stamp.', bonusStamps: 1, afterDays: 30 } },
  review_request: { enabled: false, config: { message: 'How was your visit? Tap to tell us.', bonusStamps: 0, afterDays: 1 } },
  reward_ready: { enabled: true, config: { message: 'That\'s your card full. Your reward is waiting at the counter.', bonusStamps: 0 } },
  slipping_away: { enabled: true, config: { message: 'We miss you! Drop in this week for a bonus stamp.', bonusStamps: 1 } },
  referral_thanks: { enabled: false, config: { message: 'Your friend came in. Thank you! A bonus stamp is on your card.', bonusStamps: 1 } },
};

// ------------------------------------------------------------------ campaigns
export const AUDIENCES = [
  'everyone', 'new', 'regulars', 'close_to_reward', 'one_away', 'reward_waiting', 'slipping_away',
  'no_visit_14', 'no_visit_30', 'no_visit_60', 'no_visit_90', 'birthday_month',
] as const;
export type Audience = (typeof AUDIENCES)[number];
/** The existing merchant UI's whole-number limits; amount_off stays in whole shop-currency units. */
export const CAMPAIGN_OFFER_VALUE_MAX = { percent_off: 100, amount_off: 100, free_item: 1, bonus_stamps: 5 } as const;
const OFFER_VALUE_ERROR = {
  percent_off: 'Choose a whole discount from 1% to 100%.',
  amount_off: 'Choose a whole discount from 1 to 100 in your shop currency.',
  free_item: 'Choose one free item.',
  bonus_stamps: 'Choose 1 to 5 bonus stamps.',
} as const;
export const campaignOffer = z.object({
  kind: z.enum(['percent_off', 'amount_off', 'free_item', 'bonus_stamps']),
  value: z.number(),
  onWhat: clean(40).default(''),
  lastDay: z.string().refine(isDay, 'Choose a valid last day for the offer.'),
}).superRefine((offer, ctx) => {
  if (!Number.isInteger(offer.value) || offer.value < 1 || offer.value > CAMPAIGN_OFFER_VALUE_MAX[offer.kind]) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['value'], message: OFFER_VALUE_ERROR[offer.kind] });
  }
  if (offer.kind === 'free_item' && !offer.onWhat) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['onWhat'], message: 'Enter the item or service that is free.' });
  }
});
export type CampaignOffer = z.infer<typeof campaignOffer>;

function offerDayIn(timeZone: string, at: number): string {
  const { year, month, day } = zoneParts(timeZone, at);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}
/** The earliest usable expiry day is the planned send date or today, whichever is later, in the shop's time zone. */
export function campaignOfferFirstDay(timeZone: string, now: number, sendAt?: number | null): string {
  // Ignore out-of-range timestamps so an invalid schedule cannot crash offer validation with an Intl RangeError.
  const scheduled = typeof sendAt === 'number' && Number.isFinite(new Date(sendAt).getTime()) ? sendAt : now;
  return offerDayIn(timeZone, Math.max(now, scheduled));
}
export function campaignOfferTimingIssue(offer: Pick<CampaignOffer, 'lastDay'>, timeZone: string, now: number, sendAt?: number | null): string | null {
  if (!isDay(offer.lastDay)) return 'Choose a valid last day for the offer.';
  return offer.lastDay < campaignOfferFirstDay(timeZone, now, sendAt)
    ? sendAt && sendAt > now ? 'The offer must still be valid on the scheduled send day.' : 'The offer’s last day cannot be before today.'
    : null;
}
export const campaignDraft = z.object({
  /** D7 (14 Dec 2026): 'service' = a service notice (terms change, closure, opening hours) to every saved pass, no
   *  consent tick needed, never an offer, at most one per 30 days per shop. Everything else is 'marketing'. */
  kind: z.enum(['marketing', 'service']).default('marketing'),
  audience: z.enum(AUDIENCES).default('everyone'),
  message: clean(WALLET_LIMITS.notifyExpanded - 1, 1),
  title: clean(WALLET_LIMITS.notifyTitle, 1).nullable().default(null),
  offer: campaignOffer.nullable().default(null),
  sendAt: z.number().int().positive().nullable().default(null),
  /** v4: the message leaves the pass after this many days (the offer's last day ends it sooner). */
  keepDays: z.number().int().min(1).max(30).default(7),
  repeatRule: z
    .string()
    .regex(/^(weekly:(MO|TU|WE|TH|FR|SA|SU)(,(MO|TU|WE|TH|FR|SA|SU))*|monthly:([1-9]|1\d|2[0-8]))@([01]\d|2[0-3]):[0-5]\d$/, 'Invalid repeat rule')
    .nullable()
    .default(null),
});
export type CampaignDraft = z.infer<typeof campaignDraft>;

/** The message plus the offer line is the notification body Google shows: it must stay under 80 characters. */
export const campaignDraftChecked = campaignDraft.superRefine((d, ctx) => {
  if (d.kind === 'service') {
    if (d.offer) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['offer'], message: 'A service notice cannot carry an offer.' });
    if (d.audience !== 'everyone') ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['audience'], message: 'A service notice goes to everyone with the card.' });
    if (d.repeatRule) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['repeatRule'], message: 'A service notice cannot repeat.' });
  }
  const n = notificationBody(d.message, d.offer).length;
  if (n >= WALLET_LIMITS.notifyExpanded) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['message'], message: `Keep the message and offer under ${WALLET_LIMITS.notifyExpanded} characters together (now ${n}).` });
  }
});

// ------------------------------------------------------------------ venue page modules (future pages)
export const MODULES = ['loyalty', 'join', 'menu', 'wifi', 'feedback', 'links', 'hours', 'about', 'gallery', 'events'] as const;
export const moduleSettings = {
  loyalty: z.object({ showRewards: z.boolean().default(true) }),
  join: z.object({ cta: clean(30, 1).default('Get my card') }),
  menu: z.object({ showPrices: z.boolean().default(true), showAllergens: z.boolean().default(true) }),
  wifi: z.object({ ssid: clean(32, 1), password: z.string().max(63).default(''), security: z.enum(['WPA', 'WEP', 'nopass']).default('WPA') }),
  feedback: z.object({ askGoogleFrom: z.number().int().min(1).max(5).default(5), googleLink: optHttps }),
  links: z.object({ layout: z.enum(['list', 'grid']).default('list') }),
  hours: z.object({ note: clean(80).default('') }),
  about: z.object({ text: clean(600).default('') }),
  gallery: z.object({ assetIds: z.array(z.string().max(40)).max(12).default([]) }),
  events: z.object({ url: optHttps }),
} as const;
export function parseModule(module: (typeof MODULES)[number], raw: unknown) {
  const r = moduleSettings[module].safeParse(raw ?? {});
  return r.success ? ({ ok: true, value: r.data } as const) : ({ ok: false, errors: r.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })) } as const);
}

// ------------------------------------------------------------------ menus, links, feedback
export const ALLERGENS = ['gluten', 'crustaceans', 'eggs', 'fish', 'peanuts', 'soybeans', 'milk', 'nuts', 'celery', 'mustard', 'sesame', 'sulphites', 'lupin', 'molluscs'] as const;
const dayKey = z.enum(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
export const availability = z.object({
  days: z.array(dayKey).max(7).default([]),
  from: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().default(null),
  until: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().default(null),
});
export const menuItem = z.object({
  name: clean(80, 1),
  description: clean(300).default(''),
  priceCents: z.number().int().min(0).max(1_000_000).nullable().default(null),
  variants: z.array(z.object({ label: clean(30, 1), priceCents: z.number().int().min(0).max(1_000_000) })).max(6).default([]),
  allergens: z.array(z.enum(ALLERGENS)).max(14).default([]),
  mayContain: z.array(z.enum(ALLERGENS)).max(14).default([]),
  dietary: z.array(z.enum(['vegan', 'vegetarian', 'gluten_free', 'dairy_free', 'halal', 'spicy'])).max(6).default([]),
  availability: availability.prefault({}),
  soldOut: z.boolean().default(false),
});
export const LINK_KINDS = ['booking', 'ordering', 'events', 'gift_cards', 'jobs', 'website', 'instagram', 'reviews', 'custom'] as const;
export const linkInput = z.object({ kind: z.enum(LINK_KINDS), label: clean(40, 1), url: https });
export const feedbackInput = z.object({ rating: z.number().int().min(1).max(5), comment: clean(500).default('') });

// ------------------------------------------------------------------ customers (join form)
export const joinDetails = z
  .object({
    firstName: clean(40).default(''),
    birthdayMonth: z.number().int().min(1).max(12).nullable().default(null),
    birthdayDay: z.number().int().min(1).max(31).nullable().default(null),
    email: z.union([z.string().trim().toLowerCase().email().max(120), z.literal('')]).default(''),
    consent: z.boolean().default(false),
    /** ROADMAP-2 Phase 1: the separate, optional marketing tick (offers, campaigns, automatic messages). Never needed to join. */
    marketing: z.boolean().default(false),
  })
  .refine((d) => (d.birthdayMonth === null) === (d.birthdayDay === null), { message: 'Pick both month and day, or neither', path: ['birthdayDay'] })
  .refine((d) => d.birthdayMonth === null || d.birthdayDay! <= [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][d.birthdayMonth - 1]!, { message: 'That day does not exist in that month', path: ['birthdayDay'] })
  .refine((d) => d.consent || (!d.firstName && d.birthdayMonth === null && !d.email), { message: 'Tick the box so the shop may keep these details', path: ['consent'] });
export type JoinDetails = z.infer<typeof joinDetails>;

/** Automatic messages (birthday, slipping away, win-back) go out from this local hour of the shop's time zone. */
export const AUTO_SEND_FROM_HOUR = 10;
