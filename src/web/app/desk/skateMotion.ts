/**
 * Today's counter print motion (prototype desk.js runTodayBrandMotion / setupTodayBrandMotion): the figure skates
 * once when the tile scrolls into view; "Replay skate" repeats it; reduced motion and print show the still pose.
 */
import { hpSkateDraw, hpSkatePrepare, hpSkateTime, hpSkateMakeGif } from './skate.js';

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function prepareSkate(frame: HTMLElement): void {
  const svg = frame.querySelector('svg');
  if (svg && !svg.querySelector('.hp-skate-streak')) hpSkatePrepare(svg);
}

/** Plays the skate once. Returns a cancel function that puts the figure back at rest. */
export function playSkate(frame: HTMLElement): () => void {
  const svg = frame.querySelector('svg');
  const character = svg?.querySelector('.arc-character');
  const streak = svg?.querySelector('.hp-skate-streak');
  if (!svg || !character || !streak || reduced() || matchMedia('print').matches) return () => undefined;
  let raf = 0;
  const reset = () => { cancelAnimationFrame(raf); hpSkateDraw(character, streak, 0); frame.removeAttribute('data-skating'); };
  frame.dataset.skating = 'true';
  frame.dataset.skateRun = String((Number(frame.dataset.skateRun) || 0) + 1); // each play (and replay) counts: tests see a replay restart a skate already running
  const started = performance.now();
  const tick = (now: number) => {
    if (!frame.isConnected || reduced()) return reset();
    const t = Math.max(0, (now - started) / hpSkateTime);
    if (t >= 1) return reset();
    hpSkateDraw(character, streak, t);
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return reset;
}

/** Skate once when at least 28% of the frame is on screen (prototype threshold). */
export function skateWhenSeen(frame: HTMLElement, onStart: (cancel: () => void) => void): () => void {
  prepareSkate(frame);
  if (reduced()) return () => undefined;
  if (typeof IntersectionObserver === 'undefined') { onStart(playSkate(frame)); return () => undefined; }
  const io = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) { io.disconnect(); onStart(playSkate(frame)); }
  }, { threshold: 0.28 });
  io.observe(frame);
  return () => io.disconnect();
}

export async function skateGif(frame: HTMLElement, stillThere: () => boolean): Promise<Blob> {
  const svg = frame.querySelector('svg');
  if (!svg) throw new Error('No artwork');
  return hpSkateMakeGif(svg, stillThere);
}
