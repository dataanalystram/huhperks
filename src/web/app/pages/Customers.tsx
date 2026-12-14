/** Customers list (search, Show filters in the URL) and customer detail (card, +1/+2/+3, stats, timeline, delete). */
import { OVERRIDE_LABEL, UI } from '../../../shared/ui-ids';
import { useEffect, useState } from 'react';
import { A, navigate, useLocation } from '../../lib/router';
import { api, ApiFailure, newKey } from '../../lib/api';
import { useCash, useShop } from '../shell';
import { Coin, Hero, ago, customerName, lastSeen, plural, useApi, useConfirm } from '../ui';
import { Glyph } from '../pass';
import { Progress } from './Stamp';
import { inkOn } from '../../../shared/schemas/design';
import '../desk/proto.css';
import '../desk/studio.css';

interface Row { id: string; name: string | null; code: string; visits: number; lastVisitAt: number | null; joinedAt: number; stamps: number; required: number; rewardsReady: number; spendCents: number }
interface ListData { counts: Record<'everyone' | 'today' | 'regular' | 'coming_back' | 'new' | 'slipping' | 'quiet', number>; avgSpendCents: number; members: Row[] }

export function cadence(visits: number, joinedAt: number): string {
  if (visits <= 1) return plural(visits, 'visit');
  const days = Math.max(1, Math.round((Date.now() - joinedAt) / 86400000));
  const every = Math.max(1, Math.round(days / (visits - 1)));
  return `${visits} visits, ${every <= 1 ? 'every day' : `every ${every} days`}`;
}

type Status = 'everyone' | 'today' | 'regular' | 'coming_back' | 'new' | 'slipping' | 'quiet';
/** Ram's quick groups (customer.js huhOpsCustomers); proto.css colours rows by these segment names. */
const GROUPS: [Status, string, string][] = [
  ['everyone', 'All', ''],
  ['regular', 'Regulars', '4 or more paid visits'],
  ['coming_back', 'Coming back', '2–3 paid visits'],
  ['new', 'New', '0–1 paid visits'],
  ['slipping', 'Slipping away', 'Not seen for a few weeks'],
  ['quiet', 'Gone quiet', 'Not seen for two months'],
  ['today', 'Here today', 'Came in today'],
];
const PAGE = 25;
const TONES = ['green', 'violet', 'coral'];

