/**
 * Public landing page, the only screen in the arcade style (Ram, 12 Dec 2026). Ported from the ChatGPT prototype
 * (chatgpt/dist/index.html + app.js on main @ 8713086): hero with the illustrative card, ticker, the scroll story
 * ("The making of a regular"), what works, at the till, the card lab, card kinds, counter kit, pilot pricing, FAQ.
 * The prototype's demo-only parts (simulated sign-in, practice desk) are replaced by links into the real product.
 * Every card on this page is illustrative; nothing here issues a Wallet pass.
 */
import { useEffect, useRef, useState } from 'react';
import '../app/theme.css';
import './arcade.css';
import { A, navigate, useTitle } from '../lib/router';
import { PLACES, placeById, KIND_META, KIND_ORDER } from '../../shared/card-model';
import { PRESETS, parseDesign, type CardDesign, type StampSymbol } from '../../shared/schemas/design';
import { Pass } from '../app/pass';
import { ArcadeCard, inkFor } from '../components/arcadeCard';
import { kindDefaults } from '../app/cardState';
import landing from '../../themes/landing.json' with { type: 'json' };
import { SYMBOLS } from '../app/pass';

const WIZARD_KEY = 'huhperks.wizard.v2';
const PALETTE: [string, string][] = [['Cobalt', '#234dff'], ['Lime', '#d5ff39'], ['Coral', '#ff776c'], ['Cyan', '#2edaff'], ['Lilac', '#d47aff'], ['Gold', '#ffc849']];

// ---- the scroll story (prototype taleScenes / drawTale) -----------------------------------------------------
const RIDER = '<svg viewBox="0 0 145 120" aria-hidden="true"><g stroke="#191d35" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M22 104h103" stroke="#1b245550" stroke-width="5"/><g class="rider-board"><path d="M26 101c5 4 11 5 18 5h63c8 0 13-2 17-6" fill="none" stroke="#191d35" stroke-width="7"/><path d="M28 99c5 4 11 5 18 5h60c7 0 13-2 17-6" fill="none" stroke="#d5ff39" stroke-width="3"/><circle cx="47" cy="111" r="5" fill="#fd9c88"/><circle cx="101" cy="111" r="5" fill="#fd9c88"/></g><g class="rider-body"><path d="M67 63c11 4 22 5 33 11l-8 12-15 7-10-10 12-8-19-3z" fill="#3c57c0"/><path d="M55 65l15 5-11 13-10 15-14-6 7-15z" fill="#5571e5"/><path d="M31 91l16 2 7 6-3 5H30z" fill="#dcff41"/><path d="M83 85l8-5 12 13-1 6-14 3-10-6z" fill="#f3f5ff"/><path d="M52 39l14-4 14 13-5 16-21 7-13-7z" fill="#8f72f9"/><path d="M47 48 32 69 21 73l-4-8 11-4 12-20z" fill="#b09bff"/><path d="M24 64c1 5 0 10-5 11-2 0-5-3-7-7z" fill="#ffb88d"/><path d="M72 44l17 10 16-6 7 8-20 10-20-10z" fill="#624ace"/><path d="M103 49c2-7 12-6 14-1 1 4-2 8-6 8z" fill="#ffb88d"/><path d="M46 35c1-8 7-18 17-20 11-2 20 4 20 15l-3 10-13 6-13-3z" fill="#f8a779"/><path d="M65 30h2m9 0h2m-11 7c3 2 7 2 9-1" fill="none"/><path d="M45 31C40 22 47 10 56 7c13-4 26 1 30 13l1 7-15-3-12 5z" fill="#27d9f9"/><path d="m51 16 6-5m3 9 10-4m-21 8 8-1" fill="none" stroke="#f8fdff"/><path d="m78 28 15 1 4 6-13 1" fill="#21294c"/><path d="M65 43l-3 8-7-2 1-8" fill="#f8a779"/></g></g><path d="M3 88h15m-4 8h11m99-16h14" stroke="#fbf8ff" stroke-width="3" stroke-linecap="round"/></svg>';
const WALKER = (hair = '#27d9f9', skinHi = '#bff6ff', top = '#8f72f9') =>
  `<div class="shop-walker" aria-hidden="true"><div class="walker-shadow"></div><svg class="walker-svg" viewBox="0 0 90 106" width="90" height="106"><g stroke="#191d35" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><g class="walker-leg leg-back"><path d="M37 69l14 1 4 22-11 3-10-13z" fill="#354275"/><path d="M43 91c9 0 12 0 18 2l6 5-2 5H43z" fill="#202c58"/><path d="M44 100h20" stroke="#fff"/></g><g class="walker-leg leg-front"><path d="M29 70l16-1 1 13-7 14-13-3 5-12z" fill="#5b70cb"/><path d="M28 91l12 2c5 1 10 5 10 8l-3 3H25z" fill="#d5ff39"/><path d="M26 101h21" stroke="#fff"/></g><g class="walker-arm arm-back"><path d="M41 49c7-8 12-4 17 2l6 10-9 5-9-10z" fill="#3654d7"/><path d="M57 63c4-5 9-4 11 1 1 2-1 5-3 6-4 0-7-2-8-7z" fill="#ffb483"/></g><path d="M23 51c4-9 25-11 29-1l6 20c-4 7-25 9-34 2z" fill="${top}"/><path d="M28 67c8 2 17 1 25-2M32 46c1 6 8 7 11 0" fill="none" stroke="#252957"/><path d="M24 50c-6 2-10 8-7 17l7 3 6-12z" fill="#596be6"/><path d="M23 67c-7-3-7 4-5 7 2 2 5 1 7-1z" fill="#ffb483"/><path d="M27 41c-4-4-4-11-3-17 1-12 26-15 33 0l1 14-8 7-15 1z" fill="#f3a277"/><path d="M38 31h2m12 0h2m-11 8c3 2 5 1 7-1" fill="none"/><path d="M22 30v-8C19 9 44 5 54 16l7 9-6 3-11-5-7 5-6-2-3 7z" fill="#192344"/><path d="M22 20c-1-8 7-12 20-12 9 0 16 6 17 12l-21 1z" fill="${hair}"/><path d="M41 21c7-3 23-5 26-1s-8 7-17 7z" fill="${skinHi}"/></g></svg></div>`;

