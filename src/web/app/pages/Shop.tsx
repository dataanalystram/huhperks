/**
 * Shop hub (/app/shop) and its pages: Shop details (/app/settings), Reviews (/app/feedback), Counter tablet
 * (/app/station), Bring a friend (/app/friends), Team (/app/team), Locations (/app/locations), Your account
 * (/app/account), Plan (/app/billing). Posters live in CardPages.tsx. Feedback is inline ("Saved."), never toasts.
 */
import { useEffect, useRef, useState } from 'react';
import { A, navigate } from '../../lib/router';
import { api } from '../../lib/api';
import { useSession } from '../../lib/session';
import { currencySymbol, useShop } from '../shell';
import { zoneParts } from '../../../shared/tz';
import { httpsLink } from '../../../shared/https-link';
import { AUTO_SEND_FROM_HOUR, SHOP_WEBSITE_MAX_LENGTH } from '../../../shared/schemas/settings';
import { Coin, Field, Hero, Icon, Seg, Status, Stepper, Switch, ago, initials, money as fmtMoney, plural, useApi, useConfirm, useSaver } from '../ui';
import { MiniQr, SYMBOLS } from '../pass';
import { useQr } from '../../components/cards';
import '../desk/proto.css';
import '../desk/studio.css';
import './billing.css';
import type { Settings } from '../../../shared/schemas/settings';
import { CloseShopPanel, CounterCooldownPanel, PhotosPanel, RecoveryAndDeletePanels } from './ShopV5';
import { useLocation as useLoc5 } from '../../lib/router';
import { UI } from '../../../shared/ui-ids';
import { ReviewInbox, reviewNeedsAnswer, type ReviewRow } from './ReviewInbox';
import { PhoneSetup } from './ShopGuides';

