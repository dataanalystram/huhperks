/**
 * Reward Studio: the six customer screens, used by BOTH the real card page (PremiumReward, real API) and the owner's
 * phone preview (StudioPhone, local only). This component only draws; it never calls an API itself, so the preview
 * can never redeem, message or touch Wallet (tests/unit/studio-preview-safety.test.ts).
 *
 * Layers, back to front: background, ambient, content, foreground particles (canvas, pointer-events none), controls.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import './reward-flow.css';
import { CelebrationLayer } from './CelebrationLayer';
import { MetalCard, MetalTicketDetails, type MetalTicket } from './MetalCard';
import { Swipe } from './Swipe';
import { initials, type Finish, type Resolved } from '../../shared/studio';
import { inkOn, mixHex } from '../../shared/schemas/design';
import { MAX_CARD_STAMPS, MIN_CARD_STAMPS, ODDS_WEIGHT, type KindConfig } from '../../shared/schemas/programs';
import { SetupPrizeWheel } from '../app/pages/SetupPrizeWheel';

export type SpinPrizes = KindConfig['spin']['prizes'];
/**
 * The wheel turn that puts `prize` under the pointer (six turns, then the middle of its slice), as the counter's spin
 * does (Stamp.tsx SpinDialog). The prize itself always comes from the server (ledger.ts pickSpinPrize): this only
 * draws the server's result. Null when the prize is not on this wheel (a stale list): then no turn is drawn.
 */
export function prizeTurn(prizes: SpinPrizes, prize: string | null | undefined): number | null {
  if (!prize) return null;
  const i = prizes.findIndex((p) => p.title === prize);
  if (i < 0) return null;
  const w = prizes.map((p) => ODDS_WEIGHT[p.odds]);
  const total = w.reduce((a, b) => a + b, 0) || 1;
  const mid = (w.slice(0, i).reduce((a, b) => a + b, 0) + w[i]! / 2) / total;
  return 360 * 6 - mid * 360;
}
/** How long the wheel takes to land (SetupPrizeWheel's transition is 3 s), and under reduced motion. */
export const SPIN_LAND_MS = 3200;
export const SPIN_LAND_REDUCED_MS = 900;

/** The Available screen draws one dot per stamp on the shop's card (4..12); anything else falls back to 8. */
export function flowDotCount(stampCount: number | null | undefined): number {
  if (typeof stampCount !== 'number' || !Number.isFinite(stampCount)) return 8;
  return Math.min(MAX_CARD_STAMPS, Math.max(MIN_CARD_STAMPS, Math.round(stampCount)));
}

export const FLOW_STATES = ['available', 'celebrating', 'swipe', 'processing', 'redeemed', 'expired'] as const;
export type FlowState = (typeof FLOW_STATES)[number];
export const FLOW_LABELS: Record<FlowState, string> = { available: 'Available', celebrating: 'Celebrating', swipe: 'Swipe', processing: 'Processing', redeemed: 'Redeemed', expired: 'Expired' };

export interface RewardFlowProps {
  state: FlowState;
  shopName: string;
  logoUrl?: string | null;
  reward: string;
  firstName?: string | null;
  headline: string;
  message: string;
  selfRedeem: boolean;
  thankYouStamps: number;
  /** stamps on the shop's card: the Available screen draws this many dots */
  stampCount: number;
  colours: { bg: string; accent: string };
  finish: Finish;
  seal: boolean;
  pattern: boolean;
  patternSeed: string;
  celebration: Resolved;
  /** gentle effect after a confirmed redemption (never big confetti); null = the card reveal alone */
  afterRedeem?: Resolved | null;
  palette: string[];
  playKey: number;
  ticket: MetalTicket | null;
  busy?: boolean;
  error?: string | null;
  sample?: boolean;
  /** inside the owner's phone preview: absolute layers instead of a full-screen dialog */
  embedded?: boolean;
  /** celebrating moves on to the reward by itself (customer); the owner's preview stays until they choose */
  autoAdvance?: boolean;
  timeZone?: string;
  onOpen?: () => void;
  onContinue?: () => void;
  onSwipe: () => void | Promise<unknown>;
  onKeep: () => void;
  onDone: () => void;
  hpPrefix: string;
  /**
   * Spin cards: the swipe spins the wheel, Processing draws the wheel turning to the server's prize (null until the
   * server answers), and the ticket names the prize (ticket.reward).
   */
  spin?: { prizes: SpinPrizes; prize: string | null } | null;
}

