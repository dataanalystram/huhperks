/**
 * Join page welcome text that never promises what the card does not give (real Google Wallet test finding B7).
 *
 * The join_page settings default used to be one line for every card kind, "...The first one is on us.", but the
 * welcome stamp is granted only to a NEW stamp card with the Welcome stamp switch on (routes/public.ts join). So the
 * saved text is shown as-is when the shop wrote its own, and replaced by a kind-aware line only when it is exactly
 * that old default. Nothing is rewritten in the database: a shop's own words are never touched.
 */
import { welcomeStampAllowed } from './schemas/programs';

export const OLD_DEFAULT_WELCOME = 'One stamp every time you visit. The first one is on us.';

/**
 * True when this card kind, with these settings, really grants the welcome stamp at join: a stamp or spin card with
 * the join page switch on and the card's own "first stamp free" rule not switched off (welcomeStampAllowed).
 */
export const grantsWelcomeStamp = (kind: string | null | undefined, welcomeStamp: boolean, config?: unknown) =>
  welcomeStampAllowed(kind ?? 'stamps', config ?? null, welcomeStamp);

/** The default welcome line for a card kind. Only a card that grants the welcome stamp says the first one is free. */
export function defaultWelcome(kind: string | null | undefined, welcomeStamp: boolean, config?: unknown): string {
  const k = kind ?? 'stamps';
  const granted = grantsWelcomeStamp(k, welcomeStamp, config);
  if (k === 'spin') return granted ? 'One stamp every time you visit. A full card earns you a spin. The first one is on us.' : 'One stamp every time you visit. A full card earns you a spin.';
  if (granted) return OLD_DEFAULT_WELCOME;
  if (k === 'stamps') return 'One stamp every time you visit.';
  if (k === 'challenge') return 'Check in every time you visit and build your streak.';
  if (k === 'points') return 'Earn points every time you visit and swap them for rewards.';
  if (k === 'levels') return 'The more you visit, the more you unlock.';
  if (k === 'prepaid') return 'Top up once and pay from your card at the counter.';
  if (k === 'membership') return 'Your plan, on your phone. Show it at the counter.';
  if (k === 'visit_pack') return 'Your visits, on your phone. Show it at the counter.';
  if (k === 'coupon') return 'Your offer, ready to show at the counter.';
  return 'Show your card every time you visit.';
}

/** The settings default headline. Like OLD_DEFAULT_WELCOME, it is shown kind-aware only while untouched. */
export const OLD_DEFAULT_HEADLINE = 'Get your stamp card';

/** The default join page headline for a card kind ("Start your 30-day challenge", "Get your points card"…). */
export function defaultHeadline(kind: string | null | undefined, config?: unknown): string {
  const days = (config as { days?: unknown } | null | undefined)?.days;
  switch (kind ?? 'stamps') {
    case 'challenge': return typeof days === 'number' && days > 0 ? `Start your ${days}-day challenge` : 'Start your challenge';
    case 'spin': return 'Get your spin card';
    case 'points': return 'Get your points card';
    case 'levels': return 'Get your member card';
    case 'prepaid': return 'Get your prepaid card';
    case 'membership': return 'Get your membership card';
    case 'visit_pack': return 'Get your visit pack';
    case 'coupon': return 'Get your coupon';
    default: return OLD_DEFAULT_HEADLINE;
  }
}

/** The join page settings as a customer should see them for this kind: welcome stamp only where granted, honest default text. */
export function joinPageFor<T extends { welcome: string; welcomeStamp: boolean; headline?: string }>(jp: T, kind: string | null | undefined, config?: unknown): T {
  const welcomeStamp = grantsWelcomeStamp(kind, jp.welcomeStamp, config);
  return {
    ...jp, welcomeStamp,
    welcome: jp.welcome === OLD_DEFAULT_WELCOME ? defaultWelcome(kind, welcomeStamp, config) : jp.welcome,
    ...(jp.headline === OLD_DEFAULT_HEADLINE ? { headline: defaultHeadline(kind, config) } : {}),
  };
}
