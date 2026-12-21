// Customer pages: join (from the counter QR), my card, simulated wallet. No accounts, no PII.
import { previewStampGift, safeLinkUrl, type PreviewStampGift } from '../../shared/proto-card';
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
import { earningLines } from '../../shared/stamp-earning';
import { blocksStampFallback, prizeChances, type KindConfig } from '../../shared/schemas/programs';
import { WebStampCard } from '../components/cards';
import { StampGlyph, Wordmark } from '../components/brand';
import { A, navigate, useTitle } from '../lib/router';
import { api, ApiFailure } from '../lib/api';
import { useTurnstile } from '../lib/turnstile';
import '../app/theme.css';
import { Pass, Seal } from '../app/pass';
import { cardDesign, inkOn } from '../../shared/schemas/design';
import { LiveTicket, RewardMoment, TICKET_LIFETIME_MS, fillMoment, type Effect } from '../components/celebrate';
import { LottieMoment } from '../components/LottieMoment';
import { PremiumReward } from '../premium/PremiumReward';
import { CelebrationLayer } from '../premium/CelebrationLayer';
import type { MetalTicket } from '../premium/MetalCard';
import { TICKET_POLICY_MS, effectiveStudio, paletteFor, resolveCelebration, stampEvent, visitMilestone, type Resolved, type StudioConfig } from '../../shared/studio';
import { lottieFor } from '../lib/lottie-manifest';
import { marketingConsentText } from '../../shared/messaging-policy';
import { joinInstagram, joinSettingsFrom } from '../app/desk/protoJoin';
import type { CardDesign } from '../../shared/schemas/design';
import type { ProgramKind } from '../../shared/schemas/programs';
import '../app/desk/proto.css';
import { CardFace } from './join/CardFace';
import { Glyph, JoinScreen, type JoinDetailsInput, type JoinField, type JoinProblem } from './join/JoinScreen';
import { JoinSuccess } from './join/JoinSuccess';
import { draftCopy } from './join/copy';
import './customer-card.css';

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

/** sessionStorage flag (no token in it): this tab just joined this card, so the card page opens on "You're in" once. */
export const joinedKey = (code: string) => `hp.joined.${code}`;

/** A join failure in the customer's words; field problems from the server land on their field. */
function joinProblem(e: ApiFailure, shopName: string): JoinProblem {
  if (e.status === 429) return { message: 'Too many tries. Wait a minute and try again.' };
  if (e.code === 'HUMAN_CHECK_FAILED' || e.code === 'TURNSTILE_FAILED') return { message: 'We couldn’t check you’re a person. Try again.' };
  if (e.code === 'PROGRAM_NOT_ACCEPTING') return { message: `${shopName} isn’t taking new cards right now.` };
  if (e.status === 400 && e.fields?.length) {
    const fields: Partial<Record<JoinField, string>> = {};
    for (const f of e.fields) {
      const k = f.field.replace(/^details\./, '');
      if (k === 'consent') fields.consent = 'Tick the box to keep your name or birthday, or leave them empty.';
      else if (k === 'birthdayDay' || k === 'birthdayMonth') fields.birthday = k === 'birthdayDay' && /exist/.test(f.message) ? 'That day doesn’t exist in that month.' : 'Pick both a month and a day, or leave both empty.';
      else if (k === 'email') fields.email = 'Enter an email like name@example.com, or leave it empty.';
      else if (k === 'firstName') fields.firstName = 'Use up to 40 letters for your first name.';
    }
    if (Object.keys(fields).length) return { message: 'Some details need fixing.', fields };
  }
  return { message: e.message || 'We couldn’t get your card. Try again.' };
}