const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
/** The wheel at rest, then turning to the prize on the next frames so its CSS transition runs (at once with reduced motion). */
function SpinTurn({ prizes, to }: { prizes: SpinPrizes; to: number | null }) {
  const [r, setR] = useState(() => (to !== null && reducedMotion() ? to : 0));
  useEffect(() => {
    if (to === null) return;
    if (reducedMotion()) { setR(to); return; }
    let b = 0;
    const a = requestAnimationFrame(() => { b = requestAnimationFrame(() => setR(to)); });
    return () => { cancelAnimationFrame(a); cancelAnimationFrame(b); };
  }, [to]);
  return <SetupPrizeWheel prizes={prizes} rotation={r} />;
}

export function RewardFlow(p: RewardFlowProps) {
  const ink = inkOn(p.colours.bg);
  const accentInk = inkOn(p.colours.accent);
  const focusRef = useRef<HTMLElement>(null);
  const dots = flowDotCount(p.stampCount);
  const deep = p.state === 'redeemed' || p.state === 'expired' || p.state === 'processing';
  const screenBg = deep ? mixHex('#0E0D12', p.colours.bg, 0.14) : p.colours.bg;
  const screenInk = deep ? '#FFFFFF' : ink;
  // celebrating -> swipe on its own after the configured animation or a short static message with no motion
  useEffect(() => {
    if (p.state !== 'celebrating' || !p.onContinue || p.autoAdvance === false) return;
    const ms = p.celebration.effect && !reducedMotion() ? p.celebration.duration * 1000 : 1400;
    const t = setTimeout(() => p.onContinue?.(), ms);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.state, p.playKey]);
  useEffect(() => { if (!p.embedded) focusRef.current?.focus({ preventScroll: true }); }, [p.state, p.embedded]);
  const style = {
    ['--rf-bg' as string]: screenBg, ['--rf-ink' as string]: screenInk, ['--rf-accent' as string]: p.colours.accent, ['--rf-accent-ink' as string]: accentInk,
    ['--rf-shop' as string]: p.colours.bg, ['--rf-stamps' as string]: String(dots),
  } as CSSProperties;
  const lowerReward = p.reward.charAt(0).toLowerCase() + p.reward.slice(1);
  // the long form is always in the knob's accessible name
  const ticket = p.ticket;
  const spin = p.spin ?? null;
  // a spin ticket names the prize the server drew
  const won = ticket?.reward ?? p.reward;
  const card = (reveal: boolean, expired: boolean) => (
    <MetalCard finish={p.finish} shopName={p.shopName} logoUrl={p.logoUrl} reward={won} firstName={p.firstName} seal={p.seal} pattern={p.pattern} patternSeed={p.patternSeed} ticket={ticket} sample={p.sample} timeZone={p.timeZone} reveal={reveal} forceExpired={expired} hpId={`${p.hpPrefix}.metal-card`} />
  );
  return (
    <div
      className="hp-rf"
      data-embedded={p.embedded || undefined}
      data-state={p.state}
      data-testid="reward-flow"
      role={p.embedded ? 'group' : 'dialog'}
      aria-modal={p.embedded ? undefined : true}
      aria-label={`${p.shopName} reward`}
      style={style}
    >
      <span className="hp-rf-bg" data-hp-layer="background" aria-hidden="true" />
      <span className="hp-rf-ambient" data-hp-layer="ambient" aria-hidden="true" />
      <div className="hp-rf-content" data-hp-layer="content">
        {p.state === 'available' && (
          <section className="hp-rf-screen hp-rf-available" aria-labelledby={`${p.hpPrefix}-h-available`}>
            <p className="hp-rf-kicker">{p.shopName}</p>
            <h2 id={`${p.hpPrefix}-h-available`} ref={focusRef as React.RefObject<HTMLHeadingElement>} tabIndex={-1}>{spin ? 'Your spin is ready.' : 'Your reward is ready.'}</h2>
            <div className="hp-rf-pass" aria-hidden="true">
              <span className="hp-rf-pass-top"><span className="hp-rf-pass-seal">{initials(p.shopName)}</span>{p.shopName}</span>
              <span className="hp-rf-dots" data-stamps={dots}>{Array.from({ length: dots }, (_, i) => <i key={i} />)}</span>
              <span className="hp-rf-pass-reward">{p.reward}</span>
            </div>
            <p className="hp-rf-line">{spin ? 'Your card is full. Spin at the counter when you’re ready.' : 'Your card is full. Open it at the counter when you’re ready.'}</p>
          </section>
        )}
        {p.state === 'celebrating' && (
          <section className="hp-rf-screen hp-rf-celebrate" aria-labelledby={`${p.hpPrefix}-h-celebrate`}>
            <span className="hp-rf-medal" aria-hidden="true">{p.logoUrl ? <img src={p.logoUrl} alt="" /> : initials(p.shopName)}</span>
            <p className="hp-rf-kicker">{p.shopName}</p>
            <h2 id={`${p.hpPrefix}-h-celebrate`} ref={focusRef as React.RefObject<HTMLHeadingElement>} tabIndex={-1}>{p.headline}</h2>
            <p className="hp-rf-line">{p.message}</p>
          </section>
        )}
        {p.state === 'swipe' && (
          <section className="hp-rf-screen hp-rf-info" aria-labelledby={`${p.hpPrefix}-h-swipe`}>
            <span className="hp-rf-medal hp-rf-reward-mark" aria-hidden="true">
              {p.logoUrl ? <img src={p.logoUrl} alt="" /> : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                {spin ? <path d="M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18ZM12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4"/> : <path d="M4 10h16v11H4zM3 6h18v4H3zm9 0v15m0-15C8 6 6 4 7 3c1.8-2 5 1 5 3Zm0 0c4 0 6-2 5-3-1.8-2-5 1-5 3Z"/>}
              </svg>}
            </span>
            <p className="hp-rf-kicker">{p.shopName} · {spin ? 'Spin ready' : 'Reward ready'}</p>
            <h2 id={`${p.hpPrefix}-h-swipe`} ref={focusRef as React.RefObject<HTMLHeadingElement>} tabIndex={-1}>{p.reward}</h2>
            <p className="hp-rf-line">{spin
              ? (p.selfRedeem ? 'Swipe at the counter, in front of the staff. The wheel picks your prize and every spin wins.' : 'Show this screen at the counter and the staff will spin for you.')
              : (p.selfRedeem ? 'Swipe at the counter, in front of the staff. It’s used as soon as you swipe.' : 'Show this screen at the counter and the staff will hand it over.')}</p>
            {p.selfRedeem && <p className="hp-rf-before-swipe">{spin ? 'Your prize ticket appears after the wheel stops.' : 'Your ticket appears after you swipe.'}</p>}
            {p.thankYouStamps > 0 && <p className="hp-rf-bonus">Plus {p.thankYouStamps} thank-you stamp{p.thankYouStamps === 1 ? '' : 's'} on your next card.</p>}
          </section>
        )}
        {p.state === 'processing' && spin && (
          <section className="hp-rf-screen hp-rf-processing hp-rf-spin" aria-labelledby={`${p.hpPrefix}-h-proc`} aria-busy="true" data-hp-id={`${p.hpPrefix}.wheel`}>
            <h2 id={`${p.hpPrefix}-h-proc`} ref={focusRef as React.RefObject<HTMLHeadingElement>} tabIndex={-1}>Spinning…</h2>
            <div className="hp-rf-wheel"><SpinTurn prizes={spin.prizes} to={prizeTurn(spin.prizes, spin.prize)} /></div>
            <p className="hp-rf-line">Every spin wins a prize.</p>
          </section>
        )}
        {p.state === 'processing' && !spin && (
          <section className="hp-rf-screen hp-rf-processing" aria-labelledby={`${p.hpPrefix}-h-proc`} aria-busy="true">
            <span className="hp-rf-loader" aria-hidden="true" />
            <h2 id={`${p.hpPrefix}-h-proc`} ref={focusRef as React.RefObject<HTMLHeadingElement>} tabIndex={-1}>Checking with {p.shopName}…</h2>
            <p className="hp-rf-line">Your card appears as soon as the shop confirms.</p>
          </section>
        )}
        {(p.state === 'redeemed' || p.state === 'expired') && ticket && (
          <section className="hp-rf-screen hp-rf-ticket" aria-labelledby={`${p.hpPrefix}-h-ticket`}>
            <p id={`${p.hpPrefix}-h-ticket`} className="hp-rf-lead" ref={focusRef as React.RefObject<HTMLParagraphElement>} tabIndex={-1}>{p.state === 'expired' ? 'This ticket has expired.' : spin ? `You won ${won.charAt(0).toLowerCase() + won.slice(1)}. Hold this up for the staff.` : 'Hold this up for the staff.'}</p>
            {card(p.state === 'redeemed', p.state === 'expired')}
            <MetalTicketDetails ticket={ticket} timeZone={p.timeZone} sample={p.sample} forceExpired={p.state === 'expired'} />
          </section>
        )}
      </div>
      <CelebrationLayer
        effect={p.state === 'celebrating' ? p.celebration.effect : p.state === 'redeemed' ? p.afterRedeem?.effect ?? null : null}
        playKey={p.state === 'celebrating' || p.state === 'redeemed' ? p.playKey : 0}
        colours={p.palette}
        intensity={p.state === 'redeemed' ? 'low' : p.celebration.intensity}
        duration={p.state === 'redeemed' ? Math.min(3, p.celebration.duration) : p.celebration.duration}
        haptic={p.celebration.haptics && !p.embedded && p.state === 'celebrating'}
        fixed={!p.embedded}
        zIndex={3}
        hpId={`${p.hpPrefix}.particles`}
      />
      <div className="hp-rf-controls" data-hp-layer="controls">
        {p.state === 'available' && (
          <button type="button" className="hp-rf-primary" onClick={p.onOpen} data-hp-id={`${p.hpPrefix}.open`}>{spin ? 'Use my spin' : 'Use my reward'}</button>
        )}
        {p.state === 'celebrating' && (
          <button type="button" className="hp-rf-primary" onClick={p.onContinue} data-hp-id={`${p.hpPrefix}.continue`}>{spin ? 'See my spin' : 'See my reward'}</button>
        )}
        {p.state === 'swipe' && p.selfRedeem && (
          <Swipe
            label={spin ? 'Swipe to spin' : lowerReward.length <= 14 ? `Swipe to use ${lowerReward}` : 'Swipe to use it'}
            a11yLabel={spin ? 'Swipe to spin the prize wheel' : `Swipe to use ${lowerReward}`}
            alt={spin ? { open: 'Spin without swiping', yes: 'Spin now' } : undefined}
            busy={p.busy}
            error={p.error}
            haptics={p.celebration.haptics}
            colours={{ track: `color-mix(in srgb, ${ink} 14%, transparent)`, fill: `color-mix(in srgb, ${p.colours.accent} 55%, transparent)`, knob: p.colours.accent, knobInk: accentInk, text: ink }}
            onComplete={p.onSwipe}
            hpId={`${p.hpPrefix}.swipe`}
            analytics={`${p.hpPrefix}.swipe`}
          />
        )}
        {(p.state === 'swipe' || p.state === 'celebrating') && (
          <button type="button" className="hp-rf-later" onClick={p.onKeep} data-hp-id={`${p.hpPrefix}.keep`}>Keep for later</button>
        )}
        {(p.state === 'redeemed' || p.state === 'expired') && (
          <button type="button" className="hp-rf-primary hp-rf-done" onClick={p.onDone} data-hp-id={`${p.hpPrefix}.done`}>Done</button>
        )}
      </div>
    </div>
  );
}
