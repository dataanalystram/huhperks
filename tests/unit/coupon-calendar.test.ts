import { expect, it } from 'vitest';
import { couponWindow, sampleCouponIssueDay } from '../../src/shared/coupon-calendar';

it('counts issue day as day one in the shop time zone and covers DST without drifting', () => {
  const instant = Date.parse('2026-03-29T06:30:00Z');
  const issueDay = sampleCouponIssueDay('America/Los_Angeles', instant);
  expect(couponWindow(1, issueDay)).toMatchObject({ date: '2026-03-28', expiresDay: issueDay + 1 });
  expect(couponWindow(45, issueDay)).toMatchObject({ date: '2026-05-11', expiresDay: issueDay + 45 });
  expect(couponWindow(1, sampleCouponIssueDay('Europe/Dublin', instant))?.date).toBe('2026-03-29');
});

it('makes the year explicit across New Year and never adds a date for no end date or invalid input', () => {
  const issueDay = sampleCouponIssueDay('Europe/Dublin', Date.parse('2026-12-31T12:00:00Z'));
  expect(couponWindow(2, issueDay)).toMatchObject({ date: '2027-01-01', label: '1 Jan 2027' });
  for (const days of [null, 0, 1.5, 731, Infinity]) expect(couponWindow(days, issueDay)).toBeNull();
});
