/**
 * HuhPerks stamp-card rules engine. Pure functions, shared by the Worker, the editor preview and tests.
 *
 * Model: a member holds `stamps`, the count of paid-visit stamps not yet spent on a reward.
 *  - A paid visit adds exactly one stamp.
 *  - When stamps >= required, a reward is ready. Extra visits keep counting (carry-over).
 *  - Redeeming spends exactly `required` stamps, once per redemption_ref.
 *  - Reversing a visit removes one stamp, but never below zero: a stamp already spent on a
 *    redeemed reward cannot be reversed until that redemption is reversed first.
 * No points, memberships or stored value.
 */

export const MIN_STAMPS = 3;
export const MAX_STAMPS = 20;

export type CardState = 'empty' | 'in_progress' | 'reward_ready';

export interface CardView {
  state: CardState;
  /** stamps shown on the current card (0..required) */
  filled: number;
  required: number;
  /** stamps beyond a full card, kept for the next card */
  carry: number;
  rewardsReady: number;
  label: string;
}

export function assertRequired(required: number): void {
  if (!Number.isInteger(required) || required < MIN_STAMPS || required > MAX_STAMPS) {
    throw new RangeError(`stamps_required must be an integer between ${MIN_STAMPS} and ${MAX_STAMPS}`);
  }
}

export function cardView(stamps: number, required: number): CardView {
  assertRequired(required);
  if (!Number.isInteger(stamps) || stamps < 0) throw new RangeError('stamps must be a non-negative integer');
  const rewardsReady = Math.floor(stamps / required);
  if (rewardsReady > 0) {
    const carry = stamps - required;
    return {
      state: 'reward_ready',
      filled: required,
      required,
      carry,
      rewardsReady,
      label: carry > 0 ? `Reward ready · ${carry} toward the next` : 'Reward ready',
    };
  }
  return {
    state: stamps === 0 ? 'empty' : 'in_progress',
    filled: stamps,
    required,
    carry: 0,
    rewardsReady: 0,
    label: `${stamps} of ${required} stamps`,
  };
}

/**
 * B6 (real Wallet test): a Challenge card's progress in the same CardView shape, from its days (never from the hidden
 * stamp count or the old stampsRequired). Matches the pass: "Day 1/30". Challenges can run past MAX_STAMPS days, so
 * this does not go through assertRequired.
 */
export function challengeCardView(ch: { done: number; days: number; status: string }): CardView {
  const days = Math.max(1, Math.floor(ch.days));
  const filled = Math.min(Math.max(0, Math.floor(ch.done)), days);
  const ready = ch.status === 'ready' ? 1 : 0;
  return {
    state: ready ? 'reward_ready' : filled === 0 ? 'empty' : 'in_progress',
    filled,
    required: days,
    carry: 0,
    rewardsReady: ready,
    label: ready ? 'Reward ready' : `Day ${filled} of ${days}`,
  };
}

export type RuleError = 'NO_REWARD_AVAILABLE' | 'STAMP_ALREADY_SPENT' | 'INVALID_RULES';

export type RuleResult = { ok: true; stamps: number } | { ok: false; error: RuleError };

export function applyVisit(stamps: number): RuleResult {
  return { ok: true, stamps: stamps + 1 };
}

export function applyVisitReversal(stamps: number): RuleResult {
  if (stamps < 1) return { ok: false, error: 'STAMP_ALREADY_SPENT' };
  return { ok: true, stamps: stamps - 1 };
}

export function applyRedemption(stamps: number, required: number): RuleResult {
  assertRequired(required);
  if (stamps < required) return { ok: false, error: 'NO_REWARD_AVAILABLE' };
  return { ok: true, stamps: stamps - required };
}

export function applyRedemptionReversal(stamps: number, stampsUsed: number): RuleResult {
  return { ok: true, stamps: stamps + stampsUsed };
}

/** Stamps needed before the next reward (0 when one is ready). */
export function stampsToGo(stamps: number, required: number): number {
  return stamps >= required ? 0 : required - stamps;
}
