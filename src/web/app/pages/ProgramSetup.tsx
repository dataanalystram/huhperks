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
import { useShop, useShopZone } from '../shell';
import { Slider, useSaver, plural } from '../ui';
import { PartEditor, sampleName, useSampleMember } from './Card';
import { SetupPrizeWheel } from './SetupPrizeWheel';
import { StudioFrame } from '../desk/studio';
import { previewStampGift, protoPassTitle } from '../../../shared/proto-card';
import { LiveCardArtwork, ProgrammeFrame } from '../desk/ProgrammeFrame';
import { ProgrammeScope } from '../desk/ProgrammeScope';
import '../desk/proto.css';
import { CardScene } from '../../components/CardScene';
import { CARD_DESIGN_PATH, draftFrom, keepDraft, keptDraft, kindDefaults, publish, type CardDraft } from '../cardState';
import { KIND_META, LAYOUT_LABEL, PART_LABEL, delayLabel, partValue, placeById, setupStepFromUrl, setupSteps, type PartId, type SetupStep } from '../../../shared/card-model';
import { CHALLENGE, COUNTER_READY_KINDS, ODDS_WEIGHT, PROGRAM_KINDS, parseKindConfig, prizeChances, type KindConfig, type ProgramKind } from '../../../shared/schemas/programs';
import { inkOn } from '../../../shared/schemas/design';
import {
  WEEKDAYS, checkIn, claim, closedSummary, hourInQuiet, hourLabel, localDay, sampleCountsAt, sampleDone, streakReminder, viewOf, weekdayOf, clockIn, type ChallengeRun,
} from '../../../shared/challenge';
import { UI } from '../../../shared/ui-ids';
import './setup.css';
import { usePreviewPlatform } from '../previewPlatform';

type ChCfg = KindConfig['challenge'];
const DAY = 86400_000;
const ctl = (step: string, name: string) => `${UI.setup.control}-${step}-${name}`;

function startDraft(tid: string, base: CardDraft, kind: ProgramKind): CardDraft {
  const kept = keptDraft(tid);
  const d = kept && kept.shopName !== undefined ? kept : base;
  return d.kind === kind ? d : { ...d, kind, config: kindDefaults(kind, d.placeType, d) };
}

