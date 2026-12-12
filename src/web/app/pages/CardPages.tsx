/** Card sub-pages: What they earn (/app/programs), When it is full (/app/reward), Join page (/app/join-page), Posters (/app/poster). */
import { useRef, useState } from 'react';
import { A } from '../../lib/router';
import { api } from '../../lib/api';
import { useShop } from '../shell';
import { Field, Hero, Icon, Options, Seg, Status, Stepper, Switch, useSaver } from '../ui';
import { Glyph, MiniQr, Pass, Seal } from '../pass';
import { draftFrom, isStampKind, publish, type StampCfg } from '../cardState';
import { fillPlaceholders, lowerFirst, KIND_META } from '../../../shared/card-model';
import type { EarnRules, RewardMoment } from '../../../shared/schemas/programs';
import { inkOn } from '../../../shared/schemas/design';
import type { Settings } from '../../../shared/schemas/settings';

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
  const { tid, program, setProgram } = useShop();
  const rev = program!.revision!;
  const stampKind = isStampKind(rev.kind);
  const cfg = rev.config as StampCfg;
  const [e, setE] = useState<EarnRules>(() => structuredClone(stampKind ? cfg.earn : ({} as EarnRules)));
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
    e.model === 'per_visit' ? '1 stamp per visit' : e.model === 'per_item' ? '1 stamp per item' : `1 stamp per €${e.amountPerStampCents / 100} spent`,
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
                <Field label="Amount for one stamp (EUR)" help={`A €${(e.amountPerStampCents / 100) * 3} bill gives 3 stamps.`}>
                  <Stepper label="Amount for one stamp" value={e.amountPerStampCents / 100} min={1} max={100} onChange={(v) => set((x) => (x.amountPerStampCents = v * 100))} unit={(v) => `€${v}`} />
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
                <Field label="Price (EUR)"><input className="k-input" type="number" min={0} value={p.priceCents == null ? '' : p.priceCents / 100} onChange={(ev) => set((x) => (x.passes[i]!.priceCents = ev.target.value ? Math.round(Number(ev.target.value) * 100) : null))} /></Field>
                <span className="k-help">{p.priceCents ? `€${(p.priceCents / 100 / p.visits).toFixed(2)} per visit` : 'Not sold yet'}</span>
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
const EFFECTS: [RewardMoment['effect'], string, string][] = [
  ['confetti', 'Confetti', 'Paper confetti from both sides'],
  ['stamp_rain', 'Stamp rain', 'Your own stamp falls from the top'],
  ['fireworks', 'Fireworks', 'Rockets that pop into colour'],
  ['sparkle', 'Sparkle', 'Soft twinkling stars'],
  ['burst', 'Burst', 'One big pop from the middle'],
];

export function RewardPage() {
  const { tid, program, setProgram, shopName } = useShop();
  const rev = program!.revision!;
  const hasMoment = 'moment' in (rev.config as object);
  const [m, setM] = useState<RewardMoment>(() => structuredClone((rev.config as StampCfg).moment ?? { effect: 'confetti', headline: '{name}, the card is full!', message: '{visits} visits, thank you. {reward} is ready for you.', thankYouStamps: 1 }));
  const [playing, setPlaying] = useState(false);
  const saver = useSaver();
  const msgRef = useRef<HTMLTextAreaElement>(null);
  const cfg = rev.config as StampCfg;
  const reward = rev.kind === 'spin' ? cfg.line ?? 'Spin the wheel for a prize' : (cfg.reward ?? rev.rewardText);
  const visits = cfg.stamps ?? 8;
  const insert = (tok: string) => {
    const el = msgRef.current;
    const at = el?.selectionStart ?? m.message.length;
    const next = `${m.message.slice(0, at)}${tok}${m.message.slice(el?.selectionEnd ?? at)}`.slice(0, 200);
    setM({ ...m, message: next });
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at + tok.length, at + tok.length);
    });
  };
  const save = () =>
    saver.run(async () => {
      const d = draftFrom(rev);
      (d.config as StampCfg).moment = m;
      setProgram(await publish(tid, program!, d));
    }, 'Saved. The next full card plays this moment.');
  return (
    <section aria-labelledby="rw-title">
      <Hero title="When it is full" sub="What customers see on their phone when the card fills up." back={['/app/card', 'Card']} navy />
      <div className="k-sidegrid">
        <article className="k-tile" aria-labelledby="rw-title">
          <h2 id="rw-title" className="k-sr">Reward moment</h2>
          {!hasMoment && <p className="k-banner k-banner--info">{KIND_META[rev.kind].name} cards have no full-card moment. This page applies to stamp, spin and points cards.</p>}
          <span className="k-field">
            <span>Effect</span>
            <small className="k-help">Plays when the last stamp lands.</small>
            <Options label="Effect" navy cols={2} value={m.effect} onChange={(v) => setM({ ...m, effect: v })} options={EFFECTS} />
          </span>
          <Field label="Headline"><input className="k-input" maxLength={60} value={m.headline} onChange={(e) => setM({ ...m, headline: e.target.value })} /></Field>
          <Field label="Message" help={`${m.message.length}/200`}>
            <textarea ref={msgRef} className="k-textarea" maxLength={200} value={m.message} onChange={(e) => setM({ ...m, message: e.target.value })} />
          </Field>
          <span className="k-field">
            <span>Placeholders</span>
            <small className="k-help">Tap one to add it to your message.</small>
            <span className="k-actions">
              <button type="button" className="k-btn k-btn--sm" onClick={() => insert('{name}')}>Add {'{name}'}, their first name</button>
              <button type="button" className="k-btn k-btn--sm" onClick={() => insert('{visits}')}>Add {'{visits}'}, how many visits</button>
              <button type="button" className="k-btn k-btn--sm" onClick={() => insert('{reward}')}>Add {'{reward}'}, your reward</button>
            </span>
          </span>
          <span className="k-field">
            <span>Thank-you stamps</span>
            <small className="k-help">Bonus stamps on their next card, for a head start.</small>
            <Stepper label="thank-you stamps" value={m.thankYouStamps} min={0} max={5} onChange={(v) => setM({ ...m, thankYouStamps: v })} unit={(v) => `${v} thank-you ${v === 1 ? 'stamp' : 'stamps'}`} />
          </span>
          <span className="k-actions">
            <button type="button" className="k-btn k-btn--lime" disabled={!hasMoment || saver.busy || m.headline.trim().length === 0 || m.message.trim().length === 0} onClick={save}>Save reward moment</button>
            <button type="button" className="k-btn" onClick={() => setPlaying(true)}><Icon name="play" size={16} /> Play the moment</button>
            <Status text={saver.status?.text ?? null} error={saver.status?.error} />
          </span>
          {m.headline.trim().length === 0 && <p className="k-err">Add a headline.</p>}
          <p className="k-help">Staff give the reward at the counter.</p>
        </article>
        <aside className="k-stack-col k-sticky">
          <span className="k-phone" role="group" aria-label="Preview of the reward moment on a customer's phone">
            <span className="k-phone-screen" style={{ background: '#f2f2f2', padding: 14, gap: 10, alignItems: 'center' }}>
              <strong style={{ alignSelf: 'flex-start' }}>Reward ready</strong>
              <Pass kind={rev.kind} config={rev.config} design={rev.design} shopName={shopName} logoUrl={rev.logoUrl} member="Lena" filled={visits} />
              {playing && <Moment m={m} shopName={shopName} reward={reward} visits={visits} colour={rev.design.stampColor} symbol={rev.design.symbol} onClose={() => setPlaying(false)} />}
            </span>
          </span>
          <p className="k-help">The preview uses a sample customer called Lena.</p>
          <NextLink href="/app/join-page" label="The page they join on" />
        </aside>
      </div>
    </section>
  );
}

