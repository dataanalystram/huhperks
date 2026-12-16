/**
 * Reward Studio: the six customer screens, used by BOTH the real card page (PremiumReward, real API) and the owner's
 * phone preview (StudioPhone, local only). This component only draws; it never calls an API itself, so the preview
 * can never redeem, message or touch Wallet (tests/unit/studio-preview-safety.test.ts).
 *
 * Layers, back to front: background, ambient, content, foreground particles (canvas, pointer-events none), controls.
 */
import { useEffect, useRef, type CSSProperties } from 'react';
import './reward-flow.css';
import { CelebrationLayer } from './CelebrationLayer';
import { MetalCard, MetalTicketDetails, type MetalTicket } from './MetalCard';
import { Swipe } from './Swipe';
import { initials, type Finish, type Resolved } from '../../shared/studio';
import { inkOn, mixHex } from '../../shared/schemas/design';
import { MAX_CARD_STAMPS, MIN_CARD_STAMPS } from '../../shared/schemas/programs';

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
}

export function RewardFlow(p: RewardFlowProps) {
  const ink = inkOn(p.colours.bg);
  const accentInk = inkOn(p.colours.accent);
  const focusRef = useRef<HTMLElement>(null);
  const dots = flowDotCount(p.stampCount);
  const deep = p.state === 'redeemed' || p.state === 'expired' || p.state === 'processing';
  const screenBg = deep ? mixHex('#0E0D12', p.colours.bg, 0.14) : p.colours.bg;
  const screenInk = deep ? '#FFFFFF' : ink;
  // celebrating -> swipe on its own once the effect has had its moment (or straight away with no effect / reduced motion)
  useEffect(() => {
    if (p.state !== 'celebrating' || !p.onContinue || p.autoAdvance === false) return;
    const ms = p.celebration.effect ? Math.min(6000, p.celebration.duration * 1000 * 0.8 + 600) : 1400;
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
  const card = (reveal: boolean, expired: boolean) => (
    <MetalCard finish={p.finish} shopName={p.shopName} logoUrl={p.logoUrl} reward={p.reward} firstName={p.firstName} seal={p.seal} pattern={p.pattern} patternSeed={p.patternSeed} ticket={ticket} sample={p.sample} timeZone={p.timeZone} reveal={reveal} forceExpired={expired} hpId={`${p.hpPrefix}.metal-card`} />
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
            <h2 id={`${p.hpPrefix}-h-available`} ref={focusRef as React.RefObject<HTMLHeadingElement>} tabIndex={-1}>Your reward is ready.</h2>
            <div className="hp-rf-pass" aria-hidden="true">
              <span className="hp-rf-pass-top"><span className="hp-rf-pass-seal">{initials(p.shopName)}</span>{p.shopName}</span>
              <span className="hp-rf-dots" data-stamps={dots}>{Array.from({ length: dots }, (_, i) => <i key={i} />)}</span>
              <span className="hp-rf-pass-reward">{p.reward}</span>
            </div>
            <p className="hp-rf-line">Your card is full. Open it at the counter when you are ready.</p>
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
            <p className="hp-rf-kicker">{p.shopName} · Reward ready</p>
            <h2 id={`${p.hpPrefix}-h-swipe`} ref={focusRef as React.RefObject<HTMLHeadingElement>} tabIndex={-1}>{p.reward}</h2>
            <p className="hp-rf-line">{p.selfRedeem ? 'Swipe at the counter, in front of the staff. It is used as soon as you swipe.' : 'Show this screen at the counter and the staff will hand it over.'}</p>
            <div className="hp-rf-preview-card">
              <MetalCard finish={p.finish} shopName={p.shopName} logoUrl={p.logoUrl} reward={p.reward} firstName={p.firstName} seal={p.seal} pattern={p.pattern} patternSeed={p.patternSeed} sample={p.sample} hpId={`${p.hpPrefix}.reward-card`} />
            </div>
            {p.thankYouStamps > 0 && <p className="hp-rf-bonus">Plus {p.thankYouStamps} thank-you stamp{p.thankYouStamps === 1 ? '' : 's'} on your next card.</p>}
          </section>
        )}
        {p.state === 'processing' && (
          <section className="hp-rf-screen hp-rf-processing" aria-labelledby={`${p.hpPrefix}-h-proc`} aria-busy="true">
            <span className="hp-rf-loader" aria-hidden="true" />
            <h2 id={`${p.hpPrefix}-h-proc`} ref={focusRef as React.RefObject<HTMLHeadingElement>} tabIndex={-1}>Checking with {p.shopName}…</h2>
            <p className="hp-rf-line">Your card appears as soon as the shop confirms.</p>
          </section>
        )}
        {(p.state === 'redeemed' || p.state === 'expired') && ticket && (
          <section className="hp-rf-screen hp-rf-ticket" aria-labelledby={`${p.hpPrefix}-h-ticket`}>
            <p id={`${p.hpPrefix}-h-ticket`} className="hp-rf-lead" ref={focusRef as React.RefObject<HTMLParagraphElement>} tabIndex={-1}>{p.state === 'expired' ? 'This ticket has expired.' : 'Hold this up for the staff.'}</p>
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
          <button type="button" className="hp-rf-primary" onClick={p.onOpen} data-hp-id={`${p.hpPrefix}.open`}>Use my reward</button>
        )}
        {p.state === 'celebrating' && (
          <button type="button" className="hp-rf-primary" onClick={p.onContinue} data-hp-id={`${p.hpPrefix}.continue`}>See my reward</button>
        )}
        {p.state === 'swipe' && p.selfRedeem && (
          <Swipe
            label={lowerReward.length <= 14 ? `Swipe to use ${lowerReward}` : 'Swipe to use it'}
            a11yLabel={`Swipe to use ${lowerReward}`}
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
