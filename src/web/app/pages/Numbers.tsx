/**
 * Your numbers, in Ram's loyalty-report layout (chatgpt/dist merchant-operations.js hpOpsNumbers, origin/main 91fe8c2):
 * report head with the stamped wheel (hp-num-seal on entry, still under prefers-reduced-motion), period + download,
 * three key metrics, customer groups, visit trend, customer mix and the money estimate. Every figure is this shop's
 * own data (GET /numbers?days=7|30|90); the period lives in the URL.
 */
import { useEffect, useRef, useState } from 'react';
import { A, navigate, useLocation } from '../../lib/router';
import { useCash, useShop } from '../shell';
import { plural, useApi } from '../ui';
import { SYMBOLS } from '../pass';
import '../desk/proto.css';
import '../desk/studio.css';

interface N {
  days: number; newRegulars: number; broughtBack: number; broughtBackCents: number; comeAgainPct: number; people: number; peopleDelta: number;
  weeks: { weekStart: number; visits: number; afterMessage: number }[]; visitsInPeriod: number; segments: Record<'regular' | 'coming_back' | 'new' | 'slipping' | 'quiet', number>;
  cards: number; inWalletPct: number; avgSpendCents: number; estimatedCents: number; note: string;
}
/** Our segments -> the prototype's segment keys (proto.css colours them by data-segment). */
const SEG: [keyof N['segments'], string, string, string][] = [
  ['regular', 'regular', 'Regulars', '4 or more paid visits'],
  ['coming_back', 'returning', 'Coming back', '2–3 paid visits'],
  ['new', 'new', 'New', '0–1 paid visits'],
  ['slipping', 'at_risk', 'Slipping away', 'Not seen for a while'],
  ['quiet', 'lapsed', 'Gone quiet', 'Not seen for a long while'],
];
const LINES: Record<string, string> = {
  'hp-num-retention': 'M4 12a8 8 0 0 1 13.7-5.7M20 4v5h-5M20 12a8 8 0 0 1-13.7 5.7M4 20v-5h5',
  'hp-num-visit-trend': 'M4 19h16M7 15v-3m5 3V8m5 7V5',
  'hp-num-money': 'M12 3v18m4-14H10a3 3 0 0 0 0 6h4a3 3 0 0 1 0 6H7',
};
const Arrow = () => <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 8h9m-4-4 4 4-4 4" /></svg>;
const wk = (ms: number) => new Date(ms).toLocaleDateString('en-IE', { day: 'numeric', month: 'short' });

