import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { shiftDay } from '../../../shared/report';
import './offer-expiry.css';

const date = (day: string) => new Date(`${day}T12:00:00Z`);
const keyFor = (d: Date) => d.toISOString().slice(0, 10);
const full = new Intl.DateTimeFormat('en-IE', { dateStyle: 'full', timeZone: 'UTC' });
const monthName = new Intl.DateTimeFormat('en-IE', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function moveMonth(day: string, n: number): string {
  const d = date(day);
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1, 12));
  const count = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d.getUTCDate(), count));
  return keyFor(target);
}

export function OfferExpiry({ value, min, onChange }: { value: string; min: string; onChange: (day: string) => void }) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const focusDay = useRef(false);
  const [active, setActive] = useState<string | null>(null);
  const current = active ?? min;
  const month = `${current.slice(0, 7)}-01`;
  const start = (date(month).getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(date(month).getUTCFullYear(), date(month).getUTCMonth() + 1, 0)).getUTCDate();

  useLayoutEffect(() => {
    if (active && focusDay.current) {
      focusDay.current = false;
      panel.current?.querySelector<HTMLButtonElement>('button[data-active="true"]')?.focus({ preventScroll: true });
    }
  }, [active]);

  const open = () => {
    focusDay.current = true;
    setActive(value && value >= min ? value : min);
  };
  const close = () => {
    setActive(null);
    trigger.current?.focus();
  };
  const pick = (d: string) => {
    if (d >= min) {
      onChange(d);
      close();
    }
  };
  function arrow(e: KeyboardEvent<HTMLButtonElement>, day: string) {
    const weekday = (date(day).getUTCDay() + 6) % 7;
    const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -weekday, End: 6 - weekday };
    const delta = steps[e.key];
    const page = e.key === 'PageUp' ? -1 : e.key === 'PageDown' ? 1 : 0;
    if (delta === undefined && page === 0) return;
    e.preventDefault();
    const next = delta !== undefined ? shiftDay(day, delta) : moveMonth(day, page * (e.shiftKey ? 12 : 1));
    const valid = next >= min ? next : min;
    if (active === valid) return;
    focusDay.current = true;
    setActive(valid);
  }
  return <div className="hp-offer-expiry">
    <label htmlFor="hp-offer-date">Last day of offer</label>
    <div className="hp-offer-date-field hp-offer-cal-field">
      <input id="hp-offer-date" type="date" value={value} min={min} required onChange={(e) => onChange(e.target.value)} />
      <button ref={trigger} className="hp-offer-cal-toggle" type="button" aria-expanded={active !== null} aria-haspopup="dialog" aria-controls={id} onClick={() => active ? close() : open()}>Calendar</button>
    </div>
    {active && <div ref={panel} id={id} className="hp-offer-cal" role="dialog" aria-label="Offer expiry calendar" onKeyDown={(e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    }} onBlur={(e) => {
      if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget) && e.relatedTarget !== trigger.current) setActive(null);
    }}>
      <div className="hp-offer-cal-head">
        <button type="button" aria-label="Previous month" disabled={month <= `${min.slice(0, 7)}-01`} onClick={() => {
          const prev = moveMonth(current, -1);
          setActive(prev < min ? min : prev);
        }}>‹</button>
        <strong aria-live="polite">{monthName.format(date(month))}</strong>
        <button type="button" aria-label="Next month" onClick={() => setActive(moveMonth(current, 1))}>›</button>
      </div>
      <div role="grid" aria-label="Choose the last day of the offer">
        <div className="hp-offer-cal-week" role="row">{weekdays.map(d => <span key={d} role="columnheader">{d}</span>)}</div>
        {Array.from({ length: Math.ceil((start + days) / 7) }, (_, row) => <div key={row} role="row" className="hp-offer-cal-week">
          {weekdays.map((d, col) => {
            const n = row * 7 + col - start + 1;
            if (n < 1 || n > days) return <span key={d} role="gridcell" />;
            const day = shiftDay(month, n - 1);
            return <span key={d} role="gridcell" aria-selected={value === day}>
              <button type="button" aria-label={full.format(date(day))} aria-current={day === min ? 'date' : undefined}
                tabIndex={active === day ? 0 : -1} disabled={day < min} data-active={active === day}
                onKeyDown={(e) => arrow(e, day)} onClick={() => pick(day)}>{n}</button>
            </span>;
          })}
        </div>)}
      </div>
      <button className="hp-offer-cal-close" type="button" onClick={close}>Close calendar</button>
    </div>}
  </div>;
}
