/**
 * The Worker's heroImage for the reference coffee theme is exactly what chatgpt/wallet-layering's artworkPatch() builds
 * (same URL guard, same description), and theme matching is by design + balance only (never by member).
 */
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs from main, no types
import { artworkPatch } from '../../chatgpt/wallet-layering/render.mjs';
import { THEMES } from '../../src/worker/wallet/themes.generated';
import { heroImage, heroUrl, themeFor } from '../../src/worker/wallet/artwork';

const coffee = THEMES.find((t) => t.id === 'coffee-rings')!;

describe('stamp artwork from the shared renderer', () => {
  it('coffee theme heroImage === artworkPatch(url, n).heroImage for every balance 0..9', () => {
    for (let n = 0; n <= 9; n++) {
      const url = heroUrl('https://perks.example', coffee, n);
      expect(heroImage(url, coffee, n)).toEqual(artworkPatch(url, n).heroImage);
    }
  });
  it('rejects a mismatched, non-https or query-carrying URL (same guard as artworkPatch)', () => {
    expect(() => heroImage('https://perks.example/x/huhperks-rings-03.png', coffee, 2)).toThrow();
    expect(() => heroImage('http://perks.example/x/huhperks-rings-02.png', coffee, 2)).toThrow();
    expect(() => heroImage('https://perks.example/x/huhperks-rings-02.png?member=abc', coffee, 2)).toThrow();
    expect(() => heroUrl('https://perks.example', coffee, 10)).toThrow();
  });
  it('a theme only applies to the exact design it was rendered for', () => {
    expect(themeFor({ kind: 'stamps', symbol: 'cup', cardColor: '#191918', stampColor: '#d5ff39' }, 9)?.id).toBe('coffee-rings');
    expect(themeFor({ kind: 'stamps', symbol: 'cup', cardColor: '#191918', stampColor: '#d5ff39' }, 8)).toBeNull();
    expect(themeFor({ kind: 'spin', symbol: 'cup', cardColor: '#191918', stampColor: '#d5ff39' }, 9)).toBeNull();
    expect(themeFor({ kind: 'stamps', symbol: 'scissors', cardColor: '#1B2A41', stampColor: '#E9B44C' }, 8)?.id).toBe('barber-navy-8');
  });
});
