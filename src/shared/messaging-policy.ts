/**
 * What customers are told about messages from a shop (privacy notice, join page). Built from the same constants and
 * defaults the sending code uses, so the words cannot drift from what the product does:
 *  - campaigns (Messages tab) and the scheduled automatic messages go only to customers with consent
 *    (customers.consent_at; services/wallet-messages.ts MESSAGE_CONSENT_SQL and services/auto-run.ts);
 *  - quiet hours (no alert; the message is still added) and the weekly cap (automatic messages only, counting
 *    campaigns) come from the messaging settings defaults; automatic messages start at AUTO_SEND_FROM_HOUR shop
 *    time; Google's per-pass alert limit is WALLET_LIMITS.notifyPerDay;
 *  - welcome and reward-ready notes are about the customer's own card (services/wallet-auto.ts) and are not gated
 *    on the marketing consent; they say so.
 * v4 round 5 (14 Dec 2026).
 */
import { AUTOMATION_DEFAULTS, AUTO_SEND_FROM_HOUR, messagingSection } from './schemas/settings';
import { WALLET_LIMITS } from './wallet-rules';

const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;
const MESSAGING_DEFAULTS = messagingSection.parse({});

/** Automatic messages that need consent (the scheduler sends them) and the card-state notes that do not. */
export const CONSENTED_AUTOMATIONS = ['birthday', 'slipping_away', 'win_back', 'review_request'] as const;
export const CARD_NOTES = ['welcome', 'reward_ready'] as const satisfies readonly (keyof typeof AUTOMATION_DEFAULTS)[];

export const MESSAGING_POLICY = {
  channel: 'Google Wallet card',
  quietFrom: hh(MESSAGING_DEFAULTS.quietFrom),
  quietUntil: hh(MESSAGING_DEFAULTS.quietUntil),
  autoFrom: hh(AUTO_SEND_FROM_HOUR),
  maxPerWeek: MESSAGING_DEFAULTS.maxPerWeek,
  alertsPerDay: WALLET_LIMITS.notifyPerDay,
} as const;

/** Privacy-notice bullets for "Messages from the shop". */
export function privacyMessageBullets(p = MESSAGING_POLICY): string[] {
  return [
    `Offers and news from the shop, and its automatic messages (a birthday note, "we miss you", a review request), are sent only if you ticked the consent box when you joined. Without that tick you get none of them.`,
    `They appear on your ${p.channel} and may show a notification on your phone. We do not send email, SMS or push messages from anywhere else.`,
    `No phone alerts in the shop's quiet hours (by default ${p.quietFrom} to ${p.quietUntil}, shop time; the shop can change them): a message sent then is added to the card silently. Automatic messages go out only from ${p.autoFrom} and stop at ${p.maxPerWeek} a week per card by default, counting the shop's own messages. Google shows at most ${p.alertsPerDay} alerts per card a day; later ones are added without an alert.`,
    `Two short notes about your own card are not marketing and can be added to any card when the shop switches them on: a welcome when you save it, and a note when your reward is ready.`,
    `To stop messages, delete your card from the card page or ask the shop to delete your details; the consent then ends and nothing more is sent. A separate "messages only" opt-out is not built yet.`,
  ];
}

/** The join-page consent line (the shop name is filled in). */
export const joinConsentText = (shopName: string) =>
  `${shopName} may keep these details and my visits to run my card, and send me occasional offers and messages on it. I can delete it any time.`;
