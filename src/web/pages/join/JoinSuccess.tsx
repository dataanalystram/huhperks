import { UI } from '../../../shared/ui-ids';
/**
 * "You're in, Lena!" (card spec §5.3): the moment right after joining, on /card#<token> (the token stays in the
 * fragment), shown once. The customer's REAL card (CardFace), then the Wallet step:
 *   - google: Google's official "Add to Google Wallet" badge (public/brand/google-wallet, unmodified, 52 px tall, never
 *     recoloured, never smaller than another button here); busy shows an overlay beside it, the artwork is untouched
 *   - mock:   the simulated Wallet button (test servers only), labelled as such
 *   - off:    a plain line; the card page works without Wallet
 *   - Apple:  only when the server has Apple Wallet on. No Apple artwork otherwise, never a greyed badge.
 * The owner’s practice preview uses the same card and instructions, without Wallet or account actions.
 */
import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import type { CardFaceProps } from './CardFace';
import { CardFace } from './CardFace';
import { joinPalette, type JoinShop } from './JoinScreen';
import { howItWorks } from './copy';
import './join.css';

export const SUCCESS_IDS = UI.joinSection.success;

export interface JoinSuccessProps {
  shop: JoinShop;
  firstName: string | null;
  card: Omit<CardFaceProps, 'kind' | 'config' | 'design' | 'title' | 'logoUrl' | 'currency'>;
  wallet: { mode: string; apple: boolean };
  /** which badge leads: Apple first only on iOS (and only when Apple is on) */
  platform: 'android' | 'ios' | 'other';
  practice?: boolean;
  busy?: 'google' | 'apple' | null;
  error?: string | null;
  /** how many stamps earn the reward (and the reward) for the "how it works" lines */
  rules: { stamps: number; reward: string; days?: number };
  /** the welcome stamp is on the card: its slot gets the stamp-press moment once */
  welcomeStamp?: boolean;
  onGoogle?: () => void;
  onApple?: () => void;
  onSkip?: () => void;
  onDelete?: () => void;
  /** extra content under the steps (the live page's Lottie host) */
  children?: ReactNode;
}

export function JoinSuccess(p: JoinSuccessProps) {
  const live = !p.practice;
  const h = useRef<HTMLHeadingElement>(null);
  useEffect(() => { h.current?.focus({ preventScroll: true }); }, [live]);
  const palette = joinPalette(p.shop.design);
  const name = p.firstName?.trim();
  const H = live ? 'h1' : 'h3';
  const mode = p.wallet.mode;
  const google = mode === 'google' ? (
    <span className="hpj-badge-slot" data-busy={p.busy === 'google' || undefined}>
      <button type="button" className="hpj-gwallet" data-hp-id={SUCCESS_IDS.google} aria-label="Add to Google Wallet" disabled={p.busy != null} onClick={p.onGoogle} tabIndex={live ? undefined : -1}>
        <img src="/brand/google-wallet/add-to-google-wallet-en.svg" alt="" width={188} height={52} />
      </button>
      {p.busy === 'google' && <span className="hpj-badge-busy" role="status"><span className="hpj-spinner" aria-hidden="true" />Opening Google Wallet…</span>}
    </span>
  ) : null;
  const apple = p.wallet.apple && mode !== 'off' ? (
    <button type="button" className="hpj-apple" data-hp-id={SUCCESS_IDS.apple} disabled={p.busy != null} onClick={p.onApple} tabIndex={live ? undefined : -1}>
      {p.busy === 'apple' ? <><span className="hpj-spinner" aria-hidden="true" />Opening Apple Wallet…</> : 'Add to Apple Wallet'}
    </button>
  ) : null;
  const steps = howItWorks(p.shop.kind, p.rules);
  return (
    <section className={`hpj hpj-success${live ? ' hpj--live' : ' hpj--practice'}`} aria-labelledby={live ? 'join-success-title' : undefined} aria-label={live ? undefined : 'You’re in preview'} style={palette as CSSProperties} data-kind={p.shop.kind}>
      <div className="hpj-success__wash" aria-hidden="true" />
      <div className="hpj-success__in">
        <H ref={h} tabIndex={-1} className="hpj-success__title" id={live ? 'join-success-title' : undefined} data-hp-id={SUCCESS_IDS.title}>{name ? `You’re in, ${name}!` : 'You’re in!'}</H>
        <p className="hpj-success__sub">{!live ? 'This is what customers see after they join.' : mode === 'off' ? 'Your card is ready. Show it at the counter.' : 'Now add your card to your phone.'}</p>
        <div className="hpj-success__card" data-hp-id={SUCCESS_IDS.card} data-welcome={p.welcomeStamp || undefined}>
          <CardFace {...p.card} kind={p.shop.kind} config={p.shop.config} design={p.shop.design} title={p.shop.cardTitle} logoUrl={p.shop.logoUrl} currency={p.shop.currency} />
        </div>
        {live && <div className="hpj-wallet" role="group" aria-label="Save your card">
          {p.platform === 'ios' ? <>{apple}{google}</> : <>{google}{apple}</>}
          {mode === 'mock' && (
            <>
              <button type="button" className="hpj-primary" data-hp-id={SUCCESS_IDS.mock} disabled={p.busy != null} onClick={p.onGoogle} tabIndex={live ? undefined : -1}>Save to simulated wallet (test)</button>
              <p className="hpj-note">Test server: Wallet saving is simulated. Real cards use Google Wallet.</p>
            </>
          )}
          {mode === 'off' && <p className="hpj-note">Wallet saving isn’t available yet. Show this page at the counter.</p>}
          {mode !== 'off' && !p.wallet.apple && p.platform === 'ios' && <p className="hpj-note">On an iPhone? Keep this page. Apple Wallet is coming soon; until then, show the code on this page at the counter.</p>}
          {mode === 'google' && p.platform === 'other' && <p className="hpj-note">On a computer, Google saves the card to your account and it shows up in Wallet on your Android phone.</p>}
          {p.error && <p className="hpj-error hpj-error--block" role="alert">{p.error}</p>}
        </div>}
        <section className="hpj-steps" aria-label="How it works">
          <h2 className="hpj-steps__title">How it works</h2>
          <ul>{steps.map((s) => <li key={s}>{s}</li>)}</ul>
        </section>
        <button type="button" className="hpj-skip" data-hp-id={live ? SUCCESS_IDS.skip : 'join-page.preview.restart'} onClick={p.onSkip}>{live ? 'Not now, show my card' : 'Back to join form'}</button>
        {live && <p className="hpj-foot hpj-foot--success">
          <span>Changed your mind?</span>
          <button type="button" className="hpj-link" data-hp-id={SUCCESS_IDS.delete} onClick={p.onDelete}>Delete my card</button>
        </p>}
        {p.children}
      </div>
    </section>
  );
}
