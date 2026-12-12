/**
 * The Worker's heroImage for the reference coffee theme is exactly what chatgpt/wallet-layering's artworkPatch() builds
 * (same URL guard, same description), and theme matching is by design + balance only (never by member).
 */
import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
// @ts-expect-error plain .mjs from main, no types
import { artworkPatch } from '../../chatgpt/wallet-layering/render.mjs';
import { THEMES } from '../../src/worker/wallet/themes.generated';
import { heroFile, heroImage, heroUrl, resolveThemeAsset, themeFor } from '../../src/worker/wallet/artwork';
import HISTORY from '../../src/worker/wallet/theme-history.json';
import { HERO_MOTION_CONFIRMED_ON_DEVICE, programTitle } from '../../src/shared/wallet-rules';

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
  it('motion GIF only for a FULL card of a theme that has one, and only when asked (device test toggle)', () => {
    const barber = THEMES.find((t) => t.id === 'barber-navy-8')!;
    expect(barber.motion).toBe('huhperks-full-motion.gif');
    expect(coffee.motion).toBeUndefined();
    expect(heroFile(barber, 8, true)).toBe('huhperks-full-motion.gif');
    expect(heroFile(barber, 8, false)).toBe('huhperks-rings-08.png');
    expect(heroFile(barber, 7, true)).toBe('huhperks-rings-07.png');
    expect(heroFile(coffee, 9, true)).toBe('huhperks-rings-09.png');
    const gif = heroUrl('https://perks.example', barber, 8, true);
    expect(heroImage(gif, barber, 8).sourceUri.uri).toMatch(/\/huhperks-full-motion\.gif$/);
    expect(() => heroImage(gif, barber, 7)).toThrow(); // never on a card that is not full
  });
  it('web previews never play motion until it is confirmed on a device', () => {
    expect(HERO_MOTION_CONFIRMED_ON_DEVICE).toBe(false);
  });
  it('programTitle never repeats the shop name (designer saves cardName = shop name)', () => {
    expect(programTitle({ rewardText: 'A free cut', stampsRequired: 8, shopName: 'HuhPerks Test Barbers', wallet: { cardName: 'HuhPerks  test barbers', kind: 'stamps' } })).toBe('Free cut after 8');
    expect(programTitle({ rewardText: 'A free cut', stampsRequired: 8, shopName: 'Quay Barbers', wallet: { cardName: 'Fade Club', kind: 'stamps' } })).toBe('Fade Club');
  });
});

describe('saved passes survive a deploy (older theme folders keep answering)', () => {
  const pub = (p: string) => existsSync(join('public', p));
  it('every folder ever published resolves to a real current file for the badge and every balance', () => {
    expect(HISTORY.folders.length).toBeGreaterThanOrEqual(THEMES.length);
    for (const folder of HISTORY.folders) {
      const theme = THEMES.find((t) => folder.startsWith(`${t.id}-`) && /^[0-9a-f]{8}$/.test(folder.slice(t.id.length + 1)));
      expect(theme, `theme for ${folder} still exists`).toBeTruthy();
      for (const f of ['badge.png', ...Array.from({ length: theme!.match.stamps + 1 }, (_, n) => `huhperks-rings-${String(n).padStart(2, '0')}.png`)]) {
        const target = resolveThemeAsset(`/brand/wallet/themes/${folder}/${f}`);
        expect(target).toBe(`${theme!.path}/${f}`);
        expect(pub(target!), `${target} exists in public/`).toBe(true);
      }
    }
  });
  it('every current folder is in the history (the generator records it)', () => {
    for (const t of THEMES) expect(HISTORY.folders).toContain(t.path.split('/').pop());
  });
  it("Ram's saved pass URL (old barber folder) resolves", () => {
    expect(resolveThemeAsset('/brand/wallet/themes/barber-navy-8-69726b81/huhperks-rings-01.png')).toMatch(/^\/brand\/wallet\/themes\/barber-navy-8-[0-9a-f]{8}\/huhperks-rings-01\.png$/);
  });
  it('rejects anything that is not artwork', () => {
    for (const p of ['/brand/wallet/themes/barber-navy-8-69726b81/huhperks-rings-09.png', '/brand/wallet/themes/nope-12345678/badge.png', '/brand/wallet/themes/barber-navy-8-69726b81/../../index.html', '/brand/wallet/themes/barber-navy-8-69726b81/x.svg', '/brand/wallet/themes/barber-navy-8/badge.png', '/assets/x.png'])
      expect(resolveThemeAsset(p)).toBeNull();
  });
});