// ================================================================== hub
export function ShopHubPage() {
  const { tid, shopName, settings, program } = useShop();
  const { me, setMe } = useSession();
  const team = useApi<{ members: { name: string }[] }>(`/api/t/${tid}/team`);
  const locs = useApi<{ locations: { name: string }[] }>(`/api/t/${tid}/locations/stats`);
  const fb = useApi<{ reviews: { rating: number }[] }>(`/api/t/${tid}/feedback`);
  const [hideInstall, setHideInstall] = useState(() => localStorage.getItem('hp.hideInstall') === '1');
  const avg = fb.data?.reviews.length ? (fb.data.reviews.reduce((a, r) => a + r.rating, 0) / fb.data.reviews.length).toFixed(1) : '–';
  const signOut = async () => {
    await api('POST', '/api/auth/logout');
    setMe({ user: null, shops: [] });
    navigate('/');
  };
  const rev = program!.revision!;
  const people = [me?.user?.displayName ?? 'Owner', ...(team.data?.members ?? []).map((m) => m.name)].filter((x, i, a) => a.indexOf(x) === i);
  const joinQr = useQr(program!.joinUrl, 216);
  const appQr = useQr(typeof location === 'undefined' ? null : `${location.origin}/app`, 108);
  const reviewCount = fb.data?.reviews.length ?? 0;
  // Prototype hpShopEntry: the ink-stamp plays when the overview is entered, once per visit (data-shop-enter).
  const [enter] = useState(() => true);
  return (
    <div className="hp-desk hp-shop-page">
      <div className="desk-shell dark-desk studio-editorial-page shop-reference-page"><div className="dark-main"><div className="desk-workarea" data-desk-page="shop"><div className="desk-content">
        <section className="hp-shop-hub hp-shop-overview" data-shop-enter={enter ? '' : undefined} aria-labelledby="shop-title">
          <h1 id="shop-title" className="hp-shop-sr" tabIndex={-1}>Your shop</h1>
          <nav className="hp-shop-tiles" aria-label="Shop settings">
            <A data-shop-tile="details" data-tone="ink" href="/app/settings">
              <span className="hp-shop-title">Shop details</span>
              <div className="hp-identity"><strong>{shopName}</strong><span>{[settings?.details.address, settings?.details.hours].filter(Boolean).join(' · ') || 'Add your address and hours.'}</span></div>
              <span className="hp-shop-brand-mark" aria-hidden="true"><span>{rev.logoUrl ? <img className="hp-merchant-logo" alt="" src={rev.logoUrl} /> : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">{SYMBOLS[rev.design.symbol]}</svg>}</span></span>
            </A>
            <A data-shop-tile="reviews" data-tone="lime" href="/app/feedback">
              <span className="hp-shop-title">Reviews</span>
              <span className="hp-shop-big">{avg === '–' ? '—' : avg}<small>{reviewCount ? `${reviewCount} private ${reviewCount === 1 ? 'rating' : 'ratings'}` : 'No ratings yet'}</small></span>
            </A>
            <A data-shop-tile="posters" data-tone="ink" href="/app/poster">
              <span className="hp-shop-title">Posters and stories</span>
              {joinQr ? <img className="hp-shop-poster-qr" width={216} height={216} alt="Your join QR code" src={`data:image/svg+xml;utf8,${encodeURIComponent(joinQr)}`} /> : <span className="hp-shop-poster-qr" />}
            </A>
            <A data-shop-tile="tablet" data-tone="sage" href="/app/station">
              <span className="hp-shop-title">Counter tablet</span>
              <span className="hp-shop-feature-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm4 15h2" /></svg></span>
              <span className="hp-shop-feature"><b aria-hidden="true">Counter tablet</b><small>Customers stamp their own card</small></span>
            </A>
            <A data-shop-tile="referrals" data-tone="paper" href="/app/friends">
              <span className="hp-shop-title">Bring a friend</span>
              <span className="hp-shop-feature-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M16 19a6 6 0 0 0-12 0m10-11a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm6 1v6m-3-3h6" /></svg></span>
              <span className="hp-shop-feature"><b aria-hidden="true">Bring a friend</b><small>{settings?.friends.on ? 'On. Both get something extra.' : 'Off. No referral bonus.'}</small></span>
            </A>
            <A data-shop-tile="team" data-tone="ink" href="/app/team">
              <span className="hp-shop-title">Team</span>
              <span className="hp-shop-avatars" aria-label={`${people.length} ${people.length === 1 ? 'person' : 'people'} on the team`}>{people.slice(0, 4).map((n, i) => <i key={i}>{initials(n)}</i>)}{people.length > 4 && <i>+{people.length - 4}</i>}</span>
            </A>
            <A data-shop-tile="locations" data-tone="paper" href="/app/locations">
              <span className="hp-shop-title">Locations</span>
              <span className="hp-shop-big">{locs.data?.locations.length ?? 0}<small>{locs.data?.locations[0]?.name ?? 'No locations added'}</small></span>
            </A>
            <A className="hp-shop-utility" data-shop-tile="account" data-tone="paper" href="/app/account"><strong>Your account</strong><small>{me?.user?.displayName ?? 'Your profile'}</small></A>
            <A className="hp-shop-utility" data-shop-tile="billing" data-tone="paper" href="/app/billing"><strong>Plan &amp; billing</strong><small>Free pilot · No card needed</small></A>
            <A className="hp-shop-utility" data-shop-tile="guides" data-tone="paper" href="/app/shop/guides"><strong>How-to guides</strong><small>Step-by-step walkthroughs</small></A>
            <A className="hp-shop-utility" data-shop-tile="videos" data-tone="paper" href="/app/shop/videos"><strong>How-to videos</strong><small>Interactive walkthroughs</small></A>
          </nav>
          {hideInstall ? (
            <button type="button" className="hp-shop-text-button" onClick={() => { localStorage.removeItem('hp.hideInstall'); setHideInstall(false); }}>Show phone setup</button>
          ) : (
            <div className="hp-shop-install">
              <span className="hp-shop-app-icon" aria-hidden="true">✦</span>
              <div>
                <h2 id="install-title">Put HuhPerks on your phone</h2>
                <p>Open HuhPerks on your phone, then add it to your home screen.</p>
                <A className="hp-shop-setup-link" href="/app/settings/phone">Show setup steps</A>
                <button type="button" className="hp-shop-text-button" onClick={() => { localStorage.setItem('hp.hideInstall', '1'); setHideInstall(true); }}>Hide this</button>
              </div>
              {appQr && <img src={`data:image/svg+xml;utf8,${encodeURIComponent(appQr)}`} width={108} height={108} alt="QR code to open HuhPerks on your phone" />}
            </div>
          )}
          <footer className="hp-shop-footer">
            <span>Signed in as {me?.user?.displayName}.</span>
            <button type="button" className="hp-shop-text-button" onClick={signOut}>Sign out</button>
          </footer>
        </section>
      </div></div></div></div>
    </div>
  );
}

// ================================================================== Shop details
export function SettingsPage() {
  const { tid, program, settings, setSettings, role } = useShop();
  // v5 deep links: /app/settings/<section> scrolls to that section (counter, photos, close, ...)
  const { path } = useLoc5();
  const section = path.match(/^\/app\/settings\/([a-z]+)$/)?.[1];
  useEffect(() => { if (section) document.getElementById(section)?.scrollIntoView({ block: 'start' }); }, [section]);
  const rc = program?.revision?.config as { earn?: { cooldownHours?: number } } | undefined;
  const earnHours = rc?.earn?.cooldownHours ?? null;
  const [det, setDet] = useState<Settings['details']>(() => ({ ...settings!.details }));
  const [money, setMoney] = useState<Settings['money']>(() => ({ ...settings!.money }));
  const saver = useSaver();
  const websiteInput = useRef<HTMLInputElement>(null);
  const [websiteError, setWebsiteError] = useState('');
  const websiteChanged = det.website !== settings!.details.website;
  const legacyWebsite = !websiteChanged && Boolean(det.website.trim()) && !httpsLink(det.website);

  const save = () => {
    const raw = det.website.trim();
    const website = websiteChanged && raw ? httpsLink(raw) : raw;
    if (websiteChanged && (website === null || website.length > SHOP_WEBSITE_MAX_LENGTH)) {
      setWebsiteError(website === null
        ? 'Enter an HTTPS website or a domain such as yourshop.ie.'
        : `Use a website under ${SHOP_WEBSITE_MAX_LENGTH + 1} characters including https://.`);
      saver.setStatus(null);
      websiteInput.current?.focus();
      return;
    }
    const next = { ...det, website: websiteChanged ? (website ?? '') : settings!.details.website };
    return saver.run(async () => {
      const a = await api<{ value: Settings['details'] }>('PUT', `/api/t/${tid}/settings/details`, { value: next });
      setDet(a.value);
      const b = await api<{ value: Settings['money'] }>('PUT', `/api/t/${tid}/settings/money`, { value: money });
      setSettings({ ...settings!, details: a.value, money: b.value });
    }, 'Saved.');
  };
  return (
    <section aria-labelledby="set-title">
      <Hero title="Shop details" sub="Your shop's details, shown on the back of every card." back={['/app/shop', 'Shop']} navy />
      <div className="k-stack-col">
        <article className="k-tile" id="shop" aria-labelledby="set-title">
          <h2 id="set-title" className="k-tile-label">Your shop</h2>
          <JoinLinkField />
          <span className="k-grid2">
            <Field label="Address"><input className="k-input" placeholder="12 Market St" maxLength={160} value={det.address} onChange={(e) => setDet({ ...det, address: e.target.value })} /></Field>
            <Field label="Opening hours"><input className="k-input" placeholder="Tue to Sat, 8 to 6" maxLength={80} value={det.hours} onChange={(e) => setDet({ ...det, hours: e.target.value })} /></Field>
            <Field label="Instagram"><input className="k-input" placeholder="@yourshop" maxLength={31} value={det.instagram} onChange={(e) => setDet({ ...det, instagram: e.target.value })} /></Field>
            <Field label="Website" error={websiteError || null} help={legacyWebsite ? 'This saved value is not a valid HTTPS link and isn’t shown in Wallet. Update or clear it whenever you’re ready.' : 'Enter an HTTPS link or a domain such as yourshop.ie.'}>
              <input ref={websiteInput} className="k-input" type="text" inputMode="url" aria-label="Website" aria-invalid={Boolean(websiteError)} placeholder="yourshop.ie" maxLength={SHOP_WEBSITE_MAX_LENGTH} value={det.website} onChange={(e) => { setDet({ ...det, website: e.target.value }); setWebsiteError(''); }} />
            </Field>
          </span>
        </article>
        <article className="k-tile" id="money">
          <h2 className="k-tile-label">Money and time</h2>
          <span className="k-grid2">
            <Field label="Average spend per visit" help="Used to estimate revenue.">
              <Stepper label={`Average spend per visit in ${money.currency}`} value={Math.round(money.avgSpendCents / 100)} min={0} max={1000} onChange={(v) => setMoney({ ...money, avgSpendCents: v * 100 })} unit={(v) => `${currencySymbol(money.currency)}${v}`} />
            </Field>
            <Field label="Currency" help="Three letters, like EUR or GBP.">
              <input className="k-input" list="k-currencies" maxLength={3} value={money.currency} onChange={(e) => setMoney({ ...money, currency: e.target.value.toUpperCase().replace(/[^A-Z]/g, '') })} />
              <datalist id="k-currencies">{currencyCodes().map((c) => <option key={c} value={c} />)}</datalist>
            </Field>
            <Field label="Time zone" help={`Automatic messages go out at ${hourLabel(AUTO_SEND_FROM_HOUR)} here.`}>
              <select className="k-select" value={money.timezone} onChange={(e) => setMoney({ ...money, timezone: e.target.value })}>
                {timeZones(money.timezone).map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}
              </select>
            </Field>
          </span>
          <span className="k-actions">
            <button type="button" className="k-btn k-btn--lime" disabled={saver.busy} onClick={save}>Save settings</button>
            <Status text={saver.status?.text ?? null} error={saver.status?.error} />
          </span>
        </article>
        <div className="k-grid2">
          <article className="k-tile" id="data">
            <h2 className="k-tile-label">Your data</h2>
            <p className="k-help">Download it as spreadsheets any time.</p>
            <span className="k-actions"><a className="k-link" href={`/api/t/${tid}/export?format=csv`} download>Visits CSV</a><a className="k-link" href={`/api/t/${tid}/export`} download>Everything (JSON)</a></span>
          </article>
          <PhoneSetup />
        </div>
        <CounterCooldownPanel earnHours={earnHours} />
        <PhotosPanel />
        {role === 'owner' && <CloseShopPanel />}
      </div>
    </section>
  );
}

// ================================================================== Reviews
export function FeedbackPage() {
  const { tid, settings, setSettings } = useShop();
  const { data, error, loading, reload, setData } = useApi<{ reviews: ReviewRow[]; askedGoogleThisMonth: number; avgReplyMs: number | null }>(`/api/t/${tid}/feedback`);
  const [rv, setRv] = useState<Settings['reviews']>(() => ({ ...settings!.reviews }));
  const dirty = JSON.stringify(rv) !== JSON.stringify(settings!.reviews);
  const saver = useSaver();
  const reviews = data?.reviews ?? [];
  const toAnswer = reviews.filter(reviewNeedsAnswer);
  const avg = reviews.length ? (reviews.reduce((a, r) => a + r.rating, 0) / reviews.length).toFixed(1) : '–';
  return (
    <section>
      <Hero title="Reviews" sub="Customers rate their visit from their card. Only you see it, and it is never passed to Google." back={['/app/shop', 'Shop']} navy />
      <div className="k-bento">
        <article className="k-tile k-tile--lime k-span-3 k-kpi"><h2 className="k-tile-label">Out of five</h2><span className="k-num">{avg}</span><span className="k-tile-sub">{reviews.length ? `From ${plural(reviews.length, 'review')}` : 'No reviews yet'}</span></article>
        <article className="k-tile k-span-3 k-kpi"><h2 className="k-tile-label">To answer</h2><span className="k-num">{toAnswer.length}</span><span className="k-tile-sub">{toAnswer.length ? 'Waiting for you' : 'Nothing waiting'}</span></article>
        <article className="k-tile k-tile--mint k-span-3 k-kpi"><h2 className="k-tile-label">Asked for Google</h2><span className="k-num">{data?.askedGoogleThisMonth ?? 0}</span><span className="k-tile-sub">This month</span></article>
        <article className="k-tile k-span-3 k-kpi"><h2 className="k-tile-label">You answer in</h2><span className="k-num" style={{ fontSize: '2rem' }}>{data?.avgReplyMs != null ? replyTime(data.avgReplyMs) : 'None yet'}</span><span className="k-tile-sub">{data?.avgReplyMs != null ? 'On average' : 'Once you answer one'}</span></article>
        <ReviewInbox key={tid} tid={tid} reviews={reviews} error={error} loading={loading} onSaved={(id, text) => {
          setData(previous => previous && { ...previous, reviews: previous.reviews.map(review => review.id === id ? { ...review, reply_text: text } : review) });
          void reload();
        }} />
        <article className="k-tile k-span-5" data-hp-id={UI.reviews.google.panel}>
          <h2 className="k-tile-label">Google reviews</h2>
          <p className="k-help" data-hp-id={UI.reviews.google.rule}>Every regular is asked once for a Google review after they rate a visit, whatever stars they gave. Google does not allow asking only happy customers, or giving anything for a review, so there is no reward. Their rating here stays private to you.</p>
          <Switch label="Ask regulars for a Google review" checked={rv.askGoogle} onChange={(v) => setRv({ ...rv, askGoogle: v })} hpId={UI.reviews.google.ask} />
          <Field label="After how many visits" help="Everyone with this many visits is asked once."><Stepper label="After how many visits" value={rv.afterVisits} min={1} max={50} onChange={(v) => setRv({ ...rv, afterVisits: v })} hpId={UI.reviews.google.afterVisits} /></Field>
          <Field label="Review link" help="In Google Business Profile, choose Ask for reviews and copy the link."><input className="k-input" placeholder="https://g.page/r/…" value={rv.googleLink} onChange={(e) => setRv({ ...rv, googleLink: e.target.value.trim() })} data-hp-id={UI.reviews.google.link} /></Field>
          <span className="k-actions">
            <button type="button" className="k-btn k-btn--lime" disabled={!dirty || saver.busy} data-hp-id={UI.reviews.google.save} onClick={() => saver.run(async () => { const r = await api<{ value: Settings['reviews'] }>('PUT', `/api/t/${tid}/settings/reviews`, { value: rv }); setSettings({ ...settings!, reviews: r.value }); }, 'Saved.')}>Save</button>
            <Status text={saver.status?.text ?? null} error={saver.status?.error} />
          </span>
        </article>
      </div>
    </section>
  );
}

/** Average answer time, in the largest whole unit that reads naturally. */
function replyTime(ms: number) {
  const h = ms / 3600_000;
  if (h < 1) return `${Math.max(1, Math.round(ms / 60_000))} min`;
  if (h < 48) return `${Math.round(h)} h`;
  return `${Math.round(h / 24)} days`;
}

// ================================================================== Counter tablet
export const STATION_KEY = 'hp_station_token';
export function StationPage() {
  const { tid, shopName } = useShop();
  const { data, reload } = useApi<{ stations: { id: string; label: string | null; created_at: number; last_seen_at: number | null; revoked_at: number | null }[] }>(`/api/t/${tid}/stations`);
  const saver = useSaver();
  const confirm = useConfirm();
  const { setMe } = useSession();
  const active = (data?.stations ?? []).filter((x) => !x.revoked_at);
  return (
    <section>
      {confirm.node}
      <Hero title="Counter tablet" sub="Any tablet or old phone can stand by the till, so customers stamp their own card." back={['/app/shop', 'Shop']} navy />
      <div className="k-bento">
        <article className="k-tile k-tile--navy k-span-6">
          <h2 className="k-tile-label">Set it up</h2>
          <ol className="k-bullets"><li>On the tablet, sign in and open this page.</li><li>Tap Use this device, below.</li><li>Add it to the home screen and stand it by the till.</li></ol>
        </article>
        <article className="k-tile k-tile--mint k-span-6">
          <h2 className="k-tile-label">No one can cheat</h2>
          <ul className="k-bullets"><li>The code changes every 20 seconds, so a photo of it stops working.</li><li>One stamp a visit. Scanning again does nothing.</li><li>Every stamp is kept, with which tablet gave it and when.</li></ul>
        </article>
        <article className="k-tile k-span-7">
          <h2 className="k-tile-label">Make this the counter tablet</h2>
          <p>For the tablet by the till. It can only show the stamp code, and you are signed out on it, so nobody at the counter can open your settings.</p>
          <span className="k-actions">
            <button type="button" className="k-btn k-btn--dark" disabled={saver.busy} data-testid="station-use" onClick={async () => {
              if (!(await confirm.ask('Use this device as the counter tablet?', `You will be signed out here, and this screen shows ${shopName}'s stamp code for customers.`, 'Use this device'))) return;
              await saver.run(async () => {
                const r = await api<{ stationToken: string }>('POST', `/api/t/${tid}/stations`, { label: navigator.userAgent.includes('Android') ? 'Android tablet' : navigator.userAgent.includes('iPad') ? 'iPad' : 'Counter tablet' });
                localStorage.setItem(STATION_KEY, r.stationToken);
                await api('POST', '/api/auth/logout').catch(() => undefined);
                setMe({ user: null, shops: [] });
                navigate('/station', { replace: true });
              }, '');
            }}>Use this device</button>
            <A className="k-btn" href="/station">See it</A>
            <Status text={saver.status?.text ?? null} error={saver.status?.error} />
          </span>
        </article>
        <article className="k-tile k-span-5">
          <h2 className="k-tile-label">Tablets</h2>
          {active.length === 0 ? <p className="k-empty">No counter tablet yet.</p> : (
            <ul className="k-rows" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {active.map((x) => (
                <li key={x.id}><span className="k-rowitem" style={{ cursor: 'default' }}><span className="k-grow"><strong>{x.label ?? 'Counter tablet'}</strong><span className="k-muted">{x.last_seen_at ? `seen ${ago(x.last_seen_at)}` : 'not opened yet'}</span></span>
                  <button type="button" className="k-btn k-btn--sm" onClick={async () => { if (!(await confirm.ask('Switch this tablet off?', 'It stops showing a working code at once.', 'Switch off'))) return; await api('POST', `/api/t/${tid}/stations/${x.id}/revoke`); await reload(); }}>Switch off</button></span></li>
              ))}
            </ul>
          )}
        </article>
      </div>
    </section>
  );
}

// ================================================================== Bring a friend
export interface Growth {
  friends: { tookInvite: number; cameIn: number; visits: number; spentCents: number; currency: string; top: { name: string; friends: number }[] };
  days: number;
  sources: { source: string; label: string; scans: number; joined: number }[];
}
export function FriendsPage() {
  const { tid, settings, setSettings, program } = useShop();
  const [f, setF] = useState<Settings['friends']>(() => ({ ...settings!.friends }));
  const { data: g } = useApi<Growth>(`/api/t/${tid}/growth`);
  const saver = useSaver();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    void saver.run(async () => {
      const r = await api<{ value: Settings['friends'] }>('PUT', `/api/t/${tid}/settings/friends`, { value: f });
      setSettings({ ...settings!, friends: r.value });
    }, 'Saved.');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f]);
  return (
    <section>
      <Hero title="Bring a friend" sub="Customers invite friends from their card. Both get something extra once the friend comes in." back={['/app/shop', 'Shop']} navy />
      <div className="k-bento">
        <article className="k-tile k-span-3 k-kpi"><h2 className="k-tile-label">Took the invite</h2><span className="k-num" data-testid="friends-took">{g ? g.friends.tookInvite : '…'}</span></article>
        <article className="k-tile k-tile--lime k-span-3 k-kpi"><h2 className="k-tile-label">Came in</h2><span className="k-num" data-testid="friends-came">{g ? g.friends.cameIn : '…'}</span></article>
        <article className="k-tile k-tile--navy k-span-3 k-kpi"><h2 className="k-tile-label">Spent with you</h2><span className="k-num">{g ? fmtMoney(g.friends.spentCents, g.friends.currency) : '…'}</span><span className="k-help">{g ? `${plural(g.friends.visits, 'visit')}, at ${fmtMoney(settings!.money.avgSpendCents, settings!.money.currency)} each` : ''}</span></article>
        <article className="k-tile k-tile--mint k-span-3 k-kpi"><h2 className="k-tile-label">A new customer costs</h2><span className="k-num">{plural(f.extraStamps * 2, 'stamp')}</span></article>
        <article className="k-tile k-span-7">
          <Switch label="Bring a friend" shown="What they get" sub="Both get it when you stamp the friend's card." checked={f.on} onChange={(v) => setF({ ...f, on: v })} />
          <Field label="Extra stamps each"><Stepper label="Extra stamps each" value={f.extraStamps} min={1} max={5} onChange={(v) => setF({ ...f, extraStamps: v })} /></Field>
          <Field label="Most rewards per customer" help="More friends can still join.">
            <select className="k-select" value={f.maxRewards} onChange={(e) => setF({ ...f, maxRewards: Number(e.target.value) as Settings['friends']['maxRewards'] })}>{[3, 5, 10, 20, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}</select>
          </Field>
          <span className="k-subtile" style={{ background: 'var(--k-bg)' }}><strong>An invite looks like this</strong><code style={{ wordBreak: 'break-all' }}>{program!.joinUrl}?ref=LENA42</code><small className="k-help">A sample code. Each customer gets their own.</small></span>
          <p className="k-help">Customers share the invite link from their card page; you see who joined through a friend here.</p>
          <Status text={saver.status?.text ?? null} error={saver.status?.error} />
        </article>
        <article className="k-tile k-span-5"><h2 className="k-tile-label">Who brings the most</h2>
          {g && g.friends.top.length > 0 ? (
            <ul className="k-rows" style={{ listStyle: 'none', padding: 0, margin: 0 }} data-testid="friends-top">{g.friends.top.map((x, i) => <li key={i} className="k-rowitem"><strong className="k-grow">{x.name}</strong><span className="k-muted">{plural(x.friends, 'friend')} came in</span></li>)}</ul>
          ) : <p className="k-empty">Customers who bring friends show up here.</p>}
        </article>
      </div>
    </section>
  );
}

