/** Card sub-pages: What they earn (/app/programs), When it is full (/app/reward), Join page (/app/join-page), Posters (/app/poster). */
import { useEffect, useRef, useState } from 'react';
import { A } from '../../lib/router';
import { api } from '../../lib/api';
import { UI } from '../../../shared/ui-ids';
import { useCurrency, useShop } from '../shell';
import { Field, Hero, Icon, Options, Status, Stepper, Switch, useApi, useSaver } from '../ui';
import { NotifyCounter } from './Messages';
import { WALLET_LIMITS, notificationTitle, programTitle } from '../../../shared/wallet-rules';
import { Glyph, Pass } from '../pass';
import { draftFrom, isStampKind, publish, type StampCfg } from '../cardState';
import { fillPlaceholders, lowerFirst, KIND_META } from '../../../shared/card-model';
import type { EarnRules, RewardMoment } from '../../../shared/schemas/programs';
import type { Settings } from '../../../shared/schemas/settings';
import { RewardMoment as MomentSheet, Burst, type Effect } from '../../components/celebrate';
import { celebrationColours } from '../../../shared/schemas/design';
import { StudioFrame } from '../desk/studio';
import { celebrationOptions, fromProto, momentPanelHtml, rewardCoreEffects, rewardExtraEffects, rewardLineIcon, toProto, type MomentCard, type MomentCopy, type MomentStage, type ProtoEffect } from '../desk/protoMoment';
import { useSampleMember } from './Card';
import { startSelectControls } from '../desk/selectControls';
import { JOIN_LIMITS, customerJoinPhoneMarkup, daysIn, joinInstagram, joinOptions, joinSettingsFrom, joinSettingsTo, joinSuccessMarkup, joinWidgetCode, joinWidgetHints, joinWidgetOptions, joinWidgetPreview, merchantBranding, type JoinCard, type JoinSettings, type JoinWidget } from '../desk/protoJoin';
import { readPreviewPlatform, rememberPreviewPlatform, usePreviewPlatform } from '../previewPlatform';
import '../desk/proto.css';
import '../../components/lottie.css';
import { playAll, prefetchLottie } from '../../lib/lottie';
import { lottieFor } from '../../lib/lottie-manifest';
import { OLD_DEFAULT_WELCOME, defaultWelcome } from '../../../shared/join-welcome';
import '../desk/studio.css';
import '../desk/join.css';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_LONG = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];

function NextLink({ href, label }: { href: string; label: string }) {
  return (
    <A className="k-nextlink" href={href}>
      <small>Next</small>
      <span>{label} <Icon name="next" size={18} /></span>
    </A>
  );
}

