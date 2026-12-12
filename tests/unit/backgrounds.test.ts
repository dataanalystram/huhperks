// v3.2: designer backgrounds are a data table; every photo ships its card image and its Wallet hero.
import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { BACKGROUNDS, PATTERNS, PHOTOS, cardDesign, patternById, photoHeroPath, photoThumbUrl, photoTone, photoUrl } from '../../src/shared/schemas/design';
import { patternSvg } from '../../src/shared/patterns';

describe('background table', () => {
  it('has the 6 patterns, a watermark and the photo pack (old ids kept)', () => {
    // the prototype's nine (chatgpt/dist/card-design.js), our earlier ids kept for saved cards
    expect(BACKGROUNDS.patterns.map((p) => p.label)).toEqual(['Original artwork', 'Solid ink', 'Arcade Rings', 'Contour Lines', 'Circuit Tracks', 'Silk Lines', 'Speed Stripes', 'Pixel Grid', 'Print Dots']);
    for (const old of ['plain', 'rings', 'grid', 'halftone', 'pinstripe', 'contours']) expect(PATTERNS).toContain(old);
    for (const p of BACKGROUNDS.patterns) expect(p.generator === 'none' || patternSvg(p.generator).length > 50).toBe(true);
    expect(patternById('legacy').fixed).toBeTruthy();
    expect(BACKGROUNDS.palettes.map((p) => p.label)).toEqual(['Midnight Arcade', 'Espresso', 'Ink & Cream', 'Pine & Jade', 'Electric Cobalt']);
    expect(BACKGROUNDS.watermark.label).toBe('Watermark');
    for (const old of ['topography', 'terrazzo', 'halftone', 'maze', 'crt', 'porcelain']) expect(PHOTOS).toContain(old);
    expect(PHOTOS.length).toBe(28); // 20 pack + jade CRT, coffee ceramic, titanium, templates + 4 collections
    expect(new Set(PHOTOS).size).toBe(PHOTOS.length);
  });
  it('every photo has its card image, Wallet hero and tone', () => {
    for (const id of PHOTOS) {
      expect(existsSync(`public${photoUrl(id)}`)).toBe(true);
      expect(existsSync(`public${photoHeroPath(id)}`)).toBe(true);
      expect(existsSync(`public${photoThumbUrl(id)}`)).toBe(true);
      expect(photoTone(id)).toMatch(/^#[0-9A-F]{6}$/);
    }
  });
  it('the design schema accepts only table ids', () => {
    expect(cardDesign.safeParse({ background: 'photo', photo: 'violet-foil' }).success).toBe(true);
    expect(cardDesign.safeParse({ background: 'photo', photo: '../../etc' }).success).toBe(false);
    expect(cardDesign.safeParse({ pattern: 'stripes' }).success).toBe(false);
    expect(cardDesign.parse({})).toMatchObject({ lineSame: true, lineOpacity: 32, photoShade: 22, photoCrop: 50 });
    expect(cardDesign.safeParse({ lineOpacity: 99 }).success).toBe(false);
    expect(cardDesign.safeParse({ photoCrop: 33 }).success).toBe(false);
    expect(cardDesign.safeParse({ pattern: 'maze', lineSame: false, lineColor: '#308467' }).success).toBe(true);
  });
});