// ================================================================== Team
interface TeamMember { userId: string; role: 'owner' | 'manager' | 'staff'; name: string; email: string; you: boolean; stampsThisMonth: number; lastStampAt: number | null; permissions: Record<'redeem' | 'bonus' | 'sell' | 'reports', boolean> }
export function TeamPage() {
  const { tid } = useShop();
  const { data, reload } = useApi<{ members: TeamMember[]; viewerRole?: 'owner' | 'manager' | 'staff' }>(`/api/t/${tid}/team`);
  const [label, setLabel] = useState('');
  const [role, setRole] = useState<'staff' | 'manager'>('staff');
  const isOwner = data?.viewerRole === 'owner';
  const [invite, setInvite] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const saver = useSaver();
  const confirm = useConfirm();
  const max = Math.max(1, ...(data?.members.map((m) => m.stampsThisMonth) ?? [1]));
  return (
    <section>
      {confirm.node}
      <Hero title="Team" sub="Everyone stamps with their own sign-in, so you know who gave each stamp." back={['/app/shop', 'Shop']} navy />
      <div className="k-sidegrid">
        <div className="k-stack-col">
          <article className="k-tile">
            <h2 className="k-tile-label">Members</h2>
            <ul className="k-rows" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {data?.members.map((m) => (
                <li key={m.userId}>
                  <span className="k-rowitem" style={{ cursor: 'default' }}>
                    <span className="k-avatar">{initials(m.name)}</span>
                    <span className="k-grow"><strong>{m.name}{m.you ? ' (you)' : ''}</strong><span className="k-muted">{m.email} · {m.lastStampAt ? `last stamp ${ago(m.lastStampAt)}` : 'no stamps yet'}</span></span>
                    <span className={`k-badge${m.role !== 'staff' ? ' k-badge--navy' : ''}`} data-testid="role-badge">{m.role === 'owner' ? 'Owner' : m.role === 'manager' ? 'Manager' : 'Staff'}</span>
                    {!m.you && (m.role === 'staff' || (m.role === 'manager' && isOwner)) && <button type="button" className="k-btn k-btn--sm" onClick={() => setOpen(open === m.userId ? null : m.userId)}>{open === m.userId ? 'Close' : 'Edit'}</button>}
                  </span>
                  {open === m.userId && <MemberEdit tid={tid} m={m} onRemoved={async () => { setOpen(null); await reload(); }} confirm={confirm.ask} />}
                </li>
              ))}
            </ul>
          </article>
          <article className="k-tile">
            <h2 className="k-tile-label">Invite someone</h2>
            <p className="k-help">Make a single-use link for them. It works for 72 hours, and they choose their own password.</p>
            <Field label="Who is it for (optional)"><input className="k-input" placeholder="Saturday staff" maxLength={40} value={label} onChange={(e) => setLabel(e.target.value)} /></Field>
            <span className="k-field"><span>Role</span><Seg label="Role" value={role} onChange={(v) => setRole(v as 'staff' | 'manager')} options={isOwner ? [['staff', 'Staff'], ['manager', 'Manager']] : [['staff', 'Staff']]} /><small className="k-help">{role === 'manager' ? 'Managers can change the card, messages, shop and team, but not the plan.' : 'Staff stamp and find customers; you choose per person what else they may do.'}</small></span>
            <span className="k-actions">
              <button type="button" className="k-btn k-btn--lime" disabled={saver.busy} onClick={() => saver.run(async () => { const r = await api<{ inviteUrl: string }>('POST', `/api/t/${tid}/invites`, { label: label || undefined, role }); setInvite(r.inviteUrl); setLabel(''); }, 'Invite link ready. Send it to them; it is shown only once.')}>Make an invite link</button>
              <Status text={saver.status?.text ?? null} error={saver.status?.error} />
            </span>
            {invite && (
              <span className="k-actions" style={{ flexWrap: 'nowrap' }}>
                <input className="k-input" readOnly aria-label="Invite link" value={invite} onFocus={(e) => e.target.select()} />
                <button type="button" className="k-btn" onClick={async () => { await navigator.clipboard.writeText(invite).catch(() => undefined); setCopied(true); }}>{copied ? 'Copied' : 'Copy'}</button>
              </span>
            )}
          </article>
        </div>
        <div className="k-stack-col">
          <article className="k-tile">
            <h2 className="k-tile-label">Who can do what</h2>
            <table className="k-matrix">
              <thead><tr><th scope="col"><span className="k-sr">Permission</span></th><th scope="col">Owner</th><th scope="col">Manager</th><th scope="col">Staff</th></tr></thead>
              <tbody>
                {[['Stamp and find customers', '✓', '✓', '✓'], ['Give rewards, sell passes', '✓', '✓', 'per person'], ['Bonus stamps, revenue', '✓', '✓', 'per person'], ['Card, messages, team', '✓', '✓', '–'], ['Plan', '✓', '–', '–']].map(([a, ...r]) => (
                  <tr key={a}><th scope="row">{a}</th>{r.map((x, i) => <td key={i}>{x}</td>)}</tr>
                ))}
              </tbody>
            </table>
            <p className="k-help">Only the owner can add or remove managers.</p>
          </article>
          <article className="k-tile">
            <h2 className="k-tile-label">Stamps this month</h2>
            {data?.members.map((m) => (
              <span key={m.userId} className="k-hbar" style={{ gridTemplateColumns: 'minmax(80px,1fr) 3fr auto' }}><span>{m.name}</span><i style={{ width: `${Math.max(2, (m.stampsThisMonth / max) * 100)}%`, background: 'var(--k-lime)' }} /><strong>{m.stampsThisMonth}</strong></span>
            ))}
          </article>
        </div>
      </div>
    </section>
  );
}