type Phase = 'arrival' | 'door' | 'scan' | 'join' | 'saved' | 'confirm' | 'stamped' | 'exit' | 'referral' | 'review' | 'reward';
const SCENES = [
  { tag: 'OPEN', tone: 'day' },
  { tag: 'SCAN THE SIGN', tone: 'mint' },
  { tag: 'PAID VISIT', tone: 'gold' },
  { tag: 'BRING A FRIEND', tone: 'pink', label: 'BRING A FRIEND', title: 'Coffee together?', copy: 'A link to a new card of their own. Not a copy of Maya’s.', action: 'Invite link · illustration' },
  { tag: 'HONEST REVIEWS', tone: 'blue', label: 'GOOGLE REVIEW', title: 'How was your visit?', copy: 'Honest feedback. No reward for posting.', action: 'Review link · illustration' },
  { tag: 'COFFEE ON US', tone: 'lime' },
] as const;
function phaseOf(i: number, p: number): Phase {
  if (i === 0) return p < 0.48 ? 'arrival' : 'door';
  if (i === 1) return p < 0.4 ? 'scan' : p < 0.72 ? 'join' : 'saved';
  if (i === 2) return p < 0.34 ? 'confirm' : p < 0.69 ? 'stamped' : 'exit';
  return (['referral', 'review', 'reward'] as const)[i - 3]!;
}
const STICKER: Partial<Record<Phase, string>> = { door: 'THROUGH THE DOOR', join: 'JOIN THE CAFÉ', saved: 'CARD SAVED', stamped: '+1 PAID VISIT', exit: 'SEE YOU NEXT TIME' };

