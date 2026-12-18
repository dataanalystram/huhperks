/**
 * Messages: lock-screen composer (audience, message, offer, schedule) with a live preview, automatic
 * messages (slipping away, birthday, limits) and saved messages. Send = Google Wallet addMessage (everyone: on the
 * card class; a segment: on each saved pass). In mock mode it goes to the simulated wallet and the page says so.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { OfferExpiry } from './OfferExpiry';
import { isDay, previewClockParts, shiftDay } from '../../../shared/report';
import { SYMBOLS } from '../pass';
import { inkOn } from '../../../shared/schemas/design';
import { api } from '../../lib/api';
import { navigate, useLocation } from '../../lib/router';
import { UI } from '../../../shared/ui-ids';
import { useCash, useCurrency, useShop, useShopZone } from '../shell';
import { ago, plural, useApi, useConfirm, useSaver } from '../ui';
import '../desk/proto.css';
import '../desk/studio.css';
import { CAMPAIGN_OFFER_VALUE_MAX, campaignOffer, campaignOfferFirstDay, campaignOfferTimingIssue, type Audience, type CampaignOffer, type Settings } from '../../../shared/schemas/settings';
import { WALLET_LIMITS, notificationBody, notificationTitle } from '../../../shared/wallet-rules';

/**
 * Google's notification limits (brand guidelines): body < 40 characters collapsed, < 80 expanded. The counter counts
 * the exact body that is sent (message + offer line) and blocks sending at 80.
 */
const ToolIcon = ({ d, children }: { d?: string; children?: ReactNode }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d && <path d={d} />}{children}</svg>;

/**
 * The lock screen shows the viewer's own clock (prototype previewClockParts): their locale, time zone and 12/24-hour
 * habit, refreshed on the minute and when the tab comes back. src/shared/report.ts holds the rule (unit-tested).
 */
function PreviewClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer = 0;
    const tick = () => { const d = new Date(); setNow(d); window.clearTimeout(timer); timer = window.setTimeout(tick, 60000 - (d.getTime() % 60000) + 25); };
    tick();
    const vis = () => { if (!document.hidden) tick(); };
    document.addEventListener('visibilitychange', vis);
    window.addEventListener('pageshow', tick);
    return () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', vis); window.removeEventListener('pageshow', tick); };
  }, []);
  const c = previewClockParts(now);
  return (
    <div className="hp-campaign-clock" data-hp-preview-clock>
      <span data-clock-date>{c.date}</span>
      <time dateTime={now.toISOString()}><strong data-clock-face>{c.face}</strong><small data-clock-period hidden={!c.period}>{c.period}</small></time>
    </div>
  );
}

export function NotifyCounter({ text, id }: { text: string; id: string }) {
  const n = text.length;
  const max = WALLET_LIMITS.notifyExpanded - 1;
  const over = n > max;
  const long = !over && n >= WALLET_LIMITS.notifyCollapsed;
  return (
    <small id={id} className="k-help" role="status" aria-live="polite" data-over={over || undefined} data-long={long || undefined}>
      {n}/{max} characters{over ? ' — too long for a Wallet notification. Shorten it to send.' : long ? ' — fine; the collapsed alert shows the first 39.' : ''}
    </small>
  );
}

const AUD_LABEL: Record<Audience, string> = {
  everyone: 'Everyone', new: 'New', regulars: 'Regulars', close_to_reward: 'Close to a reward', one_away: 'One stamp away', reward_waiting: 'Reward waiting',
  slipping_away: 'Slipping away', no_visit_14: 'No visit in 14 days', no_visit_30: 'No visit in 30 days', no_visit_60: 'No visit in 60 days', no_visit_90: 'No visit in 90 days', birthday_month: 'Birthday this month',
};
const FIRST: Audience[] = ['everyone', 'reward_waiting', 'slipping_away'];
const TEMPLATES: [string, string][] = [
  // Under 40 characters so the collapsed lock-screen alert shows all of it, with room for an offer line (< 80 total).
  ['Rainy day', 'Grey out there? Warm up with us today.'],
  ['Something new', 'Something new is on the counter.'],
  ['We miss you', 'It has been a while! Drop in this week.'],
];
type Offer = CampaignOffer;
interface Data {
  audiences: Record<Audience, number>;
  campaigns: { id: string; status: string; kind?: 'marketing' | 'service'; audience: Audience; message: string; title?: string | null; offer: Offer | null; sendAt: number | null; keepDays?: number; updatedAt: number; sentAt: number | null; withdrawnAt?: number | null; delivered: number; offersUsed?: number }[];
  history?: { page: number; pageSize: number; total: number; pages: number };
  serviceNotice?: { allowed: boolean; nextAllowedAt: number | null; everyDays: number };
  automations: Record<string, { enabled: boolean; config: { message: string; bonusStamps?: number; afterDays?: number } }>;
  messaging: Settings['messaging'];
  sending: { live: boolean; mode: 'google' | 'mock' | 'off'; savedPasses: number; note: string };
}

