import { isoDay, localDay } from './challenge';

const dayMs = 86_400_000;
const shortDate = new Intl.DateTimeFormat('en-IE', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const datedYear = new Intl.DateTimeFormat('en-IE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export const sampleCouponIssueDay = (zone = 'UTC', now = Date.now()) => localDay(zone, now);

/** Calendar days in the shop's zone. Day one is issue day; expiry starts at midnight after the last usable day. */
export function couponWindow(days: number | null, issuedDay: number) {
  if (days == null || !Number.isInteger(days) || days < 1 || days > 730) return null;
  const lastDay = issuedDay + days - 1;
  const last = new Date(lastDay * dayMs);
  const withYear = last.getUTCFullYear() !== new Date(issuedDay * dayMs).getUTCFullYear();
  return { lastDay, expiresDay: lastDay + 1, date: isoDay(lastDay), label: (withYear ? datedYear : shortDate).format(last) };
}
