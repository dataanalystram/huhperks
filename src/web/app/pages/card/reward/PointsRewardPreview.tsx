import { useState } from 'react';
import { pointsConfig } from '../../../../../shared/schemas/programs';
import { CARD_SAMPLE_MEMBER } from '../../../desk/protoKinds';
import { ProgrammeFrame } from '../../../desk/ProgrammeFrame';
import { ProgrammeScope } from '../../../desk/ProgrammeScope';
import { usePreviewPlatform } from '../../../previewPlatform';
import { useShop } from '../../../shell';
import { A } from '../../../../lib/router';

type Stage = 'progress' | 'ready' | 'used';

/** Local rehearsal only. It never writes a balance, changes the card, or sends a Wallet update. */
export function PointsRewardPreview() {
  const { program, shopName } = useShop();
  const rev = program!.revision!;
  const cfg = pointsConfig.parse(rev.config);
  const rewards = [...cfg.rewards].sort((a, b) => a.points - b.points);
  const [selected, setSelected] = useState(0);
  const [stage, setStage] = useState<Stage>('ready');
  const [wallet, setWallet] = usePreviewPlatform();
  const reward = rewards[selected] ?? rewards[0]!;
  const balance = stage === 'ready' ? reward.points : stage === 'used' ? 0 : reward.points - 1;
  return (
    <div className="rw" data-hp-id="reward.page.root" data-kind="points">
      <div className="rw-layout rw-points">
        <div className="rw-points__settings">
          <header className="rw-head">
            <div className="rw-head__text">
              <A className="rw-back" href="/app/card" data-hp-id="reward.header.back">‹ Your card</A>
              <h1 id="rw-title" tabIndex={-1}>When a reward unlocks</h1>
              <p className="rw-lede">See what a Points card could show when a customer reaches a reward.</p>
            </div>
          </header>
          <section className="rw-tile" aria-labelledby="rw-points-heading">
            <div className="rw-tile__head">
              <h2 id="rw-points-heading">Points rewards</h2>
              <p>These are the rewards on your saved Points design.</p>
            </div>
            <p className="rw-banner" data-tone="warning">Preview only. Points can’t be earned or redeemed at the counter yet, and no Wallet pass or alert is sent.</p>
            <label className="k-field">
              <span>Reward to preview</span>
              <select className="k-select" value={selected} onChange={(e) => { setSelected(Number(e.target.value)); setStage('ready'); }}>
                {rewards.map((r, i) => <option key={i} value={i}>{r.title} · {r.points} {r.points === 1 ? 'point' : 'points'}</option>)}
              </select>
            </label>
            <div className="rw-preview-status" aria-live="polite">
              {stage === 'ready' ? <strong>{reward.title} is ready at {reward.points} {reward.points === 1 ? 'point' : 'points'}.</strong>
                : stage === 'used' ? <span>Sample reward used. The sample balance is now 0 points.</span>
                  : <span>One point to go before {reward.title} unlocks.</span>}
            </div>
            <div className="k-actions">
              <A className="editor-action editor-action--choice" href="/app/card/setup/points/rewards">Edit Points rewards</A>
              <A className="editor-action editor-action--choice" href="/app/programs">What they earn</A>
            </div>
          </section>
        </div>
        <aside className="rw-phone-col rw-points__preview" aria-label="Points phone preview">
          <div className="rw-phone-foot">
            <div className="rw-preview-label"><label htmlFor="points-reward-stage">Preview screen</label><span>Sample</span></div>
            <select id="points-reward-stage" className="k-select" value={stage} onChange={(e) => setStage(e.target.value as Stage)}>
              <option value="progress">One point to go</option>
              <option value="ready">Reward unlocked</option>
              <option value="used">After using the reward</option>
            </select>
            <div className="rw-wallet-toggle" role="group" aria-label="Wallet preview">
              <button type="button" className="editor-action editor-action--choice" aria-pressed={wallet === 'google'} onClick={() => setWallet('google')}>Google Wallet</button>
              <button type="button" className="editor-action editor-action--choice" aria-pressed={wallet === 'apple'} onClick={() => setWallet('apple')}>Apple Wallet</button>
            </div>
          </div>
          <div className="hp-desk rw-points__frame">
            <ProgrammeScope kind="points" variant="hub">
              <ProgrammeFrame kind="points" config={cfg} design={rev.design} shopName={rev.cardName ?? rev.design.cardName ?? shopName}
                logoUrl={rev.logoUrl} member={CARD_SAMPLE_MEMBER} platform={wallet} mode="setup" practice={balance} />
            </ProgrammeScope>
          </div>
        </aside>
      </div>
    </div>
  );
}
