/**
 * Reward Studio: the owner's phone preview. Six states with a compact state nav and a replay button; physically
 * swipeable; updates live as the owner changes the studio. PREVIEW ONLY: it renders RewardFlow with a local sample
 * ticket and never calls any API (no redeem, no message, no Wallet update). tests/unit/studio-preview-safety.test.ts
 * checks this file and RewardFlow import no network code, and e2e/reward-studio.spec.ts records the network.
 */
import { useEffect, useState } from 'react';
import { RewardFlow, FLOW_STATES, FLOW_LABELS, type FlowState } from './RewardFlow';
import type { MetalTicket } from './MetalCard';
import { TICKET_POLICY_MS, paletteFor, resolveCelebration, type StudioConfig, type StudioEffect } from '../../shared/studio';

export interface StudioPhoneProps {
  studio: StudioConfig;
  shopName: string;
  logoUrl?: string | null;
  reward: string;
  firstName: string;
  headline: string;
  message: string;
  selfRedeem: boolean;
  thankYouStamps: number;
  /** stamps on the shop's card */
  stampCount: number;
  colours: { bg: string; accent: string };
  patternSeed: string;
  state: FlowState;
  onState: (s: FlowState) => void;
  playKey: number;
  onReplay: () => void;
  /** hovering a gallery tile previews that effect */
  hoverEffect?: StudioEffect | null;
}

const SAMPLE_REF = 'SMPL 0000';
const sampleTicket = (expired: boolean, thankYouStamps: number): MetalTicket => {
  const now = Date.now();
  const at = expired ? now - TICKET_POLICY_MS - 60_000 : now - 4_000;
  return { reference: SAMPLE_REF, redeemedAt: at, expiresAt: at + TICKET_POLICY_MS, thankYouStamps };
};

export function StudioPhone(p: StudioPhoneProps) {
  const [ticket, setTicket] = useState<MetalTicket | null>(null);
  useEffect(() => {
    if (p.state === 'redeemed' || p.state === 'expired') setTicket(sampleTicket(p.state === 'expired', p.thankYouStamps));
    if (p.state === 'processing') {
      const t = setTimeout(() => p.onState('redeemed'), 1100);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.state, p.thankYouStamps]);
  const base = resolveCelebration(p.studio, 'unlocked', new Date().toLocaleDateString('en-CA'), (xs) => xs[0]!);
  const celebration = p.hoverEffect ? { ...base, effect: p.hoverEffect } : base;
  const after = resolveCelebration(p.studio, 'redeemed', '2026-06-01');
  const palette = paletteFor(p.studio.palette.mode, p.colours.bg, p.colours.accent, p.studio.palette.custom, p.colours.bg);
  return (
    <div className="rs-phone-wrap">
      <nav className="rs-states" aria-label="Preview state">
        {FLOW_STATES.map((s) => (
          <button key={s} type="button" aria-pressed={p.state === s} data-hp-id={`reward-studio.preview.state-${s}`} data-analytics="studio.preview.state" onClick={() => p.onState(s)}>{FLOW_LABELS[s]}</button>
        ))}
      </nav>
      <figure className="rs-phone" aria-label="Phone preview: a customer's screen, sample data">
        <span className="rs-phone-notch" aria-hidden="true" />
        <div className="rs-phone-screen" data-testid="studio-phone">
          <RewardFlow
            embedded
            sample
            autoAdvance={false}
            state={p.state}
            shopName={p.shopName}
            logoUrl={p.logoUrl}
            reward={p.reward}
            firstName={p.firstName}
            headline={p.headline}
            message={p.message}
            selfRedeem
            thankYouStamps={p.thankYouStamps}
            stampCount={p.stampCount}
            colours={p.colours}
            finish={p.studio.card.finish}
            seal={p.studio.card.seal}
            pattern={p.studio.card.pattern}
            patternSeed={p.patternSeed}
            celebration={celebration}
            afterRedeem={after.effect ? after : null}
            palette={palette}
            playKey={p.playKey}
            ticket={p.state === 'redeemed' || p.state === 'expired' ? ticket ?? sampleTicket(p.state === 'expired', p.thankYouStamps) : null}
            timeZone="Europe/Dublin"
            onOpen={() => { p.onState('celebrating'); p.onReplay(); }}
            onContinue={() => p.onState('swipe')}
            onSwipe={() => p.onState('processing')}
            onKeep={() => p.onState('available')}
            onDone={() => p.onState('available')}
            hpPrefix="reward-studio.preview"
          />
        </div>
      </figure>
      <div className="rs-phone-foot">
        <button type="button" className="rs-replay" onClick={() => { p.onState('celebrating'); p.onReplay(); }} data-hp-id="reward-studio.preview.replay" data-analytics="studio.preview.replay">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5" /></svg>
          Replay
        </button>
        <span className="rs-phone-note">{p.selfRedeem ? 'Sample only: nothing is redeemed or sent.' : 'Sample only. Your card has swipe off, so customers show this at the counter.'}</span>
      </div>
    </div>
  );
}
