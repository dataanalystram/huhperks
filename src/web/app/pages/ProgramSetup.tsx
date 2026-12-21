import './card/editor-actions.css';
/**
 * design-2 (P7, P10, P13): the card-type setup stepper, /app/card/setup/<kind>/<step>, for every card kind.
 * Each step has its own URL, a "Step N of M" kicker with progress, one question, Back / Next, and ends with a review.
 * Wide screens: a full-height live preview on the left (~37%, the card's accent colour, Apple/Google toggle and a
 * pinned "Publish changes"), the step on the right. Phones stack the preview on top.
 *
 * The draft never leaves the browser until "Publish changes" (it is kept per shop in sessionStorage so the designer
 * and the stepper share it). The practice area runs the real rules (src/shared/challenge.ts for Challenge) on a
 * sample customer only: nothing is stored or sent. Lazy-loaded (its own chunk) so the rest of the app does not grow.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { A, navigate, useLocation } from '../../lib/router';
import { useCurrency, useShop, useShopZone } from '../shell';
import { Options, Slider, useConfirm, useSaver, plural } from '../ui';
import { PartEditor } from './Card';
import { CARD_SAMPLE_CODE, CARD_SAMPLE_MEMBER } from '../desk/protoKinds';
import { SetupPrizeWheel } from './SetupPrizeWheel';
import { StudioFrame } from '../desk/studio';
import { previewStampGift, protoPassTitle } from '../../../shared/proto-card';
import { LiveCardArtwork, ProgrammeFrame } from '../desk/ProgrammeFrame';
import { ProgrammeScope } from '../desk/ProgrammeScope';
import '../desk/proto.css';
import { programmePhone } from '../desk/protoProgramme';
import { CARD_DESIGN_PATH, confirmStampDrop, draftFrom, keepDraft, keptDraft, kindDefaults, publishFull, publishedText, setFlash, type CardDraft, type PublishResult } from '../cardState';
import { KIND_META, LAYOUT_LABEL, PART_LABEL, delayLabel, partValue, placeById, setupStepFromUrl, setupSteps, type PartId, type SetupStep } from '../../../shared/card-model';
import { CHALLENGE, COUNTER_READY_KINDS, ODDS_WEIGHT, PROGRAM_KINDS, parseKindConfig, prepaidBonusCents, prizeChances, welcomeStampAllowed, type KindConfig, type ProgramKind } from '../../../shared/schemas/programs';
import { inkOn } from '../../../shared/schemas/design';
import {
  WEEKDAYS, checkIn, claim, closedSummary, hourInQuiet, hourLabel, sampleCountsAt, sampleDone, streakReminder, viewOf, clockIn, type ChallengeRun,
} from '../../../shared/challenge';
import { UI } from '../../../shared/ui-ids';
import './setup.css';
import { usePreviewPlatform } from '../previewPlatform';
import { membershipRenewal, type MembershipPracticeState } from '../../../shared/membership-preview';
import { couponWindow, sampleCouponIssueDay } from '../../../shared/coupon-calendar';
import { isoDay } from '../../../shared/challenge';
import { peopleDay, peopleDayIn } from '../../../shared/tz';
import { pointsLapseDay } from '../../../shared/points-preview';

type ChCfg = KindConfig['challenge'];
const DAY = 86400_000;
const LAYOUT_NOTES: Record<ChCfg['layout'], string> = {
  weeks: 'Streak and weekdays',
  calendar: 'Numbered days',
  count: 'Progress and final day',
  ring: 'Check-in time and reward',
  stamps: 'Daily stamp marks',
};
const LEVELS_VALIDATION = 'Give each level a name and set a whole number of visits (up to 1,000), higher than the previous level.';
const ctl = (step: string, name: string) => `${UI.setup.control}-${step}-${name}`;

/** A kind's saved design laid over a draft: its config, colours and its own card name (a design-only kind keeps the
 *  name it was saved with, not the active card's). Keys keep the draft's order so the dirty check compares like for like. */
function withKindDesign(base: CardDraft, kind: ProgramKind, own: NonNullable<CardDraft['saved']>[ProgramKind] & object): CardDraft {
  const name = own.design.cardName?.trim() || base.shopName;
  return { ...base, shopName: name, kind, config: structuredClone(own.config), design: { ...own.design, cardName: name }, placeType: own.placeType ?? base.placeType };
}

function startDraft(tid: string, base: CardDraft, kind: ProgramKind): CardDraft {
  const kept = keptDraft(tid);
  const d = kept && kept.shopName !== undefined ? kept : base;
  if (d.kind === kind) return d;
  // card-section: a design-only kind's saved design comes back whole (its colours too), so reopening it is not a change
  const own = !COUNTER_READY_KINDS.includes(kind) ? d.saved?.[kind] : undefined;
  if (own) return withKindDesign(d, kind, own);
  return { ...d, kind, config: kindDefaults(kind, d.placeType, d) };
}

