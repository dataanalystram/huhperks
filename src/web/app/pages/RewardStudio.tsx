/**
 * Reward Studio (/app/reward/studio, 16 Dec 2026): the owner designs the premium reward moment for their card link.
 * Split screen: the visual canvas on the left (presets first, then Celebration, Redemption, Metal card, Advanced) and
 * a sticky, swipeable phone preview on the right. Save draft keeps work in progress in the tenant's own
 * `reward_studio` settings section; Publish writes `moment.studio` into a new programme revision (zod-validated on
 * the server). Shops that never publish keep the classic reward moment exactly as before.
 * The preview NEVER calls the redeem API, sends a message or touches Wallet (StudioPhone + RewardFlow are draw-only).
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import './reward-studio.css';
import { A } from '../../lib/router';
import { api } from '../../lib/api';
import { UI } from '../../../shared/ui-ids';
import { useShop } from '../shell';
import { useSaver } from '../ui';
import { draftFrom, isStampKind, publish, type StampCfg } from '../cardState';
import { rewardMoment, type RewardMoment } from '../../../shared/schemas/programs';
import { parseStudio } from '../../../shared/schemas/studio';
import { fillMoment } from '../../components/celebrate';
import { CelebrationLayer } from '../../premium/CelebrationLayer';
import { MetalCard } from '../../premium/MetalCard';
import { StudioPhone } from '../../premium/StudioPhone';
import type { FlowState } from '../../premium/RewardFlow';
import {
  CHECK_BACKGROUNDS, DORMANT_EVENTS, EFFECT_GROUPS, EFFECT_LABELS, EVENTS, EVENT_LABELS, FINISHES, FINISH_META, LIVE_EVENTS, PRESETS, STUDIO_EFFECTS,
  contrast, fromPreset, paletteFor, recommendFinish, studioFromLegacy, PARTICLE_MIN_CONTRAST,
  type CelebrationMode, type EventChoice, type Intensity, type PaletteMode, type StudioConfig, type StudioEffect, type StudioEvent,
} from '../../../shared/studio';

const ICONS: Record<StudioEffect, string> = {
  fireworks: 'M12 2v5m0 10v5M2 12h5m10 0h5M5 5l3 3m8 8 3 3M5 19l3-3m8-8 3-3',
  confetti: 'm3 20 4-10 7 7-11 3Zm9-12 2-3m3 6 3-2m-3 6 3 1M18 4a1 1 0 1 0 0 2 1 1 0 0 0 0-2',
  'gold-rain': 'M6 3v4M12 6v4M18 2v4M8 12v4M15 13v4M5 18v3M11 19v3M18 17v4',
  streamers: 'M3 21c4-6 2-10 6-12s4-6 8-6M7 21c3-4 6-5 8-9s4-5 6-5',
  'magic-stars': 'M11 3c0 5-2 7-7 7 5 0 7 2 7 7 0-5 2-7 7-7-5 0-7-2-7-7Zm8 12v6m-3-3h6',
  balloons: 'M9 3a5 6 0 1 1 0 12A5 6 0 1 1 9 3Zm0 12v6M16 6a3.5 4 0 1 1 0 8 3.5 4 0 1 1 0-8Zm0 8c0 3-2 4-2 7',
  petals: 'M12 3c3 3 3 6 0 9-3-3-3-6 0-9Zm0 9c3-1 6 0 8 3-3 2-6 1-8-3Zm0 0c-3-1-6 0-8 3 3 2 6 1 8-3Z',
  'shooting-stars': 'M20 4 9 15M17 3l-5 5M21 9l-5 5M8 16l-1 4-1-4-4-1 4-1 1-4 1 4 4 1Z',
  hearts: 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10Z',
  bubbles: 'M4 14a5 5 0 1 0 10 0 5 5 0 1 0-10 0ZM14 6a3 3 0 1 0 6 0 3 3 0 1 0-6 0ZM16 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0Z',
  coins: 'M5 8a7 3 0 1 0 14 0A7 3 0 1 0 5 8Zm0 0v8c0 1.7 3.1 3 7 3s7-1.3 7-3V8M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3',
  butterflies: 'M12 7v12M12 10C9 4 3 4 4 9s5 4 8 3m0-2c3-6 9-6 8-1s-5 4-8 3m0 0c-3 1-6 3-5 6s4 0 5-3m0 0c3 1 6 3 5 6s-4 0-5-3',
  aurora: 'M2 14c4-6 7 2 10-3s6-4 10 0M2 18c4-5 7 1 10-3s6-3 10 0M2 10c4-5 7 1 10-3s6-3 10 0',
  'light-burst': 'm12 2 2.4 6.4L21 6l-3.1 6 4.1 5-6.7.1L12 22l-3.3-4.9L2 17l4.1-5L3 6l6.6 2.4L12 2Z',
  snow: 'M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4l3 2 3-2M9 20l3-2 3 2',
  shamrocks: 'M12 12c-3-4-7-1-4 2 2 2 4 0 4-2Zm0 0c3-4 7-1 4 2-2 2-4 0-4-2Zm0 0c-4 0-5-6 0-6s4 6 0 6Zm0 0v9',
  pumpkins: 'M12 7c-6 0-8 3-8 7s3 6 8 6 8-2 8-6-2-7-8-7Zm0 0V4m0 3c-2 2-2 11 0 13m0-13c2 2 2 11 0 13',
  ghosts: 'M6 20V10a6 6 0 0 1 12 0v10l-2-2-2 2-2-2-2 2-2-2-2 2ZM10 10h.01M14 10h.01',
  ripple: 'M10 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M6 12a6 6 0 1 0 12 0 6 6 0 1 0-12 0M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0',
  stamp: 'M8 16h8l2 3H6l2-3Zm1-3v-2l1-2V6a2 2 0 0 1 4 0v3l1 2v2m-9 9h12',
  grand: 'M12 2v4M4.9 4.9l2.8 2.8M2 12h4M19.1 4.9l-2.8 2.8M22 12h-4M8 22l2-8h4l2 8M9 18h6',
};
const Line = ({ d, size = 22 }: { d: string; size?: number }) => <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
const MODES: [CelebrationMode, string][] = [['pick', 'My pick'], ['auto', 'Auto'], ['surprise', 'Surprise me'], ['seasonal', 'Seasonal'], ['none', 'None']];
const INTENSITIES: Intensity[] = ['low', 'medium', 'high'];
const PALETTES: [PaletteMode, string, string][] = [['brand', 'Match my brand', 'Your card colours plus their neighbours'], ['original', 'Original', 'Each effect in its own colours'], ['custom', 'Custom', 'Up to four colours you choose']];
const SECTIONS = [['celebration', 'Celebration'], ['redemption', 'Redemption'], ['card', 'Metal card'], ['advanced', 'Advanced']] as const;
type Section = (typeof SECTIONS)[number][0];
/** Order-independent comparison (the server returns keys in schema order). */
const canon = (v: unknown): unknown => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, canon((v as Record<string, unknown>)[k])])) : v);
const same = (a: unknown, b: unknown) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

