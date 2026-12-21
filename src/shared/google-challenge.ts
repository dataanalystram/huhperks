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

export function googleChallengeTitle(shopName: string, cardName: string | null | undefined, days: number) {
  const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
  return fit(cardName && normalize(cardName) !== normalize(shopName) ? cardName : `${days}-Day Challenge`, WALLET_LIMITS.title);
}
