/**
 * "When it's full": the effect gallery (card spec §2.5, §2.10). The 21 Reward Studio canvas effects, in the studio's
 * own groups (EFFECT_GROUPS: Popular, Elegant, Party, Luxury, Seasonal, Minimal). Each group is a radiogroup with a
 * roving tab stop: arrow keys move, Enter picks, Space plays the effect on the phone without picking it. Hovering or
 * focusing a tile for 300 ms plays it on the phone too, and the tile plays a small canvas in its own poster, mounted
 * only while it plays AND the tile is on screen (IntersectionObserver), never under reduced motion, and destroyed when
 * it ends.
 */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { CelebrationLayer } from '../../../../premium/CelebrationLayer';
import { EFFECT_GROUPS, EFFECT_LABELS, type StudioEffect } from '../../../../../shared/studio';

const STUDIO_ICONS: Record<StudioEffect, string> = {
  fireworks: 'M12 2v5m0 10v5M2 12h5m10 0h5M5 5l3 3m8 8 3 3M5 19l3-3m8-8 3-3',
  confetti: 'm3 20 4-10 7 7-11 3Zm9-12 2-3m3 6 3-2m-3 6 3 1M18 4a1 1 0 1 0 0 2 1 1 0 0 0 0-2',
  'gold-rain': 'M6 3v4M12 6v4M18 2v4M8 12v4M15 13v4M5 18v3M11 19v3M18 17v4',
  streamers: 'M3 21c4-6 2-10 6-12s4-6 8-6M7 21c3-4 6-5 8-9s4-5 6-5',
  'magic-stars': 'M11 3c0 5-2 7-7 7 5 0 7 2 7 7 0-5 2-7 7-7-5 0-7-2-7-7Zm8 12v6m-3-3h6',
  balloons: 'M9 3a5 6 0 1 1 0 12A5 6 0 1 1 9 3Zm0 12v6M16 6a3.5 4 0 1 1 0 8 3.5 4 0 1 1 0-8Zm0 8c0 3-2 4-2 7',
  petals: 'M12 3c3 3 3 6 0 9-3-3-3-6 0-9Zm0 9c3-1 6 0 8 3-3 2-6 1-8-3Zm0 0c-3-1-6 0-8 3 3 2 6 1 8-3Z',
  'shooting-stars': 'M20 4 9 15M17 3l-5 5M21 9l-5 5M8 16l-1 4-1-4-4-1 4-1 1-4 1 4 4 1Z',
  hearts: 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10Z',
  bubbles: 'M4 14a5 5 0 1 0 10 0 5 5 0 1 0-10 0ZM14 6a3 3 0 1 0 6 0 3 3 0 1 0-6 0ZM16 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0Z',
  coins: 'M5 8a7 3 0 1 0 14 0A7 3 0 1 0 5 8Zm0 0v8c0 1.7 3.1 3 7 3s7-1.3 7-3V8M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3',
  butterflies: 'M12 7v12M12 10C9 4 3 4 4 9s5 4 8 3m0-2c3-6 9-6 8-1s-5 4-8 3m0 0c-3 1-6 3-5 6s4 0 5-3m0 0c3 1 6 3 5 6s-4 0-5-3',
  aurora: 'M2 14c4-6 7 2 10-3s6-4 10 0M2 18c4-5 7 1 10-3s6-3 10 0M2 10c4-5 7 1 10-3s6-3 10 0',
  'light-burst': 'm12 2 2.4 6.4L21 6l-3.1 6 4.1 5-6.7.1L12 22l-3.3-4.9L2 17l4.1-5L3 6l6.6 2.4L12 2Z',
  snow: 'M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4l3 2 3-2M9 20l3-2 3 2',
  shamrocks: 'M12 12c-3-4-7-1-4 2 2 2 4 0 4-2Zm0 0c3-4 7-1 4 2-2 2-4 0-4-2Zm0 0c-4 0-5-6 0-6s4 6 0 6Zm0 0v9',
  pumpkins: 'M12 7c-6 0-8 3-8 7s3 6 8 6 8-2 8-6-2-7-8-7Zm0 0V4m0 3c-2 2-2 11 0 13m0-13c2 2 2 11 0 13',
  ghosts: 'M6 20V10a6 6 0 0 1 12 0v10l-2-2-2 2-2-2-2 2-2-2-2 2ZM10 10h.01M14 10h.01',
  ripple: 'M10 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M6 12a6 6 0 1 0 12 0 6 6 0 1 0-12 0M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0',
  stamp: 'M8 16h8l2 3H6l2-3Zm1-3v-2l1-2V6a2 2 0 0 1 4 0v3l1 2v2m-9 9h12',
  grand: 'M12 2v4M4.9 4.9l2.8 2.8M2 12h4M19.1 4.9l-2.8 2.8M22 12h-4M8 22l2-8h4l2 8M9 18h6',
};
export const studioIcon = (e: StudioEffect) => STUDIO_ICONS[e];

