// Customer pages: join (from the counter QR), my card, simulated wallet. No accounts, no PII.
import { useCallback, useEffect, useState } from 'react';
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
import { inkOn } from '../../shared/schemas/design';

const CARDS_KEY = 'huhperks.cards.v1'; // { [joinCode]: cardToken } — the token is this device's private card link
const PENDING_KEY = 'huhperks.pendingJoin.v1';

function token(): string {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function cards(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(CARDS_KEY) ?? '{}');
  } catch {
    return {};
  }
}
function remember(code: string, t: string) {
  localStorage.setItem(CARDS_KEY, JSON.stringify({ ...cards(), [code]: t }));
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

export function JoinPage({ code }: { code: string }) {
  useTitle('Join');
  const [data, setData] = useState<{ accepting: boolean; mode: string; program: PublicProgram; wallet: { mode: string; label: string }; turnstileSiteKey?: string | null } | null>(null);
  const [error, setError] = useState<ApiFailure | null>(null);
  const [busy, setBusy] = useState(false);
  const [details, setDetails] = useState({ firstName: '', email: '', birthdayMonth: null as number | null, birthdayDay: null as number | null, consent: false });
  const existing = cards()[code];
  const human = useTurnstile(data && data.accepting && !existing ? data.turnstileSiteKey : null, 'join');

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await api('GET', `/api/public/join/${encodeURIComponent(code)}`));
    } catch (e) {
      setError(e as ApiFailure);
    }
  }, [code]);
  useEffect(() => {
    void load();
  }, [load]);

  const join = async () => {
    setBusy(true);
    setError(null);
    // Reuse the pending token on retry, so a lost response never creates a second card.
    const pending = JSON.parse(localStorage.getItem(PENDING_KEY) ?? '{}') as Record<string, string>;
    const t = pending[code] ?? token();
    localStorage.setItem(PENDING_KEY, JSON.stringify({ ...pending, [code]: t }));
    try {
      const turnstileToken = await human.getToken();
      await api('POST', `/api/public/join/${encodeURIComponent(code)}`, { cardToken: t, turnstileToken, details: details.consent ? details : {} });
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
      <main className="hp-customer" aria-busy="true">
        <Skeleton width={64} height={64} radius="rounded" />
        <Skeleton width="70%" height={28} />
        <Skeleton width="100%" height={180} />
      </main>
    );
  }
  if (!data) {
    return (
      <main className="hp-customer">
        <Banner status="error" title={error?.status === 404 ? 'This QR code is not active' : 'We could not load this card'} description={error?.message} />
        {error?.retryable && <Button label="Try again" onClick={() => void load()} />}
        <PoweredBy />
      </main>
    );
  }
  const p = data.program as PublicProgram & PublicV2;
  const jp = p.joinPage ?? { headline: 'Get your stamp card', welcome: '', welcomeStamp: true, askBirthday: true, askEmail: false };
  const design = p.design ?? { cardColor: '#111111', stampColor: p.accent, background: 'pattern', pattern: 'rings', photo: 'topography', watermark: false, stampStyle: 'symbol', symbol: 'cup' };
  const ink = inkOn(design.cardColor);
  const needsConsent = Boolean(details.firstName.trim() || details.email.trim() || details.birthdayMonth);
  return (
    <main className="k-public" style={{ ['--shop-bg' as string]: design.cardColor, ['--shop-ink' as string]: ink }}>
      <section className="k-public-in" aria-labelledby="join-h">
        <span className="k-actions" style={{ ['--pass-stamp' as string]: design.stampColor, ['--pass-stamp-ink' as string]: inkOn(design.stampColor) } as React.CSSProperties}>
          <Seal design={design as never} shopName={p.shopName} logoUrl={p.logoUrl} size={48} />
          <strong>{p.shopName}</strong>
          {data.mode !== 'live' && <span className="k-badge" style={{ background: '#fff4d6', color: '#4a3200' }}>Test card</span>}
        </span>
        <h1 id="join-h">{jp.headline}</h1>
        {jp.welcome && <p>{jp.welcome}</p>}
        {p.kind && Boolean(p.config) && (
          <span style={{ display: 'grid', placeItems: 'center' }}>
            <Pass kind={p.kind} config={p.config as never} design={design as never} shopName={p.shopName} logoUrl={p.logoUrl} member="You" filled={jp.welcomeStamp ? 1 : 0} hideCode />
          </span>
        )}
        {!data.accepting ? (
          <p className="k-form">{p.shopName} is not taking new cards right now. Existing cards still work.</p>
        ) : existing ? (
          <span className="k-form">
            <button type="button" className="k-btn k-btn--lime k-btn--block" onClick={() => navigate(`/card#${existing}`)}>Open my card</button>
            <span className="k-help">You already joined on this phone.</span>
          </span>
        ) : (
          <form className="k-form" onSubmit={(e) => { e.preventDefault(); void join(); }} aria-label="Get your card">
            <label className="k-field"><span>First name</span><input className="k-input" id="join-firstName" autoComplete="given-name" placeholder="Lena" maxLength={40} value={details.firstName} onChange={(e) => setDetails({ ...details, firstName: e.target.value })} /><small className="k-help">Optional. Staff see it when they stamp your card.</small></label>
            {jp.askEmail && <label className="k-field"><span>Email <small className="k-help">Optional</small></span><input className="k-input" type="email" autoComplete="email" placeholder="you@email.com" maxLength={120} value={details.email} onChange={(e) => setDetails({ ...details, email: e.target.value })} /></label>}
            {jp.askBirthday && (
              <fieldset className="k-field" style={{ border: 0, padding: 0, margin: 0 }}>
                <legend className="k-label">Birthday <small className="k-help">Optional, for a birthday stamp</small></legend>
                <span className="k-grid2" style={{ gridTemplateColumns: '1fr 1fr' }}>
                  <select className="k-select" id="join-birthday" aria-label="Birthday, month" value={details.birthdayMonth ?? ''} onChange={(e) => setDetails({ ...details, birthdayMonth: e.target.value ? Number(e.target.value) : null })}>
                    <option value="">Month</option>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
                  </select>
                  <select className="k-select" aria-label="Birthday, day" value={details.birthdayDay ?? ''} onChange={(e) => setDetails({ ...details, birthdayDay: e.target.value ? Number(e.target.value) : null })}>
                    <option value="">Day</option>{Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
                  </select>
                </span>
              </fieldset>
            )}
            <label className="k-check-row">
              <input type="checkbox" id="join-consent" checked={details.consent} onChange={(e) => setDetails({ ...details, consent: e.target.checked })} />
              <span>{p.shopName} may keep these details and my visits to run my card. I can delete it any time. <A href="/privacy">Privacy</A></span>
            </label>
            <div ref={human.ref} className="hp-humancheck" />
            <button type="submit" className="k-btn k-btn--lime k-btn--block" disabled={busy || (needsConsent && !details.consent)}>Get my card</button>
            {needsConsent && !details.consent && <small className="k-help">Tick the box to keep your name or birthday, or leave them empty.</small>}
            <small className="k-help">Then add it to your phone&apos;s Wallet. No app needed.</small>
          </form>
        )}
        {error && <p className="k-banner k-banner--err" role="alert">{error.message}</p>}
        {(p.visit?.hours || p.visit?.address) && (
          <section aria-labelledby="visit-h">
            <h2 id="visit-h" style={{ fontSize: '0.9rem', letterSpacing: '0.1em' }}>VISIT US</h2>
            <dl className="k-dl" style={{ color: 'inherit' }}>
              {p.visit.hours && <><dt style={{ color: 'inherit', opacity: 0.75 }}>Opening hours</dt><dd>{p.visit.hours}</dd></>}
              {p.visit.address && <><dt style={{ color: 'inherit', opacity: 0.75 }}>Address</dt><dd><a href={`https://www.google.com/maps/search/${encodeURIComponent(p.visit.address)}`} target="_blank" rel="noreferrer">{p.visit.address}</a></dd></>}
            </dl>
          </section>
        )}
        <p className="k-foot">Stamp card by HuhPerks · <A href="/privacy">Privacy</A></p>
      </section>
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

interface CardResp {
  card: { memberCode: string; stamps: number; view: CardView; wallet: { mode: string; label: string; prepared: boolean; syncPending: boolean } };
  program: PublicProgram;
}

export function CardPage({ t }: { t: string }) {
  useTitle('My card');
  const [data, setData] = useState<CardResp | null>(null);
  const [error, setError] = useState<ApiFailure | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api('POST', '/api/public/card', { cardToken: t }));
      setError(null);
    } catch (e) {
      setError(e as ApiFailure);
    }
  }, [t]);
  useEffect(() => {
    void load();
    const onVis = () => document.visibilityState === 'visible' && void load();
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [load]);

  if (deleted || !data) {
    return (
      <main className="k-public">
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
  const design = p.design ?? { cardColor: '#111111', stampColor: p.accent, background: 'pattern', pattern: 'rings', photo: 'topography', watermark: false, stampStyle: 'symbol', symbol: 'cup' };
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
  return (
    <main className="k-public" style={{ ['--shop-bg' as string]: design.cardColor, ['--shop-ink' as string]: ink }}>
      <section className="k-public-in" aria-labelledby="card-h">
        <span className="k-actions" style={{ ['--pass-stamp' as string]: design.stampColor, ['--pass-stamp-ink' as string]: inkOn(design.stampColor) } as React.CSSProperties}>
          <Seal design={design as never} shopName={p.shopName} logoUrl={p.logoUrl} size={48} />
          <strong>{p.shopName}</strong>
        </span>
        <h1 id="card-h">{stampKind ? (card.view.rewardsReady > 0 ? 'Your reward is ready.' : `${left} to go.`) : 'Your card.'}</h1>
        {stampKind && <p>{card.view.rewardsReady > 0 ? 'Show this card at the counter to use it.' : `${card.view.filled} of ${card.view.required} stamps. ${p.rewardText} when it is full.`}</p>}
        <span style={{ display: 'grid', placeItems: 'center' }}>
          {p.kind && Boolean(p.config) ? (
            <Pass kind={p.kind} config={p.config as never} design={design as never} shopName={p.shopName} logoUrl={p.logoUrl} member="You" code={card.memberCode} qrValue={card.memberCode} filled={stampKind ? card.view.filled : undefined} />
          ) : (
            <WebStampCard program={{ ...p, bookingUrl: null }} stamps={card.stamps} logoUrl={p.logoUrl} memberCode={card.memberCode} />
          )}
        </span>
        {card.wallet.syncPending && (
          <p className="k-banner" role="status">Your latest stamp is recorded. Your Wallet pass will catch up shortly.</p>
        )}
        <section className="k-form" aria-label="Save to your phone">
          {card.wallet.mode === 'google' && isAndroid() && (
            <button type="button" className="hp-gwallet" onClick={() => void save()} disabled={saving} aria-label="Add to Google Wallet">
              <img src="/brand/google-wallet/add-to-google-wallet-en.svg" alt="Add to Google Wallet" height={60} />
            </button>
          )}
          {card.wallet.mode === 'google' && !isAndroid() && (
            <p>Google Wallet works on Android phones. On this device, keep this page: bookmark it or add it to your home screen, and show the code at the counter.</p>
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
        <span className="k-form k-public-more">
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
        <p className="k-foot">Stamp card by HuhPerks · <A href="/privacy">Privacy</A></p>
      </section>
    </main>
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
    <main className="hp-customer">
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
