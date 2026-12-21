/**
 * "When it's full": the one phone (card spec §2.2 P, §2.8). A DevicePhone (Pixel for Google Wallet, iPhone for Apple)
 * showing, on the shop's own card and words:
 *   - the customer's reward screens: the studio's RewardFlow (StudioPhone), the same component the card page uses.
 *     A spin card swipes to spin, and the wheel lands on a sample prize (for real, the server draws it).
 *   - the Wallet pass: the ported full-card pass (StudioFrame), plus the reward-ready alert sliding in on Google
 * Footer: the screen selector and Wallet-only platform choices. Selecting Celebration plays it. Below 900 px DevicePhone moves the phone into a
 * bottom sheet opened from a "Preview" bar.
 *
 * PREVIEW ONLY: nothing here calls the API (tests/unit/studio-preview-safety.test.ts). Swiping goes to the next sample
 * state; the ticket is marked Sample.
 */
import { DevicePhone, deviceFor, type PreviewPlatform } from '../../../../components/DevicePhone';
import { StudioFrame } from '../../../desk/studio';
import { CARD_SAMPLE_CODE, CARD_SAMPLE_MEMBER } from '../../../desk/protoKinds';
import { StudioPhone } from '../../../../premium/StudioPhone';
import type { FlowState } from '../../../../premium/RewardFlow';
import { fillMoment } from '../../../../components/celebrate';
import { notificationTitle } from '../../../../../shared/wallet-rules';
import type { KindConfig } from '../../../../../shared/schemas/programs';
import { inkOn, type CardDesign } from '../../../../../shared/schemas/design';
import { EFFECT_LABELS, celebrationName, contrast, type StudioEffect } from '../../../../../shared/studio';
import { passPart, previewStates, stateLabel, type PreviewState, type RewardEdit } from './model';

export interface RewardPreviewProps {
  edit: RewardEdit;
  state: PreviewState;
  sampleSwipe: boolean;
  onSampleSwipe: (on: boolean) => void;
  onState: (s: PreviewState) => void;
  playKey: number;
  onReplay: () => void;
  /** a gallery tile being hovered or focused: played on the phone without being picked */
  hover: StudioEffect | null;
  wallet: PreviewPlatform;
  onWallet: (p: PreviewPlatform) => void;
  shopName: string;
  cardName: string;
  reward: string;
  rewardTerms?: string | null;
  stamps: number;
  design: CardDesign;
  logoUrl?: string | null;
  kind: string;
  spinPrizes?: KindConfig['spin']['prizes'];
}

const PERSON = CARD_SAMPLE_MEMBER.split(' ')[0]!;
export const SPIN_REWARD = 'A spin for a prize';

