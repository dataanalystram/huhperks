/**
 * Join page welcome text that never promises what the card does not give (real Google Wallet test finding B7).
 *
 * The join_page settings default used to be one line for every card kind, "...The first one is on us.", but the
 * welcome stamp is granted only to a new eligible card when both the card and join settings allow it. So the
 * saved text is shown as-is when the shop wrote its own, and replaced by a kind-aware line only when it is exactly
 * that old default. Nothing is rewritten in the database: a shop's own words are never touched.
 */
import { welcomeStampAllowed } from './schemas/programs';

export const OLD_DEFAULT_WELCOME = 'One stamp every time you visit. The first one is on us.';

/** True when this card kind, with these settings, really grants the welcome stamp at join. */
export const grantsWelcomeStamp = (kind: string | null | undefined, welcomeStamp: boolean, config?: unknown) =>
  welcomeStampAllowed(kind ?? 'stamps', config, welcomeStamp);

/** The default welcome line for a card kind. Only a card that grants the welcome stamp says the first one is free. */
export function defaultWelcome(kind: string | null | undefined, welcomeStamp: boolean, config?: unknown): string {
  const k = kind ?? 'stamps';
  if (grantsWelcomeStamp(k, welcomeStamp, config)) return OLD_DEFAULT_WELCOME;
  if (k === 'stamps') return 'One stamp every time you visit.';
  if (k === 'spin') return 'One stamp every time you visit. A full card earns you a spin.';
  if (k === 'challenge') return 'Check in every time you visit and build your streak.';
  return 'Show your card every time you visit.';
}

/** The join page settings as a customer should see them for this kind: welcome stamp only where granted, honest default text. */
export function joinPageFor<T extends { welcome: string; welcomeStamp: boolean }>(jp: T, kind: string | null | undefined, config?: unknown): T {
  const welcomeStamp = grantsWelcomeStamp(kind, jp.welcomeStamp, config);
  return { ...jp, welcomeStamp, welcome: jp.welcome === OLD_DEFAULT_WELCOME ? defaultWelcome(kind, welcomeStamp, config) : jp.welcome };
}
