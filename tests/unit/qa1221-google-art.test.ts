/** QA 21 Dec 2026 (P0): pieces of the Google artwork fix that run without the resvg WASM (google-art-render.ts). */
import { describe, expect, it } from 'vitest';
import { ART_PART_BYTES, joinParts, oneAtATime, splitParts } from '../../src/worker/wallet/google-art-store';
import { LOGO_SIDE, encodeRgbaPng, shrinkRgba, smallLogo } from '../../src/worker/wallet/google-art-logo';
import { decodePng } from '../../src/worker/wallet/png-decode';
import { TRANSIENT_GOOGLE_400, classify, cleanGoogleMessage } from '../../src/worker/wallet/google';

const solid = (w: number, h: number, rgba: [number, number, number, number]) => {
  const px = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) px.set(rgba, i * 4);
  return { w, h, rgba: px };
};

describe('stored artwork parts (D5: no blob above 200 KB)', () => {
  it('splits a PNG into parts of at most ART_PART_BYTES and joins them back exactly', () => {
    const png = new Uint8Array(ART_PART_BYTES * 2 + 1234).map((_, i) => i % 251);
    const parts = splitParts(png);
    expect(parts.length).toBe(3);
    expect(Math.max(...parts.map(p => p.length))).toBeLessThanOrEqual(ART_PART_BYTES);
    const rows = parts.map((bytes, part) => ({ part, parts: parts.length, bytes }));
    expect(joinParts(rows)).toEqual(png);
  });
  it('never serves a half-written PNG', () => {
    const parts = splitParts(new Uint8Array(ART_PART_BYTES + 10));
    expect(joinParts([{ part: 0, parts: 2, bytes: parts[0]! }])).toBeNull();
    expect(joinParts([])).toBeNull();
  });
});

describe('one render at a time per isolate', () => {
  it('runs jobs strictly one after another, even when one fails', async () => {
    const log: string[] = [];
    const job = (n: string, ms: number, fail = false) => oneAtATime(async () => {
      log.push('start ' + n);
      await new Promise(r => setTimeout(r, ms));
      log.push('end ' + n);
      if (fail) throw new Error(n);
      return n;
    });
    const all = await Promise.allSettled([job('a', 20, true), job('b', 5), job('c', 1)]);
    expect(all.map(r => r.status)).toEqual(['rejected', 'fulfilled', 'fulfilled']);
    expect(log).toEqual(['start a', 'end a', 'start b', 'end b', 'start c', 'end c']);
  });
});

describe('logo shrunk before it reaches resvg', () => {
  it('downscales a large PNG logo to LOGO_SIDE and keeps its colour', async () => {
    const big = await encodeRgbaPng(solid(600, 300, [200, 30, 90, 255]));
    const out = await smallLogo({ bytes: big, mime: 'image/png' });
    const bmp = (await decodePng(out.bytes))!;
    expect([bmp.w, bmp.h]).toEqual([LOGO_SIDE, LOGO_SIDE / 2]);
    expect(Array.from(bmp.rgba.slice(0, 4))).toEqual([200, 30, 90, 255]);
    expect(out.bytes.length).toBeLessThan(big.length);
  });
  it('leaves small logos and non-PNG input untouched', async () => {
    const small = await encodeRgbaPng(solid(64, 64, [1, 2, 3, 255]));
    expect((await smallLogo({ bytes: small, mime: 'image/png' })).bytes).toBe(small);
    const jpeg = { bytes: new Uint8Array([0xff, 0xd8, 0xff]), mime: 'image/jpeg' };
    expect(await smallLogo(jpeg)).toBe(jpeg);
  });
  it('premultiplied average: transparent pixels do not darken the edge colour', () => {
    const src = solid(4, 1, [255, 0, 0, 255]);
    src.rgba.set([0, 0, 0, 0], 4); // one transparent black pixel
    const out = shrinkRgba(src, 2);
    expect(Array.from(out.rgba.slice(0, 4))).toEqual([255, 0, 0, 128]);
  });
});

describe('Google errors: transient artwork failures and sanitised messages', () => {
  it('"Image cannot be loaded" (a 400) is retryable; other 4xx stay final; 5xx/429 retry', () => {
    expect(classify(400, 'class insert 400: Image cannot be loaded').retryable).toBe(true);
    expect(classify(400, 'object patch 400: Invalid barcode').retryable).toBe(false);
    expect(classify(400, '').retryable).toBe(false);
    expect(classify(403, 'object patch 403: Image cannot be loaded').retryable).toBe(false);
    expect(classify(503, 'x').retryable).toBe(true);
    expect(TRANSIENT_GOOGLE_400.test('Unable to fetch image')).toBe(true);
  });
  it('keeps the message but drops ids, query strings and line breaks', () => {
    const m = cleanGoogleMessage('Image cannot be loaded: https://perks.example/brand/a.png?x=1\nfor 1000000000000000001.mbr_ABCDEFGHIJKLMNOPQRSTUV object mbr_ABCDEFGHIJKLMNOPQRSTUV issuer 1000000000000000001');
    expect(m).toBe('Image cannot be loaded: https://perks.example/brand/a.png for <id> object <id> issuer <id>');
    expect(cleanGoogleMessage('x'.repeat(400)).length).toBe(160);
  });
});
