/**
 * Typed config per program kind (program_revisions.config_json, config_version 1).
 * Shared by the Worker (validates before insert) and the web app (editor defaults + preview).
 * Money is integer cents, never floats. Limits mirror the card designer controls.
 */
import { z } from 'zod';
import { studioConfig } from './studio';
import { humanIssue } from './human-errors';

export const PROGRAM_KINDS = ['stamps', 'challenge', 'spin', 'points', 'levels', 'prepaid', 'membership', 'visit_pack', 'coupon'] as const;
export type ProgramKind = (typeof PROGRAM_KINDS)[number];
export const programKind = z.enum(PROGRAM_KINDS);

const text = (max: number, min = 1) =>
  z
    .string()
    .transform((s) => s.trim().replace(/\s+/g, ' '))
    .pipe(z.string().min(min).max(max).refine((s) => !/[<>]/.test(s), 'Angle brackets are not allowed'));
const optText = (max: number) => z.union([text(max, 0), z.null()]).optional();
const cents = z.number().int().min(0).max(10_000_00);
export const PREPAID_MAX_TOP_UP_CENTS = 10_000_00;
export const MAX_PREPAID_AMOUNTS = 4;
export const prepaidBonusCents = (paid: number, bonusPercent: number) => Math.round(paid * bonusPercent / 100);

export const MIN_CARD_STAMPS = 4;
export const MAX_CARD_STAMPS = 12;

/** How customers earn on stamp-based kinds ("What they earn"). Shared by stamps + spin. */
export const earnRules = z
  .object({
    model: z.enum(['per_visit', 'per_item', 'per_amount']).default('per_visit'),
    amountPerStampCents: cents.min(100).default(1000),
    cooldownHours: z.number().int().min(0).max(72).default(4),
    restampBy: z.enum(['manager', 'anyone']).default('manager'),
    doubleDays: z.array(z.number().int().min(0).max(6)).max(7).default([]),
    vip: z
      .object({
        on: z.boolean().default(false),
        silverAfter: z.number().int().min(2).max(500).default(10),
        silverPerk: text(60).default('5% off every visit'),
        goldAfter: z.number().int().min(3).max(1000).default(25),
        goldPerk: text(60).default('10% off every visit'),
      })
      .prefault({}),
    passes: z
      .array(z.object({ name: text(40), visits: z.number().int().min(1).max(100), priceCents: cents.nullable().default(null) }))
      .max(5)
      .default([]),
  })
  .prefault({});

/** "When it is full" — the reward moment on the customer's phone. */
export const rewardMoment = z
  .object({
    // v4: Ram's prototype keeps nine effects (desk.js celebrationOptions, origin/main 91fe8c2): five core + four HuhPerks extras
    effect: z.enum(['confetti', 'stamp_rain', 'fireworks', 'sparkle', 'burst', 'finale', 'foil', 'arcade', 'quiet']).default('confetti'),
    headline: text(60).default('{name}, the card is full!'),
    message: text(200).default('{visits} visits, thank you. {reward} is ready for you.'),
    // v3.2: default 0 (was 1 but never applied); the owner opts in on "When it is full". Applied on every redeem.
    thankYouStamps: z.number().int().min(0).max(5).default(0),
    /**
     * v3.2: customers may swipe to redeem a ready reward on their card page (they then show the live ticket).
     * ROADMAP-2 Phase 1 (16 Dec 2026, security High, decision E12): OFF by default for new cards, because anyone holding
     * the card link can spend the reward without staff. Cards that existed before keep the value they had (migration
     * 0017 writes `true` into every older stamp/spin revision that never saved it) and the owner sees a warning.
     */
    selfRedeem: z.boolean().default(false),
    /** Reward Studio (16 Dec 2026): the published studio look. Optional with NO default, so cards saved before keep the legacy celebration until the owner publishes one. */
    studio: studioConfig.optional(),
  })
  .prefault({});

const gift = z
  .object({ on: z.boolean().default(false), text: text(40).default('A small treat'), atStamp: z.number().int().min(2).max(11).nullable().default(null) })
  .prefault({});

const stampsBase = {
  stamps: z.number().int().min(MIN_CARD_STAMPS).max(MAX_CARD_STAMPS).default(8),
  firstStampFree: z.boolean().default(true),
  reward: text(60).default('A free coffee'),
  gift,
  earn: earnRules,
  moment: rewardMoment,
};

