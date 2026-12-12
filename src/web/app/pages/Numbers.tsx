/** Your numbers: period in the URL (?days=7|30|90), KPI tiles, weekly visit bars, customer segments, money estimate. */
import { useState } from 'react';
import { A, navigate, useLocation } from '../../lib/router';
import { useCash, useShop } from '../shell';
import { Coin, plural, useApi } from '../ui';

interface N {
  days: number; newRegulars: number; broughtBack: number; broughtBackCents: number; comeAgainPct: number; people: number; peopleDelta: number;
  weeks: { weekStart: number; visits: number; afterMessage: number }[]; visitsInPeriod: number; segments: Record<'regular' | 'coming_back' | 'new' | 'slipping' | 'quiet', number>;
  cards: number; inWalletPct: number; avgSpendCents: number; estimatedCents: number; note: string;
}
const SEG: [keyof N['segments'], string, string, string | null][] = [
  ['regular', 'Regulars', 'var(--k-lime)', '/app/customers?status=regular'],
  ['coming_back', 'Coming back', 'var(--k-dark)', '/app/customers'],
  ['new', 'New', 'var(--k-mint)', '/app/customers'],
  ['slipping', 'Slipping away', '#8a8f3a', '/app/customers'],
  ['quiet', 'Gone quiet', '#b9bdb3', '/app/customers'],
];
const wk = (ms: number) => new Date(ms).toLocaleDateString('en-IE', { day: 'numeric', month: 'short' });

export function NumbersPage() {
  const { tid } = useShop();
  const cash = useCash();
  const { search } = useLocation();
  const days = [7, 30, 90].includes(Number(search.get('days'))) ? Number(search.get('days')) : 30;
  const { data } = useApi<N>(`/api/t/${tid}/numbers?days=${days}`, [days]);
  const [focus, setFocus] = useState<number | null>(null);
  const max = Math.max(1, ...(data?.weeks.map((w) => w.visits) ?? [1]));
  const w = data ? data.weeks[focus ?? data.weeks.length - 1] : null;
  const total = data ? Object.values(data.segments).reduce((a, b) => a + b, 0) || 1 : 1;
  return (
    <section aria-labelledby="num-title">
      <header className="k-hero">
        <A className="k-back" href="/app">‹ Today</A>
        <h1 id="num-title">Your numbers</h1>
        <span className="k-actions" style={{ position: 'relative', zIndex: 1 }}>
          <span className="k-chips" role="group" aria-label="Period">
            {[7, 30, 90].map((d) => (
              <button key={d} type="button" className="k-chip" style={{ color: d === days ? 'var(--k-lime)' : 'rgba(255,255,255,.7)' }} aria-pressed={d === days} onClick={() => navigate(`/app/numbers?days=${d}`, { replace: true })}>{d} days</button>
            ))}
          </span>
          <a className="k-link" href={`/api/t/${tid}/export?format=csv`} download>Download</a>
        </span>
        <Coin />
      </header>
      <div className="k-bento">
        <article className="k-tile k-tile--lime k-span-3 k-kpi"><h2 className="k-tile-label">New regulars</h2><span className="k-num">{data?.newRegulars ?? '–'}</span><span className="k-tile-sub">Came for the fourth time</span></article>
        <article className="k-tile k-tile--dark k-span-3 k-kpi"><h2 className="k-tile-label">Brought back</h2><span className="k-num">{data ? cash(data.broughtBackCents) : '–'}</span><span className="k-tile-sub">{data ? `${plural(data.broughtBack, 'person', 'people')}, after a message` : ''}</span></article>
        <article className="k-tile k-tile--mint k-span-3 k-kpi"><h2 className="k-tile-label">Come again</h2><span className="k-num">{data ? `${data.comeAgainPct}%` : '–'}</span><span className="k-tile-sub">Came more than once</span></article>
        <article className="k-tile k-span-3 k-kpi"><h2 className="k-tile-label">People who came</h2><span className="k-num">{data?.people ?? '–'}</span><span className="k-tile-sub">{data ? `${data.peopleDelta >= 0 ? data.peopleDelta : -data.peopleDelta} ${data.peopleDelta >= 0 ? 'more' : 'fewer'} than before` : ''}</span></article>
        <article className="k-tile k-span-6">
          <span className="k-actions" style={{ justifyContent: 'space-between' }}><h2 className="k-tile-label">Visits a week</h2><span className="k-help">{data ? `${data.visitsInPeriod} in ${days} days` : ''}</span></span>
          <span className="k-bars">
            {data?.weeks.map((x, i) => (
              <button key={x.weekStart} type="button" data-zero={x.visits === 0} aria-label={`Week of ${wk(x.weekStart)}: ${plural(x.visits, 'visit')}, ${x.afterMessage} after a message`} onMouseEnter={() => setFocus(i)} onFocus={() => setFocus(i)}>
                {x.visits > 0 && <span>{x.visits}</span>}
                <i style={{ height: `${Math.max(3, (x.visits / max) * 100)}%` }} />
              </button>
            ))}
          </span>
          <p className="k-help" aria-live="polite">{w ? <>Week of {wk(w.weekStart)}: <strong>{plural(w.visits, 'visit')}</strong></> : ' '}</p>
        </article>
        <article className="k-tile k-span-6">
          <span className="k-actions" style={{ justifyContent: 'space-between' }}><h2 className="k-tile-label">Your customers</h2><span className="k-help">{data ? `${plural(data.cards, 'card')}, ${data.inWalletPct}% in a Wallet` : ''}</span></span>
          <span className="k-stack" aria-hidden="true">{data && SEG.map(([k, , c]) => <i key={k} style={{ width: `${(data.segments[k] / total) * 100}%`, background: c }} />)}</span>
          <ul className="k-rows" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {SEG.map(([k, l, c, href]) => (
              <li key={k}>
                <A className="k-rowitem" href={href!} style={{ minHeight: 44 }}>
                  <i style={{ width: 14, height: 14, borderRadius: 4, background: c, flex: 'none' }} />
                  <span className="k-grow">{l}</span>
                  <strong>{data?.segments[k] ?? 0}</strong>
                </A>
              </li>
            ))}
          </ul>
        </article>
        <article className="k-tile k-span-12">
          <h2 className="k-tile-label">What brings money in</h2>
          <span className="k-hbar"><span>Visits with your card</span><i style={{ width: data && data.estimatedCents ? '100%' : '2%' }} /><strong>{data ? cash(data.estimatedCents) : '–'}</strong></span>
          <span className="k-hbar"><span>Messages you sent</span><i style={{ width: data && data.broughtBackCents ? `${Math.max(2, (data.broughtBackCents / Math.max(1, data.estimatedCents)) * 100)}%` : '2%' }} /><strong>{data ? cash(data.broughtBackCents) : '–'}</strong></span>
          <p className="k-help">Each visit counts as {data ? cash(data.avgSpendCents) : '…'}. <A className="k-link" href="/app/settings">Change it</A>. Staff-confirmed visits, not till data.</p>
        </article>
      </div>
    </section>
  );
}