// ================================================================== What they earn
export function ProgramsPage() {
  const { code, symbol: cur } = useCurrency();
  const { tid, program, setProgram, settings, setSettings } = useShop();
  const rev = program!.revision!;
  const stampKind = isStampKind(rev.kind);
  const cfg = rev.config as StampCfg;
  // D2: the wait between stamps is the SHOP's counter setting (Shop details > Counter); this stepper edits the same
  // value in whole hours. A custom minutes value set in Shop details shows rounded here.
  const shopWait = settings?.counter?.cooldownMinutes;
  const [e, setE] = useState<EarnRules>(() => {
    const x = structuredClone(stampKind ? cfg.earn : ({} as EarnRules));
    if (stampKind && shopWait !== null && shopWait !== undefined) x.cooldownHours = Math.min(72, Math.round(shopWait / 60));
    return x;
  });
  const saver = useSaver();
  if (!stampKind) {
    return (
      <section>
        <Hero title="What they earn" sub={`${KIND_META[rev.kind].name} cards set how customers earn in the card designer.`} back={['/app/card', 'Card']} navy />
        <div className="k-tile"><p>Earning rules on this page apply to stamp cards. <A className="k-link" href="/app/card/design">Open the card designer</A> to change how your {KIND_META[rev.kind].name.toLowerCase()} card works.</p></div>
      </section>
    );
  }
  const reward = rev.kind === 'spin' ? cfg.line ?? 'a spin' : cfg.reward;
  const summary = [
    `${cfg.stamps} stamps for ${lowerFirst(reward)}`,
    e.model === 'per_visit' ? '1 stamp per visit' : e.model === 'per_item' ? '1 stamp per item' : `1 stamp per ${cur}${e.amountPerStampCents / 100} spent`,
    ...(e.doubleDays.length ? [`Double stamps on ${e.doubleDays.map((d) => DAY_LONG[d]).join(', ')}`] : []),
    ...(e.vip.on ? [`Silver after ${e.vip.silverAfter} visits, Gold after ${e.vip.goldAfter}`] : []),
    ...(e.passes.length ? [`${e.passes.length} prepaid ${e.passes.length === 1 ? 'pass' : 'passes'} on sale`] : []),
  ];
  const save = () =>
    saver.run(async () => {
      const d = draftFrom(rev);
      (d.config as StampCfg).earn = e;
      const p = await publish(tid, program!, d);
      setProgram(p);
      const keepMinutes = shopWait !== null && shopWait !== undefined && Math.round(shopWait / 60) === e.cooldownHours;
      if (!keepMinutes) {
        const r = await api<{ value: { cooldownMinutes: number | null } }>('PUT', `/api/t/${tid}/settings/counter`, { value: { cooldownMinutes: e.cooldownHours * 60 } });
        if (settings) setSettings({ ...settings, counter: r.value });
      }
    }, 'Saved. Wallet cards update in a minute.');
  const set = (fn: (x: EarnRules) => void) => setE((x) => { const y = structuredClone(x); fn(y); return y; });
  return (
    <section aria-labelledby="prog-title">
      <Hero title="What they earn" sub="How customers earn stamps, double stamp days, VIP levels and prepaid passes." back={['/app/card', 'Card']} navy />
      <div className="k-sidegrid">
        <div className="k-stack-col">
          <article className="k-tile">
            <h2 className="k-tile-label" id="prog-title">How customers earn stamps</h2>
            <p className="k-help">You can change it any time.</p>
            <Options label="How customers earn stamps" navy value={e.model} onChange={(v) => set((x) => (x.model = v))} options={[
              ['per_visit', 'Per visit', 'One stamp each time they come in. Cafés, bakeries, barbers.'],
              ['per_item', 'Per item', 'Staff tap +1, +2 or +3 for what they buy. Bubble tea, juice, car washes.'],
              ['per_amount', 'Per amount spent', 'Staff type the bill and the stamps follow. Restaurants, salons, shops.'],
            ]} />
            <span className="k-grid2">
              {e.model === 'per_amount' && (
                <Field label={`Amount for one stamp (${code})`} help={`A ${cur}${(e.amountPerStampCents / 100) * 3} bill gives 3 stamps.`}>
                  <Stepper label="Amount for one stamp" value={e.amountPerStampCents / 100} min={1} max={100} onChange={(v) => set((x) => (x.amountPerStampCents = v * 100))} unit={(v) => `${cur}${v}`} />
                </Field>
              )}
              <Field label="Wait between stamps" help="Hours before the same card can be stamped again.">
                <Stepper label="Wait between stamps in hours" value={e.cooldownHours} min={0} max={72} onChange={(v) => set((x) => (x.cooldownHours = v))} unit={(v) => `${v} h`} />
              </Field>
            </span>
            {e.cooldownHours > 0 && (
              <>
                <h3 className="k-tile-label">A second stamp within {e.cooldownHours} {e.cooldownHours === 1 ? 'hour' : 'hours'}</h3>
                <p className="k-help">Whoever scans the card sees when it was last stamped. Choose who can stamp it again.</p>
                <Options label="Who can stamp again" navy cols={2} value={e.restampBy} onChange={(v) => set((x) => (x.restampBy = v))} options={[
                  ['manager', 'The owner', 'Staff are asked to fetch you. Nobody else can stamp it again.'],
                  ['anyone', 'Anyone at the counter', 'Everyone at the counter is asked "Stamp again?" and can confirm with one tap.'],
                ]} />
              </>
            )}
          </article>
          <article className="k-tile">
            <h2 className="k-tile-label">Double stamp days</h2>
            <p className="k-help">Every stamp counts twice on these days.</p>
            <span className="k-days" role="group" aria-label="Double stamp days">
              {DAYS.map((d, i) => (
                <button key={d} type="button" aria-pressed={e.doubleDays.includes(i)} onClick={() => set((x) => (x.doubleDays = x.doubleDays.includes(i) ? x.doubleDays.filter((y) => y !== i) : [...x.doubleDays, i].sort()))}>{d}</button>
              ))}
            </span>
          </article>
          <article className="k-tile">
            <Switch label="VIP levels" sub="Regulars move up to Silver and Gold by visits, each with a perk." checked={e.vip.on} onChange={(v) => set((x) => (x.vip.on = v))} />
            {e.vip.on && (
              <span className="k-grid2">
                {(['silver', 'gold'] as const).map((lvl) => (
                  <span key={lvl} className="k-subtile" style={{ background: 'var(--k-bg)' }}>
                    <span className="k-badge" style={{ background: lvl === 'silver' ? '#d8d8d8' : '#f2c94c', alignSelf: 'flex-start' }}>{lvl === 'silver' ? 'Silver' : 'Gold'}</span>
                    <Field label="After visits"><Stepper label={`${lvl} after visits`} value={lvl === 'silver' ? e.vip.silverAfter : e.vip.goldAfter} min={lvl === 'silver' ? 2 : e.vip.silverAfter + 1} max={1000} onChange={(v) => set((x) => (lvl === 'silver' ? (x.vip.silverAfter = v) : (x.vip.goldAfter = v)))} /></Field>
                    <Field label="Perk"><input className="k-input" maxLength={60} value={lvl === 'silver' ? e.vip.silverPerk : e.vip.goldPerk} onChange={(ev) => set((x) => (lvl === 'silver' ? (x.vip.silverPerk = ev.target.value) : (x.vip.goldPerk = ev.target.value)))} /></Field>
                  </span>
                ))}
              </span>
            )}
          </article>
          <article className="k-tile">
            <h2 className="k-tile-label">Prepaid passes</h2>
            <p className="k-help">Sell a pack upfront, like 10 coffees for the price of 9.</p>
            {e.passes.length === 0 && <p className="k-empty">No passes yet.</p>}
            {e.passes.map((p, i) => (
              <span key={i} className="k-prizerow">
                <Field label="Name"><input className="k-input" maxLength={40} value={p.name} onChange={(ev) => set((x) => (x.passes[i]!.name = ev.target.value))} /></Field>
                <Field label="Visits"><input className="k-input" type="number" min={1} max={100} value={p.visits} onChange={(ev) => set((x) => (x.passes[i]!.visits = Math.max(1, Math.min(100, Number(ev.target.value) || 1))))} /></Field>
                <Field label={`Price (${code})`}><input className="k-input" type="number" min={0} value={p.priceCents == null ? '' : p.priceCents / 100} onChange={(ev) => set((x) => (x.passes[i]!.priceCents = ev.target.value ? Math.round(Number(ev.target.value) * 100) : null))} /></Field>
                <span className="k-help">{p.priceCents ? `${cur}${(p.priceCents / 100 / p.visits).toFixed(2)} per visit` : 'Not sold yet'}</span>
                <button type="button" className="k-link" onClick={() => set((x) => x.passes.splice(i, 1))}>Remove</button>
              </span>
            ))}
            <span className="k-actions"><button type="button" className="k-btn" disabled={e.passes.length >= 5} onClick={() => set((x) => x.passes.push({ name: '10 visit pass', visits: 10, priceCents: null }))}><Icon name="plus" size={18} /> Add a pass</button></span>
            <p className="k-help">Selling passes at the counter comes with the prepaid kinds; they are saved here as part of your plan.</p>
          </article>
        </div>
        <aside className="k-stack-col k-sticky">
          <article className="k-tile k-tile--navy">
            <small className="k-eyebrow">What customers see</small>
            <ul className="k-bullets">{summary.map((s) => <li key={s}>{s}</li>)}</ul>
            <p className="k-help">Shown on the back of every card.</p>
          </article>
          <span className="k-actions">
            <button type="button" className="k-btn k-btn--lime" disabled={saver.busy || (e.vip.on && e.vip.goldAfter <= e.vip.silverAfter)} onClick={save}>Save programs</button>
            <Status text={saver.status?.text ?? null} error={saver.status?.error} />
          </span>
          <NextLink href="/app/reward" label="When it is full" />
        </aside>
      </div>
    </section>
  );
}

// ================================================================== When it is full
/**
 * "When it is full" shows what Google Wallet really does when the last stamp lands, nothing more:
 *  1. the hero switches to the full-card picture (the same PNG the server sends; no animation is shown because Google
 *     documents still images and HuhPerks has not seen a GIF animate on a device yet: HERO_MOTION_CONFIRMED_ON_DEVICE),
 *  2. a "Rewards 1" field appears next to Stamps,
 *  3. the shop's reward-ready message is added to the pass (a notification outside quiet hours, within Google's
 *     3-per-pass-per-day limit; otherwise added quietly). Saved as the reward_ready automation.
 * v3.2: the confetti / fireworks "effect" picker is back, but only for HuhPerks' OWN card page (web only, labelled
 * as such): the customer's /card page plays it once per full card, and the customer may swipe to use the reward
 * (shop setting), which shows a live ticket the staff check. Plus thank-you stamps on the next card.
 */