const STATUS_LABEL: Record<string, string> = { draft: 'Draft', scheduled: 'Scheduled', sending: 'Sending', sent: 'Sent', cancelled: 'Cancelled' };
/** The prototype's history states: a sent message is Current while it is still on the cards, then Expired; Withdrawn once taken off. */
function historyState(c: { status: string; sentAt: number | null; keepDays?: number; withdrawnAt?: number | null }, now: number): string {
  if (c.withdrawnAt) return 'Withdrawn';
  if (c.status === 'sent' && c.sentAt) return now < c.sentAt + (c.keepDays ?? 7) * 86_400_000 ? 'Current' : 'Expired';
  return STATUS_LABEL[c.status] ?? c.status;
}
interface SendResult { status: 'sent' | 'sending' | 'scheduled'; reachedPasses: number; skippedNoPass: number; skippedNoConsent?: number; queued: number; notify: boolean; failures: string[] }
function offerLine(o: Offer, cash: (cents: number) => string): string {
  const until = new Date(`${o.lastDay}T12:00:00`).toLocaleDateString('en-IE', { day: 'numeric', month: 'short' });
  const what = o.kind === 'percent_off' ? `${o.value}% off${o.onWhat ? ` ${o.onWhat}` : ''}` : o.kind === 'amount_off' ? `${cash(o.value * 100)} off${o.onWhat ? ` ${o.onWhat}` : ''}` : o.kind === 'free_item' ? `${o.onWhat || 'something'} free` : `${plural(o.value, 'bonus stamp')}`;
  return `${what}, until ${until}`;
}
function inQuiet(m: Settings['messaging'], tz: string, d = new Date()): boolean {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: 'numeric', hour12: false }).format(d)) % 24;
  return m.quietFrom > m.quietUntil ? h >= m.quietFrom || h < m.quietUntil : h >= m.quietFrom && h < m.quietUntil;
}