export default function ProgramSetupPage() {
  const { tid, program, setProgram, settings } = useShop();
  const rev = program!.revision!;
  const tz = useShopZone();
  const { path } = useLocation();
  const m = path.match(/^\/app\/card\/setup\/([a-z_]+)(?:\/([a-z]+|[0-9]+))?$/);
  const kind = (PROGRAM_KINDS as readonly string[]).includes(m?.[1] ?? '') ? (m![1] as ProgramKind) : 'challenge';
  const steps = setupSteps(kind);
  const step: SetupStep = setupStepFromUrl(kind, m?.[2]);
  const idx = steps.indexOf(step);
  const [d, setD] = useState<CardDraft>(() => startDraft(tid, draftFrom(rev), kind));
  const [wallet, setWallet] = usePreviewPlatform();
  const [walletOnPrizes, setWalletOnPrizes] = useState(false);
  const [practice, setPractice] = useState<number | null>(null);
  const saver = useSaver();
  const who = useSampleMember(tid);
  const heading = useRef<HTMLHeadingElement>(null);
  const saved = useMemo(() => JSON.stringify(draftFrom(rev)), [rev]);
  const dirty = JSON.stringify(d) !== saved;
  // Compare the kind at entry with the draft to explain a change of active card type.
  const [publishedKind] = useState<ProgramKind>(rev.kind);

  useEffect(() => { if (d.kind !== kind) setD((x) => ({ ...x, kind, config: kindDefaults(kind, x.placeType, x) })); }, [kind, d.kind]);
  useEffect(() => { keepDraft(tid, dirty ? d : null); }, [tid, d, dirty]);
  useEffect(() => { heading.current?.focus(); setPractice(null); setWalletOnPrizes(false); }, [step]);
  const urlStep = m?.[2];
  useEffect(() => {
    if (urlStep !== step) navigate(`/app/card/setup/${kind}/${step}`, { replace: true });
  }, [urlStep, kind, step]);

  const set = (fn: (x: CardDraft) => CardDraft) => { saver.setStatus(null); setD((x) => fn(structuredClone(x))); };
  const cfg = (fn: (c: any) => void) => set((x) => { fn(x.config as any); return x; });
  const go = (s: SetupStep) => navigate(`/app/card/setup/${kind}/${s}`);
  const validate = () => {
    if (program!.status === 'live' && !COUNTER_READY_KINDS.includes(kind)) {
      saver.setStatus({ text: 'This type is design-only. Your live card has not changed.', error: true });
      return false;
    }
    const result = parseKindConfig(d.kind, d.config);
    const err = result.ok ? null : result.errors[0];
    const validationSteps: Record<string, SetupStep> = {
      prizes: 'prizes', line: 'stamps', stamps: 'stamps', gift: 'gift', reward: 'reward',
      days: d.kind === 'challenge' ? 'length' : 'days', restTotal: 'rest', lastDayLink: 'link',
      levels: 'levels', rewards: 'rewards', earnBy: 'earn', amountsCents: 'topups', bonusPercent: 'bonus',
      planName: 'visits', priceCents: 'price', packName: 'pack', validDays: 'pack', offer: 'offer', smallPrint: 'print',
    };
    if (err) {
      const field = err.field.split('.')[1] ?? '';
      const dest = validationSteps[field];
      const message = field === 'prizes' ? 'Give every prize a name before continuing.' :
        field === 'levels' ? 'Give every level a name and set its visits higher than the previous level.' :
        field === 'rewards' ? 'Give each reward a name and a valid points cost.' : err.message;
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
  const doPublish = () => {
    if (!validate()) return;
    return saver.run(async () => {
      const p = await publish(tid, program!, d);
      setProgram(p);
      keepDraft(tid, null);
      setD(draftFrom(p.revision!));
    }, publishMessage);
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
    const ok = await saver.run(async () => {
      const p = await publish(tid, program!, d);
      setProgram(p);
      keepDraft(tid, null);
      setD(draftFrom(p.revision!));
    }, publishMessage);
    if (ok) navigate(CARD_DESIGN_PATH);
  };

  const c = d.config as any;
  const gift = kind === 'stamps' || kind === 'spin' ? previewStampGift(c.gift, c.stamps) : undefined;
  const previewBalance = step === 'gift' && gift ? gift.at : practice;
  const isCh = d.kind === 'challenge';
  const ch = d.config as ChCfg;
  const done = isCh ? practice ?? sampleDone(ch.days) : undefined;
  const shop = d.shopName || rev.shopName;
  const next = idx < steps.length - 1 ? steps[idx + 1]! : null;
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
                title={protoPassTitle(shop, 'stamps', d.design.cardName)} inStudio reward={c.reward}
                rule={`One stamp per paid visit. Collect ${c.stamps} stamps for ${c.reward}.`} logoUrl={d.logoUrl}
                n={Math.min(c.stamps, previewBalance ?? Math.min(3, c.stamps - 1))} count={c.stamps} previewGift={gift}
                member={who.name} code={who.code} onSlot={(n) => setPractice(n)} />
            </div>
          </div> : <ProgrammeScope kind={kind} variant="setup">
            <ProgrammeFrame kind={kind} config={d.config} design={d.design} shopName={shop} logoUrl={d.logoUrl} member={sampleName(who)} platform={wallet} mode="setup" editor practice={previewBalance} />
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
          <form className="hp-setup-form k-part" noValidate onSubmit={(e) => { e.preventDefault(); if (next) go(next); }}>
            {step === 'review' ? (
              <Review kind={kind} d={d} steps={steps} go={go} shop={shop} headingRef={heading} />
            ) : isCh && isChallengePart(step) ? (
              <ChallengePart step={step} c={ch} d={d} cfg={cfg} headingRef={heading} done={done!} quiet={settings?.messaging ?? null} tz={tz} />
            ) : (
              <PartEditor part={step as PartId} d={d} set={set} headingRef={heading} tid={tid} wheelInPreview={kind === 'spin'}
                artwork={step === 'background' && <LiveCardArtwork kind={d.kind} config={d.config} design={d.design} shopName={shop} logoUrl={d.logoUrl}
                  platform={wallet} mode="setup" practice={practice} stampCount={c.stamps ?? 1}
                  stampBalance={Math.min(c.stamps ?? 1, practice ?? Math.min(3, (c.stamps ?? 1) - 1))} />} />
            )}
          </form>
          {step === 'review' && publishedKind !== kind && <p className="k-help">Saving replaces this shop’s card setup. Your join link stays the same.</p>}
          {step === 'review' && <Practice kind={kind} d={d} tz={tz} onShow={setPractice} />}
          <div className="hp-setup-actions">
            {prev ? (
              <button type="button" className="k-btn" onClick={() => go(prev)} data-hp-id={UI.setup.step.back}>← Back</button>
            ) : (
              <A className="k-btn" href="/app/card/design/kind" data-hp-id={UI.setup.step.back}>← Kinds of card</A>
            )}
            <span className="hp-setup-actions-end" data-hp-id={UI.setup.step.end}>
              <button type="button" className="k-btn hp-setup-done" aria-label={dirty ? 'Done: publish these settings and finish' : 'Done: finish'} disabled={saver.busy} onClick={doDone} data-hp-id={UI.setup.step.done}>Done</button>
              {next ? (
                <button type="button" className="k-btn k-btn--lime" aria-label={`Next: ${label(next)}`} onClick={() => go(next)} data-hp-id={UI.setup.step.next}>Next: {label(next)} →</button>
              ) : (
                <button type="button" className="k-btn k-btn--lime" disabled={!dirty || saver.busy} onClick={doPublish} data-hp-id={UI.setup.review.publish}>{dirty ? (COUNTER_READY_KINDS.includes(kind) ? 'Publish changes' : 'Save design') : (COUNTER_READY_KINDS.includes(kind) ? 'Published' : 'Saved')}</button>
              )}
            </span>
          </div>
          {saver.status && <p role={saver.status.error ? 'alert' : 'status'} className={saver.status.error ? 'k-err hp-setup-done-error' : 'k-help'} data-hp-id={UI.setup.step.error}>{saver.status.text}</p>}
        </div>
      </section>
    </div>
  );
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
function ChallengePart({ step, c, d, cfg, headingRef, done, quiet, tz }: { step: ChPart; c: ChCfg; d: CardDraft; cfg: (fn: (c: any) => void) => void; headingRef: React.RefObject<HTMLHeadingElement | null>; done: number; quiet: { quietFrom: number; quietUntil: number } | null; tz: string }) {
  const place = placeById(d.placeType);
  switch (step) {
    case 'length': {
      const toGo = c.days - Math.min(done, c.days);
      return (
        <>
          <H headingRef={headingRef} sub="They come in on each of these days, and the last one earns the reward. A challenge already under way keeps the length it started with.">How many days in a row?</H>
          <output className="k-readout" data-testid="challenge-length-value" aria-live="polite">{c.days}{' '}<small>days</small></output>
          <Slider id={ctl(step, 'range')} valueText={plural(c.days, 'day')} label="Days in the challenge" min={CHALLENGE.days.min} max={CHALLENGE.days.max} value={c.days} ticks={CHALLENGE.days.ticks} onChange={(n) => cfg((x) => { x.days = n; if (x.restTotal >= n) x.restTotal = Math.min(CHALLENGE.restTotal.max, n - 1); })} />
          <p className="hp-setup-live" data-hp-id={ctl(step, 'live')}>On the sample card: Day {Math.min(done, c.days)} / {plural(toGo, 'day')} to go</p>
          <p className="k-help">Closed days and rest days still count as days, so a {c.days}-day challenge ends {c.days} days after the first check-in.</p>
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
          <H headingRef={headingRef} sub="Optional. From the last day it sits on the back of the card in Apple and Google Wallet and on their card page, and it stays there.">A link for the last day?</H>
          <label className="k-field"><span>What it is called</span>
            <input className="k-input" maxLength={CHALLENGE.linkLabelMax} placeholder="Book your next visit" value={l.label} onChange={(e) => setL('label', e.target.value)} data-hp-id={ctl(step, 'label')} />
            <small className="k-help">{CHALLENGE.linkLabelMax - l.label.length} letters left.</small>
          </label>
          <label className="k-field"><span>The link</span>
            <input className="k-input" type="url" inputMode="url" placeholder="https://" value={l.url} onChange={(e) => setL('url', e.target.value.trim())} data-hp-id={ctl(step, 'url')} />
            {urlBad && <small className="k-err">Use a full link that starts with https://</small>}
          </label>
          <p className="k-help">Leave both empty for no link. Pick a page that opens on a phone without signing in.</p>
        </>
      );
    }
    case 'timer':
      return (
        <>
          <H headingRef={headingRef} sub="The wait starts when the card is scanned, so a quick scan on the way past does not count straight away.">When does a day count?</H>
          <Chips step={step} label="When a day counts" value={c.countAfterMinutes} options={CHALLENGE.delays.map((n) => [n, delayLabel(n)] as [number, string])} onPick={(v) => cfg((x) => (x.countAfterMinutes = v))} />
          <p className="hp-setup-live" data-hp-id={ctl(step, 'live')}>A 6:05 am scan counts at {sampleCountsAt(c.countAfterMinutes)}. The card shows the time, and the lock screen says when the day is done.</p>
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
          <H headingRef={headingRef} sub="Each picture shows the same sample day, drawn the way the Wallet card will draw it.">How are the days drawn?</H>
          <span className="hp-setup-layouts" role="group" aria-label="Day layout">
            {CHALLENGE.layouts.map((l, i) => (
              <button key={l} type="button" aria-pressed={c.layout === l} onClick={() => cfg((x) => (x.layout = l))} data-hp-id={ctl(step, `layout-${i + 1}`)}>
                <CardScene kind="challenge" design={d.design} total={c.days} filled={Math.min(done, c.days)} shopName={d.shopName} logoUrl={d.logoUrl} challenge={{ layout: l, startWeekday: weekdayOf(localDay(tz, Date.now()) - Math.max(0, done - 1)), closedWeekdays: c.closedWeekdays }} />
                <span>{LAYOUT_LABEL[l]}</span>
              </button>
            ))}
          </span>
        </>
      );
  }
}

function Review({ kind, d, steps, go, shop, headingRef }: { kind: ProgramKind; d: CardDraft; steps: SetupStep[]; go: (s: SetupStep) => void; shop: string; headingRef: React.RefObject<HTMLHeadingElement | null> }) {
  return (
    <>
      <H headingRef={headingRef} sub="Check each setting, then publish. Nothing changes on anyone's card until you do.">Review your card</H>
      <dl className="hp-setup-review" data-hp-id={UI.setup.review.list}>
        <dt>{PART_LABEL.kind}</dt><dd>{KIND_META[kind].name}</dd><dd />
        {steps.filter((s): s is Exclude<SetupStep, 'review'> => s !== 'review').map((s) => (
          <ReviewRow key={s} label={PART_LABEL[s]} value={['colours', 'background', 'stamp'].includes(s) ? 'As in the preview' : partValue(s, kind, d.config, { name: shop })} onChange={() => go(s)} id={`${UI.setup.review.change}-${s}`} />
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

interface Act { label: string; run: () => void; disabled?: boolean }
/**
 * Practice on a sample customer: the same rules the counter uses, on made-up data. Nothing is stored, nothing is
 * sent and no real card changes. Challenge moves a practice clock forward to show waits, rest days and broken streaks.
 */
function Practice({ kind, d, tz, onShow }: { kind: ProgramKind; d: CardDraft; tz: string; onShow: (n: number | null) => void }) {
  const [now, setNow] = useState(() => Date.now());
  const [run, setRun] = useState<ChallengeRun | null>(null);
  const [n, setN] = useState(0);
  const [msg, setMsg] = useState('Try the buttons. Nothing is saved or sent.');
  const c = d.config as any;
  useEffect(() => () => onShow(null), [onShow]);
  const show = (v: number | null) => onShow(v);
  let acts: Act[] = [];
  let line = '';
  if (kind === 'challenge') {
    const cfg = c as ChCfg;
    const v = viewOf(run, cfg, now, tz);
    line = run ? `Day ${v.day} of ${v.days} · ${v.done} covered · ${v.restLeft} rest ${v.restLeft === 1 ? 'day' : 'days'} left · ${new Date(now).toISOString().slice(0, 10)}` : `No challenge yet · ${new Date(now).toISOString().slice(0, 10)}`;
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
        const per = c.earnBy === 'spend' ? c.pointsPerEuro * 10 : c.pointsPerVisit;
        const r0 = [...c.rewards].sort((a: { points: number }, b: { points: number }) => a.points - b.points)[0];
        acts = [{ label: c.earnBy === 'spend' ? 'Add a €10 purchase' : 'Add a visit', run: () => { setN(n + per); setMsg(`+${per} points.`); } },
          { label: `Use ${r0.title}`, disabled: n < r0.points, run: () => { setN(n - r0.points); setMsg(`${r0.title} used for ${r0.points} points.`); } }];
        line = `${n} points`;
        break;
      }
      case 'levels': {
        const lv = [...c.levels].reverse().find((l: { after: number }) => n >= l.after) ?? c.levels[0];
        acts = [{ label: 'Add a visit', run: () => { setN(n + 1); setMsg('One more visit.'); } }];
        line = `${plural(n, 'visit')} · level ${lv.name}`;
        break;
      }
      case 'prepaid': {
        const top = c.amountsCents[0], got = Math.round((top * (100 + c.bonusPercent)) / 100);
        acts = [{ label: `Top up €${top / 100}`, run: () => { setN(n + got); setMsg(`They paid €${top / 100} and got €${(got / 100).toFixed(2)} to spend.`); } },
          { label: 'Pay €5', disabled: n < 500, run: () => { setN(n - 500); setMsg('€5 paid from the balance.'); } }];
        line = `Balance €${(n / 100).toFixed(2)}`;
        break;
      }
      case 'membership':
        acts = [{ label: 'Use a visit', disabled: n >= c.visits, run: () => { setN(n + 1); setMsg(n + 1 >= c.visits ? `No visits left until the next ${c.period}.` : 'Visit used.'); } },
          { label: `Next ${c.period}`, run: () => { setN(0); setMsg(`A new ${c.period}: ${c.visits} visits again.`); } }];
        line = `${c.visits - n} of ${c.visits} visits left this ${c.period}`;
        break;
      case 'visit_pack':
        acts = [{ label: 'Use a visit', disabled: n >= c.visits, run: () => { setN(n + 1); show(n + 1); setMsg(n + 1 >= c.visits ? 'The pack is used up.' : 'Visit used.'); } }];
        line = `${c.visits - n} of ${c.visits} visits left`;
        break;
      case 'coupon':
        acts = [{ label: 'Use the coupon', disabled: n > 0, run: () => { setN(1); setMsg('Used. A coupon works once.'); } }];
        line = n ? 'Used' : 'Ready to use';
        break;
    }
  }
  const reset = () => { setRun(null); setNow(Date.now()); setN(0); show(null); setMsg('Started again. Nothing is saved or sent.'); };
  return (
    <section className="hp-setup-practice" aria-labelledby="practice-h" data-hp-id={UI.setup.practice.panel}>
      <h2 id="practice-h">Practice</h2>
      <p className="k-help">{line}</p>
      <span className="hp-setup-chips">
        {acts.map((a, i) => <button key={a.label} type="button" disabled={a.disabled} onClick={a.run} data-hp-id={`${UI.setup.practice.action}-${i + 1}`}>{a.label}</button>)}
        <button type="button" onClick={reset} data-hp-id={`${UI.setup.practice.action}-${acts.length + 1}`}>Start over</button>
      </span>
      <p role="status" className="hp-setup-live" data-hp-id={UI.setup.practice.result}>{msg}</p>
    </section>
  );
}