function MemberEdit({ tid, m, onRemoved, confirm }: { tid: string; m: TeamMember; onRemoved: () => void; confirm: (t: string, b: string, a: string) => Promise<boolean> }) {
  const [p, setP] = useState(m.permissions);
  const saver = useSaver();
  const set = (k: keyof typeof p, v: boolean) => {
    const next = { ...p, [k]: v };
    setP(next);
    void saver.run(() => api('PUT', `/api/t/${tid}/staff/${m.userId}/permissions`, next), 'Saved.');
  };
  return (
    <span className="k-subtile" style={{ background: 'var(--k-bg)', margin: '0 0 12px' }}>
      {m.role === 'staff' ? (
        <>
          <Switch label="Give rewards" checked={p.redeem} onChange={(v) => set('redeem', v)} />
          <Switch label="Give bonus stamps" sub="Also lets them stamp a card again within the wait." checked={p.bonus} onChange={(v) => set('bonus', v)} />
          <Switch label="Sell passes" checked={p.sell} onChange={(v) => set('sell', v)} />
          <Switch label="See revenue and reports" checked={p.reports} onChange={(v) => set('reports', v)} />
        </>
      ) : (
        <p className="k-help">Managers can do everything except the plan.</p>
      )}
      <Status text={saver.status?.text ?? null} error={saver.status?.error} />
      <button type="button" className="k-btn k-btn--danger" style={{ alignSelf: 'flex-start' }} onClick={async () => {
        if (!(await confirm(`Remove ${m.name}?`, 'They can no longer sign in to your shop.', 'Remove from team'))) return;
        await api('POST', `/api/t/${tid}/staff/${m.userId}/revoke`);
        onRemoved();
      }}>Remove from team</button>
    </span>
  );
}

