/**
 * Your numbers, in Ram's newest loyalty-report layout (chatgpt/dist merchant-operations.js huhOpsNumbers, main 1c33ff3):
 * bento heading (title | reporting period with 7/30/90 days, Custom range dialog and Export CSV), the three key
 * metrics (30- or 60-day second visit with its gauge, paid visits, rewards waiting now), the visit trend on a shared
 * five-tick axis with the previous period, the card → second visit funnel, customer groups, the return cohorts,
 * customer mix and the money estimate. Every figure is this shop's own data (GET /numbers?days= or ?from=&to=);
 * the period lives in the URL. Ram's fictional 1,000-customer sample is not offered (a real shop's report only).
 */
import { useEffect, useRef, useState } from 'react';
import { api } from '../../lib/api';
import { A, navigate, useLocation } from '../../lib/router';
import { useCash, useShop } from '../shell';
import { plural } from '../ui';
import { dayDiff, MAX_REPORT_DAYS, niceVisitScale, rangeLabel, ratio, rateDifference, RETURN_WINDOWS, shiftDay, type ReportRange, type ReturnWindow } from '../../../shared/report';
import '../desk/proto.css';
import '../desk/studio.css';

interface Report {
  range: ReportRange & { today: string };
  visits: number; previousVisits: number; active: number;
  buckets: { day: string; visits: number; previous: number }[];
  secondVisit: { horizon: ReturnWindow; start: string; end: string; priorStart: string; priorEnd: string; eligible: number; repeated: number; priorEligible: number; priorRepeated: number };
  rewardsWaiting: number; rewardsWaitingOld: number; rewardsUnlocked: number | null; rewardsRedeemed: number;
  funnel: { saved: number; firstVisit: number; secondVisit: number };
}
interface N {
  report: Report;
  broughtBack: number; broughtBackCents: number; segments: Record<'regular' | 'coming_back' | 'new' | 'slipping' | 'quiet', number>;
  cards: number; inWalletPct: number; avgSpendCents: number; estimatedCents: number; note: string;
}
/** Our segments -> the prototype's segment keys (proto.css colours them by data-segment). */
const SEG: [keyof N['segments'], string, string, string, string][] = [
  ['regular', 'regular', 'Regulars', '4 or more paid visits', 'm12 3 2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z'],
  ['coming_back', 'returning', 'Coming back', '2–3 paid visits', 'M5 10a7 7 0 1 1 1.4 7.6M5 5v5h5'],
  ['new', 'new', 'New', '0–1 paid visits', 'M12 5v14M5 12h14M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0'],
  ['slipping', 'at_risk', 'Slipping away', 'Last paid visit 22–60 days ago', 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0M12 8v4l3 2'],
  ['quiet', 'lapsed', 'Gone quiet', 'Last paid visit 61+ days ago', 'M19.5 15A8 8 0 0 1 9 4.5a8.1 8.1 0 1 0 10.5 10.5Z'],
];
const LINES: Record<string, string> = {
  'hp-num-retention': 'M5 10a7 7 0 1 1 1.4 7.6M5 5v5h5',
  'hp-num-visit-trend': 'M5 19v-5m7 5V9m7 10V5',
  'hp-num-rewards': 'M4 10h16v4H4zm2 4v7h12v-7m-6-4v11m0-11H8a2 2 0 1 1 2-2c0 1 2 2 2 2Zm0 0h4a2 2 0 1 0-2-2c0 1-2 2-2 2Z',
};
const Arrow = () => <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 8h9m-4-4 4 4-4 4" /></svg>;
const num = (n: number) => new Intl.NumberFormat('en-IE').format(n);
const short = (day: string) => new Intl.DateTimeFormat('en-IE', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));
const pctText = (n: number, d: number) => new Intl.NumberFormat('en-IE', { style: 'percent', maximumFractionDigits: 1 }).format(n / d);

