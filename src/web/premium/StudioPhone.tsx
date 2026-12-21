/**
 * "When it's full" preview: the studio's customer screens (RewardFlow) on the owner's phone. The phone frame, the
 * state nav and the replay button live on the page (DevicePhone + its footer, card spec §2); this is the screen only.
 * PREVIEW ONLY: it renders RewardFlow with a local sample ticket and never calls any API (no redeem, no message, no
 * Wallet update). tests/unit/studio-preview-safety.test.ts checks this file and RewardFlow import no network code, and
 * e2e/reward-studio.spec.ts records the network while the preview is walked through every state.
 */
import { useEffect, useState } from 'react';
import { RewardFlow, SPIN_LAND_MS, SPIN_LAND_REDUCED_MS, type FlowState, type SpinPrizes } from './RewardFlow';
import { ODDS_WEIGHT } from '../../shared/schemas/programs';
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
  /** the shop's own setting: with swipe off the preview shows the counter instruction, as the customer will see */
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
  /** spin cards: the wheel lands on a sample prize (the most likely one); for real, the server draws it */
  spinPrizes?: SpinPrizes | null;
}

/** The preview's sample prize: the most likely one on the wheel. */
export function samplePrize(prizes: SpinPrizes): string | null {
  let best: SpinPrizes[number] | null = null;
  for (const p of prizes) if (!best || ODDS_WEIGHT[p.odds] > ODDS_WEIGHT[best.odds]) best = p;
  return best?.title || null;
}

const SAMPLE_REF = 'SMPL 0000';
const sampleTicket = (expired: boolean, thankYouStamps: number, reward?: string | null): MetalTicket => {
  const now = Date.now();
  const at = expired ? now - TICKET_POLICY_MS - 60_000 : now - 4_000;
  return { reference: SAMPLE_REF, redeemedAt: at, expiresAt: at + TICKET_POLICY_MS, thankYouStamps, ...(reward ? { reward } : {}) };
};
const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function StudioPhone(p: StudioPhoneProps) {
  const [ticket, setTicket] = useState<MetalTicket | null>(null);
  const prize = p.spinPrizes?.length ? samplePrize(p.spinPrizes) : null;
  useEffect(() => {
    if (p.state === 'redeemed' || p.state === 'expired') setTicket(sampleTicket(p.state === 'expired', p.thankYouStamps, prize));
    if (p.state === 'processing') {
      const t = setTimeout(() => p.onState('redeemed'), prize ? (reduced() ? SPIN_LAND_REDUCED_MS : SPIN_LAND_MS + 300) : 1100);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.state, p.thankYouStamps, p.playKey, prize]);
  const base = resolveCelebration(p.studio, 'unlocked', new Date().toLocaleDateString('en-CA'), (xs) => xs[0]!);
  const celebration = p.hoverEffect ? { ...base, effect: p.hoverEffect } : base;
  const after = resolveCelebration(p.studio, 'redeemed', '2026-06-01');
  const palette = paletteFor(p.studio.palette.mode, p.colours.bg, p.colours.accent, p.studio.palette.custom, p.colours.bg);
  return (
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
        selfRedeem={p.selfRedeem}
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
        ticket={p.state === 'redeemed' || p.state === 'expired' ? ticket ?? sampleTicket(p.state === 'expired', p.thankYouStamps, prize) : null}
        timeZone="Europe/Dublin"
        onOpen={() => { p.onState('celebrating'); p.onReplay(); }}
        onContinue={() => p.onState('swipe')}
        onSwipe={() => p.onState('processing')}
        onKeep={() => p.onState('available')}
        onDone={() => p.onState('available')}
        hpPrefix="reward-studio.preview"
        spin={p.spinPrizes?.length ? { prizes: p.spinPrizes, prize } : null}
      />
    </div>
  );
}