/** Mount the tile's canvas only while it is on screen (IntersectionObserver); play on hover, focus or tap. */
function useOnScreen<T extends Element>() {
  const ref = useRef<T>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setOn(true); return; }
    const io = new IntersectionObserver((es) => setOn(es.some((e) => e.isIntersecting)), { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, on] as const;
}

function EffectTile({ effect, selected, colours, onPick, onPreview }: { effect: StudioEffect; selected: boolean; colours: string[]; onPick: () => void; onPreview: (e: StudioEffect | null) => void }) {
  const [ref, visible] = useOnScreen<HTMLButtonElement>();
  const [play, setPlay] = useState(0);
  const start = () => { setPlay((n) => n + 1); onPreview(effect); };
  return (
    <button
      ref={ref}
      type="button"
      className="rs-effect"
      aria-pressed={selected}
      data-effect={effect}
      data-hp-id={`${UI.rewardStudio.effect}-${effect}`}
      data-analytics="studio.effect.select"
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') start(); }}
      onPointerLeave={() => onPreview(null)}
      onFocus={start}
      onBlur={() => onPreview(null)}
      onClick={() => { onPick(); start(); }}
    >
      <span className="rs-effect-stage" aria-hidden="true">
        <Line d={ICONS[effect]} size={24} />
        {visible && <CelebrationLayer effect={effect} playKey={play} colours={colours} intensity="low" duration={2} maxParticles={70} zIndex={1} />}
      </span>
      <span className="rs-effect-name">{EFFECT_LABELS[effect]}</span>
    </button>
  );
}