// ================================================================== Locations
interface Loc { id: string; name: string; address: string | null; lock_message: string | null; lat: number | null; lng: number | null; visits30: number }
export function LocationsPage() {
  const { tid, shopName, program } = useShop();
  const { data, reload } = useApi<{ locations: Loc[] }>(`/api/t/${tid}/locations/stats`);
  const [edits, setEdits] = useState<Record<string, { name: string; address: string; mapPoint: string; lockMessage: string }>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [geoErr, setGeoErr] = useState<string | null>(null);
  const saver = useSaver();
  const view = (l: Loc) => edits[l.id] ?? { name: l.name, address: l.address ?? '', mapPoint: l.lat != null ? `${l.lat}, ${l.lng}` : '', lockMessage: l.lock_message ?? '' };
  const edit = (l: Loc, k: string, v: string) => setEdits((e) => ({ ...e, [l.id]: { ...view(l), [k]: v } }));
  const dirty = Object.keys(edits).length > 0;
  // the first location opens once when the list arrives; Close then closes it (it used to reopen at once)
  const autoOpened = useRef(false);
  useEffect(() => {
    if (data && !autoOpened.current && data.locations[0]) { autoOpened.current = true; setOpen(data.locations[0].id); }
  }, [data]);
  const preview = data?.locations[0] ? view(data.locations[0]).lockMessage || `Passing ${shopName}? Your card is ready.` : '';
  return (
    <section>
      <Hero title="Locations" sub="One card works in all your shops. Map points can be shared with supported Wallets." back={['/app/shop', 'Shop']} navy />
      <div className="k-sidegrid">
        <div className="k-stack-col">
          {data?.locations.map((l, i) => {
            const v = view(l);
            return (
              <article key={l.id} className="k-tile">
                <span className="k-actions" style={{ flexWrap: 'nowrap' }}>
                  <span className="k-avatar">{i + 1}</span>
                  <span className="k-grow" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}><strong>{v.name}</strong><span className="k-help">{v.address || 'No address yet'}</span></span>
                  <span className={`k-badge ${l.lat != null ? 'k-badge--lime' : 'k-badge--warn'}`}>{l.lat != null ? 'Map point set' : 'No map point'}</span>
                  <button type="button" className="k-link" onClick={() => setOpen(open === l.id ? null : l.id)}>{open === l.id ? 'Close' : 'Open'}</button>
                </span>
                {open === l.id && (
                  <>
                    <span className="k-actions"><span className="k-badge">{l.visits30} visits, 30 days</span></span>
                    <span className="k-grid2">
                      <Field label="Name"><input className="k-input" maxLength={60} value={v.name} onChange={(e) => edit(l, 'name', e.target.value)} /></Field>
                      <Field label="Address"><input className="k-input" placeholder="12 Market St" maxLength={160} value={v.address} onChange={(e) => edit(l, 'address', e.target.value)} /></Field>
                    </span>
                    <span className="k-field">
                      <span>Map point</span>
                      <span className="k-actions" style={{ flexWrap: 'nowrap' }}>
                        <input className="k-input" aria-label="Map point" placeholder="53.3498, -6.2603" value={v.mapPoint} onChange={(e) => edit(l, 'mapPoint', e.target.value)} />
                        <button type="button" className="k-btn" onClick={() => {
                          setGeoErr(null);
                          if (!navigator.geolocation) return setGeoErr('This browser cannot share its location.');
                          navigator.geolocation.getCurrentPosition((p) => edit(l, 'mapPoint', `${p.coords.latitude.toFixed(5)}, ${p.coords.longitude.toFixed(5)}`), () => setGeoErr('Location was not shared. Paste the point from Google Maps instead.'), { timeout: 8000 });
                        }}><Icon name="pin" size={18} /> I am here</button>
                      </span>
                      <small className="k-help">Stand in the shop and tap I am here, or paste it from Google Maps.</small>
                      {geoErr && <small className="k-err">{geoErr}</small>}
                    </span>
                    <Field label="Lock screen message (preview only)" help="Saved for the preview in this page. HuhPerks doesn’t send this text to Wallet."><input className="k-input" maxLength={60} placeholder="Time for a coffee? We are right here." value={v.lockMessage} onChange={(e) => edit(l, 'lockMessage', e.target.value)} /></Field>
                  </>
                )}
              </article>
            );
          })}
          <span className="k-actions">
            <button type="button" className="k-btn" onClick={() => saver.run(async () => { await api('POST', `/api/t/${tid}/locations`, { name: `Shop ${(data?.locations.length ?? 1) + 1}` }); await reload(); }, 'Location added.')}><Icon name="plus" size={18} /> Add a location</button>
            <button type="button" className="k-btn k-btn--lime" disabled={!dirty || saver.busy} onClick={() => saver.run(async () => {
              for (const [id, v] of Object.entries(edits)) await api('PUT', `/api/t/${tid}/locations/${id}`, v);
              setEdits({});
              await reload();
            }, 'Locations saved.')}>Save locations</button>
            <Status text={saver.status?.text ?? null} error={saver.status?.error} />
          </span>
        </div>
        <aside className="k-stack-col k-sticky">
          <article className="k-tile"><h2 className="k-tile-label">Lock screen preview</h2><p className="k-help">A mock-up only. This doesn’t confirm a nearby notification.</p></article>
          <span className="k-phone"><span className="k-phone-screen k-lock" style={{ minHeight: 420 }}><span className="k-lock-time">9:41</span><span className="k-notif"><span className="k-seal" style={{ background: program!.revision!.design.stampColor }} /><span><b>{shopName}</b><p>{preview}</p></span></span></span></span>
        </aside>
      </div>
    </section>
  );
}