export default function ProgramSetupPage() {
  const { tid, program, setProgram, settings } = useShop();
  const rev = program!.revision!;
  const tz = useShopZone();
  const { path } = useLocation();
  const m = path.match(/^\/app\/card\/setup\/([a-z_]+)(?:\/([a-z]+(?:-[a-z]+)*|[0-9]+))?$/);
  const kind = (PROGRAM_KINDS as readonly string[]).includes(m?.[1] ?? '') ? (m![1] as ProgramKind) : 'challenge';
  const steps = setupSteps(kind);
  const step: SetupStep = setupStepFromUrl(kind, m?.[2]);
  const idx = steps.indexOf(step);
  const [d, setD] = useState<CardDraft>(() => startDraft(tid, draftFrom(rev), kind));
  const [wallet, setWallet] = usePreviewPlatform();
  const [walletOnPrizes, setWalletOnPrizes] = useState(false);
  const [practice, setPractice] = useState<number | null>(null);
  const [practiceDay, setPracticeDay] = useState(0);
  const [levelSample, setLevelSample] = useState<number | null>(null);
  const [membershipPractice, setMembershipPractice] = useState<MembershipPracticeState | null>(null);
  const [showFinalDay, setShowFinalDay] = useState(false);
  const saver = useSaver();
  const heading = useRef<HTMLHeadingElement>(null);
  // card-section: the baseline is what is saved FOR THIS KIND: the active card, or the kind's saved design
  // (program.kindDesigns). A design-only kind saved as a design is then not "dirty" forever; a switch to another
  // counter-ready kind always is (Done publishes it).
  const saved = useMemo(() => {
    const base = draftFrom(rev);
    if (kind === rev.kind) return JSON.stringify(base);
    const own = (program!.kindDesigns ?? rev.kindDesigns)?.[kind];
    if (!own || COUNTER_READY_KINDS.includes(kind)) return null;
    return JSON.stringify(withKindDesign(base, kind, own));
  }, [rev, kind, program]);
  const dirty = saved === null || JSON.stringify(d) !== saved;
  const confirm = useConfirm();
  // Compare the kind at entry with the draft to explain a change of active card type.
  const [publishedKind] = useState<ProgramKind>(rev.kind);

  useEffect(() => { if (d.kind !== kind) setD((x) => ({ ...x, kind, config: kindDefaults(kind, x.placeType, x) })); }, [kind, d.kind]);
  useEffect(() => { keepDraft(tid, dirty ? d : null); }, [tid, d, dirty]);
  useEffect(() => { heading.current?.focus(); setPractice(null); setPracticeDay(0); setLevelSample(null); setMembershipPractice(null); setWalletOnPrizes(false); setShowFinalDay(false); }, [step]);
  const urlStep = m?.[2];
  useEffect(() => {
    if (urlStep !== step) navigate(`/app/card/setup/${kind}/${step}`, { replace: true });
  }, [urlStep, kind, step]);

  const set = (fn: (x: CardDraft) => CardDraft) => { saver.setStatus(null); setD((x) => fn(structuredClone(x))); };
  const cfg = (fn: (c: any) => void) => set((x) => { fn(x.config as any); return x; });
  const go = (s: SetupStep) => navigate(`/app/card/setup/${kind}/${s}`);
  const validate = () => {
    const result = parseKindConfig(d.kind, d.config);
    const err = result.ok ? null : result.errors[0];
    const validationSteps: Record<string, SetupStep> = {
      prizes: 'prizes', line: 'stamps', stamps: 'stamps', gift: 'gift', reward: 'reward',
      days: d.kind === 'challenge' ? 'length' : 'days', restTotal: 'rest', lastDayLink: 'link',
      welcomePoints: 'points-welcome', expiryMonths: 'points-expiry', pointsPerVisit: 'earn', pointsPerEuro: 'earn',
      levels: 'levels', rewards: 'rewards', earnBy: 'earn', amountsCents: 'topups', bonusPercent: 'bonus',
      planName: 'visits', priceCents: 'price', packName: 'pack', validDays: 'days', offer: 'offer', smallPrint: 'print',
    };
    if (err) {
      const field = err.field.split('.')[1] ?? '';
      const dest = validationSteps[field];
      const message = field === 'prizes' ? 'Give every prize a name before continuing.' :
        field === 'levels' ? LEVELS_VALIDATION :
        field === 'rewards' ? 'Give each reward a name and a valid points cost.' :
        d.kind === 'prepaid' && field === 'bonusPercent' ? 'Choose 0% to 30%, in steps of 5%.' :
        d.kind === 'membership' && (field === 'priceCents' || field === 'planName' || field === 'visits') ? membershipSetupError(field) : d.kind === 'visit_pack' ? visitPackSetupError(field) ?? err.message :
        d.kind === 'coupon' ? couponSetupError(field) ?? err.message : err.message;
      saver.setStatus({ text: message, error: true });
      if (dest && steps.includes(dest) && step !== dest) go(dest);
      return false;
    }
    if (d.shopName.trim().length < 2) {
      saver.setStatus({ text: 'Enter at least two characters for the name customers see.', error: true });
      if (step !== 'name') go('name');
      return false;
    }
    return true;
  };
  const publishMessage = COUNTER_READY_KINDS.includes(kind)
    ? 'Published. Your saved settings are now active for this shop.'
    : 'Design saved. This card type is not enabled at the counter.';
  /** Save; a design-only kind comes back as savedAs "design" with the server's own sentence ("…still the stamp card."). */
  const save = async () => {
    const r = await publishFull(tid, program!, d);
    setProgram(r.program);
    keepDraft(tid, null);
    const own = r.savedAs === 'design' ? r.program.kindDesigns?.[kind] : null;
    const base = draftFrom(r.program.revision!);
    setD(own ? withKindDesign(base, kind, own) : base);
    return r;
  };
  const stampsChanged = (kind === 'stamps' || kind === 'spin') && kind === rev.kind && (d.config as KindConfig['stamps']).stamps !== (rev.config as KindConfig['stamps']).stamps;
  const savedText = (res: unknown) => { const r = res as PublishResult; return r.savedAs === 'design' ? publishedText(r) : r.savedAs === 'card' ? publishedText(r, { stampsChanged, kind }) : publishMessage; };
  /** card-section fix 4: a lower stamp count asks the server who it affects first. */
  const impactOk = () => confirmStampDrop(tid, rev, { kind: d.kind, config: d.config }, confirm.ask);
  const doPublish = async () => {
    if (!validate()) return;
    if (!(await impactOk())) return;
    return saver.run(save, savedText);
  };
  /**
   * Done (every step): publish the draft as it stands and leave. Steps never opened keep the defaults the kind was
   * given when it was picked (kindDefaults), the same values the full walk-through starts from. A link the owner
   * typed but left unfinished is the one thing the server would refuse, so that step opens instead.
   */
  const doDone = async () => {
    const link = isCh ? ch.lastDayLink : null;
    if (link?.url && !LINK_OK.test(link.url)) {
      saver.setStatus({ text: 'Finish the last-day link (a full link that starts with https://) or clear it.', error: true });
      if (step !== 'link') go('link');
      return;
    }
    if (!validate()) return;
    if (!dirty) { keepDraft(tid, null); navigate(CARD_DESIGN_PATH); return; }
    if (!(await impactOk())) return;
    let text = '';
    const ok = await saver.run(async () => { const r = await save(); text = savedText(r); return r; }, savedText);
    // card-section: Done leaves the page, so its confirmation ("Saved as a design. Your active card is still …")
    // travels to the designer, which shows it at the top.
    if (ok) { setFlash(tid, text); navigate(CARD_DESIGN_PATH); }
  };

  const c = d.config as any;
  const gift = kind === 'stamps' || kind === 'spin' ? previewStampGift(c.gift, c.stamps) : undefined;
  const isCh = d.kind === 'challenge';
  const ch = d.config as ChCfg;
  const tiers = kind === 'levels' && d.kind === 'levels' ? (d.config as KindConfig['levels']).levels : null;
  const selectedTier = levelSample === null || !tiers ? null : Math.min(levelSample, tiers.length - 1);
  const spinStart = kind === 'spin' && welcomeStampAllowed('spin', d.config, settings?.join_page.welcomeStamp ?? false) ? 1 : 0;
  const previewBalance = kind === 'spin' && step === 'review' && practice == null ? spinStart : step === 'levels' && selectedTier !== null ? tiers?.[selectedTier]?.after ?? null : step === 'gift' && gift ? gift.at : isCh && (step === 'link' || step === 'layout') && showFinalDay ? ch.days : kind === 'points' && (step === 'points-welcome' || (step === 'review' && practice == null)) ? (d.config as KindConfig['points']).welcomePoints : (kind === 'levels' || kind === 'prepaid' || kind === 'visit_pack') && step === 'review' && practice == null ? 0 : practice;
  const done = isCh ? previewBalance ?? sampleDone(ch.days) : undefined;
  const shop = d.shopName || rev.shopName;
  const next = idx < steps.length - 1 ? steps[idx + 1]! : null;
  const goNext = () => {
    if (!next) return;
    if (kind === 'points' && (step === 'earn' || step === 'rewards' || step === 'points-welcome')) {
      const result = parseKindConfig('points', d.config);
      const invalid = !result.ok && result.errors.find(({field}) =>
        step === 'earn' ? /^config\.(pointsPerEuro|pointsPerVisit)$/.test(field) :
          step === 'rewards' ? field.startsWith('config.rewards') : field === 'config.welcomePoints');
      if (invalid) {
        const message = step === 'rewards' ? 'Give each reward a name and a whole points cost from 1 to 100,000.' :
          step === 'points-welcome' ? 'Enter a whole number from 0 to 100.' : invalid.field.endsWith('pointsPerVisit') ?
            'Enter a whole number from 1 to 50 points per visit.' : 'Enter a whole number from 1 to 20 points per unit spent.';
        saver.setStatus({ text: message, error: true });
        return;
      }
    }
    if (kind === 'spin' && step === 'prizes') {
      const result = parseKindConfig('spin', d.config);
      if (!result.ok && result.errors.some(({ field }) => field.startsWith('config.prizes'))) {
        saver.setStatus({ text: 'Name every prize and choose a frequency before continuing.', error: true });
        return;
      }
    }
    if (kind === 'levels' && step === 'levels' && !parseKindConfig('levels', d.config).ok) {
      saver.setStatus({ text: LEVELS_VALIDATION, error: true });
      return;
    }
    if (kind === 'prepaid' && (step === 'topups' || step === 'bonus')) {
      const result = parseKindConfig('prepaid', d.config);
      const error = result.ok ? undefined : result.errors.find(({ field }) => field.split('.')[1] === (step === 'topups' ? 'amountsCents' : 'bonusPercent'));
      if (error) {
        saver.setStatus({ text: step === 'bonus' ? 'Choose 0% to 30%, in steps of 5%.' : error.message, error: true });
        return;
      }
    }
    if (kind === 'membership' && (step === 'visits' || step === 'price')) {
      const result = parseKindConfig('membership', d.config);
      const invalid = !result.ok && result.errors.find(({field}) => step === 'visits' ? /^config\.(planName|visits)$/.test(field) : field === 'config.priceCents');
      if (invalid) {
        const field = invalid.field === 'config.visits' ? 'visits' : step === 'visits' ? 'planName' : 'priceCents';
        saver.setStatus({ text: membershipSetupError(field), error: true });
        return;
      }
    }
    if (kind === 'visit_pack' && (step === 'pack' || step === 'price' || step === 'days')) {
      const result = parseKindConfig('visit_pack', d.config);
      const invalid = !result.ok && result.errors.find(({field}) => step === 'pack' ? /^config\.(packName|visits)$/.test(field) : field === (step === 'days' ? 'config.validDays' : 'config.priceCents'));
      if (invalid) {
        saver.setStatus({ text: visitPackSetupError(invalid.field.split('.')[1] ?? '') ?? invalid.message, error: true });
        return;
      }
    }
    if (kind === 'coupon' && (step === 'offer' || step === 'days' || step === 'print')) {
      const field = step === 'print' ? 'smallPrint' : step;
      const result = parseKindConfig('coupon', d.config);
      if (!result.ok && result.errors.some(e => e.field === `config.${field}`)) {
        saver.setStatus({ text: couponSetupError(field)!, error: true });
        return;
      }
    }
    go(next);
  };
  const prev = idx > 0 ? steps[idx - 1]! : null;
  const label = (s: SetupStep) => (s === 'review' ? 'Review' : PART_LABEL[s]);
  const accent = d.design.stampColor;
  const showWheel = kind === 'spin' && step === 'prizes' && !walletOnPrizes;
  const prizes = showWheel ? (d.config as KindConfig['spin']).prizes : [];

  return (
    <div className="hp-setup" data-hp-id={UI.setup.page} data-kind={kind} data-step={step} style={{ ['--setup-accent' as string]: accent, ['--setup-ink' as string]: inkOn(accent) }}>
      <aside id="card-setup-live-preview" className="hp-setup-preview" aria-label="Live preview" data-hp-id={UI.setup.preview.panel}>
        <div className="hp-setup-bar">
          <A className="k-roundbtn" href="/app/card/design/kind" aria-label="Back to the kinds of card" data-hp-id={UI.setup.preview.back}>
            <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true"><path d="m15 6-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </A>
          <span className="hp-setup-toggle" role="group" aria-label="Show it in">
            {kind === 'spin' && step === 'prizes' && <button type="button" aria-pressed={showWheel} onClick={() => setWalletOnPrizes(false)}>Wheel</button>}
            <button type="button" aria-pressed={!showWheel && wallet === 'apple'} onClick={() => { setWallet('apple'); setWalletOnPrizes(true); }} data-hp-id={UI.setup.preview.apple} aria-label="Apple Wallet">Apple</button>
            <button type="button" aria-pressed={!showWheel && wallet === 'google'} onClick={() => { setWallet('google'); setWalletOnPrizes(true); }} data-hp-id={UI.setup.preview.google} aria-label="Google Wallet">Google</button>
          </span>
        </div>
        <div className="hp-setup-card" aria-live="polite">
          {showWheel ? <SetupPrizeWheel prizes={prizes} /> : kind === 'stamps' ? <div className="hp-desk hp-setup-stamp-scope">
            <div className="studio-workspace studio-editorial-page">
              <StudioFrame platform={wallet} kind="stamps" design={d.design} shopName={shop}
                title={protoPassTitle(rev.shopName, 'stamps', shop)} inStudio reward={c.reward}
                rule={`One stamp per paid visit. Collect ${c.stamps} stamps for ${c.reward}.`} logoUrl={d.logoUrl}
                n={Math.min(c.stamps, previewBalance ?? Math.min(3, c.stamps - 1))} count={c.stamps} previewGift={gift}
                member={CARD_SAMPLE_MEMBER} code={CARD_SAMPLE_CODE} onSlot={(n) => setPractice(n)} />
            </div>
          </div> : <ProgrammeScope kind={kind} variant="setup">
            <ProgrammeFrame kind={kind} config={d.config} design={d.design} shopName={shop} logoUrl={d.logoUrl} member={CARD_SAMPLE_MEMBER} platform={wallet} mode="setup" editor practice={previewBalance} practiceDay={practiceDay} membershipPractice={kind === 'membership' && step === 'review' ? membershipPractice ?? { cycle: 0, remaining: c.visits } : null} showStampMark={step === 'stamp'} />
          </ProgrammeScope>}
        </div>
        <p className="hp-setup-note">{showWheel ? 'Chances update as you edit. This is a sample, not a spin.' : isCh ? `Sample customer · day ${done} of ${ch.days}` : 'Sample customer · QR is not scannable.'}</p>
        <p className="hp-setup-note hp-setup-draft">{dirty ? 'Unpublished draft' : 'Saved settings'}</p>
      </aside>

      <section className="hp-setup-main" aria-labelledby="part-h">
        <div className="hp-setup-panel" data-hp-id={UI.setup.step.panel}>
          <p className="hp-setup-label">{KIND_META[kind].name}</p>
          {!COUNTER_READY_KINDS.includes(kind) && <p className="hp-setup-preview-only">Design only · This card type is not enabled at the counter.</p>}
          <p className="hp-setup-kicker" data-hp-id={UI.setup.step.kicker}>Step {idx + 1} of {steps.length}</p>
          <ol className="hp-setup-pips" aria-hidden="true" data-hp-id={UI.setup.step.progress}>
            {steps.map((s, i) => <li key={s} data-on={i <= idx} />)}
          </ol>
          <form className="hp-setup-form k-part" noValidate onSubmit={(e) => { e.preventDefault(); goNext(); }}>
            {step === 'review' ? (
              <Review kind={kind} d={d} steps={steps} go={go} shop={shop} tz={tz} headingRef={heading} />
            ) : isCh && isChallengePart(step) ? (
              <ChallengePart step={step} c={ch} d={d} cfg={cfg} headingRef={heading} done={done!} quiet={settings?.messaging ?? null} tz={tz} finalDay={showFinalDay} onFinalDay={setShowFinalDay} />
            ) : (
              <PartEditor part={step as PartId} d={d} set={set} headingRef={heading} tid={tid} wheelInPreview={kind === 'spin'}
                artwork={step === 'background' && <LiveCardArtwork kind={d.kind} config={d.config} design={d.design} shopName={shop} logoUrl={d.logoUrl}
                  platform={wallet} mode="setup" practice={practice} stampCount={c.stamps ?? 1}
                  stampBalance={Math.min(c.stamps ?? 1, practice ?? Math.min(3, (c.stamps ?? 1) - 1))} />} />
            )}
            {step === 'levels' && tiers && <div className="hp-level-preview-choice">
              <p>Preview a level</p>
              <Options label="Preview a level" value={selectedTier === null ? 'sample' : String(selectedTier)}
              options={[['sample', 'Sample visits'], ...tiers.map((tier, i): [string, string] => [String(i), tier.name.trim() || `Level ${i + 1}`])]}
              onChange={(value) => setLevelSample(value === 'sample' ? null : Number(value))} />
            </div>}
          </form>
          {step === 'review' && publishedKind !== kind && <p className="k-help">Saving replaces this shop’s card setup. Your join link stays the same.</p>}
          {step === 'review' && <Practice kind={kind} d={d} tz={tz} spinStart={spinStart} onShow={setPractice} onDay={setPracticeDay} onMembership={setMembershipPractice} />}
          <div className="hp-setup-actions">
            {prev ? (
              <button type="button" className="k-btn" onClick={() => go(prev)} data-hp-id={UI.setup.step.back}>← Back</button>
            ) : (
              <A className="k-btn" href="/app/card/design/kind" data-hp-id={UI.setup.step.back}>← Kinds of card</A>
            )}
            <span className="hp-setup-actions-end" data-hp-id={UI.setup.step.end}>
              <button type="button" className="editor-action hp-setup-done" aria-label={dirty ? (COUNTER_READY_KINDS.includes(kind) ? 'Done: publish these settings and finish' : 'Done: save design and finish') : 'Done: finish'} disabled={saver.busy} onClick={doDone} data-hp-id={UI.setup.step.done}>Done</button>
              {next ? (
                <button type="button" className="editor-action editor-action--publish" aria-label={`Next: ${label(next)}`} onClick={goNext} data-hp-id={UI.setup.step.next}>Next: {label(next)} →</button>
              ) : (
                <button type="button" className="editor-action editor-action--publish" disabled={!dirty || saver.busy} onClick={doPublish} data-hp-id={UI.setup.review.publish}>{dirty ? (COUNTER_READY_KINDS.includes(kind) ? 'Publish changes' : 'Save design') : (COUNTER_READY_KINDS.includes(kind) ? 'Published' : 'Saved')}</button>
              )}
            </span>
          </div>
          {confirm.node}
          {dirty && <p className="k-help hp-setup-done-hint">Done publishes these changes. Leaving another way keeps them as an unpublished draft.</p>}
          {saver.status && <p role={saver.status.error ? 'alert' : 'status'} className={saver.status.error ? 'k-err hp-setup-done-error' : 'k-help'} data-hp-id={UI.setup.step.error}>{saver.status.text}</p>}
        </div>
      </section>
    </div>
  );
}