function TalePanel({ i, phase }: { i: number; phase: Phase }) {
  const s = SCENES[i]!;
  if (phase === 'arrival' || phase === 'door') return <div className="tale-sign"><span className="badge">FLAT OUT COFFEE</span><strong>Good coffee.<br />Better company.</strong><p>Six paid visits. Your next coffee is on us.</p><span className="tale-glyph">✦</span></div>;
  if (phase === 'scan') return <div className="phone-camera"><small>CAMERA</small><span className="camera-view"><i /><b>▦</b></span><strong>Point at the counter QR</strong></div>;
  if (phase === 'join') return <div className="tale-sign join"><span className="badge">FLAT OUT COFFEE</span><strong>Join the regulars.</strong><p>Six visits. A free coffee.</p><span className="tale-demo-action">Add to Wallet · illustration</span></div>;
  if (phase === 'confirm') return <div className="tale-sign"><span className="badge">STAFF VIEW</span><strong>Confirm paid visit</strong><p>One stamp for this checkout.</p><span className="tale-demo-action">Payment checked</span></div>;
  if ('label' in s) return <div className="tale-sign join"><span className="badge">{s.label}</span><strong>{s.title}</strong><p>{s.copy}</p><span className="tale-demo-action">{s.action}</span></div>;
  const n = phase === 'saved' ? 0 : i === 2 ? 1 : 6;
  return (
    <>
      <span className="badge">{phase === 'saved' ? 'CARD SAVED' : phase === 'stamped' || phase === 'exit' ? 'STAMP ADDED' : 'REWARD READY'}</span>
      <ArcadeCard name="Flat Out Coffee" reward="Free regular coffee" color="#d5ff39" symbol="cup" n={n} count={6} />
    </>
  );
}

