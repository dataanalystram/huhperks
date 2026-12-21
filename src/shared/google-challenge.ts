import { genSpecFor, genUrl, logoAssetOf, type HeroInput } from './card-scene';
import { fit, WALLET_LIMITS } from './wallet-rules';

export interface GoogleChallengeState {
  done: number;
  days: number;
  status: string;
  countsAtText: string | null;
  startWeekday: number | null;
  todayDone?: boolean;
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

export function googleChallengeFields(state: GoogleChallengeState, weeks: boolean) {
  const { done, days, status, todayDone, countsAtText } = state;
  const today = status === 'ready' ? 'Reward ready' : status === 'redeemed' ? 'Reward given'
    : status === 'broken' ? 'Streak ended' : status === 'closed' ? 'Closed today'
      : status === 'pending' ? (countsAtText ? `At ${countsAtText}` : 'Pending')
        : todayDone ? 'Counted' : 'Check in';
  const day = `${done}/${days}`;
  const streak = status === 'broken' ? 'Ended' : `${done} ${done === 1 ? 'day' : 'days'}`;
  const alt = `Day ${done} of ${days}${weeks ? `. First column: ${DAYS[state.startWeekday ?? 0] ?? DAYS[0]}.` : ''}`;
  return { day, today: fit(today, WALLET_LIMITS.value), streak, alt };
}

/** The same public, design-only PNG URL for the preview and the issued Challenge object. */
export function googleChallengeImage(origin: string, look: Omit<HeroInput, 'kind'> & {
  challenge: NonNullable<HeroInput['challenge']>;
  logoUrl?: string | null;
}, state: GoogleChallengeState) {
  const { logoUrl, ...design } = look;
  const spec = genSpecFor({ kind: 'challenge', ...design, logoAsset: logoAssetOf(logoUrl),
    challenge: { ...design.challenge, startWeekday: state.startWeekday ?? 0 } }, state.days, state.done);
  return spec ? genUrl(origin, spec) : null;
}

export function googleChallengeTitle(shopName: string, cardName: string | null | undefined, days: number) {
  const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
  return fit(cardName && normalize(cardName) !== normalize(shopName) ? cardName : `${days}-Day Challenge`, WALLET_LIMITS.title);
}