export const stampsConfig = z.object(stampsBase);
export const spinConfig = z.object({
  ...stampsBase,
  line: text(60).default('Spin the wheel for a prize'),
  prizes: z
    .array(z.object({ title: text(40), odds: z.enum(['very_often', 'often', 'sometimes', 'rarely']).default('often') }))
    .min(2)
    .max(6)
    .default([{ title: 'A free coffee', odds: 'very_often' }, { title: 'A free pastry', odds: 'sometimes' }, { title: 'Your next visit free', odds: 'rarely' }]),
});
export const pointsConfig = z.object({
  earnBy: z.enum(['spend', 'visit']).default('spend'),
  pointsPerEuro: z.number().int().min(1).max(20).default(1),
  pointsPerVisit: z.number().int().min(1).max(50).default(10),
  // Saved design settings only until Points has its own checkout ledger.
  welcomePoints: z.number().int().min(0).max(100).default(0),
  expiryMonths: z.union([z.literal(6), z.literal(12), z.literal(24)]).nullable().default(null),
  rewards: z
    .array(z.object({ title: text(40), points: z.number().int().min(1).max(100_000) }))
    .min(1)
    .max(5)
    .default([{ title: 'A free coffee', points: 50 }, { title: 'A free lunch', points: 150 }]),
  moment: rewardMoment,
});
export const levelsConfig = z.object({
  levels: z
    .array(z.object({ name: text(24), after: z.number().int().min(0).max(1000), perk: optText(60) }))
    .min(2)
    .max(5)
    .refine((ls) => ls[0]!.after === 0 && ls.every((l, i) => i === 0 || l.after > ls[i - 1]!.after), 'Each level needs more visits than the one before')
    .default([{ name: 'Member', after: 0, perk: 'Thanks for coming back' }, { name: 'Silver', after: 5, perk: 'A free extra' }, { name: 'Gold', after: 15, perk: '10% off every visit' }]),
});
export const prepaidConfig = z.object({
  amountsCents: z.array(cents.min(100)).min(1).max(MAX_PREPAID_AMOUNTS)
    .refine((amounts) => new Set(amounts).size === amounts.length, 'Use a different amount for each top-up option').default([2000, 5000, 10000]),
  bonusPercent: z.number().int().min(0).max(30).multipleOf(5).default(10),
});
export const membershipConfig = z.object({
  period: z.enum(['month', 'week']).default('month'),
  visits: z.number().int().min(1).max(30).default(4),
  priceCents: cents.min(100).default(4000),
  planName: text(40).default('Monthly membership'),
});
export const visitPackConfig = z.object({
  visits: z.number().int().min(2).max(20).default(10),
  priceCents: cents.min(100).default(9000),
  validDays: z.number().int().min(7).max(730).nullable().default(180),
  packName: text(40).default('10 visit pack'),
});
export const couponConfig = z.object({
  offer: text(60).default('20% off your next visit'),
  days: z.number().int().min(1).max(730).nullable().default(30), // null = no end date
  smallPrint: z.union([text(150, 0), z.literal('')]).default('Show this card at the counter.'),
});

/**
 * design-2 (P8): Challenge. Come in every day for `days` days in a row; the last day earns `reward`. Closed weekdays
 * and rest days still count as days. Rules engine: src/shared/challenge.ts. All limits live here (CHALLENGE) so the
 * setup screens, the Worker and the tests read one source.
 */
export const CHALLENGE = {
  days: { min: 7, max: 42, default: 30, ticks: [7, 14, 21, 30, 42] },
  delays: [0, 15, 30, 45, 60, 90, 120] as const,
  delayDefault: 60,
  restPerWeek: [1, 2] as const,
  restTotal: { min: 1, max: 10, default: 3 },
  reminder: { min: 16, max: 21, default: 19 },
  layouts: ['weeks', 'calendar', 'count', 'ring', 'stamps'] as const,
  layoutDefault: 'count',
  linkLabelMax: 40,
  rewardMax: 60,
} as const;
export type ChallengeLayout = (typeof CHALLENGE.layouts)[number];
const httpsUrl = z.string().trim().max(300).refine((v) => { try { const u = new URL(v); return u.protocol === 'https:' && !!u.hostname && !u.username && !u.password; } catch { return false; } }, 'Use a full https:// link');
export const challengeConfig = z
  .object({
    days: z.number().int().min(CHALLENGE.days.min).max(CHALLENGE.days.max).default(CHALLENGE.days.default),
    reward: text(CHALLENGE.rewardMax).default('A free coffee'),
    /** Optional link released to the customer card after their run completes (null = none). */
    lastDayLink: z.object({ label: text(CHALLENGE.linkLabelMax), url: httpsUrl }).nullable().default(null),
    /** Minutes after the scan before the day counts (0 = at the scan). */
    countAfterMinutes: z.number().int().refine((n) => (CHALLENGE.delays as readonly number[]).includes(n), 'Pick one of the listed waits').default(CHALLENGE.delayDefault),
    restPerWeek: z.number().int().refine((n) => (CHALLENGE.restPerWeek as readonly number[]).includes(n), 'One or two a week').default(1),
    restTotal: z.number().int().min(CHALLENGE.restTotal.min).max(CHALLENGE.restTotal.max).default(CHALLENGE.restTotal.default),
    /** Weekdays the shop is closed, Monday = 0 … Sunday = 6 (shop time). At least one day stays open. */
    closedWeekdays: z.array(z.number().int().min(0).max(6)).max(6).default([]).transform((a) => [...new Set(a)].sort((x, y) => x - y)),
    /** Evening reminder hour (shop time, 16–21) or null for none; must sit outside the shop's quiet hours. */
    reminderHour: z.number().int().min(CHALLENGE.reminder.min).max(CHALLENGE.reminder.max).nullable().default(CHALLENGE.reminder.default),
    layout: z.enum(CHALLENGE.layouts).default(CHALLENGE.layoutDefault),
    moment: rewardMoment,
  })
  .refine((c) => c.restTotal < c.days, { path: ['restTotal'], message: 'Fewer rest days than days in the challenge' })
  .refine((c) => c.closedWeekdays.length < 7, { path: ['closedWeekdays'], message: 'Keep at least one day open' });

