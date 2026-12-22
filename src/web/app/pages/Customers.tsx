/** Customers list (search, Show filters in the URL) and customer detail (card, +1/+2/+3, stats, timeline, delete). */
import { KIND_META } from '../../../shared/card-model';
import { OVERRIDE_LABEL, UI } from '../../../shared/ui-ids';
import { useEffect, useRef, useState } from 'react';
import { A, navigate, useLocation } from '../../lib/router';
import { api, ApiFailure, newKey } from '../../lib/api';
import { clearPending, keepAfterFailure, pendingSlot, takePending } from '../../lib/pendingAction';
import { useCash, useShop, useShopZone } from '../shell';
import { customerName, lastSeen, plural, useApi, useConfirm } from '../ui';
import { renderStampArt } from '../../../shared/proto-card';
import { merchantBranding } from '../desk/protoJoin';
import { CustomerProgrammeCard } from '../desk/ProgrammeFrame';
import { isProgrammeKind, type CustomerCardProgress } from '../desk/protoProgramme';
import { blocksStampFallback } from '../../../shared/schemas/programs';
import { inkOn } from '../../../shared/schemas/design';
import { peopleDay } from '../../../shared/tz';
import '../desk/proto.css';
import '../desk/programme.css';
import '../desk/studio.css';
import './customers.css';

/** progress: kind-correct card progress from GET /members (Challenge "Day 3 of 30", stamps "3 of 8 stamps", visits). */
interface Progress { unit: 'stamps' | 'days' | 'visits'; done: number; total: number | null; rewardsReady: number; label: string }
interface Row { id: string; name: string | null; code: string; visits: number; lastVisitAt: number | null; joinedAt: number; stamps: number; required: number; rewardsReady: number; spendCents: number; progress?: Progress }
interface ListData { counts: Record<'everyone' | 'today' | 'regular' | 'coming_back' | 'new' | 'slipping' | 'quiet', number>; avgSpendCents: number; members: Row[]; total: number; page: number; statusCounts: Record<Exclude<VisitStatus, 'all'>, number> }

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
const SORTS = [['recent', 'Recent visit'], ['name', 'Name'], ['stamps', 'Most stamps']] as const;
const VISIT_STATUSES = [['all', 'Any visit or reward status'], ['ready', 'Reward ready'], ['today', 'Here today'], ['repeat', 'Repeat guests'], ['vip', 'VIP']] as const;
type VisitStatus = typeof VISIT_STATUSES[number][0];
const TONES = ['green', 'violet', 'coral'];