export function CustomersPage() {
  const { tid, role } = useShop();
  const cash = useCash();
  const { search } = useLocation();
  const raw = search.get('status') ?? 'everyone';
  const status = (GROUPS.some(([k]) => k === raw) ? raw : 'everyone') as Status;
  const [q, setQ] = useState(search.get('q') ?? '');
  const [debounced, setDebounced] = useState(q);
  const [sort, setSort] = useState<'recent' | 'name' | 'stamps'>('recent');
  const [page, setPage] = useState(1);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 200);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => setPage(1), [status, debounced, sort]);
  const { data, error } = useApi<ListData>(`/api/t/${tid}/members?status=${status}${debounced ? `&q=${encodeURIComponent(debounced)}` : ''}`, [status, debounced]);
  const setStatus = (s: string) => navigate(`/app/customers${s === 'everyone' ? '' : `?status=${s}`}`, { replace: true });
  const list = [...(data?.members ?? [])].sort((a, b) => sort === 'name' ? customerName(a.name, a.code).localeCompare(customerName(b.name, b.code)) : sort === 'stamps' ? b.stamps - a.stamps || (b.lastVisitAt ?? 0) - (a.lastVisitAt ?? 0) : (b.lastVisitAt ?? b.joinedAt) - (a.lastVisitAt ?? a.joinedAt));
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const cur = Math.min(page, pages);
  const rows = list.slice((cur - 1) * PAGE, cur * PAGE);
  const total = data?.counts.everyone ?? 0;
  const group = GROUPS.find(([k]) => k === status)!;
  return (
    <div className="hp-desk hp-customers-page">
      <div className="desk-shell dark-desk"><div className="dark-main"><div className="desk-workarea" data-desk-page="customers"><div className="desk-content">
        <section className="hp-ops hp-ops-directory" aria-labelledby="cust-title">
          <header className="hp-ops-directory-head">
            <div className="hp-ops-directory-intro">
              <p className="hp-ops-directory-kicker">LOYALTY DIRECTORY</p>
              <h1 id="cust-title" tabIndex={-1}>Customers</h1>
              <p><strong>{data ? plural(total, 'customer') : 'Loading…'}</strong><span> · Your shop</span></p>
            </div>
            {role !== 'staff' && <div className="hp-ops-directory-header-actions"><a className="hp-ops-download" href={`/api/t/${tid}/export?format=csv`} download>Download the list</a></div>}
          </header>
          <section className="hp-ops-directory-panel" aria-label="Customer list">
            <div className="hp-ops-directory-tools">
              <label className="hp-ops-search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="m20 20-4.2-4.2M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z" /></svg><input id="desk-search" type="search" aria-label="Find a customer by name or card number" placeholder="Find a name or card number" maxLength={40} value={q} onChange={(e) => setQ(e.target.value)} /></label>
              <label className="hp-ops-sort">Sort by<select id="desk-customer-sort" aria-label="Sort customers" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}><option value="recent">Recent visit</option><option value="name">Name</option><option value="stamps">Most stamps</option></select></label>
            </div>
            <p className="hp-customers-group-label" id="hp-customers-group-label">Quick groups</p>
            <div className="hp-ops-directory-filters" role="group" aria-labelledby="hp-customers-group-label">
              {GROUPS.map(([k, l]) => <button key={k} type="button" data-desk-filter={k} aria-pressed={status === k} onClick={() => setStatus(k)}>{l} <span>{data?.counts[k] ?? ''}</span></button>)}
            </div>
            <p className="hp-customers-group-note"><strong>{group[1]}</strong> · {plural(list.length, 'customer')}{group[2] ? ` · ${group[2]}` : ''}</p>
            {error && <p className="k-status k-status--err" role="alert">{error}</p>}
            <div id="hp-ops-customer-results">
              {data && rows.length === 0 ? (
                <p className="hp-ops-directory-empty" role="status">{debounced ? 'No one by that name or card number.' : status === 'everyone' ? 'No customers yet. Share your code and the first one shows up here.' : '0 customers in this group.'}</p>
              ) : (
                <>
                  <div className="hp-ops-directory-labels" aria-hidden="true"><span>Customer</span><span>Visits</span><span>Last visit</span><span>Estimated spend</span><span>Card progress</span></div>
                  <ul className="customer-rows hp-ops-directory-rows">
                    {rows.map((m, i) => {
                      const name = customerName(m.name, m.code);
                      const pct = Math.max(0, Math.min(100, Math.round((100 * m.stamps) / Math.max(1, m.required))));
                      return (
                        <li key={m.id}>
                          <A className="hp-ops-directory-main" href={`/app/customers/${m.id}`}>
                            <span className="hp-ops-dir-person"><span className="hp-ops-dir-avatar" data-tone={TONES[i % 3]} aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span><span className="hp-ops-dir-name"><strong>{name}</strong><small>{m.code}</small></span></span>
                            <span className="hp-ops-dir-visits">{cadence(m.visits, m.joinedAt)}</span>
                            <span className="hp-ops-dir-last">{lastSeen(m.lastVisitAt)}</span>
                            <span className="hp-ops-dir-spend"><span className="sr-only">Estimated spend </span>{cash(m.spendCents)}</span>
                            <span className="hp-ops-dir-reward">{m.rewardsReady > 0 ? <b className="hp-ops-badge is-ready">Reward ready</b> : <><small>{m.stamps}/{m.required} stamps</small><span className="hp-ops-dir-track" aria-hidden="true"><i style={{ width: `${pct}%` }} /></span></>}</span>
                          </A>
                          <A className="hp-ops-directory-counter" href={`/app/customers/${m.id}#stamp`} aria-label={`Stamp ${name}'s card`} title="Stamp this card">→</A>
                        </li>
                      );
                    })}
                  </ul>
                  <div className="customer-pagination">
                    <p role="status">{list.length ? `${(cur - 1) * PAGE + 1}–${(cur - 1) * PAGE + rows.length} of ${list.length}` : ''}</p>
                    <div>
                      <button type="button" className="desk-btn desk-btn-alt" disabled={cur <= 1} onClick={() => setPage(cur - 1)}>Previous</button>
                      <button type="button" className="desk-btn desk-btn-alt" disabled={cur >= pages} onClick={() => setPage(cur + 1)}>Next</button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </section>
          <div className="hp-ops-directory-foot"><p className="hp-ops-caption">Spend is an estimate: {data ? cash(data.avgSpendCents) : '…'} a visit. {role !== 'staff' && <A href="/app/settings">Change it</A>}</p></div>
        </section>
      </div></div></div></div>
    </div>
  );
}