/** Ram's nine effects (desk.js celebrationOptions + rewardEffectIcons, origin/main 91fe8c2): five core, four extras. */
const EFFECTS: Record<Effect, { name: string; icon: string }> = {
  confetti: { name: 'Confetti', icon: 'm3 20 4-10 7 7-11 3Zm9-12 2-3m3 6 3-2m-3 6 3 1M18 4a1 1 0 1 0 0 2 1 1 0 0 0 0-2' },
  stamp_rain: { name: 'Stamp rain', icon: 'M12 14a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM17 3v6m-2-2 2 2 2-2m-11-3v3m5 13h6m-3-7v4' },
  fireworks: { name: 'Fireworks', icon: 'M12 2v5m0 10v5M2 12h5m10 0h5M5 5l3 3m8 8 3 3M5 19l3-3m8-8 3-3' },
  sparkle: { name: 'Sparkle', icon: 'M11 3c0 5-2 7-7 7 5 0 7 2 7 7 0-5 2-7 7-7-5 0-7-2-7-7Zm8 12v6m-3-3h6' },
  burst: { name: 'Burst', icon: 'm12 2 2.4 6.4L21 6l-3.1 6 4.1 5-6.7.1L12 22l-3.3-4.9L2 17l4.1-5L3 6l6.6 2.4L12 2Z' },
  finale: { name: 'Arcade Finale', icon: 'M20 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-12 7-2 4 6-2 6 2-2-4m-7-7 2 2 4-4' },
  foil: { name: 'Foil stamp', icon: 'M8 16h8l2 3H6l2-3Zm1-3v-2l1-2V6a2 2 0 0 1 4 0v3l1 2v2m-9 9h12' },
  arcade: { name: 'Level up', icon: 'M12 3l7 7h-5v7h-4v-7H5l7-7ZM5 21h14' },
  quiet: { name: 'Quiet gold seal', icon: 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-11 0 2 2 4-4' },
};
const CORE_EFFECTS: Effect[] = ['confetti', 'stamp_rain', 'fireworks', 'sparkle', 'burst'];
const EXTRA_EFFECTS: Effect[] = ['finale', 'foil', 'arcade', 'quiet'];
const TOKENS: [string, string][] = [['name', 'Their first name'], ['visits', 'Number of visits'], ['reward', 'Your reward']];
export const effectName = (e: string | undefined) => (e && e in EFFECTS ? EFFECTS[e as Effect].name : 'Confetti');
const LineIcon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
interface Auto { enabled: boolean; config: { message: string; bonusStamps?: number } }

export function RewardPage() {
  const { tid, program, shopName, settings, setProgram } = useShop();
  const rev = program!.revision!;
  const stampKind = isStampKind(rev.kind);
  const cfg = rev.config as StampCfg;
  const visits = cfg.stamps ?? rev.stampsRequired ?? 8;
  const rewardText = cfg.reward ?? rev.rewardText;
  const data = useApi<{ automations: Record<string, Auto> | null }>(`/api/t/${tid}/settings`);
  const [rr, setRr] = useState<Auto | null>(null);
  const [wallet, setWallet] = usePreviewPlatform();
  const saver = useSaver();
  const auto = rr ?? data.data?.automations?.reward_ready ?? null;
  const msg = auto?.config.message ?? '';
  const max = WALLET_LIMITS.notifyExpanded - 1;
  const set = (a: Auto) => { saver.setStatus(null); setRr(a); };
  // The pass message on the Google preview, the way the prototype shows Wallet messages on a pass (studioFrame notices ->
  // .hp-pass-updates). Google only: the reward_ready message goes to Google Wallet passes. Never more than the 79
  // characters the pass takes (WALLET_LIMITS.notifyExpanded - 1); saving longer text is blocked below.
  const passMessage = wallet === 'google' && auto?.enabled && msg.trim() ? [{ kicker: 'SHOP UPDATE', title: notificationTitle(shopName), text: msg.trim().slice(0, max) }] : undefined;
  const save = () => saver.run(async () => {
    const r = await api<Auto>('PUT', `/api/t/${tid}/automations/reward_ready`, { enabled: auto!.enabled, config: { ...auto!.config, message: msg.trim() } });
    setRr(r);
  }, auto?.enabled ? 'Saved. The next full card gets this message.' : 'Saved. Full cards will not get a message.');
  const links = [settings?.details?.address ? 'Find Us' : null, rev.bookingUrl ? 'Book A Visit' : null, 'Privacy'].filter(Boolean) as string[];
  const [mo, setMo] = useState<RewardMoment>(() => structuredClone(cfg.moment ?? { effect: 'finale', headline: '{name}, you made it!', message: 'Thanks for coming back {visits} times. Your reward: {reward}.', thankYouStamps: 0, selfRedeem: false }) as RewardMoment);
  const webSaver = useSaver();
  const dirty = JSON.stringify(mo) !== JSON.stringify(cfg.moment ?? null);
  const saveWeb = () => webSaver.run(async () => {
    const d = draftFrom(rev);
    (d.config as StampCfg).moment = mo;
    setProgram(await publish(tid, program!, d));
  }, 'Saved. The next full card plays it.');
  const setM = (fn: (x: RewardMoment) => void) => { webSaver.setStatus(null); setMo((x) => { const y = structuredClone(x); fn(y); return y; }); };
  const msgRef = useRef<HTMLTextAreaElement>(null);
  const insert = (token: string) => {
    const el = msgRef.current, t = `{${token}}`;
    const at = el?.selectionStart ?? mo.message.length, to = el?.selectionEnd ?? at;
    const next = (mo.message.slice(0, at) + t + mo.message.slice(to)).slice(0, 200);
    setM((x) => { x.message = next; });
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(at + t.length, at + t.length); });
  };
  const [stage, setStage] = useState<MomentStage>('reveal');
  const [anim, setAnim] = useState<{ n: number; on: boolean; focus?: 'swipe' | 'play' }>({ n: 0, on: false });
  const [receiptAt, setReceiptAt] = useState<Date | null>(null);
  const who = useSampleMember(tid);
  const person = who.name === 'Sample member' ? 'Sam' : who.name.split(/\s+/)[0]!;
  const pe = toProto(mo.effect);
  const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const play = (st: MomentStage = 'reveal', focus = false) => { setStage(st); setAnim((a) => ({ n: a.n + 1, on: st === 'reveal', focus: focus ? 'swipe' : undefined })); };
  // Prototype click handler (desk.js): choosing an effect redraws the phone and plays its reveal.
  const choose = (e: ProtoEffect) => { setM((x) => { x.effect = fromProto(e) as RewardMoment['effect']; }); play('reveal'); };
  const effectButtons = (keys: ProtoEffect[]) => keys.map((k) => (
    <button key={k} type="button" data-celebration-choice={k} data-hp-id={`reward.effect.${k}`} aria-pressed={pe === k} onClick={() => choose(k)}>
      <span className="full-choice-icon" dangerouslySetInnerHTML={{ __html: rewardLineIcon(k) }} /><span><strong>{celebrationOptions[k].name}</strong></span>
    </button>
  ));
  const card: MomentCard = { name: shopName, reward: rewardText, count: visits, design: rev.design, logoUrl: rev.logoUrl };
  const copy: MomentCopy = { effect: pe, headline: mo.headline, message: mo.message, bonus: mo.thankYouStamps };
  const panelHtml = momentPanelHtml({ stage, card, copy, person, animate: anim.on, lottieSlot: true, receiptTime: new Intl.DateTimeFormat('en-IE', { hour: 'numeric', minute: '2-digit' }).format(receiptAt ?? new Date()) });
  const panel = useRef<HTMLDivElement>(null);
  const redeem = () => {
    if (stage !== 'reveal') return;
    const at = new Date();
    setReceiptAt(at);
    if (pe !== 'finale') { setStage('redeemed'); setAnim((a) => ({ n: a.n + 1, on: false })); return; }
    setStage('confirming'); setAnim((a) => ({ n: a.n + 1, on: false }));
    setTimeout(() => setStage((st) => (st === 'confirming' ? 'redeemed' : st)), 760);
  };
  const redeemRef = useRef(redeem);
  redeemRef.current = redeem;
  // Prototype swipe-to-redeem (desk.js fullSwipePaint / fullSwipeEnd): drag the knob from the left edge to 90 % of the
  // track, or press Enter / Space on it. Native listeners on the panel, as the prototype binds them on the document.
  useEffect(() => {
    const root = panel.current;
    if (!root) return;
    let sw: { id: number; x: number; travel: number } | null = null;
    const paint = (el: HTMLInputElement, v: number) => { el.value = String(v); el.parentElement?.style.setProperty('--swipe-progress', `${v}%`); };
    const isSwipe = (t: EventTarget | null): t is HTMLInputElement => (t as Element | null)?.id === 'reward-swipe-input';
    const down = (e: PointerEvent) => {
      const el = e.target;
      if (!isSwipe(el) || !e.isPrimary || e.button !== 0) return;
      e.preventDefault(); el.focus({ preventScroll: true });
      const box = el.getBoundingClientRect();
      paint(el, 0);
      if (sw || e.clientX > box.left + 56) return;
      sw = { id: e.pointerId, x: e.clientX, travel: Math.max(1, box.width - 49) };
      el.parentElement!.dataset.dragging = 'true';
      el.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => { const el = e.target; if (!isSwipe(el) || sw?.id !== e.pointerId) return; paint(el, Math.round(Math.max(0, Math.min(100, ((e.clientX - sw.x) / sw.travel) * 100)))); };
    const end = (commit: boolean) => (e: PointerEvent) => {
      const el = e.target; if (!isSwipe(el) || sw?.id !== e.pointerId) return;
      const done = commit && e.clientX - sw.x >= sw.travel * 0.9; sw = null;
      el.parentElement!.dataset.dragging = 'false';
      if (done) redeemRef.current(); else paint(el, 0);
    };
    const key = (e: KeyboardEvent) => { if (isSwipe(e.target) && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); redeemRef.current(); } };
    const input = (e: Event) => { if (isSwipe(e.target)) paint(e.target, Number(e.target.value)); };
    const click = (e: MouseEvent) => { if ((e.target as Element).closest?.('[data-reward-dismiss]')) { setStage('card'); setAnim((a) => ({ n: a.n + 1, on: false, focus: 'play' })); } };
    const up = end(true), cancel = end(false);
    root.addEventListener('pointerdown', down); root.addEventListener('pointermove', move); root.addEventListener('pointerup', up);
    root.addEventListener('pointercancel', cancel); root.addEventListener('lostpointercapture', cancel); root.addEventListener('keydown', key);
    root.addEventListener('input', input); root.addEventListener('click', click);
    return () => {
      root.removeEventListener('pointerdown', down); root.removeEventListener('pointermove', move); root.removeEventListener('pointerup', up);
      root.removeEventListener('pointercancel', cancel); root.removeEventListener('lostpointercapture', cancel); root.removeEventListener('keydown', key);
      root.removeEventListener('input', input); root.removeEventListener('click', click);
    };
    // the panel div is keyed by anim.n (a fresh one per replay, so the prototype's CSS animations restart): rebind to it
  }, [anim.n]);
  // focus as the prototype does: the swipe after a replay, the receipt heading after a redeem
  useEffect(() => {
    const root = panel.current;
    if (!root || anim.n === 0) return;
    if (stage === 'redeemed') root.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
    // desk.js: a replay focuses the swipe (not while the Foil press plays); "Not now" / "Done" go back to "Play the moment"
    else if (stage === 'reveal' && anim.focus === 'swipe' && !(pe === 'foil' && anim.on && !reducedMotion())) root.querySelector<HTMLElement>('#reward-swipe-input')?.focus({ preventScroll: true });
    else if (stage === 'card' && anim.focus === 'play') document.querySelector<HTMLElement>('.full-play-moment')?.focus({ preventScroll: true });
  }, [stage, anim.n]);
  // celebration-lottie: the redeemed tick plays on the sample receipt, behind the shop's effect choice (Quiet: none).
  // Async and pointer-events: none, so the swipe, Done and focus never wait for it; reduced motion draws nothing.
  useEffect(() => { prefetchLottie(lottieFor('redeemed', pe)); }, [pe]);
  useEffect(() => {
    if (stage !== 'redeemed') return;
    const slot = panel.current?.querySelector<HTMLElement>('.hp-lottie--receipt');
    if (!slot) return;
    const ac = new AbortController();
    void playAll(slot, lottieFor('redeemed', pe), slot.dataset.hpId ?? 'reward.preview.lottie-redeemed', ac.signal);
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, anim.n]);
  const bonusMax = Math.min(3, visits - 1);
  return (
    <div className="hp-desk hp-studio-page">
      <div className="desk-shell dark-desk studio-editorial-page"><div className="dark-main"><div className="desk-workarea" data-desk-page="card"><div className="desk-content">
        <div className="full-studio full-reference full-editorial">
          <div className="full-studio-head">
            <div className="full-hero-copy">
              <A href="/app/card">‹ Your card</A>
              <h1 id="rw-title" tabIndex={-1}>When it is full</h1>
              <p>What customers see after the final stamp.</p>
            </div>
            <div className="full-hero-stamp" aria-hidden="true"><span><Glyph s={rev.design.symbol} /></span></div>
          </div>
          {!stampKind && <p className="k-banner k-banner--info">{KIND_META[rev.kind].name} cards have no full card. This page is for stamp and spin cards.</p>}
          <div className="full-reference-grid">
            <form id="full-card-form" className="full-choice-panel" onSubmit={(e) => { e.preventDefault(); if (stampKind && mo.headline.trim() && mo.message.trim()) saveWeb(); }}>
              <fieldset>
                <legend>Effect</legend>
                <div className="full-reference-effects" role="group" aria-label="Celebration effects">{effectButtons(rewardCoreEffects)}</div>
                <details className="full-more">
                  <summary data-hp-id="reward.effect.more">More HuhPerks effects <span id="full-extra-selected">{rewardExtraEffects.includes(pe) ? celebrationOptions[pe].name : ''}</span></summary>
                  <div className="full-reference-effects full-extra-grid" role="group" aria-label="More HuhPerks effects">{effectButtons(rewardExtraEffects)}</div>
                </details>
              </fieldset>
              <div className="full-copy-fields">
                <label className="full-label" htmlFor="reward-headline">Headline</label>
                <input id="reward-headline" name="headline" maxLength={60} placeholder="A short headline" value={mo.headline} onChange={(e) => setM((x) => { x.headline = e.target.value; })} />
                <div className="full-message-label"><label className="full-label" htmlFor="reward-message">Message</label><output id="reward-length" htmlFor="reward-message">{mo.message.length}/200</output></div>
                <textarea id="reward-message" ref={msgRef} name="message" maxLength={200} rows={3} aria-describedby="reward-length" value={mo.message} onChange={(e) => setM((x) => { x.message = e.target.value; })} />
                <details className="full-reference-tokens">
                  <summary>Personalise the message</summary>
                  <div aria-label="Message placeholders">{TOKENS.map(([id, label]) => <button key={id} type="button" data-reward-token={id} onClick={() => insert(id)}>{label} <code>{`{${id}}`}</code></button>)}</div>
                </details>
              </div>
              <div className="full-reference-bonus">
                <div><strong>Thank-you stamps</strong><p>For their next card, after they redeem.</p></div>
                <div role="group" aria-label="Thank-you stamps">
                  <button type="button" data-reward-bonus="-1" aria-label="One fewer thank-you stamp" disabled={mo.thankYouStamps <= 0} onClick={() => setM((x) => { x.thankYouStamps = Math.max(0, x.thankYouStamps - 1); })}>−</button>
                  <output id="reward-bonus" aria-live="polite">{mo.thankYouStamps}</output>
                  <button type="button" data-reward-bonus="1" aria-label="One more thank-you stamp" disabled={mo.thankYouStamps >= bonusMax} onClick={() => setM((x) => { x.thankYouStamps = Math.min(bonusMax, x.thankYouStamps + 1); })}>+</button>
                </div>
              </div>
              <Switch label="Customers can swipe to use it" shown={mo.selfRedeem ? 'Customers can swipe to use it' : 'Only staff give it at the counter'} sub="Swiping shows a live ticket with a ticking clock and moving colours, so staff can tell it is not a screenshot." checked={mo.selfRedeem} onChange={(v) => setM((x) => { x.selfRedeem = v; })} hpId={UI.reward.selfRedeem.toggle} />
              {mo.selfRedeem && (
                // ROADMAP-2 Phase 1 (security High): off by default for new cards; shops that had it keep it, with this warning.
                <p className="k-banner k-banner--warn" role="note" data-hp-id={UI.reward.selfRedeem.warning}>
                  We recommend switching this off. Anyone who has a customer&apos;s card link can spend a ready reward without staff seeing the card, and the reward is used as soon as they swipe. With it off, staff give every reward at the counter.
                </p>
              )}
              <div className="desk-actions">
                <button type="submit" className="desk-btn" disabled={!stampKind || webSaver.busy || !dirty || !mo.headline.trim() || !mo.message.trim()}>Save reward moment</button>
                <button type="button" className="desk-btn desk-btn-alt full-mobile-replay" data-celebration-replay onClick={() => { play('reveal', true); if (innerWidth < 780) document.querySelector('.reward-phone')?.scrollIntoView({ block: 'start' }); }}>See phone preview</button>
              </div>
              <p id="celebration-feedback" role="status">{webSaver.status?.text ?? (dirty ? 'Unsaved changes.' : '')}</p>

              <fieldset className="hp-pass-moment" aria-labelledby="rw-pass-title">
                <legend id="rw-pass-title">On their Wallet pass</legend>
                <p className="studio-note">The stamp picture changes to the full card, a {rev.kind === 'spin' ? 'Spins' : 'Rewards'} field with 1 appears next to Stamps, and your message is added to the pass.</p>
                {auto ? (
                  <>
                    <Switch label="Add a message when the card fills" shown={auto.enabled ? 'Message on' : 'Message off'} checked={auto.enabled} onChange={(v) => set({ ...auto, enabled: v })} />
                    <Field label="Pass message" help={<NotifyCounter text={msg} id="rw-count" />}>
                      <textarea className="k-textarea" aria-describedby="rw-count" maxLength={max + 20} value={msg} disabled={!auto.enabled} onChange={(e) => set({ ...auto, config: { ...auto.config, message: e.target.value } })} />
                    </Field>
                    <p className="studio-note">It shows as a phone alert from {notificationTitle(shopName)} outside your quiet hours, and Google allows three alerts per pass a day. Otherwise the message is added to the pass without an alert.</p>
                    <div className="desk-actions">
                      <button type="button" className="desk-btn desk-btn-alt" disabled={!stampKind || saver.busy || (auto.enabled && (msg.trim().length === 0 || msg.length > max))} onClick={save}>Save pass message</button>
                      <Status text={saver.status?.text ?? null} error={saver.status?.error} />
                    </div>
                  </>
                ) : (
                  <p className="studio-note" role="status">{data.error ?? 'Loading your message…'}</p>
                )}
                <p className="studio-note">Staff give the reward at the counter. Using it puts the card back to empty (plus any thank-you stamps), and the next stamp starts a fresh card.</p>
              </fieldset>
            </form>
            <aside className="full-reference-device" aria-label="Phone preview">
              <div className="full-preview-bar"><strong>Phone preview</strong><button type="button" className="full-play-moment" data-celebration-replay onClick={() => play('reveal', true)}><span aria-hidden="true">▷</span> Play the moment</button></div>
              <figure aria-label="Preview on a customer’s phone">
                <div className="reward-phone" style={{ ['--reward-ink' as string]: rev.design.stampColor }}>
                  <div className="reward-phone-notch" aria-hidden="true" />
                  <div className="reward-phone-card studio-workspace" id="full-wallet-frame" aria-hidden={stage !== 'card' || undefined}>
                    <p className="full-wallet-status">{pe === 'foil' ? 'One stamp to go' : 'Reward ready'}</p>
                    <div className="full-wallet-screen" role="region" aria-label={`${wallet === 'apple' ? 'Apple' : 'Google'} Wallet preview, scroll for card details`} tabIndex={0} data-hp-id="reward.preview.wallet">
                      <StudioFrame
                        platform={wallet}
                        compact
                        design={rev.design}
                        shopName={shopName}
                        title={shopName}
                        reward={rewardText}
                        rule={`${rewardText} after ${visits} paid visits`}
                        logoUrl={rev.logoUrl}
                        n={pe === 'foil' ? visits - 1 : visits}
                        count={visits}
                        member={who.name}
                        code={who.code}
                        kind={rev.kind}
                        updates={passMessage}
                      />
                    </div>
                  </div>
                  {/* nosemgrep: react-dangerouslysetinnerhtml -- reviewed: momentPanelHtml() escapes every shop value (esc) and builds the rest from constants (desk/protoMoment.ts) */}
                  <div id="full-effect" ref={panel} key={anim.n} dangerouslySetInnerHTML={{ __html: panelHtml }} />
                </div>
                <figcaption>Sample reward. The celebration opens in HuhPerks, not inside Wallet.</figcaption>
              </figure>
              <div className="full-wallet-picker" role="group" aria-label="Full card Wallet preview">
                {(['apple', 'google'] as const).map((k) => <button key={k} type="button" data-celebration-wallet={k === 'google' ? 'android' : 'apple'} data-hp-id={`reward.preview.${k}`} aria-pressed={stage === 'card' && wallet === k} onClick={() => { setWallet(k); setStage('card'); }}>{k === 'apple' ? 'Apple Wallet' : 'Google Wallet'}</button>)}
              </div>
              {(links.length > 0 || rev.rewardTerms) && <p className="studio-note">{links.length ? `Pass links: ${links.join(', ')}.` : ''} {rev.rewardTerms ? `Terms: ${rev.rewardTerms}` : ''}</p>}
            </aside>
          </div>
          <div className="full-studio-next">
            {stampKind && <A href="/app/reward/studio" data-hp-id={UI.rewardStudio.open}>Open the Reward Studio <span aria-hidden="true">→</span></A>}
            <A href="/app/stamp">Try it at the counter <span aria-hidden="true">→</span></A>
            <A href="/app/join-page">The page they join on <span aria-hidden="true">→</span></A>
          </div>
        </div>
      </div></div></div></div>
    </div>
  );
}