const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function useOnScreen<T extends Element>() {
  const ref = useRef<T>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setOn(true); return; }
    const io = new IntersectionObserver((es) => setOn(es.some((e) => e.isIntersecting)), { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, on] as const;
}

interface TileProps {
  effect: StudioEffect;
  selected: boolean;
  tabStop: boolean;
  colours: string[];
  onPick: () => void;
  onPreview: (e: StudioEffect | null, now?: boolean) => void;
  onKey: (e: KeyboardEvent<HTMLButtonElement>) => void;
}

function Tile({ effect, selected, tabStop, colours, onPick, onPreview, onKey }: TileProps) {
  const [ref, visible] = useOnScreen<HTMLButtonElement>();
  const [play, setPlay] = useState(0);
  // the poster's own canvas: only while it plays and the tile is on screen; unmounted when done
  const playing = play > 0 && visible && !reduced();
  const start = () => { setPlay((n) => n + 1); onPreview(effect); };
  return (
    <button
      ref={ref}
      type="button"
      role="radio"
      aria-checked={selected}
      tabIndex={tabStop ? 0 : -1}
      className="rw-effect"
      data-effect={effect}
      data-hp-id={`reward.effect.studio-${effect}`}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') start(); }}
      onPointerLeave={(e) => { if (e.pointerType === 'mouse') onPreview(null); }}
      onFocus={() => onPreview(effect)}
      onBlur={() => onPreview(null)}
      onClick={() => { onPick(); setPlay((n) => n + 1); }}
      onKeyDown={onKey}
    >
      <span className="rw-effect__poster" aria-hidden="true">
        <svg className="rw-effect__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={STUDIO_ICONS[effect]} /></svg>
        {playing && <CelebrationLayer effect={effect} playKey={play} colours={colours} intensity="low" duration={2} maxParticles={60} zIndex={1} onDone={() => setPlay(0)} />}
      </span>
      <span className="rw-effect__name">{EFFECT_LABELS[effect]}</span>
    </button>
  );
}

interface GalleryProps {
  /** the picked effect, or null when the mode plays none */
  selected: StudioEffect | null;
  colours: string[];
  onPick: (e: StudioEffect) => void;
  /** hover/focus preview (debounced by the page), or Space: play now */
  onPreview: (e: StudioEffect | null, now?: boolean) => void;
}

export function EffectGallery({ selected, label, colours, onPick, onPreview }: GalleryProps & { label: string }) {
  const onKey = (effects: StudioEffect[], i: number) => (e: KeyboardEvent<HTMLButtonElement>) => {
    const group = e.currentTarget.parentElement;
    const move = (to: number) => { e.preventDefault(); (group?.children[(to + effects.length) % effects.length] as HTMLElement | undefined)?.focus(); };
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') move(i + 1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') move(i - 1);
    else if (e.key === 'Home') move(0);
    else if (e.key === 'End') move(effects.length - 1);
    else if (e.key === ' ') { e.preventDefault(); onPreview(effects[i]!, true); }
  };
  return (
    <div className="rw-gallery">
      <h3 className="rw-gallery__intro">{label}</h3>
      {renderGroups(EFFECT_GROUPS.filter((g) => g.id === 'popular'))}
      <details className="rw-disclosure rw-all-effects">
        <summary>Browse all effects</summary>
        <div className="rw-categories">{renderGroups(EFFECT_GROUPS.filter((g) => g.id !== 'popular'))}</div>
      </details>
    </div>
  );

  function renderGroups(groups: typeof EFFECT_GROUPS) {
    return groups.map((g) => {
        const stop = Math.max(0, g.effects.indexOf(selected as StudioEffect));
        const group = (
          <section key={g.id} className="rw-gallery__group" aria-labelledby={`rw-g-${g.id}`} data-group={g.id}>
            <h3 id={`rw-g-${g.id}`} className="rw-gallery__label">{g.label}</h3>
            <div className="rw-gallery__row" role="radiogroup" aria-labelledby={`rw-g-${g.id}`}>
              {g.effects.map((fx, i) => (
                <Tile key={fx} effect={fx} selected={fx === selected} tabStop={i === stop} colours={colours} onPick={() => onPick(fx)} onPreview={onPreview} onKey={onKey(g.effects, i)} />
              ))}
            </div>
          </section>
        );
        return g.id === 'popular' ? group : <details key={g.id} className="rw-disclosure rw-category" name="reward-effect-category">
          <summary>{g.label}{g.effects.includes(selected as StudioEffect) && <small>{EFFECT_LABELS[selected!]}</small>}</summary>{group}
        </details>;
    });
  }
}
