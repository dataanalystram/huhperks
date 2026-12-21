/**
 * Reward Studio: swipe to use a reward. Pointer tracking with progressive fill, resistance near the end, snap-back,
 * a short guidance nudge (three times, then still; none under reduced motion), optional haptics at the commit point,
 * loading and error states, and duplicate-submit prevention (a ref guard plus the busy flag).
 * Keyboard and screen readers: the knob is a real button (Enter or Space uses the reward) and "Use without swiping"
 * is a two-step button alternative.
 */
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';

const COMMIT = 0.9;
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
function buzz(on: boolean, ms: number | number[]) {
  if (!on || reduced()) return;
  try { if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(ms); } catch { /* unsupported */ }
}

export interface SwipeProps {
  label: string;
  /** fuller accessible name when the visible label is shortened */
  a11yLabel?: string;
  busy?: boolean;
  error?: string | null;
  haptics?: boolean;
  colours: { track: string; fill: string; knob: string; knobInk: string; text: string };
  onComplete: () => void | Promise<unknown>;
  hpId?: string;
  analytics?: string;
  /** the no-swipe route's words (a spin card: "Spin without swiping" / "Spin now") */
  alt?: { open: string; yes: string };
}

export function Swipe(p: SwipeProps) {
  const track = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLButtonElement>(null);
  const fired = useRef(false);
  const drag = useRef<{ id: number; x0: number; travel: number; armed: boolean } | null>(null);
  const [v, setV] = useState(0); // 0..1 shown progress
  const [dragging, setDragging] = useState(false);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => { if (!p.busy) { fired.current = false; setV(0); } }, [p.busy, p.error]);

  const finish = () => {
    if (fired.current || p.busy) return;
    fired.current = true;
    setV(1);
    buzz(!!p.haptics, [12, 30, 12]);
    void Promise.resolve(p.onComplete()).catch(() => undefined);
  };
  const down = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (p.busy || fired.current || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const t = track.current!.getBoundingClientRect();
    const k = e.currentTarget.getBoundingClientRect();
    drag.current = { id: e.pointerId, x0: e.clientX, travel: Math.max(1, t.width - k.width - 8), armed: false };
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
  };
  const move = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const raw = Math.max(0, (e.clientX - d.x0) / d.travel);
    // resistance: the knob follows the finger, then slows past 80 % so the commit feels deliberate
    const shown = raw <= 0.8 ? raw : Math.min(1, 0.8 + (raw - 0.8) * 0.55);
    if (!d.armed && shown >= COMMIT) { d.armed = true; buzz(!!p.haptics, 8); }
    if (d.armed && shown < COMMIT) d.armed = false;
    setV(shown);
  };
  const up = (commit: boolean) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    setDragging(false);
    if (commit && d.armed) finish();
    else setV(0); // snap back (CSS transition)
  };
  const key = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); finish(); }
    if (e.key === 'ArrowRight') { e.preventDefault(); setV((x) => { const n = Math.min(1, x + 0.25); if (n >= 1) finish(); return n; }); }
    if (e.key === 'ArrowLeft' || e.key === 'Escape') { e.preventDefault(); setV(0); }
  };
  const style = {
    ['--sw-track' as string]: p.colours.track, ['--sw-fill' as string]: p.colours.fill, ['--sw-knob' as string]: p.colours.knob,
    ['--sw-knob-ink' as string]: p.colours.knobInk, ['--sw-text' as string]: p.colours.text, ['--sw-v' as string]: String(v),
  } as CSSProperties;
  return (
    <div className="hp-sw-wrap" data-hp-layer="controls">
      <div ref={track} className="hp-sw" style={style} data-dragging={dragging || undefined} data-busy={p.busy || undefined} data-error={p.error ? true : undefined} data-testid="studio-swipe">
        <span className="hp-sw-fill" aria-hidden="true" />
        <span className="hp-sw-label" aria-hidden="true">{p.busy ? 'Checking with the shop…' : p.label}</span>
        <button
          ref={knob}
          type="button"
          className="hp-sw-knob"
          aria-label={`${p.a11yLabel ?? p.label}. Press Enter to use it now.`}
          aria-describedby={p.error ? 'hp-sw-err' : undefined}
          disabled={p.busy}
          data-hp-id={p.hpId}
          data-analytics={p.analytics}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up(true)}
          onPointerCancel={up(false)}
          onLostPointerCapture={up(false)}
          onKeyDown={key}
        >
          {p.busy ? <span className="hp-sw-spin" aria-hidden="true" /> : <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h13m-5-6 6 6-6 6" /></svg>}
        </button>
      </div>
      <p className="hp-sw-status" role="status" aria-live="polite">{p.busy ? 'Checking with the shop…' : ''}</p>
      {p.error && <p id="hp-sw-err" className="hp-sw-err" role="alert">{p.error} Nothing was used. Swipe again to retry.</p>}
      {!p.busy && (confirm ? (
        <span className="hp-sw-alt">
          <button type="button" className="hp-sw-alt-yes" onClick={finish} data-hp-id={p.hpId ? `${p.hpId}-alt-yes` : undefined} data-analytics={p.analytics ? `${p.analytics}.button` : undefined}>{p.alt?.yes ?? 'Use it now'}</button>
          <button type="button" className="hp-sw-alt-no" onClick={() => setConfirm(false)} data-hp-id={p.hpId ? `${p.hpId}-alt-no` : undefined}>Cancel</button>
        </span>
      ) : (
        <button type="button" className="hp-sw-alt-open" onClick={() => setConfirm(true)} data-hp-id={p.hpId ? `${p.hpId}-alt-open` : undefined}>{p.alt?.open ?? 'Use without swiping'}</button>
      ))}
    </div>
  );
}
