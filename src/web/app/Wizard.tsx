/**
 * Signed-out onboarding (/create/<step>): kind coverflow → place wheel → name → goal → kind steps →
 * look → address → walk-by message → "Designing your card…" → save gate (existing sign-in) → /app.
 * Every step has its own URL and a step indicator. The draft lives in localStorage and holds only card
 * design data (no email, password or customer data).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import './theme.css';
import '../pages/arcade.css';
import './wizard-arcade.css';
import './tap-targets.css';
import landing from '../../themes/landing.json';
import { A, navigate, useTitle } from '../lib/router';
import { api, newKey } from '../lib/api';
import { useSession } from '../lib/session';
import { AuthPanel } from '../components/AuthPanel';
import { Glyph, Pass, Seal } from './pass';
import { Icon, Options } from './ui';
import { KindPicker, PartEditor } from './pages/Card';
import { DONE_TARGET, kindDefaults, presetDesign, pushLogo, type CardDraft } from './cardState';
import { UI } from '../../shared/ui-ids';
import { KIND_META, PARTS, PART_LABEL, PLACES, SEGMENTS, placeById, type PartId } from '../../shared/card-model';
import { PRESETS, inkOn, parseDesign, type CardDesign } from '../../shared/schemas/design';
import type { ProgramKind } from '../../shared/schemas/programs';

const KEY = 'huhperks.wizard.v2';
const GOALS = ['Bring customers back more often', 'Get them to spend more', 'Sell visit packs upfront', 'Reward my best customers', 'New customers via friends', 'Fill my quiet days'];
interface WDraft extends CardDraft { goal: string | null; address: string; walkby: number; ownMessage: string; logoDataUrl: string | null; saveKey: string | null }

function fresh(): WDraft {
  const p = placeById('cafe');
  const design = (parseDesign({}) as { value: CardDesign }).value;
  return { kind: 'stamps', config: kindDefaults('stamps', 'cafe'), design: { ...design, cardColor: '#111111', stampColor: '#B8F000', symbol: p.symbol }, shopName: '', logoUrl: null, logoAssetId: null, placeType: 'barber', goal: null, address: '', walkby: 0, ownMessage: '', logoDataUrl: null, saveKey: null };
}
function load(): WDraft {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? 'null') as WDraft | null;
    return d && d.kind && d.design ? d : applyPlace(fresh(), 'barber');
  } catch {
    return applyPlace(fresh(), 'barber');
  }
}
function applyPlace(d: WDraft, placeId: string): WDraft {
  const p = placeById(placeId);
  const pr = PRESETS.find((x) => x.id === (d.kind === 'stamps' || d.kind === 'spin' ? p.preset : KIND_META[d.kind].preset))!;
  const next = { ...d, placeType: p.id, design: { ...d.design, cardColor: pr.card, stampColor: pr.stamp, symbol: p.symbol } };
  next.config = kindDefaults(d.kind, p.id, { ...next, config: {} as never });
  return next;
}

function kindSteps(kind: ProgramKind): PartId[] {
  return PARTS[kind].filter((x) => !['kind', 'colours', 'background', 'stamp', 'name'].includes(x));
}
function steps(kind: ProgramKind): string[] {
  // Template first (the prototype's 01 Template), then the kind of card, then the rest
  return ['place', 'kind', 'name', 'goal', ...kindSteps(kind), 'look', 'where', 'message', 'designing', 'save'];
}

function walkMessages(d: WDraft): [string, string][] {
  const n = d.shopName || 'your shop';
  const c = d.config as any;
  const status = d.kind === 'stamps' || d.kind === 'spin' ? `${Math.max(1, c.stamps - 3)} stamps to go.` : d.kind === 'points' ? 'Your points are waiting.' : d.kind === 'levels' ? `Level: ${c.levels[0].name}.` : d.kind === 'prepaid' ? 'Your balance is ready to use.' : d.kind === 'membership' ? `${c.planName} is waiting for you.` : d.kind === 'visit_pack' ? `${c.packName} is waiting for you.` : `${c.offer} is waiting for you.`;
  return [
    ['Changes with their card', `You're near ${n}. ${status}`],
    ['An invitation', d.kind === 'coupon' ? 'Passing by? Come in and use your offer.' : 'Passing by? Come in for your next visit.'],
    ['A reminder', placeById(d.placeType).reminder],
    ['Write my own', d.ownMessage || 'Your own words'],
  ];
}

export function Wizard({ step }: { step: string }) {
  useTitle('Make your card');
  const [d, setD] = useState<WDraft>(load);
  // Once the card is saved the draft is gone for good: a debounced write still pending (e.g. from the saveKey update at
  // the start of save) must not put it back while the app refreshes (seen in CI, where the save finishes in < 200 ms).
  const saved = useRef(false);
  useEffect(() => {
    const t = setTimeout(() => { if (!saved.current) localStorage.setItem(KEY, JSON.stringify(d)); }, 200);
    return () => clearTimeout(t);
  }, [d]);
  const list = steps(d.kind);
  const cur = list.includes(step) ? step : 'place';
  const i = list.indexOf(cur);
  const go = (s: string) => navigate(`/create/${s}`);
  const next = () => {
    // A refresh immediately after Next should already have this step's choices, not wait for the background save.
    try { if (!saved.current) localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* storage unavailable */ }
    go(list[i + 1]!);
  };
  const back = () => (i === 0 ? navigate('/') : go(list[i - 1]!));
  const { me } = useSession();
  const user = Boolean(me?.user && me.shops.length);
  // Save & exit: the draft is already in this browser (debounced above); write it now and leave.
  const exit = () => { if (!saved.current) localStorage.setItem(KEY, JSON.stringify(d)); navigate(user ? '/app' : '/'); };
  const set = (fn: (x: CardDraft) => CardDraft) => setD((x) => ({ ...x, ...fn(structuredClone(x)) }));
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), [cur]);

  const lock = cur === 'where' || cur === 'message';
  const sampleFilled = cur === 'reward' ? (d.config as any).stamps - 1 : undefined;
  const msgs = walkMessages(d);
  const canNext = cur === 'name' ? d.shopName.trim().length >= 2 : cur === 'goal' ? Boolean(d.goal) : true;
  // Done (every question once the kind is picked): the rest keeps the defaults the place and kind gave it, and the card
  // goes straight on to "Designing your card…" and the save step. Only the name has no default.
  const doneSteps = list.slice(list.indexOf('name'), list.indexOf('designing'));
  const canDone = doneSteps.includes(cur) && d.shopName.trim().length >= 2;
  const done = () => { if (!saved.current) localStorage.setItem(KEY, JSON.stringify(d)); go('designing'); };

  let body: React.ReactNode;
  if (cur === 'kind') {
    body = (
      <KindPicker
        draft={{ ...d, shopName: d.shopName || 'Your business' }}
        current={null}
        cards={0}
        cta="Choose this card"
        onUse={(k) => {
          setD((x) => {
            const y = { ...x, kind: k };
            const p = placeById(x.placeType);
            const pr = PRESETS.find((z) => z.id === (k === 'stamps' || k === 'spin' ? p.preset : KIND_META[k].preset))!;
            return { ...y, config: kindDefaults(k, x.placeType), design: { ...presetDesign(k, x.design), cardColor: pr.card, stampColor: pr.stamp } };
          });
          go('name');
        }}
      />
    );
  } else if (cur === 'place') {
    body = (
      <>
        <h1 ref={heading} tabIndex={-1}>What kind of shop is it?</h1>
        <p className="k-wiz-sub">Pick a starting look. You can change the name, colours and reward later.</p>
        <TemplateGallery value={d.placeType ?? null} onPick={(id) => { setD((x) => applyPlace(x, id)); go('kind'); }} />
        <p className="k-help">Already have a card with us? <A href="/signin">Sign in</A></p>
      </>
    );
  } else if (cur === 'name') {
    body = (
      <>
        <h1 ref={heading} tabIndex={-1}>What is it called?</h1>
        <p className="k-wiz-sub">This is how it shows on the card.</p>
        <label className="k-field"><span>Business name</span><input className="k-input" autoFocus maxLength={40} placeholder={placeById(d.placeType).sampleName} value={d.shopName} onChange={(e) => setD({ ...d, shopName: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && canNext && next()} /></label>
      </>
    );
  } else if (cur === 'goal') {
    body = (
      <>
        <h1 ref={heading} tabIndex={-1}>What should the card do for you?</h1>
        <p className="k-wiz-sub">Pick the one that matters most.</p>
        <Options label="Goal" value={d.goal} options={GOALS.map((g) => [g, g])} onChange={(g) => setD({ ...d, goal: g })} />
      </>
    );
  } else if (cur === 'look') {
    body = (
      <>
        <h1 ref={heading} tabIndex={-1}>Make it look like yours.</h1>
        <span className="k-field">
          <span>Colour</span>
          <span className="k-swatches" role="radiogroup" aria-label="Colour">
            {PRESETS.map((p) => (
              <button key={p.id} type="button" role="radio" aria-checked={d.design.cardColor === p.card} aria-label={p.label} className="k-swatch" style={{ background: p.card }} onClick={() => setD({ ...d, design: { ...d.design, cardColor: p.card, stampColor: p.stamp } })}><i style={{ background: p.stamp }} /></button>
            ))}
          </span>
        </span>
        <LogoPick value={d.logoDataUrl} onChange={(v) => setD({ ...d, logoDataUrl: v, logoUrl: v })} />
      </>
    );
  } else if (cur === 'where') {
    body = (
      <>
        <h1 ref={heading} tabIndex={-1}>Where is {d.shopName || 'your shop'}?</h1>
        <p className="k-wiz-sub">When a customer walks by, your card can come up on their lock screen.</p>
        <label className="k-field"><span>Your shop&apos;s address</span><input className="k-input" autoComplete="street-address" placeholder="Start typing the street or shop name" maxLength={160} value={d.address} onChange={(e) => setD({ ...d, address: e.target.value })} /></label>
      </>
    );
  } else if (cur === 'message') {
    body = (
      <>
        <h1 ref={heading} tabIndex={-1}>What should it say when they walk by?</h1>
        <p className="k-wiz-sub">Tap one to see it on their phone.</p>
        <span className="k-options" role="group" aria-label="Walk-by message">
          {msgs.map(([l, m], j) => (
            <button key={l} type="button" className="k-option" aria-pressed={d.walkby === j} onClick={() => setD({ ...d, walkby: j })}><small>{l}</small>{j === 3 ? 'Write my own' : m}</button>
          ))}
        </span>
        {d.walkby === 3 && <label className="k-field"><span>Your message</span><input className="k-input" maxLength={60} value={d.ownMessage} onChange={(e) => setD({ ...d, ownMessage: e.target.value })} /></label>}
      </>
    );
  } else if (cur === 'designing') {
    body = <Designing d={d} headingRef={heading} onDone={() => go('save')} />;
  } else if (cur === 'save') {
    body = <SaveGate d={d} setD={setD} markSaved={() => (saved.current = true)} headingRef={heading} />;
  } else {
    body = <PartEditor part={cur as PartId} d={d} set={set} headingRef={heading} tid={null} />;
  }

  const crumb = (s: string) => STEP_LABEL[s] ?? PART_LABEL[s as PartId] ?? s;
  const wide = cur === 'kind';
  const nextLabel = cur === 'message' ? 'Make my card' : cur === 'where' && !d.address.trim() ? 'Skip this' : 'Next';
  return (
    <main className="arc arc-wiz k-wiz-arc" id="main">
      <section className="wizard wrap" aria-label="Make your card">
        <div className="wizard-banner">
          <A className="wizard-home" href="/">HUH<span>PERKS</span></A>
          <span>YOUR SHOP SETUP</span>
          <strong>STEP {i + 1} / {list.length}</strong>
        </div>
        <div className="wizard-progress" role="progressbar" aria-label="Progress" aria-valuemin={1} aria-valuemax={list.length} aria-valuenow={i + 1} aria-valuetext={`Step ${i + 1} of ${list.length}`}>
          <i style={{ ['--done' as string]: `${((i + 1) / list.length) * 100}%` }} />
        </div>
        <ol className="crumbs" aria-label="Setup steps">
          {list.map((s, j) => (
            <li key={s} aria-current={j === i ? 'step' : undefined} data-done={j < i}>
              {j < i ? <button type="button" className="crumb-back" onClick={() => go(s)}>{crumb(s)}</button> : crumb(s)}
            </li>
          ))}
        </ol>
        <div className={`wizard-grid${wide ? ' wizard-wide' : ''}`}>
          <div className="question k-wiz-q">
            <p className="q-step">{crumb(cur)} · {i + 1} / {list.length}</p>
            {body}
            <div className="q-actions">
              <button type="button" className="text-btn" onClick={back} aria-label={i === 0 ? 'Back to the home page' : 'Back'}>{i === 0 ? 'Back to home' : 'Back'}</button>
              <button type="button" className="text-btn k-wiz-exit" onClick={exit} aria-label={user ? 'Save and go to your dashboard' : 'Save and go to the home page'}>Save &amp; exit</button>
              {doneSteps.includes(cur) && (
                <button type="button" className="btn k-wiz-done" disabled={!canDone} onClick={done} aria-label="Done: keep the suggested settings for the rest and make my card" data-hp-id={UI.wizard.done}>Done</button>
              )}
              {!['place', 'kind', 'designing', 'save'].includes(cur) && (
                <button type="button" className="btn lime" disabled={!canNext} onClick={next}>{nextLabel}</button>
              )}
            </div>
          </div>
          {!wide && (
            <aside className="preview" aria-label="Your card">
              <WizardPreview d={d} lock={lock} msg={d.walkby === 3 ? d.ownMessage || 'Your own words' : msgs[d.walkby]![1]} filled={sampleFilled} />
            </aside>
          )}
        </div>
      </section>
    </main>
  );
}

const STEP_LABEL: Record<string, string> = { place: 'Template', kind: 'Card', name: 'Name', goal: 'Goal', look: 'Brand', where: 'Location', message: 'Walk-by', designing: 'Review', save: 'Signup' };

/** The prototype's live phone preview (Join / Wallet / Checkout tabs) on the draft's real design and rules. */
function WizardPreview({ d, lock, msg, filled }: { d: WDraft; lock: boolean; msg: string; filled?: number }) {
  const [tab, setTab] = useState<'join' | 'wallet' | 'checkout'>('wallet');
  const shown = lock ? 'lock' : tab;
  const shop = d.shopName || 'Your business';
  const c = d.config as any;
  const place = placeById(d.placeType);
  return (
    <>
      <div className="preview-kicker"><span>LIVE PHONE PREVIEW</span><span>YOUR DRAFT</span></div>
      {!lock && (
        <div className="preview-tabs" role="group" aria-label="Phone preview">
          {([['join', 'Join'], ['wallet', 'Wallet'], ['checkout', 'Checkout']] as const).map(([v, l]) => (
            <button key={v} type="button" className="p-tab" aria-pressed={tab === v} onClick={() => setTab(v)}>{l}</button>
          ))}
        </div>
      )}
      <div className="handset">
        <div className="device"><span>9:41</span><b aria-hidden="true" /><span aria-hidden="true">● ▰</span></div>
        <div className="screen-title">{shown === 'wallet' ? 'Google Wallet' : shown === 'join' ? 'Customer join' : shown === 'checkout' ? 'Staff checkout' : 'Lock screen'}</div>
        {shown === 'wallet' && <Pass scene kind={d.kind} config={d.config} design={d.design} shopName={shop} logoUrl={d.logoDataUrl} member="Ana R." filled={filled} />}
        {shown === 'join' && (
          <div className="pass-body" style={{ ['--accent' as string]: d.design.stampColor }}>
            <div className="pass-head">{shop}</div>
            <p className="pass-stamps">Join the rewards club</p>
            <p className="pass-rule">{d.kind === 'stamps' || d.kind === 'spin' ? `${c.stamps} paid visits for: ${c.reward ?? c.line ?? place.rewards[0]}` : KIND_META[d.kind].blurb}</p>
            <p className="pass-rule">No app or password. Name, birthday and email are optional.</p>
            <p className="screen-note">Your counter QR opens a page like this.</p>
          </div>
        )}
        {shown === 'checkout' && (
          <div className="pass-body" style={{ ['--accent' as string]: d.design.stampColor }}>
            <div className="pass-head">Staff checkout</div>
            <div className="scan-frame" aria-hidden="true"><Glyph s={d.design.symbol} /></div>
            <p className="pass-stamps">Ready to scan</p>
            <p className="pass-rule">{shop}</p>
            <p className="screen-note">A scan finds the card. Only confirming a paid visit adds a stamp.</p>
          </div>
        )}
        {shown === 'lock' && (
          <span className="k-phone-screen k-lock" style={{ minHeight: 360 }}><span className="k-lock-time">9:41</span><span className="k-notif" style={{ ['--pass-stamp' as string]: d.design.stampColor }}><Seal design={d.design} shopName={shop.slice(0, 1)} logoUrl={d.logoDataUrl} /><span><b>{shop}</b><p>{msg}</p></span></span></span>
        )}
      </div>
      <p className="preview-note">{lock ? 'What a phone can show outside your shop.' : 'It changes as you answer. No pass is issued yet.'}</p>
    </>
  );
}

/**
 * 01 Template: Ram's gallery (chatgpt/dist app.js `templates`, quiz view): the same 11 templates, names, hints, colours
 * and sticker art, from src/themes/landing.json. Each seeds its HuhPerks place type (data-testid tpl-<place>).
 */
type Template = { id: string; place: string; name: string; hint: string; art?: [number, number, number, number]; colour: string };
const TEMPLATES = landing.templates as Template[];
function TemplateGallery({ value, onPick }: { value: string | null; onPick: (id: string) => void }) {
  return (
    <ul className="gallery wiz-gallery" aria-label="Templates">
      {TEMPLATES.map((t) => {
        const p = placeById(t.place);
        return (
          <li key={t.id}>
            <button type="button" className="tile" data-testid={`tpl-${t.place}`} data-template={t.id} aria-pressed={value === t.place} aria-label={`${t.name} template: ${t.hint}`} onClick={() => onPick(t.place)}>
              {t.art ? (
                <svg viewBox={t.art.join(' ')} width={t.art[2]} height={t.art[3]} aria-hidden="true"><image href="/brand/proto/templates.webp" width="1586" height="992" /></svg>
              ) : (
                <><span className={`tile-new${t.colour === '#234dff' ? ' cobalt' : ''}`} style={{ ['--tile-accent' as string]: t.colour }}><Glyph s={p.symbol} /></span><strong className="tile-name">{t.name}</strong></>
              )}
              <small>{t.hint}</small>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function LogoPick({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState<string | null>(null);
  return (
    <span className="k-field">
      <span>Logo (optional)</span>
      <span className="k-actions">
        {value && <img src={value} alt="Your logo" width={56} height={56} style={{ borderRadius: 12, objectFit: 'cover' }} />}
        <button type="button" className="k-btn" onClick={() => file.current?.click()}>{value ? 'Change your logo' : 'Add your logo'}</button>
        {value && <button type="button" className="k-link" onClick={() => onChange(null)}>Remove</button>}
      </span>
      <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (!f) return;
        if (f.size > 256 * 1024) return setErr('The image must be 256 KB or smaller.');
        const r = new FileReader();
        r.onload = () => { setErr(null); onChange(String(r.result)); };
        r.readAsDataURL(f);
      }} />
      <small className="k-help">A PNG or JPG up to 256 KB. It can go on every stamp. You can add it later too.</small>
      {err && <small className="k-err">{err}</small>}
    </span>
  );
}

function Designing({ d, headingRef, onDone }: { d: WDraft; headingRef: React.RefObject<HTMLHeadingElement | null>; onDone: () => void }) {
  const c = d.config as any;
  const colour = PRESETS.find((p) => p.card === d.design.cardColor)?.label ?? 'Your colour';
  const lines = useMemo(() => [
    `${colour}, from edge to edge`,
    d.shopName || 'Your business',
    d.kind === 'stamps' ? `${c.stamps} stamps${c.gift?.on ? `, with a gift at stamp ${c.gift.atStamp}` : ''}` : d.kind === 'spin' ? `${c.stamps} stamps and a prize wheel` : d.kind === 'points' ? `${c.rewards.length} rewards` : d.kind === 'levels' ? `${c.levels.length} levels` : d.kind === 'prepaid' ? 'The balance they spend' : d.kind === 'membership' ? `${c.visits} visits a ${c.period}` : d.kind === 'visit_pack' ? `${c.visits} visits in the pack` : 'The offer',
    d.kind === 'stamps' ? c.reward : d.kind === 'spin' ? c.line : d.kind === 'coupon' ? c.offer : d.kind === 'membership' ? `Plan: ${c.planName}` : d.kind === 'visit_pack' ? `Pack: ${c.packName}` : d.kind === 'points' ? `Next reward: ${c.rewards[0].title}` : d.kind === 'levels' ? `Your perk: ${c.levels[0].perk ?? 'Thanks for coming back'}` : `Top up: ${c.bonusPercent}% extra`,
    'The code your staff scan',
  ], [d, c, colour]);
  const [n, setN] = useState(0);
  useEffect(() => {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (n > lines.length) {
      const t = setTimeout(onDone, reduce ? 300 : 900);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setN((x) => x + 1), reduce ? 80 : 520);
    return () => clearTimeout(t);
  }, [n, lines.length, onDone]);
  return (
    <>
      <h1 ref={headingRef} tabIndex={-1} aria-live="polite">{n > lines.length - 1 ? 'Here it is.' : 'Designing your card…'}</h1>
      <p className="k-wiz-sub">For {d.shopName || 'your business'}, from your answers.</p>
      <ul className="k-check">
        {lines.map((l, j) => (
          <li key={j} data-state={j < n ? 'done' : j === n ? 'run' : 'wait'}><i>{j < n && <Icon name="check" size={16} />}</i>{l}</li>
        ))}
      </ul>
    </>
  );
}

function SaveGate({ d, setD, headingRef, markSaved }: { d: WDraft; setD: (fn: (x: WDraft) => WDraft) => void; headingRef: React.RefObject<HTMLHeadingElement | null>; markSaved: () => void }) {
  const { me, refresh } = useSession();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const owner = me?.shops.find((s) => s.role === 'owner');
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const p = placeById(d.placeType);
      const c = d.config as any;
      const program = { template: p.template, shopName: d.shopName.trim(), accent: d.design.stampColor, stampIcon: p.template === 'barber' ? 'scissors' : p.template === 'cafe' ? 'cup' : 'mark', stampsRequired: c.stamps ?? 8, rewardText: c.reward ?? 'A reward', rewardTerms: 'One stamp per paid visit. No cash value.', bookingUrl: null };
      const v2 = { kind: d.kind, config: d.config, design: { ...d.design, cardName: d.shopName.trim() }, placeType: d.placeType };
      const key = d.saveKey ?? newKey('save');
      if (!d.saveKey) setD((x) => ({ ...x, saveKey: key }));
      let tid = owner?.tenantId;
      if (!tid) tid = (await api<{ tenantId: string }>('POST', '/api/shops', { program, v2 }, { idempotencyKey: key })).tenantId;
      const logoAssetId = await pushLogo(tid, d.logoDataUrl);
      await api('PUT', `/api/t/${tid}/program`, { program, v2, ...(logoAssetId ? { logoAssetId } : {}) });
      const st = await api<{ program: { status: string } }>('GET', `/api/t/${tid}/program`);
      if (st.program.status === 'draft') await api('POST', `/api/t/${tid}/program/status`, { status: 'test' });
      if (d.address.trim()) await api('PUT', `/api/t/${tid}/settings/details`, { value: { address: d.address.trim(), hours: '', instagram: '', website: '' } });
      markSaved();
      localStorage.removeItem(KEY);
      await refresh();
      // Done and Save both land on the card hub, the same place Done on the signed-in setup steps goes
      navigate(DONE_TARGET);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <h1 ref={headingRef} tabIndex={-1}>Your card is ready. Where should we keep it?</h1>
      <p className="k-wiz-sub">Make an account and the card is in it, ready to use.</p>
      {!me?.user ? (
        <div className="k-tile">
          <AuthPanel intro="Your card stays on this device while you sign up or sign in." onDone={() => void refresh()} />
          <p className="k-help">By creating an account you agree to our <A href="/privacy">privacy notice</A>. HuhPerks is free during the pilot, and no bank card is needed.</p>
        </div>
      ) : (
        <div className="k-tile">
          <p>Signed in as {me.user.displayName}. {owner ? 'This replaces the card on your shop.' : 'We will make your shop with this card.'}</p>
          <button type="button" className="k-btn k-btn--lime" disabled={busy} onClick={save}>Save my card</button>
          {err && <p className="k-err" role="alert">{err}</p>}
        </div>
      )}
    </>
  );
}
