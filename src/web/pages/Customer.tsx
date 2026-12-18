// Customer pages: join (from the counter QR), my card, simulated wallet. No accounts, no PII.
import { UI } from '../../shared/ui-ids';
import { humanDay } from '../../shared/report';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { Banner } from '@astryxdesign/core/Banner';
import { Skeleton } from '@astryxdesign/core/Skeleton';
import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import type { ProgramInput } from '../../shared/program';
import type { CardView } from '../../shared/rules';
import { WebStampCard } from '../components/cards';
import { StampGlyph, Wordmark } from '../components/brand';
import { A, navigate, useTitle } from '../lib/router';
import { api, ApiFailure } from '../lib/api';
import { useTurnstile } from '../lib/turnstile';
import '../app/theme.css';
import { Pass, Seal } from '../app/pass';
import { cardDesign, inkOn, photoUrl } from '../../shared/schemas/design';
import { LiveTicket, RewardMoment, TICKET_LIFETIME_MS, fillMoment, type Effect } from '../components/celebrate';
import { LottieMoment } from '../components/LottieMoment';
import { PremiumReward } from '../premium/PremiumReward';
import { CelebrationLayer } from '../premium/CelebrationLayer';
import type { MetalTicket } from '../premium/MetalCard';
import { TICKET_POLICY_MS, paletteFor, resolveCelebration, stampEvent, visitMilestone, type Resolved, type StudioConfig } from '../../shared/studio';
import { lottieFor } from '../lib/lottie-manifest';
import { joinConsentText, marketingConsentText } from '../../shared/messaging-policy';
import { JOIN_MONTHS, WELCOME_BADGE, daysIn, joinSettingsFrom, joinWelcomeLine, merchantBranding, type JoinCard } from '../app/desk/protoJoin';
import type { CardDesign } from '../../shared/schemas/design';
import '../app/desk/proto-join.css';
import '../app/desk/join.css';
import { startSelectControls } from '../app/desk/selectControls';
import { CustomerProgrammeCard } from '../app/desk/ProgrammeFrame';
import { isProgrammeKind } from '../app/desk/protoProgramme';
import '../app/desk/proto.css';

const CARDS_KEY = 'huhperks.cards.v1'; // { [joinCode]: cardToken } — the token is this device's private card link
const PENDING_KEY = 'huhperks.pendingJoin.v1';

function token(): string {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function cards(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(CARDS_KEY) ?? '{}');
  } catch {
    return {};
  }
}
function remember(code: string, t: string) {
  localStorage.setItem(CARDS_KEY, JSON.stringify({ ...cards(), [code]: t }));
}
function forgetCode(code: string) {
  const c = cards();
  delete c[code];
  localStorage.setItem(CARDS_KEY, JSON.stringify(c));
}
function forget(t: string) {
  const c = cards();
  for (const k of Object.keys(c)) if (c[k] === t) delete c[k];
  localStorage.setItem(CARDS_KEY, JSON.stringify(c));
}

export const isAndroid = () => /Android/i.test(navigator.userAgent);

type PublicProgram = Omit<ProgramInput, 'bookingUrl'> & { hasBookingLink: boolean; logoUrl: string | null };

function ShopHeader({ program }: { program: PublicProgram }) {
  return (
    <header className="hp-merchant">
      {program.logoUrl ? (
        <img src={program.logoUrl} alt="" className="hp-merchant-logo" width={64} height={64} />
      ) : (
        <span className="hp-merchant-logo hp-merchant-logo--glyph" style={{ color: program.accent }} aria-hidden="true">
          <StampGlyph icon={program.stampIcon} monogram={program.shopName} size={36} />
        </span>
      )}
      <Heading level={1}>{program.shopName}</Heading>
    </header>
  );
}

function PoweredBy() {
  return (
    <p className="hp-powered">
      Powered by <Wordmark size={14} /> <A href="/privacy">Privacy</A>
    </p>
  );
}

/** v3.2: where this visit came from (?src=poster|website|story|station) and the friend who invited them (?ref=CODE). */
function joinOrigin(): { src?: string; ref?: string } {
  try {
    const q = new URLSearchParams(window.location.search);
    const src = q.get('src') ?? undefined;
    const ref = q.get('ref')?.toUpperCase().slice(0, 12) ?? undefined;
    return { ...(src ? { src } : {}), ...(ref ? { ref } : {}) };
  } catch {
    return {};
  }
}

