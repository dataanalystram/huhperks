/**
 * "When it's full" (/app/reward), card spec §2: one bento page with the Reward Studio merged in, and one phone.
 *
 *   Presets · Celebration (the 21 Reward Studio effects, mode, intensity, length, vibrate) · Words · Redemption ·
 *   Reward ticket (metal finishes) · On their Wallet pass · Colours · Moments along the way
 *   + a sticky DevicePhone that walks every customer state (bottom sheet below 900 px)
 *
 * Every stamp and spin card plays a studio celebration (owner decision 2026-12-19: the classic effects are no longer
 * offered). A card saved with only a classic effect opens as that effect's studio equivalent (effectiveStudio), which
 * is also what its customers see, so nothing stored needs a migration.
 *
 * One save model: Save draft writes everything to the shop's private `reward_studio` settings section (zod on the
 * server, owner only); Publish writes the moment into a new programme revision and the pass message into the
 * `reward_ready` automation, then clears the draft. Discard goes back to what is published (and drops a saved draft).
 * Leaving with unsaved changes asks first.
 *
 * The preview never calls the API (RewardPreview, StudioPhone; tests/unit/studio-preview-safety.test.ts).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import './editor-actions.css';
import { Button } from '@astryxdesign/core/Button';
import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Skeleton } from '@astryxdesign/core/Skeleton';
import { A } from '../../../lib/router';
import { api } from '../../../lib/api';
import { UI } from '../../../../shared/ui-ids';
import { useShop } from '../../shell';
import { Switch, useApi, useSaver } from '../../ui';
import { NotifyCounter } from '../Messages';
import { notificationTitle } from '../../../../shared/wallet-rules';
import { draftFrom, publish, type StampCfg } from '../../cardState';
import { KIND_META } from '../../../../shared/card-model';
import { ProgrammeFrame } from '../../desk/ProgrammeFrame';
import { ProgrammeScope } from '../../desk/ProgrammeScope';
import { CARD_SAMPLE_MEMBER } from '../../desk/protoKinds';
import { rewardMoment, type KindConfig, type RewardMoment } from '../../../../shared/schemas/programs';
import type { MomentDraft, PassDraft } from '../../../../shared/schemas/studio';
import { usePreviewPlatform } from '../../previewPlatform';
import { MetalCard } from '../../../premium/MetalCard';
import {
  CHECK_BACKGROUNDS, DORMANT_EVENTS, EFFECT_LABELS, EVENTS, EVENT_LABELS, FINISHES, FINISH_META, LIVE_EVENTS, PRESETS, STUDIO_EFFECTS,
  celebrationName, contrast, effectiveStudio, fromPreset, paletteFor, recommendFinish, studioFromLegacy, PARTICLE_MIN_CONTRAST,
  type CelebrationMode, type EventChoice, type Intensity, type PaletteMode, type StudioConfig, type StudioEffect, type StudioEvent,
} from '../../../../shared/studio';
import { NextLink } from './shared';
import { EffectGallery } from './reward/EffectGallery';
import { PointsRewardPreview } from './reward/PointsRewardPreview';
import { RewardPreview } from './reward/RewardPreview';
import {
  EMPTY_DRAFT, PASS_MAX, TOKENS, draftEdit, draftValue, insertToken, liveEdit, passPart, previewStates, problems, publishedMoment, same,
  type PreviewState, type RewardEdit,
} from './reward/model';
import './reward/reward-page.css';

/**
 * The name of what a card plays when it fills, for other pages (the card hub). Pass the whole moment when you have it:
 * a published studio wins; a classic effect alone reads as its studio equivalent.
 */
export const effectName = (e: string | { effect?: string; studio?: StudioConfig | null } | undefined) =>
  celebrationName(typeof e === 'object' && e ? effectiveStudio(e, '#111111', '#FFFFFF') : studioFromLegacy(e, '#111111', '#FFFFFF'));

