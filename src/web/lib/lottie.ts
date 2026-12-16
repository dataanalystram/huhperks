/**
 * Tiny lazy player for the celebration animations (lottie-manifest.ts).
 *
 *  - Nothing loads until an animation is about to play (or prefetchLottie() on idle): the player is its own chunk
 *    (lottie-web's `lottie_light` SVG build: no eval, no wasm, no workers, so the strict CSP stays as it is) and each
 *    animation is a same-origin JSON file under /lottie/.
 *  - prefers-reduced-motion: nothing is fetched or drawn at all.
 *  - It never throws and never blocks: playOnce() resolves with a result, and the drawing layer is aria-hidden,
 *    pointer-events: none, and removed (destroy + remove) when the play ends, fails, times out or is aborted.
 *  - Colours come from theme tokens: each original colour in the file is replaced by the value of the matching
 *    `--hp-lottie-<token>` CSS custom property on the element the animation plays in.
 */
import type { AnimationConfigWithData, AnimationItem } from 'lottie-web';
import { LOTTIE, LOTTIE_TOKENS, type LottieName, type LottieToken } from './lottie-manifest';

type Rgb = [number, number, number];
export interface LottiePlayer { loadAnimation(o: AnimationConfigWithData<'svg'>): AnimationItem }
export type PlayResult = 'played' | 'reduced-motion' | 'failed' | 'timeout' | 'aborted';

/** Seams for tests; the app uses the defaults. */
export const lottieDeps = {
  importPlayer: (): Promise<LottiePlayer> => import('lottie-web/build/player/lottie_light').then((m) => (m.default ?? m) as unknown as LottiePlayer),
  fetchJson: async (url: string): Promise<unknown> => {
    const r = await fetch(url, { credentials: 'same-origin' });
    if (!r.ok) throw new Error(`lottie ${r.status}`);
    return r.json();
  },
  reducedMotion: (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
  /** CSS colour (any syntax the browser knows, var() already resolved) -> rgb 0-255, or null */
  toRgb: (el: Element, css: string): Rgb | null => cssToRgb(el, css),
};

let player: Promise<LottiePlayer> | null = null;
const data = new Map<LottieName, Promise<unknown>>();

/** The player chunk, once. A failed load is forgotten so a later play can try again. */
export function loadPlayer(): Promise<LottiePlayer> {
  if (!player) {
    player = lottieDeps.importPlayer();
    player.catch(() => { player = null; });
  }
  return player;
}

/** One animation's JSON, once per name (a failure is forgotten, as above). */
export function loadLottieData(name: LottieName): Promise<unknown> {
  let p = data.get(name);
  if (!p) {
    p = lottieDeps.fetchJson(LOTTIE[name].url);
    data.set(name, p);
    p.catch(() => data.delete(name));
  }
  return p;
}

/** Warm the player and some files when the page is idle. No-op under reduced motion. */
export function prefetchLottie(names: LottieName[]): void {
  if (lottieDeps.reducedMotion() || typeof window === 'undefined') return;
  const go = () => { loadPlayer().catch(() => undefined); names.forEach((n) => loadLottieData(n).catch(() => undefined)); };
  const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  if (ric) ric(go, { timeout: 4000 });
  else setTimeout(go, 1200);
}

export const hexOf = (k: ArrayLike<number>) => '#' + [0, 1, 2].map((i) => Math.round(Math.min(1, Math.max(0, Number(k[i]) || 0)) * 255).toString(16).padStart(2, '0')).join('');

/**
 * A recoloured deep copy: every static fill/stroke colour listed in `map` takes the token's rgb from `rgb`. Colours not
 * in the map, or whose token has no value, are left as the creator made them. Pure (the input is not changed).
 */
export function recolour<T>(src: T, map: Record<string, LottieToken>, rgb: Partial<Record<LottieToken, Rgb>>): T {
  const copy = structuredClone(src);
  (function walk(o: unknown) {
    if (Array.isArray(o)) { o.forEach(walk); return; }
    if (!o || typeof o !== 'object') return;
    const n = o as { ty?: string; c?: { a?: number; k?: number[] } };
    if ((n.ty === 'fl' || n.ty === 'st') && n.c && n.c.a === 0 && Array.isArray(n.c.k)) {
      const t = map[hexOf(n.c.k)];
      const v = t ? rgb[t] : undefined;
      if (v) n.c.k = [v[0] / 255, v[1] / 255, v[2] / 255, n.c.k[3] ?? 1];
    }
    for (const v of Object.values(o)) walk(v);
  })(copy);
  return copy;
}

/** The token values on `el` (its own or inherited `--hp-lottie-*`), as rgb. */
export function tokenColours(el: Element): Partial<Record<LottieToken, Rgb>> {
  const cs = getComputedStyle(el);
  const out: Partial<Record<LottieToken, Rgb>> = {};
  for (const t of LOTTIE_TOKENS) {
    const raw = cs.getPropertyValue(`--hp-lottie-${t}`).trim();
    const rgb = raw ? lottieDeps.toRgb(el, raw) : null;
    if (rgb) out[t] = rgb;
  }
  return out;
}

/** Resolve any CSS colour (hex, rgb(), color-mix(), named) by letting the browser compute it on a hidden probe. */
function cssToRgb(el: Element, css: string): Rgb | null {
  const probe = document.createElement('i');
  probe.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;visibility:hidden';
  probe.style.color = css;
  if (!probe.style.color) return null;
  el.appendChild(probe);
  const c = getComputedStyle(probe).color;
  probe.remove();
  return parseComputedColour(c);
}

/** `rgb(1, 2, 3)`, `rgba(1, 2, 3, 0.5)` or `color(srgb 0.1 0.2 0.3)` -> [r, g, b] 0-255 */
export function parseComputedColour(c: string): Rgb | null {
  let m = c.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])].map((v) => Math.round(Math.min(255, Math.max(0, v)))) as Rgb;
  m = c.match(/^color\(srgb\s+([\d.e-]+)\s+([\d.e-]+)\s+([\d.e-]+)/);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])].map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255)) as Rgb;
  return null;
}