function Story() {
  const [idx, setIdx] = useState(0);
  const [phase, setPhase] = useState<Phase>('arrival');
  const stage = useRef<HTMLDivElement>(null);
  const street = useRef<HTMLDivElement>(null);
  const actor = useRef<HTMLDivElement>(null);
  const meter = useRef<HTMLSpanElement>(null);
  const steps = useRef<HTMLOListElement>(null);
  useEffect(() => {
    let frame = 0;
    const draw = () => {
      frame = 0;
      const list = [...(steps.current?.querySelectorAll<HTMLElement>('[data-tale]') ?? [])];
      const st = street.current, ac = actor.current;
      if (!list.length || !st || !ac) return;
      const compact = matchMedia('(max-width:680px)').matches;
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const marker = innerHeight * (compact ? 0.67 : 0.53);
      const rects = list.map((s) => s.getBoundingClientRect());
      let i = 0;
      rects.forEach((r, j) => { if (r.top <= marker) i = j; });
      const rect = rects[i]!;
      const p = Math.max(0, Math.min(1, (marker - rect.top) / Math.max(1, rect.height)));
      const ph = phaseOf(i, p);
      setIdx(i);
      setPhase(ph);
      const inside = i === 1 || (i === 2 && ph !== 'exit');
      st.dataset.inside = String(inside);
      const door = st.querySelector('.street-door')!.getBoundingClientRect(), view = st.getBoundingClientRect(), w = st.clientWidth;
      const dx = door.left - view.left + door.width / 2 - w * 0.1 - ac.offsetWidth * 0.32;
      const t = ph === 'door' ? (p - 0.48) / 0.52 : ph === 'exit' ? (p - 0.69) / 0.31 : p;
      const x = ph === 'arrival' ? dx * 0.83 * Math.min(p / 0.48, 1) : ph === 'door' ? dx * (0.83 + 0.17 * t) : ph === 'exit' ? dx + w * 0.09 * t : inside ? w * 0.23 : i === 5 ? w * (0.15 + 0.28 * t) : w * 0.48;
      const y = ph === 'door' ? -29 * t : ph === 'exit' ? -29 * (1 - t) : 0;
      ac.style.transform = `translate(${Math.round(reduced ? dx * 0.84 : x)}px,${Math.round(reduced ? 0 : y)}px) scale(${(ph === 'door' && !reduced ? 1 - 0.19 * t : ph === 'exit' && !reduced ? 0.81 + 0.19 * t : 1).toFixed(2)})`;
      ac.style.opacity = String(ph === 'door' && !reduced ? Math.max(0, 1 - Math.max(0, t - 0.86) / 0.14) : ph === 'exit' && !reduced ? Math.min(1, 0.12 + t * 4) : 1);
      st.dataset.walking = String(!reduced && ['arrival', 'door', 'exit', 'reward'].includes(ph) && p < 0.97 && rect.top <= marker);
      if (meter.current) meter.current.style.width = `${((i + p) / SCENES.length) * 100}%`;
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(draw); };
    draw();
    addEventListener('scroll', schedule, { passive: true });
    addEventListener('resize', schedule);
    return () => { removeEventListener('scroll', schedule); removeEventListener('resize', schedule); cancelAnimationFrame(frame); };
  }, []);
  const actorHtml = phase === 'arrival' ? RIDER : idx === 5 ? `<div class="walker-pair">${WALKER()}${WALKER('#ff826e', '#ffb39e', '#3154ff')}</div>` : WALKER() + (phase === 'exit' ? '<span class="walkout-cup">☕</span>' : '');
  return (
    <section className="wrap section story" id="story" aria-labelledby="story-title">
      <div className="section-top">
        <div><span className="badge">A DAY ON THE HIGH STREET</span><h2 id="story-title">The making of<br />a regular.</h2></div>
        <div className="scroll-intro"><p>One café. One customer. Six moments.</p><a className="text-btn" href="#maker">Skip to the card lab</a></div>
      </div>
      <div className="scroll-tale">
        <div className="tale-stage" aria-hidden="true" ref={stage} data-tone={SCENES[idx]!.tone} data-phase={phase}>
          <div className="tale-strip"><span>FLAT OUT <b>✦</b> COFFEE</span><span>{String(idx + 1).padStart(2, '0')} / 06</span></div>
          <div className="story-layout">
            <div className="story-street" ref={street} data-beat={idx}>
              <div className="scene-glow" /><div className="street-cloud" /><div className="city-block city-left" /><div className="city-block city-right" />
              <div className="street-shop"><div className="street-sign">FLAT OUT<br />COFFEE</div><div className="street-awning" /><div className="street-shop-bottom"><div className="street-window"><b>JOIN<br />HERE</b></div><div className="street-door"><i className="door-leaf" /></div></div></div>
              <div className="tale-interior"><div className="inside-neon">FLAT OUT<small>ESPRESSO BAR</small></div><div className="inside-counter"><span>ORDER HERE</span><i>☕</i></div><div className="scan-plate"><span>JOIN THE CLUB</span><svg viewBox="0 0 42 42" className="demo-code"><path fill="#fff" d="M0 0h42v42H0z" /><path fill="#151425" d="M4 4h12v12H4zm22 0h12v12H26zM4 26h12v12H4zM20 5h3v7h-3zm-1 12h6v5h-6zM5 19h8v4H5zm10 3h7v4h-7zm9 3h6v6h-6zm8-6h5v9h-5zm-13 9h3v9h-3zm10 5h8v4h-8z" /><path fill="#fff" d="M7 7h6v6H7zm22 0h6v6h-6zM7 29h6v6H7z" /><path fill="#151425" d="M9 9h2v2H9zm22 0h2v2h-2zM9 31h2v2H9z" /></svg><i className="scan-sweep" /></div></div>
              <div className="street-curb" />
              <div className="street-actor" ref={actor} dangerouslySetInnerHTML={{ __html: actorHtml }} />
              <span className="stamp-burst">✦</span><span className="tale-sticker">{STICKER[phase] ?? SCENES[idx]!.tag}</span>
            </div>
            <div className="tale-phone"><div className="phone-body"><div className="tale-speaker" /><div className="tale-screen"><TalePanel i={idx} phase={phase} /></div></div></div>
          </div>
          <div className="tale-meter"><span ref={meter} /></div>
        </div>
        <ol className="tale-steps" aria-label="The customer journey" ref={steps}>
          <li className="tale-step" data-tale="0" data-current={idx === 0 || undefined}><span className="tale-label">01 / FIRST VISIT</span><h3>One flat white.</h3><p>Maya parks her board and heads inside.</p></li>
          <li className="tale-step" data-tale="1" data-current={idx === 1 || undefined}><span className="tale-label">02 / JOIN WITH QR</span><h3>Scan. Save.</h3><p>She scans the counter sign and saves the café’s card to her phone’s Wallet. No app, no password.</p></li>
          <li className="tale-step" data-tale="2" data-current={idx === 2 || undefined}><span className="tale-label">03 / PAID VISIT</span><h3>Out with a stamp.</h3><p>Staff confirm the payment. Maya leaves with a coffee and one stamp.</p></li>
          <li className="tale-step" data-tale="3" data-current={idx === 3 || undefined}><span className="tale-label">04 / BRING A FRIEND</span><h3>Make it two.</h3><p>Maya shares a link. Her friend gets a card of their own.</p></li>
          <li className="tale-step" data-tale="4" data-current={idx === 4 || undefined}><span className="tale-label">05 / GOOGLE REVIEW</span><h3>How was it?</h3><p>An optional link asks for an honest Google review. No reward attached.</p></li>
          <li className="tale-step" data-tale="5" data-current={idx === 5 || undefined}><span className="tale-label">06 / REWARD</span><h3>This one’s on us.</h3><p>Six paid visits unlock a free coffee. Staff redeem it at the till.</p><A className="btn lime" href="/create">Design your card</A></li>
        </ol>
      </div>
    </section>
  );
}

