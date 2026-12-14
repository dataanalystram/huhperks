/** Card sub-pages: What they earn (/app/programs), When it is full (/app/reward), Join page (/app/join-page), Posters (/app/poster). */
import { useRef, useState } from 'react';
import { A } from '../../lib/router';
import { api } from '../../lib/api';
import { useCurrency, useShop } from '../shell';
import { Field, Hero, Icon, Options, Seg, Status, Stepper, Switch, useApi, useSaver } from '../ui';
import { NotifyCounter } from './Messages';
import type { Growth } from './Shop';
import { EMBED_STYLES, embedSnippet, type EmbedStyle } from '../../../shared/embed';
import { WALLET_LIMITS, notificationTitle, programTitle } from '../../../shared/wallet-rules';
import { Glyph, MiniQr, Pass, Seal } from '../pass';
import { draftFrom, isStampKind, publish, type StampCfg } from '../cardState';
import { fillPlaceholders, lowerFirst, KIND_META } from '../../../shared/card-model';
import type { EarnRules, RewardMoment } from '../../../shared/schemas/programs';
import { inkOn } from '../../../shared/schemas/design';
import type { Settings } from '../../../shared/schemas/settings';
import { RewardMoment as MomentSheet, Burst, type Effect } from '../../components/celebrate';
import { celebrationColours } from '../../../shared/schemas/design';
import { StudioFrame } from '../desk/studio';
import { walletHero } from '../pass';
import '../desk/proto.css';
import '../desk/studio.css';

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
  const [wallet, setWallet] = useState<'apple' | 'google'>('google');
  const saver = useSaver();
  const auto = rr ?? data.data?.automations?.reward_ready ?? null;
  const msg = auto?.config.message ?? '';
  const max = WALLET_LIMITS.notifyExpanded - 1;
  const set = (a: Auto) => { saver.setStatus(null); setRr(a); };
  const save = () => saver.run(async () => {
    const r = await api<Auto>('PUT', `/api/t/${tid}/automations/reward_ready`, { enabled: auto!.enabled, config: { ...auto!.config, message: msg.trim() } });
    setRr(r);
  }, auto?.enabled ? 'Saved. The next full card gets this message.' : 'Saved. Full cards will not get a message.');
  const links = [settings?.details?.address ? 'Find Us' : null, rev.bookingUrl ? 'Book A Visit' : null, 'Privacy'].filter(Boolean) as string[];
  const [mo, setMo] = useState<RewardMoment>(() => structuredClone(cfg.moment ?? { effect: 'confetti', headline: '{name}, the card is full!', message: '{visits} visits, thank you. {reward} is ready for you.', thankYouStamps: 0, selfRedeem: true }) as RewardMoment);
  const [preview, setPreview] = useState(0);
  const [play, setPlay] = useState(0);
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
  const bonusMax = Math.min(5, visits - 1);
  const choose = (e: Effect) => { setM((x) => { x.effect = e; }); setPlay((n) => n + 1); };
  const effectButtons = (keys: Effect[]) => keys.map((k) => (
    <button key={k} type="button" data-celebration-choice={k} aria-pressed={mo.effect === k} onClick={() => choose(k)}>
      <span className="full-choice-icon"><LineIcon d={EFFECTS[k].icon} /></span><span><strong>{EFFECTS[k].name}</strong></span>
    </button>
  ));
  const colours = { bg: rev.design.cardColor, ink: inkOn(rev.design.cardColor), accent: rev.design.stampColor, accentInk: inkOn(rev.design.stampColor) };
  const notices = wallet === 'google' && auto?.enabled && msg.trim() ? <div className="wallet-google-fields hp-pass-message"><div><dt>{notificationTitle(shopName)}</dt><dd>{msg.trim()}</dd></div></div> : null;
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
                <div className="full-reference-effects" role="group" aria-label="Celebration effects">{effectButtons(CORE_EFFECTS)}</div>
                <details className="full-more" open={EXTRA_EFFECTS.includes(mo.effect as Effect) || undefined}>
                  <summary>More HuhPerks effects <span id="full-extra-selected">{EXTRA_EFFECTS.includes(mo.effect as Effect) ? EFFECTS[mo.effect as Effect].name : ''}</span></summary>
                  <div className="full-reference-effects full-extra-grid" role="group" aria-label="More HuhPerks effects">{effectButtons(EXTRA_EFFECTS)}</div>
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
              <Switch label="Customers can swipe to use it" shown={mo.selfRedeem ? 'Customers can swipe to use it' : 'Only staff give it at the counter'} sub="Swiping shows a live ticket with a ticking clock and moving colours, so staff can tell it is not a screenshot." checked={mo.selfRedeem} onChange={(v) => setM((x) => { x.selfRedeem = v; })} />
              <div className="desk-actions">
                <button type="submit" className="desk-btn" disabled={!stampKind || webSaver.busy || !dirty || !mo.headline.trim() || !mo.message.trim()}>Save reward moment</button>
                <button type="button" className="desk-btn desk-btn-alt full-mobile-replay" onClick={() => setPreview((n) => n + 1)}>See phone preview</button>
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
              <div className="full-preview-bar"><strong>Phone preview</strong><button type="button" className="full-play-moment" onClick={() => setPreview((n) => n + 1)}><span aria-hidden="true">▷</span> Play the moment</button></div>
              <figure aria-label="Preview on a customer’s phone">
                <div className="reward-phone" style={{ ['--reward-ink' as string]: rev.design.stampColor, position: 'relative' }}>
                  <div className="reward-phone-notch" aria-hidden="true" />
                  <div className="reward-phone-card studio-workspace" id="full-wallet-frame">
                    <p className="full-wallet-status">{mo.effect === 'foil' ? 'One stamp to go' : 'Reward ready'}</p>
                    <div className="full-wallet-screen" role="region" aria-label={`${wallet === 'apple' ? 'Apple' : 'Google'} Wallet preview, scroll for card details`} tabIndex={0}>
                      <StudioFrame
                        platform={wallet}
                        compact
                        design={rev.design}
                        shopName={shopName}
                        title={programTitle({ rewardText, stampsRequired: visits, shopName, wallet: { cardName: rev.design.cardName ?? null, kind: rev.kind } })}
                        reward={rewardText}
                        rule={`${rewardText} after ${visits} paid visits`}
                        logoUrl={rev.logoUrl}
                        n={mo.effect === 'foil' ? visits - 1 : visits}
                        count={visits}
                        member="Lena M."
                        code="Q7K2ZD"
                        hero={walletHero(rev.kind, rev.design, visits, mo.effect === 'foil' ? visits - 1 : visits)}
                        notices={notices}
                      />
                    </div>
                  </div>
                  <div className="hp-inline-burst"><Burst effect={mo.effect as Effect} play={play} colours={celebrationColours(rev.design.cardColor, rev.design.stampColor)} /></div>
                </div>
                <figcaption>Lena is a sample customer. The celebration opens on the HuhPerks card page, not inside Wallet.</figcaption>
              </figure>
              <div className="full-wallet-picker" role="group" aria-label="Full card Wallet preview">
                {(['apple', 'google'] as const).map((k) => <button key={k} type="button" data-celebration-wallet={k} aria-pressed={wallet === k} onClick={() => setWallet(k)}>{k === 'apple' ? 'Apple Wallet' : 'Google Wallet'}</button>)}
              </div>
              <p className="studio-note">{links.length ? `Pass links: ${links.join(', ')}.` : ''} {rev.rewardTerms ? `Terms: ${rev.rewardTerms}` : ''}</p>
            </aside>
          </div>
          <div className="full-studio-next">
            <A href="/app/stamp">Try it at the counter <span aria-hidden="true">→</span></A>
            <A href="/app/join-page">The page they join on <span aria-hidden="true">→</span></A>
          </div>
        </div>
        {preview > 0 && (
          <MomentSheet
            key={preview}
            shopName={shopName}
            reward={rewardText}
            name="Lena"
            visits={visits}
            moment={{ effect: mo.effect as Effect, headline: mo.headline, message: mo.message, thankYouStamps: mo.thankYouStamps, selfRedeem: mo.selfRedeem }}
            colours={colours}
            onRedeem={async () => setPreview(0)}
            onClose={() => setPreview(0)}
          />
        )}
      </div></div></div></div>
    </div>
  );
}

