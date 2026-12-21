/**
 * design-3: Ram's chatgpt/ tests ported to Vitest — check_custom_reporting_period, check_numbers_presentation and
 * check_preview_clock (chatgpt/tests on main 1c33ff3). Same cases, against our shared rules (src/shared/report.ts).
 */
import { describe, expect, it } from 'vitest';
import { bucketStarts, bucketStep, customRange, dayDiff, humanDay, isDay, lastDays, niceVisitScale, previewClockParts, rangeLabel, rateDifference, ratio, shiftDay } from '../../src/shared/report';

const today = '2026-12-14';

describe('custom reporting period (check_custom_reporting_period)', () => {
  it('refuses end before start, a future end, Feb 29 in a common year, unpadded and empty days', () => {
    for (const [a, b] of [['2026-12-10', '2026-12-09'], ['2026-12-10', '2026-12-15'], ['2026-02-29', '2026-12-10'], ['2026-6-02', '2026-12-10'], ['', ''], ['1899-12-31', '1900-01-02']]) {
      expect(customRange(a, b, today), `${a}..${b}`).toBeNull();
    }
  });
  it('counts both ends, leap days and DST days once', () => {
    expect(customRange('2024-02-28', '2024-03-01', today)!.days).toBe(3);
    expect(customRange('2026-03-28', '2026-03-30', today)!.days).toBe(3); // EU clocks change on 29 Mar 2026
    expect(customRange('2026-10-24', '2026-10-26', today)!.days).toBe(3);
    expect(customRange(today, today, today)!.days).toBe(1);
  });
  it('compares with a previous period of the same length that ends the day before', () => {
    for (const [a, b] of [['2026-11-03', '2026-12-05'], ['2026-12-03', '2026-12-03'], ['2026-03-01', '2026-12-13'], ['2024-07-01', '2025-02-01']]) {
      const r = customRange(a!, b!, today)!;
      expect(dayDiff(r.prev, r.start)).toBe(dayDiff(a!, b!) + 1);
      expect(dayDiff(r.prevEnd, r.start)).toBe(1);
      expect(r.partial).toBe(false); // a historical end date is a complete day
      expect(bucketStarts(r).length).toBeLessThanOrEqual(13);
    }
    expect(customRange('2026-12-01', today, today)!.partial).toBe(true);
    expect(lastDays(30, today)).toMatchObject({ start: '2026-11-15', end: today, prev: '2026-10-16', prevEnd: '2026-11-14', days: 30 });
  });
  it('buckets daily up to a week, else in whole weeks', () => {
    expect([1, 7, 8, 30, 90, 91, 92, 365].map(bucketStep)).toEqual([1, 1, 7, 7, 7, 7, 14, 35]);
    expect(bucketStarts(lastDays(7, today))).toHaveLength(7);
    expect(bucketStarts(lastDays(90, today))).toHaveLength(13);
  });
  it('labels ranges the way the prototype does', () => {
    expect(rangeLabel('2026-11-15', '2026-12-14', today)).toBe('15 Nov to 14 Dec');
    expect(rangeLabel('2026-12-03', '2026-12-03', today)).toBe('3 Dec');
    expect(rangeLabel('2025-12-20', '2026-01-02', today)).toBe('20 Dec 2025 to 2 Jan 2026');
    expect(humanDay('2026-12-20')).toBe('Sunday 20 December');
    expect(isDay('2024-02-29')).toBe(true);
    expect(shiftDay('2026-03-29', 1)).toBe('2026-03-30');
  });
});

describe('numbers presentation (check_numbers_presentation)', () => {
  it('draws five integer ticks on one axis that fits both series', () => {
    for (const peak of [0, 1, 7, 23, 56, 215, 1001, 2480]) {
      const ticks = niceVisitScale([{ visits: Math.max(0, peak - 2), previous: peak }]);
      expect(ticks).toHaveLength(5);
      expect(ticks.at(-1)).toBe(0);
      expect(ticks[0]!).toBeGreaterThanOrEqual(peak);
      expect(ticks.every(Number.isInteger)).toBe(true);
      for (let i = 1; i < ticks.length; i++) expect(ticks[i - 1]! - ticks[i]!).toBe(ticks[0]! / 4);
    }
  });
  it('tells 0% from no data and compares unrounded rates', () => {
    expect(ratio(0, 15)).toBe(0);
    expect(ratio(0, 0)).toBeNull();
    expect(ratio(40, 114)).toBe(35);
    expect(rateDifference(111, 153, 96, 133)).toBe(0.4);
    expect(rateDifference(96, 133, 111, 153)).toBe(-0.4);
    expect(rateDifference(0, 0, 96, 133)).toBeNull();
    expect(rateDifference(0, 15, 0, 0)).toBeNull();
  });
});

describe('Messages lock-screen clock (check_preview_clock)', () => {
  const stamp = new Date('2026-12-15T00:01:00Z');
  it('follows the locale and the time zone, midnight included', () => {
    const dublin = previewClockParts(stamp, 'en-IE', { timeZone: 'Europe/Dublin', hour12: false });
    expect(dublin.date).toMatch(/Tuesday.*15 December/);
    expect(dublin.face).toMatch(/^0?0:01$/);
    const ny = previewClockParts(stamp, 'en-US', { timeZone: 'America/New_York', hour12: true });
    expect(ny.date).toMatch(/Monday.*December 14/);
    expect(ny.face).toBe('7:01');
    expect(ny.period).toBe('PM');
  });
  it('follows daylight saving time', () => {
    expect(previewClockParts(new Date('2026-07-14T09:05:00Z'), 'en-IE', { timeZone: 'Europe/Dublin', hour12: false }).face).toBe('10:05');
  });
});