// ================================================================== Join page settings
/**
 * "The page they join on" — PORTED from the prototype (desk.js deskJoinPage + its click / input / change / submit
 * handlers, markup in ../desk/protoJoin.ts): the join link, the website buttons, the settings form and the interactive
 * customer phone. Our wiring: the form saves to the API (join_page + details sections); the phone is a practice preview.
 */
export function JoinPageSettings() {
  const { tid, program, settings, setSettings, shopName } = useShop();
  const rev = program!.revision!;
  const cfg = rev.config as { stamps?: number; reward?: string; line?: string };
  const card: JoinCard = { name: shopName, reward: cfg.reward ?? cfg.line ?? rev.rewardText, count: cfg.stamps ?? rev.stampsRequired ?? 8, design: rev.design, logoUrl: rev.logoUrl };
  // B7: the untouched old default ("...The first one is on us.") is shown kind-aware; the shop's own words stay as written
  const savedSettings = () => {
    const jp = settings!.join_page;
    return joinSettingsFrom({ ...jp, welcome: jp.welcome === OLD_DEFAULT_WELCOME ? defaultWelcome(rev.kind, jp.welcomeStamp) : jp.welcome }, settings!.details);
  };
  const [js, setJs] = useState<JoinSettings>(savedSettings);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  // the phone: null = the join form, else the "You're in" sample (prototype hpJoinPhoneIdentity)
  const [who, setWho] = useState<{ firstName: string; balance: number; bonus: boolean; platform: 'apple' | 'google' } | null>(null);
  const [widget, setWidget] = useState<JoinWidget>('card');
  const [feedback, setFeedback] = useState<{ link: string; snippet: string }>({ link: '', snippet: '' });
  const igRef = useRef<HTMLInputElement>(null);
  const phone = useRef<HTMLDivElement>(null);
  const snippetRef = useRef<HTMLTextAreaElement>(null);
  const joinUrl = program!.joinUrl;
  useEffect(() => startSelectControls(), []);
  const snippet = joinWidgetCode(widget, joinUrl, card);
  const edit = (patch: Partial<JoinSettings>) => { setJs((x) => ({ ...x, ...patch })); setWho(null); setStatus('Not saved yet.'); };
  const field = (k: 'headline' | 'welcome' | 'hours' | 'instagram' | 'address') => ({ name: k, value: js[k], onChange: (e: { target: HTMLInputElement | HTMLTextAreaElement }) => { if (k === 'instagram') (e.target as HTMLInputElement).setCustomValidity(''); edit({ [k]: e.target.value }); } });
  const save = async () => {
    const ig = igRef.current!;
    if (js.instagram.trim() && !joinInstagram(js.instagram)) { ig.setCustomValidity('Enter an Instagram handle or a profile link on instagram.com.'); ig.reportValidity(); return; }
    setBusy(true);
    try {
      const next = joinSettingsTo(js, settings!.details);
      const a = await api<{ value: Settings['join_page'] }>('PUT', `/api/t/${tid}/settings/join_page`, { value: next.join_page });
      const b = await api<{ value: Settings['details'] }>('PUT', `/api/t/${tid}/settings/details`, { value: next.details });
      setSettings({ ...settings!, join_page: a.value, details: b.value });
      setJs((x) => ({ ...x, instagram: joinInstagram(b.value.instagram) }));
      setStatus('Saved. Your join page shows the new version now.');
    } catch (e) {
      setStatus((e as Error).message || 'Could not save. Try again.');
    } finally { setBusy(false); }
  };
  const discard = () => { setJs(savedSettings()); setWho(null); igRef.current?.setCustomValidity(''); setStatus('Restored your saved settings.'); };
  const copy = async (kind: 'link' | 'snippet') => {
    const text = kind === 'link' ? joinUrl : snippet;
    try { await navigator.clipboard.writeText(text); setFeedback((f) => ({ ...f, [kind]: kind === 'link' ? 'Join link copied.' : 'HTML copied.' })); }
    catch {
      const el = kind === 'link' ? document.querySelector<HTMLInputElement>('.join-manager-url') : snippetRef.current;
      if (kind === 'snippet') (el?.closest('details') as HTMLDetailsElement | null)?.setAttribute('open', '');
      el?.focus(); el?.select();
      setFeedback((f) => ({ ...f, [kind]: 'Selected for copying. Use your device’s Copy command.' }));
    }
  };
  // the welcome stamp is a stamp-card thing (the join API adds it only there): other kinds neither offer the switch nor promise it
  const stampCard = (rev.kind ?? 'stamps') === 'stamps';
  const shown: JoinSettings = stampCard ? js : { ...js, welcomeStamp: false };
  const phoneHtml = who ? joinSuccessMarkup(card, { surface: 'phone', ...who }) : customerJoinPhoneMarkup(card, shown);
  // Prototype handlers for the phone (desk.js): the practice form, its birthday lists, the Wallet choice, Try again.
  useEffect(() => {
    const root = phone.current;
    if (!root) return;
    const submit = (e: Event) => {
      const form = e.target as HTMLFormElement;
      if (!form.matches('[data-join-form]')) return;
      e.preventDefault();
      const name = form.elements.namedItem('firstName') as HTMLInputElement, month = form.elements.namedItem('month') as HTMLSelectElement | null, day = form.elements.namedItem('day') as HTMLSelectElement | null;
      if (!name.value.trim()) { name.setCustomValidity('Enter a sample first name.'); name.reportValidity(); return; }
      if (month && day && Boolean(month.value) !== Boolean(day.value)) { const f = month.value ? day : month; f.setCustomValidity('Choose both a month and a day, or leave both blank.'); f.reportValidity(); return; }
      const bonus = js.welcomeStamp && (rev.kind ?? 'stamps') === 'stamps';
      setWho({ firstName: name.value.trim(), balance: bonus ? 1 : 0, bonus, platform: readPreviewPlatform() });
    };
    const change = (e: Event) => {
      const f = e.target as HTMLSelectElement, form = f.form;
      if (!form?.matches('[data-join-form]') || !['month', 'day'].includes(f.name)) return;
      const month = form.elements.namedItem('month') as unknown as HTMLSelectElement, day = form.elements.namedItem('day') as unknown as HTMLSelectElement, previous = day.value;
      const count = daysIn(month.value ? Number(month.value) : null);
      if (f === month) { day.innerHTML = `<option value="">Day</option>${joinOptions(count)}`; day.value = Number(previous) <= count ? previous : ''; }
      month.setCustomValidity(''); day.setCustomValidity('');
    };
    const input = (e: Event) => { const t = e.target as HTMLInputElement; if (t.name === 'firstName' && t.form?.matches('[data-join-form]')) t.setCustomValidity(''); };
    const click = (e: MouseEvent) => {
      const t = e.target as Element;
      const wallet = t.closest?.('[data-join-wallet]');
      if (wallet) { const k = wallet.getAttribute('data-join-wallet') === 'android' ? 'google' : 'apple'; rememberPreviewPlatform(k); setWho((w) => (w ? { ...w, platform: k } : w)); return; }
      if (t.closest?.('[data-join-restart]')) setWho(null);
    };
    root.addEventListener('submit', submit); root.addEventListener('change', change); root.addEventListener('input', input); root.addEventListener('click', click);
    return () => { root.removeEventListener('submit', submit); root.removeEventListener('change', change); root.removeEventListener('input', input); root.removeEventListener('click', click); };
  }, [js.welcomeStamp, rev.kind]);
  // prototype hpRenderPhoneJoin: focus the status after a save, the first name after Try again; the Wallet choice keeps its button
  const lastWho = useRef<typeof who>(null);
  useEffect(() => {
    const root = phone.current;
    if (!root) return;
    const prev = lastWho.current;
    lastWho.current = who;
    if (who && !prev) { root.scrollTop = 0; root.querySelector<HTMLElement>('[role=status]')?.focus({ preventScroll: true }); }
    else if (who && prev && prev.platform !== who.platform) root.querySelector<HTMLElement>(`[data-join-wallet="${who.platform === 'google' ? 'android' : 'apple'}"]`)?.focus({ preventScroll: true });
    else if (!who && prev) { root.scrollTop = 0; root.querySelector<HTMLElement>('input[name=firstName]')?.focus({ preventScroll: true }); }
  }, [who]);
  const sw = (name: 'welcomeStamp' | 'birthday' | 'email', title: string, help: string) => (
    <label className="join-setting-switch"><span><strong>{title}</strong><small>{help}</small></span><input type="checkbox" name={name} aria-label={title} data-hp-id={UI.joinPage.settings[name]} checked={js[name]} onChange={(e) => edit({ [name]: e.target.checked })} /></label>
  );
  return (
    <div className="hp-desk hp-studio-page">
      <div className="desk-shell dark-desk studio-editorial-page"><div className="dark-main"><div className="desk-workarea" data-desk-page="card"><div className="desk-content">
        <section className="join-manager join-manager-refined" aria-labelledby="join-manager-title">
          <header className="join-manager-hero"><div>
            <A href="/app/card" className="join-manager-back" data-hp-id={UI.joinPage.hero.back}>‹ Your card</A><h1 id="join-manager-title" tabIndex={-1}>The page they join on</h1>
            <p>What people see after scanning your poster or opening your join link.</p></div>
            <div className="join-manager-seal" aria-hidden="true" dangerouslySetInnerHTML={{ __html: merchantBranding({ ...card, logoUrl: null }) }} /></header>
          <div className="join-manager-grid"><div className="join-manager-tools">
            <section className="join-manager-panel join-manager-link-panel" aria-labelledby="join-link-title"><h2 id="join-link-title">Your join link</h2><p>Open the same page as the QR on your printed poster.</p>
              <div className="join-manager-link-row"><input className="join-manager-url" aria-label="Join link" value={joinUrl} readOnly spellCheck={false} data-hp-id={UI.joinPage.link.url} onFocus={(e) => e.target.select()} />
                <button type="button" className="join-manager-primary" data-join-copy="link" data-hp-id={UI.joinPage.link.copy} onClick={() => void copy('link')}>Copy link</button><a className="join-manager-secondary" href={joinUrl} target="_blank" rel="noopener" data-hp-id={UI.joinPage.link.open}>Open</a></div>
              <small>Your public join link. Anyone who opens it can get your card.</small><p className="join-manager-feedback" role="status" data-join-feedback="link">{feedback.link}</p></section>
            <section className="join-manager-panel join-manager-widget-panel" aria-labelledby="join-widgets-title" data-testid="website-buttons"><h2 id="join-widgets-title">Buttons for your website</h2><p>Pick a style and see exactly how the button looks on a sample site.</p>
              <div className="join-widget-options" role="group" aria-label="Website button style">{joinWidgetOptions.map(([key, label]) => <button key={key} type="button" data-join-widget={key} data-hp-id={`${UI.joinPage.widgets.style}-${key}`} aria-pressed={widget === key} onClick={() => { setWidget(key); setFeedback((f) => ({ ...f, snippet: '' })); }}>{label}</button>)}</div>
              {/* nosemgrep: react-dangerouslysetinnerhtml -- reviewed: joinWidgetPreview() escapes every shop value (esc) */}
              <div data-join-widget-preview dangerouslySetInnerHTML={{ __html: joinWidgetPreview(widget, joinUrl, card) }} /><p className="join-widget-hint" data-join-variant-hint>{joinWidgetHints[widget]}</p>
              <div className="join-widget-export"><div><strong>Use this design</strong><small>Paste it into an HTML or Embed block. It opens your join page.</small></div><button type="button" className="join-manager-primary" data-join-copy="snippet" data-hp-id={UI.joinPage.widgets.copy} onClick={() => void copy('snippet')}>Copy HTML</button></div>
              <details className="join-widget-source"><summary data-hp-id={UI.joinPage.widgets.viewHtml}>View HTML</summary><label className="join-widget-code"><span className="join-sr-only">Website button HTML</span><textarea ref={snippetRef} data-join-snippet readOnly rows={4} spellCheck={false} value={snippet} data-hp-id={UI.joinPage.widgets.html} /></label></details>
              <p className="join-manager-feedback" role="status" data-join-feedback="snippet">{feedback.snippet}</p></section>
            <form className="join-manager-panel join-manager-settings" id="join-manager-settings" aria-labelledby="join-settings-title" onSubmit={(e) => { e.preventDefault(); if (!busy) void save(); }}><h2 id="join-settings-title">Join page settings</h2><p>Try changes on the phone first. Your customers see the last saved version, so save when you’re happy.</p>
              <fieldset className="join-settings-group"><legend>Welcome</legend><label htmlFor="join-settings-headline">Headline</label><input id="join-settings-headline" {...field('headline')} placeholder="Get your stamp card" maxLength={JOIN_LIMITS.headline} data-hp-id={UI.joinPage.settings.headline} />
                <label htmlFor="join-settings-welcome">Welcome text</label><textarea id="join-settings-welcome" {...field('welcome')} rows={3} placeholder="Collect a stamp every paid visit." maxLength={JOIN_LIMITS.welcome} aria-describedby="join-welcome-count" data-hp-id={UI.joinPage.settings.welcome} /><output id="join-welcome-count" htmlFor="join-settings-welcome">{js.welcome.length}/200</output></fieldset>
              <fieldset className="join-settings-group"><legend>When they join</legend>
                {stampCard && sw('welcomeStamp', 'Welcome stamp', 'Promise one welcome stamp on the join page. It does not count as a paid visit.')}
                {sw('birthday', 'Ask for their birthday', 'Optional month and day. Used for the birthday stamp.')}
                {sw('email', 'Ask for their email', 'Optional email. It helps them get their card back if they change to a new phone.')}</fieldset>
              <fieldset className="join-settings-group join-settings-contact"><legend>Find your shop</legend><div className="join-settings-pair"><div>
                <label htmlFor="join-settings-hours">Opening hours</label><input id="join-settings-hours" {...field('hours')} placeholder="Mon–Fri, 9am–5pm" maxLength={JOIN_LIMITS.hours} data-hp-id={UI.joinPage.settings.hours} /></div><div>
                <label htmlFor="join-settings-instagram">Instagram</label><input id="join-settings-instagram" ref={igRef} {...field('instagram')} placeholder="@yourshop or Instagram link" maxLength={JOIN_LIMITS.instagram} spellCheck={false} autoComplete="off" data-hp-id={UI.joinPage.settings.instagram} /></div></div>
                <label htmlFor="join-settings-address">Address</label><input id="join-settings-address" {...field('address')} placeholder="Street, town or city" maxLength={JOIN_LIMITS.address} data-hp-id={UI.joinPage.settings.address} /></fieldset>
              <div className="join-manager-actions"><button type="submit" className="join-manager-primary" disabled={busy} data-hp-id={UI.joinPage.settings.save}>Save join page</button><button type="button" className="join-manager-secondary" data-join-reset data-hp-id={UI.joinPage.settings.discard} onClick={discard}>Discard edits</button><span className="join-manager-feedback" role="status" data-join-settings-status>{status}</span></div></form></div>
            <section className="join-manager-phone-column" aria-labelledby="join-phone-title"><h2 id="join-phone-title" className="join-sr-only">Customer preview</h2>
              <div className="join-manager-phone"><div className="join-manager-notch" aria-hidden="true" />
                {/* nosemgrep: react-dangerouslysetinnerhtml -- reviewed: protoJoin.ts escapes every shop and typed value (esc) */}
                <div ref={phone} className="join-phone-screen" data-join-phone role="region" aria-label="Interactive customer preview" tabIndex={0} data-hp-id={UI.joinPage.preview.phone} dangerouslySetInnerHTML={{ __html: phoneHtml }} /></div>
              <div className="join-phone-footer"><span>Interactive practice preview</span><a className="join-phone-open" href={joinUrl} target="_blank" rel="noopener" data-hp-id={UI.joinPage.preview.open}>Open full page</a></div></section></div>
        </section>
      </div></div></div></div>
    </div>
  );
}

// Posters and stories moved to ./Poster.tsx (design pass 1, P6).
export { PosterPage } from './Poster';