function membershipSetupError(field: 'planName' | 'priceCents' | 'visits') {
  if (field === 'visits') return 'Enter a whole number from 1 to 30 visits.';
  return field === 'planName' ? 'Enter a plan name without angle brackets.' : 'Enter a price from 1 to 10,000, with no more than two decimal places.';
}
function visitPackSetupError(field: string) {
  if (field === 'packName') return 'Enter a pack name without angle brackets.';
  if (field === 'visits') return 'Enter a whole number from 2 to 20 visits.';
  if (field === 'validDays') return 'Enter a whole number from 7 to 730 days.';
  if (field === 'priceCents') return membershipSetupError('priceCents');
  return null;
}
function couponSetupError(field: string) {
  if (field === 'offer') return 'Enter an offer without angle brackets, up to 60 characters.';
  if (field === 'days') return 'Enter a whole number from 1 to 730 days, or choose No end date.';
  if (field === 'smallPrint') return 'Use up to 150 characters without angle brackets.';
  return null;
}
const LINK_OK = /^https:\/\/[^\s/]+\.[^\s]+$/;
const CH_PARTS = ['length', 'link', 'timer', 'rest', 'closed', 'reminder', 'layout', 'reward'] as const;
type ChPart = (typeof CH_PARTS)[number];
const isChallengePart = (s: string): s is ChPart => (CH_PARTS as readonly string[]).includes(s);

