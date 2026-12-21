/** Primitives for the v2 app: icons, controls, inline status, confirm dialog, data hooks. */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { A } from '../lib/router';
import { api, ApiFailure } from '../lib/api';
import './settings-range.css';

// ------------------------------------------------------------------ icons (24px, stroke)
const P: Record<string, string> = {
  today: 'M4 11 12 4l8 7v9h-5v-6H9v6H4z',
  home: 'M4 11 12 4l8 7v9h-5v-6H9v6H4z',
  customers: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 10c0-4 3-6 7-6s7 2 7 6M17 11a3 3 0 1 0 0-6M22 21c0-3-2-5-5-5.5',
  messages: 'M4 5h16v11H8l-4 4z',
  card: 'M3 6h18v12H3zM3 10h18',
  shop: 'M4 9h16l-1-5H5zM5 9v11h14V9M9 20v-6h6v6',
  scan: 'M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M7 12h10',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  close: 'M6 6l12 12M18 6 6 18',
  plus: 'M12 5v14M5 12h14',
  check: 'M5 12l5 5 9-10',
  gift: 'M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7C8 7 7 3 9 3s3 4 3 4ZM12 7c4 0 5-4 3-4s-3 4-3 4Z',
  print: 'M7 9V4h10v5M6 18H4v-7h16v7h-2M7 14h10v6H7z',
  share: 'M12 3v12M7 8l5-5 5 5M5 14v6h14v-6',
  play: 'M8 5v14l11-7z',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  phone: 'M8 3h8v18H8zM11 18h2',
  friend: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 10c0-4 3-6 7-6M19 14v6M16 17h6',
  pin: 'M12 21s7-6 7-12a7 7 0 0 0-14 0c0 6 7 12 7 12Zm0-9a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  star: 'M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.6 6.7 19.4l1.2-6L3.4 9.3l6-.7z',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9c0-4 3-6 7-6s7 2 7 6',
  bolt: 'M13 2 4 14h7l-1 8 10-13h-7z',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  wheel: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 0v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4',
};
export function Icon({ name, size = 20, label }: { name: keyof typeof P | string; size?: number; label?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <path d={P[name] ?? P.star} />
    </svg>
  );
}

/** Scalloped coin with a symbol: the decorative stamp seal that bleeds off hero tiles. */
export function Coin({ symbol, className = 'k-coin' }: { symbol?: ReactNode; className?: string }) {
  const pts = Array.from({ length: 24 }, (_, i) => {
    const a = (i / 24) * Math.PI * 2;
    const r = i % 2 ? 92 : 100;
    return `${100 + r * Math.cos(a)},${100 + r * Math.sin(a)}`;
  }).join(' ');
  return (
    <svg className={className} viewBox="0 0 200 200" aria-hidden="true">
      <polygon points={pts} fill="currentColor" />
      <circle cx="100" cy="100" r="72" fill="none" stroke="rgba(0,0,0,.25)" strokeWidth="3" strokeDasharray="6 7" />
      <g transform="translate(64 64) scale(3)" fill="none" stroke="#111" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">{symbol}</g>
    </svg>
  );
}

// ------------------------------------------------------------------ controls
export function Switch({ checked, onChange, label, sub, id, shown, hpId }: { checked: boolean; onChange: (v: boolean) => void; label: string; sub?: string; id?: string; shown?: string; hpId?: string }) {
  return (
    <span className="k-switchrow">
      <span>
        <strong id={id ? `${id}-l` : undefined}>{shown ?? label}</strong>
        {sub && <span className="k-help">{sub}</span>}
      </span>
      <button type="button" role="switch" aria-checked={checked} aria-label={label} className="k-switch" onClick={() => onChange(!checked)} {...(hpId ? { 'data-hp-id': hpId } : {})} />
    </span>
  );
}

