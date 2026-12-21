/**
 * Reward Studio: React host for Ram's celebrations library (celebrations.mjs). One canvas per layer, pointer-events
 * none, aria-hidden; DPR capped at 2 and particles capped by the library; stops off-screen, in hidden tabs and under
 * reduced motion. The engine is destroyed on unmount, replay (new playKey), close and style switch (effect change),
 * so no canvas or animation frame is left behind.
 */
import { useEffect, useRef, type CSSProperties } from 'react';
import { createCelebration, defaultParticleCap, type Effect } from './celebrations.mjs';
import type { Intensity, StudioEffect } from '../../shared/studio';

export interface CelebrationLayerProps {
  effect: StudioEffect | null;
  /** bump to replay; 0 = idle */
  playKey: number;
  colours?: string[];
  intensity?: Intensity;
  duration?: number;
  haptic?: boolean;
  /** fixed = full viewport (customer flow); absolute = fills the positioned parent (phone preview, thumbnails) */
  fixed?: boolean;
  maxParticles?: number;
  zIndex?: number;
  hpId?: string;
  onDone?: (status: string) => void;
}

export function CelebrationLayer(p: CelebrationLayerProps) {
  const host = useRef<HTMLSpanElement>(null);
  const done = useRef(p.onDone);
  done.current = p.onDone;
  const colourKey = (p.colours ?? []).join(',');
  useEffect(() => {
    const el = host.current;
    if (!el || !p.effect || !p.playKey) return;
    const engine = createCelebration(el, { zIndex: 1 });
    el.dataset.state = 'playing';
    let alive = true;
    void engine
      .play(p.effect as Effect, {
        colors: p.colours,
        intensity: p.intensity ?? 'medium',
        duration: p.duration ?? 4,
        haptic: !!p.haptic,
        maxParticles: p.maxParticles ?? defaultParticleCap(),
      })
      .then((r) => { if (alive) { el.dataset.state = 'idle'; done.current?.(r.status); } })
      .catch(() => { if (alive) el.dataset.state = 'idle'; });
    return () => { alive = false; engine.destroy(); el.dataset.state = 'idle'; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.effect, p.playKey, colourKey, p.intensity, p.duration, p.haptic, p.maxParticles]);
  const style: CSSProperties = { position: p.fixed ? 'fixed' : 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden', zIndex: p.zIndex ?? 3 };
  return <span ref={host} className="hp-celebration-layer" aria-hidden="true" data-effect={p.effect ?? 'none'} data-state="idle" data-hp-layer="particles" data-hp-id={p.hpId} style={style} />;
}