export function JoinPage({ code }: { code: string }) {
  useTitle('Join');
  const origin = useMemo(joinOrigin, []);
  const [data, setData] = useState<{ accepting: boolean; mode: string; program: PublicProgram; wallet: { mode: string; label: string; apple?: boolean }; turnstileSiteKey?: string | null } | null>(null);
  const [error, setError] = useState<ApiFailure | null>(null);
  const [problem, setProblem] = useState<JoinProblem | null>(null);
  const [busy, setBusy] = useState(false);
  const [existing, setExisting] = useState(() => cards()[code]);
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

  const join = async (details: JoinDetailsInput) => {
    setBusy(true);
    setProblem(null);
    // Reuse the pending token on retry, so a lost response never creates a second card.
    const pending = JSON.parse(localStorage.getItem(PENDING_KEY) ?? '{}') as Record<string, string>;
    const t = pending[code] ?? token();
    localStorage.setItem(PENDING_KEY, JSON.stringify({ ...pending, [code]: t }));
    try {
      const turnstileToken = await human.getToken();
      // details only with the consent tick (the server refuses them otherwise); the offers tick stands on its own
      await api('POST', `/api/public/join/${encodeURIComponent(code)}`, { cardToken: t, turnstileToken, details: details.consent ? details : { marketing: details.marketing }, ...origin });
      remember(code, t);
      delete pending[code];
      localStorage.setItem(PENDING_KEY, JSON.stringify(pending));
      try { sessionStorage.setItem(joinedKey(code), '1'); } catch { /* private mode: the card page simply opens as usual */ }
      navigate(`/card#${t}`);
    } catch (e) {
      const f = e instanceof ApiFailure ? e : new ApiFailure(0, 'HUMAN_CHECK_FAILED', (e as Error).message, undefined, true);
      setProblem(joinProblem(f, data?.program.shopName ?? 'This shop'));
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
        <Banner status="error" title={error?.status === 404 ? 'This QR code isn’t active' : error?.status === 429 ? 'Too many tries' : 'We couldn’t load this card'}
          description={error?.status === 404 ? 'Ask the shop for a new one.' : error?.status === 429 ? 'Wait a minute and try again.' : error?.message} />
        {error?.retryable && <Button label="Try again" onClick={() => void load()} />}
        <PoweredBy />
      </main>
    );
  }
  const p = data.program as PublicProgram & PublicV2;
  const kind = (p.kind ?? 'stamps') as ProgramKind;
  const jp = p.joinPage ?? { headline: 'Get your stamp card', welcome: '', welcomeStamp: true, askBirthday: true, askEmail: false };
  const design = (p.design ?? { ...cardDesign.parse({}), stampColor: p.accent }) as CardDesign;
  const js = joinSettingsFrom({ ...jp }, { address: p.visit?.address ?? '', hours: p.visit?.hours ?? '', instagram: p.visit?.instagram ?? '', website: '' });
  return (
    <JoinScreen
      mode="live"
      shop={{ shopName: p.shopName, cardTitle: (p as { cardName?: string }).cardName ?? p.shopName, logoUrl: p.logoUrl, kind, config: p.config, design, currency: p.currency }}
      copy={js}
      state={!data.accepting ? 'closed' : existing ? 'existing' : 'form'}
      draft={blocksStampFallback(kind) ? draftCopy(kind) : null}
      test={data.mode !== 'live'}
      busy={busy}
      problem={problem}
      onSubmit={(d) => void join(d)}
      onOpenExisting={() => existing && navigate(`/card#${existing}`)}
      onAnother={() => { forgetCode(code); setExisting(undefined); }}
      humanRef={human.ref}
      humanFailed={human.failed}
    />
  );
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
interface PublicV2 {
  currency?: string;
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
  lastDayLink?: { label: string; url: string } | null;
}

/** The headline and one line for a Challenge card, in the customer's words. */
export function challengeCopy(ch: CustomerChallenge): { title: string; line: string } {
  const rest = ch.restLeft === 1 ? '1 rest day' : `${ch.restLeft} rest days`;
  switch (ch.status) {
    case 'none': return { title: `${ch.days} days to go.`, line: `Check in at the counter to begin. Keep it up for ${ch.days} days and ${ch.reward.charAt(0).toLowerCase() + ch.reward.slice(1)} is yours.` };
    case 'pending': return { title: `Day ${ch.done} of ${ch.days}.`, line: `You checked in. Today counts at ${ch.countsAtText ?? 'closing'}.` };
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
    memberCode: string; stamps: number; view: CardView; wallet: { mode: string; label: string; prepared: boolean; syncPending: boolean; testMode?: boolean; apple?: boolean }; joinedAt?: number;
    // v3.2 extras (older servers omit them)
    firstName?: string | null; /** the name as the Wallet pass shows it (first name + last initial) */ passName?: string | null; visits?: number; level?: { name: string; perk: string } | null; rewardCycle?: number;
    moment?: { effect: Effect; headline: string; message: string; thankYouStamps: number; selfRedeem: boolean; /** Reward Studio: present only once the shop published one */ studio?: StudioConfig } | null;
    ticket?: Ticket | null; shopNote?: { text: string; at: number } | null; ratedRecently?: boolean;
    /** ROADMAP-2 Phase 1: the shop's Google review link for every eligible card (never rating-gated, never rewarded). */
    googleReview?: { url: string } | null;
    /** ROADMAP-2 Phase 1: the customer's own offers consent (separate from keeping their details). */
    marketing?: { on: boolean; at: string | null };
    invite?: { url: string; extraStamps: number } | null;
    gift?: { text: string; atStamp: number } | null;
    giftClaimed?: { text: string; atStamp: number } | null;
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
  return { reference: t.reference ?? '—', redeemedAt: t.redeemedAt, expiresAt: t.expiresAt ?? t.redeemedAt + TICKET_POLICY_MS, thankYouStamps: t.thankYouStamps, reward: t.reward };
}

/**
 * The Reward Studio celebration this card plays (owner decision 2026-12-19: every stamp and spin card plays one). A
 * published `moment.studio` wins; a moment without one (older cards, new shops) plays the studio equivalent of its
 * saved classic effect. Read path only: nothing stored changes. Other kinds have no full-card moment: null.
 */
function studioOf(r: CardResp): StudioConfig | null {
  const prog = r.program as PublicProgram & PublicV2;
  if (prog.kind && prog.kind !== 'stamps' && prog.kind !== 'spin') return null;
  const m = r.card.moment;
  if (!m) return null;
  const d = prog.design;
  return effectiveStudio(m, d?.cardColor ?? '#111111', d?.stampColor ?? r.program.accent);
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
  // "You're in" (card spec §5.3): shown once, right after joining in this tab. The flag holds no token, and it is
  // cleared at once, so a reload or a later visit opens the normal card page.
  const [justJoined, setJustJoined] = useState(() => {
    try {
      const code = Object.entries(cards()).find(([, v]) => v === t)?.[0];
      if (!code || sessionStorage.getItem(joinedKey(code)) !== '1') return false;
      sessionStorage.removeItem(joinedKey(code));
      return true;
    } catch { return false; }
  });
  const [walletBusy, setWalletBusy] = useState<'google' | 'apple' | null>(null);
  const [walletError, setWalletError] = useState<string | null>(null);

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
    const studio = studioOf(next);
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
  const spin = p.kind === 'spin';
  const draftPreview = blocksStampFallback(p.kind);
  const levelsPreview = p.kind === 'levels';
  const prepaidPreview = p.kind === 'prepaid';
  const stampKind = !p.kind || p.kind === 'stamps' || spin;
  const earning = stampKind && p.config ? (p.config as KindConfig['stamps']).earn : null;
  const spinPrizes = spin ? (p.config as KindConfig['spin'] | null)?.prizes ?? [] : [];
  const spinChances = prizeChances(spinPrizes);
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
  const futureGift = stampKind && p.config
    ? previewStampGift((p.config as { gift?: Parameters<typeof previewStampGift>[0] }).gift, card.view.required)
    : undefined;
  const giftMark: PreviewStampGift | undefined = card.gift ? { at: card.gift.atStamp, text: card.gift.text, status: 'reached' }
    : card.giftClaimed ? { at: card.giftClaimed.atStamp, text: card.giftClaimed.text, status: 'collected' }
    : futureGift && card.view.filled < futureGift.at ? { ...futureGift, status: 'upcoming' } : undefined;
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
  // Reward Studio's premium flow, for stamp and spin cards (a spin's prize is drawn by the server in the redeem call and
  // comes back as ticket.reward; the wheel only draws it). A design-only preview never redeems.
  const studio = draftPreview ? null : studioOf(data);
  const momentReward = spin ? 'a spin for a prize' : p.rewardText;
  const challenge = p.kind === 'challenge' ? card.challenge ?? null : null;
  const chCopy = challenge ? challengeCopy(challenge) : null;
  const completionLink = (challenge?.status === 'ready' || challenge?.status === 'redeemed') ? challenge.lastDayLink : null;
  const completionUrl = completionLink ? safeLinkUrl(completionLink.url) : '';
  const liveTicket = card.ticket && Date.now() - card.ticket.redeemedAt < TICKET_LIFETIME_MS ? card.ticket : null;
  // retest B: the card's own name titles the card (as on the pass and at the counter); the shop name stays where it
  // means the shop (notes, ratings, reviews, consent, deletion)
  const cardTitle = (p as { cardName?: string }).cardName ?? p.shopName;
  const apple = card.wallet.apple === true && !draftPreview;
  const visit = p.visit;
  const ig = joinInstagram(visit?.instagram);
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  /** Apple Wallet (only when the server has it on): the .pkpass comes back in the response; the token stays in the body. */
  const saveApple = async () => {
    setWalletBusy('apple');
    setWalletError(null);
    try {
      const r = await fetch('/api/public/card/apple', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ cardToken: t }) });
      if (!r.ok) throw new Error('apple');
      const url = URL.createObjectURL(await r.blob());
      window.location.assign(url);
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      setWalletError('Apple Wallet didn’t open. Try again, or show this page at the counter.');
    } finally {
      setWalletBusy(null);
    }
  };
  const saveGoogle = async () => {
    setWalletBusy('google');
    setWalletError(null);
    try {
      const r = await api<{ saveUrl: string }>('POST', '/api/public/card/save', { cardToken: t });
      window.location.assign(r.saveUrl);
    } catch {
      setWalletError(card.wallet.mode === 'mock' ? 'The simulated Wallet didn’t open. Try again.' : 'Google Wallet didn’t open. Try again, or show this page at the counter.');
      setWalletBusy(null);
    }
  };
  const deleteDialog = (
    <AlertDialog
      isOpen={confirmDelete}
      onOpenChange={setConfirmDelete}
      title="Delete this card?"
      description={card.stamps > 0 ? `You'll lose ${card.stamps} stamp${card.stamps === 1 ? '' : 's'}. This can't be undone.` : 'Your card and any details you gave are removed. This can\'t be undone.'}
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
  );
  if (justJoined && !draftPreview) {
    const cfg = (p.config ?? {}) as { stamps?: number; reward?: string; days?: number };
    return (
      <>
        <main id="main" tabIndex={-1} className="hp-join-success-page">
          <JoinSuccess
            shop={{ shopName: p.shopName, cardTitle, logoUrl: p.logoUrl, kind: (p.kind ?? 'stamps') as ProgramKind, config: p.config, design: design as CardDesign, currency: p.currency }}
            firstName={card.firstName ?? null}
            card={{ member: card.passName || card.firstName || 'You', code: card.memberCode, qrValue: card.memberCode, filled: card.view.filled, visits: card.visits ?? 0, challenge, gift: giftMark }}
            wallet={{ mode: card.wallet.mode, apple }}
            platform={ios ? 'ios' : isAndroid() ? 'android' : 'other'}
            busy={walletBusy}
            error={walletError ?? (deleteError ? `Card not deleted. ${deleteError} Your card is unchanged.` : null)}
            rules={{ stamps: card.view.required, reward: spin ? 'a spin for a prize' : cfg.reward ?? p.rewardText, days: cfg.days }}
            welcomeStamp={card.stamps > 0}
            onGoogle={() => void saveGoogle()}
            onApple={() => void saveApple()}
            onSkip={() => setJustJoined(false)}
            onDelete={() => setConfirmDelete(true)}
          >
            <LottieMoment names={card.stamps > 0 ? lottieFor('stamp', card.moment?.effect) : []} play={card.stamps > 0 ? 1 : 0} hpId="join.success.lottie" className="hp-lottie--stamp" style={{ ['--hp-lottie-accent' as string]: design.stampColor }} />
          </JoinSuccess>
        </main>
        {deleteDialog}
      </>
    );
  }
  return (
    <main id="main" tabIndex={-1} className="k-public hp-public-card" style={{ ['--shop-bg' as string]: design.cardColor }}>
      <section className="k-public-in" aria-labelledby="card-h" data-hp-section={UI.customerCard.section}>
        <div className="hp-public-card__intro" data-challenge={!!challenge || undefined}>
          {!challenge && <span className="k-actions hp-public-card__shop" style={{ ['--pass-stamp' as string]: design.stampColor, ['--pass-stamp-ink' as string]: inkOn(design.stampColor) } as React.CSSProperties}>
            <Seal design={design as never} shopName={cardTitle} logoUrl={p.logoUrl} size={36} />
            <strong data-hp-id={UI.customerCard.title}>{cardTitle}</strong>
          </span>}
          {stampKind && <small className="hp-public-card__eyebrow">{card.view.required} stamps earn {spin ? 'a spin for a prize' : p.rewardText.charAt(0).toLowerCase() + p.rewardText.slice(1)}</small>}
          <h1 id="card-h">{stampKind ? (card.view.rewardsReady > 0 ? (spin ? 'Your spin is ready.' : 'Your reward is ready.') : `${left} to go.`) : chCopy ? chCopy.title : 'Your card.'}</h1>
          {spin && (
            <p>{card.view.rewardsReady > 0
              ? (card.moment?.selfRedeem ? 'Show your card at the counter. Staff can spin for you, or you can use the spin on this card.' : 'Show your card at the counter and staff will spin for you.')
              : `${card.view.filled} of ${card.view.required} stamps. Every spin wins a prize.`}</p>
          )}
          {stampKind && !spin && <p>{card.view.rewardsReady > 0 ? 'Show this card at the counter to use it.' : `${card.view.filled} of ${card.view.required} stamps. ${p.rewardText} when it is full.`}</p>}
        </div>
        {draftPreview && <p className="k-banner" role="status">{p.kind === 'coupon' ? 'Coupon test card. It cannot be redeemed or saved to Wallet.' : p.kind === 'visit_pack' ? 'Visit Pack test card. No pack has been issued, and checkout and Wallet saving are unavailable.' : p.kind === 'membership' ? 'Membership test card. There is no active subscription or checkout, and it cannot save to Wallet.' : prepaidPreview ? 'Prepaid test card. It cannot take payments, load credit, spend or save to Wallet.' : levelsPreview ? 'Levels test card. It does not record visits, activate perks or save to Wallet.' : 'Points test card. It cannot earn, spend or save points to Wallet.'}</p>}
        {card.gift ? (
          <section className="k-banner k-banner--ok hp-customer-gift" role="status" data-testid="card-gift">
            <strong>Gift ready: {card.gift.text}</strong>
            <span>Show this card’s QR at the counter. Staff will hand you the gift and mark it collected.</span>
          </section>
        ) : card.giftClaimed ? (
          <p className="k-banner hp-customer-gift" role="status" data-testid="card-gift-collected"><strong>Gift collected: {card.giftClaimed.text}</strong><span>Your stamps are still on the card.</span></p>
        ) : giftMark?.status === 'upcoming' && (
          <p className="k-banner hp-customer-gift" data-testid="card-gift-upcoming"><strong>Halfway gift at stamp {giftMark.at}</strong><span>{giftMark.text}</span></p>
        )}
        <span style={{ display: 'grid', placeItems: 'center', width: '100%', minWidth: 0 }} key={bump} className={bump ? 'hp-card-pass-bump' : undefined} {...(challenge ? { 'data-hp-id': UI.customerCard.challenge.state, 'data-status': challenge.status } : {})}>
          <CardFace kind={p.kind} config={p.config} design={design as CardDesign} title={cardTitle} logoUrl={p.logoUrl} member={card.passName || card.firstName || 'You'} code={card.memberCode} qrValue={card.memberCode} currency={p.currency}
            filled={card.view.filled} visits={card.visits ?? 0} challenge={challenge} gift={giftMark}
            fallback={<WebStampCard program={{ ...p, bookingUrl: null }} stamps={card.stamps} logoUrl={p.logoUrl} memberCode={card.memberCode} />} />
        </span>
        {chCopy && challenge && (
          <p className="hp-challenge-customer-instruction" data-hp-id={UI.customerCard.challenge.line} data-status={challenge.status}>{chCopy.line}</p>
        )}
        {completionLink && completionUrl && (
          <section className="k-banner k-banner--ok hp-customer-gift" aria-label="Challenge completion link">
            <strong>Challenge complete</strong>
            <a className="k-btn" href={completionUrl} target="_blank" rel="noopener noreferrer">{completionLink.label}</a>
          </section>
        )}
        {card.level && (
          <span className="hp-level" data-testid="level-chip"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M12 2l2.7 6.7L22 9l-5.7 4.5L18 21l-6-4-6 4 1.7-7.5L2 9l7.3-.3L12 2Z" /></svg>{card.level.name} member · {card.level.perk}</span>
        )}
        {stampKind && card.view.rewardsReady > 0 && card.moment && (
          <button type="button" className="k-btn k-btn--lime k-btn--block" data-hp-id={UI.customerCard.studio.useReward} onClick={() => (studio ? setPremium('swipe') : setMoment({ celebrate: false }))}>{spin ? (card.moment.selfRedeem ? 'Use my spin' : 'See my spin') : card.moment.selfRedeem ? 'Use my reward' : 'See my reward'}</button>
        )}
        {!draftPreview && liveTicket && !ticket && !premium && (
          <button type="button" className="k-btn k-btn--block" data-hp-id={UI.customerCard.studio.ticketAgain} onClick={() => (studio ? setPremium('ticket') : setTicket(liveTicket))}>Show my reward ticket again</button>
        )}
        {card.wallet.syncPending && (
          <p className="k-banner" role="status">{challenge ? 'Your check-in is recorded. Your Wallet pass will catch up shortly.' : 'Your latest stamp is recorded. Your Wallet pass will catch up shortly.'}</p>
        )}
        {/* Ask only after a visit or once the card has been around long enough. */}
        {!card.ratedRecently && ((card.visits ?? 0) > 0 || Date.now() - (card.joinedAt ?? 0) > 12 * 3600_000) && <RateVisit t={t} shopName={p.shopName} />}
        {(!draftPreview || p.hasBookingLink || walletError) && (
          <section className="hp-public-wallet" aria-label="Save to your phone">
            {!draftPreview && card.wallet.mode === 'google' && (
              <>
                <button type="button" className="hp-gwallet" onClick={() => void save()} disabled={saving} aria-label="Add to Google Wallet" data-testid="gwallet-save">
                  <img src="/brand/google-wallet/add-to-google-wallet-en.svg" alt="Add to Google Wallet" height={60} />
                </button>
                {!isAndroid() && <small className="k-help">On a computer, Google saves the pass to your account and it appears in Wallet on your Android phone.</small>}
              </>
            )}
            {!draftPreview && card.wallet.mode === 'mock' && (
              <div className="hp-public-wallet__demo">
                <button type="button" className="k-btn k-btn--block hp-public-wallet__preview" data-hp-id="customer-card.wallet.preview" disabled={saving} onClick={() => void save()}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18m-5 5h2"/></svg>
                  Preview Wallet pass
                </button>
                <small><strong>Test mode.</strong> Opens a sample in your browser, not in Apple or Google Wallet.</small>
              </div>
            )}
            {card.wallet.mode === 'off' && !apple && !draftPreview && <p>Wallet saving is not available yet. Show this page at the counter.</p>}
            {apple && (
              <button type="button" className="k-btn k-btn--dark k-btn--block hp-public-wallet__apple" disabled={walletBusy != null} onClick={() => void saveApple()} data-hp-id="customer-card.wallet.apple">{walletBusy === 'apple' ? 'Opening Apple Wallet…' : 'Add to Apple Wallet'}</button>
            )}
            {!apple && ios && card.wallet.mode === 'google' && !draftPreview && <small className="k-help">On an iPhone? Apple Wallet is coming soon. Until then, show this page at the counter.</small>}
            {walletError && <p className="k-banner k-banner--err" role="alert">{walletError}</p>}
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
        )}
        {error && <p className="k-banner k-banner--err" role="alert">{error.message}</p>}
        {card.offers?.map((o, i) => (
          <p key={i} className="k-banner" role="status" data-testid="card-offer"><strong>Your offer: {o.title}.</strong> Show this card at the counter to use it, once.</p>
        ))}
        {card.shopNote && (
          <section className="k-form" aria-labelledby="note-h" data-hp-section={UI.customerCard.note}>
            <span id="note-h" className="hp-note-from">A note from {p.shopName}</span>
            <p className="hp-note-text">{card.shopNote.text}</p>
          </section>
        )}
        {card.googleReview && /^https:\/\//.test(card.googleReview.url) && (
          <section className="k-form" aria-labelledby="g-review-h" data-hp-id={UI.customerCard.review.panel}>
            <span id="g-review-h" className="hp-note-from">Public reviews</span>
            <a className="k-btn k-btn--block" href={card.googleReview.url} target="_blank" rel="noopener noreferrer" data-hp-id={UI.customerCard.review.link}>Review {p.shopName} on Google</a>
          </section>
        )}
        {(earning || spinPrizes.length > 0 || (card.invite && !challenge)) && (
          <section className="k-form hp-public-card__details" aria-label="Card details">
            {earning && (
              <details className="hp-spin-chances">
                <summary>How you earn stamps</summary>
                <ul>{earningLines(earning, p.currency ?? 'EUR').map((line) => <li key={line}>{line}</li>)}</ul>
              </details>
            )}
            {spinPrizes.length > 0 && (
              <details className="hp-spin-chances">
                <summary>Prizes and chances</summary>
                <dl>{spinPrizes.map((prize, i) => <div key={i}><dt>{prize.title}</dt><dd>{spinChances[i]}%</dd></div>)}</dl>
                <small>Chances are rounded. Every spin wins one prize.</small>
              </details>
            )}
            {card.invite && !challenge && <InviteFriend invite={card.invite} shopName={p.shopName} />}
          </section>
        )}
        <span className="k-form k-public-more">
          {card.marketing && <OffersConsent t={t} shopName={p.shopName} marketing={card.marketing} onChange={(m) => setData((d) => (d ? { ...d, card: { ...d.card, marketing: m } } : d))} />}
          <details>
            <summary data-hp-id={UI.customerCard.manage.lostLink}>If you lose this link</summary>
            <p>We don&apos;t ask who you are to find a card, so we can&apos;t look it up by name or email. Your card stays on this phone and in your Wallet pass if you saved it. If you clear this browser and don&apos;t have the pass, we can&apos;t recover the card on another device.</p>
          </details>
          <details>
            <summary data-hp-id={UI.customerCard.manage.terms}>Reward terms</summary>
            <p>{p.rewardTerms}</p>
          </details>
          <details>
            <summary data-hp-id={UI.customerCard.manage.panel}>Manage card</summary>
            <p>Deleting removes {challenge ? 'your challenge progress' : 'your stamps'}, any details you gave, and this card from {p.shopName}&apos;s records. A saved Wallet pass stops updating.</p>
            <button type="button" className="k-btn k-btn--danger" onClick={() => setConfirmDelete(true)} data-hp-id={UI.customerCard.manage.delete}>Delete my card</button>
          </details>
        </span>
        {deleteError && <p className="k-banner k-banner--err" role="alert">Card not deleted. {deleteError} Your card is unchanged.</p>}
        {visit && (visit.hours || visit.address || ig) && (
          <section className="hp-public-visit" aria-labelledby="visit-h2" data-hp-section="customer-card.visit">
            <h2 id="visit-h2">Visit {p.shopName}</h2>
            <dl className="hp-public-visit__list">
              {visit.hours && <div><dt><Glyph name="clock" /><span className="hpj-sr">Opening hours</span></dt><dd>{visit.hours}</dd></div>}
              {visit.address && <div><dt><Glyph name="pin" /><span className="hpj-sr">Address</span></dt><dd><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(visit.address)}`} target="_blank" rel="noopener noreferrer" data-hp-id="customer-card.visit.address">{visit.address}</a></dd></div>}
              {ig && <div><dt><Glyph name="instagram" /><span className="hpj-sr">Instagram</span></dt><dd><a href={`https://www.instagram.com/${encodeURIComponent(ig)}/`} target="_blank" rel="noopener noreferrer" data-hp-id="customer-card.visit.instagram">@{ig}</a></dd></div>}
            </dl>
          </section>
        )}
        {deleteDialog}
        <p className="k-foot">{draftPreview ? (p.kind === 'coupon' ? 'Coupon preview only.' : p.kind === 'visit_pack' ? 'Visit Pack preview only.' : p.kind === 'membership' ? 'Membership preview only.' : prepaidPreview ? 'Prepaid preview only.' : levelsPreview ? 'Levels preview only.' : 'Points preview only.') : challenge ? 'Show your code at the counter to check in.' : 'Show your code at the counter.'} <button type="button" className="k-linkbtn" onClick={() => setConfirmDelete(true)} data-hp-id={UI.customerCard.manage.deleteFoot}>Delete my card</button></p>
        <p className="k-foot">{challenge ? 'Challenge card' : 'Stamp card'} by HuhPerks · <A href="/privacy">Privacy</A></p>
      </section>
      {!draftPreview && moment && card.moment && card.view.rewardsReady > 0 && (
        <RewardMoment
          shopName={p.shopName}
          reward={spin ? 'a spin for a prize' : p.rewardText}
          spin={spin}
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
          reward={spin ? 'A spin for a prize' : p.rewardText}
          firstName={card.firstName ?? null}
          headline={fillMoment(card.moment.headline, { name: card.firstName ?? null, visits: card.visits ?? card.view.required, reward: momentReward })}
          message={fillMoment(card.moment.message, { name: card.firstName ?? null, visits: card.visits ?? card.view.required, reward: momentReward })}
          selfRedeem={card.moment.selfRedeem}
          thankYouStamps={card.moment.thankYouStamps}
          stampCount={card.view.required}
          colours={{ bg: design.cardColor, accent: design.stampColor }}
          patternSeed={p.shopName}
          ticket={premium === 'ticket' && liveTicket ? metalOf(liveTicket) : null}
          redeem={redeemPremium}
          onClose={() => setPremium(null)}
          spinPrizes={spin ? spinPrizes : null}
        />
      )}
      {eventFx && <CelebrationLayer fixed effect={eventFx.fx.effect} playKey={eventFx.key} intensity={eventFx.fx.intensity} duration={eventFx.fx.duration} haptic={eventFx.fx.haptics} colours={eventFx.colours} zIndex={55} hpId="customer-card.studio.event" onDone={() => setEventFx(null)} />}
      {!draftPreview && ticket && <LiveTicket shopName={p.shopName} name={card.firstName ?? null} reward={ticket.reward} redeemedAt={ticket.redeemedAt} thankYouStamps={ticket.thankYouStamps} onDone={() => setTicket(null)} cardColor={design.cardColor} stampColor={design.stampColor} />}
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
      <section className="k-form" role="status" aria-labelledby="g-ask-h" data-hp-id={UI.customerCard.review.ask} data-hp-section={UI.customerCard.review.ask}>
        <h2 id="g-ask-h" style={{ margin: 0, fontSize: '1.25rem', fontWeight: 900 }}>Thanks for telling {shopName}</h2>
        <small className="k-help">Your stars stay private to {shopName}. If you like, you can also leave a public review on Google, whatever you thought. We only ask once.</small>
        <a className="k-btn k-btn--lime k-btn--block" href={google} target="_blank" rel="noopener noreferrer" data-hp-id={UI.customerCard.review.askLink}>Write a Google review</a>
        <button type="button" className="k-link" onClick={() => setGoogle(null)} data-hp-id={UI.customerCard.review.notNow}>Not now</button>
      </section>
    );
  if (state === 'sent') return <p className="k-form" role="status">Thank you. Only {shopName} sees your rating.</p>;
  return (
    <form className="k-form hp-public-card__rating" aria-labelledby="rate-h" data-hp-section={UI.customerCard.rate.form} onSubmit={async (e) => {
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
      <h2 id="rate-h">How did today go?</h2>
      <small className="k-help">Your stars go straight to {shopName}, nobody else. It helps them do better next time.</small>
      <span className="hp-stars" role="group" aria-label="Your rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" aria-pressed={n <= stars} aria-label={`${n} star${n === 1 ? '' : 's'}`} onClick={() => setStars(n)}>
            <svg viewBox="0 0 24 24" width="30" height="30" fill="currentColor" aria-hidden="true"><path d="M12 2l2.7 6.7L22 9l-5.7 4.5L18 21l-6-4-6 4 1.7-7.5L2 9l7.3-.3L12 2Z" /></svg>
          </button>
        ))}
      </span>
      {stars > 0 && <textarea className="k-input" rows={2} maxLength={500} aria-label="Anything to add? (optional)" placeholder="Anything to add? (optional)" value={comment} onChange={(e) => setComment(e.target.value)} />}
      <button type="submit" className="k-btn k-btn--dark k-btn--block" disabled={!stars || state === 'busy'} data-hp-id={UI.customerCard.rate.send}>Send to {shopName}</button>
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
  const [shareStatus, setShareStatus] = useState('');
  const link = useRef<HTMLInputElement>(null);
  const n = invite.extraStamps;
  const share = async () => {
    setShareStatus('');
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try {
        await navigator.share({ title: shopName, text: `Get a ${shopName} stamp card with me`, url: invite.url });
        return;
      } catch (e) {
        if ((e as Error).name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(invite.url);
      setShareStatus('Invite link copied.');
    } catch {
      link.current?.focus();
      link.current?.select();
      setShareStatus('Link selected. Use your device’s Copy command.');
    }
  };
  return (
    <details className="hp-public-card__invite" aria-labelledby="friend-h" data-testid="invite-friend">
      <summary id="friend-h">Bring a friend</summary>
      <div className="hp-public-card__invite-body">
        <p style={{ margin: 0 }}>{`Send a friend your link. When they get their first stamp, you both get ${n} extra stamp${n === 1 ? '' : 's'}.`}</p>
        <input ref={link} className="k-input" readOnly aria-label="Your invite link" value={invite.url} onFocus={(e) => e.target.select()} data-hp-id={UI.customerCard.invite.link} />
        <button type="button" className="k-btn hp-public-card__share" onClick={() => void share()} data-hp-id={UI.customerCard.invite.share}>Share my link</button>
        {shareStatus && <p className="hpj-note" role="status">{shareStatus}</p>}
      </div>
    </details>
  );
}