export function Stepper({ value, onChange, min, max, step = 1, label, unit, hpId }: { value: number; onChange: (n: number) => void; min: number; max: number; step?: number; label: string; unit?: (n: number) => string; hpId?: string }) {
  return (
    <span className="k-stepper" role="group" aria-label={label} {...(hpId ? { 'data-hp-id': hpId } : {})}>
      <button type="button" aria-label={`Fewer: ${label}`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>
        −
      </button>
      <output aria-live="polite">{unit ? unit(value) : value}</output>
      <button type="button" aria-label={`More: ${label}`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>
        +
      </button>
    </span>
  );
}

const MAX_TICKS = 11;

type SliderProps = {
  value: number; onChange: (n: number) => void; min: number; max: number; step?: number;
  label: string; ticks?: readonly number[]; id?: string; valueText?: string;
};

export function Slider({ value, onChange, min, max, step = 1, label, ticks, id, valueText }: SliderProps) {
  const drag = useRef<{ id: number; left: number; travel: number; rtl: boolean; offset: number; startX: number; waitingForTouch: boolean; initial: number; last: number } | null>(null);
  const move = (e: PointerEvent<HTMLInputElement>) => {
    const active = drag.current;
    if (!active || active.id !== e.pointerId) return;
    if (active.waitingForTouch && e.type === 'pointermove' && Math.abs(e.clientX - active.startX) < 5) return;
    active.waitingForTouch = false;
    const fraction = Math.max(0, Math.min(1, (e.clientX - active.left - active.offset) / active.travel));
    const steps = Math.round(((active.rtl ? 1 - fraction : fraction) * (max - min)) / step);
    // Keep fractional steps stable without carrying binary floating-point noise into a saved setting.
    const next = Math.min(max, Number((min + steps * step).toPrecision(12)));
    if (next !== active.last) {
      active.last = next;
      onChange(next);
    }
  };
  const start = (e: PointerEvent<HTMLInputElement>) => {
    if (!e.isPrimary || e.button !== 0 || max <= min) return;
    const input = e.currentTarget;
    const bounds = input.getBoundingClientRect();
    const style = getComputedStyle(input);
    const radius = (parseFloat(style.getPropertyValue('--hp-range-thumb')) || 28) / 2;
    const left = bounds.left + radius;
    const travel = Math.max(1, bounds.width - 2 * radius);
    const rtl = style.direction === 'rtl';
    const progress = (value - min) / (max - min);
    const distance = e.clientX - (left + (rtl ? 1 - progress : progress) * travel);
    // Take ownership of the gesture: in the desktop editor the browser's native drag
    // can stop when the live preview reflows. Keep the native input for keyboard/AT.
    e.preventDefault();
    input.focus({ preventScroll: true });
    input.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, left, travel, rtl, offset: Math.abs(distance) <= radius ? distance : 0,
      startX: e.clientX, waitingForTouch: e.pointerType === 'touch', initial: value, last: value };
    // A finger can start a vertical scroll here. Don't edit on touch until
    // there's horizontal movement or the user completes a tap.
    if (!drag.current.waitingForTouch) move(e);
  };
  const finish = (e: PointerEvent<HTMLInputElement>) => {
    const active = drag.current;
    if (!active || active.id !== e.pointerId) return;
    if (e.type === 'pointerup') {
      move(e);
      if (active.last !== active.initial) e.currentTarget.dispatchEvent(new Event('change', { bubbles: true }));
    }
    drag.current = null;
  };
  const count = Math.floor((max - min) / step) + 1;
  const compact = !ticks && count > MAX_TICKS;
  const marks = [...new Set(compact ? [min, value, max] : (ticks ?? Array.from({ length: count }, (_, i) => min + i * step)))];
  const percent = (n: number) => (max === min ? 0 : Math.max(0, Math.min(1, (n - min) / (max - min)))) * 100 + '%';
  return (
    <span className="k-slider">
      <input type="range" min={min} max={max} step={step} value={value}
        aria-label={label} aria-valuetext={valueText} data-hp-id={id} data-hp-settings-range=""
        style={{ '--hp-settings-fill': percent(value) } as CSSProperties}
        onChange={(e) => onChange(e.currentTarget.valueAsNumber)}
        onPointerDown={start} onPointerMove={move}
        onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish} />
      <span className="k-ticks" aria-hidden="true" data-compact={compact || undefined}>
        {marks.map((n) => (
          <span key={n} data-on={n === value} style={{ '--hp-range-tick': percent(n) } as CSSProperties}>{n}</span>
        ))}
      </span>
    </span>
  );
}

export function Seg<T extends string>({ value, options, onChange, label, light }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string; light?: boolean }) {
  return (
    <span className={`k-seg${light ? ' k-seg--light' : ''}`} role="group" aria-label={label}>
      {options.map(([v, l]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>
          {l}
        </button>
      ))}
    </span>
  );
}

export function Options<T extends string>({ value, options, onChange, label, cols, navy }: { value: T | null; options: [T, string, string?][]; onChange: (v: T) => void; label: string; cols?: 2; navy?: boolean }) {
  return (
    <span className={`k-options${cols ? ' k-options--2' : ''}`} role="group" aria-label={label}>
      {options.map(([v, l, sub]) => (
        <button key={v} type="button" className={`k-option${navy ? ' k-option--navy' : ''}`} aria-pressed={v === value} onClick={() => onChange(v)}>
          {l}
          {sub && <small>{sub}</small>}
        </button>
      ))}
    </span>
  );
}