function H({ children, sub, headingRef }: { children: ReactNode; sub?: ReactNode; headingRef: React.RefObject<HTMLHeadingElement | null> }) {
  return (
    <>
      <h1 id="part-h" ref={headingRef} tabIndex={-1}>{children}</h1>
      {sub && <p className="k-part-sub">{sub}</p>}
    </>
  );
}
function Chips<T extends string | number>({ step, label, value, options, onPick, disabled }: { step: string; label: string; value: T | null; options: [T, string][]; onPick: (v: T) => void; disabled?: (v: T) => boolean }) {
  return (
    <span className="hp-setup-chips" role="group" aria-label={label}>
      {options.map(([v, l], i) => (
        <button key={String(v)} type="button" aria-pressed={v === value} disabled={disabled?.(v)} onClick={() => onPick(v)} data-hp-id={ctl(step, `chip-${i + 1}`)}>{l}</button>
      ))}
    </span>
  );
}
/** P10: the Challenge questions (our own words). */
function ChallengePart({ step, c, d, cfg, headingRef, done, quiet, tz, finalDay, onFinalDay }: { step: ChPart; c: ChCfg; d: CardDraft; cfg: (fn: (c: any) => void) => void; headingRef: React.RefObject<HTMLHeadingElement | null>; done: number; quiet: { quietFrom: number; quietUntil: number } | null; tz: string; finalDay: boolean; onFinalDay: (value: boolean) => void }) {
  const place = placeById(d.placeType);
  switch (step) {
    case 'length': {
      const toGo = c.days - Math.min(done, c.days);
      return (
        <>
          <H headingRef={headingRef} sub="The first qualifying check-in starts Day 1. Keep the streak through the last day to earn the reward. An active challenge keeps its original length.">How many days in a row?</H>
          <output className="k-readout" data-testid="challenge-length-value" aria-live="polite">{c.days}{' '}<small>days</small></output>
          <Slider id={ctl(step, 'range')} valueText={plural(c.days, 'day')} label="Days in the challenge" min={CHALLENGE.days.min} max={CHALLENGE.days.max} value={c.days} ticks={CHALLENGE.days.ticks} onChange={(n) => cfg((x) => { x.days = n; if (x.restTotal >= n) x.restTotal = Math.min(CHALLENGE.restTotal.max, n - 1); })} />
          <p className="hp-setup-live" data-hp-id={ctl(step, 'live')}>On the sample card: Day {Math.min(done, c.days)} / {plural(toGo, 'day')} to go</p>
          <p className="k-help">Closed days and rest days still count. Day {c.days} falls {c.days - 1} days after that first check-in.</p>
        </>
      );
    }
    case 'reward': {
      const picks = place.rewards.map((r) => [r, r] as [string, string]);
      return (
        <>
          <H headingRef={headingRef} sub={`What they earn for ${c.days} days in a row.`}>What do they get on the last day?</H>
          <Chips step={step} label="Reward" value={place.rewards.includes(c.reward) ? c.reward : null} options={picks} onPick={(v) => cfg((x) => (x.reward = v))} />
          <label className="k-field"><span>Or write your own</span>
            <input className="k-input" maxLength={CHALLENGE.rewardMax} placeholder="Your own reward" value={place.rewards.includes(c.reward) ? '' : c.reward} onChange={(e) => cfg((x) => (x.reward = e.target.value || place.rewards[0]))} data-hp-id={ctl(step, 'own')} />
          </label>
        </>
      );
    }
    case 'link': {
      const l = c.lastDayLink ?? { label: '', url: '' };
      const setL = (k: 'label' | 'url', v: string) => cfg((x) => { const n = { ...(x.lastDayLink ?? { label: '', url: '' }), [k]: v }; x.lastDayLink = n.label || n.url ? n : null; });
      const urlBad = !!l.url && !LINK_OK.test(l.url);
      return (
        <>
          <H headingRef={headingRef} sub="Optional. This appears on the customer’s web card when the final day counts, and stays after the reward is collected. Native Wallet passes don’t show this link yet.">A link for the last day?</H>
          <label className="k-field"><span>What it is called</span>
            <input className="k-input" maxLength={CHALLENGE.linkLabelMax} placeholder="Book your next visit" value={l.label} onChange={(e) => setL('label', e.target.value)} data-hp-id={ctl(step, 'label')} />
            <small className="k-help">{CHALLENGE.linkLabelMax - l.label.length} letters left.</small>
          </label>
          <label className="k-field"><span>The link</span>
            <input className="k-input" type="url" inputMode="url" placeholder="https://" value={l.url} onChange={(e) => setL('url', e.target.value.trim())} data-hp-id={ctl(step, 'url')} />
            {urlBad && <small className="k-err">Use a full link that starts with https://</small>}
          </label>
          <p className="k-help">Leave both empty for no link. Pick a page that opens on a phone without signing in.</p>
          <Chips step="link-preview" label="Challenge preview day" value={finalDay ? 'last' : 'sample'} options={[['sample', 'In progress'], ['last', 'Final day']]} onPick={(value) => onFinalDay(value === 'last')} />
          {l.label.trim() && l.url && !urlBad && <p className="hp-setup-live" data-testid="challenge-link-preview">On day {c.days}, once the final check-in counts: <strong>{l.label}</strong> appears on the customer’s card.</p>}
        </>
      );
    }
    case 'timer':
      return (
        <>
          <H headingRef={headingRef} sub="The wait starts at the counter scan. It delays credit, but it does not verify how long someone stays.">When does a day count?</H>
          <Chips step={step} label="When a day counts" value={c.countAfterMinutes} options={CHALLENGE.delays.map((n) => [n, delayLabel(n)] as [number, string])} onPick={(v) => cfg((x) => (x.countAfterMinutes = v))} />
          <p className="hp-setup-live" data-hp-id={ctl(step, 'live')}>A 6:05 am scan counts at {sampleCountsAt(c.countAfterMinutes)}. The card shows when it counts. A lock-screen alert is not guaranteed.</p>
        </>
      );
    case 'rest':
      return (
        <>
          <H headingRef={headingRef} sub="A missed day turns into a rest day by itself and the streak carries on. When the rest days run out, a missed day ends it.">How many rest days?</H>
          <span className="k-field"><span>Each week</span>
            <Chips step={step} label="Rest days each week" value={c.restPerWeek} options={CHALLENGE.restPerWeek.map((n) => [n, n === 1 ? 'One a week' : 'Two a week'] as [number, string])} onPick={(v) => cfg((x) => (x.restPerWeek = v))} />
          </span>
          <span className="k-field hp-setup-rest-total"><span>In the whole challenge</span>
            <output className="k-readout" data-testid="challenge-rest-value" aria-live="polite">{c.restTotal}{' '}<small>{c.restTotal === 1 ? 'rest day' : 'rest days'}</small></output>
            <Slider id={ctl(step, 'range')} valueText={plural(c.restTotal, 'rest day')} ticks={[CHALLENGE.restTotal.min, Math.min(CHALLENGE.restTotal.max, c.days - 1)]} label="Rest days in the whole challenge" min={CHALLENGE.restTotal.min} max={Math.min(CHALLENGE.restTotal.max, c.days - 1)} value={c.restTotal} onChange={(n) => cfg((x) => (x.restTotal = n))} />
          </span>
          <p className="k-help">The weekly allowance starts again every seven days from their first check-in.</p>
        </>
      );
    case 'closed': {
      const open = 7 - c.closedWeekdays.length;
      return (
        <>
          <H headingRef={headingRef} sub="Closed days never break a streak, and nobody can check in on them.">Which days are you closed?</H>
          <span className="hp-setup-days" role="group" aria-label="Closed days">
            {WEEKDAYS.map((w, i) => {
              const on = c.closedWeekdays.includes(i);
              return (
                <button key={w} type="button" aria-pressed={on} aria-label={`Closed on ${w}`} disabled={!on && open <= 1} onClick={() => cfg((x) => { x.closedWeekdays = on ? x.closedWeekdays.filter((n: number) => n !== i) : [...x.closedWeekdays, i].sort((a: number, b: number) => a - b); })} data-hp-id={ctl(step, `day-${i + 1}`)}>{w.slice(0, 3)}</button>
              );
            })}
          </span>
          <p className="hp-setup-live" aria-live="polite" data-hp-id={ctl(step, 'summary')}>{closedSummary(c.closedWeekdays)}</p>
        </>
      );
    }
    case 'reminder': {
      const hours = Array.from({ length: CHALLENGE.reminder.max - CHALLENGE.reminder.min + 1 }, (_, i) => CHALLENGE.reminder.min + i);
      const q = quiet ?? { quietFrom: 0, quietUntil: 0 };
      const opts: [number | 'off', string][] = [...hours.map((h) => [h, hourLabel(h)] as [number, string]), ['off', 'No reminder']];
      return (
        <>
          <H headingRef={headingRef} sub="It goes only to someone whose streak would end tonight, at most once a day. Your quiet hours and weekly limit in Messages still apply.">An evening reminder?</H>
          <Chips step={step} label="Evening reminder" value={c.reminderHour ?? 'off'} options={opts} disabled={(v) => v !== 'off' && hourInQuiet(v, q)} onPick={(v) => cfg((x) => (x.reminderHour = v === 'off' ? null : v))} />
          {hours.some((h) => hourInQuiet(h, q)) && <p className="k-help">Times inside your quiet hours ({hourLabel(q.quietFrom)} to {hourLabel(q.quietUntil)}) are greyed out. <A className="k-link" href="/app/messages">Change them in Messages</A>.</p>}
          {c.reminderHour != null && <p className="hp-setup-live" data-hp-id={ctl(step, 'live')}>The lock screen says: “{streakReminder(Math.max(1, done - 1))}” <small>({clockIn(tz, Date.now())} now in your shop)</small></p>}
          <p className="k-help">Practice runs never send anything.</p>
        </>
      );
    }
    case 'layout':
      return (
        <>
          <H headingRef={headingRef} sub="Each layout shows the same progress. Compare the card in progress and when the reward is ready.">How are the days drawn?</H>
          <Chips step="layout-preview" label="Challenge preview day" value={finalDay ? 'last' : 'sample'} options={[['sample', 'In progress'], ['last', 'Final day']]} onPick={(value) => onFinalDay(value === 'last')} />
          <span className="hp-setup-layouts" role="group" aria-label="Day layout">
            {CHALLENGE.layouts.map((l, i) => {
              const { artwork } = programmePhone({ kind: 'challenge', config: { ...c, layout: l }, design: d.design,
                shopName: d.shopName, logoUrl: d.logoUrl, member: '', platform: 'apple', mode: 'setup', practice: done });
              return (
                <button key={l} type="button" aria-label={LAYOUT_LABEL[l]} aria-describedby={ctl(step, `layout-${l}-details`)} aria-pressed={c.layout === l} onClick={() => cfg((x) => (x.layout = l))} data-hp-id={ctl(step, `layout-${i + 1}`)}>
                  {/* The same escaped artwork that renders in the Wallet preview. */}
                  <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: artwork }} />
                  <span className="hp-layout-caption"><strong>{LAYOUT_LABEL[l]}</strong>
                    <small id={ctl(step, `layout-${l}-details`)}>{LAYOUT_NOTES[l]}</small></span>
                </button>
              );
            })}
          </span>
        </>
      );
  }
}