export const kindConfigSchemas = {
  stamps: stampsConfig,
  challenge: challengeConfig,
  spin: spinConfig,
  points: pointsConfig,
  levels: levelsConfig,
  prepaid: prepaidConfig,
  membership: membershipConfig,
  visit_pack: visitPackConfig,
  coupon: couponConfig,
} as const;

export type KindConfig = {
  stamps: z.infer<typeof stampsConfig>;
  challenge: z.infer<typeof challengeConfig>;
  spin: z.infer<typeof spinConfig>;
  points: z.infer<typeof pointsConfig>;
  levels: z.infer<typeof levelsConfig>;
  prepaid: z.infer<typeof prepaidConfig>;
  membership: z.infer<typeof membershipConfig>;
  visit_pack: z.infer<typeof visitPackConfig>;
  coupon: z.infer<typeof couponConfig>;
};
export type AnyKindConfig = KindConfig[ProgramKind];
export type EarnRules = z.infer<typeof earnRules>;
export type RewardMoment = z.infer<typeof rewardMoment>;
export type ChallengeConfig = z.infer<typeof challengeConfig>;

/** Parse config for a kind; unknown keys are dropped, missing keys get defaults. */
export function parseKindConfig<K extends ProgramKind>(kind: K, raw: unknown) {
  const r = kindConfigSchemas[kind].safeParse(raw ?? {});
  if (!r.success) return { ok: false as const, errors: r.error.issues.map((i) => ({ field: `config.${i.path.join('.')}`, message: humanIssue(i) })) };
  const v = r.data as KindConfig[K];
  if ((kind === 'stamps' || kind === 'spin') && 'gift' in v) {
    const s = v as KindConfig['stamps'];
    if (s.gift.on) {
      const at = s.gift.atStamp ?? Math.max(2, Math.round(s.stamps / 2));
      if (at < 2 || at > s.stamps - 1) return { ok: false as const, errors: [{ field: 'config.gift.atStamp', message: `Pick a stamp from 2 to ${s.stamps - 1}` }] };
      s.gift.atStamp = at;
    }
  }
  return { ok: true as const, value: v };
}

export function defaultKindConfig<K extends ProgramKind>(kind: K): KindConfig[K] {
  return kindConfigSchemas[kind].parse({}) as KindConfig[K];
}

/** Stamp count the v1 stamp ledger uses for a kind (stamps_required column, 3..20). */
export function stampsRequiredFor(kind: ProgramKind, cfg: AnyKindConfig): number {
  if (kind === 'stamps' || kind === 'spin') return (cfg as KindConfig['stamps']).stamps;
  if (kind === 'visit_pack') return Math.max(3, Math.min(20, (cfg as KindConfig['visit_pack']).visits));
  if (kind === 'challenge') return Math.max(3, Math.min(20, (cfg as KindConfig['challenge']).days)); // v1 column is 3..20; the run keeps the real length
  return 10;
}

/** Spin odds: relative weights for the four labels. */
export const ODDS_WEIGHT = { very_often: 8, often: 4, sometimes: 2, rarely: 1 } as const;
export function prizeChances(prizes: { title: string; odds: keyof typeof ODDS_WEIGHT }[]): number[] {
  const total = prizes.reduce((a, p) => a + ODDS_WEIGHT[p.odds], 0) || 1;
  // Round only for display. Wheel geometry and the draw use the exact weights.
  return prizes.map((p) => Math.round((ODDS_WEIGHT[p.odds] / total) * 1000) / 10);
}

/** Kinds whose counter flow (stamping + reward) is fully wired in v2. Others are designed + saved, counter later. */
export const COUNTER_READY_KINDS: readonly ProgramKind[] = ['stamps', 'challenge', 'spin'];

/** These design previews must not fall through to stamp checkout or Wallet issuance. */
export function blocksStampFallback(kind: string | null | undefined): kind is 'points' | 'levels' | 'prepaid' | 'membership' | 'visit_pack' | 'coupon' {
  return kind === 'points' || kind === 'levels' || kind === 'prepaid' || kind === 'membership' || kind === 'visit_pack' || kind === 'coupon';
}

/** The card's earning rules and the join-page promise must both allow the welcome stamp. */
export function welcomeStampAllowed(kind: string, config: unknown, enabled: boolean): boolean {
  return enabled && (kind === 'stamps' || kind === 'spin') &&
    (config as { firstStampFree?: boolean } | null)?.firstStampFree !== false;
}