// ================================================================== Account
export function AccountPage() {
  const { me, setMe } = useSession();
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const saver = useSaver();
  return (
    <section>
      <Hero title="Your account" sub={`Signed in as ${me?.user?.displayName} (${me?.user?.email}).`} back={['/app/shop', 'Shop']} navy />
      <div className="k-bento">
        <article className="k-tile k-span-6">
          <h2 className="k-tile-label">Change your password</h2>
          <p className="k-help">This signs you out on your other devices.</p>
          <form className="k-stack-col" onSubmit={(e) => { e.preventDefault(); void saver.run(async () => { await api('POST', '/api/auth/password', { current: cur, next }); setCur(''); setNext(''); }, 'Password changed.'); }}>
            <Field label="Current password"><input className="k-input" type="password" autoComplete="current-password" required value={cur} onChange={(e) => setCur(e.target.value)} /></Field>
            <Field label="New password" help="At least 10 characters."><input className="k-input" type="password" autoComplete="new-password" required minLength={10} value={next} onChange={(e) => setNext(e.target.value)} /></Field>
            <span className="k-actions"><button type="submit" className="k-btn k-btn--dark" disabled={!cur || next.length < 10 || saver.busy}>Change password</button><Status text={saver.status?.text ?? null} error={saver.status?.error} /></span>
          </form>
        </article>
        <article className="k-tile k-span-6">
          <h2 className="k-tile-label">Where you are signed in</h2>
          <p className="k-help">Changing your password signs out every other device.</p>
          <span className="k-rowitem" style={{ cursor: 'default' }}><span className="k-grow"><strong>This device</strong><span className="k-muted">{navigator.userAgent.includes('Android') ? 'Android' : navigator.userAgent.includes('iPhone') ? 'iPhone' : 'Computer'}</span></span><span className="k-badge k-badge--lime">This device</span></span>
          <button type="button" className="k-btn k-btn--danger" style={{ alignSelf: 'flex-start' }} onClick={async () => { await api('POST', '/api/auth/logout'); setMe({ user: null, shops: [] }); navigate('/'); }}>Sign out</button>
        </article>
        <RecoveryAndDeletePanels />
      </div>
    </section>
  );
}