export function JoinPage({ code }: { code: string }) {
  useTitle('Join');
  const origin = useMemo(joinOrigin, []);
  const [data, setData] = useState<{ accepting: boolean; mode: string; program: PublicProgram; wallet: { mode: string; label: string }; turnstileSiteKey?: string | null } | null>(null);
  const [error, setError] = useState<ApiFailure | null>(null);
  const [busy, setBusy] = useState(false);
  // ROADMAP-2 Phase 1: `marketing` is the separate, optional, never pre-ticked "Send me offers" box.
  const [details, setDetails] = useState({ firstName: '', email: '', birthdayMonth: null as number | null, birthdayDay: null as number | null, consent: false, marketing: false });
  const existing = cards()[code];
  useEffect(() => startSelectControls(), []);
  const human = useTurnstile(data && data.accepting && !existing ? data.turnstileSiteKey : null, 'join');

  const load = useCallback(async () => {
    setError(null);
    try {
      const qs = new URLSearchParams(origin).toString();
      setData(await api('GET', `/api/public/join/${encodeURIComponent(code)}${qs ? `?${qs}` : ''}`));
    } catch (e) {
      setError(e as ApiFailure);
    }
  }, [code, origin]);
  useEffect(() => {
    void load();
  }, [load]);

  const join = async () => {
    if (busy || birthdayIncomplete || (needsConsent && !details.consent)) return;
    setBusy(true);
    setError(null);
    // Reuse the pending token on retry, so a lost response never creates a second card.
    const pending = JSON.parse(localStorage.getItem(PENDING_KEY) ?? '{}') as Record<string, string>;
    const t = pending[code] ?? token();
    localStorage.setItem(PENDING_KEY, JSON.stringify({ ...pending, [code]: t }));
    try {
      const turnstileToken = await human.getToken();
      const savedDetails = {
        firstName: details.firstName,
        ...(js.email && { email: details.email }),
        ...(js.birthday && { birthdayMonth: details.birthdayMonth, birthdayDay: details.birthdayDay }),
        consent: details.consent,
        marketing: details.marketing,
      };
      await api('POST', `/api/public/join/${encodeURIComponent(code)}`, { cardToken: t, turnstileToken, details: details.consent ? savedDetails : { marketing: details.marketing }, ...origin });
      remember(code, t);
      delete pending[code];
      localStorage.setItem(PENDING_KEY, JSON.stringify(pending));
      navigate(`/card#${t}`);
    } catch (e) {
      setError(e instanceof ApiFailure ? e : new ApiFailure(0, 'HUMAN_CHECK_FAILED', (e as Error).message, undefined, true));
    } finally {
      human.reset(); // tokens are single-use
      setBusy(false);
    }
  };

  if (!data && !error) {
    return (
      <main id="main" tabIndex={-1} className="hp-customer" aria-busy="true">
        <Skeleton width={64} height={64} radius="rounded" />
        <Skeleton width="70%" height={28} />
        <Skeleton width="100%" height={180} />
      </main>
    );
  }
  if (!data) {
    return (
      <main id="main" tabIndex={-1} className="hp-customer">
        <Banner status="error" title={error?.status === 404 ? 'This QR code is not active' : 'We could not load this card'} description={error?.message} />
        {error?.retryable && <Button label="Try again" onClick={() => void load()} />}
        <PoweredBy />
      </main>
    );
  }
  const p = data.program as PublicProgram & PublicV2;
  const jp = p.joinPage ?? { headline: 'Get your stamp card', welcome: '', welcomeStamp: true, askBirthday: true, askEmail: false };
  const design = (p.design ?? { ...cardDesign.parse({}), stampColor: p.accent }) as CardDesign;
  const cfg = (p.config ?? {}) as { stamps?: number; reward?: string; line?: string };
  // Ram's customer join screen, PORTED from the prototype (desk.js hpCustomerJoinMarkup, surface 'page'; markup helpers in
  // app/desk/protoJoin.ts, CSS in app/desk/proto-join.css + join.css). Real wiring: the shop's saved settings, consent, Turnstile, the card.
  const card: JoinCard = { name: p.shopName, reward: cfg.reward ?? cfg.line ?? p.rewardText, count: cfg.stamps ?? p.stampsRequired, design, logoUrl: p.logoUrl };
  const js = joinSettingsFrom({ ...jp }, { address: p.visit?.address ?? '', hours: p.visit?.hours ?? '', instagram: p.visit?.instagram ?? '', website: '' });
  const birthdayIncomplete = js.birthday && (details.birthdayMonth === null) !== (details.birthdayDay === null);
  const needsConsent = Boolean(details.firstName.trim() || (js.email && details.email.trim()) || (js.birthday && (details.birthdayMonth || details.birthdayDay)));
  const days = daysIn(details.birthdayMonth);
  const test = data.mode !== 'live';
  return (
    <main id="main" tabIndex={-1} className="hp-desk hp-join-public">
      <section className="join-preview-page hp-customer-join" aria-labelledby="join-heading"><div className="join-preview-stack">
        <header className="join-hero">
          {/* nosemgrep: react-dangerouslysetinnerhtml -- reviewed: merchantBranding() escapes the logo URL (esc) and draws constant symbol paths */}
          <div className="join-merchant-mark" dangerouslySetInnerHTML={{ __html: merchantBranding(card) }} />
          <p className="join-merchant">{p.shopName}</p>
          <h1 id="join-heading" className="join-screen-title">{js.headline || 'Get your stamp card'}</h1>
          <p>{joinWelcomeLine(js, card)}</p>
          {js.welcomeStamp && <span className="join-welcome-badge">{WELCOME_BADGE}</span>}
        </header>
        <article className="join-preview-shell">
          {!data.accepting ? (
            <p className="join-wallet-note">{p.shopName} is not taking new cards right now. Existing cards still work.</p>
          ) : existing ? (
            <div className="join-existing">
              <button type="button" className="join-primary" data-hp-id={UI.join.card.open} onClick={() => navigate(`/card#${existing}`)}>Open my card</button>
              <p className="join-wallet-note">You already joined on this phone.</p>
              {test && (
                // Test cards only: lets the owner try the counter with several customers from one phone.
                <button type="button" className="join-secondary" data-hp-id={UI.join.card.another} onClick={() => { forgetCode(code); window.location.reload(); }}>Test card: start another customer on this phone</button>
              )}
            </div>
          ) : (
            <form id="join-preview-form" data-join-form="page" onSubmit={(e) => { e.preventDefault(); void join(); }} aria-label="Get your card">
              <div className="join-field"><label htmlFor="join-first-name">First name <small>Optional</small></label><input id="join-first-name" name="firstName" autoComplete="given-name" placeholder="Your first name" maxLength={40} data-hp-id={UI.join.form.firstName} value={details.firstName} onChange={(e) => setDetails({ ...details, firstName: e.target.value })} /></div>
              {js.birthday && (
                <fieldset className="join-field join-birthday"><legend>Birthday <small>Optional</small></legend><div>
                  <select name="month" aria-label="Birthday, month" data-hp-id={UI.join.form.birthdayMonth} value={details.birthdayMonth ?? ''} onChange={(e) => { const m = e.target.value ? Number(e.target.value) : null; setDetails({ ...details, birthdayMonth: m, birthdayDay: m && details.birthdayDay && details.birthdayDay <= daysIn(m) ? details.birthdayDay : null }); }}>
                    <option value="">Month</option>{JOIN_MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
                  </select>
                  <select name="day" aria-label="Birthday, day" disabled={details.birthdayMonth === null} aria-describedby={birthdayIncomplete ? 'join-birthday-note' : undefined} data-hp-id={UI.join.form.birthdayDay} value={details.birthdayDay ?? ''} onChange={(e) => setDetails({ ...details, birthdayDay: e.target.value ? Number(e.target.value) : null })}>
                    <option value="">Day</option>{Array.from({ length: days }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
                  </select>
                </div>
                  {birthdayIncomplete && <p id="join-birthday-note" className="join-wallet-note">Choose a birthday day, or clear the month to leave it blank.</p>}
                </fieldset>
              )}
              {js.email && <div className="join-field"><label htmlFor="join-email">Email <small>Optional</small></label><input id="join-email" name="customerEmail" type="email" placeholder="you@example.com" autoComplete="email" maxLength={120} data-hp-id={UI.join.form.email} value={details.email} onChange={(e) => setDetails({ ...details, email: e.target.value })} /></div>}
              <label className="join-consent"><input type="checkbox" name="consent" id="join-consent" data-hp-id={UI.join.form.consent} checked={details.consent} onChange={(e) => setDetails({ ...details, consent: e.target.checked })} /><span data-hp-id={UI.join.form.consentText}>{joinConsentText(p.shopName)}</span></label>
              <label className="join-consent"><input type="checkbox" name="marketing" id="join-marketing" data-hp-id={UI.join.form.marketing} checked={details.marketing} onChange={(e) => setDetails({ ...details, marketing: e.target.checked })} /><span data-hp-id={UI.join.form.marketingText}>{marketingConsentText(p.shopName)}</span></label>
              <div ref={human.ref} className="hp-humancheck" />
              <button className="join-primary" type="submit" id="join-preview-save" data-hp-id={UI.join.form.getCard} disabled={busy || birthdayIncomplete || (needsConsent && !details.consent)}>Get my card</button>
              {needsConsent && !details.consent && <p className="join-wallet-note">Tick the box to keep the details you entered, or leave them empty.</p>}
              <p className="join-wallet-note">No extra app needed. Add it to your phone’s Wallet.</p>
              <details className="join-privacy"><summary data-hp-id={UI.join.form.privacy}>Privacy</summary><p>Your details are kept only with the first tick. Offers and messages come only with the second, which you can turn off on your card page. You can delete your card any time. <A href="/privacy">Privacy notice</A></p></details>
            </form>
          )}
          {error && <p className="k-banner k-banner--err" role="alert">{error.message}</p>}
          {(js.hours || js.address || js.instagram) && (
            <aside className="join-visit" aria-labelledby="join-visit-title"><h3 id="join-visit-title">Visit us</h3><dl>
              {js.hours && <div><dt>Opening hours</dt><dd>{js.hours}</dd></div>}
              {js.address && <div><dt>Address</dt><dd><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(js.address)}`} target="_blank" rel="noopener noreferrer">{js.address}</a></dd></div>}
              {js.instagram && <div><dt>Instagram</dt><dd><a href={`https://www.instagram.com/${encodeURIComponent(js.instagram)}/`} target="_blank" rel="noopener noreferrer">@{js.instagram}</a></dd></div>}
            </dl></aside>
          )}
          <footer><span><b>HuhPerks</b> stamp card</span><span>{test ? 'Test card' : <A href="/privacy">Privacy</A>}</span></footer>
        </article>
      </div></section>
    </main>
  );
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
interface PublicV2 {
  kind?: import('../../shared/schemas/programs').ProgramKind;
  config?: unknown;
  design?: { cardColor: string; stampColor: string; [k: string]: unknown } | null;
  joinPage?: { headline: string; welcome: string; welcomeStamp: boolean; askBirthday: boolean; askEmail: boolean };
  visit?: { hours: string; address: string; instagram: string };
}

/** design-2: the Challenge fields the customer page reads (the server sends more). */
interface CustomerChallenge {
  status: 'none' | 'active' | 'pending' | 'ready' | 'broken' | 'redeemed' | 'closed';
  done: number; days: number; toGo: number; todayDone: boolean; restLeft: number; endsTonight: boolean;
  countsAtText: string | null; lastDay: string | null; reward: string; startWeekday: number | null;
}

/** The headline and one line for a Challenge card, in the customer's words. */
export function challengeCopy(ch: CustomerChallenge): { title: string; line: string } {
  const rest = ch.restLeft === 1 ? '1 rest day' : `${ch.restLeft} rest days`;
  switch (ch.status) {
    case 'none': return { title: `${ch.days} days to go.`, line: `Check in at the counter to begin. Keep it up for ${ch.days} days and ${ch.reward.charAt(0).toLowerCase() + ch.reward.slice(1)} is yours.` };
    case 'pending': return { title: `Day ${ch.done + 1} of ${ch.days}.`, line: `You checked in. Today goes on your card at ${ch.countsAtText ?? 'closing'}.` };
    case 'ready': return { title: 'Your reward is ready.', line: `All ${ch.days} days done. Show this card at the counter for ${ch.reward.charAt(0).toLowerCase() + ch.reward.slice(1)}.` };
    case 'redeemed': return { title: 'Reward collected.', line: 'Nice work. Your next check-in starts a new challenge.' };
    case 'broken': return { title: 'Your streak ended.', line: 'No harm done. Your next check-in starts a fresh one.' };
    case 'closed': return { title: `Day ${ch.done} of ${ch.days}.`, line: 'The shop is closed today, so you have nothing to do.' };
    default:
      if (ch.todayDone) return { title: `Day ${ch.done} of ${ch.days}.`, line: `Today is on your card. ${ch.toGo} to go${ch.lastDay ? `, finishing on ${humanDay(ch.lastDay)}` : ''}.` };
      return { title: `Day ${ch.done} of ${ch.days}.`, line: ch.endsTonight ? 'Check in today. You have no rest days left, so missing today ends the streak.' : `Check in today to keep going. You have ${rest} left.` };
  }
}

interface Ticket { reward: string; redeemedAt: number; thankYouStamps: number; /** Reward Studio (server ticketJson) */ reference?: string; redeemedAtIso?: string; expiresAt?: number }
interface CardResp {
  card: {
    memberCode: string; stamps: number; view: CardView; wallet: { mode: string; label: string; prepared: boolean; syncPending: boolean; testMode?: boolean };
    // v3.2 extras (older servers omit them)
    firstName?: string | null; visits?: number; level?: { name: string; perk: string } | null; rewardCycle?: number;
    moment?: { effect: Effect; headline: string; message: string; thankYouStamps: number; selfRedeem: boolean; /** Reward Studio: present only once the shop published one */ studio?: StudioConfig } | null;
    ticket?: Ticket | null; shopNote?: { text: string; at: number; marketing?: boolean } | null; ratedRecently?: boolean;
    /** ROADMAP-2 Phase 1: the shop's Google review link for every eligible card (never rating-gated, never rewarded). */
    googleReview?: { url: string } | null;
    /** ROADMAP-2 Phase 1: the customer's own offers consent (separate from keeping their details). */
    marketing?: { on: boolean; at: string | null };
    invite?: { url: string; extraStamps: number } | null;
    gift?: { text: string; atStamp: number } | null;
    offers?: { title: string; expiresAt: number | null }[];
    /** design-2: a Challenge card's days (null for other kinds) */
    challenge?: CustomerChallenge | null;
  };
  program: PublicProgram;
}

/** Once per reward: the automatic celebration is remembered per card + reward cycle on this device. */
const momentKey = (code: string, cycle: number) => `huhperks.moment.${code}.${cycle}`;
const seen = (k: string) => { try { return localStorage.getItem(k) === '1'; } catch { return false; } };
const markSeen = (k: string) => { try { localStorage.setItem(k, '1'); } catch { /* private mode */ } };
function redeemRef(code: string, cycle: number) {
  const k = `huhperks.redeemRef.${code}.${cycle}`;
  try {
    const have = sessionStorage.getItem(k);
    if (have) return have;
    const r = `cr-${token().slice(0, 32)}`;
    sessionStorage.setItem(k, r);
    return r;
  } catch {
    return `cr-${token().slice(0, 32)}`;
  }
}

/** Server ticket -> metal card data (older servers without the Studio fields fall back to the existing 15-minute policy). */
function metalOf(t: Ticket): MetalTicket {
  return { reference: t.reference ?? '—', redeemedAt: t.redeemedAt, expiresAt: t.expiresAt ?? t.redeemedAt + TICKET_POLICY_MS, thankYouStamps: t.thankYouStamps };
}

export function CardPage({ t }: { t: string }) {
  useTitle('My card');
  const [data, setData] = useState<CardResp | null>(null);
  const [error, setError] = useState<ApiFailure | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // v3.2 (web-only): live updates, stamp toast, reward moment (once per reward), self-redeem ticket, rating.
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const [moment, setMoment] = useState<{ celebrate: boolean } | null>(null);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [redeeming, setRedeeming] = useState(false);
  const [redeemErr, setRedeemErr] = useState<string | null>(null);
  const [bump, setBump] = useState(0);
  // Reward Studio (shops that published one): the premium flow and the per-event celebrations
  const [premium, setPremium] = useState<'celebrate' | 'swipe' | 'ticket' | null>(null);
  const [eventFx, setEventFx] = useState<{ key: number; fx: Resolved; colours: string[] } | null>(null);
  const prev = useRef<CardResp | null>(null);

  const react = useCallback((next: CardResp) => {
    const before = prev.current;
    prev.current = next;
    const c = next.card;
    const cycle = c.rewardCycle ?? 0;
    if (before && c.stamps > before.card.stamps && c.view.rewardsReady === 0) {
      const left = Math.max(0, c.view.required - c.view.filled);
      setToast({ id: Date.now(), text: left === 1 ? 'Stamp added. One more and it is yours.' : `Stamp added. ${left} to go.` });
      setBump((n) => n + 1);
    }
    const studio = c.moment?.studio;
    if (studio && before) {
      // progressive per-event celebrations, only for events the server already tells the card page about
      const day = new Date().toLocaleDateString('en-CA');
      const ev = stampEvent(before.card.view.filled, c.view.filled, c.view.required);
      const mile = visitMilestone(before.card.visits ?? 0, c.visits ?? 0);
      const upgraded = !!c.level && c.level.name !== before.card.level?.name;
      const which = upgraded ? 'level_up' : mile ? 'visit_milestone' : ev && ev !== 'unlocked' ? ev : null;
      if (which && c.view.rewardsReady === 0) {
        const fx = resolveCelebration(studio, which, day);
        const design = (next.program as PublicProgram & PublicV2).design;
        if (fx.effect) setEventFx({ key: Date.now(), fx, colours: paletteFor(studio.palette.mode, design?.cardColor ?? '#111111', design?.stampColor ?? next.program.accent, studio.palette.custom, design?.cardColor ?? '#111111') });
      }
    }
    if (c.view.rewardsReady > 0 && c.moment) {
      const k = momentKey(c.memberCode, cycle);
      if (!seen(k)) {
        markSeen(k);
        if (studio) setPremium('celebrate');
        else setMoment({ celebrate: true });
      }
    }
  }, []);

  const load = useCallback(async () => {
    try {
      const r = await api<CardResp>('POST', '/api/public/card', { cardToken: t });
      setData(r);
      react(r);
      setError(null);
    } catch (e) {
      setError(e as ApiFailure);
    }
  }, [t, react]);
  useEffect(() => {
    void load();
    const onVis = () => document.visibilityState === 'visible' && void load();
    document.addEventListener('visibilitychange', onVis);
    // While the page is open and visible, check every 4 s so a stamp at the counter shows up on its own.
    const iv = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 4000);
    return () => { document.removeEventListener('visibilitychange', onVis); clearInterval(iv); };
  }, [load]);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3300);
    return () => clearTimeout(id);
  }, [toast]);

  if (deleted || !data) {
    return (
      <main id="main" tabIndex={-1} className="k-public">
        <section className="k-public-in" aria-busy={!deleted && !error}>
          {deleted ? (
            <>
              <h1>Card deleted</h1>
              <p>We removed your card and its link. If you saved it to your Wallet, the pass is marked as expired; you can remove it from Wallet too.</p>
            </>
          ) : error ? (
            <>
              <h1>{error.status === 404 ? 'Card not found' : 'We could not load your card'}</h1>
              <p>{error.status === 404 ? 'This link does not match a card. It may have been deleted.' : error.message}</p>
              {error.retryable && <button type="button" className="k-btn k-btn--lime" onClick={() => void load()}>Try again</button>}
            </>
          ) : (
            <>
              <span className="k-skel" style={{ height: 32, width: '60%' }} />
              <span className="k-skel" style={{ height: 260 }} />
            </>
          )}
          <p className="k-foot">Stamp card by HuhPerks · <A href="/privacy">Privacy</A></p>
        </section>
      </main>
    );
  }
  const { card } = data;
  const p = data.program as PublicProgram & PublicV2;
  const design = p.design ?? { ...cardDesign.parse({}), stampColor: p.accent };
  const ink = inkOn(design.cardColor);
  const stampKind = !p.kind || p.kind === 'stamps' || p.kind === 'spin';
  const save = async () => {
    setSaving(true);
    try {
      const r = await api<{ saveUrl: string }>('POST', '/api/public/card/save', { cardToken: t });
      window.location.assign(r.saveUrl);
    } catch (e) {
      setError(e as ApiFailure);
    } finally {
      setSaving(false);
    }
  };
  const left = Math.max(0, card.view.required - card.view.filled);
  const redeem = async () => {
    setRedeeming(true);
    setRedeemErr(null);
    try {
      const r = await api<CardResp & { ticket: Ticket }>('POST', '/api/public/card/redeem', { cardToken: t, ref: redeemRef(card.memberCode, card.rewardCycle ?? 0) });
      prev.current = r;
      setData(r);
      setMoment(null);
      setTicket(r.ticket);
    } catch (e) {
      setRedeemErr((e as ApiFailure).message);
    } finally {
      setRedeeming(false);
    }
  };
  /** Reward Studio: the same EXISTING redeem call and idempotency ref; resolves with the server's ticket or throws. */
  const redeemPremium = async (): Promise<MetalTicket> => {
    try {
      const r = await api<CardResp & { ticket: Ticket }>('POST', '/api/public/card/redeem', { cardToken: t, ref: redeemRef(card.memberCode, card.rewardCycle ?? 0) });
      prev.current = r;
      setData(r);
      return metalOf(r.ticket);
    } catch (e) {
      throw new Error((e as ApiFailure).message);
    }
  };
  const studio = card.moment?.studio ?? null;
  const challenge = p.kind === 'challenge' ? card.challenge ?? null : null;
  const chCopy = challenge ? challengeCopy(challenge) : null;
  const liveTicket = card.ticket && Date.now() - card.ticket.redeemedAt < TICKET_LIFETIME_MS ? card.ticket : null;
  return (
    <main id="main" tabIndex={-1} className="k-public" data-photo={design.background === 'photo' || undefined} style={{ ['--shop-bg' as string]: design.cardColor, ['--shop-ink' as string]: ink, ...(design.background === 'photo' ? { ['--shop-photo' as string]: `url(${photoUrl(String(design.photo))})` } : {}) }}>
      <section className="k-public-in" aria-labelledby="card-h">
        <span className="k-actions" style={{ ['--pass-stamp' as string]: design.stampColor, ['--pass-stamp-ink' as string]: inkOn(design.stampColor) } as React.CSSProperties}>
          <Seal design={design as never} shopName={p.shopName} logoUrl={p.logoUrl} size={48} />
          <strong>{p.shopName}</strong>
        </span>
        {stampKind && <small style={{ fontWeight: 700, color: ink, opacity: 0.85 }}>{card.view.required} stamps earn {p.rewardText.charAt(0).toLowerCase() + p.rewardText.slice(1)}</small>}
        <h1 id="card-h">{stampKind ? (card.view.rewardsReady > 0 ? 'Your reward is ready.' : `${left} to go.`) : chCopy ? chCopy.title : 'Your card.'}</h1>
        {chCopy && challenge && (
          <p data-hp-id={UI.customerCard.challenge.line} data-status={challenge.status}>{chCopy.line}</p>
        )}
        {stampKind && <p>{card.view.rewardsReady > 0 ? 'Show this card at the counter to use it.' : `${card.view.filled} of ${card.view.required} stamps. ${p.rewardText} when it is full.`}</p>}
        <span style={{ display: 'grid', placeItems: 'center', width: '100%', minWidth: 0 }} key={bump} className={bump ? 'hp-card-pass-bump' : undefined} {...(challenge ? { 'data-hp-id': UI.customerCard.challenge.state, 'data-status': challenge.status } : {})}>
          {p.kind && p.kind !== 'stamps' && isProgrammeKind(p.kind) && Boolean(p.config) ? (
            // feat/customer-detail: every kind but Stamps draws the PROTOTYPE's card face (program-studio.js programmeWallet,
            // ported in desk/protoProgramme.ts) in the customer's REAL state, not a sample customer's progress.
            <CustomerProgrammeCard kind={p.kind} config={p.config} design={design as never} shopName={p.shopName} logoUrl={p.logoUrl} member={card.firstName || 'You'} code={card.memberCode}
              progress={{ visits: card.visits ?? 0, filled: card.view.filled, challenge }} />
          ) : p.kind && Boolean(p.config) ? (
            <Pass kind={p.kind} config={p.config as never} design={design as never} shopName={p.shopName} logoUrl={p.logoUrl} member={card.firstName || 'You'} code={card.memberCode} qrValue={card.memberCode} filled={stampKind ? card.view.filled : challenge ? challenge.done : undefined} startWeekday={challenge?.startWeekday ?? undefined} />
          ) : (
            <WebStampCard program={{ ...p, bookingUrl: null }} stamps={card.stamps} logoUrl={p.logoUrl} memberCode={card.memberCode} />
          )}
        </span>
        {card.level && (
          <span className="hp-level" data-testid="level-chip"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M12 2l2.7 6.7L22 9l-5.7 4.5L18 21l-6-4-6 4 1.7-7.5L2 9l7.3-.3L12 2Z" /></svg>{card.level.name} member · {card.level.perk}</span>
        )}
        {stampKind && card.view.rewardsReady > 0 && card.moment && (
          <button type="button" className="k-btn k-btn--lime k-btn--block" data-hp-id={UI.customerCard.studio.useReward} onClick={() => (studio ? setPremium('swipe') : setMoment({ celebrate: false }))}>{card.moment.selfRedeem ? 'Use my reward' : 'See my reward'}</button>
        )}
        {liveTicket && !ticket && !premium && (
          <button type="button" className="k-btn k-btn--block" data-hp-id={UI.customerCard.studio.ticketAgain} onClick={() => (studio ? setPremium('ticket') : setTicket(liveTicket))}>Show my reward ticket again</button>
        )}
        {card.wallet.syncPending && (
          <p className="k-banner" role="status">Your latest stamp is recorded. Your Wallet pass will catch up shortly.</p>
        )}
        <section className="k-form" aria-label="Save to your phone">
          {card.wallet.mode === 'google' && (
            <>
              <button type="button" className="hp-gwallet" onClick={() => void save()} disabled={saving} aria-label="Add to Google Wallet" data-testid="gwallet-save">
                <img src="/brand/google-wallet/add-to-google-wallet-en.svg" alt="Add to Google Wallet" height={60} />
              </button>
              {!isAndroid() && <small className="k-help">On a computer, Google saves the pass to your account and it appears in Wallet on your Android phone.</small>}
            </>
          )}
          {card.wallet.mode === 'mock' && (
            <button type="button" className="k-btn k-btn--lime k-btn--block" disabled={saving} onClick={() => void save()}>Save to simulated wallet (test)</button>
          )}
          {card.wallet.mode === 'off' && <p>Wallet saving is not available yet. Show this page at the counter.</p>}
          <small className="k-help">Apple Wallet: not available yet.</small>
          {p.hasBookingLink && (
            <button
              type="button"
              className="k-btn"
              onClick={async () => {
                try {
                  const r = await api<{ url: string }>('POST', '/api/public/card/booking', { cardToken: t });
                  window.open(r.url, '_blank', 'noopener');
                } catch (e) {
                  setError(e as ApiFailure);
                }
              }}
            >
              Book a visit
            </button>
          )}
        </section>
        {error && <p className="k-banner k-banner--err" role="alert">{error.message}</p>}
        {card.gift && (
          <p className="k-banner" role="status" data-testid="card-gift"><strong>A gift for you: {card.gift.text}.</strong> Show this card at the counter to get it.</p>
        )}
        {card.offers?.map((o, i) => (
          <p key={i} className="k-banner" role="status" data-testid="card-offer"><strong>Your offer: {o.title}.</strong> Show this card at the counter to use it, once.</p>
        ))}
        {card.invite && <InviteFriend invite={card.invite} shopName={p.shopName} />}
        {!card.ratedRecently && <RateVisit t={t} shopName={p.shopName} />}
        {card.shopNote && (
          <section className="k-form" aria-labelledby="note-h">
            <span id="note-h" className="hp-note-from">A note from {p.shopName}</span>
            <p style={{ margin: 0 }}>{card.shopNote.text}</p>
          </section>
        )}
        {card.googleReview && /^https:\/\//.test(card.googleReview.url) && (
          <section className="k-form" aria-labelledby="g-review-h" data-hp-id={UI.customerCard.review.panel}>
            <span id="g-review-h" className="hp-note-from">Public reviews</span>
            <a className="k-btn k-btn--block" href={card.googleReview.url} target="_blank" rel="noopener noreferrer" data-hp-id={UI.customerCard.review.link}>Review {p.shopName} on Google</a>
          </section>
        )}
        <span className="k-form k-public-more">
          {card.marketing && <OffersConsent t={t} shopName={p.shopName} marketing={card.marketing} onChange={(m) => setData((d) => d ? {
            ...d,
            card: {
              ...d.card,
              marketing: m,
              ...(!m.on && { offers: [], ...(d.card.shopNote?.marketing && { shopNote: null }) }),
            },
          } : d)} />}
          <details>
            <summary>If you lose this link</summary>
            <p>We don&apos;t ask who you are to find a card, so we can&apos;t look it up by name or email. Your card stays on this phone and in your Wallet pass if you saved it. If you clear this browser and don&apos;t have the pass, we can&apos;t recover the card on another device.</p>
          </details>
          <details>
            <summary>Reward terms</summary>
            <p>{p.rewardTerms}</p>
          </details>
          <details>
            <summary>Manage card</summary>
            <p>Deleting removes your stamps, any details you gave, and this card from {p.shopName}&apos;s records. A saved Wallet pass stops updating.</p>
            <button type="button" className="k-btn k-btn--danger" onClick={() => setConfirmDelete(true)}>Delete my card</button>
          </details>
        </span>
        {deleteError && <p className="k-banner k-banner--err" role="alert">Card not deleted. {deleteError} Your card is unchanged.</p>}
        {(p.visit?.hours || p.visit?.address) && (
          <section aria-labelledby="visit-h2">
            <h2 id="visit-h2" style={{ fontSize: '0.9rem', letterSpacing: '0.1em' }}>VISIT US</h2>
            <dl className="k-dl" style={{ color: 'inherit' }}>
              {p.visit.hours && <><dt style={{ color: 'inherit', opacity: 0.75 }}>Opening hours</dt><dd>{p.visit.hours}</dd></>}
              {p.visit.address && <><dt style={{ color: 'inherit', opacity: 0.75 }}>Address</dt><dd><a href={`https://www.google.com/maps/search/${encodeURIComponent(p.visit.address)}`} target="_blank" rel="noreferrer">{p.visit.address}</a></dd></>}
            </dl>
          </section>
        )}
        <AlertDialog
          isOpen={confirmDelete}
          onOpenChange={setConfirmDelete}
          title="Delete this card?"
          description={`You'll lose ${card.stamps} stamp${card.stamps === 1 ? '' : 's'}. This can't be undone.`}
          actionLabel="Delete card"
          actionVariant="destructive"
          onAction={async () => {
            try {
              await api('POST', '/api/public/card/delete', { cardToken: t });
              forget(t);
              setDeleted(true);
            } catch (e) {
              setDeleteError((e as Error).message);
            } finally {
              setConfirmDelete(false);
            }
          }}
        />
        <p className="k-foot">One stamp per paid visit: show your code at the counter. <button type="button" className="k-linkbtn" onClick={() => setConfirmDelete(true)}>Delete my card</button></p>
        <p className="k-foot">Stamp card by HuhPerks · <A href="/privacy">Privacy</A></p>
      </section>
      {moment && card.moment && card.view.rewardsReady > 0 && (
        <RewardMoment
          shopName={p.shopName}
          reward={p.rewardText}
          name={card.firstName ?? null}
          visits={card.visits ?? card.view.required}
          moment={card.moment}
          celebrate={moment.celebrate}
          colours={{ bg: design.cardColor, ink, accent: design.stampColor, accentInk: inkOn(design.stampColor) }}
          busy={redeeming}
          error={redeemErr}
          onRedeem={redeem}
          onClose={() => { setMoment(null); setRedeemErr(null); }}
        />
      )}
      {premium && studio && card.moment && (premium === 'ticket' ? liveTicket : true) && (
        <PremiumReward
          open={premium}
          studio={studio}
          shopName={p.shopName}
          logoUrl={p.logoUrl}
          reward={p.rewardText}
          firstName={card.firstName ?? null}
          headline={fillMoment(card.moment.headline, { name: card.firstName ?? null, visits: card.visits ?? card.view.required, reward: p.rewardText })}
          message={fillMoment(card.moment.message, { name: card.firstName ?? null, visits: card.visits ?? card.view.required, reward: p.rewardText })}
          selfRedeem={card.moment.selfRedeem}
          thankYouStamps={card.moment.thankYouStamps}
          stampCount={card.view.required}
          colours={{ bg: design.cardColor, accent: design.stampColor }}
          patternSeed={p.shopName}
          ticket={premium === 'ticket' && liveTicket ? metalOf(liveTicket) : null}
          redeem={redeemPremium}
          onClose={() => setPremium(null)}
        />
      )}
      {eventFx && <CelebrationLayer fixed effect={eventFx.fx.effect} playKey={eventFx.key} intensity={eventFx.fx.intensity} duration={eventFx.fx.duration} haptic={eventFx.fx.haptics} colours={eventFx.colours} zIndex={55} hpId="customer-card.studio.event" onDone={() => setEventFx(null)} />}
      {ticket && <LiveTicket shopName={p.shopName} name={card.firstName ?? null} reward={ticket.reward} redeemedAt={ticket.redeemedAt} thankYouStamps={ticket.thankYouStamps} onDone={() => setTicket(null)} cardColor={design.cardColor} stampColor={design.stampColor} />}
      {/* celebration-lottie: the stamp press plays above the toast when a stamp lands (none for Quiet or reduced motion) */}
      <LottieMoment names={lottieFor('stamp', card.moment?.effect)} play={bump} hpId="customer-card.lottie.stamp" className="hp-lottie--stamp" prefetch style={{ ['--hp-lottie-accent' as string]: design.stampColor }} />
      {toast && <p key={toast.id} className="hp-toast" role="status" data-testid="stamp-toast">{toast.text}</p>}
    </main>
  );
}