export function RewardPreview(p: RewardPreviewProps) {
  const spin = p.kind === 'spin';
  const e = p.edit;
  const hover = p.hover;
  const canSwipe = e.selfRedeem || p.sampleSwipe;
  // a hovered tile wins, playing its celebration
  const state: PreviewState = hover ? 'celebrating' : p.state;
  const hasCelebration = e.studio.celebration.mode !== 'none';
  const states = previewStates(canSwipe, hasCelebration);
  const wallet = state === 'wallet';
  const device = deviceFor(p.wallet);
  const reward = spin ? SPIN_REWARD : p.reward;

  // ---------------------------------------------------------------- the Wallet pass and its alert
  const passText = e.pass.enabled && e.pass.message.trim() ? passPart(e).message : '';
  const passUpdates = wallet && p.wallet === 'google' && passText ? [{ kicker: 'SHOP UPDATE', title: notificationTitle(p.shopName), text: passText }] : undefined;
  // the words read the reward mid-sentence, as the card page fills them ("Your reward: a spin for a prize.")
  const sample = { name: PERSON, visits: p.stamps, reward: spin ? 'a spin for a prize' : p.reward };

  // ---------------------------------------------------------------- the live line (spec §2.10)
  const playing = state === 'celebrating' ? (hover ? EFFECT_LABELS[hover] : celebrationName(e.studio)) : null;
  const live = playing ? `Previewing ${playing}${e.studio.celebration.mode === 'none' && !hover ? '' : `, ${e.studio.celebration.duration} seconds`}.` : `Previewing ${stateLabel(state, canSwipe, spin)}.`;
  const deep = state === 'redeemed' || state === 'expired' || state === 'processing';
  const top = wallet ? '#192A42' : deep ? '#0E0D12' : p.design.cardColor;

  return (
    <div className="rw-device" data-rail="below">
    <DevicePhone
      device={device}
      fit={wallet ? 'native' : 'device'}
      scroll={false}
      inset="none"
      tone="auto"
      topColor={top}
      bottomColor={wallet && p.wallet === 'apple' ? '#EDF0EF' : top}
      label="Preview: what a customer sees. Sample data."
      hpId="reward.preview.phone"
      sheetTitle="Preview"
      thumbnail={<span className="rw-thumb" style={{ background: p.design.cardColor }} aria-hidden="true"><i style={{ background: p.design.stampColor }} /></span>}
      footer={
        <div className="rw-phone-foot" role="group" aria-label="Sample preview controls">
          <div className="rw-preview-label"><label htmlFor="reward-preview-step">Preview screen</label><span>Sample</span></div>
          <div className="rw-preview-picker">
            <select id="reward-preview-step" className="editor-control rw-preview-select" value={p.state} data-hp-id="reward.preview.state" onChange={(event) => {
              const next = event.currentTarget.value as PreviewState;
              if (!states.includes(next)) return;
              p.onState(next);
              if (next === 'celebrating' || next === 'processing') p.onReplay();
            }}>
              <optgroup label="Reward screens">
                {states.filter((s) => s !== 'wallet').map((s) => <option key={s} value={s} data-hp-id={`reward.preview.state-${s}`}>{stateLabel(s, canSwipe, spin)}</option>)}
              </optgroup>
              <optgroup label="Wallet">
                <option value="wallet" data-hp-id="reward.preview.state-wallet">{stateLabel('wallet', canSwipe, spin)}</option>
              </optgroup>
            </select>
            <svg className="rw-preview-chevron" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg>
          </div>
          {!e.selfRedeem && !wallet && (
            <div className="rw-sample-swipe">
              <button type="button" className="editor-action editor-action--choice" data-hp-id="reward.preview.sample-swipe"
                onClick={() => p.onSampleSwipe(!p.sampleSwipe)}>
                {p.sampleSwipe ? 'Back to counter preview' : 'Try a sample swipe'}
              </button>
              <p>{p.sampleSwipe ? 'Sample only. Customers still redeem with staff.' : 'Customers redeem with staff.'}</p>
            </div>
          )}
          {wallet && <div className="rw-wallet-toggle" role="group" aria-label="Wallet preview">
            <button type="button" className="editor-action editor-action--choice" aria-label="Google Wallet" aria-pressed={p.wallet === 'google'} data-hp-id="reward.preview.device-pixel" onClick={() => p.onWallet('google')}>Google Wallet</button>
            <button type="button" className="editor-action editor-action--choice" aria-label="Apple Wallet" aria-pressed={p.wallet === 'apple'} data-hp-id="reward.preview.device-iphone" onClick={() => p.onWallet('apple')}>Apple Wallet</button>
          </div>}
          <span className="k-sr" aria-live="polite" data-hp-id="reward.preview.live">{live}</span>
        </div>
      }
    >
      {wallet ? (
        <div className="hp-desk rw-proto">
          <div className="full-studio full-reference full-editorial rw-proto">
            <div className="full-reference-device rw-proto">
              <div className="reward-phone" style={{ ['--reward-ink' as string]: p.design.stampColor }}>
                <div className="reward-phone-card studio-workspace" id="full-wallet-frame">
                  <p className="full-wallet-status">Reward ready</p>
                  <div className="full-wallet-screen" role="region" aria-label={`${p.wallet === 'apple' ? 'Apple' : 'Google'} Wallet preview, scroll for card details`} tabIndex={0} data-hp-id="reward.preview.wallet">
                    <StudioFrame
                      platform={p.wallet}
                      compact
                      design={p.design}
                      shopName={p.shopName}
                      title={p.cardName}
                      reward={reward}
                      rule={`${reward} after ${p.stamps} paid visits`}
                      logoUrl={p.logoUrl}
                      n={p.stamps}
                      count={p.stamps}
                      member={CARD_SAMPLE_MEMBER}
                      code={CARD_SAMPLE_CODE}
                      kind={p.kind as never}
                      updates={passUpdates}
                    />
                  </div>
                </div>
                {passText && p.wallet === 'google' && (
                  <aside className="rw-alert" aria-label="Phone alert" data-hp-id="reward.preview.alert">
                    <span className="rw-alert__app" aria-hidden="true"><i style={{ background: p.design.cardColor, color: contrast(p.design.stampColor, p.design.cardColor) >= 4.5 ? p.design.stampColor : inkOn(p.design.cardColor) }}>{p.shopName.slice(0, 1)}</i>Google Wallet · now</span>
                    <strong>{notificationTitle(p.shopName)}</strong>
                    <span>{passText}</span>
                  </aside>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <StudioPhone
          studio={e.studio}
          shopName={p.cardName}
          logoUrl={p.logoUrl}
          reward={reward}
          firstName={PERSON}
          headline={fillMoment(e.headline, sample)}
          message={fillMoment(e.message, sample)}
          selfRedeem={canSwipe}
          thankYouStamps={e.thankYouStamps}
          stampCount={p.stamps}
          colours={{ bg: p.design.cardColor, accent: p.design.stampColor }}
          patternSeed={p.shopName}
          state={state === 'message' ? 'celebrating' : state as FlowState}
          onState={(s) => p.onState(!hasCelebration && s === 'celebrating' ? 'message' : s)}
          playKey={p.playKey}
          onReplay={p.onReplay}
          hoverEffect={hover}
          spinPrizes={spin ? p.spinPrizes : null}
        />
      )}
    </DevicePhone>
    </div>
  );
}
