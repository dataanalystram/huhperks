/**
 * <LottieMoment>: an empty, aria-hidden, pointer-events:none host that plays the given animations once each time
 * `play` changes to a new non-zero number, then removes them (src/web/lib/lottie.ts). Under prefers-reduced-motion it
 * stays empty. The player and files load only on the first play (or on idle with `prefetch`).
 */
import { useEffect, useRef, type CSSProperties } from 'react';
import './lottie.css';
import { playAll, prefetchLottie } from '../lib/lottie';
import type { LottieName } from '../lib/lottie-manifest';

export function LottieMoment({ names, play, hpId, className, style, prefetch, onDone }: { names: LottieName[]; play: number; hpId: string; className?: string; style?: CSSProperties; prefetch?: boolean; onDone?: () => void }) {
  const ref = useRef<HTMLSpanElement>(null);
  const done = useRef(onDone);
  done.current = onDone;
  const key = names.join(',');
  useEffect(() => {
    if (prefetch && names.length) prefetchLottie(names);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefetch, key]);
  useEffect(() => {
    const el = ref.current;
    if (!play || !el || !names.length) return;
    const ac = new AbortController();
    void playAll(el, names, hpId, ac.signal).then(() => { if (!ac.signal.aborted) done.current?.(); });
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [play, key, hpId]);
  return <span ref={ref} className={`hp-lottie${className ? ` ${className}` : ''}`} aria-hidden="true" data-hp-id={hpId} style={style} />;
}