export function NumbersPage() {
  const { tid, program } = useShop();
  const cash = useCash();
  const { search } = useLocation();
  const days = [7, 30, 90].includes(Number(search.get('days'))) ? Number(search.get('days')) : 30;
  const { data } = useApi<N>(`/api/t/${tid}/numbers?days=${days}`, [days]);
  const [focus, setFocus] = useState<number | null>(null);
  // hp-num-enter replays the wheel's seal press each time a period is chosen (prototype hp-num-seal)
  const [enter, setEnter] = useState(0);
  const section = useRef<HTMLElement>(null);
  useEffect(() => { setEnter((n) => n + 1); }, [days]);
  useEffect(() => {
    const el = section.current;
    if (!el) return;
    el.classList.remove('hp-num-enter');
    void el.offsetWidth;
    el.classList.add('hp-num-enter');
  }, [enter]);
  const peak = Math.max(1, ...(data?.weeks.map((w) => w.visits) ?? [1]));
  const sel = data ? data.weeks[focus ?? data.weeks.length - 1] : null;
  const jump = (id: string) => document.getElementById(id)?.focus();
  const metric = (title: string, val: string, sub: string, tone: string, id: string, label: string) => (
    <article className="hp-ops-number" data-tone={tone}>
      <div className="hp-num-metric-top"><h2>{title}</h2><span className="hp-num-metric-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={LINES[id]} /></svg></span></div>
      <strong>{val}</strong>
      <small>{sub}</small>
      <button type="button" className="hp-num-jump" onClick={() => jump(id)}>{label}<Arrow /></button>
    </article>
  );
  return (
    <div className="hp-desk hp-numbers-page">
      <div className="desk-shell dark-desk"><div className="dark-main"><div className="desk-workarea" data-desk-page="numbers"><div className="desk-content">
        <section ref={section} className="hp-ops hp-ops-numbers hp-num-editorial hp-num-enter" aria-labelledby="num-title" data-numbers-mode="practice">
          <header className="hp-ops-report-head">
            <div className="hp-num-hero-copy">
              <span className="hp-num-kicker">Loyalty report</span>
              <h1 id="num-title" tabIndex={-1}>Your numbers</h1>
              <p className="hp-num-intro">See who comes back, how visits are trending, and what your card brings in.</p>
            </div>
            <span className="hp-ops-wheel" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">{SYMBOLS[program!.revision!.design.symbol]}</svg></span>
          </header>
          <div className="hp-num-utility">
            <div className="hp-num-window"><span>Reporting period</span><strong>Last {days} days</strong><small>{data ? `${data.visitsInPeriod} paid ${data.visitsInPeriod === 1 ? 'visit' : 'visits'} · today is partial` : ' '}</small></div>
            <div className="hp-num-tools">
              <div className="hp-ops-period" role="group" aria-label="Period">
                {[7, 30, 90].map((d) => <button key={d} type="button" aria-pressed={d === days} onClick={() => navigate(`/app/numbers?days=${d}`, { replace: true })}>{d} days</button>)}
              </div>
              <a className="hp-ops-download" href={`/api/t/${tid}/export?format=csv`} download>Download</a>
            </div>
          </div>
          <div className="hp-ops-number-grid hp-num-key-metrics">
            {metric('Come again', data ? `${data.comeAgainPct}%` : '—', data ? `${plural(data.people, 'person', 'people')} came · ${data.newRegulars} new ${data.newRegulars === 1 ? 'regular' : 'regulars'}` : 'Loading…', 'lime', 'hp-num-retention', 'View customer mix')}
            {metric('Paid visits', data ? String(data.visitsInPeriod) : '—', data ? `${Math.abs(data.peopleDelta)} ${data.peopleDelta >= 0 ? 'more' : 'fewer'} people than the period before` : ' ', 'ink', 'hp-num-visit-trend', 'View visit trend')}
            {metric('Brought back', data ? cash(data.broughtBackCents) : '—', data ? `${plural(data.broughtBack, 'person', 'people')} came after a message` : ' ', 'sage', 'hp-num-money', 'View money estimate')}
          </div>
          <section className="hp-ops-card hp-num-quick-groups" aria-labelledby="hp-num-quick-title">
            <div className="hp-ops-section-title"><div><h2 id="hp-num-quick-title">Find a customer group</h2><p className="hp-ops-caption">Based on each customer’s status now, independent of the report period.</p></div></div>
            <div className="hp-num-quick-links">
              {SEG.map(([k, proto, text, help]) => (
                <A key={k} href={`/app/customers?status=${k}`} data-segment={proto}><span>{text}</span><strong>{data?.segments[k] ?? 0}</strong><small>{help}</small></A>
              ))}
            </div>
          </section>
          <div className="hp-ops-report-grid">
            <section className="hp-ops-card hp-num-span" id="hp-num-visit-trend" tabIndex={-1}>
              <div className="hp-ops-section-title"><h2>Visit trend</h2><span className="desk-metric hp-ops-visit-total"><span>Paid visits</span> <strong>{data?.visitsInPeriod ?? 0}</strong></span></div>
              <div className="hp-ops-chart hp-num-chart" aria-label="Paid visits a week">
                {data?.weeks.map((b, i) => (
                  <button key={b.weekStart} type="button" style={{ ['--level' as string]: `${Math.round((b.visits / peak) * 100)}%`, ['--prior' as string]: `${Math.round((b.afterMessage / peak) * 100)}%` }} data-zero-current={b.visits === 0} data-zero-prior={b.afterMessage === 0} aria-pressed={sel === b} aria-label={`Week of ${wk(b.weekStart)}: ${b.visits} visits, ${b.afterMessage} after a message`} onClick={() => setFocus(i)} onFocus={() => setFocus(i)}>
                    <span>{b.visits}</span><span className="hp-num-bars" aria-hidden="true"><i /><i /></span><small>{wk(b.weekStart)}</small>
                  </button>
                ))}
              </div>
              <p className="hp-num-legend"><span>Paid visits</span><span>After a message</span></p>
              <p className="hp-ops-caption" aria-live="polite">{sel ? `Week of ${wk(sel.weekStart)}: ${plural(sel.visits, 'paid visit')} · ${sel.afterMessage} after a message` : ' '}</p>
            </section>
            <section className="hp-ops-card hp-ops-segments" id="hp-num-retention" tabIndex={-1}>
              <div className="hp-ops-section-title"><h2>Customer mix now</h2><span>{data ? `${plural(data.cards, 'card')} · ${data.inWalletPct}% in a Wallet` : ''}</span></div>
              <div className="hp-ops-mix" aria-hidden="true">{data && SEG.filter(([k]) => data.segments[k]).map(([k, proto]) => <i key={k} data-segment={proto} style={{ flexGrow: data.segments[k] }} />)}</div>
              <ul>
                {SEG.map(([k, proto, text]) => <li key={k}><A href={`/app/customers?status=${k}`}><span><i data-segment={proto} />{text}</span><strong>{data?.segments[k] ?? 0}</strong></A></li>)}
              </ul>
            </section>
            <section className="hp-ops-card" id="hp-num-money" tabIndex={-1}>
              <h2>What brings money in</h2>
              <dl className="hp-num-ops">
                <div><dt>Visits with your card</dt><dd>{data ? cash(data.estimatedCents) : '—'}</dd></div>
                <div><dt>After a message</dt><dd>{data ? cash(data.broughtBackCents) : '—'}</dd></div>
                <div><dt>Each visit counts as</dt><dd>{data ? cash(data.avgSpendCents) : '—'}</dd></div>
              </dl>
              <p className="hp-ops-caption">Staff-confirmed visits, not till data. <A href="/app/settings">Change the visit value</A>.</p>
            </section>
            <details className="hp-ops-card hp-num-method">
              <summary>How these numbers are worked out</summary>
              <p>{data?.note ?? 'Confirmed checkouts count once. Undone visits are left out.'}</p>
            </details>
          </div>
        </section>
      </div></div></div></div>
    </div>
  );
}