function Review({ kind, d, steps, go, shop, tz, headingRef }: { kind: ProgramKind; d: CardDraft; steps: SetupStep[]; go: (s: SetupStep) => void; shop: string; tz: string; headingRef: React.RefObject<HTMLHeadingElement | null> }) {
  const { code: currency } = useCurrency();
  const date = kind === 'coupon' ? couponWindow((d.config as KindConfig['coupon']).days, sampleCouponIssueDay(tz))
    : kind === 'visit_pack' ? couponWindow((d.config as KindConfig['visit_pack']).validDays, sampleCouponIssueDay(tz)) : null;
  return (
    <>
      <H headingRef={headingRef} sub={COUNTER_READY_KINDS.includes(kind) ? "Check each setting, then publish. Nothing changes on anyone's card until you do." : "Check each setting, then save the design. This does not enable checkout."}>Review your card</H>
      <dl className="hp-setup-review" data-hp-id={UI.setup.review.list}>
        <dt>{PART_LABEL.kind}</dt><dd>{KIND_META[kind].name}</dd><dd />
        {steps.filter((s): s is Exclude<SetupStep, 'review'> => s !== 'review').map((s) => (
          <ReviewRow key={s} label={PART_LABEL[s]} value={['colours', 'background', 'stamp'].includes(s) ? 'As in the preview' :
            partValue(s, kind, d.config, { name: shop, currency }) + (s === 'days' && date ? ` · Sample valid until ${date.label}` : '')} onChange={() => go(s)} id={`${UI.setup.review.change}-${s}`} />
        ))}
      </dl>
    </>
  );
}
function ReviewRow({ label, value, onChange, id }: { label: string; value: string; onChange: () => void; id: string }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{value}</dd>
      <dd><button type="button" className="k-link" aria-label={`Change ${label.toLowerCase()}`} onClick={onChange} data-hp-id={id}>Change</button></dd>
    </>
  );
}

