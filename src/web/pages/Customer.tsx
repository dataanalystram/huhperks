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
      await api('POST', `/api/public/join/${encodeURIComponent(code)}`, { cardToken: t, turnstileToken });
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
  const p = data.program;
  return (
    <main className="hp-customer" style={{ ['--accent' as string]: p.accent }}>
      <ShopHeader program={p} />
      {data.mode !== 'live' && <p className="hp-testflag">Test card for rehearsals</p>}
      <section className="hp-join-offer" aria-label="Reward">
        <Text as="p" size="xl" weight="semibold">
          {p.rewardText} after {p.stampsRequired} paid visits.
        </Text>
        <WebStampCard program={{ ...p, bookingUrl: null }} stamps={0} logoUrl={p.logoUrl} />
        <details className="hp-terms">
          <summary>Reward terms</summary>
          <p>{p.rewardTerms}</p>
        </details>
      </section>
      {!data.accepting ? (
        <Banner status="info" title="Not taking new cards right now" description={`${p.shopName} has paused new sign-ups. Existing cards still work.`} />
      ) : existing ? (
        <>
          <Button label="Open my card" variant="primary" size="lg" width="100%" onClick={() => navigate(`/card#${existing}`)} />
          <Text size="sm" color="secondary">
            You already joined on this device.
          </Text>
        </>
      ) : (
        <>
          <div ref={human.ref} className="hp-humancheck" />
          <Button label={`Get my ${p.shopName} card`} variant="primary" size="lg" width="100%" isLoading={busy} onClick={() => void join()} />
          <Text size="sm" color="secondary">
            No password, email, phone number or payment. Your card is linked to this phone{data.wallet.mode === 'google' ? ' and your Google Wallet' : ''}.
          </Text>
        </>
      )}
      {error && <Banner status="error" title="That didn't work" description={error.message} />}
      <PoweredBy />
    </main>
  );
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

  if (deleted) {
    return (
      <main className="hp-customer">
        <Heading level={1}>Card deleted</Heading>
        <Text as="p">We removed your card and its link. If you saved it to Google Wallet, the pass is marked as expired; you can remove it from Wallet too.</Text>
        <PoweredBy />
      </main>
    );
  }
  if (!data) {
    return (
      <main className="hp-customer" aria-busy={!error}>
        {error ? (
          <>
            <Banner status="error" title={error.status === 404 ? 'Card not found' : 'Could not load your card'} description={error.status === 404 ? 'This link does not match a card. It may have been deleted.' : error.message} />
            {error.retryable && <Button label="Try again" onClick={() => void load()} />}
          </>
        ) : (
          <>
            <Skeleton width="60%" height={28} />
            <Skeleton width="100%" height={260} />
          </>
        )}
        <PoweredBy />
      </main>
    );
  }
  const { card, program } = data;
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
  return (
    <main className="hp-customer" style={{ ['--accent' as string]: program.accent }}>
      <ShopHeader program={program} />
      <WebStampCard program={{ ...program, bookingUrl: null }} stamps={card.stamps} logoUrl={program.logoUrl} memberCode={card.memberCode} />
      {card.wallet.syncPending && (
        <p className="hp-sync" role="status">
          Your latest stamp is recorded. Your Wallet pass will catch up shortly.
        </p>
      )}
      <section className="hp-wallet-cta" aria-label="Save to wallet">
        {card.wallet.mode === 'google' && isAndroid() && (
          <button type="button" className="hp-gwallet" onClick={() => void save()} disabled={saving} aria-label="Add to Google Wallet">
            <img src="/brand/google-wallet/add-to-google-wallet-en.svg" alt="Add to Google Wallet" height={48} />
          </button>
        )}
        {card.wallet.mode === 'google' && !isAndroid() && (
          <Text as="p" color="secondary">
            Google Wallet works on Android phones. On this device, keep this page: bookmark it or add it to your home screen, and show the code at the counter.
          </Text>
        )}
        {card.wallet.mode === 'mock' && <Button label="Save to simulated wallet (test)" onClick={() => void save()} isLoading={saving} />}
        {card.wallet.mode === 'off' && <Text color="secondary">Wallet saving is not available yet. Show this page at the counter.</Text>}
        <Text size="sm" color="secondary">
          Apple Wallet: not available yet.
        </Text>
      </section>
      {error && <Banner status="error" title="That didn't work" description={error.message} />}
      {program.hasBookingLink && (
        <Button
          label="Book your next visit"
          onClick={async () => {
            try {
              const r = await api<{ url: string }>('POST', '/api/public/card/booking', { cardToken: t });
              window.open(r.url, '_blank', 'noopener');
            } catch (e) {
              setError(e as ApiFailure);
            }
          }}
        />
      )}
      <details className="hp-terms">
        <summary>If you lose this link</summary>
        <p>
          We don't ask who you are, so we can't look your card up by name, email or phone. Your card stays on this phone and in your Google Wallet pass if you saved it. If you clear this browser
          and don't have the pass, we can't recover the card on another device. Staff can see your stamp count if you still have the pass or this page.
        </p>
      </details>
      <details className="hp-terms">
        <summary>Reward terms</summary>
        <p>{program.rewardTerms}</p>
      </details>
      <details className="hp-terms hp-manage">
        <summary>Manage card</summary>
        <p>Deleting removes your stamps and this card from {program.shopName}'s records. A saved Wallet pass stops updating.</p>
        <button type="button" className="hp-dangerlink" onClick={() => setConfirmDelete(true)}>
          Delete my card
        </button>
      </details>
      {deleteError && <Banner status="error" title="Card not deleted" description={`${deleteError} Your card is unchanged. Try again.`} />}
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
      <PoweredBy />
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
              <div>
                <dt>{d.object.secondaryLoyaltyPoints.label}</dt>
                <dd>{d.object.secondaryLoyaltyPoints.balance.int}</dd>
              </div>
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