export function Field({ label, help, error, children }: { label: string; help?: ReactNode; error?: string | null; children: ReactNode }) {
  return (
    <label className="k-field">
      <span>{label}</span>
      {children}
      {help && <small className="k-help">{help}</small>}
      {error && <small className="k-err">{error}</small>}
    </label>
  );
}

/** Inline status line ("Saved.") that replaces toasts. */
export function Status({ text, error }: { text: string | null; error?: boolean }) {
  return (
    <span role="status" aria-live="polite" className={`k-status${error ? ' k-status--err' : ''}`}>
      {text ?? ''}
    </span>
  );
}

export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <A className="k-back" href={href}>
      <Icon name="back" size={18} /> {label}
    </A>
  );
}

export function Hero({ title, sub, back, navy, children, coin = true }: { title: string; sub?: ReactNode; back?: [string, string]; navy?: boolean; children?: ReactNode; coin?: boolean }) {
  return (
    <header className={`k-hero${navy ? ' k-hero--navy' : ''}`}>
      {back && <BackLink href={back[0]} label={back[1]} />}
      <h1>{title}</h1>
      {sub && <p>{sub}</p>}
      {children}
      {coin && <Coin />}
    </header>
  );
}

/** Styled confirm dialog (native <dialog>, focus-trapped by the browser). */
export function useConfirm() {
  const [state, setState] = useState<{ title: string; body: string; action: string; resolve: (v: boolean) => void } | null>(null);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (state && ref.current && !ref.current.open) ref.current.showModal();
  }, [state]);
  const ask = useCallback((title: string, body: string, action: string) => new Promise<boolean>((resolve) => setState({ title, body, action, resolve })), []);
  const close = (v: boolean) => {
    ref.current?.close();
    state?.resolve(v);
    setState(null);
  };
  const node = state ? (
    <dialog ref={ref} className="k-dialog" aria-labelledby="k-confirm-title" onCancel={(e) => { e.preventDefault(); close(false); }}>
      <div className="k-dialog-in">
        <h2 id="k-confirm-title">{state.title}</h2>
        <p>{state.body}</p>
        <div className="k-actions" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="k-btn" onClick={() => close(false)} autoFocus>
            Cancel
          </button>
          <button type="button" className="k-btn k-btn--danger" onClick={() => close(true)}>
            {state.action}
          </button>
        </div>
      </div>
    </dialog>
  ) : null;
  return { ask, node };
}

// ------------------------------------------------------------------ data
export function useApi<T>(path: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(path));
  const load = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try {
      setData(await api<T>('GET', path));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, ...deps]);
  useEffect(() => {
    void load();
  }, [load]);
  return { data, error, loading, reload: load, setData };
}

/** Run a save and show "Saved." style inline feedback. */
export function useSaver() {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);
  const run = useCallback(async (fn: () => Promise<unknown>, ok: string | ((result: unknown) => string)) => {
    setBusy(true);
    setStatus(null);
    try {
      const result = await fn();
      setStatus({ text: typeof ok === 'function' ? ok(result) : ok });
      return true;
    } catch (e) {
      const f = e as ApiFailure;
      setStatus({ text: f.status === 401 ? 'Sign in again to continue.' : f.fields?.length ? `${f.message}: ${f.fields.map((x) => x.message).join(', ')}` : f.message, error: true });
      return false;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, status, setStatus, run };
}

// ------------------------------------------------------------------ formatting
export function ago(ms: number | null | undefined, now = Date.now()): string {
  if (!ms) return 'never';
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  const d = Math.round(s / 86400);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}
export function lastSeen(ms: number | null | undefined): string {
  if (!ms) return 'not yet';
  const d = Math.floor((Date.now() - ms) / 86400000);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
}
export const initials = (s: string | null | undefined) => (s || '?').trim().split(/\s+/).slice(0, 2).map((x) => x[0]!.toUpperCase()).join('') || '?';
/** Money in the shop's own currency (from Shop details), whole units. */
export const money = (cents: number, currency: string) => {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 0 }).format(Math.round(cents / 100));
  } catch {
    return `${Math.round(cents / 100)} ${currency}`;
  }
};
export const euros = (cents: number) => money(cents, 'EUR');
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const customerName = (name: string | null | undefined, code: string) => name || `Card ${code.slice(-4)}`;
