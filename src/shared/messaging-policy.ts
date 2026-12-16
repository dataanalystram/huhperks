/**
 * What customers are told about messages from a shop (privacy notice, join page). Built from the same constants and
 * defaults the sending code uses, so the words cannot drift from what the product does:
 *  - ROADMAP-2 Phase 1 (16 Dec 2026): TWO separate ticks on the join page (Irish ePrivacy S.I. 336/2011 Reg. 13 and
 *    GDPR Art. 7: consent to marketing is never bundled with joining). The service tick keeps the details the
 *    customer typed (customers.consent_at); the optional, unticked marketing tick (customers.marketing_consent_at,
 *    with the wording version in customers.marketing_consent_version) is the only thing that lets offers,
 *    campaigns and the automatic messages reach the card (services/wallet-messages.ts MESSAGE_CONSENT_SQL, used by
 *    services/auto-run.ts and services/challenge-jobs.ts). The customer can turn it off (or on) on their card page;
 *  - a service notice (D7) is not marketing and reaches every saved pass;
 *  - quiet hours (no alert; the message is still added) and the weekly cap (automatic messages only, counting
 *    campaigns) come from the messaging settings defaults; automatic messages start at AUTO_SEND_FROM_HOUR shop
 *    time; Google's per-pass alert limit is WALLET_LIMITS.notifyPerDay;
 *  - welcome and reward-ready notes are about the customer's own card (services/wallet-auto.ts) and are not gated
 *    on the marketing consent; they say so.
 * v4 round 5 (14 Dec 2026); consent split 16 Dec 2026.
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

/**
 * Version of the marketing tick's wording, stored with each consent (customers.marketing_consent_version) so the
 * shop can show which words a customer agreed to. Change it whenever marketingConsentText changes.
 */
export const MARKETING_CONSENT_VERSION = 'mkt-2026-12-16';

/** Privacy-notice bullets for "Messages from the shop". */
export function privacyMessageBullets(p = MESSAGING_POLICY): string[] {
  return [
    `Offers and news from the shop, and its automatic messages (a birthday note, "we miss you", a review request, a streak reminder), are sent only if you ticked "Send me offers" when you joined, or switched offers on from your card page later. That box is separate from getting the card, never ticked for you, and without it you get none of them.`,
    `You can turn offers off (or back on) any time from your card page, under "Offers and messages". Turning them off keeps your card and stamps.`,
    `They appear on your ${p.channel} and may show a notification on your phone. We do not send email, SMS or push messages from anywhere else.`,
    `No phone alerts in the shop's quiet hours (by default ${p.quietFrom} to ${p.quietUntil}, shop time; the shop can change them): a message sent then is added to the card silently. Automatic messages go out only from ${p.autoFrom} and stop at ${p.maxPerWeek} a week per card by default, counting the shop's own messages. Google shows at most ${p.alertsPerDay} alerts per card a day; later ones are added without an alert.`,
    `Not marketing, so they can reach any saved card: a welcome when you save it, a note when your reward is ready, and a rare service notice from the shop (for example a closure or a change to the card's terms).`,
    `Deleting your card from the card page, or asking the shop to delete your details, ends both consents and nothing more is sent.`,
  ];
}

/** The join page's service tick: keep the details the customer typed (only needed when they typed any). */
export const joinConsentText = (shopName: string) =>
  `${shopName} may keep these details and my visits to run my card. I can delete them any time.`;

/** The join page's separate, optional, unticked marketing tick (wording version MARKETING_CONSENT_VERSION). */
export const marketingConsentText = (shopName: string) =>
  `Send me offers and news from ${shopName} on my card. Optional. I can turn this off any time on my card page.`;
