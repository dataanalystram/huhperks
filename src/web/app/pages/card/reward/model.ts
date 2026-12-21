/**
 * "When it's full" (card spec §2): the one editing model behind the page. Everything the owner can change lives in one
 * `RewardEdit`: the studio celebration (effect, finish, colours and moments), the words, the swipe, thank-you stamps
 * and the reward-ready pass message. Every stamp and spin card plays a studio celebration (owner decision 2026-12-19);
 * a card saved before then, with only a classic effect, reads as that effect's studio equivalent (effectiveStudio).
 *
 *   live   = what customers get today: the programme revision's `config.moment` + the `reward_ready` automation
 *   draft  = the tenant's `reward_studio` settings section (Save draft; customers never see it)
 *   edit   = what is on screen
 *
 * Pure functions only (no React, no network), so the unit test can pin the save model.
 */
import { WALLET_LIMITS } from '../../../../../shared/wallet-rules';
import { effectiveStudio, legacyFor, type LegacyEffect, type StudioConfig } from '../../../../../shared/studio';
import type { MomentDraft, PassDraft } from '../../../../../shared/schemas/studio';
import type { RewardMoment } from '../../../../../shared/schemas/programs';
import type { ProgramKind } from '../../../../../shared/schemas/programs';

export interface RewardEdit {
  /** the saved classic effect: published beside the studio for older readers (legacyFor), never picked on this page */
  effect: LegacyEffect;
  headline: string;
  message: string;
  thankYouStamps: number;
  selfRedeem: boolean;
  studio: StudioConfig;
  pass: PassDraft;
}

/** Preview states: the studio flow's six, plus the Wallet pass. */
export type PreviewState = 'available' | 'celebrating' | 'message' | 'swipe' | 'processing' | 'redeemed' | 'expired' | 'wallet';

export const PASS_MAX = WALLET_LIMITS.notifyExpanded - 1;
export const DEFAULT_PASS: PassDraft = { enabled: true, message: 'That’s your card full. Your reward is waiting at the counter.' };
export const TOKENS: { id: 'name' | 'visits' | 'reward'; label: string }[] = [
  { id: 'name', label: 'First name' },
  { id: 'visits', label: 'Visits' },
  { id: 'reward', label: 'Reward' },
];

/** Order-independent deep equality (the server returns keys in schema order). */
const canon = (v: unknown): unknown => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, canon((v as Record<string, unknown>)[k])])) : v);
export const same = (a: unknown, b: unknown) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

/** What customers get today (a moment without a studio block reads as its classic effect's studio equivalent). */
export function liveEdit(moment: RewardMoment & { studio?: StudioConfig }, pass: PassDraft | null, design: { cardColor: string; stampColor: string }): RewardEdit {
  return {
    effect: moment.effect,
    headline: moment.headline,
    message: moment.message,
    thankYouStamps: moment.thankYouStamps,
    selfRedeem: moment.selfRedeem,
    studio: effectiveStudio(moment, design.cardColor, design.stampColor),
    pass: pass ?? DEFAULT_PASS,
  };
}

/** The saved draft laid over the live state (older drafts only had the studio part; an old `engine` is ignored). */
export function draftEdit(live: RewardEdit, d: { draft: StudioConfig | null; moment: MomentDraft | null; pass: PassDraft | null } | null | undefined): RewardEdit | null {
  if (!d || (!d.draft && !d.moment && !d.pass)) return null;
  const m = d.moment;
  return {
    ...live,
    ...(m ? { effect: m.effect, headline: m.headline, message: m.message, thankYouStamps: m.thankYouStamps, selfRedeem: m.selfRedeem } : {}),
    studio: d.draft ?? live.studio,
    pass: d.pass ?? live.pass,
  };
}

const rewardWords = (s: string) => s.trim().replace(/\s+/g, ' ');

/** The value Save draft writes into the `reward_studio` section. */
export function draftValue(e: RewardEdit, savedAt: string) {
  const moment: MomentDraft = { engine: 'studio', effect: e.effect, headline: rewardWords(e.headline), message: rewardWords(e.message), thankYouStamps: e.thankYouStamps, selfRedeem: e.selfRedeem };
  return { draft: e.studio, savedAt, moment, pass: { enabled: e.pass.enabled, message: e.pass.message.trim() } };
}
export const EMPTY_DRAFT = { draft: null, savedAt: null, moment: null, pass: null };

