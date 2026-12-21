import { isoDay } from './challenge';

export interface MembershipPracticeState { cycle: number; remaining: number }

const DAY_MS = 86_400_000;
const shortDate = new Intl.DateTimeFormat('en-IE', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const fullDate = new Intl.DateTimeFormat('en-IE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export const membershipSampleRemaining = (visits: number) => Math.max(1, visits - 3);

/** Sample cycle boundaries, anchored to the shop-local enrollment day. Short months don't change the anchor. */
export function membershipRenewal(issuedDay: number, period: string, cycle = 0) {
  const count = cycle + 1;
  const start = new Date(issuedDay * DAY_MS);
  let renewDay = issuedDay + count * 7;
  if (period === 'month') {
    const year = start.getUTCFullYear(), month = start.getUTCMonth() + count;
    const length = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    renewDay = Date.UTC(year, month, Math.min(start.getUTCDate(), length)) / DAY_MS;
  }
  const renew = new Date(renewDay * DAY_MS);
  return { date: isoDay(renewDay), label: (renew.getUTCFullYear() === start.getUTCFullYear() ? shortDate : fullDate).format(renew) };
}