// ------------------------------------------------------------------------------------------------ P13 practice

interface Act { label: string; key?: string; run: () => void; disabled?: boolean }
/**
 * Practice on a sample customer. Design-only cards illustrate the proposed rules. Nothing is stored, nothing is
 * sent and no real card changes. Challenge moves a practice clock forward to show waits, rest days and broken streaks.
 */
function Practice({ kind, d, tz, spinStart, onShow, onDay, onMembership }: { kind: ProgramKind; d: CardDraft; tz: string; spinStart: number; onShow: (n: number | null) => void; onDay: (day: number) => void; onMembership: (state: MembershipPracticeState | null) => void }) {
  const [now, setNow] = useState(() => Date.now());
  const [packDay, setPackDay] = useState(0);
  const [lastPointsVisit, setLastPointsVisit] = useState(() => sampleCouponIssueDay(tz));
  const [pointsDay, setPointsDay] = useState(lastPointsVisit);
  const [membership, setMembership] = useState<MembershipPracticeState | null>(null);
  const [run, setRun] = useState<ChallengeRun | null>(null);
  const startingBalance = kind === 'points' ? (d.config as KindConfig['points']).welcomePoints : spinStart;
  const [n, setN] = useState(startingBalance);
  const [msg, setMsg] = useState('Try the buttons. Nothing is saved or sent.');
  const c = d.config as any;
  const { code: currency } = useCurrency();
  const formatCredit = (n: number) => new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(n / 100);
  useEffect(() => () => onShow(null), [onShow]);
  const show = (v: number | null) => onShow(v);
  let acts: Act[] = [];
  let line = '';
  if (kind === 'challenge') {
    const cfg = c as ChCfg;
    const v = viewOf(run, cfg, now, tz);
    line = run ? `Day ${v.day} of ${v.days} · ${v.done} covered · ${v.restLeft} rest ${v.restLeft === 1 ? 'day' : 'days'} left · ${peopleDayIn(tz, now)}` : `No challenge yet · ${peopleDayIn(tz, now)}`;
    const apply = (r: ChallengeRun | null, t: number, text: string) => { setRun(r); setNow(t); setMsg(text); show(r ? viewOf(r, cfg, t, tz).done : 0); };
    acts = [
      { label: 'Check in', run: () => { const r = checkIn(run, cfg, now, tz); const t = { started: 'A new challenge starts today.', counted: 'Today counts.', pending: `Checked in. Today counts at ${r.run?.countsAt ? clockIn(tz, r.run.countsAt) : ''}.`, already: 'Already checked in today.', closed: 'The shop is closed today. No check-in needed.', ready: 'All days done. Give the reward.' }[r.outcome]; apply(r.run, now, r.restarted ? `The last streak had ended. ${t}` : t); } },
      { label: 'Wait until it counts', disabled: !run?.countsAt || now >= run.countsAt, run: () => apply(run, Math.max(now, run!.countsAt ?? now), 'The wait is over, so today counts.') },
      { label: 'Move a day forward', run: () => { const t = now + DAY; const after = viewOf(run, cfg, t, tz); apply(run, t, after.status === 'broken' ? 'A day was missed with no rest day left, so the streak ended.' : after.endsTonight ? 'A new day. Miss this one and the streak ends.' : 'A new day.'); } },
      { label: 'Give the reward', disabled: v.status !== 'ready', run: () => { const k = claim(run, now); apply(k.run, now, k.ok ? 'Reward given. The next check-in starts a new challenge.' : 'Not yet.'); } },
    ];
  } else {
    const ready = (t: number) => n >= t;
    const pick = <T,>(arr: T[]) => arr;
    switch (kind) {
      case 'stamps':
        line = n + ' of ' + c.stamps + ' stamps';
        acts = [{ label: 'Add a stamp', disabled: ready(c.stamps), run: () => { const next = n + 1; setN(next); show(next); setMsg(next >= c.stamps ? 'Reward ready: ' + c.reward : c.stamps - next + ' to go.'); } },
          { label: 'Give the reward', disabled: !ready(c.stamps), run: () => { setN(0); show(0); setMsg('Reward given. The card starts again.'); } }];
        break;
      case 'spin': {
        const ch = prizeChances(c.prizes);
        acts = pick([{ label: 'Add a stamp', disabled: ready(c.stamps), run: () => { setN(n + 1); show(n + 1); setMsg(n + 1 >= c.stamps ? 'Full card: they can spin.' : `${c.stamps - n - 1} to go.`); } },
          { label: 'Spin the wheel', disabled: !ready(c.stamps), run: () => { const w = c.prizes.map((p: { odds: keyof typeof ODDS_WEIGHT }) => ODDS_WEIGHT[p.odds]); let r = (crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32) * w.reduce((a: number, b: number) => a + b, 0); const i = w.findIndex((x: number) => (r -= x) < 0); setN(0); show(0); setMsg(`They won ${c.prizes[Math.max(0, i)].title} (${ch[Math.max(0, i)]}% chance). The card starts again.`); } }]);
        line = `${n} of ${c.stamps} stamps`;
        break;
      }
      case 'points': {
        const valid = parseKindConfig('points', d.config);
        if (!valid.ok) { line = 'Finish the points rules before practising.'; break; }
        const points = valid.value as KindConfig['points'];
        const spend = points.earnBy === 'spend';
        const per = spend ? points.pointsPerEuro * 10 : points.pointsPerVisit;
        const expires = pointsLapseDay(lastPointsVisit, points.expiryMonths);
        const ended = expires !== null && pointsDay >= expires;
        acts = [{ label: spend ? `Add a sample purchase of ${formatCredit(1000)}` : 'Add a visit', run: () => {
            setLastPointsVisit(pointsDay); setN(n + per); show(n + per); setMsg(`+${per} sample points.`);
          } },
          ...points.rewards.map((r, i) => ({
            label: `Use ${r.title}`, key: `points-reward-${i}`, disabled: n < r.points,
            run: () => { setN(n - r.points); show(n - r.points); setMsg(`${r.title} used for ${r.points} sample points.`); },
          }))];
        if (expires !== null) acts.push(
          { label: 'Jump to last valid day', disabled: pointsDay >= expires - 1, run: () => { setPointsDay(expires - 1); setMsg('Sample points are still usable today.'); } },
          { label: 'Jump to expiry', disabled: ended, run: () => { setPointsDay(expires); setN(0); show(0); setMsg('Unused sample points expired. No real balance changed.'); } },
        );
        line = `${n} points · ${ended ? 'Expired' : expires === null ? 'No expiry' : `Sample date ${peopleDay(isoDay(pointsDay))} · Expires ${peopleDay(isoDay(expires))}`}`;
        break;
      }
      case 'levels': {
        const lv = [...c.levels].reverse().find((l: { after: number }) => n >= l.after) ?? c.levels[0];
        acts = [{ label: 'Add a visit', run: () => { setN(n + 1); show(n + 1); setMsg('One more sample visit.'); } }];
        line = `${plural(n, 'visit')} · level ${lv.name}`;
        break;
      }
      case 'prepaid': {
        acts = [...new Set(c.amountsCents as number[])].filter(amount => amount >= 100).map(amount => ({
          label: `Sample top-up ${formatCredit(amount)}`,
          run: () => { const extra = prepaidBonusCents(amount, c.bonusPercent); const total = n + amount + extra; setN(total); show(total); setMsg(`Sample top-up: ${formatCredit(amount)} paid plus ${formatCredit(extra)} extra.`); },
        }));
        acts.push({ label: `Sample spend ${formatCredit(500)}`, disabled: n < 500, run: () => { setN(n - 500); show(n - 500); setMsg(`${formatCredit(500)} removed from the sample balance.`); } });
        line = `Sample balance ${formatCredit(n)}`;
        break;
      }
      case 'membership': {
        const state = membership ?? { cycle: 0, remaining: c.visits };
        const valid = parseKindConfig('membership', d.config).ok;
        const update = (next: MembershipPracticeState, text: string) => {
          setMembership(next); onMembership(next); setMsg(text);
        };
        const renew = (early: boolean) => {
          const carry = early ? state.remaining : 0;
          update({ cycle: state.cycle + 1, remaining: c.visits + carry },
            early ? `${plural(carry, 'unused visit')} carried over. ${plural(c.visits + carry, 'visit')} now available.`
              : `A new sample ${c.period}: ${plural(c.visits, 'visit')}. Previous visits did not carry over.`);
        };
        acts = [
          { label: 'Use a visit', disabled: !valid || state.remaining <= 0, run: () => update({ ...state, remaining: state.remaining - 1 }, state.remaining === 1 ? 'No visits left until renewal.' : 'One sample visit used.') },
          { label: 'Renew early', disabled: !valid || state.remaining <= 0, run: () => renew(true) },
          { label: `Next ${c.period}`, disabled: !valid, run: () => renew(false) },
        ];
        line = valid ? `${plural(state.remaining, 'visit')} left · Renews ${membershipRenewal(sampleCouponIssueDay(tz), c.period, state.cycle).label}` : 'Finish the membership details before practising.';
        break;
      }
      case 'visit_pack': {
        const issueDay = sampleCouponIssueDay(tz);
        const window = couponWindow(c.validDays, issueDay);
        const expires = window == null ? null : window.expiresDay - issueDay;
        const ended = expires !== null && packDay >= expires;
        const valid = parseKindConfig('visit_pack', d.config).ok;
        const move = (day: number) => { setPackDay(day); onDay(day); setMsg(day === expires ? 'The sample pack has expired.' : 'Last valid sample day.'); };
        acts = [{ label: 'Use a visit', disabled: !valid || ended || n >= c.visits, run: () => { setN(n + 1); show(n + 1); setMsg(n + 1 >= c.visits ? 'The sample pack is used up.' : 'One sample visit used.'); } }];
        if (valid && expires !== null) acts.push(
          { label: 'Jump to last valid day', disabled: packDay >= expires - 1, run: () => move(expires - 1) },
          { label: 'Jump to expiry', disabled: ended, run: () => move(expires) },
        );
        line = !valid ? 'Finish the pack details before practising.' : `Sample date ${peopleDay(isoDay(issueDay + packDay))} · ${ended ? 'Expired' : plural(c.visits - n, 'visit') + ' left'}`;
        break;
      }
      case 'coupon': {
        const issueDay = sampleCouponIssueDay(tz);
        const window = couponWindow(c.days, issueDay);
        const expires = window == null ? null : window.expiresDay - issueDay;
        const ended = expires !== null && packDay >= expires;
        const valid = parseKindConfig('coupon', d.config).ok;
        const move = (day: number) => { setPackDay(day); onDay(day); setMsg(day === expires ? 'The sample coupon reached its expiry.' : 'Last valid sample day.'); };
        acts = [{ label: 'Use the coupon', disabled: !valid || n > 0 || ended, run: () => { setN(1); show(1); setMsg('Used. A sample coupon works once.'); } }];
        if (valid && expires !== null) acts.push(
          { label: 'Jump to last valid day', disabled: packDay >= expires - 1, run: () => move(expires - 1) },
          { label: 'Jump to expiry', disabled: ended, run: () => move(expires) },
        );
        line = !valid ? 'Finish the coupon details before practising.' : `Sample date ${peopleDay(isoDay(issueDay + packDay))} · ${n ? 'Used' : ended ? 'Expired' : 'Ready to use'}`;
        break;
      }
    }
  }
  const reset = () => { const today = sampleCouponIssueDay(tz); setPointsDay(today); setLastPointsVisit(today); setMembership(null); onMembership(null); setRun(null); setPackDay(0); onDay(0); setNow(Date.now()); setN(startingBalance); show(null); setMsg('Started again. Nothing is saved or sent.'); };
  return (
    <section className="hp-setup-practice" aria-labelledby="practice-h" data-hp-id={UI.setup.practice.panel}>
      <h2 id="practice-h">Practice</h2>
      <p className="k-help">{line}</p>
      <span className="hp-setup-chips">
        {acts.map((a, i) => <button key={a.key ?? a.label} type="button" disabled={a.disabled} onClick={a.run} data-hp-id={`${UI.setup.practice.action}-${i + 1}`}>{a.label}</button>)}
        <button type="button" onClick={reset} data-hp-id={`${UI.setup.practice.action}-${acts.length + 1}`}>Start over</button>
      </span>
      <p role="status" className="hp-setup-live" data-hp-id={UI.setup.practice.result}>{msg}</p>
    </section>
  );
}