/** The `config.moment` Publish writes: always with its studio, and the nearest classic effect beside it. */
export function publishedMoment(e: RewardEdit): RewardMoment {
  const m: RewardMoment & { studio: StudioConfig } = { effect: legacyFor(e.studio, e.effect), headline: rewardWords(e.headline), message: rewardWords(e.message), thankYouStamps: e.thankYouStamps, selfRedeem: e.selfRedeem, studio: e.studio };
  return m as RewardMoment;
}
export const passPart = (e: RewardEdit): PassDraft => ({ enabled: e.pass.enabled, message: rewardWords(e.pass.message) || DEFAULT_PASS.message });

/** Field problems in the owner's words (spec §2.5), or null when it can be saved. */
export function problems(e: RewardEdit): { headline?: string; message?: string; pass?: string } {
  const out: { headline?: string; message?: string; pass?: string } = {};
  const bad = /[<>]/;
  if (!e.headline.trim()) out.headline = 'Write a headline.';
  else if (e.headline.trim().length > 60) out.headline = 'Keep it under 60 characters.';
  else if (bad.test(e.headline)) out.headline = 'Angle brackets aren’t allowed.';
  if (!e.message.trim()) out.message = 'Write a message.';
  else if (e.message.trim().length > 200) out.message = 'Keep it under 200 characters.';
  else if (bad.test(e.message)) out.message = 'Angle brackets aren’t allowed.';
  const walletMessage = e.pass.message.trim();
  const walletMessageProblem = e.pass.enabled && !walletMessage
    ? 'Write the message, or switch it off.'
    : walletMessage.length > PASS_MAX
      ? 'Keep it under 80 characters. Google cuts longer alerts.'
      : bad.test(walletMessage) ? 'Angle brackets aren’t allowed.' : undefined;
  return walletMessageProblem ? { ...out, pass: walletMessageProblem } : out;
}

/** Insert `{token}` into `text` at the caret [start, end); returns the new text and the caret after it. */
export function insertToken(text: string, token: string, start: number | null, end: number | null, max: number): { text: string; caret: number } {
  const t = `{${token}}`;
  const a = Math.max(0, Math.min(text.length, start ?? text.length));
  const b = Math.max(a, Math.min(text.length, end ?? a));
  const next = text.slice(0, a) + t + text.slice(b);
  if (next.length > max) return { text, caret: b };
  return { text: next, caret: a + t.length };
}

/** Which page this kind gets (spec §2.7). */
export type KindPage = 'full' | 'spin' | 'challenge' | 'design-only';
export function kindPage(kind: ProgramKind): KindPage {
  if (kind === 'stamps') return 'full';
  if (kind === 'spin') return 'spin';
  if (kind === 'challenge') return 'challenge';
  return 'design-only';
}

/** The preview states the owner can walk for this setup, in order. */
export function previewStates(selfRedeem: boolean, hasCelebration = true): PreviewState[] {
  const states: PreviewState[] = selfRedeem ? ['available', 'celebrating', 'swipe', 'processing', 'redeemed', 'expired', 'wallet'] : ['available', 'celebrating', 'swipe', 'wallet'];
  return hasCelebration ? states : states.map((state) => state === 'celebrating' ? 'message' : state);
}
export function stateLabel(s: PreviewState, selfRedeem: boolean, spin: boolean): string {
  switch (s) {
    case 'available': return spin ? 'Spin ready' : 'Reward ready';
    case 'celebrating': return 'Celebration';
    case 'message': return 'Reward message';
    case 'swipe': return selfRedeem ? (spin ? 'Swipe to spin' : 'Swipe to redeem') : 'At the counter';
    case 'processing': return spin ? 'Spinning' : 'Checking';
    case 'redeemed': return spin ? 'Prize ticket' : 'Reward ticket';
    case 'expired': return 'Expired ticket';
    case 'wallet': return 'Wallet pass';
  }
}