// These are proposed prices, not active plans or billable entitlements.
const PREVIEW_PLANS = { includedVisits: 50, monthly: 16, yearly: 168 } as const;

export function BillingPage() {
  const { tid, settings, program } = useShop();
  const tz = settings?.money.timezone;
  const day = tz ? zoneParts(tz, Date.now()) : null;
  const month = day ? `${day.year}-${String(day.month).padStart(2, '0')}` : null;
  const from = month ? `${month}-01` : null;
  const to = day ? `${month}-${String(day.day).padStart(2, '0')}` : null;
  const { data } = useApi<{ report: { visits: number; range: { start: string; end: string } } }>(
    from && to ? `/api/t/${tid}/numbers?view=usage&from=${from}&to=${to}` : null,
  );
  const report = data?.report;
  const visits = report && report.range.start === from && report.range.end === to ? report.visits : null;
  const { includedVisits, monthly, yearly } = PREVIEW_PLANS;
  const savings = monthly * 12 - yearly;
  const count = (n: number) => new Intl.NumberFormat('en-IE').format(n);
  return (
    <section className="hp-billing" aria-labelledby="hp-billing-title">
      <header className="hp-billing-heading">
        <A href="/app/shop" className="hp-billing-back">‹ Shop</A>
        <h1 id="hp-billing-title" tabIndex={-1}>Plan &amp; billing</h1>
      </header>
      <aside className="hp-billing-pilot" aria-label="Your current plan">
        <span className="hp-billing-dot" aria-hidden="true" />
        <div><h2>Free pilot is active</h2><p>No visit limit during the pilot. €0 due, no payment method, and no automatic upgrade.</p></div>
      </aside>

      <section className="hp-billing-plans" aria-label="Proposed plans">
        <article className="hp-billing-tile hp-billing-starter" aria-labelledby="hp-billing-starter">
          <span className="hp-billing-badge">Proposed free plan</span>
          <h2 id="hp-billing-starter">Starter</h2>
          <p className="hp-billing-price"><strong>€0</strong><span> per month</span></p>
          <p>One location, one branded stamp card and a QR code for your counter.</p>
          <div className="hp-billing-usage">
            <h3>Proposed monthly allowance</h3>
            <p><strong>{includedVisits} confirmed paid visits</strong> per calendar month.</p>
            {visits !== null && <>
              <progress max={includedVisits} value={Math.min(visits, includedVisits)} aria-label="This month’s confirmed paid visits compared with the proposed Starter allowance" />
              <p>{count(visits)} recorded this month. {visits >= includedVisits ? 'Pilot visits can still be recorded.' : 'The pilot has no cap.'}</p>
            </>}
          </div>
          <A className="hp-billing-counter" href="/app/stamp">Open the counter <span aria-hidden="true">→</span></A>
        </article>

        <article className="hp-billing-tile hp-billing-unlimited" aria-labelledby="hp-billing-unlimited">
          <span className="hp-billing-badge">Proposed paid plan</span>
          <h2 id="hp-billing-unlimited">Unlimited visits</h2>
          <p>No per-visit fees. See how many first-time customers come back.</p>
          <div className="hp-billing-price-grid">
            <div className="hp-billing-rate"><h3>Monthly</h3><p className="hp-billing-price"><strong>€{monthly}</strong><span> / month</span></p><p>Billed monthly per location.</p></div>
            <div className="hp-billing-rate hp-billing-rate-year"><h3>Yearly <span className="hp-billing-badge">Save €{savings}</span></h3><p className="hp-billing-price"><strong>€{yearly}</strong><span> / year</span></p><p>Paid upfront per location. Equivalent to €{yearly / 12}/month.</p></div>
          </div>
          <p className="hp-billing-note">Before VAT, if applicable. These prices cannot be purchased here.</p>
        </article>
      </section>

      <div className="hp-billing-extras">
        <article className="hp-billing-tile hp-billing-next"><h2>Next payment</h2><p className="hp-billing-price"><strong>€0 due</strong></p><p>No subscription or upcoming charge during the pilot.</p></article>
        <article className="hp-billing-tile">
          <h2>How customers save the card</h2>
          <dl className="hp-billing-wallets">
            <div><dt>Google Wallet</dt><dd>{program?.wallet.mode === 'google' ? 'Live Google Wallet passes.' : program?.wallet.mode === 'mock' ? 'Simulated on this server.' : 'Not enabled for this shop.'}</dd></div>
            <div><dt>Apple Wallet</dt><dd>Design preview only.</dd></div>
          </dl>
        </article>
        <article className="hp-billing-tile">
          <h2>Plan details</h2>
          <details><summary>What counts as one visit?</summary><p>One confirmed paid checkout counts once, even if it awards multiple stamps. Joins, bonus stamps and undone visits don’t count.</p></details>
          <details><summary>What happens after {includedVisits} visits?</summary><p>Nothing changes during the pilot. The Starter allowance is proposed, not enforced.</p></details>
        </article>
      </div>
    </section>
  );
}

