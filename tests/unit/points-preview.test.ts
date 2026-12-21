import { describe, expect, it } from 'vitest';
import { pointsLapseDay, pointsPreview } from '../../src/shared/points-preview';

describe('Points preview and rehearsal', () => {
  const day = (s: string) => Date.parse(s) / 86_400_000;
  it('uses the same ladder at zero, earned, between rewards and after the last', () => {
    const rewards = [{cost:150,name:'Lunch'}, {cost:50,name:'Coffee'}, {cost:50,name:'Tea'}];
    expect(pointsPreview(rewards, 0).fields).toEqual([['Next reward','Coffee'], ['To go','50 points']]);
    const middle = pointsPreview(rewards, 51);
    expect(middle.stops).toEqual([50,150]);
    expect(middle.fields).toEqual([['Reward ready','Tea'], ['Next reward','99 points to Lunch']]);
    expect(middle.progress(51)).toBe(34);
    expect(pointsPreview(rewards, 200).fields).toEqual([['Reward ready','Lunch'], ['To go','Ready']]);
    expect(middle.progress(200)).toBe(100);
  });
  it('uses calendar-month expiry, including short months, leap years and no expiry', () => {
    expect(pointsLapseDay(day('2025-08-31'),6)).toBe(day('2026-02-28'));
    expect(pointsLapseDay(day('2023-08-31'),6)).toBe(day('2024-02-29'));
    expect(pointsLapseDay(day('2024-02-29'),12)).toBe(day('2025-02-28'));
    expect(pointsLapseDay(day('2024-03-31'),24)).toBe(day('2026-03-31'));
    expect(pointsLapseDay(day('2024-02-29'),null)).toBeNull();
  });
});