export interface PlayOptions {
  /** the element to draw in (gets one child layer while playing) */
  container: HTMLElement;
  name: LottieName;
  /** data-hp-id for the drawing layer (page.section.element) */
  hpId: string;
  signal?: AbortSignal;
  /** hard stop; default: the animation's length + 1.2 s (covers slow first loads) */
  maxMs?: number;
}

/**
 * Play one animation once inside `container`, then remove it. Resolves (never rejects) with what happened. The
 * container gets data-lottie-state=playing while the layer is on screen, and data-lottie-result afterwards.
 */
export function playOnce(o: PlayOptions): Promise<PlayResult> {
  const { container, name } = o;
  const done = (r: PlayResult) => { container.dataset.lottieResult = r; if (!container.querySelector('.hp-lottie-layer')) delete container.dataset.lottieState; return r; };
  if (lottieDeps.reducedMotion()) return Promise.resolve(done('reduced-motion'));
  if (o.signal?.aborted) return Promise.resolve(done('aborted'));
  return new Promise<PlayResult>((resolve) => {
    const layer = document.createElement('span');
    layer.className = 'hp-lottie-layer';
    layer.setAttribute('aria-hidden', 'true');
    layer.dataset.hpId = o.hpId;
    layer.dataset.lottie = name;
    let anim: AnimationItem | null = null;
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (r: PlayResult) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      o.signal?.removeEventListener('abort', onAbort);
      try { anim?.destroy(); } catch { /* already gone */ }
      layer.remove();
      resolve(done(r));
    };
    const onAbort = () => finish('aborted');
    o.signal?.addEventListener('abort', onAbort);
    timer = setTimeout(() => finish('timeout'), o.maxMs ?? LOTTIE[name].ms + 1200);
    Promise.all([loadPlayer(), loadLottieData(name)])
      .then(([lottie, json]) => {
        if (settled) return;
        if (!container.isConnected) { finish('aborted'); return; }
        container.appendChild(layer);
        const animationData = recolour(json, LOTTIE[name].colours, tokenColours(container));
        anim = lottie.loadAnimation({ container: layer, renderer: 'svg', loop: false, autoplay: true, animationData, rendererSettings: { preserveAspectRatio: 'xMidYMid meet', progressiveLoad: false } });
        layer.querySelector('svg')?.setAttribute('data-hp-id', `${o.hpId}-svg`);
        container.dataset.lottieState = 'playing';
        anim.addEventListener('complete', () => finish('played'));
        anim.addEventListener('data_failed', () => finish('failed'));
      })
      .catch(() => finish('failed'));
  });
}

/** Play several animations at once in the same container; resolves when all are gone. */
export async function playAll(container: HTMLElement, names: LottieName[], hpIdBase: string, signal?: AbortSignal): Promise<PlayResult[]> {
  return Promise.all(names.map((name) => playOnce({ container, name, hpId: `${hpIdBase}-${name}`, signal })));
}

/** Tests only: forget the cached player and files. */
export function _resetLottieForTests() {
  player = null;
  data.clear();
}