// ================================================================== Join page settings
export function JoinPageSettings() {
  const { tid, program, settings, setSettings, shopName } = useShop();
  const rev = program!.revision!;
  const [jp, setJp] = useState<Settings['join_page']>(() => ({ ...settings!.join_page }));
  const [det, setDet] = useState<Settings['details']>(() => ({ ...settings!.details }));
  const [copied, setCopied] = useState(false);
  const saver = useSaver();
  const save = () =>
    saver.run(async () => {
      const a = await api<{ value: Settings['join_page'] }>('PUT', `/api/t/${tid}/settings/join_page`, { value: jp });
      const b = await api<{ value: Settings['details'] }>('PUT', `/api/t/${tid}/settings/details`, { value: det });
      setSettings({ ...settings!, join_page: a.value, details: b.value });
    }, 'Saved. Your join page shows the new version now.');
  const copy = async () => {
    await navigator.clipboard.writeText(program!.joinUrl).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };
  return (
    <section aria-labelledby="jp-title">
      <Hero title="The page they join on" sub="What customers see when they scan your poster, before the card goes into their Wallet." back={['/app/card', 'Card']} navy />
      <div className="k-sidegrid">
        <div className="k-stack-col">
          <article className="k-tile">
            <h2 id="jp-title" className="k-tile-label">Your join link</h2>
            <p className="k-help">Your poster opens this page. Share the link in your Instagram bio too.</p>
            <span className="k-actions" style={{ flexWrap: 'nowrap' }}>
              <input className="k-input" readOnly aria-label="Join link" value={program!.joinUrl} onFocus={(e) => e.target.select()} />
              <button type="button" className="k-btn k-btn--dark" onClick={copy} aria-label="Copy the join link">{copied ? 'Copied' : 'Copy link'}</button>
              <a className="k-link" href={program!.joinUrl} target="_blank" rel="noreferrer">Open</a>
            </span>
            <span role="status" className="k-status">{copied ? 'Join link copied.' : ''}</span>
          </article>
          <WebsiteButtons />
          <article className="k-tile">
            <Field label="Headline" help="The big line at the top."><input className="k-input" maxLength={60} value={jp.headline} onChange={(e) => setJp({ ...jp, headline: e.target.value })} /></Field>
            <Field label="Welcome text" help={`${jp.welcome.length}/200`}><textarea className="k-textarea" maxLength={200} value={jp.welcome} onChange={(e) => setJp({ ...jp, welcome: e.target.value })} /></Field>
            <Switch label="Welcome stamp" sub="The first stamp is on you." checked={jp.welcomeStamp} onChange={(v) => setJp({ ...jp, welcomeStamp: v })} />
            <Switch label="Ask for their birthday" sub="Optional for them. Used for the birthday stamp." checked={jp.askBirthday} onChange={(v) => setJp({ ...jp, askBirthday: v })} />
            <Switch label="Ask for their email" sub="Optional for them. Helps them get the card back on a new phone." checked={jp.askEmail} onChange={(v) => setJp({ ...jp, askEmail: v })} />
            <span className="k-grid2">
              <Field label="Opening hours"><input className="k-input" placeholder="Tue to Sat, 8 to 6" maxLength={80} value={det.hours} onChange={(e) => setDet({ ...det, hours: e.target.value })} /></Field>
              <Field label="Instagram"><input className="k-input" placeholder="@yourshop" maxLength={31} value={det.instagram} onChange={(e) => setDet({ ...det, instagram: e.target.value })} /></Field>
            </span>
            <Field label="Address"><input className="k-input" placeholder="12 Market Street" maxLength={160} value={det.address} onChange={(e) => setDet({ ...det, address: e.target.value })} /></Field>
            <span className="k-actions">
              <button type="button" className="k-btn k-btn--lime" disabled={saver.busy || !jp.headline.trim()} onClick={save}>Save join page</button>
              <Status text={saver.status?.text ?? null} error={saver.status?.error} />
            </span>
          </article>
        </div>
        <aside className="k-stack-col k-sticky">
          <span className="k-phone" role="group" aria-label="Live preview of your join page on a phone">
            <span className="k-phone-screen" style={{ background: rev.design.cardColor, color: inkOn(rev.design.cardColor), padding: 18, gap: 12 }}>
              <Seal design={rev.design} shopName={shopName} logoUrl={rev.logoUrl} size={44} />
              <small style={{ fontWeight: 800 }}>{shopName}</small>
              <strong style={{ fontSize: '1.6rem', fontWeight: 900, lineHeight: 1.05 }}>{jp.headline || 'Get your stamp card'}</strong>
              <span style={{ fontSize: '0.9rem' }}>{jp.welcome}</span>
              <span className="k-form-mini">
                <label>First name<input placeholder="Lena" readOnly tabIndex={-1} /></label>
                {jp.askEmail && <label>Email <small>Optional</small><input placeholder="you@email.com" readOnly tabIndex={-1} /></label>}
                {jp.askBirthday && <label>Birthday <small>Optional</small><span style={{ display: 'flex', gap: 6 }}><input placeholder="Month" readOnly tabIndex={-1} /><input placeholder="Day" readOnly tabIndex={-1} /></span></label>}
                <span className="k-btn k-btn--lime k-btn--sm" aria-hidden="true">Get my card</span>
              </span>
              <span style={{ fontSize: '0.8rem' }}>Then add it to your phone&apos;s Wallet. No app needed.</span>
              {(det.hours || det.address) && (
                <span style={{ fontSize: '0.8rem' }}>
                  <strong style={{ display: 'block', letterSpacing: '.08em' }}>VISIT US</strong>
                  {det.hours && <span style={{ display: 'block' }}>{det.hours}</span>}
                  {det.address && <span style={{ display: 'block' }}>{det.address}</span>}
                </span>
              )}
            </span>
          </span>
          <p className="k-help">Customers see changes after you save.</p>
        </aside>
      </div>
    </section>
  );
}

