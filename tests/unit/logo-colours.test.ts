// v3.2: "Suggest colours from your logo" - dominant colours from pixels, paired for contrast.
import { describe, expect, it } from 'vitest';
import { contrast, dominantColours, logoPairs } from '../../src/shared/logoColours';

/** RGBA pixels: [count, r, g, b, a] runs */
const px = (...runs: [number, number, number, number, number][]) => Uint8ClampedArray.from(runs.flatMap(([n, r, g, b, a]) => Array.from({ length: n }, () => [r, g, b, a]).flat()));

describe('logo colours', () => {
  it('ranks by share, ignores transparent pixels and tiny anti-aliasing buckets', () => {
    const p = px([600, 27, 42, 65, 255], [300, 233, 180, 76, 255], [5, 120, 120, 120, 255], [2000, 255, 0, 0, 0]);
    expect(dominantColours(p)).toEqual(['#1B2A41', '#E9B44C']);
  });
  it('merges near-identical shades from neighbouring buckets', () => {
    expect(dominantColours(px([500, 30, 42, 65, 255], [400, 33, 42, 65, 255]))).toHaveLength(1);
  });
  it('an empty or fully transparent logo gives nothing', () => {
    expect(dominantColours(px([10, 0, 0, 0, 0]))).toEqual([]);
    expect(logoPairs([])).toEqual([]);
  });
  it('pairs each logo colour with the logo colour that contrasts best (>= 3:1)', () => {
    const pairs = logoPairs(['#1B2A41', '#E9B44C', '#FFFFFF']);
    expect(pairs[0]).toEqual({ card: '#1B2A41', stamp: '#FFFFFF' });
    for (const p of pairs) expect(contrast(p.card, p.stamp)).toBeGreaterThanOrEqual(3);
    expect(pairs.length).toBeLessThanOrEqual(3);
  });
  it('a one-colour logo still gets a pair, with the card ink as the stamp', () => {
    expect(logoPairs(['#0F3B2E'])).toEqual([{ card: '#0F3B2E', stamp: '#F6F4EE' }]);
    expect(logoPairs(['#FFFFFF'])).toEqual([{ card: '#FFFFFF', stamp: '#111111' }]);
  });
});
