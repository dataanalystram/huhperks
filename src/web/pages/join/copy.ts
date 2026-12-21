/** Customer-facing words for the join page and the "You're in" screen, per card kind. Plain, second person. */
import { lowerFirst } from '../../../shared/card-model';

/** Design-only kinds (no counter flow, no Wallet pass yet): what their join page says instead of the shop's copy. */
export function draftCopy(kind: string): { title: string; line: string; button: string } {
  switch (kind) {
    case 'coupon': return { title: 'Try the Coupon preview', line: 'This test card does not issue a redeemable coupon or save to Wallet.', button: 'Open coupon preview' };
    case 'visit_pack': return { title: 'Try the Visit Pack preview', line: 'This test card does not sell a pack, record visits or save to Wallet.', button: 'Get my card' };
    case 'membership': return { title: 'Try the Membership card preview', line: 'This test card does not start a subscription, record visits or save to Wallet.', button: 'Get my card' };
    case 'prepaid': return { title: 'Try the Prepaid card preview', line: 'This test card cannot take payments or save to Wallet.', button: 'Get my card' };
    case 'levels': return { title: 'Try the Levels card preview', line: 'This test card does not record visits, activate perks or save to Wallet.', button: 'Get my card' };
    default: return { title: 'Try the Points card preview', line: 'This test card does not earn points or save to Wallet.', button: 'Get my card' };
  }
}

/** "stamp card", "challenge card"…: the footer's "{x} by HuhPerks". */
export function kindNoun(kind: string | null | undefined): string {
  switch (kind) {
    case 'challenge': return 'Challenge card';
    case 'spin': return 'Spin card';
    case 'points': return 'Points card';
    case 'levels': return 'Member card';
    case 'prepaid': return 'Prepaid card';
    case 'membership': return 'Membership card';
    case 'visit_pack': return 'Visit pack';
    case 'coupon': return 'Coupon';
    default: return 'Stamp card';
  }
}

/** Three short "how it works" lines under the "You're in" card. */
export function howItWorks(kind: string | null | undefined, o: { stamps: number; reward: string; days?: number }): string[] {
  const reward = lowerFirst(o.reward || 'a reward');
  switch (kind) {
    case 'challenge': return ['Check in at the counter each day you visit.', `Keep it up for ${o.days ?? 30} days and ${reward} is yours.`, 'Your card shows your streak and updates by itself.'];
    case 'spin': return ['Show your code at the counter when you pay.', `Every ${o.stamps} stamps earn a spin. Every spin wins a prize.`, 'Your card updates by itself after each visit.'];
    case 'points': return ['Show your code at the counter when you pay.', 'You earn points on every visit and swap them for rewards.', 'Your card updates by itself.'];
    case 'levels': return ['Show your code at the counter each visit.', 'The more you visit, the higher your level and the better the perks.', 'Your card updates by itself.'];
    case 'prepaid': return ['Show your code at the counter to pay from your balance.', 'Top up at the counter whenever you like.', 'Your balance updates by itself.'];
    case 'membership': case 'visit_pack': return ['Show your code at the counter each visit.', 'The shop marks the visit on your card.', 'Your card updates by itself.'];
    case 'coupon': return ['Show your code at the counter to use your offer.', 'It works once.', 'Your card updates by itself.'];
    default: return ['Show your code at the counter when you pay.', `You get a stamp each visit. ${o.stamps} stamps earn ${reward}.`, 'Your card updates by itself after each visit.'];
  }
}
