/**
 * celebration-lottie: the lazy player wrapper (src/web/lib/lottie.ts). Runs in node with a tiny fake DOM, a fake
 * player and fake fetch, so it checks the wrapper's own rules: load once, retry after a failure, nothing at all under
 * reduced motion, recolour from theme tokens, always resolve, always remove the layer.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { _resetLottieForTests, hexOf, loadLottieData, loadPlayer, lottieDeps, parseComputedColour, playOnce, recolour, type LottiePlayer } from '../../src/web/lib/lottie';
import { LOTTIE, lottieFor, type LottieName } from '../../src/web/lib/lottie-manifest';

// ------------------------------------------------------------------ minimal DOM
class FakeEl {
  children: FakeEl[] = [];
  parent: FakeEl | null = null;
  dataset: Record<string, string> = {};
  attrs: Record<string, string> = {};
  className = '';
  connected = false;
  constructor(public tag: string) {}
  get isConnected(): boolean { return this.connected || !!this.parent?.isConnected; }
  appendChild(c: FakeEl) { c.parent = this; this.children.push(c); return c; }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((x) => x !== this); this.parent = null; }
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  getAttribute(k: string) { return this.attrs[k] ?? null; }
  querySelector(sel: string): FakeEl | null {
    for (const c of this.children) {
      if ((sel === 'svg' && c.tag === 'svg') || (sel.startsWith('.') && c.className.split(' ').includes(sel.slice(1)))) return c;
      const d = c.querySelector(sel);
      if (d) return d;
    }
    return null;
  }
}
const tokens: Record<string, string> = { '--hp-lottie-accent': 'rgb(198, 241, 53)', '--hp-lottie-deep': 'color(srgb 0.1 0.2 0.15)' };

interface FakeAnim { listeners: Record<string, () => void>; destroyed: boolean; data: unknown }
let anims: FakeAnim[] = [];
const fakePlayer: LottiePlayer = {
  loadAnimation(o) {
    const a: FakeAnim = { listeners: {}, destroyed: false, data: o.animationData };
    anims.push(a);
    (o.container as unknown as FakeEl).appendChild(new FakeEl('svg'));
    return { addEventListener: (n: string, f: () => void) => { a.listeners[n] = f; }, destroy: () => { a.destroyed = true; } } as never;
  },
};
const fileOf = (n: LottieName) => JSON.parse(readFileSync(`public${LOTTIE[n].url}`, 'utf8'));

beforeEach(() => {
  _resetLottieForTests();
  anims = [];
  vi.stubGlobal('document', { createElement: (t: string) => new FakeEl(t) });
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: (k: string) => tokens[k] ?? '' }));
  lottieDeps.reducedMotion = () => false;
  lottieDeps.importPlayer = vi.fn(async () => fakePlayer);
  lottieDeps.fetchJson = vi.fn(async (url: string) => fileOf(url.replace('/lottie/', '').replace('.json', '') as LottieName));
  lottieDeps.toRgb = (_el, css) => parseComputedColour(css);
});
afterEach(() => { vi.unstubAllGlobals(); });

const container = () => { const c = new FakeEl('span'); c.connected = true; return c; };

describe('lottie loader', () => {
  it('loads the player chunk once and each file once, however many plays ask', async () => {
    await Promise.all([loadPlayer(), loadPlayer(), loadLottieData('gift-unlock'), loadLottieData('gift-unlock')]);
    expect(lottieDeps.importPlayer).toHaveBeenCalledTimes(1);
    expect(lottieDeps.fetchJson).toHaveBeenCalledTimes(1);
    expect(lottieDeps.fetchJson).toHaveBeenCalledWith('/lottie/gift-unlock.json');
  });

  it('forgets a failed load so the next play tries again', async () => {
    lottieDeps.importPlayer = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(fakePlayer);
    await expect(loadPlayer()).rejects.toThrow('offline');
    await expect(loadPlayer()).resolves.toBe(fakePlayer);
    expect(lottieDeps.importPlayer).toHaveBeenCalledTimes(2);
  });

  it('plays once, recoloured from the tokens, then destroys and removes the layer', async () => {
    const c = container();
    const p = playOnce({ container: c as unknown as HTMLElement, name: 'check-success', hpId: 'reward.preview.lottie-redeemed' });
    await vi.waitFor(() => expect(anims).toHaveLength(1));
    const layer = c.querySelector('.hp-lottie-layer')!;
    expect(layer.dataset.hpId).toBe('reward.preview.lottie-redeemed');
    expect(layer.getAttribute('aria-hidden')).toBe('true');
    expect(layer.querySelector('svg')!.getAttribute('data-hp-id')).toBe('reward.preview.lottie-redeemed-svg');
    expect(c.dataset.lottieState).toBe('playing');
    // #2fbf71 -> deep (color(srgb 0.1 0.2 0.15)), #ffffff -> accent (lime); none of the original colours is left
    const json = JSON.stringify(anims[0]!.data);
    expect(json).not.toMatch(/0\.184,0\.749/); // the original green
    const colours: string[] = [];
    JSON.parse(json, (k, v) => { if (k === 'c' && v?.a === 0) colours.push(hexOf(v.k)); return v; });
    expect(new Set(colours)).toEqual(new Set(['#1a3326', '#c6f135']));
    anims[0]!.listeners.complete!();
    await expect(p).resolves.toBe('played');
    expect(anims[0]!.destroyed).toBe(true);
    expect(c.children).toHaveLength(0);
    expect(c.dataset.lottieResult).toBe('played');
    expect(c.dataset.lottieState).toBeUndefined();
  });

  it('does not touch the original file data (each play recolours a copy)', async () => {
    const before = JSON.stringify(await loadLottieData('stamp-press'));
    const c = container();
    const p = playOnce({ container: c as unknown as HTMLElement, name: 'stamp-press', hpId: 'customer-card.lottie.stamp' });
    await vi.waitFor(() => expect(anims).toHaveLength(1));
    anims[0]!.listeners.complete!();
    await p;
    expect(JSON.stringify(await loadLottieData('stamp-press'))).toBe(before);
  });

  it('under reduced motion fetches and draws nothing', async () => {
    lottieDeps.reducedMotion = () => true;
    const c = container();
    await expect(playOnce({ container: c as unknown as HTMLElement, name: 'gift-unlock', hpId: 'customer-card.lottie.reward' })).resolves.toBe('reduced-motion');
    expect(lottieDeps.importPlayer).not.toHaveBeenCalled();
    expect(lottieDeps.fetchJson).not.toHaveBeenCalled();
    expect(c.children).toHaveLength(0);
  });

  it('resolves "failed" (never throws) when the file is missing, and leaves nothing behind', async () => {
    lottieDeps.fetchJson = vi.fn(async () => { throw new Error('lottie 404'); });
    const c = container();
    await expect(playOnce({ container: c as unknown as HTMLElement, name: 'gift-unlock', hpId: 'customer-card.lottie.reward' })).resolves.toBe('failed');
    expect(c.children).toHaveLength(0);
  });

  it('stops at the hard time limit if the animation never completes', async () => {
    const c = container();
    const p = playOnce({ container: c as unknown as HTMLElement, name: 'confetti-burst', hpId: 'customer-card.lottie.reward', maxMs: 150 });
    await vi.waitFor(() => expect(anims).toHaveLength(1));
    await expect(p).resolves.toBe('timeout');
    expect(anims[0]!.destroyed).toBe(true);
    expect(c.children).toHaveLength(0);
  });

  it('aborts cleanly when the page moves on', async () => {
    const ac = new AbortController();
    const c = container();
    const p = playOnce({ container: c as unknown as HTMLElement, name: 'gift-unlock', hpId: 'customer-card.lottie.reward', signal: ac.signal });
    await vi.waitFor(() => expect(anims).toHaveLength(1));
    ac.abort();
    await expect(p).resolves.toBe('aborted');
    expect(c.children).toHaveLength(0);
  });
});

describe('lottie assets and manifest', () => {
  it('every file is small, short, has no expressions or raster images, and every listed colour exists in it', () => {
    for (const n of Object.keys(LOTTIE) as LottieName[]) {
      const text = readFileSync(`public${LOTTIE[n].url}`, 'utf8');
      const a = JSON.parse(text);
      expect(text.length, n).toBeLessThanOrEqual(60 * 1024);
      expect((a.op - a.ip) / a.fr, n).toBeLessThanOrEqual(2.01);
      expect(Math.abs(((a.op - a.ip) / a.fr) * 1000 - LOTTIE[n].ms), n).toBeLessThan(20);
      expect(text, n).not.toMatch(/"x":"/);
      expect((a.assets ?? []).filter((x: { p?: string; layers?: unknown }) => x.p && !x.layers), n).toHaveLength(0);
      const found = new Set<string>();
      JSON.parse(text, (k, v) => { if (k === 'c' && v?.a === 0 && Array.isArray(v.k)) found.add(hexOf(v.k)); return v; });
      for (const hex of Object.keys(LOTTIE[n].colours)) expect(found.has(hex), `${n} ${hex}`).toBe(true);
      // every colour in the file is mapped to a token (fully recoloured, nothing left in the creator's palette)
      for (const hex of found) expect(LOTTIE[n].colours[hex], `${n} unmapped ${hex}`).toBeTruthy();
    }
  });

  it('recolour maps only listed colours and keeps alpha', () => {
    const src = { layers: [{ shapes: [{ ty: 'fl', c: { a: 0, k: [1, 0, 0, 0.5] } }, { ty: 'st', c: { a: 0, k: [0, 0, 1, 1] } }] }] };
    const out = recolour(src, { '#ff0000': 'accent' }, { accent: [0, 255, 0] });
    expect(out.layers[0]!.shapes[0]!.c.k).toEqual([0, 1, 0, 0.5]);
    expect(out.layers[0]!.shapes[1]!.c.k).toEqual([0, 0, 1, 1]);
    expect(src.layers[0]!.shapes[0]!.c.k).toEqual([1, 0, 0, 0.5]);
  });

  it('parses the colour forms browsers compute', () => {
    expect(parseComputedColour('rgb(198, 241, 53)')).toEqual([198, 241, 53]);
    expect(parseComputedColour('rgba(1, 2, 3, 0.5)')).toEqual([1, 2, 3]);
    expect(parseComputedColour('color(srgb 1 0.5 0)')).toEqual([255, 128, 0]);
    expect(parseComputedColour('nonsense')).toBeNull();
  });

  it('follows the shop effect choice; Quiet plays nothing', () => {
    expect(lottieFor('stamp', 'confetti')).toEqual(['stamp-press']);
    expect(lottieFor('ready', 'confetti')).toEqual(['gift-unlock']);
    expect(lottieFor('ready', 'stamp_rain')).toEqual(['gift-unlock']);
    expect(lottieFor('ready', 'foil')).toEqual(['stamp-press']);
    expect(lottieFor('ready', 'finale')).toEqual(['gift-unlock', 'confetti-burst']);
    expect(lottieFor('redeemed', 'burst')).toEqual(['check-success']);
    for (const m of ['stamp', 'ready', 'redeemed'] as const) expect(lottieFor(m, 'quiet')).toEqual([]);
    expect(lottieFor('stamp', null)).toEqual(['stamp-press']);
  });
});