/** "How was your visit?" — 1 to 5 stars and an optional line; goes only to the shop (Reviews page). */
/**
 * ROADMAP-2 Phase 1: the customer's own offers consent, separate from the card itself. Turning it off is as easy as
 * turning it on (one tap, no sign-in) and keeps the card and its stamps.
 */
function OffersConsent({ t, shopName, marketing, onChange }: { t: string; shopName: string; marketing: { on: boolean; at: string | null }; onChange: (m: { on: boolean; at: string | null }) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = async (on: boolean) => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ marketing: { on: boolean; at: string | null } }>('POST', '/api/public/card/marketing', { cardToken: t, on });
      onChange(r.marketing);
    } catch (x) {
      setErr((x as ApiFailure).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <details data-hp-id={UI.customerCard.marketing.panel}>
      <summary data-hp-id={UI.customerCard.marketing.summary}>Offers and messages: {marketing.on ? 'on' : 'off'}</summary>
      <label className="k-switchrow" style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        <input type="checkbox" checked={marketing.on} disabled={busy} onChange={(e) => void set(e.target.checked)} data-hp-id={UI.customerCard.marketing.toggle} />
        <span>{marketingConsentText(shopName)}</span>
      </label>
      <p role="status" data-hp-id={UI.customerCard.marketing.status}>{marketing.on ? `On since ${marketing.at?.slice(0, 10) ?? 'now'}.` : 'Off. You get no offers or messages from the shop; your card and stamps stay as they are.'}</p>
      <p data-hp-id={UI.customerCard.marketing.note}>Notes about your own card (your reward is ready) and rare service notices from the shop still reach your card.</p>
      {err && <p className="k-banner k-banner--err" role="alert">{err}</p>}
    </details>
  );
}