// ---- the card lab -------------------------------------------------------------------------------------------
function Lab() {
  const [place, setPlace] = useState('cafe');
  const pl = placeById(place);
  const [name, setName] = useState('Flat Out Coffee');
  const [reward, setReward] = useState(pl.rewards[0]);
  const [count, setCount] = useState(6);
  const [color, setColor] = useState('#d5ff39');
  const [n, setN] = useState(2);
  const c = Math.max(2, Math.min(12, Math.round(count) || 2));
  const filled = Math.min(n, c);
  const use = () => {
    const base = (parseDesign({}) as { value: CardDesign }).value;
    const pr = PRESETS.find((p) => p.id === pl.preset)!;
    const cfg = { ...(kindDefaults('stamps', pl.id) as Record<string, unknown>), stamps: c, reward: reward.trim() || pl.rewards[0] };
    const draft = { kind: 'stamps', config: cfg, design: { ...base, cardColor: pr.card, stampColor: color, symbol: pl.symbol }, shopName: name.trim(), logoUrl: null, logoAssetId: null, placeType: pl.id, goal: null, address: '', walkby: 0, ownMessage: '', logoDataUrl: null, saveKey: null };
    localStorage.setItem(WIZARD_KEY, JSON.stringify(draft)); // card design data only, no personal data
    navigate('/create/goal');
  };
  return (
    <section className="wrap section" id="maker" aria-labelledby="maker-title">
      <span className="badge">TRY IT BEFORE YOU SIGN UP</span>
      <h2 id="maker-title">Design it. Stamp it.</h2>
      <p>Change the shop, reward or colour. Keep it as your real card.</p>
      <div className="landing-lab">
        <div className="lab-controls">
          <label className="field">What kind of business?
            <select value={place} onChange={(e) => { const p = placeById(e.target.value); setPlace(p.id); setReward(p.rewards[0]); setCount(p.stamps > 12 ? 12 : p.stamps); setName(p.sampleName); }}>
              {PLACES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </label>
          <label className="field">Shop name<input maxLength={40} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label className="field">What’s the reward?<input maxLength={70} autoComplete="off" value={reward} onChange={(e) => setReward(e.target.value)} /></label>
          <label className="field">Paid visits to earn it<input type="number" step={1} inputMode="numeric" min={2} max={12} value={count} onChange={(e) => setCount(Number(e.target.value))} /></label>
          <div className="lab-style"><p id="lab-colour">Stamp colour</p>
            <div className="swatches" role="radiogroup" aria-labelledby="lab-colour">
              {PALETTE.map(([l, h]) => <button key={h} type="button" role="radio" className="swatch" aria-checked={color === h} aria-pressed={color === h} aria-label={l} style={{ background: h }} onClick={() => setColor(h)} />)}
            </div>
          </div>
          <button type="button" className="btn lime" onClick={use} disabled={name.trim().length < 2}>Use this design</button>
        </div>
        <div className="lab-stage">
          <span className="badge">CUSTOMER VIEW · PREVIEW</span>
          <ArcadeCard name={name || 'Your shop'} reward={reward || pl.rewards[0]} color={color} symbol={pl.symbol} n={filled} count={c} />
          <div className="actions lab-actions">
            <button type="button" className="btn" disabled={filled === 0} onClick={() => setN(0)}>Reset stamps</button>
            <button type="button" className="btn lime" disabled={filled >= c} onClick={() => setN(filled + 1)}>Add a stamp</button>
          </div>
          <p className="status" aria-live="polite">{filled >= c ? 'Reward ready' : `${filled} of ${c} stamps`}</p>
        </div>
      </div>
    </section>
  );
}

function Kinds() {
  const [k, setK] = useState<(typeof KIND_ORDER)[number]>('stamps');
  const p = placeById(k === 'membership' || k === 'visit_pack' ? 'gym' : k === 'levels' || k === 'prepaid' ? 'hair' : 'cafe');
  const pr = PRESETS.find((x) => x.id === KIND_META[k].preset)!;
  const design = { ...(parseDesign({}) as { value: CardDesign }).value, cardColor: pr.card, stampColor: pr.stamp, symbol: p.symbol };
  return (
    <section className="wrap section game-frame" id="cards" aria-labelledby="formats-title">
      <div className="section-top"><div><span className="badge">PICK A FORMAT</span><h2 id="formats-title">Eight kinds of card.</h2></div><p>Same counter, same scan. Tap one to see it.</p></div>
      <div className="arc-kinds">
        <div className="arc-kind-list" role="radiogroup" aria-label="Kind of card">
          {KIND_ORDER.map((x) => (
            <button key={x} type="button" role="radio" aria-checked={x === k} className="arc-kind" onClick={() => setK(x)}>{KIND_META[x].name}</button>
          ))}
        </div>
        <div className="arc-kind-stage">
          <Pass kind={k} config={kindDefaults(k, p.id)} design={design} shopName={p.sampleName} member="Maya" filled={k === 'stamps' || k === 'spin' ? 3 : undefined} hideCode />
          <p>{KIND_META[k].blurb}</p>
          <A className="btn lime" href="/create">Pick yours</A>
        </div>
      </div>
    </section>
  );
}


// ---- v4 sections from Ram's prototype (origin/main 91fe8c2): templates gallery, features, scoreboard, what's live
type Tpl = { id: string; place: string; name: string; hint: string; art?: number[]; colour?: string; group: string };
const TEMPLATES = landing.templates as Tpl[];
function seedFromPlace(placeId: string) {
  const pl = placeById(placeId);
  const base = (parseDesign({}) as { value: CardDesign }).value;
  const pr = PRESETS.find((p) => p.id === pl.preset)!;
  const cfg = { ...(kindDefaults('stamps', pl.id) as Record<string, unknown>) };
  const draft = { kind: 'stamps', config: cfg, design: { ...base, cardColor: pr.card, stampColor: pr.stamp, symbol: pl.symbol }, shopName: '', logoUrl: null, logoAssetId: null, placeType: pl.id, goal: null, address: '', walkby: 0, ownMessage: '', logoDataUrl: null, saveKey: null };
  localStorage.setItem(WIZARD_KEY, JSON.stringify(draft)); // card design data only, no personal data
  navigate('/create/goal');
}
function Templates() {
  const [seg, setSeg] = useState('all');
  const shown = TEMPLATES.filter((t) => seg === 'all' || t.group === seg);
  return (
    <section className="wrap section" id="templates" aria-labelledby="tpl-title">
      <span className="badge">FIND A STARTING POINT</span>
      <h2 id="tpl-title">Different shops. One simple rule.</h2>
      <p>A template sets the artwork and a starting reward. You decide what counts.</p>
      <div className="preset-row filters" role="group" aria-label="Filter templates">
        {(landing.segments as [string, string][]).map(([id, n]) => <button key={id} type="button" className="filter" aria-pressed={id === seg} onClick={() => setSeg(id)}>{n}</button>)}
      </div>
      <div className="gallery">
        {shown.map((t) => (
          <button key={t.id} type="button" className="tile" aria-label={`${t.name} template`} onClick={() => seedFromPlace(t.place)}>
            {t.art ? (
              <svg viewBox={t.art.join(' ')} width={t.art[2]} height={t.art[3]} aria-hidden="true"><image href="/brand/proto/templates.webp" width="1586" height="992" /></svg>
            ) : (
              <><span className="tile-new" style={{ ['--tile-accent' as string]: t.colour }}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{SYMBOLS[placeById(t.place).symbol]}</svg></span><strong className="tile-name">{t.name}</strong></>
            )}
            <small>{t.hint}</small>
          </button>
        ))}
      </div>
      <div className="custom-banner"><div><h3>Don’t see your trade?</h3><p>Choose your own paid-visit rule, stamps and reward.</p></div><button type="button" className="btn lime" onClick={() => seedFromPlace('other')}>Start from scratch</button></div>
    </section>
  );
}
function Features() {
  return (
    <section className="wrap section feature-index" id="features" aria-labelledby="features-title">
      <div className="section-top"><div><span className="badge">PRODUCT DETAILS</span><h2 id="features-title">What works today.</h2></div><p>Open a row to see what is live and what comes later.</p></div>
      <div className="feature-list">
        {landing.features.map((f) => <details key={f.title}><summary><span>{f.title}</span><small>{f.status}</small></summary><p>{f.body}</p></details>)}
      </div>
    </section>
  );
}
function Scoreboard() {
  return (
    <section className="wrap section game-frame" id="scoreboard" aria-labelledby="scores-title">
      <div className="section-top"><div><span className="badge">SHOP SCOREBOARD · SAMPLE</span><h2 id="scores-title">See who came back.</h2></div><p>Sample counts. Your Numbers tab counts what really happened.</p></div>
      <div className="score-grid">{(landing.scoreboard as [string, number, string][]).map(([l, n, s]) => <div key={l}><span>{l}</span><strong>{n}</strong><small>{s}</small></div>)}</div>
    </section>
  );
}
function LiveNow() {
  return (
    <section className="wrap section demo-details" id="demo-details" aria-labelledby="live-title">
      <div><span className="badge">CLEAR ABOUT WHAT’S LIVE</span><h2 id="live-title">Try it with a made-up shop.</h2><p>Build a card and stamp it before anything reaches a customer.</p></div>
      <div className="limits-list">
        <p><strong>Works now:</strong> {landing.live.works}</p>
        <p><strong>Not yet:</strong> {landing.live.notYet}</p>
        <p><strong>Your customers:</strong> {landing.live.data}</p>
      </div>
    </section>
  );
}

export function Landing() {
  useTitle('Stamp cards your regulars keep in their Wallet');
  useEffect(() => {
    document.body.classList.add('arc-body');
    return () => document.body.classList.remove('arc-body');
  }, []);
  return (
    <div className="arc">
      <header>
        <div className="top wrap">
          <A className="word" href="/" aria-label="HuhPerks home">Huh<span>Perks</span><i aria-hidden="true">✦</i></A>
          <nav aria-label="Primary">
            <a href="#story">See it in action</a><a href="#features">Features</a><a href="#templates">Templates</a><a href="#pricing">Pricing</a><a href="#faq">FAQ</a><A href="/signin">Sign in</A>
            <A className="btn mini lime" href="/create">Make your card</A>
          </nav>
          <details className="mobile-nav"><summary>Menu</summary><div><a href="#story">See it in action</a><a href="#cards">Cards</a><a href="#pricing">Pricing</a><a href="#faq">FAQ</a><A href="/signin">Sign in</A><A href="/create">Make your card</A></div></details>
        </div>
      </header>
      <main id="main">
        <section className="hero wrap">
          <div className="hero-copy">
            <span className="badge">✦ LOYALTY FOR SHOPS WITH REGULARS</span>
            <h1>See you<br /><em>next time.</em></h1>
            <p>A paid visit becomes a stamp; a full card, a reward. It lives in their phone’s Wallet.</p>
            <div className="actions"><A className="btn lime" href="/create">Design your loyalty card</A><a className="text-btn" href="#story">Watch a visit happen</a></div>
            <div className="hero-facts"><span>Design first</span><span>No app</span><span>Staff confirm stamps</span></div>
          </div>
          <div className="hero-stage hero-card-stage" aria-label="Illustrative loyalty card">
            <span className="stage-label">HUHPERKS · THE REGULARS CLUB</span>
            <div className="hero-shop-visual" aria-hidden="true"><div className="hero-shop-label">FLAT OUT COFFEE</div><div className="hero-shop-window" /></div>
            <div className="landing-hero-card"><ArcadeCard name="Flat Out Coffee" reward="Free regular coffee" color="#d5ff39" symbol="cup" n={3} count={6} /></div>
            <div className="hero-rider" aria-hidden="true" dangerouslySetInnerHTML={{ __html: RIDER }} />
            <span className="hero-star star" aria-hidden="true">✷</span>
          </div>
        </section>
        <div className="ticker" aria-label="One card, many reasons to come back"><span>COFFEE <b>✦</b> CUTS <b>✦</b> CLASSES <b>✦</b> NAILS <b>✦</b> LOCAL SHOPS <b>✦</b> YOUR IDEA</span></div>
        <Story />
        <Features />
        <section className="wrap section how" id="how" aria-labelledby="how-title">
          <span className="badge">BEHIND THE TILL</span>
          <h2 id="how-title">A flow staff learn in one visit.</h2>
          <div className="howgrid">
            <article><b>SCAN</b><h3>One join code</h3><p>The customer scans your counter sign. Your page opens.</p></article>
            <article><b>CONFIRM</b><h3>One paid checkout</h3><p>Staff confirm the paid visit. A scan alone adds nothing.</p></article>
            <article><b>REDEEM</b><h3>One earned reward</h3><p>A full card unlocks it once. Mistakes can be undone.</p></article>
          </div>
          <A className="btn lime" href="/create">Start your setup</A>
        </section>
        <Lab />
        <Templates />
        <Kinds />
        <Scoreboard />
        <section className="wrap section game-frame" id="counter-kit" aria-labelledby="kit-title">
          <div className="section-top"><div><span className="badge">AT THE COUNTER</span><h2 id="kit-title">A sign worth scanning.</h2></div><p>Print it, or show it on a tablet.</p></div>
          <div className="kit-grid">
            <article><div className="kit-art kit-poster" aria-hidden="true"><div><b>JOIN THE CLUB</b><i>▦</i><small>YOUR QR</small></div></div><h3>Counter poster</h3><p>Scan to see the reward and join.</p></article>
            <article><div className="kit-art kit-tablet" aria-hidden="true"><div><b>STAFF CHECKOUT</b><i>✓</i><small>1 PAID VISIT</small></div></div><h3>Staff station</h3><p>Staff confirm each paid visit.</p></article>
            <article><div className="kit-art kit-tent" aria-hidden="true"><div><b>STORY IMAGE</b><i>◉</i><small>FOR INSTAGRAM</small></div></div><h3>Story image</h3><p>Your join link, sized for a story.</p></article>
          </div>
        </section>
        <section className="wrap section game-frame" id="pricing" aria-labelledby="pricing-title">
          <div className="section-top"><div><span className="badge">SIMPLE PRICING</span><h2 id="pricing-title">Free while we pilot.</h2></div><p>No bank card needed.</p></div>
          <div className="pricing-grid">
            <article className="pilot-plan"><span className="frame-status">PILOT</span><h3>One shop</h3><p className="plan-price">€0</p><p>Your card, counter QR, staff stamping and rewards. Google Wallet first; Apple later.</p><A className="btn lime" href="/create">Make your card</A></article>
          </div>
        </section>
        <LiveNow />
        <section className="wrap section faq" id="faq" aria-labelledby="faq-title">
          <span className="badge">QUESTIONS AT THE COUNTER</span>
          <h2 id="faq-title">Know before you build.</h2>
          <details><summary>Do my customers need an app?</summary><p>No. They scan your QR and save the card to Wallet or the web.</p></details>
          <details><summary>Does scanning give a stamp?</summary><p>No. Staff confirm each paid visit.</p></details>
          <details><summary>What do you ask my customers?</summary><p>Nothing. Name, birthday or email are optional, behind a separate consent tick.</p></details>
          <details><summary>Is Google Wallet live?</summary><p>Cards are real Google Wallet passes. Until Google approves publishing, only test accounts on the issuer can save them; everyone else keeps the web card, which works the same at the counter.</p></details>
        </section>
        <section className="wrap final-panel" aria-labelledby="final-title">
          <div><span className="badge">YOUR SHOP. YOUR RULES.</span><h2 id="final-title">Make something<br />worth coming back for.</h2></div>
          <div><p>Try the first stamp before anything goes live.</p><A className="btn lime" href="/create">Design my card</A></div>
          <span className="final-spark" aria-hidden="true">✸</span>
        </section>
      </main>
      <footer>
        <div className="wrap new-foot">
          <div className="footer-brand"><A className="word" href="/" aria-label="HuhPerks home">Huh<span>Perks</span></A><p>Wallet stamp cards for the places people come back to.</p><span>Made by Huhbyte in Ireland</span></div>
          <div><h2>Explore</h2><a href="#story">See it in action</a><a href="#maker">Card lab</a><a href="#cards">Cards</a><a href="#pricing">Pricing</a></div>
          <div><h2>Shop owners</h2><A href="/create">Make your card</A><A href="/signin">Sign in</A><A href="/privacy">Privacy</A><A href="/credits">Credits</A></div>
          <div className="footer-bottom"><span>HuhPerks is in pilot.</span><span>Cards on this page are illustrations.</span></div>
        </div>
      </footer>
    </div>
  );
}