interface Detail {
  customer: { id: string; name: string | null; code: string; fullCode: string; visits: number; lastVisitAt: number | null; joinedAt: number; birthday: { month: number; day: number } | null; stamps: number; required: number; rewardsUsed: number; spendCents: number; wallet: { provider: string; saved: boolean } | null; lastMessage: string | null; segment: string };
  timeline: { id: string; kind: string; quantity: number; at: number; by: string | null; meta: Record<string, unknown> }[];
}
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function eventText(e: Detail['timeline'][number], required: number): { text: string; badge?: string; override?: boolean } {
  switch (e.kind) {
    case 'join': return { text: 'Got your card' };
    case 'stamp': return { text: e.quantity > 1 ? `Got ${e.quantity} stamps at once` : 'Got a stamp', badge: e.meta.reason === 'double_day' ? 'Double day' : e.meta.reason === 'override_cooldown' ? OVERRIDE_LABEL : undefined, override: e.meta.reason === 'override_cooldown' };
    case 'stamp_reversal': return { text: 'A stamp was undone' };
    case 'redeem': return { text: 'Used the reward', badge: String(e.meta.reward ?? '') || undefined };
    case 'redeem_reversal': return { text: 'A reward was put back' };
    case 'prize': return { text: 'Spun the wheel', badge: String(e.meta.prize ?? '') || undefined };
    default: return { text: e.kind.replace(/_/g, ' ') };
  }
  void required;
}

