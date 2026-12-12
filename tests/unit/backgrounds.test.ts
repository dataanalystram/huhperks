// v3.2: designer backgrounds are a data table; every photo ships its card image and its Wallet hero.
import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { BACKGROUNDS, PATTERNS, PHOTOS, cardDesign, photoHeroPath, photoTone, photoUrl } from '../../src/shared/schemas/design';

describe('background table', () => {
  it('has the 6 patterns, a watermark and the photo pack (old ids kept)', () => {
    expect(PATTERNS).toEqual(['plain', 'rings', 'grid', 'halftone', 'pinstripe', 'contours']);
    expect(BACKGROUNDS.watermark.label).toBe('Watermark');
    for (const old of ['topography', 'terrazzo', 'halftone', 'maze', 'crt', 'porcelain']) expect(PHOTOS).toContain(old);
    expect(PHOTOS.length).toBe(20);
    expect(new Set(PHOTOS).size).toBe(PHOTOS.length);
  });
  it('every photo has its card image, Wallet hero and tone', () => {
    for (const id of PHOTOS) {
      expect(existsSync(`public${photoUrl(id)}`)).toBe(true);
      expect(existsSync(`public${photoHeroPath(id)}`)).toBe(true);
      expect(photoTone(id)).toMatch(/^#[0-9A-F]{6}$/);
    }
  });
  it('the design schema accepts only table ids', () => {
    expect(cardDesign.safeParse({ background: 'photo', photo: 'violet-foil' }).success).toBe(true);
    expect(cardDesign.safeParse({ background: 'photo', photo: '../../etc' }).success).toBe(false);
    expect(cardDesign.safeParse({ pattern: 'stripes' }).success).toBe(false);
  });
});
