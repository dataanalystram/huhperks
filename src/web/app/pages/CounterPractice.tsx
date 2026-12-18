/** Counter training, ported from desk.js deskRehearsal/changeRehearsal.
 * All state is in this component. The tool has no API, storage, scanner or Wallet adapter. */
import { useEffect, useReducer, useRef } from 'react';
import { A } from '../../lib/router';
import { applyRedemption, applyVisit, cardView } from '../../../shared/rules';
import { StudioFrame } from '../desk/studio';
import { useShop } from '../shell';
import '../desk/proto.css';
import '../desk/studio.css';
import './counter-practice.css';

type Run = {
  joined: boolean; checkout: 'idle' | 'open' | 'confirmed'; balance: number; visits: number;
  cancelled: boolean; replayed: boolean; redeemed: boolean; message: string;
};
type Action = 'join' | 'open' | 'confirm' | 'cancel' | 'redeem' | 'reset';
const start: Run = { joined: false, checkout: 'idle', balance: 0, visits: 0, cancelled: false, replayed: false, redeemed: false, message: '' };
const steps = ['Save a card', 'Confirm a paid visit', 'Fill the card', 'Redeem the reward'];
type Revision = NonNullable<NonNullable<ReturnType<typeof useShop>['program']>['revision']>;

function transition(run: Run, action: Action, required: number): Run {
  if (action === 'reset') return { ...start, message: 'New practice run started.' };
  if (action === 'join') return run.joined ? run : { ...run, joined: true, message: 'Sample card saved with no stamps.' };
  if (!run.joined || run.redeemed) return run;
  switch (action) {
    case 'open':
      return run.balance >= required || run.checkout === 'open' ? run : { ...run, checkout: 'open', message: 'Checkout opened. No stamp has been added yet.' };
    case 'cancel':
      return run.checkout !== 'open' ? run : { ...run, checkout: 'idle', cancelled: true, message: 'Checkout cancelled. No stamp was added.' };
    case 'confirm': {
      if (run.checkout === 'confirmed') return { ...run, replayed: true, message: 'Repeat confirmation blocked. No extra stamp was added.' };
      if (run.checkout !== 'open') return run;
      const visit = applyVisit(run.balance);
      return visit.ok ? { ...run, balance: visit.stamps, visits: run.visits + 1, checkout: 'confirmed', message: visit.stamps >= required ? 'One stamp added. The sample reward is ready.' : 'Paid visit confirmed. One stamp added.' } : run;
    }
    case 'redeem': {
      const result = applyRedemption(run.balance, required);
      return result.ok ? { ...run, balance: result.stamps, redeemed: true, message: 'Practice reward handed over once. No live changes were made.' } : run;
    }
  }
}

export default function CounterPracticePage() {
  const { tid, program, shopName } = useShop();
  const revision = program?.revision;
  if (!revision) return null;
  const usesShopRules = revision.kind === 'stamps';
  return <Rehearsal key={`${tid}:${revision.kind}:${revision.stampsRequired}:${revision.rewardText}`}
    brand={shopName} revision={revision} usesShopRules={usesShopRules} />;
}

