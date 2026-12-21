import type { ReactNode } from 'react';
import type { ProgramKind } from '../../../shared/schemas/programs';

/** Purpose-built marks for the card mechanics, separate from a shop's chosen stamp art. */
const MARKS: Record<ProgramKind, ReactNode> = {
  stamps: <><circle cx="32" cy="32" r="20" strokeDasharray="4.3 5.2"/><path d="m23 32 6 6 13-13"/></>,
  challenge: <><rect x="12" y="15" width="40" height="37" rx="7"/><path d="M12 25h40M23 11v9m18-9v9"/><path d="m32 39 5 5 9-10"/><path d="M20 33h4m-4 9h4m6-9h3" opacity=".58"/></>,
  spin: <><circle cx="32" cy="35" r="18"/><path d="M32 17v18m0 0-15 10m15-10 15 10M32 16l-5-7h10l-5 7Z"/><circle cx="32" cy="35" r="2.2" fill="currentColor" stroke="none"/></>,
  points: <><path d="M30 11c0 11-7 18-17 19 10 1 17 8 17 19 2-11 8-18 18-19-10-1-16-8-18-19Z"/><path d="M49 10v12m-6-6h12M16 43v11m-5-5.5h10" opacity=".65"/></>,
  levels: <><path d="M13 44 31 54l20-10M13 34l18 10 20-10" opacity=".65"/><path d="m12 24 19-11 21 11-21 11-19-11Z"/><path d="M26 24h10"/></>,
  prepaid: <><rect x="11" y="17" width="42" height="31" rx="7"/><path d="M11 27h42M19 39h10m13-5v10m-5-5h10"/></>,
  membership: <><rect x="11" y="15" width="42" height="34" rx="7"/><circle cx="24" cy="27" r="4.6"/><path d="M17 41v-2a7 7 0 0 1 14 0v2m6-12h8m-8 9h6" /></>,
  visit_pack: <><rect x="11" y="12" width="34" height="38" rx="6"/><path d="M20 55h25a8 8 0 0 0 8-8V23" opacity=".65"/><path d="m19 24 3 3 6-7m-9 17 3 3 6-7m5-9h5m-5 13h5"/></>,
  coupon: <><path d="M12 17h40v9a6 6 0 0 0 0 12v9H12v-9a6 6 0 0 0 0-12v-9Z"/><path d="m24 39 15-14"/><circle cx="25" cy="26.5" r="2.4"/><circle cx="38" cy="37.5" r="2.4"/></>,
};

export function CardKindIcon({ kind }: { kind: ProgramKind }) {
  return <svg className="hp-card-kind-icon" data-card-kind-icon={kind} aria-hidden="true" focusable="false"
    viewBox="0 0 64 64" width="64" height="64" fill="none" stroke="currentColor" strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round">
    {MARKS[kind]}
  </svg>;
}
