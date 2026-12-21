import { expect, test } from 'vitest';
import { localDay } from '../../src/shared/challenge';
import { membershipRenewal, membershipSampleRemaining } from '../../src/shared/membership-preview';

test('sample renewals follow the shop calendar through DST and short months without losing the anchor', () => {
  const localJan31 = localDay('America/Los_Angeles', Date.parse('2026-02-01T06:30:00Z'));
  expect([0, 1, 2].map(cycle => membershipRenewal(localJan31, 'month', cycle).date))
    .toEqual(['2026-02-28', '2026-03-31', '2026-04-30']);
  const localMar28 = localDay('Europe/Dublin', Date.parse('2026-03-28T17:00:00Z'));
  expect(membershipRenewal(localMar28, 'week').date).toBe('2026-04-04');
  const localDec31 = localDay('UTC', Date.parse('2027-12-31T12:00:00Z'));
  expect(membershipRenewal(localDec31, 'month').label).toBe('31 Jan 2028');
});

test('sample usage never shows all visits used for a new design', () => {
  expect([1, 4, 8, 30].map(membershipSampleRemaining)).toEqual([1, 1, 5, 27]);
});