function Moment({ m, shopName, reward, visits, colour, symbol, onClose }: { m: RewardMoment; shopName: string; reward: string; visits: number; colour: string; symbol: any; onClose: () => void }) {
  const [v, setV] = useState(0);
  const pieces = Array.from({ length: m.effect === 'burst' ? 18 : 26 }, (_, i) => i);
  return (
    <span className="k-moment" role="dialog" aria-label="Reward moment">
      <span className={`k-fx k-fx--${m.effect === 'sparkle' ? 'sparkle' : m.effect === 'burst' || m.effect === 'fireworks' ? 'burst' : 'fall'}`} aria-hidden="true">
        {pieces.map((i) => {
          const ang = (i / pieces.length) * Math.PI * 2;
          const style: Record<string, string | number> = m.effect === 'sparkle' ? { left: `${(i * 37) % 100}%`, top: `${(i * 53) % 100}%`, background: i % 2 ? '#fff' : colour, animationDelay: `${(i % 7) * 0.15}s` }
            : m.effect === 'burst' || m.effect === 'fireworks' ? { background: i % 2 ? '#fff' : colour, ['--dx']: `${Math.cos(ang) * 140}px`, ['--dy']: `${Math.sin(ang) * 140}px`, animationDelay: m.effect === 'fireworks' ? `${(i % 3) * 0.3}s` : '0s' }
            : { left: `${(i * 37) % 100}%`, background: m.effect === 'stamp_rain' ? 'transparent' : i % 3 ? colour : '#fff', animationDelay: `${(i % 9) * 0.18}s` };
          return <i key={i} style={style}>{m.effect === 'stamp_rain' && <Glyph s={symbol} size={16} />}</i>;
        })}
      </span>
      <small style={{ letterSpacing: '.12em', fontWeight: 800 }}>{shopName.toUpperCase()}</small>
      <h2>{fillPlaceholders(m.headline, { name: 'Lena', visits, reward })}</h2>
      <p>{fillPlaceholders(m.message, { name: 'Lena', visits, reward })}</p>
      <label className="k-field" style={{ width: '100%' }}>
        <span className="k-help" style={{ color: '#fff' }}>Swipe to redeem. Or press Enter.</span>
        <input type="range" min={0} max={100} value={v} aria-label="Swipe to redeem" onChange={(e) => setV(Number(e.target.value))} onKeyDown={(e) => e.key === 'Enter' && setV(100)} style={{ accentColor: colour }} />
      </label>
      {v >= 100 ? <strong>Redeemed (preview).</strong> : null}
      <button type="button" className="k-btn k-btn--sm" onClick={onClose}>Not now</button>
    </span>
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

// ================================================================== Posters and stories
export function PosterPage() {
  const { program, shopName, settings } = useShop();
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
            <span className="k-poster-qr"><MiniQr value={program!.joinUrl} size={format === 'tent' ? 150 : 190} /></span>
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
          <p className="k-help">Scan counts per code come later. For now, every join is counted together.</p>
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