function Rehearsal({ brand, revision, usesShopRules }: {
  brand: string; revision: Revision; usesShopRules: boolean;
}) {
  const count = usesShopRules ? revision.stampsRequired : 6;
  const reward = usesShopRules ? revision.rewardText : 'A free coffee';
  const [run, send] = useReducer((current: Run, action: Action) => transition(current, action, count), start);
  const controls = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    controls.current?.querySelector('button')?.focus({ preventScroll: true });
  }, [run]);
  const ready = cardView(run.balance, count).state === 'reward_ready';
  const phase = !run.joined ? 0 : run.visits === 0 ? 1 : ready || run.redeemed ? 3 : 2;
  const opened = run.checkout === 'open';
  const stage = run.redeemed ? 'Run complete' : `Step ${phase + 1} of ${steps.length}`;
  const heading = ['Save a customer card', 'Confirm the first visit', 'Build the next reward', run.redeemed ? 'Reward handed over' : 'Hand over the reward'][phase];
  const explain = [
    'Start as the customer. Save a sample card and see that it starts with no stamps.',
    opened ? 'Confirm the paid visit or cancel to leave the card unchanged.' : 'Now act as staff. Open a checkout first; only confirmation adds a stamp.',
    opened ? 'Confirm this return visit to add one stamp to the same card.' : 'Keep confirming one checkout per return visit. Try repeating a confirmation: it must not add another stamp.',
    run.redeemed ? 'You issued one practice reward. Start a fresh run any time.' : 'The sample card is full. Mark the reward as handed over once, after serving it.',
  ][phase];
  const control = (action: Action, label: string, secondary = false) => (
    <button className={`desk-btn${secondary ? ' desk-btn-alt' : ''}`} type="button" onClick={() => { moveFocus.current = label !== 'Check repeat confirmation'; send(action); }}>{label}</button>
  );

  return (
    <div className="hp-desk hp-counter-practice">
      <div className="desk-shell dark-desk"><div className="dark-main"><div className="desk-workarea" data-desk-page="counter-rehearsal"><div className="desk-content">
        <div className="hp-visit-rehearsal">
          <header className="desk-heading">
            <div><span className="desk-eyebrow">Counter training</span><h1 tabIndex={-1}>Rehearse a visit</h1>
              <p>Learn the checkout on a sample card, from the first stamp to handing over a reward.</p></div>
            <div className="rehearsal-heading-meta"><A className="desk-btn desk-btn-alt" href="/app">Back to Today</A><span>Practice mode · No live changes</span></div>
          </header>
          {!usesShopRules && <p className="rehearsal-boundaries">This lesson uses a sample stamp card. It does not simulate your shop’s active card type.</p>}
          <ol className="rehearsal-steps" aria-label="Rehearsal progress">
            {steps.map((label, i) => <li key={label} aria-current={i === phase && !run.redeemed ? 'step' : undefined} data-done={run.redeemed || i < phase}>
              <b aria-hidden="true">{run.redeemed || i < phase ? '✓' : `0${i + 1}`}</b><span>{label}</span>
            </li>)}
          </ol>
          <div className="rehearsal-grid">
            <section className="desk-panel rehearsal-main" aria-labelledby="counter-practice-step">
              <div className="rehearsal-step-position"><span className="rehearsal-role">{run.joined ? 'Staff action' : 'Customer action'}</span><span>{stage}</span></div>
              <h2 id="counter-practice-step">{heading}</h2><p>{explain}</p>
              <div className="rehearsal-controls" ref={controls}>
                {!run.joined && control('join', 'Save sample card')}
                {run.joined && !opened && !ready && !run.redeemed && control('open', run.visits ? 'Open next checkout' : 'Open checkout')}
                {opened && control('confirm', 'Confirm paid visit')}
                {opened && control('cancel', 'Cancel checkout', true)}
                {run.checkout === 'confirmed' && !run.redeemed && control('confirm', 'Check repeat confirmation', true)}
                {ready && control('redeem', 'Redeem sample reward')}
                {run.redeemed && control('reset', 'Start a fresh rehearsal')}
              </div>
              <p className="rehearsal-feedback" role="status">{run.message || 'No payment, pass or customer record is created.'}</p>
            </section>
            <section className="desk-panel rehearsal-view" aria-labelledby="counter-practice-card">
              <div className="rehearsal-view-head"><div><span className="rehearsal-role">Customer view</span><h2 id="counter-practice-card">Sample card</h2></div><span>Wallet preview</span></div>
              <div className="rehearsal-phone">
                <StudioFrame platform="google" kind="stamps" design={revision.design} shopName={brand} title={`${brand} stamp card`}
                  reward={reward} rule="One stamp per paid visit." n={run.balance} count={count} redeemed={run.redeemed}
                  member="Sample customer" code="HP-PRACTICE" />
              </div>
              <div className="rehearsal-progress"><span><strong>{run.balance} / {count}</strong> stamps</span><span>{run.redeemed ? 'Reward redeemed' : ready ? 'Reward ready' : `${count - run.balance} to go`}</span></div>
              <progress aria-label="Practice stamp progress" value={run.balance} max={count} />
            </section>
            <section className="desk-panel rehearsal-results" aria-labelledby="counter-practice-receipt">
              <div className="rehearsal-step-position"><h2 id="counter-practice-receipt">Run receipt</h2><span>{stage}</span></div>
              <dl className="rehearsal-receipt">
                <div><dt>Card saved</dt><dd>{run.joined ? 'Saved · Started at zero' : 'Not yet'}</dd></div>
                <div><dt>Paid visits recorded</dt><dd>{run.visits}</dd></div>
                <div><dt>Checkout cancellation</dt><dd>{run.cancelled ? 'Checked · No stamp added' : 'Not checked'}</dd></div>
                <div><dt>Repeat confirmation</dt><dd>{run.replayed ? 'Checked · No extra stamp' : 'Not checked'}</dd></div>
                <div><dt>Reward</dt><dd>{run.redeemed ? 'Redeemed once' : ready ? 'Ready to redeem' : 'Not earned yet'}</dd></div>
              </dl>
            </section>
          </div>
          <aside className="rehearsal-boundaries"><strong>Before your first real checkout</strong>
            <p>Practice runs do not count toward Customers or Numbers. The live counter is separate.</p>
            <A className="desk-btn desk-btn-alt" href="/app/stamp">Open the live counter</A>
          </aside>
        </div>
      </div></div></div></div>
    </div>
  );
}