const hourLabel = (h: number) => new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).format(new Date(2000, 0, 1, h));
function timeZones(current: string): string[] {
  const all = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
  return all.includes(current) || !current ? all : [current, ...all];
}
function currencyCodes(): string[] {
  return typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('currency') : [];
}

/** v3.2 custom join link: origin/j/ + the shop's own words. Every link used before keeps working. */
function JoinLinkField() {
  const { tid, program, setProgram } = useShop();
  const origin = new URL(program!.joinUrl).origin;
  const [slug, setSlug] = useState(program!.joinSlug ?? '');
  const saver = useSaver();
  const changed = slug.trim() && slug.trim().toLowerCase() !== (program!.joinSlug ?? '');
  return (
    <Field label="Join link" help="Old links and printed posters keep working when you change it.">
      <span className="k-affix"><span>{origin.replace(/^https?:\/\//, '')}/j/</span>
        <input className="k-input" aria-label="Your join link words" placeholder={program!.joinCode.toLowerCase()} maxLength={30} value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))} />
      </span>
      <span className="k-actions">
        <button type="button" className="k-btn k-btn--dark k-btn--sm" disabled={!changed || saver.busy} onClick={() => void saver.run(async () => {
          const r = await api<{ joinUrl: string; slug: string }>('PUT', `/api/t/${tid}/join-link`, { slug: slug.trim() });
          setProgram({ ...program!, joinUrl: r.joinUrl, joinSlug: r.slug });
        }, 'Saved. Your new link works now.')}>Save link</button>
        <Status text={saver.status?.text ?? null} error={saver.status?.error} />
      </span>
    </Field>
  );
}