interface Auto { enabled: boolean; config: { message: string; bonusStamps?: number } }
const MODES: [CelebrationMode, string][] = [['pick', 'Use one effect'], ['auto', 'Confetti or seasonal'], ['surprise', 'Vary the effect'], ['seasonal', 'Seasonal effects'], ['none', 'No celebration']];
const MODE_HELP: Record<CelebrationMode, string> = {
  pick: 'The effect you pick below plays every time.',
  auto: 'Plays confetti on most days and a seasonal effect on special dates.',
  surprise: 'Chooses an effect at random each time.',
  seasonal: 'Special dates get their own effects. Choose what plays on other days below.',
  none: 'Show the reward without an animation.',
};
const INTENSITIES: [Intensity, string][] = [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']];
const PALETTES: [PaletteMode, string, string][] = [['brand', 'Match my brand', 'Your card colours and their neighbours'], ['original', 'Original', 'Each effect in its own colours'], ['custom', 'Custom', 'Up to four colours you choose']];

export function RewardPage() {
  const { program } = useShop();
  const rev = program!.revision!;
  if (rev.kind === 'points') return <PointsRewardPreview key={rev.id} />;
  if (rev.kind === 'stamps' || rev.kind === 'spin') return <RewardEditor key={rev.kind} />;
  return <ProgrammeRewardPage kind={rev.kind} />;
}

const PROGRAMME_REWARD = {
  challenge: ['When they finish', 'What customers see when their last challenge day counts.', 'Set the finish reward or customer link in What they earn. This is a sample completed card, not a check-in.'],
  levels: ['When they reach a level', 'Preview the tier and perk on a Levels card.', 'Levels is design-only for now. This preview does not move customers between tiers.'],
  prepaid: ['When they use prepaid credit', 'Preview how a balance appears on a Prepaid card.', 'Prepaid is design-only for now. This preview does not sell, load or spend credit.'],
  membership: ['What members see', 'Preview the plan and visits left on a Membership card.', 'Membership is design-only for now. This preview does not bill customers or use visits.'],
  visit_pack: ['When they use a visit', 'Preview the remaining visits and validity on a Visit Pack.', 'Visit Packs are design-only for now. This preview does not issue a pack or use a visit.'],
  coupon: ['When they use a coupon', 'Preview the offer and terms on a Coupon card.', 'Coupons are design-only for now. This preview does not issue or redeem an offer.'],
} as const;

/** Non-stamp cards show their own sample and an honest action, not the stamp reward editor. */
function ProgrammeRewardPage({ kind }: { kind: keyof typeof PROGRAMME_REWARD }) {
  const { program, shopName } = useShop();
  const rev = program!.revision!;
  const [wallet, setWallet] = usePreviewPlatform();
  const [title, lede, note] = PROGRAMME_REWARD[kind];
  const challenge = kind === 'challenge';
  const days = challenge ? (rev.config as KindConfig['challenge']).days : undefined;
  return (
    <div className="rw" data-hp-id="reward.page.root" data-kind={kind}>
      <div className="rw-layout rw-points">
        <div className="rw-points__settings">
          <header className="rw-head">
            <div className="rw-head__text">
              <A className="rw-back" href="/app/card" data-hp-id="reward.header.back">‹ Your card</A>
              <h1 id="rw-title" tabIndex={-1}>{title}</h1>
              <p className="rw-lede">{lede}</p>
            </div>
          </header>
          <section className="rw-tile" aria-labelledby="rw-empty-h" data-hp-id="reward.empty.panel">
            <h2 id="rw-empty-h">{challenge ? 'Challenge completion' : `${KIND_META[kind].name} card preview`}</h2>
            <p className="rw-banner" data-tone="warning">{note}</p>
            <div className="k-actions">
              <A className="editor-action editor-action--choice" href={challenge ? '/app/programs' : `/app/card/setup/${kind}`}>{challenge ? 'What they earn' : `Edit ${KIND_META[kind].name} design`}</A>
              <A className="editor-action editor-action--choice" href="/app/join-page">Join page</A>
            </div>
          </section>
        </div>
        <aside className="rw-phone-col rw-points__preview" aria-label="Sample card preview">
          <div className="rw-phone-foot">
            <div className="rw-preview-label"><strong>Wallet preview</strong><span>Sample</span></div>
            <div className="rw-wallet-toggle" role="group" aria-label="Wallet preview">
              <button type="button" className="editor-action editor-action--choice" aria-pressed={wallet === 'google'} onClick={() => setWallet('google')}>Google Wallet</button>
              <button type="button" className="editor-action editor-action--choice" aria-pressed={wallet === 'apple'} onClick={() => setWallet('apple')}>Apple Wallet</button>
            </div>
          </div>
          <div className="hp-desk rw-points__frame">
            <ProgrammeScope kind={kind} variant="hub">
              <ProgrammeFrame kind={kind} config={rev.config} design={rev.design} shopName={rev.cardName ?? rev.design.cardName ?? shopName}
                logoUrl={rev.logoUrl} member={CARD_SAMPLE_MEMBER} platform={wallet} mode="setup" practice={days} />
            </ProgrammeScope>
          </div>
        </aside>
      </div>
    </div>
  );
}

function RewardEditor() {
  const { tid, program, shopName, settings, setSettings, setProgram } = useShop();
  const rev = program!.revision!;
  const spin = rev.kind === 'spin';
  const cfg = rev.config as StampCfg & { prizes?: KindConfig['spin']['prizes'] };
  const stamps = cfg.stamps ?? rev.stampsRequired ?? 8;
  const rewardText = spin ? 'A spin for a prize' : cfg.reward ?? rev.rewardText;
  const cardName = rev.cardName ?? rev.design.cardName ?? rev.shopName ?? shopName;
  const design = rev.design;
  const moment = useMemo(() => (cfg.moment ?? rewardMoment.parse({})) as RewardMoment & { studio?: StudioConfig }, [cfg.moment]);

  // ------------------------------------------------------------------ live, draft, edit
  const data = useApi<{ automations: Record<string, Auto> | null }>(`/api/t/${tid}/settings`);
  const [auto, setAuto] = useState<Auto | null>(null);
  const liveAuto = auto ?? data.data?.automations?.reward_ready ?? null;
  const livePass: PassDraft | null = liveAuto ? { enabled: liveAuto.enabled, message: liveAuto.config.message } : null;
  const live = useMemo(() => liveEdit(moment, livePass, design), [moment, livePass?.enabled, livePass?.message, design]); // eslint-disable-line react-hooks/exhaustive-deps
  type Section = { draft: StudioConfig | null; savedAt: string | null; moment: MomentDraft | null; pass: PassDraft | null };
  const [section, setSection] = useState<Section | null>(() => ((settings as unknown as { reward_studio?: Section } | null)?.reward_studio ?? null));
  const saved = useMemo(() => draftEdit(live, section), [live, section]);
  const loaded = !!data.data;
  const [edit, setEdit] = useState<RewardEdit | null>(null);
  useEffect(() => { if (loaded && !edit) setEdit(saved ?? live); }, [loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  const saver = useSaver();
  const [error, setError] = useState<string | null>(null);
  const isPublished = !!edit && same(publishedMoment(edit), publishedMoment(live)) && same(passPart(edit), passPart(live));
  const isDraft = !!edit && !!saved && same(draftValue(edit, ''), draftValue(saved, ''));
  const status: 'published' | 'draft' | 'dirty' = isPublished && !saved ? 'published' : isDraft ? 'draft' : isPublished ? 'published' : 'dirty';
  const dirty = !!edit && !isDraft && !isPublished;
  const errs = edit ? problems(edit) : {};
  const invalid = Object.keys(errs).length > 0;
  const hasDraft = !!section && !!(section.draft || section.moment || section.pass);

  // ------------------------------------------------------------------ preview
  const [wallet, setWallet] = usePreviewPlatform();
  const [pstate, setPstate] = useState<PreviewState>('available');
  const [sampleSwipe, setSampleSwipe] = useState(false);
  const [playKey, setPlayKey] = useState(1);
  const [hover, setHover] = useState<StudioEffect | null>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const replayTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showState = (state: PreviewState) => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    setHover(null);
    setPstate(state);
  };
  const replay = useCallback(() => setPlayKey((n) => n + 1), []);
  /** any celebration control: play the celebration once, debounced (spec §2.8) */
  const replaySoon = () => {
    setPstate('celebrating');
    if (replayTimer.current) clearTimeout(replayTimer.current);
    replayTimer.current = setTimeout(replay, 250);
  };
  const preview = (fx: StudioEffect | null, now = false) => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    if (!fx) { setHover(null); return; }
    const go = () => { setHover(fx); replay(); };
    if (now) go(); else hoverTimer.current = setTimeout(go, 300);
  };
  useEffect(() => () => { if (hoverTimer.current) clearTimeout(hoverTimer.current); if (replayTimer.current) clearTimeout(replayTimer.current); }, []);
  const states = previewStates(Boolean(edit?.selfRedeem || sampleSwipe), edit?.studio.celebration.mode !== 'none');
  useEffect(() => { if (edit && !states.includes(pstate)) setPstate(pstate === 'celebrating' ? 'message' : pstate === 'message' ? 'celebrating' : 'swipe'); }, [states.join(), pstate, edit]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Inspect a finish without allowing customer swipe or dirtying the saved redemption setting. */
  const showTicket = () => {
    if (!edit?.selfRedeem) setSampleSwipe(true);
    showState('redeemed');
  };

  // ------------------------------------------------------------------ editing
  const change = (fn: (e: RewardEdit) => void) => {
    setError(null); saver.setStatus(null);
    setEdit((x) => { if (!x) return x; const y = structuredClone(x); fn(y); return y; });
  };
  const studioChange = (fn: (s: StudioConfig) => void, opts: { custom?: boolean; replay?: boolean } = {}) => {
    change((e) => { fn(e.studio); if (opts.custom !== false) e.studio.preset = 'custom'; });
    if (opts.replay) replaySoon();
  };
  const pickEffect = (fx: StudioEffect) => {
    studioChange((s) => { s.celebration.effect = fx; });
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    setHover(null);
    replaySoon();
  };

  // tokens go into the field the owner was last in, at its caret (headline or message; message if neither yet)
  const headRef = useRef<HTMLInputElement>(null);
  const msgRef = useRef<HTMLTextAreaElement>(null);
  const lastField = useRef<'headline' | 'message'>('message');
  const insert = (token: string) => {
    if (!edit) return;
    const which = lastField.current;
    const el = which === 'headline' ? headRef.current : msgRef.current;
    const max = which === 'headline' ? 60 : 200;
    const r = insertToken(edit[which], token, el?.selectionStart ?? null, el?.selectionEnd ?? null, max);
    change((e) => { e[which] = r.text; });
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(r.caret, r.caret); });
  };
  // the words show on the Celebrating screen: keep the phone there while the owner types
  const wordsFocus = (which: 'headline' | 'message') => () => {
    lastField.current = which;
    setPstate(edit?.studio.celebration.mode === 'none' ? 'message' : 'celebrating');
  };

  // ------------------------------------------------------------------ save
  const writeSection = async (value: Section) => {
    const r = await api<{ value: Section }>('PUT', `/api/t/${tid}/settings/reward_studio`, { value });
    setSection(r.value);
    if (settings) setSettings({ ...settings, reward_studio: r.value } as typeof settings);
  };
  const saveDraft = () => {
    if (!edit || invalid) return;
    void saver.run(async () => { await writeSection(draftValue(edit, new Date().toISOString()) as Section); }, 'Draft saved. Customers still see what you published.');
  };
  const [confirmSwipe, setConfirmSwipe] = useState(false);
  const doPublish = async () => {
    if (!edit || invalid) return;
    setError(null);
    const progress: { step: 'reward' | 'wallet' | 'draft'; rewardPublished: boolean } = { step: 'reward', rewardPublished: false };
    const ok = await saver.run(async () => {
      if (!same(publishedMoment(edit), publishedMoment(live)) || !moment.studio) {
        const d = draftFrom(rev);
        (d.config as StampCfg).moment = publishedMoment(edit);
        setProgram(await publish(tid, program!, d));
        progress.rewardPublished = true;
      }
      progress.step = 'wallet';
      if (!same(passPart(edit), passPart(live))) {
        const message = passPart(edit).message;
        setAuto(await api<Auto>('PUT', `/api/t/${tid}/automations/reward_ready`, { enabled: edit.pass.enabled, config: { ...(liveAuto?.config ?? {}), message } }));
      }
      progress.step = 'draft';
      if (hasDraft) await writeSection(EMPTY_DRAFT);
    }, 'Published. The next full card plays it.');
    if (!ok) {
      setError(progress.step === 'draft'
        ? 'The customer settings are published, but the saved draft could not be cleared. Choose Publish to finish.'
        : progress.step === 'wallet'
          ? (progress.rewardPublished ? 'The reward was published, but the Wallet message was not confirmed. Choose Publish to retry the message.' : 'The Wallet message update was not confirmed. Choose Publish to retry.')
          : 'Publishing the reward was not confirmed. Choose Publish to retry.');
    }
  };
  const askPublish = () => { if (edit && edit.selfRedeem && !live.selfRedeem) setConfirmSwipe(true); else void doPublish(); };
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const doDiscard = async () => {
    setConfirmDiscard(false);
    setError(null);
    const ok = await saver.run(async () => { if (hasDraft) await writeSection(EMPTY_DRAFT); setEdit(live); }, 'Back to what customers see now.');
    if (!ok) setError('Couldn’t discard the draft. Try again.');
    else { setSampleSwipe(false); setPstate(live.studio.celebration.mode === 'none' ? 'message' : 'celebrating'); replay(); }
  };

  // leaving with unsaved changes asks first (tab close, reload, and links inside the app)
  useEffect(() => {
    if (!dirty) return;
    const before = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    const click = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank' || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname === location.pathname) return;
      if (!window.confirm('You have changes that aren’t saved. Leave without saving them?')) { e.preventDefault(); e.stopImmediatePropagation(); }
    };
    addEventListener('beforeunload', before);
    document.addEventListener('click', click, true);
    return () => { removeEventListener('beforeunload', before); document.removeEventListener('click', click, true); };
  }, [dirty]);

  // ------------------------------------------------------------------ render
  const rec = recommendFinish(design.cardColor, design.stampColor);
  const canDiscard = !!edit && !saver.busy && (dirty || hasDraft);
  const head = (
    <header className="rw-head">
      <div className="rw-head__text">
        <A className="rw-back" href="/app/card" data-hp-id="reward.header.back">‹ Your card</A>
        <h1 id="rw-title" tabIndex={-1}>When it’s full</h1>
        <p className="rw-lede">{spin ? 'What your customers see when the last stamp lands and they spin for a prize.' : 'What your customers see the moment the last stamp lands.'}</p>
      </div>
      <div className="rw-actions" data-placement="header" aria-label="Publishing">
        <StatusChip status={edit ? status : null} savedAt={section?.savedAt ?? null} text={saver.status && !saver.status.error ? saver.status.text : null} />
        {canDiscard && <Button label="Discard" variant="ghost" size="md" className="editor-action rw-discard" onClick={() => setConfirmDiscard(true)} data-hp-id="reward.header.discard" />}
        <Actions busy={saver.busy} canDraft={!!edit && !invalid && status === 'dirty'} canPublish={!!edit && !invalid && (status !== 'published' || hasDraft)} onDraft={saveDraft} onPublish={askPublish} />
      </div>
    </header>
  );
  if (!edit) {
    return (
      <div className="rw" data-hp-id="reward.page.root" aria-busy={data.loading || !data.error}>
        {head}
        {data.error && !data.loading ? (
          <div className="rw-tile" role="alert">
            <p>Couldn’t load the Wallet message settings. Nothing has changed.</p>
            <Button label="Try again" className="editor-action" variant="secondary" onClick={() => void data.reload()} />
          </div>
        ) : <div className="rw-layout">
          <div className="rw-bento">{['presets', 'celebration', 'words', 'redeem', 'ticket', 'pass'].map((a, i) => <section key={a} className="rw-tile" style={{ gridArea: a }}><Skeleton height={a === 'celebration' ? 320 : 120} index={i} /></section>)}</div>
          <aside className="rw-phone-col"><Skeleton height={560} radius={4} /></aside>
        </div>}
      </div>
    );
  }

  const c = edit.studio.celebration;
  const thumbColours = paletteFor(edit.studio.palette.mode, design.cardColor, design.stampColor, edit.studio.palette.custom, '#17151D');
  const bonusMax = Math.max(0, Math.min(5, stamps - 1));
  const checks = (Object.entries(CHECK_BACKGROUNDS) as [keyof typeof CHECK_BACKGROUNDS, string][]).map(([k, bg]) => {
    const cs = paletteFor(edit.studio.palette.mode, design.cardColor, design.stampColor, edit.studio.palette.custom, bg);
    return { k, ok: edit.studio.palette.mode === 'original' || cs.every((x) => contrast(x, bg) >= PARTICLE_MIN_CONTRAST) };
  });
  const quiet = (settings as unknown as { messaging?: { quietFrom: number; quietUntil: number } } | null)?.messaging;
  const hh = (n: number) => `${String(n).padStart(2, '0')}:00`;
  // The chosen effect is kept even when the current mode does not use it.
  const galleryPick = c.mode === 'pick' || c.mode === 'seasonal' ? c.effect : null;
  const quietMode = c.mode === 'none';

  return (
    <div className="rw" data-hp-id="reward.page.root" data-kind={rev.kind} data-editor style={{ ['--rw-shop' as string]: design.cardColor, ['--rw-stamp' as string]: design.stampColor } as CSSProperties}>
      {head}
      {(error || saver.status?.error) && <p className="rw-banner" data-tone="error" role="alert" data-hp-id="reward.header.error">{error} {saver.status?.error ? <span>{saver.status.text}</span> : null}</p>}
      <div className="rw-layout">
        <div className="rw-bento">
          <Tile area="presets" id="presets" title="Presets" sub="Start with a look. You can change the effect or ticket separately.">
            <div className="rw-presets" role="radiogroup" aria-labelledby="rw-presets-h">
              {PRESETS.map((p) => (
                <button key={p.id} type="button" role="radio" aria-checked={edit.studio.preset === p.id} className="rw-preset" data-hp-id={`reward.presets.preset-${p.id}`}
                  onClick={() => { change((e) => { e.studio = fromPreset(p.id, e.studio); }); setPstate('celebrating'); replay(); }}>
                  <span className="rw-preset__card" aria-hidden="true"><MetalCard variant="thumb" finish={p.finish} shopName={cardName} reward={rewardText} seal pattern={false} logoUrl={rev.logoUrl} /></span>
                  <span className="rw-preset__text"><strong>{p.label}</strong><small>{EFFECT_LABELS[p.effect]}</small></span>
                </button>
              ))}
            </div>
          </Tile>

          <Tile area="celebration" id="celebration" title="Celebration" sub={spin ? 'Choose what plays when the card fills, before the spin.' : 'Choose what plays when the card fills.'}>
            <div className="rw-row">
              <label className="rw-label" htmlFor="reward-celebration-mode">How it plays</label>
              <select id="reward-celebration-mode" className="editor-control rw-mode" data-hp-id="reward.celebration.mode"
                aria-describedby="reward-mode-help" value={c.mode}
                onChange={(event) => {
                  const value = event.currentTarget.value as CelebrationMode;
                  if (value === 'none') {
                    if (hoverTimer.current) clearTimeout(hoverTimer.current);
                    setHover(null);
                    if (pstate === 'celebrating') setPstate('message');
                  }
                  studioChange((s) => { s.celebration.mode = value; }, { replay: value !== 'none' });
                }}>
                {MODES.map(([value, name]) => <option key={value} value={value} data-hp-id={`reward.celebration.mode-${value}`}>{name}</option>)}
              </select>
              <p id="reward-mode-help" className="rw-help" data-hp-id="reward.celebration.mode-help">{MODE_HELP[c.mode]}</p>
            </div>
            {galleryPick && <EffectGallery selected={galleryPick} label={c.mode === 'seasonal' ? 'Effect on ordinary days' : 'Choose an effect'} colours={thumbColours} onPick={pickEffect} onPreview={preview} />}
            {!quietMode && (
              <details className="rw-disclosure"><summary>Motion and vibration</summary><div className="rw-feel">
                <div className="rw-row">
                  <span className="rw-label" id="rw-int-l">Intensity</span>
                  <Segmented labelledBy="rw-int-l" value={c.intensity} options={INTENSITIES} hpId="reward.celebration.intensity" onChange={(v) => studioChange((s) => { s.celebration.intensity = v; }, { replay: true })} />
                  <p className="rw-help">How much falls. Low is calmer on small screens.</p>
                </div>
                <label className="rw-row rw-length">
                  <span className="rw-label">Length <output>{c.duration} seconds</output></span>
                  <input type="range" min={2} max={8} step={1} value={c.duration} data-hp-id="reward.celebration.length"
                    onChange={(e) => studioChange((s) => { s.celebration.duration = Number(e.target.value); }, { replay: true })} />
                </label>
                <Switch label="Vibrate" shown="Vibrate" sub="Android phones buzz once. Never with reduced motion." checked={c.haptics} onChange={(v) => studioChange((s) => { s.celebration.haptics = v; })} hpId="reward.celebration.haptics" />
              </div></details>
            )}
          </Tile>

          <Tile area="words" id="words" title="Words" sub="Shown big when the card fills. The phone shows them with a sample name, Aoife.">
            <div className="rw-field">
              <span className="rw-field__top"><label htmlFor="reward-headline">Headline</label><output htmlFor="reward-headline">{edit.headline.length}/60</output></span>
              <input id="reward-headline" ref={headRef} className="rw-input" maxLength={60} value={edit.headline} aria-invalid={!!errs.headline} aria-describedby="rw-headline-help"
                data-hp-id="reward.words.headline" onFocus={wordsFocus('headline')} onChange={(e) => change((x) => { x.headline = e.target.value; })} />
              <small id="rw-headline-help" className={errs.headline ? 'rw-err' : 'rw-help'}>{errs.headline ?? '{name} becomes their first name, or “You” if they didn’t give one.'}</small>
            </div>
            <div className="rw-field">
              <span className="rw-field__top"><label htmlFor="reward-message">Message</label><output id="reward-length" htmlFor="reward-message">{edit.message.length}/200</output></span>
              <textarea id="reward-message" ref={msgRef} className="rw-input" maxLength={200} rows={3} value={edit.message} aria-invalid={!!errs.message} aria-describedby="reward-length rw-message-err"
                data-hp-id="reward.words.message" onFocus={wordsFocus('message')} onChange={(e) => change((x) => { x.message = e.target.value; })} />
              {errs.message && <small id="rw-message-err" className="rw-err">{errs.message}</small>}
            </div>
            <div className="rw-tokens" role="group" aria-label="Insert into the headline or message">
              <span className="rw-help">Insert</span>
              {TOKENS.map((t) => (
                <button key={t.id} type="button" className="rw-token" data-reward-token={t.id} data-hp-id={`reward.words.token-${t.id}`} onMouseDown={(e) => e.preventDefault()} onClick={() => insert(t.id)}>
                  {t.label} <code>{`{${t.id}}`}</code>
                </button>
              ))}
            </div>
          </Tile>

          <Tile area="redeem" id="redeem" title="Redemption" sub={spin ? 'Who spins the wheel.' : 'How the reward is handed over.'}>
            <Switch label={spin ? 'Customers can swipe to spin' : 'Customers can swipe to use it'} shown={spin ? 'Customers can swipe to spin' : 'Customers can swipe to use it'}
              sub={edit.selfRedeem ? (spin ? 'They swipe on their phone, the wheel lands on a prize, and they show the ticket.' : 'They swipe on their phone and show a live ticket.') : (spin ? 'Off: staff spin for them at the counter.' : 'Off: staff hand it over at the counter.')}
              checked={edit.selfRedeem} onChange={(v) => { change((e) => { e.selfRedeem = v; }); setSampleSwipe(false); showState('swipe'); }} hpId={UI.reward.selfRedeem.toggle} />
            {edit.selfRedeem && (
              <p className="rw-banner" data-tone="warning" role="note" data-hp-id={UI.reward.selfRedeem.warning}>
                Anyone with the card link can {spin ? 'spin' : 'use the reward'} without staff seeing the card. Keep this off unless you trust it.
              </p>
            )}
            <div className="rw-stepper" role="group" aria-labelledby="rw-thanks-l" data-hp-id="reward.thanks.stepper">
              <span className="rw-stepper__text"><strong id="rw-thanks-l">Thank-you stamps</strong><small className="rw-help">On their next card, after they use {spin ? 'the spin' : 'the reward'}.</small></span>
              <span className="rw-stepper__ctl">
                <button type="button" data-reward-bonus="-1" data-hp-id="reward.thanks.less" aria-label="One fewer thank-you stamp" disabled={edit.thankYouStamps <= 0} onClick={() => { change((e) => { e.thankYouStamps = Math.max(0, e.thankYouStamps - 1); }); setPstate('swipe'); }}>−</button>
                <output id="reward-bonus" aria-live="polite">{edit.thankYouStamps}</output>
                <button type="button" data-reward-bonus="1" data-hp-id="reward.thanks.more" aria-label="One more thank-you stamp" disabled={edit.thankYouStamps >= bonusMax} onClick={() => { change((e) => { e.thankYouStamps = Math.min(bonusMax, e.thankYouStamps + 1); }); setPstate('swipe'); }}>+</button>
              </span>
            </div>
          </Tile>

          <Tile area="pass" id="pass" title="On their Wallet pass" sub={`The pass shows the full card, and a ${spin ? 'Spins' : 'Rewards'} field with 1 appears next to Stamps.`}>
            <Switch label="Add a message when the card fills" shown={edit.pass.enabled ? 'Message on' : 'Message off'} checked={edit.pass.enabled} onChange={(v) => { change((e) => { e.pass.enabled = v; }); setPstate('wallet'); }} hpId="reward.pass.toggle" />
            <div className="rw-field">
              <span className="rw-field__top"><label htmlFor="reward-pass">Pass message</label></span>
              <textarea id="reward-pass" className="rw-input" rows={2} maxLength={PASS_MAX + 20} value={edit.pass.message} disabled={!edit.pass.enabled} aria-invalid={!!errs.pass} aria-describedby="rw-pass-count rw-pass-err"
                data-hp-id="reward.pass.message" onFocus={() => setPstate('wallet')} onChange={(e) => change((x) => { x.pass.message = e.target.value; })} />
              <NotifyCounter text={edit.pass.message} id="rw-pass-count" />
              {errs.pass && <small id="rw-pass-err" className="rw-err">{errs.pass}</small>}
            </div>
            <p className="rw-help rw-help--block">Sent as a phone alert from {notificationTitle(shopName)} outside your quiet hours{quiet ? ` (${hh(quiet.quietFrom)}–${hh(quiet.quietUntil)})` : ''}. Google allows three alerts per pass a day. After that, the message is added to the pass without an alert.</p>
          </Tile>

          <section className="rw-advanced" aria-labelledby="rw-advanced-title" data-hp-id="reward.advanced.panel" style={{ gridArea: 'advanced' }}>
            <h2 id="rw-advanced-title">Personalise the reward</h2>
          <Tile area="ticket" id="ticket" disclosure hint={FINISH_META[edit.studio.card.finish].label} title={spin ? 'Prize ticket' : 'Reward ticket'} sub={`What staff check after a swipe. ${FINISH_META[rec.finish].label} suits your card.`}>
            <div className="rw-finishes" role="radiogroup" aria-labelledby="rw-ticket-h">
              {FINISHES.map((f) => (
                <button key={f} type="button" role="radio" aria-checked={edit.studio.card.finish === f} className="rw-finish" data-hp-id={`reward.ticket.finish-${f}`}
                  onClick={() => { studioChange((s) => { s.card.finish = f; }); showTicket(); }}>
                  <span className="rw-finish__card" aria-hidden="true"><MetalCard variant="thumb" finish={f} shopName={cardName} reward={rewardText} seal={edit.studio.card.seal} pattern={edit.studio.card.pattern} patternSeed={shopName} logoUrl={rev.logoUrl} /></span>
                  <span className="rw-finish__name">{FINISH_META[f].label}</span>
                  {f === rec.finish && <span className="rw-finish__tag">Suits your card</span>}
                </button>
              ))}
            </div>
            <Switch label="Seal" shown="Seal" sub={rev.logoUrl ? 'Your logo, embossed.' : 'Your initials, embossed. Add a logo on Your card to use it instead.'} checked={edit.studio.card.seal} onChange={(v) => { studioChange((s) => { s.card.seal = v; }); showTicket(); }} hpId="reward.ticket.seal" />
            <Switch label="Engraved pattern" shown="Engraved pattern" sub="A fine pattern made from your shop name." checked={edit.studio.card.pattern} onChange={(v) => { studioChange((s) => { s.card.pattern = v; }); showTicket(); }} hpId="reward.ticket.pattern" />
            {!edit.selfRedeem && <p className="rw-help">You can preview the ticket here. Customers still redeem with staff at the counter.</p>}
          </Tile>

          <Tile area="colours" id="colours" disclosure hint={PALETTES.find(([mode]) => mode === edit.studio.palette.mode)?.[1]} title="Colours" sub="Colours too close to the screen behind them are lifted so they show.">
            <div className="rw-palettes" role="radiogroup" aria-labelledby="rw-colours-h">
              {PALETTES.map(([m, label, help]) => (
                <button key={m} type="button" role="radio" aria-checked={edit.studio.palette.mode === m} className="rw-palette" data-hp-id={`reward.colours.mode-${m}`}
                  onClick={() => studioChange((s) => { s.palette.mode = m; if (m === 'custom' && s.palette.custom.length === 0) s.palette.custom = [design.stampColor, design.cardColor]; }, { replay: true })}>
                  <span className="rw-swatches" aria-hidden="true">{(m === 'original' ? ['#A88BE8', '#D9ED9E', '#F2BF75', '#E9A1BD'] : paletteFor(m, design.cardColor, design.stampColor, m === 'custom' ? (edit.studio.palette.custom.length ? edit.studio.palette.custom : [design.stampColor, design.cardColor]) : [], '#FFFFFF').slice(0, 4)).map((x, i) => <i key={i} style={{ background: x }} />)}</span>
                  <strong>{label}</strong><small>{help}</small>
                </button>
              ))}
            </div>
            {edit.studio.palette.mode === 'custom' && (
              <div className="rw-custom">
                {[0, 1, 2, 3].map((i) => (
                  <label key={i}><span className="k-sr">Colour {i + 1}</span>
                    <input type="color" value={edit.studio.palette.custom[i] ?? '#A88BE8'} data-hp-id={`reward.colours.custom-${i + 1}`} onChange={(e) => studioChange((s) => { const cs = [...s.palette.custom]; while (cs.length < i) cs.push('#A88BE8'); cs[i] = e.target.value.toUpperCase(); s.palette.custom = cs.slice(0, 4); }, { replay: true })} />
                  </label>
                ))}
              </div>
            )}
            <p className="rw-help" data-testid="studio-contrast">Checked on light, dark and photo screens: {checks.every((x) => x.ok) ? 'every colour stands out.' : `colours too close to the ${checks.filter((x) => !x.ok).map((x) => x.k).join(' and ')} screen are lifted automatically.`}</p>
          </Tile>

          <Tile area="moments" id="moments" disclosure hint={edit.studio.events.mode === "simple" ? "Simple" : "Choose per moment"} title="Moments along the way" sub="Small celebrations as the card fills, and after the reward is used.">
            <div className="rw-moments" data-hp-id="reward.events.panel">
              <Segmented label="Moments" value={edit.studio.events.mode} options={[['simple', 'Simple'], ['advanced', 'Choose per moment']]} hpId="reward.events.mode" onChange={(v) => studioChange((s) => { s.events.mode = v; })} />
              {edit.studio.events.mode === 'simple' ? (
                <p className="rw-help">A small effect for the first stamp, halfway and one stamp left. Your celebration plays when the card fills.</p>
              ) : (
                <table className="rw-events">
                  <thead><tr><th scope="col">Moment</th><th scope="col">Effect</th><th scope="col">Intensity</th></tr></thead>
                  <tbody>
                    {EVENTS.map((ev: StudioEvent) => {
                      const o = edit.studio.events.overrides[ev] ?? { effect: 'auto' as EventChoice, intensity: 'medium' as Intensity };
                      const dormant = DORMANT_EVENTS.includes(ev);
                      const set = (patch: Partial<typeof o>) => studioChange((s) => { s.events.overrides = { ...s.events.overrides, [ev]: { ...o, ...patch } }; });
                      const slug = ev.replace(/_/g, '-');
                      return (
                        <tr key={ev} data-dormant={dormant || undefined}>
                          <th scope="row">{EVENT_LABELS[ev]}<small>{dormant ? 'Saved now, plays later.' : ev === 'redeemed' ? 'Gentle effects only.' : ev === 'unlocked' ? 'Your celebration above.' : null}</small></th>
                          <td><select aria-label={`${EVENT_LABELS[ev]} effect`} value={o.effect} onChange={(e) => set({ effect: e.target.value as EventChoice })} data-hp-id={`reward.events.${slug}-effect`}>
                            <option value="auto">Auto</option><option value="none">None</option>
                            {(ev === 'redeemed' ? (['ripple', 'light-burst', 'magic-stars'] as const) : STUDIO_EFFECTS).map((x) => <option key={x} value={x}>{EFFECT_LABELS[x]}</option>)}
                          </select></td>
                          <td><select aria-label={`${EVENT_LABELS[ev]} intensity`} value={o.intensity} disabled={o.effect === 'none'} onChange={(e) => set({ intensity: e.target.value as Intensity })} data-hp-id={`reward.events.${slug}-intensity`}>
                            {INTENSITIES.map(([i, l]) => <option key={i} value={i}>{l}</option>)}
                          </select></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
              {edit.studio.events.mode === 'advanced' && <p className="rw-help">Birthday and card anniversary are saved now and play once your card page knows the dates.</p>}
            </div>
          </Tile>

          </section>

          <nav className="rw-related" aria-label="Related card settings" style={{ gridArea: 'next' }}>
            <h2>Related card settings</h2>
            <div className="rw-related__links">
              <A className="editor-action" href="/app/programs" data-hp-id="reward.related.programs">What they earn <span aria-hidden="true">›</span></A>
              <A className="editor-action" href="/app/join-page" data-hp-id="reward.related.join">Join page <span aria-hidden="true">›</span></A>
              <A className="editor-action editor-action--soft" href="/app/stamp" data-hp-id="reward.related.counter">Try at the counter <span aria-hidden="true">›</span></A>
            </div>
          </nav>
        </div>

        <aside className="rw-phone-col" aria-label="Phone preview">
          <RewardPreview
            edit={edit}
            state={pstate}
            sampleSwipe={sampleSwipe && !edit.selfRedeem}
            onSampleSwipe={(on) => { setSampleSwipe(on); showState('swipe'); }}
            onState={showState}
            playKey={playKey}
            onReplay={replay}
            hover={hover}
            wallet={wallet}
            onWallet={(w) => { setWallet(w); }}
            shopName={shopName}
            cardName={cardName}
            reward={rewardText}
            rewardTerms={rev.rewardTerms}
            stamps={stamps}
            design={design}
            logoUrl={rev.logoUrl}
            kind={rev.kind}
            spinPrizes={cfg.prizes}
          />
        </aside>
      </div>

      <div className="rw-dock" data-placement="dock">
        <StatusChip status={status} savedAt={section?.savedAt ?? null} text={null} compact />
        <Actions busy={saver.busy} canDraft={!invalid && status === 'dirty'} canPublish={!invalid && (status !== 'published' || hasDraft)} onDraft={saveDraft} onPublish={askPublish} dock />
      </div>

      <AlertDialog
        isOpen={confirmSwipe}
        onOpenChange={setConfirmSwipe}
        title={spin ? 'Let customers swipe to spin?' : 'Let customers swipe to use it?'}
        description={spin ? 'Anyone with the card link can spin without staff seeing the card. The spin is used as soon as they swipe.' : 'Anyone with the card link can use the reward without staff seeing the card. It’s used as soon as they swipe.'}
        actionLabel="Turn on swipe"
        actionVariant="primary"
        cancelLabel="Keep staff only"
        onAction={() => { setConfirmSwipe(false); void doPublish(); }}
      />
      <AlertDialog
        isOpen={confirmDiscard}
        onOpenChange={setConfirmDiscard}
        title="Discard your changes?"
        description={hasDraft ? 'This deletes your saved draft too. The page goes back to what customers see now.' : 'The page goes back to what customers see now.'}
        actionLabel="Discard"
        actionVariant="destructive"
        cancelLabel="Keep editing"
        onAction={() => { void doDiscard(); }}
      />
    </div>
  );
}

function Tile({ area, id, title, sub, children, disclosure, hint }: { area: string; id: string; title: string; sub?: string; children: ReactNode; disclosure?: boolean; hint?: string }) {
  if (disclosure) return (
    <details className="rw-setting" name="reward-personalise" data-hp-id={`reward.${id}.panel`}>
      <summary><span id={`rw-${id}-h`}>{title}</span>{hint && <small>{hint}</small>}</summary>
      <div className="rw-setting__body">
        {sub && <p className="rw-help">{sub}</p>}
        {children}
      </div>
    </details>
  );
  return (
    <section className="rw-tile" style={{ gridArea: area }} aria-labelledby={`rw-${id}-h`} data-tile={id} data-hp-id={`reward.${id}.panel`}>
      <header className="rw-tile__head"><h2 id={`rw-${id}-h`}>{title}</h2>{sub && <p>{sub}</p>}</header>
      {children}
    </section>
  );
}

function Segmented<T extends string>({ label, labelledBy, value, options, onChange, hpId, disabled }: { label?: string; labelledBy?: string; value: T; options: [T, string][]; onChange: (v: T) => void; hpId: string; disabled?: boolean }) {
  return (
    <span className="rw-seg" role="radiogroup" aria-label={label} aria-labelledby={labelledBy} aria-disabled={disabled || undefined}>
      {options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} disabled={disabled} data-hp-id={`${hpId}-${v}`} onClick={() => onChange(v)}>{text}</button>
      ))}
    </span>
  );
}

function StatusChip({ status, savedAt, text, compact }: { status: 'published' | 'draft' | 'dirty' | null; savedAt: string | null; text: string | null; compact?: boolean }) {
  const at = savedAt ? new Intl.DateTimeFormat('en-IE', { hour: 'numeric', minute: '2-digit' }).format(new Date(savedAt)) : null;
  const label = status === 'published' ? 'Published' : status === 'draft' ? `Draft saved${at ? ` ${at}` : ''}` : status === 'dirty' ? 'Not saved' : 'Loading';
  return (
    <span className="rw-status" role="status" data-state={status ?? 'loading'} data-hp-id={compact ? 'reward.dock.status' : 'reward.header.status'}>
      <span>{label}</span>{text && !compact && <small>{text}</small>}
    </span>
  );
}

function Actions({ busy, canDraft, canPublish, onDraft, onPublish, dock }: { busy: boolean; canDraft: boolean; canPublish: boolean; onDraft: () => void; onPublish: () => void; dock?: boolean }) {
  return (
    <span className="rw-buttons">
      <Button label="Save draft" className="editor-action" variant="secondary" size={dock ? 'sm' : 'md'} isDisabled={busy || !canDraft} onClick={onDraft} data-hp-id={dock ? 'reward.dock.save-draft' : 'reward.header.save-draft'} />
      <Button label="Publish" className="editor-action editor-action--publish" variant="primary" size={dock ? 'sm' : 'md'} isDisabled={busy || !canPublish} isLoading={busy && canPublish} onClick={onPublish} data-hp-id={dock ? 'reward.dock.publish' : 'reward.header.publish'} />
    </span>
  );
}