// ================================================================== Buttons for your website (read-only snippets)
function WebsiteButtons() {
  const { program, shopName } = useShop();
  const rev = program!.revision!;
  const [style, setStyle] = useState<EmbedStyle>('card');
  const [show, setShow] = useState(false);
  const [copied, setCopied] = useState(false);
  const cfg = rev.config as { stamps?: number; reward?: string };
  const html = embedSnippet(style, {
    joinUrl: program!.joinUrl,
    shopName,
    cardColor: rev.design.cardColor,
    stampColor: rev.design.stampColor,
    stamps: isStampKind(rev.kind) ? cfg.stamps ?? null : null,
    reward: cfg.reward ?? rev.rewardText,
    logoUrl: rev.logoUrl ? new URL(rev.logoUrl, window.location.origin).href : null,
  });
  const doc = `<!doctype html><html><body style="margin:0;padding:24px;min-height:220px;background:#f4f4f2;font-family:system-ui">${html}</body></html>`;
  return (
    <article className="k-tile" data-testid="website-buttons">
      <h2 className="k-tile-label">Buttons for your website</h2>
      <p className="k-help">Pick the one you like and copy the code. Each one opens your join page, where people get your card.</p>
      <Seg label="Button styles" value={style} onChange={(v) => { setStyle(v); setCopied(false); }} options={EMBED_STYLES.map(([id, label]) => [id, label] as [EmbedStyle, string])} />
      <span className="k-browser" aria-label="Preview of the button on a website">
        <span className="k-browser-bar" aria-hidden="true"><i /><i /><i /></span>
        <iframe title="Button preview" className="k-browser-frame" sandbox="" srcDoc={doc} />
      </span>
      <p className="k-help">Your card&apos;s colours and words. When you change your card, the code changes too: copy it again.</p>
      <span className="k-actions">
        <button type="button" className="k-btn k-btn--lime" onClick={async () => { await navigator.clipboard.writeText(html).catch(() => undefined); setCopied(true); setTimeout(() => setCopied(false), 2500); }}>{copied ? 'Code copied' : 'Copy code'}</button>
        <button type="button" className="k-btn" aria-expanded={show} onClick={() => setShow(!show)}>{show ? 'Hide the code' : 'Show the code'}</button>
      </span>
      {show && <textarea className="k-textarea k-code" readOnly aria-label="The code for your website" value={html} rows={6} onFocus={(e) => e.target.select()} />}
      <p className="k-help">To add one, paste the code into an HTML or Embed block on your website. Wix, Squarespace, Shopify and WordPress all have one. People who join from it show as Your website on the Posters page.</p>
    </article>
  );
}