function Segmented<T extends string>({ label, value, options, onChange, hpId }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void; hpId: string }) {
  return (
    <div className="rs-seg" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} data-hp-id={`${hpId}-${v}`} data-analytics={hpId} onClick={() => onChange(v)}>{text}</button>
      ))}
    </div>
  );
}
function Toggle({ label, help, checked, onChange, hpId }: { label: string; help?: string; checked: boolean; onChange: (v: boolean) => void; hpId: string }) {
  return (
    <label className="rs-toggle">
      <span><strong>{label}</strong>{help && <small>{help}</small>}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} data-hp-id={hpId} data-analytics={hpId} />
    </label>
  );
}
function Block({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  return (
    <section className="rs-block" aria-label={title}>
      <header><h3>{title}</h3>{sub && <p>{sub}</p>}</header>
      {children}
    </section>
  );
}

export default function RewardStudioPage() {
  const { tid, program, shopName, settings, setSettings, setProgram } = useShop();
  const rev = program!.revision!;
  const stampKind = isStampKind(rev.kind);
  const cfg = rev.config as StampCfg;
  const moment: RewardMoment = (cfg.moment ?? rewardMoment.parse({})) as RewardMoment;
  const published = useMemo(() => (moment as { studio?: unknown }).studio ? parseStudio((moment as { studio?: unknown }).studio) : null, [moment]);
  const draft = settings?.reward_studio?.draft ?? null;
  const design = rev.design;
  const [studio, setStudio] = useState<StudioConfig>(() => draft ?? published ?? studioFromLegacy(moment.effect, design.cardColor, design.stampColor));
  const [savedDraft, setSavedDraft] = useState<StudioConfig | null>(draft);
  const [section, setSection] = useState<Section>('celebration');
  const [state, setState] = useState<FlowState>('celebrating');
  const [playKey, setPlayKey] = useState(1);
  const [hover, setHover] = useState<StudioEffect | null>(null);
  const saver = useSaver();
  const rewardText = cfg.reward ?? rev.rewardText;
  const visits = cfg.stamps ?? rev.stampsRequired ?? 8;
  const rec = recommendFinish(design.cardColor, design.stampColor);
  const colours = { bg: design.cardColor, accent: design.stampColor };
  const palette = paletteFor(studio.palette.mode, design.cardColor, design.stampColor, studio.palette.custom, design.cardColor);
  const status = published && same(studio, published) ? 'Published' : savedDraft && same(studio, savedDraft) ? 'Draft saved' : 'Unsaved changes';
  const replay = () => setPlayKey((n) => n + 1);
  const change = (fn: (s: StudioConfig) => StudioConfig, replayIt = false) => {
    saver.setStatus(null);
    setStudio((s) => fn(structuredClone(s)));
    if (replayIt) { setState('celebrating'); replay(); }
  };
  const custom = (s: StudioConfig): StudioConfig => ({ ...s, preset: 'custom' });
  const sample = { name: 'Sam', visits, reward: rewardText };

  const saveDraft = () => saver.run(async () => {
    const r = await api<{ value: { draft: StudioConfig | null; savedAt: string | null } }>('PUT', `/api/t/${tid}/settings/reward_studio`, { value: { draft: studio, savedAt: new Date().toISOString() } });
    setSavedDraft(r.value.draft);
    if (settings) setSettings({ ...settings, reward_studio: r.value });
  }, 'Draft saved. Customers still see what you published.');
  const doPublish = (next: StudioConfig | null) => saver.run(async () => {
    const d = draftFrom(rev);
    const m = { ...moment } as RewardMoment & { studio?: StudioConfig };
    if (next) m.studio = next; else delete m.studio;
    (d.config as StampCfg).moment = m as RewardMoment;
    setProgram(await publish(tid, program!, d));
    if (!next) setStudio(studioFromLegacy(moment.effect, design.cardColor, design.stampColor));
    // The programme revision is already committed. A failed draft cleanup is not a failed publish.
    const publishedMessage = next ? 'Published. The next full card plays it.' : 'Back to the classic reward moment.';
    if (!savedDraft) return publishedMessage;
    try {
      await api('PUT', `/api/t/${tid}/settings/reward_studio`, { value: { draft: null, savedAt: null }, ifSavedAt: settings?.reward_studio?.savedAt ?? null });
      setSavedDraft(null);
      if (settings) setSettings({ ...settings, reward_studio: { draft: null, savedAt: null } });
      return publishedMessage;
    } catch {
      return `${publishedMessage} The saved draft was kept. Reload to review it.`;
    }
  }, (result) => String(result));

  // contrast check of the celebration colours on the three customer screens
  const checks = (Object.entries(CHECK_BACKGROUNDS) as [keyof typeof CHECK_BACKGROUNDS, string][]).map(([k, bg]) => {
    const cs = paletteFor(studio.palette.mode, design.cardColor, design.stampColor, studio.palette.custom, bg);
    return { k, ok: studio.palette.mode === 'original' || cs.every((c) => contrast(c, bg) >= PARTICLE_MIN_CONTRAST) };
  });
  const effectChoice = (e: StudioEffect) => change((s) => custom({ ...s, celebration: { ...s.celebration, effect: e, mode: s.celebration.mode === 'none' || s.celebration.mode === 'auto' ? 'pick' : s.celebration.mode } }), true);

  return (
    <div className="rs-page" data-hp-id={UI.rewardStudio.page} style={{ ['--rs-shop' as string]: design.cardColor } as CSSProperties}>
      <header className="rs-head">
        <div>
          <A className="rs-back" href="/app/reward" data-hp-id={UI.rewardStudio.back}>‹ Reward moment</A>
          <h1 id="rs-title">Reward Studio</h1>
          <p className="rs-lede">The moment a full card becomes a reward: the celebration, the swipe, and the metal card your staff check.</p>
        </div>
        <div className="rs-actions">
          <span className="rs-status" role="status" data-hp-id={UI.rewardStudio.status} data-state={status === 'Published' ? 'published' : status === 'Draft saved' ? 'draft' : 'dirty'}>{saver.status?.text ?? status}</span>
          <button type="button" className="rs-btn rs-btn--ghost" disabled={saver.busy || !stampKind || status === 'Draft saved'} onClick={saveDraft} data-hp-id={UI.rewardStudio.saveDraft} data-analytics="studio.save-draft">Save draft</button>
          <button type="button" className="rs-btn rs-btn--primary" disabled={saver.busy || !stampKind || status === 'Published'} onClick={() => doPublish(studio)} data-hp-id={UI.rewardStudio.publish} data-analytics="studio.publish">Publish</button>
        </div>
      </header>
      {!stampKind && <p className="rs-note rs-note--warn">The Reward Studio is for stamp and spin cards. Your card has no full-card reward.</p>}

      <div className="rs-presets" role="radiogroup" aria-label="One-click looks">
        {PRESETS.map((p) => (
          <button key={p.id} type="button" role="radio" aria-checked={studio.preset === p.id} className="rs-preset" data-hp-id={`${UI.rewardStudio.preset}-${p.id}`} data-analytics="studio.preset.select" onClick={() => change((s) => fromPreset(p.id, s), true)}>
            <span className="rs-preset-card"><MetalCard variant="thumb" finish={p.finish} shopName={shopName} reward={rewardText} seal pattern={false} logoUrl={rev.logoUrl} /></span>
            <span className="rs-preset-text" title={p.line}><strong>{p.label}</strong><small>{EFFECT_LABELS[p.effect]}</small></span>
          </button>
        ))}
      </div>

      <div className="rs-split">
        <div className="rs-canvas">
          <div className="rs-tabs" role="tablist" aria-label="Studio sections">
            {SECTIONS.map(([id, label]) => (
              <button key={id} type="button" role="tab" id={`rs-tab-${id}`} aria-selected={section === id} aria-controls={`rs-panel-${id}`} data-hp-id={`${UI.rewardStudio.section}-${id}`} data-analytics="studio.section" onClick={() => setSection(id)}>{label}</button>
            ))}
          </div>
          <div className="rs-panel" role="tabpanel" id={`rs-panel-${section}`} aria-labelledby={`rs-tab-${section}`} tabIndex={0}>
            {section === 'celebration' && (
              <>
                <Block title="How it plays" sub="Auto picks for each moment and the season. None keeps it calm.">
                  <Segmented label="Celebration mode" value={studio.celebration.mode} options={MODES} hpId={UI.rewardStudio.mode} onChange={(v) => change((s) => custom({ ...s, celebration: { ...s.celebration, mode: v } }), true)} />
                </Block>
                <Block title="Effects" sub="Hover or tap to preview on the phone. Every effect respects reduced motion.">
                  {EFFECT_GROUPS.map((g) => (
                    <div key={g.id} className="rs-group">
                      <h4>{g.label}</h4>
                      <div className="rs-effects">
                        {g.effects.map((e) => <EffectTile key={e} effect={e} selected={studio.celebration.mode !== 'none' && studio.celebration.effect === e} colours={palette} onPick={() => effectChoice(e)} onPreview={(x) => { setHover(x); if (x) { setState('celebrating'); replay(); } }} />)}
                      </div>
                    </div>
                  ))}
                </Block>
                <Block title="Feel">
                  <div className="rs-row">
                    <span className="rs-label">Intensity</span>
                    <Segmented label="Intensity" value={studio.celebration.intensity} options={INTENSITIES.map((i) => [i, i[0]!.toUpperCase() + i.slice(1)])} hpId={UI.rewardStudio.intensity} onChange={(v) => change((s) => custom({ ...s, celebration: { ...s.celebration, intensity: v } }), true)} />
                  </div>
                  <label className="rs-row">
                    <span className="rs-label">Length <output>{studio.celebration.duration} s</output></span>
                    <input type="range" min={2} max={8} step={1} value={studio.celebration.duration} onChange={(e) => change((s) => custom({ ...s, celebration: { ...s.celebration, duration: Number(e.target.value) } }))} onPointerUp={() => { setState('celebrating'); replay(); }} data-hp-id={UI.rewardStudio.duration} data-analytics={UI.rewardStudio.duration} />
                  </label>
                  <Toggle label="Haptics" help="A short buzz on phones that support it (Android). Never under reduced motion." checked={studio.celebration.haptics} onChange={(v) => change((s) => custom({ ...s, celebration: { ...s.celebration, haptics: v } }))} hpId={UI.rewardStudio.haptics} />
                  <Toggle label="Sound" help="Off by default. No sounds ship yet, so this only keeps your choice." checked={studio.celebration.sound} onChange={(v) => change((s) => ({ ...s, celebration: { ...s.celebration, sound: v } }))} hpId={UI.rewardStudio.sound} />
                </Block>
                <Block title="Colours" sub="Metal stays metal: gold rain, coins, bubbles and firework cores keep their material.">
                  <div className="rs-palettes" role="radiogroup" aria-label="Celebration colours">
                    {PALETTES.map(([m, label, help]) => (
                      <button key={m} type="button" role="radio" aria-checked={studio.palette.mode === m} className="rs-palette" data-hp-id={`${UI.rewardStudio.palette}-${m}`} data-analytics="studio.palette" onClick={() => change((s) => custom({ ...s, palette: { ...s.palette, mode: m, custom: m === 'custom' && s.palette.custom.length === 0 ? [design.stampColor, design.cardColor] : s.palette.custom } }), true)}>
                        <span className="rs-swatches" aria-hidden="true">{(m === 'original' ? ['#A88BE8', '#D9ED9E', '#F2BF75', '#E9A1BD'] : paletteFor(m, design.cardColor, design.stampColor, m === 'custom' ? (studio.palette.custom.length ? studio.palette.custom : [design.stampColor, design.cardColor]) : [], '#FFFFFF').slice(0, 4)).map((c, i) => <i key={i} style={{ background: c }} />)}</span>
                        <strong>{label}</strong><small>{help}</small>
                      </button>
                    ))}
                  </div>
                  {studio.palette.mode === 'custom' && (
                    <div className="rs-custom">
                      {[0, 1, 2, 3].map((i) => (
                        <label key={i}><span className="k-sr">Colour {i + 1}</span>
                          <input type="color" value={studio.palette.custom[i] ?? '#A88BE8'} data-hp-id={`${UI.rewardStudio.palette}-custom-${i + 1}`} onChange={(e) => change((s) => { const c = [...s.palette.custom]; c[i] = e.target.value.toUpperCase(); return custom({ ...s, palette: { ...s.palette, custom: c.filter(Boolean).slice(0, 4) } }); })} />
                        </label>
                      ))}
                    </div>
                  )}
                  <p className="rs-check" data-testid="studio-contrast">
                    Checked on light, dark and photo screens: {checks.every((c) => c.ok) ? 'every colour stands out.' : `colours too close to the ${checks.filter((c) => !c.ok).map((c) => c.k).join(' and ')} screen are lifted automatically.`}
                  </p>
                </Block>
              </>
            )}
            {section === 'redemption' && (
              <>
                <Block title="The swipe" sub="Customers swipe at the counter. A button does the same for keyboards and screen readers.">
                  <dl className="rs-facts">
                    <div><dt>Customers can swipe</dt><dd>{moment.selfRedeem ? 'On' : 'Off: staff hand rewards over at the counter'}</dd></div>
                    <div><dt>Ticket is valid for</dt><dd>15 minutes after the swipe (your current ticket rule)</dd></div>
                    <div><dt>Thank-you stamps</dt><dd>{moment.thankYouStamps > 0 ? `${moment.thankYouStamps} on their next card` : 'None'}</dd></div>
                    <div><dt>Headline</dt><dd>{fillMoment(moment.headline, sample)}</dd></div>
                  </dl>
                  <p className="rs-note">Change the swipe setting, headline and thank-you stamps on <A href="/app/reward">Reward moment</A>.</p>
                </Block>
                <Block title="What happens">
                  <ol className="rs-steps">
                    <li><strong>Celebration</strong> plays once per reward, full screen.</li>
                    <li><strong>The reward</strong> with Swipe to use, or Keep for later.</li>
                    <li><strong>Checking with the shop</strong> until the server confirms. Nothing shows as used before then.</li>
                    <li><strong>The metal card</strong> with a live clock and a reference your staff can check at the counter.</li>
                  </ol>
                </Block>
                <Block title="Haptics on the swipe">
                  <Toggle label="Buzz when the swipe commits" help="Uses the same haptics setting as the celebration." checked={studio.celebration.haptics} onChange={(v) => change((s) => custom({ ...s, celebration: { ...s.celebration, haptics: v } }))} hpId={`${UI.rewardStudio.haptics}-swipe`} />
                </Block>
              </>
            )}
            {section === 'card' && (
              <>
                <Block title="Finish" sub={`Recommended for your colours: ${FINISH_META[rec.finish].label}. ${rec.reason}`}>
                  <div className="rs-finishes" role="radiogroup" aria-label="Metal finish">
                    {FINISHES.map((f) => (
                      <button key={f} type="button" role="radio" aria-checked={studio.card.finish === f} className="rs-finish" data-hp-id={`${UI.rewardStudio.finish}-${f}`} data-analytics="studio.finish.select" onClick={() => { change((s) => custom({ ...s, card: { ...s.card, finish: f } })); setState('redeemed'); }}>
                        <MetalCard variant="thumb" finish={f} shopName={shopName} reward={rewardText} seal={studio.card.seal} pattern={studio.card.pattern} patternSeed={shopName} logoUrl={rev.logoUrl} />
                        <span className="rs-finish-name">{FINISH_META[f].label}{f === rec.finish && <small> · recommended</small>}</span>
                      </button>
                    ))}
                  </div>
                </Block>
                <Block title="Details">
                  <Toggle label="Signature seal" help={rev.logoUrl ? 'Your logo, embossed in the metal.' : 'Your initials, embossed in the metal. Add a logo on Your card to use it here.'} checked={studio.card.seal} onChange={(v) => { change((s) => custom({ ...s, card: { ...s.card, seal: v } })); setState('redeemed'); }} hpId={UI.rewardStudio.seal} />
                  <Toggle label="Engraved pattern" help="Fine geometric lines, the same for your shop every time." checked={studio.card.pattern} onChange={(v) => { change((s) => custom({ ...s, card: { ...s.card, pattern: v } })); setState('redeemed'); }} hpId={UI.rewardStudio.pattern} />
                  <p className="rs-note">No card number and no chip: it reads as your reward, never as a bank card.</p>
                </Block>
              </>
            )}
            {section === 'advanced' && (
              <>
                <Block title="Moments" sub="Simple plays a small effect for progress and your celebration for the unlock. Advanced lets you set each one.">
                  <Segmented label="Moments" value={studio.events.mode} options={[['simple', 'Simple'], ['advanced', 'Advanced']]} hpId={UI.rewardStudio.events} onChange={(v) => change((s) => custom({ ...s, events: { ...s.events, mode: v } }))} />
                  {studio.events.mode === 'advanced' && (
                    <table className="rs-events">
                      <thead><tr><th scope="col">Moment</th><th scope="col">Effect</th><th scope="col">Intensity</th></tr></thead>
                      <tbody>
                        {EVENTS.map((ev: StudioEvent) => {
                          const o = studio.events.overrides[ev] ?? { effect: 'auto' as EventChoice, intensity: 'medium' as Intensity };
                          const dormant = DORMANT_EVENTS.includes(ev);
                          const set = (patch: Partial<typeof o>) => change((s) => custom({ ...s, events: { ...s.events, overrides: { ...s.events.overrides, [ev]: { ...o, ...patch } } } }));
                          return (
                            <tr key={ev} data-dormant={dormant || undefined}>
                              <th scope="row">{EVENT_LABELS[ev]}{dormant && <small>Saved for later: HuhPerks does not see this moment yet.</small>}{ev === 'redeemed' && <small>Gentle effects only after a reward is used.</small>}</th>
                              <td>
                                <select aria-label={`${EVENT_LABELS[ev]} effect`} value={o.effect} onChange={(e) => set({ effect: e.target.value as EventChoice })} data-hp-id={`${UI.rewardStudio.events}-${ev.replace(/_/g, '-')}-effect`}>
                                  <option value="auto">Auto</option><option value="none">None</option>
                                  {(ev === 'redeemed' ? (['ripple', 'light-burst', 'magic-stars'] as StudioEffect[]) : [...STUDIO_EFFECTS]).map((e) => <option key={e} value={e}>{EFFECT_LABELS[e]}</option>)}
                                </select>
                              </td>
                              <td>
                                <select aria-label={`${EVENT_LABELS[ev]} intensity`} disabled={ev === 'redeemed'} value={ev === 'redeemed' ? 'low' : o.intensity} onChange={(e) => set({ intensity: e.target.value as Intensity })} data-hp-id={`${UI.rewardStudio.events}-${ev.replace(/_/g, '-')}-intensity`}>
                                  {INTENSITIES.map((i) => <option key={i} value={i}>{i[0]!.toUpperCase() + i.slice(1)}</option>)}
                                </select>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                  <p className="rs-note">Live now: {LIVE_EVENTS.map((e) => EVENT_LABELS[e]).join(', ')}. Birthday and anniversary are saved and wait until HuhPerks can tell the card about them.</p>
                </Block>
                {published && (
                  <Block title="Classic reward moment" sub="Customers see the reward moment you had before the studio.">
                    <button type="button" className="rs-btn rs-btn--ghost" disabled={saver.busy} onClick={() => doPublish(null)} data-hp-id={UI.rewardStudio.classic}>Go back to the classic moment</button>
                  </Block>
                )}
              </>
            )}
          </div>
        </div>
        <aside className="rs-preview" aria-label="Phone preview" data-hp-id={UI.rewardStudio.preview.phone}>
          <StudioPhone
            studio={studio}
            shopName={shopName}
            logoUrl={rev.logoUrl}
            reward={rewardText}
            firstName="Sam"
            headline={fillMoment(moment.headline, sample)}
            message={fillMoment(moment.message, sample)}
            selfRedeem={moment.selfRedeem}
            thankYouStamps={moment.thankYouStamps}
            stampCount={visits}
            colours={colours}
            patternSeed={shopName}
            state={state}
            onState={setState}
            playKey={playKey}
            onReplay={replay}
            hoverEffect={hover}
          />
        </aside>
      </div>
    </div>
  );
}