export function CustomerDetailPage({ id }: { id: string }) {
  const { tid, role, program } = useShop();
  const cash = useCash();
  const rev = program!.revision!;
  const { data, error, reload } = useApi<Detail>(`/api/t/${tid}/members/${id}`, [id]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const confirm = useConfirm();
  if (error) return <p className="k-status k-status--err" role="alert">{error === 'Customer not found' ? 'This customer is not in your shop.' : error}</p>;
  if (!data) return <p aria-busy="true">Loading…</p>;
  const c = data.customer;
  const name = customerName(c.name, c.code);
  const ready = Math.floor(c.stamps / c.required);
  const shown = ready > 0 ? c.required : c.stamps % c.required;
  const give = async (qty: 1 | 2 | 3) => {
    setBusy(true);
    setMsg(null);
    try {
      await api('POST', `/api/t/${tid}/visits`, { memberId: c.id, checkoutRef: newKey('chk').slice(0, 40), quantity: qty }, { idempotencyKey: newKey('visit') });
      await reload();
    } catch (e) {
      const f = e as ApiFailure;
      setMsg(f.code === 'COOLDOWN' ? `${name} was stamped recently. Use Stamp a card to stamp again.` : f.message);
    } finally {
      setBusy(false);
    }
  };
  const del = async () => {
    if (!(await confirm.ask('Delete this card?', 'The card and its history go. Their Wallet pass stops updating. This cannot be undone.', 'Delete the card'))) return;
    try {
      await api('POST', `/api/t/${tid}/members/${c.id}/delete`);
      navigate('/app/customers');
    } catch (e) {
      setMsg((e as Error).message);
    }
  };
  const style = { ['--pass-bg' as string]: rev.design.cardColor, ['--pass-ink' as string]: inkOn(rev.design.cardColor), ['--pass-stamp' as string]: rev.design.stampColor, ['--pass-stamp-ink' as string]: inkOn(rev.design.stampColor) };
  return (
    <section aria-labelledby="cd-title" className="k-cd">
      {confirm.node}
      <header className="k-hero k-cd-hero">
        <A className="k-back" href="/app/customers">‹ Customers</A>
        <h1 id="cd-title">{name}</h1>
        <p>{c.visits >= 4 ? 'Regular. ' : ''}{plural(c.visits, 'visit')}. Last here {lastSeen(c.lastVisitAt)}.</p>
        <Coin symbol={<path d="M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V8ZM17 9h2a2 2 0 1 1 0 4h-2" />} />
      </header>
      <div className="k-cd-grid">
        <div className="k-cd-card">
          <section className="k-minicard" style={style} role="group" aria-label="Their card">
            <span className="k-minicard-top">
              <span><small>Stamps</small><b>{shown}/{c.required}</b></span>
              <span className="k-badge" style={{ background: 'var(--pass-stamp)', color: 'var(--pass-stamp-ink)' }}>{ready > 0 ? `${ready} reward ready` : `${c.required - shown} to go`}</span>
            </span>
            <span className="k-slots" style={{ ['--cols' as string]: c.required <= 8 ? Math.min(c.required, 4) : 6 }}>
              {Array.from({ length: c.required }, (_, i) => (
                <span key={i} className="k-slot" data-filled={i < shown} data-last={i === c.required - 1}>
                  {i < shown ? <Glyph s={rev.design.symbol} /> : i === c.required - 1 ? <Glyph s={rev.kind === 'spin' ? 'wheel' : 'gift'} /> : i + 1}
                </span>
              ))}
            </span>
            <span className="k-minicard-foot"><small>{rev.kind === 'spin' ? 'Prizes' : 'Reward'}</small><b>{rev.rewardText}</b></span>
          </section>
          <span className="k-cd-actions">
            <button type="button" className="k-btn k-btn--dark k-btn--block" disabled={busy} onClick={() => give(1)}>Give a stamp</button>
            <button type="button" className="k-btn k-btn--round" disabled={busy} aria-label="Give 2 stamps" onClick={() => give(2)}>+2</button>
            <button type="button" className="k-btn k-btn--round" disabled={busy} aria-label="Give 3 stamps" onClick={() => give(3)}>+3</button>
          </span>
          {msg && <p className="k-banner k-banner--warn" role="status">{msg}</p>}
        </div>
        <dl className="k-cd-stats">
          <div className="k-tile"><dt>Visits</dt><dd className="k-num">{c.visits}</dd></div>
          <div className="k-tile k-tile--mint"><dt>Rewards used</dt><dd className="k-num">{c.rewardsUsed}</dd></div>
          <div className="k-tile k-tile--dark"><dt>Spent with you</dt><dd className="k-num">{cash(c.spendCents)}</dd><dd className="k-help" style={{ color: 'rgba(255,255,255,.7)' }}>Estimate</dd></div>
        </dl>
        <article className="k-tile k-cd-timeline" aria-labelledby="tl-title">
          <h2 id="tl-title" className="k-tile-label" style={{ fontSize: '1.3rem' }}>What happened</h2>
          <ul className="k-rows" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {data.timeline.map((e, i) => {
              const t = eventText(e, c.required);
              return (
                <li key={e.id} className="k-rowitem" style={{ cursor: 'default' }}>
                  <span className="k-grow">
                    <strong>{t.text}</strong>
                    {e.by && <span className="k-muted">by {e.by}</span>}
                  </span>
                  {t.badge && <span className={`k-badge ${t.override ? 'k-badge--warn' : 'k-badge--lime'}`} {...(t.override ? { 'data-hp-id': `${UI.activity.override}-${i + 1}`, title: 'Stamped again inside the wait between stamps, by an owner or manager. Noted in the audit log.' } : {})}>{t.badge}</span>}
                  <span className="k-muted">{ago(e.at)}</span>
                </li>
              );
            })}
          </ul>
        </article>
        <article className="k-tile k-cd-facts" aria-label="Facts">
          <dl className="k-dl">
            <dt>Joined</dt><dd>{new Date(c.joinedAt).toLocaleDateString('en-IE', { day: 'numeric', month: 'short', year: 'numeric' })}</dd>
            <dt>Birthday</dt><dd>{c.birthday ? `${c.birthday.day} ${MONTHS[c.birthday.month - 1]}` : 'Not given'}</dd>
            <dt>Card is in</dt><dd>{c.wallet ? (c.wallet.saved ? (c.wallet.provider === 'mock' ? 'Simulated Wallet' : 'Google Wallet') : 'Not saved yet') : 'Web card only'}</dd>
            <dt>Card number</dt><dd>{c.code}</dd>
            <dt>The last message you sent</dt><dd>{c.lastMessage ?? 'None yet'}</dd>
          </dl>
          {role !== 'staff' && <button type="button" className="k-link k-link--danger" style={{ alignSelf: 'flex-start', marginTop: 12 }} onClick={del}>Delete this card</button>}
        </article>
      </div>
    </section>
  );
}