// ================================================================== Posters and stories
export function PosterPage() {
  const { program, shopName, settings, tid } = useShop();
  const { data: growth } = useApi<Growth>(`/api/t/${tid}/growth`);
  const rev = program!.revision!;
  const [format, setFormat] = useState<'a4' | 'a5' | 'tent'>('a5');
  const [style, setStyle] = useState<'card' | 'paper' | 'bold'>('card');
  const [headline, setHeadline] = useState('Get our card in your Wallet');
  const [line, setLine] = useState(`Scan with your phone camera. ${rev.kind === 'coupon' ? (rev.config as any).offer : `${(rev.config as any).stamps ?? 8} stamps get you ${lowerFirst((rev.config as any).reward ?? rev.rewardText)}`}.`);
  const [copied, setCopied] = useState(false);
  const storyUrl = `${program!.joinUrl}?src=story`;
  const bg = style === 'card' ? rev.design.cardColor : style === 'paper' ? '#F6F4EE' : '#C6F135';
  const ink = inkOn(bg);
  const downloadStory = async () => {
    const QR = (await import('qrcode')).default;
    const c = document.createElement('canvas');
    c.width = 1080;
    c.height = 1920;
    const g = c.getContext('2d')!;
    g.fillStyle = rev.design.cardColor;
    g.fillRect(0, 0, 1080, 1920);
    g.fillStyle = inkOn(rev.design.cardColor);
    g.font = '800 64px Figtree, system-ui, sans-serif';
    g.fillText(shopName, 90, 220);
    g.font = '900 110px Figtree, system-ui, sans-serif';
    wrap(g, headline, 90, 420, 900, 120);
    const qc = document.createElement('canvas');
    await QR.toCanvas(qc, storyUrl, { width: 640, margin: 2 });
    g.fillStyle = '#fff';
    g.fillRect(200, 900, 680, 680);
    g.drawImage(qc, 220, 920, 640, 640);
    g.fillStyle = inkOn(rev.design.cardColor);
    g.font = '600 44px Figtree, system-ui, sans-serif';
    wrap(g, line, 90, 1700, 900, 56);
    const a = document.createElement('a');
    a.href = c.toDataURL('image/png');
    a.download = 'huhperks-story.png';
    a.click();
  };
  return (
    <section aria-labelledby="po-title">
      <Hero title="Posters and stories" sub="Print one for your counter. Customers scan it to get your card." back={['/app/shop', 'Shop']} navy />
      <div className="k-postergrid">
        <article className="k-tile k-noprint">
          <h2 id="po-title" className="k-sr">Poster settings</h2>
          <span className="k-field"><span>Format</span><Seg label="Format" value={format} onChange={setFormat} options={[['a4', 'A4'], ['a5', 'A5'], ['tent', 'Table tent']]} /></span>
          <span className="k-field"><span>Style</span><Seg label="Style" value={style} onChange={setStyle} options={[['card', 'Your card'], ['paper', 'Paper'], ['bold', 'Bold']]} /></span>
          <Field label="Headline"><input className="k-input" maxLength={60} value={headline} onChange={(e) => setHeadline(e.target.value)} /></Field>
          <Field label="Line under it"><input className="k-input" maxLength={100} value={line} onChange={(e) => setLine(e.target.value)} /></Field>
          <button type="button" className="k-btn k-btn--lime k-btn--block" onClick={() => window.print()}><Icon name="print" size={18} /> Print or save as PDF</button>
        </article>
        <div className="k-posterstage">
          <figure className={`k-poster k-poster--${format}`} style={{ background: bg, color: ink }} aria-label="Poster preview">
            <span className="k-poster-shop"><Seal design={rev.design} shopName={shopName} logoUrl={rev.logoUrl} size={40} /> {shopName}</span>
            <strong className="k-poster-h">{headline}</strong>
            <span className="k-poster-line">{line}</span>
            <span className="k-poster-qr"><MiniQr value={`${program!.joinUrl}?src=poster`} size={format === 'tent' ? 150 : 190} /></span>
            <small className="k-poster-foot">No app needed · Google Wallet · {program!.joinUrl.replace(/^https?:\/\//, '')}</small>
          </figure>
        </div>
        <article className="k-tile k-noprint">
          <h2 className="k-tile-label">Instagram story</h2>
          <p className="k-help">Post it with a link sticker, so followers can join in one tap.</p>
          <span className="k-actions">
            <button type="button" className="k-btn k-btn--lime" onClick={downloadStory}>Download the story image</button>
            <button type="button" className="k-btn" onClick={async () => { await navigator.clipboard.writeText(storyUrl).catch(() => undefined); setCopied(true); setTimeout(() => setCopied(false), 2500); }}>{copied ? 'Link copied' : 'Copy story link'}</button>
          </span>
          <code className="k-help" style={{ wordBreak: 'break-all' }}>{storyUrl}</code>
        </article>
        <article className="k-tile k-noprint">
          <h2 className="k-tile-label">Where customers come from</h2>
          <p className="k-help">Scans of each code and link, and how many joined{growth ? ` (last ${growth.days} days)` : ''}.</p>
          {growth && growth.sources.length > 0 ? (
            <table className="k-table" data-testid="sources-table">
              <thead><tr><th scope="col">From</th><th scope="col">Scans</th><th scope="col">Joined</th><th scope="col">Rate</th></tr></thead>
              <tbody>{growth.sources.map((r) => <tr key={r.source}><td>{r.label}</td><td>{r.scans}</td><td>{r.joined}</td><td>{r.scans ? `${Math.round((100 * Math.min(r.joined, r.scans)) / r.scans)}%` : '–'}</td></tr>)}</tbody>
            </table>
          ) : <p className="k-empty">{growth ? 'No scans yet. Put a poster up and they show here.' : 'Loading…'}</p>}
          <p className="k-help">{settings?.details.instagram ? `Instagram: ${settings.details.instagram}` : 'Add your Instagram in Shop details to share the story link from your bio.'}</p>
        </article>
      </div>
    </section>
  );
}

function wrap(g: CanvasRenderingContext2D, text: string, x: number, y: number, max: number, lh: number) {
  let lineText = '';
  for (const w of text.split(' ')) {
    const t = lineText ? `${lineText} ${w}` : w;
    if (g.measureText(t).width > max && lineText) {
      g.fillText(lineText, x, y);
      y += lh;
      lineText = w;
    } else lineText = t;
  }
  if (lineText) g.fillText(lineText, x, y);
}