export function CustomersPage() {
  const { tid, role } = useShop();
  const cash = useCash();
  const { search } = useLocation();
  const raw = search.get('status') ?? 'everyone';
  const status = (GROUPS.some(([k]) => k === raw) ? raw : 'everyone') as Status;
  const [q, setQ] = useState(search.get('q') ?? '');
  const [debounced, setDebounced] = useState(q);
  const sort = SORTS.find(([k]) => k === search.get('sort'))?.[0] ?? 'recent';
  const visitStatus = VISIT_STATUSES.find(([k]) => k === search.get('visitStatus'))?.[0] ?? 'all';
  const [page, setPage] = useState(1);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 200);
    return () => clearTimeout(t);
  }, [q]);
  const query = new URLSearchParams({ status, sort, visitStatus, page: String(page) });
  if (debounced.trim()) query.set('q', debounced.trim());
  const path = `/api/t/${tid}/members?${query}`;
  const [result, setResult] = useState<{ path: string; data?: ListData; error?: string }>();
  useEffect(() => {
    const request = new AbortController();
    api<ListData>('GET', path, undefined, { signal: request.signal }).then(
      (data) => { if (!request.signal.aborted) setResult({ path, data }); },
      (e: Error) => { if (!request.signal.aborted) setResult({ path, error: e.message }); },
    );
    return () => request.abort();
  }, [path]);
  const current = result?.path === path ? result : undefined;
  const data = current?.data;
  const error = current?.error;
  const setOption = (key: string, value: string, defaultValue: string) => {
    const next = new URLSearchParams(search);
    if (value === defaultValue) next.delete(key); else next.set(key, value);
    setPage(1);
    navigate(`/app/customers${next.size ? `?${next}` : ''}`, { replace: true });
  };
  const rows = data?.members ?? [];
  const matched = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(matched / PAGE));
  const cur = data?.page ?? 1;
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
              <label className="hp-ops-search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="m20 20-4.2-4.2M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z" /></svg><input id="desk-search" type="search" aria-label="Find a customer by name or card number" placeholder="Find a name or card number" maxLength={40} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></label>
              <label className="hp-ops-sort">Sort by<select id="desk-customer-sort" aria-label="Sort customers" value={sort} onChange={(e) => setOption('sort', e.target.value, 'recent')}>{SORTS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
              <label className="hp-ops-sort hp-customers-status">Visit or reward status<select value={visitStatus} onChange={(e) => setOption('visitStatus', e.target.value, 'all')}>{VISIT_STATUSES.map(([key, label]) => <option key={key} value={key}>{label}{key !== 'all' && data?.statusCounts ? ` (${data.statusCounts[key].toLocaleString('en-IE')})` : ''}</option>)}</select></label>
            </div>
            <p className="hp-customers-group-label" id="hp-customers-group-label">Quick groups</p>
            <div className="hp-ops-directory-filters" role="group" aria-labelledby="hp-customers-group-label">
              {GROUPS.map(([k, l]) => <button key={k} type="button" data-desk-filter={k} aria-pressed={status === k} onClick={() => setOption('status', k, 'everyone')}>{l} <span>{data?.counts[k] ?? ''}</span></button>)}
            </div>
            <p className="hp-customers-group-note"><strong>{group[1]}</strong> · {data ? plural(matched, 'customer') : 'Loading…'}{group[2] ? ` · ${group[2]}` : ''}</p>
            {error && <p className="k-status k-status--err" role="alert">{error}</p>}
            <div id="hp-ops-customer-results" aria-busy={!current}>
              {!current ? <p className="hp-ops-directory-empty" role="status">Loading customers…</p> : error ? null : rows.length === 0 ? (
                <p className="hp-ops-directory-empty" role="status">{debounced || visitStatus !== 'all' || status !== 'everyone' ? 'No customers match. Try a different group, filter or search.' : 'No customers yet. Share your code and the first one shows up here.'}</p>
              ) : (
                <>
                  <div className="hp-ops-directory-labels" aria-hidden="true"><span>Customer</span><span>Visits</span><span>Last visit</span><span>Estimated spend</span><span>Card progress</span></div>
                  <ul className="customer-rows hp-ops-directory-rows">
                    {rows.map((m, i) => {
                      const name = customerName(m.name, m.code);
                      const pr = m.progress;
                      const pct = pr && pr.total ? Math.max(0, Math.min(100, Math.round((100 * pr.done) / Math.max(1, pr.total)))) : Math.max(0, Math.min(100, Math.round((100 * m.stamps) / Math.max(1, m.required))));
                      return (
                        <li key={m.id}>
                          <A className="hp-ops-directory-main" href={`/app/customers/${m.id}`}>
                            <span className="hp-ops-dir-person"><span className="hp-ops-dir-avatar" data-tone={TONES[i % 3]} aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span><span className="hp-ops-dir-name"><span className="hp-directory-title"><strong>{name}</strong>{m.visits >= 4 && <span className="hp-directory-tier">{m.visits >= 10 ? 'VIP' : 'Regular'}</span>}</span><small>{m.code}</small></span></span>
                            <span className="hp-ops-dir-visits">{cadence(m.visits, m.joinedAt)}</span>
                            <span className="hp-ops-dir-last">{lastSeen(m.lastVisitAt)}</span>
                            <span className="hp-ops-dir-spend"><span className="sr-only">Estimated spend </span>{cash(m.spendCents)}</span>
                            <span className="hp-ops-dir-reward">{m.rewardsReady > 0 ? <b className="hp-ops-badge is-ready">Reward ready</b> : <><small>{pr ? (pr.unit === 'days' ? `Day ${pr.done}/${pr.total}` : pr.unit === 'visits' ? pr.label : `${pr.done}/${pr.total} stamps`) : `${m.stamps}/${m.required} stamps`}</small>{(!pr || pr.total) && <span className="hp-ops-dir-track" aria-hidden="true"><i style={{ width: `${pct}%` }} /></span>}</>}</span>
                          </A>
                          <A className="hp-ops-directory-counter" href={`/app/customers/${m.id}#stamp`} aria-label={`Stamp ${name}'s card`} title="Stamp this card">→</A>
                        </li>
                      );
                    })}
                  </ul>
                  <div className="customer-pagination">
                    <p role="status">{`${((cur - 1) * PAGE + 1).toLocaleString('en-IE')}–${((cur - 1) * PAGE + rows.length).toLocaleString('en-IE')} of ${matched.toLocaleString('en-IE')}`}</p>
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
  customer: { id: string; name: string | null; code: string; fullCode: string; visits: number; lastVisitAt: number | null; joinedAt: number; birthday: { month: number; day: number } | null; stamps: number; required: number; rewardsUsed: number; spendCents: number; wallet: { provider: string; saved: boolean; savedAt?: string | null } | null; progress?: Progress; carriedRewards?: number; lastMessage: string | null; segment: string; gift?: { id: string; text: string; atStamp: number } | null;
    /** ROADMAP-2 Phase 1: the two separate consents (ISO times; null = not given or withdrawn). Older servers omit it. */
    consent?: { details: string | null; marketing: string | null; marketingVersion: string | null } };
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
    case 'bonus': return { text: e.meta.reason === 'welcome' || e.meta.source === 'welcome' ? 'Got the welcome stamp' : e.quantity > 1 ? `Got ${e.quantity} bonus stamps` : 'Got a bonus stamp' };
    default: return { text: e.kind.replace(/_/g, ' ') };
  }
  void required;
}

/** Message labels the customer page shows for each type (API: src/worker/services/member-history.ts). */
export const MESSAGE_TYPE_LABEL: Record<string, string> = {
  message: 'Message', everyone: 'Message to everyone', notice: 'Service notice', welcome: 'Welcome (automatic)', birthday: 'Birthday (automatic)',
  slipping_away: 'Slipping away (automatic)', win_back: 'Win back (automatic)', review_request: 'Review ask (automatic)', reward_alert: 'Reward ready alert',
  streak_reminder: 'Streak reminder (automatic)', automatic: 'Automatic message',
};
const STATUS_LABEL: Record<string, string> = { queued: 'Queued', sent: 'Sent', failed: 'Failed', skipped: 'Not sent', withdrawn: 'Withdrawn' };
interface MessageRow { id: string; at: number; atIso: string; sentAt: string | null; channel: string; type: string; text: string | null; status: string; alert: boolean; reason: string | null }
interface ActivityRow { id: string; kind: string; quantity: number; at: number; atIso: string; by: string | null; meta: Record<string, unknown> }
const MESSAGE_PAGE = 5; // the prototype's profilePageSize
const ACTIVITY_PAGE = 5;

/** Prototype profileIcons (customer.js): visits, rewards, joined, wallet, birthday, arrow, other. */
const PROFILE_ICONS: Record<string, string> = {
  visits: 'M5 4h6v6H8v3H4V8h1zm10 6h5v5h1v5h-5v-3h-3v-4h2z',
  rewards: 'M3 9h18v5H3zm2 5v8h14v-8M12 9v13m0-13C5 9 5 2 9 3c2 0 3 6 3 6zm0 0c7 0 7-7 3-6-2 0-3 6-3 6z',
  purchases: 'M8 3h8v2h3v3h2v8h-2v3h-3v2H8v-2H5v-3H3V8h2V5h3zm4 5v8',
  joined: 'M5 5h14v15H5zm0 5h14M8 3v4m8-4v4',
  wallet: 'M3 6h16v13H3zm16 4h3v5h-7v-5zm-2 2.5h.2',
  birthday: 'M4 13h16v8H4zm2-3v3m6-4v4m6-3v3M5 16c2 4 5-2 7 0s5 2 7 0',
  arrow: 'M6 18 18 6M6 6h12v12',
  other: 'M6 4h12v16H6zm3 5h6m-6 4h6m-6 4h3',
};
function ProfileIcon({ k }: { k: string }) {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PROFILE_ICONS[k] ?? PROFILE_ICONS.other} /></svg>;
}
type Filter = 'all' | 'visits' | 'rewards';
const FILTERS: [Filter, string][] = [['all', 'All'], ['visits', 'Visits'], ['rewards', 'Rewards']];
const historyTime = (ms: number, timeZone: string) => new Intl.DateTimeFormat('en-IE', { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(ms);

/** Paged history from one of the customer page APIs (keyset cursor; newest first). */
function useHistory<T>(path: string | null, limit: number) {
  type Page = { rows: T[]; next: string | null };
  type History = { key: string | null; pages: Page[]; page: number; error: string | null; busy: boolean };
  const blank = (key: string | null): History => ({ key, pages: [], page: 0, error: null, busy: Boolean(key) });
  const [state, set] = useState<History>(() => blank(path));
  const request = useRef<AbortController | null>(null);
  const current = state.key === path ? state : blank(path);
  const load = async (cursor: string | null, replace: boolean) => {
    if (!path) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    set((p) => ({ ...(p.key === path ? p : blank(path)), busy: true, error: null }));
    const q = new URLSearchParams({ limit: String(limit) });
    if (cursor) q.set('cursor', cursor);
    try {
      const r = await api<{ nextCursor: string | null; messages?: T[]; activity?: T[] }>('GET', `${path}${path.includes('?') ? '&' : '?'}${q}`, undefined, { signal: controller.signal });
      if (controller.signal.aborted) return;
      const next = { rows: r.messages ?? r.activity ?? [], next: r.nextCursor };
      set((p) => ({ key: path, pages: replace ? [next] : [...p.pages, next], page: replace ? 0 : p.pages.length, busy: false, error: null }));
    } catch (e) {
      // A failed Older request leaves the current page visible so it can be retried.
      if (!controller.signal.aborted) set((p) => ({ ...p, busy: false, error: (e as Error).message }));
    }
  };
  useEffect(() => {
    set(blank(path));
    void load(null, true);
    return () => request.current?.abort();
  }, [path, limit]); // eslint-disable-line react-hooks/exhaustive-deps
  const cur = current.pages[current.page];
  const go = (to: number) => {
    if (current.busy || to < 0) return;
    if (current.pages[to]) set((p) => ({ ...p, page: to, error: null }));
    else if (to === current.page + 1 && cur?.next) void load(cur.next, false);
  };
  return { ...current, rows: cur?.rows ?? [], hasOlder: Boolean(cur?.next), go, reload: () => load(null, true) };
}

/** "Messages": everything this card was sent, newest first, five at a time (prototype huhProfileMessageHistory). */
function MemberMessages({ path, name }: { path: string; name: string }) {
  const h = useHistory<MessageRow>(path, MESSAGE_PAGE);
  const tz = useShopZone();
  const { rows, page } = h;
  const first = page * MESSAGE_PAGE + 1;
  const icon = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3" /><path d="m4 7 8 6 8-6" /></svg>;
  const empty = h.pages.length > 0 && page === 0 && rows.length === 0;
  return (
    <section className="desk-panel hp-member-message-history" aria-labelledby="hp-member-message-title" data-hp-id={UI.customerDetail.messages.panel}>
      <div className="hp-member-message-head">
        <div className="hp-member-heading"><h2 id="hp-member-message-title">Messages</h2>{rows.length > 0 && <span className="hp-member-total">Newest first</span>}</div>
        <A className="hp-member-history-link" href="/app/messages/history">View history <span aria-hidden="true">›</span></A>
      </div>
      {h.error && <p className="k-status k-status--err" role="alert">{h.error}</p>}
      {h.error && h.pages.length === 0 && <button type="button" className="desk-btn desk-btn-alt" onClick={() => void h.reload()}>Try again</button>}
      {empty ? (
        <div className="hp-member-message-empty" data-hp-id={UI.customerDetail.messages.empty}><span className="hp-member-message-icon" aria-hidden="true">{icon}</span><div><strong>No messages for {name} yet</strong><p>Messages to this customer will appear here.</p></div></div>
      ) : (
        <>
          <ul className="hp-member-message-rows" aria-label={`Messages to ${name}`} aria-busy={h.busy}>
            {rows.map((x) => (
              <li key={x.id} data-hp-history-row={x.id} data-hp-id={UI.customerDetail.messages.row} data-type={x.type}>
                <span className="hp-member-message-icon" aria-hidden="true">{icon}</span>
                <div className="hp-member-message-copy">
                  <strong>{MESSAGE_TYPE_LABEL[x.type] ?? 'Message'}</strong>
                  <p>{x.text ?? 'Text not kept for messages sent before 15 Dec 2026.'}</p>
                  <small>Wallet <span aria-hidden="true">·</span> <time dateTime={x.atIso} title={x.atIso}>{historyTime(x.at, tz)}</time>{x.alert ? <> <span aria-hidden="true">·</span> with an alert</> : null}{x.reason ? <> <span aria-hidden="true">·</span> {x.reason}</> : null}</small>
                </div>
                <b className="hp-wallet-history-state hp-member-message-status" data-state={STATUS_LABEL[x.status] ?? x.status}>{STATUS_LABEL[x.status] ?? x.status}</b>
              </li>
            ))}
          </ul>
          {(rows.length > 0 || page > 0) && (
            <footer className="hp-member-message-footer">
              <span role="status" tabIndex={-1} data-hp-member-page-range data-hp-id={UI.customerDetail.messages.range}>{rows.length ? `Showing ${first}–${first + rows.length - 1}` : ''}</span>
              {(page > 0 || h.hasOlder) && (
                <nav aria-label="Message history pages"><span className="hp-profile-page">Page {page + 1}</span>
                  <button type="button" className="desk-btn desk-btn-alt" data-hp-page-dir="newer" data-hp-id={UI.customerDetail.messages.newer} disabled={page === 0 || h.busy} onClick={() => h.go(page - 1)}>‹ Newer</button>
                  <button type="button" className="desk-btn desk-btn-alt" data-hp-page-dir="older" data-hp-id={UI.customerDetail.messages.older} disabled={!h.hasOlder || h.busy} onClick={() => h.go(page + 1)}>Older ›</button>
                </nav>
              )}
            </footer>
          )}
        </>
      )}
    </section>
  );
}

/**
 * The owner's customer page, PORTED from the prototype's member view (chatgpt/dist/customer.js deskCustomer: header,
 * bento with the loyalty card and the till on the left; activity shortcuts, member details, "What happened" and
 * "Messages" on the right). Markup and class names are the prototype's, so desk/proto.css draws it. Real wiring: the
 * card's detail (/members/:id), its paged stamp/visit history (/members/:id/activity) and the messages it was sent
 * (/members/:id/messages, owners and managers).
 */
export function CustomerDetailPage({ id }: { id: string }) {
  const { tid, role, program } = useShop();
  const cash = useCash();
  const rev = program!.revision!;
  const { data, error, reload } = useApi<Detail>(`/api/t/${tid}/members/${id}`, [id]);
  const tz = useShopZone();
  const [filter, setFilter] = useState<Filter>('all');
  const activity = useHistory<ActivityRow>(`/api/t/${tid}/members/${id}/activity?filter=${filter}`, ACTIVITY_PAGE);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState('');
  const confirm = useConfirm();
  if (error) return <p className="k-status k-status--err" role="alert">{error === 'Customer not found' ? 'This customer is not in your shop.' : error}</p>;
  if (!data) return <p aria-busy="true">Loading…</p>;
  const c = data.customer;
  const name = customerName(c.name, c.code);
  const ready = Math.floor(c.stamps / c.required);
  const shown = ready > 0 ? c.required : c.stamps % c.required;
  const previewOnly = blocksStampFallback(rev.kind);
  const stampKind = rev.kind === 'stamps';
  // card-section fix 3: card faces show the card's own name (falls back to the shop name)
  const faceName = (rev as { cardName?: string }).cardName ?? rev.shopName;
  // a challenge card checks in at the counter; it never takes stamps (POST /visits answers CARD_KIND_NO_STAMPS)
  const checkInKind = rev.kind === 'challenge';
  const giftMark = c.gift ? { at: c.gift.atStamp, text: c.gift.text, status: 'reached' as const } : undefined;
  const give = async (qty: 1 | 2 | 3) => {
    setBusy(true);
    setMsg(null);
    // Hotfix 22 Dec 2026 (counter refresh gap): an unanswered press (a 503 can arrive after the stamp committed) is kept
    // per shop + customer in sessionStorage, so the next press, also after a page refresh, is the same checkout. After
    // 2 minutes the next press reconciles that checkout (same ref, new key) instead of starting a new one.
    const slot = pendingSlot(tid, c.id);
    const p = takePending(slot, { qty }, () => ({ key: newKey('visit'), ref: newKey('chk').slice(0, 40) }));
    try {
      const r = await api<{ duplicate?: boolean }>('POST', `/api/t/${tid}/visits`, { memberId: c.id, checkoutRef: p.ref, quantity: qty }, { idempotencyKey: p.key });
      clearPending(slot);
      // an unanswered earlier press that had committed: say so instead of looking like a new stamp (no second stamp)
      if (r.duplicate) setMsg(`${name}'s earlier stamp was already saved, so nothing extra was added. If this is a new visit, stamp again.`);
      await reload();
      await activity.reload();
    } catch (e) {
      const f = e as ApiFailure;
      const keep = keepAfterFailure(f);
      if (!keep) clearPending(slot);
      setMsg(f.code === 'COOLDOWN' ? `${name} was stamped recently. Use Stamp a card to stamp again.` : keep ? `${f.message} Press the same stamp again: it finishes this one and never adds a second.` : f.message);
    } finally {
      setBusy(false);
    }
  };
  const giveGift = async () => {
    if (!c.gift || busy) return;
    setBusy(true);
    setMsg(null);
    try {
      await api('POST', `/api/t/${tid}/members/${c.id}/gift/use`, { giftId: c.gift.id });
      setMsg(`${c.gift.text} given to ${name}. Stamps unchanged.`);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      await reload();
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
  const copy = async () => {
    try { await navigator.clipboard.writeText(c.fullCode); setCopied('Card number copied.'); } catch { setCopied('Card number selected. Use your device’s copy command.'); (document.getElementById('profile-card-number') as HTMLInputElement | null)?.select(); }
  };
  const tier = c.visits >= 10 ? 'VIP' : c.visits >= 4 ? 'Regular' : c.visits >= 2 ? 'Returning' : 'New';
  const { rows: shownRows, page: activityPage } = activity;
  const firstEvent = activityPage * ACTIVITY_PAGE + 1;
  const lastVisit = c.lastVisitAt;
  const mark = (name.trim()[0] ?? 'H').toUpperCase();
  const style = { ['--pass-bg' as string]: rev.design.cardColor, ['--pass-ink' as string]: inkOn(rev.design.cardColor), ['--pass-stamp' as string]: rev.design.stampColor, ['--pass-stamp-ink' as string]: inkOn(rev.design.stampColor) };
  const kpis: [Filter | 'spend', string, string, string, string][] = [
    ['visits', 'Visits', String(c.visits), 'View visits', UI.customerDetail.kpi.visits],
    ['rewards', 'Rewards used', String(c.rewardsUsed), 'View rewards', UI.customerDetail.kpi.rewards],
    ['spend', 'Spend with you', cash(c.spendCents), 'Estimate', UI.customerDetail.kpi.spend],
  ];
  const detail = (key: string, value: string, symbol: string, hpId?: string) => <div {...(hpId ? { 'data-hp-id': hpId } : {})}><ProfileIcon k={symbol} /><dl><dt>{key}</dt><dd>{value}</dd></dl></div>;
  return (
    <div className="hp-desk hp-customer-detail" data-hp-id={UI.customerDetail.page}>
      {confirm.node}
      <div className="desk-shell dark-desk"><div className="dark-main"><div className="desk-workarea" data-desk-page="customer"><div className="desk-content">
        <section className="hp-ops hp-ops-profile" aria-labelledby="cd-title">
          <div className="profile-head">
            <A className="profile-crumb" href="/app/customers" data-hp-id={UI.customerDetail.back}><span aria-hidden="true">‹</span> Customers</A>
            <div><span className="desk-avatar" data-tone="green" aria-hidden="true">{mark}</span><h1 id="cd-title" tabIndex={-1} data-hp-id={UI.customerDetail.name}>{name}</h1><span className="desk-pill">{tier}</span></div>
          </div>
          <div className="profile-bento">
            <div className="profile-left">
              <section className="desk-panel profile-card-panel" data-hp-id={UI.customerDetail.card.panel}>
                <h2>Loyalty card</h2>
                <div className="profile-pass" role="group" aria-label="Their card" style={style}>
                  <div className="profile-brand"><strong>{faceName}</strong>
                    {/* nosemgrep: react-dangerouslysetinnerhtml -- reviewed: merchantBranding() escapes the logo URL (esc via safeImageUrl) and draws constant symbol paths */}
                    <span className="profile-brand-mark" aria-hidden="true" dangerouslySetInnerHTML={{ __html: merchantBranding({ name: faceName, reward: rev.rewardText, count: c.required, design: rev.design, logoUrl: rev.logoUrl }) }} />
                  </div>
                  {stampKind ? (
                    // nosemgrep: react-dangerouslysetinnerhtml -- reviewed: renderStampArt (shared/proto-card.ts bandSvg) escapes the shop name and logo URL and takes only checked colours; proven by tests/unit/proto-markup-xss.test.ts
                    <span className="profile-stamp-art" dangerouslySetInnerHTML={{ __html: renderStampArt({ design: rev.design, n: shown, count: c.required, shopName: faceName, logoUrl: rev.logoUrl, previewGift: giftMark }) }} />
                  ) : isProgrammeKind(rev.kind) ? (
                    <CustomerProgrammeCard kind={rev.kind} config={rev.config} design={rev.design} shopName={faceName} logoUrl={rev.logoUrl} member={c.name || name} code={c.fullCode} progress={{ visits: c.visits, filled: Math.min(c.stamps, c.required), gift: giftMark, challenge: (c as { challenge?: CustomerCardProgress['challenge'] }).challenge ?? null }} />
                  ) : null}
                  <div className="profile-card-progress"><strong>{c.progress && c.progress.unit !== 'stamps' ? c.progress.label : stampKind || rev.kind === 'spin' ? `${shown} of ${c.required} stamps` : plural(c.visits, 'visit')}</strong><span>{ready > 0 && stampKind ? `${ready} reward ready` : rev.rewardText}</span></div>
                </div>
                <div className="profile-number">
                  <label htmlFor="profile-card-number">Card number</label>
                  <input id="profile-card-number" readOnly value={c.fullCode} data-hp-id={UI.customerDetail.card.number} />
                  <button className="desk-btn desk-btn-alt" type="button" onClick={() => void copy()} data-hp-id={UI.customerDetail.card.copy}>{copied.startsWith('Card number copied') ? 'Copied' : 'Copy'}</button>
                </div>
                <p className="sr-only" role="status">{copied}</p>
              </section>
              <section className="desk-panel profile-till" data-hp-id={UI.customerDetail.till.panel}>
                <h2>At the till</h2>
                {!previewOnly && checkInKind && <p><A className="desk-btn" href="/app/stamp" data-hp-id={UI.customerDetail.till.counter}>Check in at the counter</A></p>}
                {!previewOnly && !checkInKind && <div className="profile-stamp-buttons">
                  <button type="button" className="desk-btn" aria-label="Give a stamp" disabled={busy} onClick={() => void give(1)} data-hp-id={UI.customerDetail.till.give1}>+1 stamp</button>
                  <button type="button" className="desk-btn desk-btn-alt" aria-label="Give 2 stamps" disabled={busy} onClick={() => void give(2)} data-hp-id={UI.customerDetail.till.give2}>+2</button>
                  <button type="button" className="desk-btn desk-btn-alt" aria-label="Give 3 stamps" disabled={busy} onClick={() => void give(3)} data-hp-id={UI.customerDetail.till.give3}>+3</button>
                </div>}
                {!previewOnly && c.gift && (
                  <div className="k-banner k-banner--ok" role="status" data-testid="profile-gift">
                    <span className="k-grow">Gift ready: {c.gift.text}</span>
                    <button className="desk-btn" type="button" disabled={busy} onClick={() => void giveGift()}>Give the gift</button>
                  </div>
                )}
                <div className="profile-till-hint"><p>{previewOnly ? `${KIND_META[rev.kind].name} is design-only. Checkout actions are unavailable.` : ready > 0 && stampKind ? 'Reward ready. Redeem it at Stamp a card.' : checkInKind ? 'A challenge card counts days: check them in once a day at the counter.' : 'Give stamps after payment.'}</p></div>
                {msg && <p className="k-banner k-banner--warn" role="status">{msg}</p>}
                {role !== 'staff' && <button className="profile-delete" type="button" onClick={() => void del()} data-hp-id={UI.customerDetail.till.delete}>Delete card</button>}
              </section>
            </div>
            <div className="profile-right">
              <div className="profile-kpis" aria-label="Customer activity shortcuts">
                {kpis.map(([k, label, value, act, hp]) => (
                  <button key={k} type="button" data-profile-filter={k} data-profile-kpi="" aria-pressed={k === filter} disabled={k === 'spend'} data-hp-id={hp}
                    onClick={() => { if (k === 'spend') return; setFilter(k); if (matchMedia('(max-width:760px)').matches) document.getElementById('profile-activity-heading')?.scrollIntoView({ block: 'start' }); }}>
                    <span className="profile-kpi-icon"><ProfileIcon k={k === 'spend' ? 'purchases' : k} /></span>
                    <span className="profile-kpi-text"><span>{label}</span><strong>{value}</strong></span>
                    <small>{act}{k !== 'spend' && <span aria-hidden="true"><ProfileIcon k="arrow" /></span>}</small>
                  </button>
                ))}
              </div>
              <section className="desk-panel profile-details" data-hp-id={UI.customerDetail.details}>
                <h2>Member details</h2>
                <div>
                  {detail('Joined', new Date(c.joinedAt).toLocaleDateString('en-IE', { day: 'numeric', month: 'short', year: 'numeric' }), 'joined')}
                  {detail('Birthday', c.birthday ? `${c.birthday.day} ${MONTHS[c.birthday.month - 1]}` : 'Not shared', 'birthday')}
                  {detail('Wallet', c.wallet ? (c.wallet.saved ? (c.wallet.provider === 'mock' ? 'Simulated Wallet' : 'Google Wallet') : 'Not saved yet') : 'Web card only', 'wallet')}
                  {c.consent && detail('Offers', c.consent.marketing ? `Agreed ${peopleDay(c.consent.marketing.slice(0, 10))}` : 'Not agreed: gets no offers or messages', 'other', UI.customerDetail.consent.marketing)}
                  {c.consent && detail('Details kept', c.consent.details ? `Agreed ${peopleDay(c.consent.details.slice(0, 10))}` : 'No details kept', 'other', UI.customerDetail.consent.details)}
                </div>
              </section>
              <section className="desk-panel profile-history" data-hp-id={UI.customerDetail.activity.panel}>
                <div>
                  <div><h2 tabIndex={-1} id="profile-activity-heading">What happened</h2><p>{lastVisit ? `Last visit ${lastSeen(lastVisit)}` : 'No paid visits yet.'}</p></div>
                  <div className="desk-filter" role="group" aria-label="Filter customer activity">
                    {FILTERS.map(([k, l]) => <button key={k} type="button" data-profile-filter={k} aria-pressed={k === filter} onClick={() => setFilter(k)} data-hp-id={`${UI.customerDetail.activity.filter}-${k}`}>{l}</button>)}
                  </div>
                </div>
                <div id="profile-activity" aria-busy={activity.busy}>
                  {activity.error && <p className="k-status k-status--err" role="alert">{activity.error}</p>}
                  {shownRows.length ? (
                    <ol className="profile-timeline">
                      {shownRows.map((e, i) => {
                        const t = eventText(e, c.required);
                        const kind = ['redeem', 'redeem_reversal', 'prize'].includes(e.kind) ? 'rewards' : ['stamp', 'stamp_reversal'].includes(e.kind) ? 'visits' : 'other';
                        return (
                          <li key={e.id} data-hp-id={UI.customerDetail.activity.row}>
                            <span className="profile-timeline-icon" data-kind={kind}><ProfileIcon k={kind} /></span>
                            <div><strong>{t.text}</strong>{(e.by || t.badge) && <small>{e.by && <>{`by ${e.by}`}{t.badge && ' '}</>}{t.badge && <span className={`k-badge ${t.override ? 'k-badge--warn' : 'k-badge--lime'}`} {...(t.override ? { 'data-hp-id': `${UI.activity.override}-${i + 1}`, title: 'Stamped again inside the wait between stamps, by an owner or manager. Noted in the audit log.' } : {})}>{t.badge}</span>}</small>}</div>
                            <time dateTime={e.atIso} title={e.atIso}>{historyTime(e.at, tz)}</time>
                          </li>
                        );
                      })}
                    </ol>
                  ) : activity.pages.length ? <p className="desk-empty">No {filter === 'all' ? 'activity' : filter === 'visits' ? 'visits' : 'reward activity'} yet for this card.</p> : !activity.error ? <p role="status">Loading…</p> : <button type="button" className="desk-btn desk-btn-alt" onClick={() => void activity.reload()}>Try again</button>}
                  {shownRows.length > 0 && <footer className="hp-member-message-footer hp-profile-activity-footer">
                    <span role="status">Showing {firstEvent}–{firstEvent + shownRows.length - 1}</span>
                    {(activityPage > 0 || activity.hasOlder) && <nav aria-label="Activity history pages">
                      <span className="hp-profile-page">Page {activityPage + 1}</span>
                      <button type="button" className="desk-btn desk-btn-alt" disabled={activityPage === 0 || activity.busy} onClick={() => activity.go(activityPage - 1)}>‹ Newer</button>
                      <button type="button" className="desk-btn desk-btn-alt" data-hp-id={UI.customerDetail.activity.older} disabled={!activity.hasOlder || activity.busy} onClick={() => activity.go(activityPage + 1)}>Older ›</button>
                    </nav>}
                  </footer>}
                </div>
              </section>
              {role !== 'staff' && <MemberMessages path={`/api/t/${tid}/members/${c.id}/messages`} name={name} />}
            </div>
          </div>
        </section>
      </div></div></div></div>
    </div>
  );
}