function RateVisit({ t, shopName }: { t: string; shopName: string }) {
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle');
  const [err, setErr] = useState<string | null>(null);
  const [google, setGoogle] = useState<string | null>(null);
  // ROADMAP-2 Phase 1: asked whatever the stars (never only happy customers), once, and never for a reward.
  if (state === 'sent' && google)
    return (
      <section className="k-form" role="status" aria-labelledby="g-ask-h" data-hp-id={UI.customerCard.review.ask}>
        <h2 id="g-ask-h" style={{ margin: 0, fontSize: '1.25rem', fontWeight: 900 }}>Thanks for telling {shopName}</h2>
        <small className="k-help">Your stars stay private to {shopName}. If you like, you can also leave a public review on Google, whatever you thought. We only ask once.</small>
        <a className="k-btn k-btn--lime k-btn--block" href={google} target="_blank" rel="noopener noreferrer" data-hp-id={UI.customerCard.review.askLink}>Write a Google review</a>
        <button type="button" className="k-link" onClick={() => setGoogle(null)} data-hp-id={UI.customerCard.review.notNow}>Not now</button>
      </section>
    );
  if (state === 'sent') return <p className="k-form" role="status">Thank you. Only {shopName} sees your rating.</p>;
  return (
    <form className="k-form" aria-labelledby="rate-h" onSubmit={async (e) => {
      e.preventDefault();
      if (!stars) return;
      setState('busy');
      setErr(null);
      try {
        const r = await api<{ ok: true; google?: { url: string } }>('POST', '/api/public/card/feedback', { cardToken: t, rating: stars, comment });
        // only an https link from the shop's own settings (validated server-side as optHttps) is ever shown
        setGoogle(r.google?.url && /^https:\/\//.test(r.google.url) ? r.google.url : null);
        setState('sent');
      } catch (x) {
        setErr((x as ApiFailure).message);
        setState('idle');
      }
    }}>
      <h2 id="rate-h" style={{ margin: 0, fontSize: '1.25rem', fontWeight: 900 }}>How did today go?</h2>
      <small className="k-help">Your stars go straight to {shopName}, nobody else. It helps them do better next time.</small>
      <span className="hp-stars" role="group" aria-label="Your rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" aria-pressed={n <= stars} aria-label={`${n} star${n === 1 ? '' : 's'}`} onClick={() => setStars(n)}>
            <svg viewBox="0 0 24 24" width="30" height="30" fill="currentColor" aria-hidden="true"><path d="M12 2l2.7 6.7L22 9l-5.7 4.5L18 21l-6-4-6 4 1.7-7.5L2 9l7.3-.3L12 2Z" /></svg>
          </button>
        ))}
      </span>
      {stars > 0 && <textarea className="k-input" rows={2} maxLength={500} aria-label="Anything to add? (optional)" placeholder="Anything to add? (optional)" value={comment} onChange={(e) => setComment(e.target.value)} />}
      <button type="submit" className="k-btn k-btn--dark k-btn--block" disabled={!stars || state === 'busy'}>Send to {shopName}</button>
      {err && <small className="k-help" role="alert">{err}</small>}
    </form>
  );
}

