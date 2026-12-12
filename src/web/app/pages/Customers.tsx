/** Customers list (search, Show filters in the URL) and customer detail (card, +1/+2/+3, stats, timeline, delete). */
import { useEffect, useState } from 'react';
import { A, navigate, useLocation } from '../../lib/router';
import { api, ApiFailure, newKey } from '../../lib/api';
import { useCash, useShop } from '../shell';
import { Coin, Hero, ago, customerName, lastSeen, plural, useApi, useConfirm } from '../ui';
import { Glyph } from '../pass';
import { Progress } from './Stamp';
import { inkOn } from '../../../shared/schemas/design';

interface Row { id: string; name: string | null; code: string; visits: number; lastVisitAt: number | null; joinedAt: number; stamps: number; required: number; rewardsReady: number; spendCents: number }
interface ListData { counts: { everyone: number; today: number; regular: number }; avgSpendCents: number; members: Row[] }

export function cadence(visits: number, joinedAt: number): string {
  if (visits <= 1) return plural(visits, 'visit');
  const days = Math.max(1, Math.round((Date.now() - joinedAt) / 86400000));
  const every = Math.max(1, Math.round(days / (visits - 1)));
  return `${visits} visits, ${every <= 1 ? 'every day' : `every ${every} days`}`;
}

export function CustomersPage() {
  const { tid, role } = useShop();
  const cash = useCash();
  const { search } = useLocation();
  const status = (search.get('status') ?? 'everyone') as 'everyone' | 'today' | 'regular';
  const [q, setQ] = useState(search.get('q') ?? '');
  const [debounced, setDebounced] = useState(q);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 200);
    return () => clearTimeout(t);
  }, [q]);
  const { data, error } = useApi<ListData>(`/api/t/${tid}/members?status=${status}${debounced ? `&q=${encodeURIComponent(debounced)}` : ''}`, [status, debounced]);
  const setStatus = (s: string) => navigate(`/app/customers${s === 'everyone' ? '' : `?status=${s}`}`, { replace: true });
  const n = data?.members.length ?? 0;
  return (
    <section aria-labelledby="cust-title">
      <header className="k-pagehead">
        <h1 id="cust-title">{data ? plural(status === 'everyone' && !debounced ? data.counts.everyone : n, 'customer') : 'Customers'}</h1>
        {role !== 'staff' && <a className="k-link" href={`/api/t/${tid}/export?format=csv`} download>Download the list</a>}
      </header>
      <div className="k-tile k-custlist">
        <span className="k-actions" style={{ justifyContent: 'space-between' }}>
          <input className="k-input" style={{ maxWidth: 420 }} type="search" placeholder="Find a name" aria-label="Find a customer by name or card number" value={q} onChange={(e) => setQ(e.target.value)} />
          <span className="k-chips" role="group" aria-label="Show">
            {([['everyone', 'Everyone'], ['today', 'Here today'], ['regular', 'Regulars']] as const).map(([k, l]) => (
              <button key={k} type="button" className="k-chip" aria-pressed={status === k} onClick={() => setStatus(k)}>
                {l}<b>{data?.counts[k] ?? ''}</b>
              </button>
            ))}
          </span>
        </span>
        {error && <p className="k-status k-status--err" role="alert">{error}</p>}
        <ul className="k-rows" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {data && n === 0 && <li className="k-empty">{debounced ? 'No one by that name.' : status === 'today' ? 'Nobody has come in yet today.' : status === 'regular' ? 'No regulars yet. A regular is someone on their reference-app.' : 'No customers yet. Share your code and the first one shows up here.'}</li>}
          {data?.members.map((m) => (
            <li key={m.id}>
              <A className="k-rowitem k-custrow" href={`/app/customers/${m.id}`}>
                <strong className="k-cr-name">{customerName(m.name, m.code)}</strong>
                <span className="k-muted k-cr-cad">{cadence(m.visits, m.joinedAt)}</span>
                <span className="k-muted k-cr-last">{lastSeen(m.lastVisitAt)}</span>
                <span className="k-cr-spend">{cash(m.spendCents)}</span>
                {m.rewardsReady > 0 ? <span className="k-badge k-badge--lime">Reward ready</span> : <Progress n={m.stamps} of={m.required} />}
              </A>
            </li>
          ))}
        </ul>
        <p className="k-help">The money is an estimate: {data ? cash(data.avgSpendCents) : '…'} a visit. {role !== 'staff' && <A href="/app/settings" className="k-link">Change it</A>}</p>
      </div>
    </section>
  );
}

interface Detail {
  customer: { id: string; name: string | null; code: string; fullCode: string; visits: number; lastVisitAt: number | null; joinedAt: number; birthday: { month: number; day: number } | null; stamps: number; required: number; rewardsUsed: number; spendCents: number; wallet: { provider: string; saved: boolean } | null; lastMessage: string | null; segment: string };
  timeline: { id: string; kind: string; quantity: number; at: number; by: string | null; meta: Record<string, unknown> }[];
}
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function eventText(e: Detail['timeline'][number], required: number): { text: string; badge?: string } {
  switch (e.kind) {
    case 'join': return { text: 'Got your card' };
    case 'stamp': return { text: e.quantity > 1 ? `Got ${e.quantity} stamps at once` : 'Got a stamp', badge: e.meta.reason === 'double_day' ? 'Double day' : undefined };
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
            {data.timeline.map((e) => {
              const t = eventText(e, c.required);
              return (
                <li key={e.id} className="k-rowitem" style={{ cursor: 'default' }}>
                  <span className="k-grow">
                    <strong>{t.text}</strong>
                    {e.by && <span className="k-muted">by {e.by}</span>}
                  </span>
                  {t.badge && <span className="k-badge k-badge--lime">{t.badge}</span>}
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