/** The URL query for the chosen period: ?days=7|30|90 or ?from=&to= (shop-local days). */
function periodQuery(search: URLSearchParams): string {
  const from = search.get('from'), to = search.get('to');
  if (from && to) return `from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
  const days = [7, 30, 90].includes(Number(search.get('days'))) ? Number(search.get('days')) : 30;
  return `days=${days}`;
}

export function NumbersPage() {
  const { tid } = useShop();
  const cash = useCash();
  const { search } = useLocation();
  const period = periodQuery(search);
  const returnDays = search.get('returnDays') === '60' ? 60 : 30;
  const withWindow = (query: string, window: ReturnWindow = returnDays) => window === 30 ? query : `${query}&returnDays=${window}`;
  const q = withWindow(period);
  const custom = period.startsWith('from=');
  const path = `/api/t/${tid}/numbers?${q}`;
  const [result, setResult] = useState<{ path: string; data?: N; error?: string }>();
  useEffect(() => {
    const request = new AbortController();
    api<N>('GET', path, undefined, { signal: request.signal }).then(
      data => { if (!request.signal.aborted) setResult({ path, data }); },
      (error: Error) => { if (!request.signal.aborted) setResult({ path, error: error.message }); },
    );
    return () => request.abort();
  }, [path]);
  const current = result?.path === path ? result : undefined;
  const { data, error } = current ?? {};
  const r = data?.report;
  const [focus, setFocus] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [dateError, setDateError] = useState('');
  useEffect(() => setFocus(null), [q]);
  const today = r?.range.today ?? '';
  const ticks = niceVisitScale(r?.buckets ?? []);
  const peak = ticks[0] || 1;
  const selected = r ? r.buckets.find((b) => b.day === focus) ?? r.buckets.at(-1) ?? null : null;
  const sv = r?.secondVisit;
  const rate = sv ? ratio(sv.repeated, sv.eligible) : null;
  const pp = sv ? rateDifference(sv.repeated, sv.eligible, sv.priorRepeated, sv.priorEligible) : null;
  // a metric's link button: bring its section into view, move focus there and mark it for a moment, so the jump is
  // visible even when the section is already on screen (on a tall desktop the press used to look like nothing)
  const jump = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    el.focus({ preventScroll: true });
    el.dataset.jumped = 'true';
    setTimeout(() => el.removeAttribute('data-jumped'), 1600);
  };
  const bucketEnd = (i: number) => (r ? (r.buckets[i + 1] ? shiftDay(r.buckets[i + 1]!.day, -1) : r.range.end) : '');
  const bucketLabel = (i: number) => (r ? rangeLabel(r.buckets[i]!.day, bucketEnd(i), today) : '');
  const selIndex = r && selected ? r.buckets.indexOf(selected) : -1;
  const metric = (title: string, val: string, sub: string, tone: string, id: string, label: string, gauge?: number | null) => (
    <article className="hp-ops-number" data-tone={tone}>
      <div className="hp-num-metric-top"><h2>{title}</h2><span className="hp-num-metric-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={LINES[id]} /></svg></span></div>
      <strong>{val}</strong>
      {gauge !== undefined && gauge !== null && (
        <span className="hp-num-gauge" aria-hidden="true"><svg viewBox="0 0 126 78"><path d="M12 65a51 51 0 0 1 102 0" pathLength={100} />{gauge > 0 && <path className="hp-num-gauge-value" d="M12 65a51 51 0 0 1 102 0" pathLength={100} strokeDasharray={`${gauge} 100`} />}</svg></span>
      )}
      <small>{sub}</small>
      <button type="button" className="hp-num-jump" aria-controls={id} data-hp-id={`numbers.jump.${id.replace(/^hp-num-/, '')}`} onClick={() => jump(id)}>{label}<Arrow /></button>
    </article>
  );
  const applyDates = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const from = String(f.get('start') ?? ''), to = String(f.get('end') ?? '');
    if (!from || !to || from > to) { setDateError('Choose a start date on or before the end date.'); return; }
    if (dayDiff(from, to) + 1 > MAX_REPORT_DAYS) { setDateError(`Choose a range of ${MAX_REPORT_DAYS} days or fewer.`); return; }
    if (today && to > today) { setDateError('The end date can’t be after today.'); return; }
    setDateError('');
    dialog.current?.close();
    navigate(`/app/numbers?${withWindow(`from=${from}&to=${to}`)}`, { replace: true });
  };
  const stage = (title: string, n: number, previous: number, i: number) => {
    const stepRate = ratio(n, previous), fill = i === 0 ? (n ? 100 : 0) : stepRate ?? 0;
    const comparison = i === 0 ? 'All cards saved in period' : stepRate === null ? 'No customers at the previous step' : `${stepRate}% of ${i === 1 ? 'saved cards' : 'first visitors'}`;
    return <li className="hp-num-stage" data-stage={i}><div className="hp-num-stage-head"><span className="hp-num-step">0{i + 1}</span><span>{title}</span><strong>{num(n)}</strong></div><div className="hp-num-stage-track" aria-hidden="true"><i style={{ width: `${fill}%` }} /></div><small>{comparison}</small></li>;
  };
  const cohort = (title: string, dates: string, n: number, base: number, foot?: string) => {
    const pct = ratio(n, base);
    return (
      <div className="hp-num-cohort">
        <span className="hp-num-cohort-label">{title}</span>
        {dates && <span>{dates}</span>}
        <div className="hp-num-cohort-value"><strong>{pct === null ? '—' : pctText(n, base)}</strong><span>{base ? `${num(n)} of ${num(base)} returned` : 'No eligible customers'}</span></div>
        <div className="hp-num-cohort-track" aria-hidden="true"><i style={{ width: `${pct ?? 0}%` }} /></div>
        {foot && <small>{foot}</small>}
      </div>
    );
  };
  const cards = data?.cards ?? 0;
  return (
    <div className="hp-desk hp-numbers-page">
      <div className="desk-shell dark-desk"><div className="dark-main"><div className="desk-workarea" data-desk-page="numbers"><div className="desk-content">
        <section className="hp-ops hp-ops-numbers hp-num-editorial hp-num-instrument" aria-labelledby="num-title" data-numbers-mode="practice">
          <div className="hp-num-bento-heading">
            <header className="hp-ops-report-head">
              <div className="hp-num-hero-copy">
                <span className="hp-num-kicker">Loyalty report</span>
                <h1 id="num-title" tabIndex={-1}>Your numbers</h1>
                <p className="hp-num-intro">Visits, return rates and rewards at a glance.</p>
              </div>
            </header>
            <div className="hp-num-utility">
              <div className="hp-num-window">
                <span>Reporting period</span>
                <strong>{r ? rangeLabel(r.range.start, r.range.end, today) : '\u00a0'}</strong>
                <small>{r ? `vs ${rangeLabel(r.range.prev, r.range.prevEnd, today)}${r.range.partial ? ' · Today is partial' : ''}` : error ? error : '\u00a0'}</small>
              </div>
              <div className="hp-num-tools">
                <div className="hp-ops-period" role="group" aria-label="Period">
                  {[7, 30, 90].map((d) => <button key={d} type="button" data-hp-ops-days={d} aria-pressed={!custom && period === `days=${d}`} onClick={() => navigate(`/app/numbers?${withWindow(`days=${d}`)}`, { replace: true })}>{d} days</button>)}
                  <button type="button" data-hp-num-date aria-pressed={custom} aria-haspopup="dialog" aria-controls="hp-num-date-dialog" onClick={() => { setDateError(''); dialog.current?.showModal(); }}>Custom</button>
                </div>
                <a className="hp-ops-download" href={`/api/t/${tid}/numbers?${q}&format=csv`} download><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4" /></svg>Export CSV</a>
              </div>
              <dialog className="hp-ops-dialog hp-num-date-dialog" id="hp-num-date-dialog" aria-labelledby="hp-num-date-title" ref={dialog}>
                <form id="hp-num-date-form" onSubmit={applyDates} key={period}>
                  <h2 id="hp-num-date-title">Custom date range</h2>
                  <p>Choose the first and last day to include, up to {MAX_REPORT_DAYS} days.</p>
                  <div className="hp-num-date-fields">
                    <label>Start date<input type="date" name="start" defaultValue={r?.range.start} min="1900-01-01" max={today || undefined} required /></label>
                    <label>End date<input type="date" name="end" defaultValue={r?.range.end} min="1900-01-01" max={today || undefined} required /></label>
                  </div>
                  <p className="hp-ops-error" role="status">{dateError}</p>
                  <div className="desk-actions"><button type="button" className="desk-btn desk-btn-alt" onClick={() => dialog.current?.close()}>Cancel</button><button type="submit" className="desk-btn">Apply dates</button></div>
                </form>
              </dialog>
            </div>
          </div>

          <div className="hp-ops-number-grid hp-num-key-metrics">
            {metric(`${returnDays}-day second visit`, rate === null ? '—' : `${rate}%`, sv && sv.eligible ? `${sv.repeated} of ${sv.eligible} eligible first-time loyalty customers` : `No first visits with a full ${returnDays}-day follow-up`, 'lime', 'hp-num-retention', 'View return details', rate)}
            {metric('Paid visits', r ? num(r.visits) : '—', r ? `${num(r.active)} unique ${r.active === 1 ? 'customer' : 'customers'} · ${num(r.previousVisits)} ${r.previousVisits === 1 ? 'visit' : 'visits'} in the previous period` : '\u00a0', 'ink', 'hp-num-visit-trend', 'View visit trend')}
            {metric('Rewards waiting now', r ? num(r.rewardsWaiting) : '—', r && r.rewardsWaitingOld ? `${r.rewardsWaitingOld} waiting for 14 days or more` : 'Snapshot of every card now', 'lavender', 'hp-num-rewards', 'View rewards')}
          </div>

          <div className="hp-num-insights">
            <section className="hp-ops-card hp-num-trend-tile" id="hp-num-visit-trend" tabIndex={-1}>
              <div className="hp-ops-section-title"><div><h2>Visit trend</h2></div><span className="hp-num-trend-total"><strong>{r ? num(r.visits) : 0}</strong><small>paid visits in period</small></span></div>
              <p className="hp-num-legend"><span>Current</span><span>Previous</span></p>
              <div className="hp-num-plot">
                <div className="hp-num-axis" aria-hidden="true">{ticks.map((n, i) => <span key={i}>{num(n)}</span>)}</div>
                <div className="hp-ops-chart hp-num-chart" role="group" aria-label="Paid visits compared with previous period">
                  {r?.buckets.map((b, i) => (
                    <button key={b.day} type="button" style={{ ['--level' as string]: `${(b.visits / peak) * 100}%`, ['--prior' as string]: `${(b.previous / peak) * 100}%` }} data-hp-ops-week={b.day} data-zero-current={b.visits === 0} data-zero-prior={b.previous === 0} aria-pressed={b === selected} aria-label={`${bucketLabel(i)}: ${b.visits} visits, previous ${b.previous}`} onClick={() => setFocus(b.day)}>
                      <span className="hp-num-plot-count">{num(b.visits)}</span><span className="hp-num-bars" aria-hidden="true"><i /><i /></span><small>{short(b.day)}</small>
                    </button>
                  ))}
                </div>
              </div>
              <div className="hp-num-selection" aria-live="polite">
                <div><strong>{selIndex >= 0 ? bucketLabel(selIndex) : '\u00a0'}</strong><small>{selIndex >= 0 && bucketEnd(selIndex) === today ? 'Includes today (partial day)' : 'Selected interval'}</small></div>
                <div><span>Current</span><b>{num(selected?.visits ?? 0)}</b></div>
                <div><span>Previous</span><b>{num(selected?.previous ?? 0)}</b></div>
              </div>
            </section>
            <section className="hp-ops-card hp-num-funnel-tile">
              <h2>From card to second visit</h2>
              <p className="hp-ops-caption">Cards saved in this period, tracked through today.</p>
              <ol className="hp-num-stages">
                {stage('Card saved', r?.funnel.saved ?? 0, 0, 0)}
                {stage('First paid visit', r?.funnel.firstVisit ?? 0, r?.funnel.saved ?? 0, 1)}
                {stage('Second paid visit', r?.funnel.secondVisit ?? 0, r?.funnel.firstVisit ?? 0, 2)}
              </ol>
              {r && !r.funnel.saved && <p className="hp-ops-caption">No cards were first saved in this period.</p>}
            </section>
          </div>

          <section className="hp-num-quick-groups" aria-labelledby="hp-num-quick-title">
            <div className="hp-ops-section-title"><div><h2 id="hp-num-quick-title">Find a customer group</h2></div><p className="hp-ops-caption">Current snapshot</p></div>
            <div className="hp-num-quick-links">
              {SEG.map(([k, proto, text, help, icon]) => (
                <A key={k} href={`/app/customers?status=${k}`} data-segment={proto}>
                  <span className="hp-num-group-top"><i><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon} /></svg></i><Arrow /></span>
                  <span className="hp-num-group-label">{text}</span>
                  <strong>{num(data?.segments[k] ?? 0)}</strong>
                  <span className="hp-num-group-share">{cards ? `${pctText(data?.segments[k] ?? 0, cards)} of cards` : 'No saved cards'}</span>
                  <small>{help}</small>
                </A>
              ))}
            </div>
          </section>

          <div className="hp-ops-report-grid">
            <section className="hp-ops-card hp-num-span" id="hp-num-retention" tabIndex={-1}>
              <div className="hp-ops-section-title">
                <h2>Do customers come back?</h2>
                <div className="hp-num-horizon" role="group" aria-label="Return window">
                  {RETURN_WINDOWS.map(days => <button key={days} type="button" aria-pressed={returnDays === days} onClick={() => navigate(`/app/numbers?${withWindow(period, days)}`, { replace: true })}>{days} days</button>)}
                </div>
              </div>
              <div className="hp-num-retention-note">
                <span className="hp-num-delta" data-missing={pp === null || undefined}>{pp === null ? 'Not enough history to compare' : pp === 0 ? 'No change vs previous cohort' : `${pp > 0 ? '+' : '−'}${Math.abs(pp).toLocaleString('en-IE')} percentage points vs previous cohort`}</span>
                <p className="hp-ops-caption">Only customers with a full {returnDays}-day follow-up count.</p>
              </div>
              <div className="hp-num-cohort-compare" aria-live="polite" aria-busy={!current}>
                {sv ? <>
                  {cohort('Current cohort', rangeLabel(sv.start, sv.end, today), sv.repeated, sv.eligible, sv.eligible ? `${num(sv.eligible - sv.repeated)} did not return within ${sv.horizon} days` : undefined)}
                  {cohort('Previous cohort', rangeLabel(sv.priorStart, sv.priorEnd, today), sv.priorRepeated, sv.priorEligible)}
                </> : <p>{error ? 'Return details unavailable.' : 'Loading return details…'}</p>}
              </div>
            </section>
            <section className="hp-ops-card hp-num-reward-tile" id="hp-num-rewards" tabIndex={-1}>
              <h2>Reward activity</h2>
              <p className="hp-ops-caption">Stamp and Spin card activity. Reversed actions and campaign offers do not count.</p>
              <dl className="hp-num-ops">
                <div><dt>Unlocked in period</dt><dd>{r?.rewardsUnlocked == null ? '—' : num(r.rewardsUnlocked)}</dd></div>
                <div><dt>Redeemed in period</dt><dd>{r ? num(r.rewardsRedeemed) : '—'}</dd></div>
                <div><dt>Waiting now</dt><dd>{r ? num(r.rewardsWaiting) : '—'}</dd></div>
                <div><dt>Of those, waiting 14+ days</dt><dd>{r ? num(r.rewardsWaitingOld) : '—'}</dd></div>
              </dl>
              {r?.rewardsUnlocked === null && <p className="hp-ops-caption">The ledger could not verify all unlocks in this period. Try a shorter range.</p>}
              <A className="hp-num-waiting-open" href="/app/customers?visitStatus=ready">See customers with rewards waiting<Arrow /></A>
            </section>
            <section className="hp-ops-card hp-num-spend-tile" id="hp-num-money" tabIndex={-1}>
              <h2>What brings money in</h2>
              <dl className="hp-num-ops">
                <div><dt>Visits with your card</dt><dd>{data ? cash(data.estimatedCents) : '—'}</dd></div>
                <div><dt>After a message</dt><dd>{data ? cash(data.broughtBackCents) : '—'}</dd></div>
                <div><dt>Each visit counts as</dt><dd>{data ? cash(data.avgSpendCents) : '—'}</dd></div>
              </dl>
              <p className="hp-ops-caption">Staff-confirmed visits, not till data. <A href="/app/settings">Change the visit value</A>.</p>
            </section>
            <section className="hp-ops-card hp-ops-segments hp-num-mix-tile">
              <div className="hp-ops-section-title"><h2>Customer mix now</h2><span>{data ? `${plural(data.cards, 'card')} · ${data.inWalletPct}% in a Wallet` : ''}</span></div>
              <div className="hp-ops-mix" aria-hidden="true">{data && SEG.filter(([k]) => data.segments[k]).map(([k, proto]) => <i key={k} data-segment={proto} style={{ flexGrow: data.segments[k] }} />)}</div>
              <ul>
                {SEG.map(([k, proto, text]) => <li key={k}><A href={`/app/customers?status=${k}`}><span><i data-segment={proto} />{text}</span><strong>{data?.segments[k] ?? 0}</strong></A></li>)}
              </ul>
            </section>
            <details className="hp-ops-card hp-num-method">
              <summary>How these numbers are worked out</summary>
              <p>{data?.note ?? 'Confirmed checkouts count once. Undone visits are left out.'} Days follow your shop’s time zone; a custom range counts both its first and last day. Unlocks use the stamp target at the time stamps were earned; a target change alone is not an unlock.</p>
            </details>
          </div>
        </section>
      </div></div></div></div>
    </div>
  );
}