export function MessagesPage() {
  const { tid, shopName, program } = useShop();
  const tz = useShopZone();
  const cash = useCash();
  const { code: currencyCode } = useCurrency();
  const rev = program!.revision!;
  // v5: the history page is in the URL (/app/messages/history?page=2), so back/forward and links work.
  const loc = useLocation();
  const page = Math.max(1, Number.parseInt(loc.search.get('page') ?? '1', 10) || 1);
  const setPage = (n: number) => navigate(n <= 1 && loc.path !== '/app/messages/history' ? loc.path : `/app/messages/history?page=${n}`);
  const [histStatus, setHistStatus] = useState('');
  const { data, reload } = useApi<Data>(`/api/t/${tid}/campaigns?page=${page}`, [page]);
  const [aud, setAud] = useState<Audience>('everyone');
  const [more, setMore] = useState(false);
  const [msg, setMsg] = useState('');
  const [title, setTitle] = useState('');
  const [titleOpen, setTitleOpen] = useState(false);
  const displayTitle = notificationTitle(title.trim().replace(/\s+/g, ' ') || shopName);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [later, setLater] = useState<string | null>(null);
  const [keep, setKeep] = useState(7);
  // D7: a service notice (terms, closure, opening hours) goes to every saved pass, no offer, one per 30 days.
  const [service, setService] = useState(false);
  const saver = useSaver();
  const confirm = useConfirm();
  const n = service ? data?.sending.savedPasses ?? 0 : data?.audiences[aud] ?? 0;
  const notice = data?.serviceNotice;
  const now = Date.now();
  const when = later === null ? null : new Date(later).getTime();
  const offerMinDay = campaignOfferFirstDay(tz, now, when);
  const offerParsed = offer ? campaignOffer.safeParse(offer) : null;
  const offerError = offer && (offerParsed?.success === false
    ? offerParsed.error.issues[0]?.message
    : campaignOfferTimingIssue(offer, tz, now, when));
  const scheduleError = later !== null && (when === null || !Number.isFinite(when) || when <= now + 60_000)
    ? 'Choose a send time more than one minute from now.' : null;
  const body = notificationBody(msg, offerParsed?.success ? offerParsed.data : null, currencyCode);
  const tooLong = body.length >= WALLET_LIMITS.notifyExpanded;
  const preview = body || 'Your message appears here.';
  const reset = () => { setMsg(''); setTitle(''); setTitleOpen(false); setOffer(null); setLater(null); };
  const payload = () => ({ title: title.trim() || null, kind: service ? 'service' : 'marketing', audience: service ? 'everyone' : aud, message: msg, offer: !service && offerParsed?.success ? offerParsed.data : null, keepDays: keep, sendAt: when });
  const save = () => {
    if (offerError || scheduleError || tooLong || !msg.trim() || saver.busy) return;
    return saver.run(async () => {
      await api('POST', `/api/t/${tid}/campaigns`, payload());
      reset();
      setPage(1);
      await reload();
    }, 'Saved. Find it in your message history.');
  };
  const sendReport = (r: SendResult) =>
    r.status === 'scheduled'
      ? 'Scheduled. It goes out at the time you picked.'
      : `${r.status === 'sent' ? 'Sent' : 'Sending'} to ${plural(r.reachedPasses, 'card')}${r.queued ? ` (${r.queued} more within a few minutes)` : ''}.${r.skippedNoPass ? ` ${plural(r.skippedNoPass, 'person', 'people')} have not saved the card to a wallet yet, so they cannot get it.` : ''}${r.skippedNoConsent ? ` ${plural(r.skippedNoConsent, 'person', 'people')} have not ticked "Send me offers", so they were left out.` : ''}${r.reachedPasses && !r.notify ? ' It was added to their card without a lock-screen alert (quiet hours or the daily limit).' : ''}${r.failures.length ? ' Some could not be reached; try again later.' : ''}`;
  const send = async () => {
    if (!msg.trim() || offerError || scheduleError || tooLong || saver.busy || !data?.sending.live) return;
    const ok = await confirm.ask(
      when ? 'Schedule this message?' : `Send to ${plural(n, 'person', 'people')}?`,
      data?.sending.mode === 'mock' ? 'Test mode: it goes to the simulated wallet only.' : service ? 'Service notice: it goes to everyone who saved your card, without the marketing consent tick. Use it only for real service news (terms, closures, opening hours), never for offers. You can send one every 30 days.' : 'It goes only to customers who ticked "Send me offers" (when they joined or later, on their card page), and appears on their Google Wallet card, with a lock-screen alert unless it is quiet hours. You can hide it later, but not unsend the alert.',
      when ? 'Schedule' : 'Send now',
    );
    if (!ok) return;
    await saver.run(async () => {
      const r = await api<SendResult>('POST', `/api/t/${tid}/campaigns`, { ...payload(), send: true });
      reset();
      setPage(1);
      await reload();
      return r;
    }, (r) => sendReport(r as SendResult));
  };
  const tomorrow10 = () => {
    const d = new Date(Date.now() + 86400000);
    d.setHours(10, 0, 0, 0);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  };
  const hideOn = new Date((when !== null && Number.isFinite(when) ? when : now) + keep * 86400000);
  const offerEnd = offer && isDay(offer.lastDay) ? new Date(`${offer.lastDay}T23:59:59`) : null;
  const ends = offerEnd && offerEnd < hideOn ? offerEnd : hideOn;
  const fmt = (d: Date) => d.toLocaleString('en-IE', { timeZone: tz, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  /** Phones: Preview jumps to the lock screen and Back to message returns to the text box (prototype data-hp-compose-jump). */
  const jumpTo = (where: 'preview' | 'message') => {
    const el = document.querySelector<HTMLElement>(where === 'preview' ? '#hp-campaign-phone' : '#hp-campaign-form textarea[name=text]');
    el?.scrollIntoView({ block: where === 'preview' ? 'start' : 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    el?.focus({ preventScroll: true });
  };
  const audienceBtn = (a: Audience) => <button key={a} type="button" data-hp-audience={a} aria-pressed={aud === a} onClick={() => setAud(a)}>{AUD_LABEL[a]} <span aria-hidden="true">{data?.audiences[a] ?? ''}</span></button>;
  const rest = (Object.keys(AUD_LABEL) as Audience[]).filter((a) => !FIRST.includes(a));
  const camps = data?.campaigns ?? [];
  const hist = data?.history ?? { page: 1, pages: 1, total: 0, pageSize: 8 };
  return (
    <div className="hp-desk hp-messages-page">
      <div className="desk-shell dark-desk"><div className="dark-main"><div className="desk-workarea" data-desk-page="messages"><div className="desk-content">
        {confirm.node}
        <section className="hp-campaign" aria-labelledby="msg-title">
          <div className="hp-campaign-grid">
            <form id="hp-campaign-form" className="desk-panel" onSubmit={(e) => { e.preventDefault(); void send(); }}>
              <div className="hp-campaign-title"><h1 id="msg-title">New message</h1><div className="hp-compose-title-side"><button type="button" className="hp-compose-jump" aria-controls="hp-campaign-phone" onClick={() => jumpTo('preview')}>Preview</button></div></div>
              <div className="hp-campaign-composer">
                <label className="hp-service-toggle" data-hp-section="service-notice">
                  <input type="checkbox" data-hp-id={UI.messages.composer.serviceNotice} checked={service} disabled={!service && notice?.allowed === false} onChange={(e) => { setService(e.target.checked); if (e.target.checked) { setAud('everyone'); setMore(false); setOffer(null); } }} />
                  <span><strong>Service notice</strong> — terms change, closure or opening hours. Goes to everyone with the card, no offer, one every 30 days.{notice?.allowed === false && notice.nextAllowedAt ? ` Next one from ${new Date(notice.nextAllowedAt).toLocaleDateString('en-IE', { day: 'numeric', month: 'short' })}.` : ''}</span>
                </label>
                <div className="hp-compose-audience-top"><span>Audience</span><span id="hp-compose-recipients">{plural(n, 'recipient')}</span></div>
                <div className="hp-choose-audience">
                  <div className="hp-campaign-audiences" role="group" aria-label="Choose an audience" hidden={service}>
                    {FIRST.map(audienceBtn)}
                    <button type="button" data-hp-more aria-expanded={more} aria-controls="hp-more-audiences" onClick={() => setMore((x) => !x)}>More<span className="hp-more-caret" aria-hidden="true">⌄</span></button>
                  </div>
                  <div className="hp-campaign-audiences hp-more-audiences" id="hp-more-audiences" role="group" aria-label="More audiences" hidden={service || !more}>{rest.map(audienceBtn)}</div>
                </div>
                <div className="hp-compose-writing">
                  <label><span className="hp-compose-sr">Your message</span><textarea name="text" aria-label="Your message" maxLength={WALLET_LIMITS.notifyExpanded - 1} rows={3} placeholder="Write something worth coming back for" aria-describedby="msg-count" value={msg} onChange={(e) => setMsg(e.target.value)} /></label>
                  <span id="hp-compose-length" aria-hidden="true">{body.length} / {WALLET_LIMITS.notifyExpanded - 1}</span>
                </div>
                <NotifyCounter id="msg-count" text={body} />
                <div className="hp-compose-tools"><div className="hp-campaign-buttons hp-campaign-presets" aria-label="Message templates">{TEMPLATES.map(([l, t]) => <button key={l} type="button" onClick={() => setMsg(t)}>{l}</button>)}</div>
                  <button type="button" className="hp-remove-offer" aria-expanded={titleOpen} aria-controls="hp-message-title-options" onClick={() => setTitleOpen(!titleOpen)}>{titleOpen ? 'Done' : title ? 'Edit title' : 'Add title'}</button>
                </div>
                <div id="hp-message-title-options" hidden={!titleOpen}>
                  {titleOpen && <label>Notification title <input className="k-input" name="title" autoFocus maxLength={WALLET_LIMITS.notifyTitle} placeholder={notificationTitle(shopName)} value={title} onChange={(e) => setTitle(e.target.value)} /></label>}
                </div>
                <div className="hp-compose-extras">
                  {offer && (
                    <div id="hp-campaign-offer">
                      <div className="hp-compose-panel-head"><h2>The offer</h2><button type="button" className="hp-remove-offer" onClick={() => setOffer(null)}>Remove offer</button></div>
                      <fieldset className="hp-offer-kinds">
                        <legend>Offer type</legend>
                        {([['percent_off', 'Percent off'], ['amount_off', 'Amount off'], ['free_item', 'Something free'], ['bonus_stamps', 'Bonus stamps']] as const).map(([k, l]) => (
                          <label key={k}><input type="radio" name="offerKind" value={k} checked={offer.kind === k} onChange={() => setOffer({ ...offer, kind: k, value: k === 'percent_off' ? 20 : k === 'amount_off' ? 5 : 1 })} /><span>{l}</span></label>
                        ))}
                      </fieldset>
                      <div className="hp-offer-detail-grid">
                        {offer.kind !== 'free_item' && (
                          <label><span>{offer.kind === 'percent_off' ? 'Discount (%)' : offer.kind === 'amount_off' ? 'Amount off' : 'Number of bonus stamps'}</span><input type="number" inputMode="numeric" min={1} max={CAMPAIGN_OFFER_VALUE_MAX[offer.kind]} step={1} required value={offer.value || ''} onChange={(e) => setOffer({ ...offer, value: Number(e.target.value) })} /></label>
                        )}
                        {offer.kind !== 'bonus_stamps' && <label><span>{offer.kind === 'free_item' ? 'What is free?' : 'Applies to (optional)'}</span><input maxLength={40} placeholder="e.g. any pastry" value={offer.onWhat} required={offer.kind === 'free_item'} onChange={(e) => setOffer({ ...offer, onWhat: e.target.value })} /></label>}
                        <OfferExpiry value={offer.lastDay} min={offerMinDay} onChange={(lastDay) => setOffer({ ...offer, lastDay })} />
                      </div>
                      {offerError
                        ? <p id="hp-offer-summary" className="is-error" role="status">{offerError}</p>
                        : <p id="hp-offer-summary">It goes on their card, for one use: {offerLine(offer, cash)}.</p>}
                    </div>
                  )}
                  {later !== null && (
                    <div id="hp-campaign-timing"><div className="hp-compose-panel-head"><h2>When it goes out</h2><span>This device’s time zone</span></div><label><span className="hp-compose-sr">Scheduled time</span><input type="datetime-local" aria-label="When it goes out" value={later} onChange={(e) => setLater(e.target.value)} /></label></div>
                  )}
                </div>
                <div className="hp-cleanup-panel">
                  <label htmlFor="hp-keep-days">Hide after</label>
                  <select id="hp-keep-days" name="keepDays" value={keep} onChange={(e) => setKeep(Number(e.target.value))}>
                    {[1, 3, 7, 14, 30].map((d) => <option key={d} value={d}>{d === 7 ? 'Use default (7 days)' : plural(d, 'day')}</option>)}
                  </select>
                  <details className="hp-cleanup-info">
                    <summary><span aria-hidden="true">i</span><span className="hp-compose-sr">About message expiry</span></summary>
                    <div className="hp-cleanup-help">
                      <p id="hp-cleanup-summary" aria-live="polite">Hidden from the card on {fmt(ends)}{offerEnd && offerEnd < hideOn ? ', the offer’s last day' : ''}.</p>
                      <p>It stays in Message history. You can hide it sooner or cancel a scheduled message there.</p>
                    </div>
                  </details>
                </div>
                {scheduleError && <p className="is-error" role="status">{scheduleError}</p>}
                <div className="hp-campaign-buttons hp-campaign-actions">
                  <button type="submit" className="desk-btn" data-hp-id={UI.messages.composer.send} disabled={!data?.sending.live || !msg.trim() || tooLong || Boolean(offerError || scheduleError) || saver.busy}>{later !== null ? 'Schedule it' : `Send to ${plural(n, 'person', 'people')}`}</button>
                  {!offer && !service && <button type="button" className="hp-compose-inline" onClick={() => setOffer({ kind: 'percent_off', value: 20, onWhat: '', lastDay: shiftDay(offerMinDay, 14) })}>Add an offer</button>}
                  <button type="button" className="hp-compose-inline" onClick={() => setLater(later === null ? tomorrow10() : null)}>{later === null ? 'Schedule' : 'Send now instead'}</button>
                  <button type="button" className="desk-btn desk-btn-alt" disabled={!msg.trim() || tooLong || Boolean(offerError || scheduleError) || saver.busy} onClick={save}>Save draft</button>
                </div>
                <p id="hp-compose-preflight">{data?.sending.note ?? 'Loading…'}{data?.sending.live && later === null && inQuiet(data.messaging, tz) ? ' It is quiet hours now, so it goes on their card without a lock-screen alert.' : ''}</p>
                <p id="hp-campaign-feedback" role="status" className={saver.status?.error ? 'is-error' : undefined}>{saver.status?.text ?? ''}</p>
              </div>
            </form>
            <aside id="hp-campaign-phone" className="desk-panel hp-campaign-phone" aria-label="Sample lock screen" tabIndex={-1}>
              <button type="button" className="hp-compose-jump" onClick={() => jumpTo('message')}>Back to message</button>
              <div className="desk-lock">
                <div className="hp-device-status" aria-hidden="true"><ToolIcon d="M3 19v-3m5 3v-6m5 6V9m5 10V5" /><ToolIcon d="M3 9c5-5 13-5 18 0M6 13c4-3 8-3 12 0m-9 4c2-2 4-2 6 0m-3 4h.01" /><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="2" y="6" width="18" height="12" rx="3" /><path d="M22 10v4" /><path fill="currentColor" stroke="none" d="M5 9h12v6H5z" /></svg></div>
                <div className="hp-device-padlock" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="6" y="10" width="12" height="10" rx="2" fill="currentColor" stroke="none" /><path d="M9 10V7a3 3 0 0 1 6 0v3" /></svg></div>
                <PreviewClock />
                <section className="hp-device-notification" aria-label="Sample Wallet notification" style={{ ['--pass-mini' as string]: rev.design.cardColor, ['--pass-icon' as string]: rev.design.stampColor, ['--pass-icon-ink' as string]: inkOn(rev.design.stampColor) }}>
                  <span className="hp-device-pass-icon" aria-hidden="true">{rev.logoUrl ? <img src={rev.logoUrl} alt="" /> : <ToolIcon>{SYMBOLS[rev.design.symbol]}</ToolIcon>}</span>
                  <div className="hp-device-notification-copy"><b className="hp-device-pass-name">{displayTitle}</b><p id="hp-campaign-text">{preview}</p></div>
                  <span className="hp-device-mini-pass" aria-hidden="true"><i /><span>{shopName}</span><b>● ● ○</b><em /></span>
                </section>
                <div className="hp-device-shortcuts" aria-hidden="true"><span><ToolIcon d="M9 3h6m-7 3h8l-1 5-1 2v7a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1v-7l-1-2zm4 7v2" /></span><span><ToolIcon d="M4 7h4l2-2h4l2 2h4a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z"><circle cx="12" cy="13" r="3" /></ToolIcon></span></div>
              </div>
              <span className="hp-phone-caption" id="hp-compose-preview-time">{later ? 'Sample lock screen · Scheduled' : 'Sample lock screen'}</span>
            </aside>
          </div>
          {data && <AutoTiles tid={tid} data={data} />}
          <article id="message-history" tabIndex={-1} className="desk-panel hp-campaign-history" aria-labelledby="hist-h">
            <div className="hp-wallet-history-head"><div><h2 id="hist-h">Message history</h2><p>Drafts, scheduled and sent messages, newest first. Withdrawn messages stay in this log.</p></div></div>
            <p data-hp-history-status role="status">{histStatus}</p>
            <dl className="hp-archive-numbers">
              <div><dt>Saved</dt><dd>{hist.total}</dd></div>
              <div><dt>On this page</dt><dd>{camps.length}</dd></div>
              <div><dt>Scheduled</dt><dd>{camps.filter((c) => c.status === 'scheduled').length}</dd></div>
            </dl>
            {data && camps.length === 0 ? (
              <div className="hp-archive-empty"><span className="hp-archive-glyph" aria-hidden="true">✉</span><div><h3>No messages yet</h3><p>Messages you save, schedule or send show up here.</p></div></div>
            ) : (
              <ul className="hp-archive-rows" aria-label="Message history">
                {camps.map((c) => (
                  <li key={c.id} data-hp-history-row={c.id}>
                    <span className="hp-archive-glyph" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="3" y="5" width="18" height="14" rx="3" /><path d="m4 7 8 6 8-6" /></svg></span>
                    <div className="hp-archive-copy">
                      <strong>{c.kind === 'service' ? 'Service notice · everyone with the card' : AUD_LABEL[c.audience]}</strong>
                      {c.title && <p><b>{c.title}</b></p>}
                      <p>{c.message}</p>
                      {c.offer && <p className="hp-practice-offer-line">{offerLine(c.offer, cash)} · <span data-testid="offers-used">{c.offersUsed ?? 0} used the offer</span></p>}
                      <span>{c.delivered} got it</span>
                    </div>
                    <div className="hp-archive-meta">
                      <span className="hp-wallet-history-state" data-state={historyState(c, Date.now())}>{historyState(c, Date.now())}</span>
                      <span>{c.sentAt ? `Sent ${ago(c.sentAt)}` : `Saved ${ago(c.updatedAt)}`}</span>
                      {c.sendAt && c.status !== 'sent' && <span>For {new Date(c.sendAt).toLocaleString('en-IE', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>}
                      <span>Hidden after {plural(c.keepDays ?? 7, 'day')}</span>
                      {c.withdrawnAt && <span>Withdrawn {ago(c.withdrawnAt)}</span>}
                      {c.status === 'draft' && data!.sending.live && (
                        <button type="button" className="desk-btn desk-btn-alt" disabled={saver.busy} onClick={async () => {
                          if (!(await confirm.ask('Send this message now?', data!.sending.mode === 'mock' ? 'Test mode: it goes to the simulated wallet only.' : 'It appears on their Google Wallet card. You cannot unsend it.', 'Send now'))) return;
                          await saver.run(async () => { const r = await api<SendResult>('POST', `/api/t/${tid}/campaigns/${c.id}/send`); await reload(); return r; }, (r) => sendReport(r as SendResult));
                        }}>Send</button>
                      )}
                      {c.status === 'draft' && <button type="button" className="desk-btn desk-btn-alt" onClick={async () => {
                        if (!(await confirm.ask('Delete this draft?', 'The saved message goes. Nothing was sent.', 'Delete draft'))) return;
                        await api('POST', `/api/t/${tid}/campaigns/${c.id}/delete`);
                        await reload();
                      }}>Delete</button>}
                      {c.status === 'scheduled' && <button type="button" className="desk-btn desk-btn-alt" onClick={async () => {
                        if (!(await confirm.ask('Cancel this message?', 'It will not be sent. You can write a new one any time.', 'Cancel message'))) return;
                        await api('POST', `/api/t/${tid}/campaigns/${c.id}/cancel`);
                        await reload();
                      }}>Cancel scheduled message</button>}
                      {historyState(c, Date.now()) === 'Current' && <button type="button" className="desk-btn desk-btn-alt" onClick={async () => {
                        if (!(await confirm.ask('Hide this message from customers?', 'It comes off every card that got it. The history entry stays here.', 'Hide from customer view'))) return;
                        try {
                          const r = await api<{ removed: number; failures: string[] }>('POST', `/api/t/${tid}/campaigns/${c.id}/withdraw`);
                          setHistStatus(r.failures.length ? `Taken off ${plural(r.removed, 'card')}. ${plural(r.failures.length, 'card')} could not be updated yet.` : 'Hidden from the customer view. The history entry stays.');
                        } catch (e) {
                          setHistStatus((e as Error).message);
                        }
                        await reload();
                      }}>Hide from customer view</button>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {hist.pages > 1 && (
              <div className="customer-pagination">
                <p role="status">Page {hist.page} of {hist.pages}</p>
                <div>
                  <button type="button" data-hp-id={UI.messages.history.newer} className="desk-btn desk-btn-alt" disabled={hist.page <= 1} onClick={() => setPage(hist.page - 1)}>Newer</button>
                  <button type="button" data-hp-id={UI.messages.history.older} className="desk-btn desk-btn-alt" disabled={hist.page >= hist.pages} onClick={() => setPage(hist.page + 1)}>Older</button>
                </div>
              </div>
            )}
            <details className="hp-wallet-policy"><summary>How Wallet messages work</summary><ul><li>Stamp changes update the balance, not the message history.</li><li>Google shows at most 3 lock-screen alerts per card a day; quiet hours add messages without an alert.</li><li>A message leaves the card after the days you chose, or on the offer’s last day if that is sooner.</li><li>Automatic messages count towards the weekly limit, except the welcome note and the reward-ready message.</li></ul></details>
          </article>
        </section>
      </div></div></div></div>
    </div>
  );
}

type AutoKind = 'welcome' | 'slipping_away' | 'win_back' | 'birthday' | 'review_request';
const AUTO_TILES: [AutoKind, string, string][] = [
  ['welcome', 'When they save the card', 'Once, added to the pass the first time they save it. No alert: they are looking at it already.'],
  ['slipping_away', 'When someone slips away', 'A small nudge for a regular who is late coming back (21 to 60 days).'],
  ['win_back', 'Win them back', 'Once per absence, after the number of days you choose.'],
  ['birthday', 'On their birthday', 'Once a year on the day, from 10:00 shop time, with an optional bonus stamp.'],
  ['review_request', 'Ask for a review', 'Once per customer, the day after a visit. It points to the rating on their card page.'],
];

function AutoTile({ tid, kind, title, copy, initial }: { tid: string; kind: AutoKind; title: string; copy: string; initial: { enabled: boolean; config: { message: string; bonusStamps?: number; afterDays?: number } } }) {
  const [a, setA] = useState(initial);
  const s = useSaver();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (a.enabled && !a.config.message.trim()) return;
    const t = setTimeout(() => void s.run(() => api('PUT', `/api/t/${tid}/automations/${kind}`, a), 'Saved.'), 500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a]);
  const id = `auto-${kind}`;
  return (
    <form className="hp-message-auto" data-hp-auto={kind} onSubmit={(e) => e.preventDefault()} aria-labelledby={`${id}-h`}>
      <div className="hp-auto-heading">
        <h3 id={`${id}-h`}>{title}</h3>
        <label className="hp-auto-switch"><input type="checkbox" aria-label={`${title}: ${a.enabled ? 'on' : 'off'}`} checked={a.enabled} onChange={(e) => setA({ ...a, enabled: e.target.checked })} /><span aria-hidden="true" /></label>
      </div>
      <p>{copy}</p>
      <label className="hp-auto-wording">Message<textarea maxLength={WALLET_LIMITS.notifyExpanded - 1} aria-describedby={`${id}-count`} value={a.config.message} onChange={(e) => setA({ ...a, config: { ...a.config, message: e.target.value } })} /></label>
      <NotifyCounter id={`${id}-count`} text={a.config.message} />
      {(kind === 'birthday' || kind === 'slipping_away' || kind === 'win_back') && (
        <label className="hp-auto-bonus">Bonus stamps<input type="number" min={0} max={kind === 'birthday' ? 1 : 5} value={a.config.bonusStamps ?? 0} onChange={(e) => setA({ ...a, config: { ...a.config, bonusStamps: Math.max(0, Math.min(kind === 'birthday' ? 1 : 5, Number(e.target.value) || 0)) } })} /></label>
      )}
      {(kind === 'win_back' || kind === 'review_request') && (
        <label className="hp-auto-bonus">{kind === 'win_back' ? 'After days away' : 'Days after the visit'}<input type="number" min={1} max={365} value={a.config.afterDays ?? (kind === 'win_back' ? 30 : 1)} onChange={(e) => setA({ ...a, config: { ...a.config, afterDays: Math.max(1, Math.min(365, Number(e.target.value) || 1)) } })} /></label>
      )}
      <p role="status" className={s.status?.error ? 'is-error' : undefined}>{s.status?.text ?? ''}</p>
    </form>
  );
}

function AutoTiles({ tid, data }: { tid: string; data: Data }) {
  const [lim, setLim] = useState(data.messaging);
  const s3 = useSaver();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    void s3.run(() => api('PUT', `/api/t/${tid}/settings/messaging`, { value: lim }), 'Saved.');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lim]);
  const hours = Array.from({ length: 24 }, (_, h) => [h, h === 0 ? '12 am' : h < 12 ? `${h} am` : h === 12 ? '12 pm' : `${h - 12} pm`] as const);
  return (
    <section className="hp-message-autos" aria-labelledby="auto-h">
      <h2 id="auto-h">Automatic messages</h2>
      <p>Sent for you by the scheduler, only to customers who ticked "Send me offers" (a separate box from joining), never in quiet hours and within your weekly limit.</p>
      <div>
        {AUTO_TILES.map(([k, t, c]) => data.automations[k] && <AutoTile key={k} tid={tid} kind={k} title={t} copy={c} initial={data.automations[k]!} />)}
        <section className="hp-message-auto hp-message-limits" aria-labelledby="lim-h">
          <h3 id="lim-h">Never too much</h3>
          <p>No phone alerts in quiet hours. A note about their own card, like a reward, still lands on the pass, just without the alert.</p>
          <div className="hp-campaign-pair">
            <label>Quiet from<select value={lim.quietFrom} onChange={(e) => setLim({ ...lim, quietFrom: Number(e.target.value) })}>{hours.map(([h, l]) => <option key={h} value={h}>{l}</option>)}</select></label>
            <label>Quiet until<select value={lim.quietUntil} onChange={(e) => setLim({ ...lim, quietUntil: Number(e.target.value) })}>{hours.map(([h, l]) => <option key={h} value={h}>{l}</option>)}</select></label>
          </div>
          <label>Messages per week, per person<select value={lim.maxPerWeek} onChange={(e) => setLim({ ...lim, maxPerWeek: Number(e.target.value) })}><option value={1}>1</option><option value={2}>2</option><option value={3}>3</option></select></label>
          <p role="status" className={s3.status?.error ? 'is-error' : undefined}>{s3.status?.text ?? ''}</p>
        </section>
      </div>
    </section>
  );
}
