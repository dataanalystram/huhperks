/**
 * Messages: lock-screen composer (audience, message, offer, schedule) with a live preview, automatic
 * messages (slipping away, birthday, limits) and saved messages. Send = Google Wallet addMessage (everyone: on the
 * card class; a segment: on each saved pass). In mock mode it goes to the simulated wallet and the page says so.
 */
import { useEffect, useRef, useState } from 'react';
import { api } from '../../lib/api';
import { useCash, useCurrency, useShop, useShopZone } from '../shell';
import { Seal } from '../pass';
import { Field, Status, Stepper, Switch, ago, plural, useApi, useConfirm, useSaver } from '../ui';
import type { Audience, Settings } from '../../../shared/schemas/settings';
import { WALLET_LIMITS, notificationBody, notificationTitle } from '../../../shared/wallet-rules';

/**
 * Google's notification limits (brand guidelines): body < 40 characters collapsed, < 80 expanded. The counter counts
 * the exact body that is sent (message + offer line) and blocks sending at 80.
 */
export function NotifyCounter({ text, id }: { text: string; id: string }) {
  const n = text.length;
  const max = WALLET_LIMITS.notifyExpanded - 1;
  const over = n > max;
  const long = !over && n >= WALLET_LIMITS.notifyCollapsed;
  return (
    <small id={id} className="k-help" role="status" aria-live="polite" data-over={over || undefined}>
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
type Offer = { kind: 'percent_off' | 'amount_off' | 'free_item' | 'bonus_stamps'; value: number; onWhat: string; lastDay: string };
interface Data {
  audiences: Record<Audience, number>;
  campaigns: { id: string; status: string; audience: Audience; message: string; offer: Offer | null; sendAt: number | null; updatedAt: number; sentAt: number | null; delivered: number; offersUsed?: number }[];
  automations: Record<string, { enabled: boolean; config: { message: string; bonusStamps?: number } }>;
  messaging: Settings['messaging'];
  sending: { live: boolean; mode: 'google' | 'mock' | 'off'; savedPasses: number; note: string };
}

const STATUS_LABEL: Record<string, string> = { draft: 'Draft', scheduled: 'Scheduled', sending: 'Sending', sent: 'Sent', cancelled: 'Cancelled' };
interface SendResult { status: 'sent' | 'sending' | 'scheduled'; reachedPasses: number; skippedNoPass: number; queued: number; notify: boolean; failures: string[] }
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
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
  const { data, reload } = useApi<Data>(`/api/t/${tid}/campaigns`);
  const [aud, setAud] = useState<Audience>('everyone');
  const [more, setMore] = useState(false);
  const [msg, setMsg] = useState('');
  const [offer, setOffer] = useState<Offer | null>(null);
  const [later, setLater] = useState<string | null>(null);
  const saver = useSaver();
  const confirm = useConfirm();
  const n = data?.audiences[aud] ?? 0;
  const body = notificationBody(msg, offer, currencyCode);
  const tooLong = body.length >= WALLET_LIMITS.notifyExpanded;
  const preview = body || 'Your message shows here.';
  const save = () =>
    saver.run(async () => {
      await api('POST', `/api/t/${tid}/campaigns`, { audience: aud, message: msg, offer, sendAt: later ? new Date(later).getTime() : null });
      setMsg('');
      setOffer(null);
      setLater(null);
      await reload();
    }, 'Saved. Find it under Saved messages.');
  const sendReport = (r: SendResult) =>
    r.status === 'scheduled'
      ? 'Scheduled. It goes out at the time you picked.'
      : `${r.status === 'sent' ? 'Sent' : 'Sending'} to ${plural(r.reachedPasses, 'card')}${r.queued ? ` (${r.queued} more within a few minutes)` : ''}.${r.skippedNoPass ? ` ${plural(r.skippedNoPass, 'person', 'people')} have not saved the card to a wallet yet, so they cannot get it.` : ''}${r.reachedPasses && !r.notify ? ' It was added to their card without a lock-screen alert (quiet hours or the daily limit).' : ''}${r.failures.length ? ' Some could not be reached; try again later.' : ''}`;
  const send = async () => {
    if (!msg.trim()) return;
    const when = later ? new Date(later).getTime() : null;
    const ok = await confirm.ask(
      when ? 'Schedule this message?' : `Send to ${plural(n, 'person', 'people')}?`,
      data?.sending.mode === 'mock' ? 'Test mode: it goes to the simulated wallet only.' : 'It appears on their Google Wallet card, with a lock-screen alert unless it is quiet hours. You cannot unsend it.',
      when ? 'Schedule' : 'Send now',
    );
    if (!ok) return;
    await saver.run(async () => {
      const r = await api<SendResult>('POST', `/api/t/${tid}/campaigns`, { audience: aud, message: msg, offer, sendAt: when, send: true });
      setMsg('');
      setOffer(null);
      setLater(null);
      await reload();
      return r;
    }, (r) => sendReport(r as SendResult));
  };
  const tomorrow10 = () => {
    const d = new Date(Date.now() + 86400000);
    d.setHours(10, 0, 0, 0);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  };
  return (
    <section aria-labelledby="msg-title" className="k-msg">
      {confirm.node}
      <article className="k-tile k-tile--dark k-msg-compose">
        <h1 id="msg-title" className="k-msg-h">Reach them on their lock screen</h1>
        <span className="k-chips" role="group" aria-label="Who gets it">
          {(more ? (Object.keys(AUD_LABEL) as Audience[]) : FIRST).map((a) => (
            <button key={a} type="button" className="k-chip" aria-pressed={aud === a} onClick={() => setAud(a)}>
              {AUD_LABEL[a]}<b>{data?.audiences[a] ?? ''}</b>
            </button>
          ))}
          {!more && <button type="button" className="k-chip" onClick={() => setMore(true)}>More</button>}
        </span>
        <textarea className="k-textarea k-msg-text" aria-label="Your message" placeholder="Write something worth coming in for" maxLength={WALLET_LIMITS.notifyExpanded - 1} aria-describedby="msg-count" value={msg} onChange={(e) => setMsg(e.target.value)} />
        <NotifyCounter id="msg-count" text={body} />
        <span className="k-chips" aria-label="Start from">
          {TEMPLATES.map(([l, t]) => (
            <button key={l} type="button" className="k-link" onClick={() => setMsg(t)}>{l}</button>
          ))}
        </span>
        {offer && (
          <section className="k-subtile" aria-labelledby="offer-h">
            <span className="k-actions" style={{ justifyContent: 'space-between' }}>
              <h2 id="offer-h" className="k-tile-label">The offer</h2>
              <button type="button" className="k-link" onClick={() => setOffer(null)}>Take it off</button>
            </span>
            <span className="k-seg" role="radiogroup" aria-label="Kind of offer">
              {([['percent_off', 'Percent off'], ['amount_off', 'Amount off'], ['free_item', 'Something free'], ['bonus_stamps', 'Bonus stamps']] as const).map(([k, l]) => (
                <button key={k} type="button" role="radio" aria-checked={offer.kind === k} onClick={() => setOffer({ ...offer, kind: k, value: k === 'percent_off' ? 20 : k === 'amount_off' ? 5 : 1 })}>{l}</button>
              ))}
            </span>
            <span className="k-grid2">
              {offer.kind !== 'free_item' && (
                <Field label={offer.kind === 'percent_off' ? 'Percent off' : offer.kind === 'amount_off' ? 'Euro off' : 'Bonus stamps'}>
                  <Stepper label="Offer value" value={offer.value} min={1} max={offer.kind === 'percent_off' ? 100 : offer.kind === 'bonus_stamps' ? 5 : 100} step={offer.kind === 'percent_off' ? 5 : 1} onChange={(v) => setOffer({ ...offer, value: v })} />
                </Field>
              )}
              {offer.kind !== 'bonus_stamps' && (
                <Field label={offer.kind === 'free_item' ? 'What is free' : 'On what, if not everything'}>
                  <input className="k-input" placeholder="any pastry" value={offer.onWhat} maxLength={40} onChange={(e) => setOffer({ ...offer, onWhat: e.target.value })} />
                </Field>
              )}
              <Field label="Last day">
                <input className="k-input" type="date" value={offer.lastDay} min={isoDay(Date.now())} onChange={(e) => setOffer({ ...offer, lastDay: e.target.value })} />
              </Field>
            </span>
            <p className="k-help">It goes on their card, for one use: {offerLine(offer, cash)}.</p>
          </section>
        )}
        {later !== null && (
          <section className="k-subtile" aria-labelledby="later-h">
            <h2 id="later-h" className="k-tile-label">When it goes out</h2>
            <input className="k-input" type="datetime-local" aria-label="When it goes out" value={later} onChange={(e) => setLater(e.target.value)} />
          </section>
        )}
        <span className="k-actions">
          <button type="button" className="k-btn k-btn--lime" disabled={!data?.sending.live || !msg.trim() || tooLong || saver.busy} onClick={() => void send()}>{later !== null ? 'Send it then' : `Send to ${plural(n, 'person', 'people')}`}</button>
          {!offer && <button type="button" className="k-link" onClick={() => setOffer({ kind: 'percent_off', value: 20, onWhat: '', lastDay: isoDay(Date.now() + 14 * 86400000) })}>Add an offer</button>}
          <button type="button" className="k-link" onClick={() => setLater(later === null ? tomorrow10() : null)}>{later === null ? 'Send it later' : 'Send it now instead'}</button>
          <button type="button" className="k-link" disabled={!msg.trim() || tooLong || saver.busy} onClick={save}>Save it</button>
        </span>
        <p className="k-help">{data?.sending.note ?? 'Loading…'}{data?.sending.live && later === null && inQuiet(data.messaging, tz) ? ' It is quiet hours now, so it goes on their card without a lock-screen alert.' : ''}</p>
        <Status text={saver.status?.text ?? null} error={saver.status?.error} />
      </article>
      <article className="k-tile k-tile--dark k-msg-preview" aria-label="Lock screen preview">
        <span className="k-phone" style={{ background: '#000' }}>
          <span className="k-phone-screen k-lock">
            <span>Saturday 12 December</span>
            <span className="k-lock-time">9:41</span>
            <span className="k-notif" style={{ ['--pass-stamp' as string]: rev.design.stampColor }}>
              <Seal design={rev.design} shopName={shopName} logoUrl={rev.logoUrl} />
              <span><b>{notificationTitle(shopName)} <small style={{ fontWeight: 500, opacity: 0.6 }}>now</small></b><p>{preview}</p></span>
            </span>
          </span>
        </span>
      </article>
      {data && <AutoTiles tid={tid} data={data} />}
      <article className="k-tile k-msg-sent" aria-labelledby="saved-h">
        <h2 id="saved-h" className="k-tile-label" style={{ fontSize: '1.3rem' }}>Saved messages</h2>
        <ul className="k-rows" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {data && data.campaigns.length === 0 && <li className="k-empty">Messages you save or send show up here.</li>}
          {data?.campaigns.map((c) => (
            <li key={c.id} className="k-rowitem" style={{ cursor: 'default' }}>
              <span className="k-grow">
                <strong>{c.message}</strong>
                <span className="k-muted">{STATUS_LABEL[c.status] ?? c.status} · {AUD_LABEL[c.audience]}{c.sendAt && c.status !== 'sent' ? ` · for ${new Date(c.sendAt).toLocaleString('en-IE', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''} · {c.sentAt ? `sent ${ago(c.sentAt)}` : `saved ${ago(c.updatedAt)}`}</span>
              </span>
              <span className="k-badge">{c.delivered} got it</span>
              {c.offer && <span className="k-badge" data-testid="offers-used">{c.offersUsed ?? 0} used the offer</span>}
              {c.status === 'draft' && data.sending.live && (
                <button type="button" className="k-link" disabled={saver.busy} onClick={async () => {
                  if (!(await confirm.ask('Send this message now?', data.sending.mode === 'mock' ? 'Test mode: it goes to the simulated wallet only.' : 'It appears on their Google Wallet card. You cannot unsend it.', 'Send now'))) return;
                  await saver.run(async () => {
                    const r = await api<SendResult>('POST', `/api/t/${tid}/campaigns/${c.id}/send`);
                    await reload();
                    return r;
                  }, (r) => sendReport(r as SendResult));
                }}>Send</button>
              )}
              {c.status === 'draft' && <button type="button" className="k-link k-link--danger" onClick={async () => {
                if (!(await confirm.ask('Delete this draft?', 'The saved message goes. Nothing was sent.', 'Delete draft'))) return;
                await api('POST', `/api/t/${tid}/campaigns/${c.id}/delete`);
                await reload();
              }}>Delete</button>}
              {c.status === 'scheduled' && <button type="button" className="k-link k-link--danger" onClick={async () => {
                if (!(await confirm.ask('Cancel this message?', 'It will not be sent. You can write a new one any time.', 'Cancel message'))) return;
                await api('POST', `/api/t/${tid}/campaigns/${c.id}/cancel`);
                await reload();
              }}>Cancel</button>}
            </li>
          ))}
        </ul>
      </article>
    </section>
  );
}

function AutoTiles({ tid, data }: { tid: string; data: Data }) {
  const [welcome, setWelcome] = useState(data.automations.welcome!);
  const s0 = useSaver();
  const [slip, setSlip] = useState(data.automations.slipping_away!);
  const [bday, setBday] = useState(data.automations.birthday!);
  const [lim, setLim] = useState(data.messaging);
  const s1 = useSaver();
  const s2 = useSaver();
  const s3 = useSaver();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) return;
    if (welcome.enabled && !welcome.config.message.trim()) return;
    const t = setTimeout(() => void s0.run(() => api('PUT', `/api/t/${tid}/automations/welcome`, welcome), 'Saved.'), 500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [welcome]);
  useEffect(() => {
    if (first.current) return;
    const t = setTimeout(() => void s1.run(() => api('PUT', `/api/t/${tid}/automations/slipping_away`, slip), 'Saved.'), 500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slip]);
  useEffect(() => {
    if (first.current) return;
    const t = setTimeout(() => void s2.run(() => api('PUT', `/api/t/${tid}/automations/birthday`, bday), 'Saved.'), 500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bday]);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    void s3.run(() => api('PUT', `/api/t/${tid}/settings/messaging`, { value: lim }), 'Saved.');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lim]);
  const hours = Array.from({ length: 24 }, (_, h) => [h, h === 0 ? '12 am' : h < 12 ? `${h} am` : h === 12 ? '12 pm' : `${h - 12} pm`] as const);
  return (
    <section className="k-msg-auto" aria-labelledby="auto-h">
      <h2 id="auto-h" className="k-msg-autoh">Sent for you</h2>
      <p className="k-help k-msg-autonote">The welcome note and the reward-ready message (set under Card, When it is full) go out by themselves. The two below are saved now; sending them by themselves comes in a later update.</p>
      <article className="k-tile">
        <h3 className="k-tile-label">When they save the card</h3>
        <p className="k-tile-sub">Once, added to the pass the first time they save it. No alert: they are looking at it already.</p>
        <Switch shown={welcome.enabled ? 'On' : 'Off'} label="Add a welcome note to new passes" checked={welcome.enabled} onChange={(v) => setWelcome({ ...welcome, enabled: v })} />
        <textarea className="k-textarea" aria-label="The welcome note on a new pass" value={welcome.config.message} maxLength={WALLET_LIMITS.notifyExpanded - 1} aria-describedby="welcome-count" onChange={(e) => setWelcome({ ...welcome, config: { ...welcome.config, message: e.target.value } })} />
        <NotifyCounter id="welcome-count" text={welcome.config.message} />
        <Status text={s0.status?.text ?? null} error={s0.status?.error} />
      </article>
      <article className="k-tile k-tile--lime">
        <h3 className="k-tile-label">When someone slips away</h3>
        <p className="k-tile-sub">Once, when they are later than usual.</p>
        <Switch shown={slip.enabled ? 'On' : 'Off'} label="Write to people who are slipping away" checked={slip.enabled} onChange={(v) => setSlip({ ...slip, enabled: v })} />
        <textarea className="k-textarea" aria-label="What they get when they slip away" value={slip.config.message} maxLength={WALLET_LIMITS.notifyExpanded - 1} aria-describedby="slip-count" onChange={(e) => setSlip({ ...slip, config: { ...slip.config, message: e.target.value } })} />
        <NotifyCounter id="slip-count" text={slip.config.message} />
        <Status text={s1.status?.text ?? null} error={s1.status?.error} />
      </article>
      <article className="k-tile k-tile--mint">
        <h3 className="k-tile-label">On their birthday</h3>
        <p className="k-tile-sub">A happy birthday, with a bonus stamp.</p>
        <Switch shown={bday.enabled ? 'On' : 'Off'} label="Write to people on their birthday" checked={bday.enabled} onChange={(v) => setBday({ ...bday, enabled: v })} />
        <textarea className="k-textarea" aria-label="What they get on their birthday" value={bday.config.message} maxLength={WALLET_LIMITS.notifyExpanded - 1} aria-describedby="bday-count" onChange={(e) => setBday({ ...bday, config: { ...bday.config, message: e.target.value } })} />
        <NotifyCounter id="bday-count" text={bday.config.message} />
        <Field label="Bonus stamps">
          <Stepper label="Bonus stamps" value={bday.config.bonusStamps ?? 1} min={0} max={5} onChange={(v) => setBday({ ...bday, config: { ...bday.config, bonusStamps: v } })} />
        </Field>
        <Status text={s2.status?.text ?? null} error={s2.status?.error} />
      </article>
      <article className="k-tile">
        <h3 className="k-tile-label">Never too much</h3>
        <p className="k-tile-sub">No phone alerts in quiet hours. A note about their own card, like a reward, still lands on the pass, just without the alert.</p>
        <span className="k-grid2">
          <Field label="Quiet from">
            <select className="k-select" value={lim.quietFrom} onChange={(e) => setLim({ ...lim, quietFrom: Number(e.target.value) })}>{hours.map(([h, l]) => <option key={h} value={h}>{l}</option>)}</select>
          </Field>
          <Field label="Until">
            <select className="k-select" value={lim.quietUntil} onChange={(e) => setLim({ ...lim, quietUntil: Number(e.target.value) })}>{hours.map(([h, l]) => <option key={h} value={h}>{l}</option>)}</select>
          </Field>
        </span>
        <Field label="Most messages a week, per person">
          <select className="k-select" value={lim.maxPerWeek} onChange={(e) => setLim({ ...lim, maxPerWeek: Number(e.target.value) })}>
            <option value={1}>One, the best</option><option value={2}>Two</option><option value={3}>Three</option>
          </select>
        </Field>
        <Status text={s3.status?.text ?? null} error={s3.status?.error} />
      </article>
    </section>
  );
}