export function MockWalletPage({ objectId }: { objectId: string }) {
  useTitle('Simulated wallet');
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setD(await api('GET', `/api/public/mock-wallet/${encodeURIComponent(objectId)}`));
    } catch (e) {
      setErr((e as Error).message);
    }
  }, [objectId]);
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <main id="main" tabIndex={-1} className="hp-customer">
      <Banner status="warning" title="Simulated wallet — test only" description="This is NOT Google Wallet. It shows exactly what HuhPerks would send to Google for this pass." />
      {err && <Banner status="error" title="No simulated pass" description={err} />}
      {d && (
        <figure className="hp-pass hp-pass--google">
          <div className="hp-pass-body" style={{ background: d.class?.hexBackgroundColor ?? '#333', color: '#fff' }}>
            <p className="hp-pass-issuer">{d.class?.issuerName}</p>
            <p className="hp-pass-title">{d.class?.programName}</p>
            <dl className="hp-pass-fields">
              <div>
                <dt>{d.object.loyaltyPoints.label}</dt>
                <dd data-testid="mock-balance">{d.object.loyaltyPoints.balance.string}</dd>
              </div>
              {d.object.secondaryLoyaltyPoints && (
                <div>
                  <dt>{d.object.secondaryLoyaltyPoints.label}</dt>
                  <dd data-testid="mock-rewards">{d.object.secondaryLoyaltyPoints.balance.int}</dd>
                </div>
              )}
              {d.object.accountName && (
                <div>
                  <dt>Name</dt>
                  <dd>{d.object.accountName}</dd>
                </div>
              )}
            </dl>
            <p className="hp-mono">{d.object.barcode.alternateText}</p>
          </div>
          <figcaption>
            Pass version {d.version}, {d.state.toLowerCase()}, updated at {new Date(d.updatedAt).toLocaleTimeString('en-IE')}
          </figcaption>
        </figure>
      )}
      <Button label="Refresh" onClick={() => void load()} />
      <Button label="Back" variant="ghost" onClick={() => history.back()} />
    </main>
  );
}

/** v3.2 Bring a friend: the customer's own invite link (only shown while the shop has it on). */
function InviteFriend({ invite, shopName }: { invite: { url: string; extraStamps: number }; shopName: string }) {
  const [copied, setCopied] = useState(false);
  const n = invite.extraStamps;
  const share = async () => {
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ title: shopName, text: `Get a ${shopName} stamp card with me`, url: invite.url });
        return;
      }
      await navigator.clipboard.writeText(invite.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      /* share sheet closed */
    }
  };
  return (
    <section className="k-form" aria-labelledby="friend-h" data-testid="invite-friend">
      <strong id="friend-h">Bring a friend</strong>
      <p style={{ margin: 0 }}>{`Send a friend your link. When they get their first stamp, you both get ${n} extra stamp${n === 1 ? '' : 's'}.`}</p>
      <input className="k-input" readOnly aria-label="Your invite link" value={invite.url} onFocus={(e) => e.target.select()} />
      <button type="button" className="k-btn k-btn--lime k-btn--block" onClick={() => void share()}>{copied ? 'Link copied' : 'Share my link'}</button>
    </section>
  );
}
