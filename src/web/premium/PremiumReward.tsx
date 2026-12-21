/**
 * Reward Studio on the customer's card link (/card), for every stamp and spin card (owner decision 2026-12-19). A shop
 * that never published a studio look gets the studio equivalent of its saved classic effect (effectiveStudio).
 * Spin cards: the swipe redeems exactly like a stamp card; the SERVER draws the prize in the same ledger batch
 * (ledger.ts pickSpinPrize) and returns it as ticket.reward; the wheel then only draws the server's result. The card page decides when it opens (server
 * says rewardsReady > 0, once per reward cycle on this device) and supplies `redeem`, which calls the EXISTING
 * POST /api/public/card/redeem with the existing per-card, per-cycle idempotency ref. Processing shows until the server
 * confirms; the metal card only appears with the server's ticket (reference, time, expiry). No big confetti after.
 */
import { useEffect, useState } from 'react';
import { RewardFlow, SPIN_LAND_MS, SPIN_LAND_REDUCED_MS, type FlowState, type SpinPrizes } from './RewardFlow';
import type { MetalTicket } from './MetalCard';
import { paletteFor, resolveCelebration, type StudioConfig } from '../../shared/studio';

export interface PremiumRewardProps {
  open: 'celebrate' | 'swipe' | 'ticket';
  studio: StudioConfig;
  shopName: string;
  logoUrl?: string | null;
  reward: string;
  firstName?: string | null;
  headline: string;
  message: string;
  selfRedeem: boolean;
  thankYouStamps: number;
  /** stamps on the card (card.view.required) */
  stampCount: number;
  colours: { bg: string; accent: string };
  patternSeed: string;
  ticket?: MetalTicket | null;
  redeem: () => Promise<MetalTicket>;
  onClose: () => void;
  /** spin cards: the published prize list (the wheel's artwork); the prize itself comes back from the server */
  spinPrizes?: SpinPrizes | null;
}

const today = () => new Date().toLocaleDateString('en-CA');

export function PremiumReward(p: PremiumRewardProps) {
  const [ticket, setTicket] = useState<MetalTicket | null>(p.ticket ?? null);
  const expiredNow = (t: MetalTicket | null) => !!t && Date.now() >= t.expiresAt;
  const [state, setState] = useState<FlowState>(p.open === 'ticket' ? (expiredNow(p.ticket ?? null) ? 'expired' : 'redeemed') : p.open === 'celebrate' ? 'celebrating' : 'swipe');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [playKey, setPlayKey] = useState(1);
  const [prize, setPrize] = useState<string | null>(null);
  const spin = p.spinPrizes && p.spinPrizes.length ? { prizes: p.spinPrizes, prize: prize ?? null } : null;
  const [celebration] = useState(() => resolveCelebration(p.studio, 'unlocked', today()));
  const [afterRedeem] = useState(() => resolveCelebration(p.studio, 'redeemed', today()));
  const palette = paletteFor(p.studio.palette.mode, p.colours.bg, p.colours.accent, p.studio.palette.custom, p.colours.bg);
  // the ticket turns to its expired face when the existing policy window closes while it is open
  useEffect(() => {
    if (state !== 'redeemed' || !ticket) return;
    const ms = ticket.expiresAt - Date.now();
    if (ms <= 0) { setState('expired'); return; }
    const t = setTimeout(() => setState('expired'), Math.min(ms, 2_147_000_000));
    return () => clearTimeout(t);
  }, [state, ticket]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && state !== 'processing') p.onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [state, p]);
  const swipe = async () => {
    if (busy) return; // duplicate-submit guard (the Swipe has its own as well)
    setBusy(true);
    setError(null);
    setState('processing');
    try {
      const t = await p.redeem();
      setTicket(t);
      if (spin && t.reward) {
        // the wheel turns to the server's prize, then the ticket shows it
        setPrize(t.reward);
        const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
        await new Promise((r) => setTimeout(r, reduced ? SPIN_LAND_REDUCED_MS : SPIN_LAND_MS));
      }
      setPlayKey((n) => n + 1);
      setState(Date.now() >= t.expiresAt ? 'expired' : 'redeemed');
    } catch (e) {
      setError((e as Error).message || 'We could not reach the shop.');
      setState('swipe');
    } finally {
      setBusy(false);
    }
  };
  return (
    <RewardFlow
      state={state}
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
      afterRedeem={afterRedeem.effect ? afterRedeem : null}
      palette={palette}
      playKey={playKey}
      ticket={ticket}
      busy={busy}
      error={error}
      timeZone="Europe/Dublin"
      onContinue={() => setState('swipe')}
      onSwipe={swipe}
      onKeep={p.onClose}
      onDone={p.onClose}
      hpPrefix="customer-card.studio"
      spin={spin}
    />
  );
}
