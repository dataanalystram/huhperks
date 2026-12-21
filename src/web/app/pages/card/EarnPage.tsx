import './editor-actions.css';
/**
 * What they earn (/app/programs), card spec §3: one page per card kind. A bento of rule tiles (label, the current
 * value large, the control under it) edits the draft in place; a sticky aside shows the live card and "What customers
 * see", recomputed from the draft on every change (programRules.whatCustomersSee, the same lines the customer card and
 * the pass back use). One Save (PUT /program) with dirty state; a lower stamp count asks the server first
 * (GET /program/impact). Stamp extras (per item / per amount, wait, double days, VIP, prepaid passes) appear only on
 * Stamps and Spin. Design-only kinds say so ("Not at the counter yet") and never pretend to work at the counter.
 *
 * `?kind=<design-only kind>` opens a saved design of another kind (program.kindDesigns) while a counter-ready card is
 * active; saving it keeps it as a design (the server answers savedAs "design" and says so).
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { A, useLocation } from '../../../lib/router';
import { api } from '../../../lib/api';
import { useCurrency, useShop } from '../../shell';
import { Slider, Stepper, Switch, useApi, useConfirm, useSaver } from '../../ui';
import { CardPreviewPanel } from '../Card';
import { usePreviewPlatform } from '../../previewPlatform';
import { cardLabel, confirmStampDrop, draftFrom, isStampKind, publishBody, type PublishResult, type StampCfg } from '../../cardState';
import { KIND_META, KIND_ORDER, LAYOUT_LABEL, delayLabel } from '../../../../shared/card-model';
import {
  CHALLENGE, COUNTER_READY_KINDS, MAX_CARD_STAMPS, MAX_PREPAID_AMOUNTS, MIN_CARD_STAMPS, kindConfigSchemas, prepaidBonusCents,
  type AnyKindConfig, type KindConfig, type ProgramKind,
} from '../../../../shared/schemas/programs';
import { COOLDOWN_MAX_MINUTES, cooldownLabel } from '../../../../shared/schemas/v5';
import { billCents, earningLines, MAX_BASE_STAMPS } from '../../../../shared/stamp-earning';
import { WEEKDAYS, hourInQuiet, hourLabel } from '../../../../shared/challenge';
import { previewStampGift } from '../../../../shared/proto-card';
import { sampleFilled } from '../../../../shared/card-scene';
import type { Settings } from '../../../../shared/schemas/settings';
import type { CardDesign } from '../../../../shared/schemas/design';
import { UI } from '../../../../shared/ui-ids';
import {
  doubleDaysText, isProgrammeDesignOnly, moneyExact, moneyText, passBackLine, perVisitCents, spinChances, whatCustomersSee,
} from '../programRules';
import { NextLink } from './shared';

const KIND_LINE: Record<ProgramKind, string> = {
  stamps: 'Stamps fill the card, the full card earns the reward.',
  spin: 'Stamps fill the card, the full card earns a spin.',
  challenge: 'A check-in every day keeps the streak going.',
  points: 'Points add up and buy the rewards you set.',
  levels: 'Visits move customers up through your levels.',
  prepaid: 'Customers top up credit and spend it on later visits.',
  membership: 'A plan with a set number of visits each period.',
  visit_pack: 'Visits paid upfront, used one at a time.',
  coupon: 'One offer, used once.',
};
const THE: Record<ProgramKind, string> = {
  stamps: 'the stamp card', challenge: 'the challenge', spin: 'the spin card', points: 'the points card', levels: 'the levels card',
  prepaid: 'the prepaid card', membership: 'the membership', visit_pack: 'the visit pack', coupon: 'the coupon',
};
/** Stamp double days are Sunday = 0 (stamp-earning); Challenge closed days are Monday = 0 (challenge.ts). */
const SUN_FIRST = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON_FIRST = WEEKDAYS.map((d) => d.slice(0, 3));
const ODDS: [KindConfig['spin']['prizes'][number]['odds'], string][] = [['very_often', 'Very often'], ['often', 'Often'], ['sometimes', 'Sometimes'], ['rarely', 'Rarely']];
const VALID_DAYS = [30, 90, 180, 365, 730] as const;

type Errors = Map<string, string>;
const slugKind = (k: ProgramKind) => k.replace(/_/g, '-');

// ------------------------------------------------------------------ validation (plain voice, spec §3.3)
function messageFor(kind: ProgramKind, path: string, fallback: string, cur: string, stamps: number): string {
  const p = path.replace(/\.\d+(?=\.|$)/g, '.N');
  const words: Record<string, string> = {
    reward: 'Name the reward, up to 60 characters.',
    line: 'Write the wheel line, up to 60 characters.',
    'gift.text': 'Name the gift, up to 40 characters.',
    'gift.atStamp': `Pick a stamp from 2 to ${stamps - 1}.`,
    'earn.amountPerStampCents': `Use an amount from ${cur}1 to ${cur}10,000.`,
    'earn.vip.silverPerk': 'Describe the Silver perk, up to 60 characters.',
    'earn.vip.goldPerk': 'Describe the Gold perk, up to 60 characters.',
    'earn.vip.goldAfter': 'Gold needs more visits than Silver.',
    'earn.passes.N.name': 'Name the pass, up to 40 characters.',
    'earn.passes.N.visits': 'Use 1 to 100 visits.',
    'earn.passes.N.priceCents': `Use a price up to ${cur}10,000, or leave it empty.`,
    'prizes.N.title': 'Name the prize, up to 40 characters.',
    lastDayLink: 'Give the link a name and a full https:// address, or clear both.',
    'lastDayLink.label': 'Name the link, up to 40 characters.',
    'lastDayLink.url': 'Use a full https:// link.',
    restTotal: 'Fewer rest days than days in the challenge.',
    closedWeekdays: 'Keep at least one day open.',
    reminderHour: 'That time is inside your quiet hours. Pick another time, or change quiet hours in Messages.',
    pointsPerEuro: `Use 1 to 20 points per ${cur}1.`,
    pointsPerVisit: 'Use 1 to 50 points per visit.',
    welcomePoints: 'Use 0 to 100 points.',
    'rewards.N.title': 'Name the reward, up to 40 characters.',
    'rewards.N.points': 'Use 1 to 100,000 points.',
    levels: 'Each level needs more visits than the one before.',
    'levels.N.name': 'Name the level, up to 24 characters.',
    'levels.N.after': 'Use a whole number of visits, up to 1,000.',
    'levels.N.perk': 'Keep the perk to 60 characters.',
    amountsCents: 'Use a different amount for each top-up.',
    'amountsCents.N': `Use an amount from ${cur}1 to ${cur}10,000.`,
    planName: 'Name the plan, up to 40 characters.',
    priceCents: `Use a price from ${cur}1 to ${cur}10,000.`,
    visits: kind === 'visit_pack' ? 'Use 2 to 20 visits.' : 'Use 1 to 30 visits.',
    packName: 'Name the pack, up to 40 characters.',
    offer: 'Write the offer, up to 60 characters.',
    days: 'Use 1 to 730 days, or choose No end date.',
    smallPrint: 'Keep the small print to 150 characters.',
  };
  const own = words[p];
  if (own) return own;
  return /[<>]|Angle/.test(fallback) ? 'Leave out < and >.' : fallback.replace(/\.?$/, '.');
}

function validate(kind: ProgramKind, draft: AnyKindConfig, cur: string, quiet: Settings['messaging'] | null) {
  const errors: Errors = new Map();
  const parsed = kindConfigSchemas[kind].safeParse(draft);
  const stamps = (draft as StampCfg).stamps ?? 0;
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const path = issue.path.join('.');
      if (!errors.has(path)) errors.set(path, messageFor(kind, path, issue.message, cur, stamps));
    }
  }
  if (isStampKind(kind)) {
    const c = draft as StampCfg;
    if (c.gift.on && c.gift.atStamp != null && (c.gift.atStamp < 2 || c.gift.atStamp > c.stamps - 1)) errors.set('gift.atStamp', messageFor(kind, 'gift.atStamp', '', cur, stamps));
    if (c.earn.vip.on && c.earn.vip.goldAfter <= c.earn.vip.silverAfter) errors.set('earn.vip.goldAfter', messageFor(kind, 'earn.vip.goldAfter', '', cur, stamps));
  }
  if (kind === 'challenge') {
    const h = (draft as KindConfig['challenge']).reminderHour;
    if (h != null && quiet && hourInQuiet(h, quiet)) errors.set('reminderHour', messageFor(kind, 'reminderHour', '', cur, stamps));
  }
  return { errors, value: parsed.success && errors.size === 0 ? (parsed.data as AnyKindConfig) : null };
}

// ------------------------------------------------------------------ small controls
function Tile({ label, value, wide, hpId, children, note, tone }: { label: string; value: ReactNode; wide?: boolean; hpId: string; children?: ReactNode; note?: ReactNode; tone?: 'muted' }) {
  return (
    <fieldset className="hp-earn-tile" data-wide={wide || undefined} data-tone={tone} data-hp-id={hpId}>
      <legend className="hp-earn-label">{label}</legend>
      <output className="hp-earn-value">{value}</output>
      {children}
      {note && <p className="hp-earn-note">{note}</p>}
    </fieldset>
  );
}
const Err = ({ text }: { text?: string }) => (text ? <small className="k-err" role="alert">{text}</small> : null);

function TextIn({ label, value, max, onChange, error, hpId, placeholder, area, hideLabel }: { label: string; value: string; max: number; onChange: (v: string) => void; error?: string; hpId: string; placeholder?: string; area?: boolean; hideLabel?: boolean }) {
  return (
    <label className="k-field hp-earn-field">
      <span className={hideLabel ? 'k-sr' : undefined}>{label}</span>
      {area
        ? <textarea className="k-textarea" maxLength={max} value={value} placeholder={placeholder} aria-invalid={!!error || undefined} data-hp-id={hpId} onChange={(e) => onChange(e.target.value)} />
        : <input className="k-input" maxLength={max} value={value} placeholder={placeholder} aria-invalid={!!error || undefined} data-hp-id={hpId} onChange={(e) => onChange(e.target.value)} />}
      <Err text={error} />
    </label>
  );
}

/** Whole numbers. Keeps what is typed; an empty or out-of-range value goes into the draft as NaN so validation names it. */
function IntIn({ label, value, min, max, onChange, error, hpId, unit, hideLabel }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void; error?: string; hpId: string; unit?: string; hideLabel?: boolean }) {
  const [text, setText] = useState(() => (Number.isFinite(value) ? String(value) : ''));
  useEffect(() => { if (Number.isFinite(value) && Number(text) !== value) setText(String(value)); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <label className="k-field hp-earn-field hp-earn-int">
      <span className={hideLabel ? 'k-sr' : undefined}>{label}</span>
      <span className="k-affix">
        <input className="k-input" inputMode="numeric" value={text} aria-invalid={!!error || undefined} data-hp-id={hpId}
          onChange={(e) => {
            const t = e.target.value.replace(/[^\d]/g, '').slice(0, 7);
            setText(t);
            const n = t === '' ? NaN : Number(t);
            onChange(Number.isInteger(n) && n >= min && n <= max ? n : NaN);
          }} />
        {unit && <span aria-hidden="true">{unit}</span>}
      </span>
      <Err text={error} />
    </label>
  );
}

/** Money as typed ("7,50" or "7.50"). Invalid text goes into the draft as -1 (empty as null when allowed) so validation names it. */
function MoneyIn({ label, cents, onChange, error, hpId, symbol, allowEmpty, hideLabel }: { label: string; cents: number | null; onChange: (c: number | null) => void; error?: string; hpId: string; symbol: string; allowEmpty?: boolean; hideLabel?: boolean }) {
  const show = (c: number | null) => (c == null || c < 0 ? '' : (c / 100).toFixed(c % 100 ? 2 : 0));
  const [text, setText] = useState(() => show(cents));
  useEffect(() => { if (cents != null && cents >= 0 && billCents(text) !== cents) setText(show(cents)); }, [cents]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <label className="k-field hp-earn-field hp-earn-money">
      <span className={hideLabel ? 'k-sr' : undefined}>{label}</span>
      <span className="k-affix">
        <span aria-hidden="true">{symbol}</span>
        <input className="k-input" inputMode="decimal" maxLength={9} value={text} aria-invalid={!!error || undefined} data-hp-id={hpId}
          onChange={(e) => {
            setText(e.target.value);
            const t = e.target.value.trim();
            onChange(t === '' ? (allowEmpty ? null : -1) : billCents(t) ?? -1);
          }} />
      </span>
      <Err text={error} />
    </label>
  );
}

function Chips<T extends string | number>({ label, value, options, onPick, hpId, multi }: { label: string; value: T | T[] | null; options: [T, string][]; onPick: (v: T) => void; hpId: string; multi?: boolean }) {
  const on = (v: T) => (multi ? (value as T[]).includes(v) : value === v);
  return (
    <span className="hp-earn-chips" role="group" aria-label={label}>
      {options.map(([v, l]) => (
        <button key={String(v)} type="button" aria-pressed={on(v)} onClick={() => onPick(v)} data-hp-id={`${hpId}-${v === -1 ? 'off' : String(v).replace(/_/g, '-').toLowerCase()}`}>{l}</button>
      ))}
    </span>
  );
}

function Choice<T extends string>({ label, value, options, onPick, hpId }: { label: string; value: T; options: [T, string, string][]; onPick: (v: T) => void; hpId: string }) {
  return (
    <span className="hp-earn-choices" role="group" aria-label={label}>
      {options.map(([v, title, sub]) => (
        <button key={v} type="button" className="hp-earn-choice" aria-pressed={value === v} onClick={() => onPick(v)} data-hp-id={`${hpId}-${v.replace(/_/g, '-')}`}>
          <strong>{title}</strong><span>{sub}</span>
        </button>
      ))}
    </span>
  );
}

function RowTools({ label, onRemove, canRemove, hpId }: { label: string; onRemove: () => void; canRemove: boolean; hpId: string }) {
  return <button type="button" className="hp-earn-remove" aria-label={`Remove ${label}`} disabled={!canRemove} onClick={onRemove} data-hp-id={hpId}>Remove</button>;
}

// ------------------------------------------------------------------ page
export function ProgramsPage() {
  const { program } = useShop();
  const { search } = useLocation();
  const rev = program!.revision!;
  const designs = program!.kindDesigns ?? rev.kindDesigns ?? {};
  const counterCard = COUNTER_READY_KINDS.includes(rev.kind);
  const asked = search.get('kind') as ProgramKind | null;
  // Another kind opens only as a saved design-only design next to a counter-ready card, so saving it never switches the card.
  const kind: ProgramKind = asked && asked !== rev.kind && counterCard && isProgrammeDesignOnly(asked) && designs[asked] ? asked : rev.kind;
  const others = counterCard ? KIND_ORDER.filter((k) => k !== rev.kind && isProgrammeDesignOnly(k) && designs[k]) : [];
  return <EarnEditor key={kind} kind={kind} others={others} />;
}

function EarnEditor({ kind, others }: { kind: ProgramKind; others: ProgramKind[] }) {
  const { code, symbol } = useCurrency();
  const { tid, program, setProgram, settings, setSettings } = useShop();
  const rev = program!.revision!;
  const asDesign = kind !== rev.kind;
  const saved = asDesign ? (program!.kindDesigns ?? rev.kindDesigns)![kind]! : { config: rev.config, design: rev.design, placeType: rev.placeType };
  const stampKind = isStampKind(kind);
  const designOnly = isProgrammeDesignOnly(kind);
  const savedWait = stampKind ? settings?.counter?.cooldownMinutes ?? (saved.config as StampCfg).earn.cooldownHours * 60 : 0;
  const [draft, setDraft] = useState<AnyKindConfig>(() => structuredClone(saved.config));
  const [wait, setWait] = useState(savedWait);
  const [reset, setReset] = useState(0);
  const saver = useSaver();
  const confirm = useConfirm();
  const { errors, value } = validate(kind, draft, symbol, settings?.messaging ?? null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved.config) || wait !== savedWait;
  const welcomeOn = settings?.join_page?.welcomeStamp ?? true;
  const ctx = { currency: code, welcomeStamp: welcomeOn };
  // The preview and summary draw the last draft that validated, so a half-typed number never breaks the card face.
  const lastGood = useRef<AnyKindConfig>(saved.config);
  if (value) lastGood.current = value;
  const shown = value ?? lastGood.current;
  const lines = whatCustomersSee(kind, shown, ctx);
  const back = passBackLine(kind, shown, code);
  const vip = useApi<{ revisionId: string; enabled: boolean; silver: number; gold: number }>(
    stampKind && !asDesign && (saved.config as StampCfg).earn.vip.on ? `/api/t/${tid}/programs/vip-counts` : null, [rev.id],
  );

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const edit = <C,>(fn: (c: C) => void) => {
    if (saver.status) saver.setStatus(null);
    setDraft((x) => { const y = structuredClone(x) as C; fn(y); return y as AnyKindConfig; });
  };
  const discard = () => {
    setDraft(structuredClone(saved.config));
    setWait(savedWait);
    setReset((n) => n + 1);
    saver.setStatus(null);
  };
  const save = async () => {
    if (!dirty || saver.busy || !value) return;
    const config = structuredClone(value) as AnyKindConfig;
    if (stampKind) (config as StampCfg).earn.cooldownHours = Math.min(72, Math.round(wait / 60));
    if (!asDesign && !(await confirmStampDrop(tid, rev, { kind, config }, confirm.ask))) return;
    const stampsChanged = stampKind && !asDesign && (config as StampCfg).stamps !== (rev.config as StampCfg).stamps;
    await saver.run(async () => {
      const base = draftFrom(rev);
      // a saved design keeps its own card name (publishBody writes shopName into design.cardName)
      const name = saved?.design.cardName?.trim() || base.shopName;
      const d = asDesign ? { ...base, shopName: name, kind, config, design: { ...saved.design, cardName: name }, placeType: saved.placeType } : { ...base, config };
      const r = await api<PublishResult & { counter?: Settings['counter'] }>('PUT', `/api/t/${tid}/program`, {
        ...publishBody(rev, d),
        ...(stampKind && wait !== savedWait ? { counter: { cooldownMinutes: wait } } : {}),
      });
      setProgram(r.program);
      if (r.counter && settings) setSettings({ ...settings, counter: r.counter });
      const next = r.savedAs === 'design' ? r.program.kindDesigns?.[kind]?.config : r.program.revision?.kind === kind ? r.program.revision.config : null;
      if (next) setDraft(structuredClone(next));
      setReset((n) => n + 1);
      return r;
    }, (res) => {
      const r = res as PublishResult;
      if (r.savedAs === 'design') return r.message ?? 'Saved as a design. Your active card has not changed.';
      if (designOnly) return 'Saved. This card is not at the counter yet, so nothing changes for customers today.';
      const extra = [stampsChanged ? 'Cards already in progress keep their stamps.' : '', r.walletRefresh?.total ? `Updating ${r.walletRefresh.total} ${r.walletRefresh.total === 1 ? 'card' : 'cards'} in Wallets.` : ''].filter(Boolean);
      return ['Saved. Customers see it on their next visit.', ...extra].join(' ');
    });
  };

  const id = (name: string) => `programs.${slugKind(kind)}.${name}`;
  const err = (path: string) => errors.get(path);
  const problems = errors.size;
  const tiles = (() => {
    switch (kind) {
      case 'stamps': case 'spin': return <StampTiles kind={kind} c={draft as StampCfg} edit={edit} err={err} id={id} wait={wait} setWait={(n) => { saver.setStatus(null); setWait(n); }} code={code} symbol={symbol} welcomeOn={welcomeOn} vip={vip.data && vip.data.revisionId === rev.id && vip.data.enabled ? vip.data : null} />;
      case 'challenge': return <ChallengeTiles c={draft as KindConfig['challenge']} edit={edit} err={err} id={id} />;
      case 'points': return <PointsTiles c={draft as KindConfig['points']} edit={edit} err={err} id={id} code={code} symbol={symbol} />;
      case 'levels': return <LevelsTiles c={draft as KindConfig['levels']} edit={edit} err={err} id={id} />;
      case 'prepaid': return <PrepaidTiles c={draft as KindConfig['prepaid']} edit={edit} err={err} id={id} code={code} symbol={symbol} />;
      case 'membership': return <MembershipTiles c={draft as KindConfig['membership']} edit={edit} err={err} id={id} code={code} symbol={symbol} />;
      case 'visit_pack': return <PackTiles c={draft as KindConfig['visit_pack']} edit={edit} err={err} id={id} code={code} symbol={symbol} />;
      case 'coupon': return <CouponTiles c={draft as KindConfig['coupon']} edit={edit} err={err} id={id} />;
    }
  })();
  const statusText = saver.busy ? 'Saving…' : saver.status?.text ?? (dirty ? (problems ? `Fix ${problems === 1 ? 'one thing' : `${problems} things`} before saving.` : 'Unsaved changes') : null);
  const statusError = Boolean(saver.status?.error) || (dirty && problems > 0 && !saver.status);
  return (
    <section className="hp-earn" aria-labelledby="prog-title" data-kind={kind} data-dirty={dirty || undefined}>
      <header className="hp-earn-head">
        <A className="hp-earn-back" href="/app/card">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="m15 6-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
          Your card
        </A>
        <h1 id="prog-title" tabIndex={-1}>What they earn</h1>
        <p className="hp-earn-kind">
          <strong>{KIND_META[kind].name}</strong>
          <span>{KIND_LINE[kind]}</span>
          <A className="hp-earn-change" href="/app/card/design/kind" data-hp-id={UI.programs.changeKind}>Change card type</A>
        </p>
        {designOnly && (
          <p className="hp-earn-notyet" data-hp-id={UI.programs.notYet}>
            <span className="hp-earn-badge">Not at the counter yet</span>
            <span>You can set it up now. Staff can’t record it at the counter yet.</span>
          </p>
        )}
        {asDesign && <p className="hp-earn-design-note">This is your saved {KIND_META[kind].name.toLowerCase()} design. Your active card is still {THE[rev.kind]}, and saving here keeps this as a design.</p>}
      </header>

      <div className={`hp-earn-bar${dirty || saver.status ? ' is-up' : ''}`} data-hp-id={UI.programs.bar}>
        <p className={`hp-earn-status${statusError ? ' is-error' : ''}`} role="status" aria-live="polite" data-hp-id={UI.programs.status}>{statusText ?? 'Up to date'}</p>
        <span className="hp-earn-buttons">
          {dirty && <button type="button" className="editor-action" disabled={saver.busy} onClick={discard} data-hp-id={UI.programs.discard}>Discard</button>}
          <button type="button" className="editor-action editor-action--publish" disabled={!dirty || saver.busy || !value} onClick={() => void save()} data-hp-id={UI.programs.save}>Save</button>
        </span>
      </div>

      <div className="hp-earn-grid">
        <Summary kind={kind} lines={lines} back={back} cardName={(asDesign && saved.design.cardName?.trim()) || cardLabel(rev)} shopName={rev.shopName} rewardText={rev.rewardText} logoUrl={rev.logoUrl} design={saved.design} config={shown} designOnly={designOnly} dirty={dirty}
          note={stampKind && (draft as StampCfg).earn.passes.length ? 'Prepaid passes are plans only. Customers do not see them yet.' : null} />
        <div className="hp-earn-tiles" key={reset}>{tiles}</div>
      </div>

      {others.length > 0 && (
        <nav className="hp-earn-others" aria-label="Your other card designs">
          <span>Your saved designs</span>
          {kind !== rev.kind && <A href="/app/programs" data-hp-id={`${UI.programs.other}-active`}>{KIND_META[rev.kind].name} (active)</A>}
          {others.filter((k) => k !== kind).map((k) => <A key={k} href={`/app/programs?kind=${k}`} data-hp-id={`${UI.programs.other}-${slugKind(k)}`}>{KIND_META[k].name}</A>)}
        </nav>
      )}
      <div className="hp-earn-next">
        <NextLink href="/app/reward" label="When it’s full" />
        <NextLink href="/app/join-page" label="The page they join on" />
      </div>
      {confirm.node}
    </section>
  );
}

// ------------------------------------------------------------------ summary (live card + What customers see)
function Summary({ kind, lines, back, cardName, shopName, rewardText, logoUrl, design, config, designOnly, dirty, note }: {
  kind: ProgramKind; lines: string[]; back: string | null; cardName: string; shopName: string; rewardText: string; logoUrl: string | null;
  design: CardDesign; config: AnyKindConfig; designOnly: boolean; dirty: boolean; note: string | null;
}) {
  const [open, setOpen] = useState(true);
  const prev = useRef(lines);
  const [hot, setHot] = useState<Set<string>>(new Set());
  const key = lines.join('\n');
  useEffect(() => {
    const added = lines.filter((l) => !prev.current.includes(l));
    prev.current = lines;
    if (!added.length) return;
    setHot(new Set(added));
    const t = setTimeout(() => setHot(new Set()), 600);
    return () => clearTimeout(t);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  // Announce the summary when the owner leaves a field, not on every keystroke.
  const [said, setSaid] = useState('');
  useEffect(() => {
    const onOut = () => setSaid(`What customers see: ${lines.join('. ')}.`);
    const tiles = document.querySelector('.hp-earn-tiles');
    tiles?.addEventListener('focusout', onOut);
    return () => tiles?.removeEventListener('focusout', onOut);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const [wallet, setWallet] = usePreviewPlatform();
  return (
    <aside className="hp-earn-summary" aria-labelledby="earn-summary-title" data-open={open}>
      <button type="button" className="hp-earn-summary-toggle" aria-expanded={open} aria-controls="earn-summary-body" onClick={() => setOpen((o) => !o)} data-hp-id={UI.programs.summaryToggle}>
        What customers see
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      <div id="earn-summary-body" className="hp-earn-summary-body">
        {/* the hub's own preview panel (same component, same inputs, same remembered Apple/Google pick), fed the draft */}
        {/* the hub's wrapper chain, so the hub's scoped rules match; the wrappers themselves are display:contents */}
        <div className="hp-desk hp-studio-page hp-earn-card" data-hp-id={UI.programs.card}>
          <div className="desk-shell dark-desk studio-editorial-page"><div className="dark-main"><div className="desk-workarea" data-desk-page="card"><div className="desk-content">
            <section className="card-hub hp-earn-hub" aria-label="Card preview" data-hub-wallet={wallet} data-hub-platform={wallet}>
              <CardPreviewPanel kind={kind} config={config} design={design} cardName={cardName} shopName={shopName} logoUrl={logoUrl}
                rewardText={rewardText} wallet={wallet} setWallet={setWallet} fitHeight={false} intro={<p>{designOnly ? 'Design preview' : 'Live preview'}</p>} />
            </section>
          </div></div></div></div>
        </div>
        <h2 id="earn-summary-title" className="hp-earn-summary-title">What customers see</h2>
        {dirty && <span className="hp-earn-draft">Not saved yet</span>}
        <ul className="hp-earn-lines" data-hp-id={UI.programs.summary}>
          {lines.map((l) => <li key={l} data-changed={hot.has(l) || undefined}>{l}</li>)}
        </ul>
        {back && <p className="hp-earn-back-line"><span>On the back of the pass</span>{back}</p>}
        <p className="hp-earn-foot">{designOnly ? 'A design preview. Nothing here is offered at the counter yet.' : 'Shown on the customer’s card. Sample progress, not a real customer.'}</p>
        {note && <p className="hp-earn-foot">{note}</p>}
      </div>
      <p className="k-sr" aria-live="polite">{said}</p>
    </aside>
  );
}

// ------------------------------------------------------------------ tiles per kind
type Edit = <C>(fn: (c: C) => void) => void;
interface TileProps { edit: Edit; err: (path: string) => string | undefined; id: (name: string) => string }
interface MoneyProps { code: string; symbol: string }

function StampTiles({ kind, c, edit, err, id, wait, setWait, code, symbol, welcomeOn, vip }: TileProps & MoneyProps & {
  kind: 'stamps' | 'spin'; c: StampCfg; wait: number; setWait: (n: number) => void; welcomeOn: boolean; vip: { silver: number; gold: number } | null;
}) {
  const e = c.earn;
  const ed = (fn: (x: StampCfg) => void) => edit<StampCfg>(fn);
  const gift = previewStampGift(c.gift, c.stamps);
  const at = c.gift.atStamp ?? Math.max(2, Math.round(c.stamps / 2));
  const amount = e.amountPerStampCents > 0 ? e.amountPerStampCents : 0;
  const chances = kind === 'spin' && c.prizes ? spinChances(c.prizes) : [];
  return <>
    <Tile wide label="How they earn" value={earningLines(e.amountPerStampCents > 0 ? e : { ...e, amountPerStampCents: 1000 }, code)[0]} hpId={id('earn')}>
      <Choice label="How customers earn stamps" value={e.model} hpId={id('model')} onPick={(v) => ed((x) => { x.earn.model = v; })} options={[
        ['per_visit', 'Per visit', 'One stamp each time they come in.'],
        ['per_item', 'Per item', 'Staff tap +1, +2 or +3.'],
        ['per_amount', 'Per amount', `Staff type the bill. One stamp per ${moneyText(amount || 1000, code)}.`],
      ]} />
      {e.model === 'per_amount' && (
        <span className="hp-earn-inline">
          <MoneyIn label={`Amount for one stamp (${code})`} cents={e.amountPerStampCents} symbol={symbol} hpId={id('amount')} error={err('earn.amountPerStampCents')}
            onChange={(v) => ed((x) => { x.earn.amountPerStampCents = v ?? -1; })} />
          {amount >= 100 && <output className="hp-earn-computed">A {moneyText(amount * MAX_BASE_STAMPS, code)} bill earns {MAX_BASE_STAMPS} stamps, the most for one checkout.</output>}
        </span>
      )}
      {e.model === 'per_item' && <p className="hp-earn-note">Up to {MAX_BASE_STAMPS} stamps for one checkout, before any double day.</p>}
    </Tile>

    <Tile label="Stamps on the card" value={`${c.stamps} stamps`} hpId={id('stamps')}>
      <Slider label="Stamps on a full card" min={MIN_CARD_STAMPS} max={MAX_CARD_STAMPS} value={c.stamps} id={id('stamps-range')}
        onChange={(n) => ed((x) => { x.stamps = n; if (x.gift.atStamp && x.gift.atStamp > n - 1) x.gift.atStamp = Math.max(2, Math.round(n / 2)); })} />
    </Tile>

    {kind === 'stamps' ? (
      <Tile label="Reward" value={c.reward || '–'} hpId={id('reward')}>
        <TextIn label="Reward" hideLabel value={c.reward} max={60} hpId={id('reward-text')} error={err('reward')} onChange={(v) => ed((x) => { x.reward = v; })} />
      </Tile>
    ) : (
      <Tile label="Wheel line" value={c.line || '–'} hpId={id('line')} note="The wheel decides the prize.">
        <TextIn label="Wheel line" hideLabel value={c.line ?? ''} max={60} hpId={id('line-text')} error={err('line')} onChange={(v) => ed((x) => { x.line = v; })} />
      </Tile>
    )}

    <Tile label="First stamp free" value={c.firstStampFree ? (welcomeOn ? 'On' : 'On, but off on the join page') : 'Off'} hpId={id('first-stamp')}
      note={c.firstStampFree && !welcomeOn ? <>The join page has the welcome stamp turned off. <A className="k-link" href="/app/join-page">Turn it on</A></> : null}>
      <Switch label="One free stamp on joining" checked={c.firstStampFree} hpId={id('first-stamp-free')} onChange={(v) => ed((x) => { x.firstStampFree = v; })} />
    </Tile>

    <Tile label="Gift on the way" value={gift ? `At stamp ${gift.at}` : 'Off'} hpId={id('gift')}>
      <Switch label="A small gift before the card is full" checked={c.gift.on} hpId={id('gift-on')}
        onChange={(v) => ed((x) => { x.gift.on = v; if (v && !x.gift.atStamp) x.gift.atStamp = Math.max(2, Math.round(x.stamps / 2)); })} />
      {c.gift.on && (
        <span className="hp-earn-inline">
          <TextIn label="What is the gift?" value={c.gift.text} max={40} hpId={id('gift-text')} error={err('gift.text')} onChange={(v) => ed((x) => { x.gift.text = v; })} />
          <span className="k-field hp-earn-field"><span>At stamp</span>
            <Stepper label="The stamp that earns the gift" value={at} min={2} max={c.stamps - 1} hpId={id('gift-at')} onChange={(n) => ed((x) => { x.gift.atStamp = n; })} />
            <Err text={err('gift.atStamp')} />
          </span>
        </span>
      )}
    </Tile>

    <Tile label="Wait between stamps" value={wait === 0 ? 'Off' : cooldownLabel(wait)} hpId={id('wait')}>
      <Stepper label="Wait between stamps in hours" value={wait} min={0} max={COOLDOWN_MAX_MINUTES} step={60} hpId={id('wait-hours')} onChange={setWait} unit={(v) => (v === 0 ? 'Off' : cooldownLabel(v))} />
      {wait > 0 && (
        <span className="k-field hp-earn-field"><span>Who can stamp again sooner</span>
          <Chips label="Who can stamp again" value={e.restampBy} hpId={id('restamp')} onPick={(v) => ed((x) => { x.earn.restampBy = v; })}
            options={[['manager', 'Owner or allowed staff'], ['anyone', 'Anyone at the counter']]} />
        </span>
      )}
      <p className="hp-earn-note">The same wait is in Shop details.</p>
    </Tile>

    <Tile label="Double stamp days" value={doubleDaysText(e.doubleDays)} hpId={id('double')}>
      <Chips label="Double stamp days" multi value={e.doubleDays} hpId={id('double-day')} options={SUN_FIRST.map((d, i) => [i, d] as [number, string])}
        onPick={(i) => ed((x) => { x.earn.doubleDays = x.earn.doubleDays.includes(i) ? x.earn.doubleDays.filter((y) => y !== i) : [...x.earn.doubleDays, i].sort(); })} />
    </Tile>

    {kind === 'spin' && c.prizes && (
      <Tile wide label="Prizes" value={`${c.prizes.length} prizes`} hpId={id('prizes')}>
        <ol className="hp-earn-rows">
          {c.prizes.map((p, i) => (
            <li key={i} className="hp-earn-row hp-earn-row--prize">
              <TextIn label={`Prize ${i + 1}`} value={p.title} max={40} hpId={id(`prize-${i + 1}-title`)} error={err(`prizes.${i}.title`)} onChange={(v) => ed((x) => { x.prizes![i]!.title = v; })} />
              <label className="k-field hp-earn-field"><span>How often</span>
                <select className="k-select" value={p.odds} data-hp-id={id(`prize-${i + 1}-odds`)} onChange={(ev) => ed((x) => { x.prizes![i]!.odds = ev.target.value as typeof p.odds; })}>
                  {ODDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </label>
              <output className="hp-earn-pct" aria-label={`Chance for prize ${i + 1}`}>{chances[i]}%</output>
              <RowTools label={`prize ${i + 1}`} canRemove={c.prizes!.length > 2} hpId={id(`prize-${i + 1}-remove`)} onRemove={() => ed((x) => { x.prizes!.splice(i, 1); })} />
            </li>
          ))}
        </ol>
        <button type="button" className="k-btn hp-earn-add" disabled={c.prizes.length >= 6} data-hp-id={id('prize-add')} onClick={() => ed((x) => { x.prizes!.push({ title: 'A small treat', odds: 'sometimes' }); })}>Add a prize</button>
      </Tile>
    )}

    <Tile wide label="VIP levels" value={e.vip.on ? `Silver after ${e.vip.silverAfter}, Gold after ${e.vip.goldAfter}` : 'Off'} hpId={id('vip')}>
      <Switch label="VIP levels" shown="Perks for regulars" sub="Customers move up by recorded visits. Staff give the perk; the bill does not change by itself." checked={e.vip.on} hpId={id('vip-on')} onChange={(v) => ed((x) => { x.earn.vip.on = v; })} />
      {e.vip.on && (
        <span className="hp-earn-pair">
          {(['silver', 'gold'] as const).map((lvl) => {
            const after = lvl === 'silver' ? e.vip.silverAfter : e.vip.goldAfter;
            return (
              <span key={lvl} className="hp-earn-tier" data-tier={lvl}>
                <span className="hp-earn-tier-head"><strong>{lvl === 'silver' ? 'Silver' : 'Gold'}</strong>{vip && <small>{vip[lvl]} {vip[lvl] === 1 ? 'customer' : 'customers'} now</small>}</span>
                <span className="k-field hp-earn-field"><span>After visits</span>
                  <Stepper label={`${lvl === 'silver' ? 'Silver' : 'Gold'} after visits`} value={after} min={lvl === 'silver' ? 2 : 3} max={lvl === 'silver' ? 500 : 1000} hpId={id(`vip-${lvl}-after`)}
                    onChange={(v) => ed((x) => { if (lvl === 'silver') { x.earn.vip.silverAfter = v; x.earn.vip.goldAfter = Math.max(x.earn.vip.goldAfter, v + 1); } else x.earn.vip.goldAfter = v; })} />
                  {lvl === 'gold' && <Err text={err('earn.vip.goldAfter')} />}
                </span>
                <TextIn label={`${lvl === 'silver' ? 'Silver' : 'Gold'} perk`} value={lvl === 'silver' ? e.vip.silverPerk : e.vip.goldPerk} max={60} hpId={id(`vip-${lvl}-perk`)} error={err(`earn.vip.${lvl}Perk`)}
                  onChange={(v) => ed((x) => { if (lvl === 'silver') x.earn.vip.silverPerk = v; else x.earn.vip.goldPerk = v; })} />
              </span>
            );
          })}
        </span>
      )}
    </Tile>

    <Tile wide label="Prepaid passes" value={e.passes.length ? `${e.passes.length} planned` : 'None'} hpId={id('passes')} tone="muted"
      note="Plans only. Selling a pass and taking payment are not at the counter yet, so customers don’t see these.">
      {e.passes.length > 0 && (
        <ol className="hp-earn-rows">
          {e.passes.map((p, i) => (
            <li key={i} className="hp-earn-row hp-earn-row--pass">
              <TextIn label="Pass name" value={p.name} max={40} hpId={id(`pass-${i + 1}-name`)} error={err(`earn.passes.${i}.name`)} onChange={(v) => ed((x) => { x.earn.passes[i]!.name = v; })} />
              <IntIn label="Visits" value={p.visits} min={1} max={100} hpId={id(`pass-${i + 1}-visits`)} error={err(`earn.passes.${i}.visits`)} onChange={(v) => ed((x) => { x.earn.passes[i]!.visits = v; })} />
              <MoneyIn label={`Price (${code})`} cents={p.priceCents} symbol={symbol} allowEmpty hpId={id(`pass-${i + 1}-price`)} error={err(`earn.passes.${i}.priceCents`)} onChange={(v) => ed((x) => { x.earn.passes[i]!.priceCents = v; })} />
              <output className="hp-earn-computed">{p.priceCents != null && p.priceCents >= 0 && p.visits > 0 ? `${moneyExact(perVisitCents(p.priceCents, p.visits), code)} per visit` : 'No price yet'}</output>
              <RowTools label={`pass ${i + 1}`} canRemove hpId={id(`pass-${i + 1}-remove`)} onRemove={() => ed((x) => { x.earn.passes.splice(i, 1); })} />
            </li>
          ))}
        </ol>
      )}
      <button type="button" className="k-btn hp-earn-add" disabled={e.passes.length >= 5} data-hp-id={id('pass-add')} onClick={() => ed((x) => { x.earn.passes.push({ name: '10 visit pass', visits: 10, priceCents: null }); })}>Add a pass</button>
    </Tile>
  </>;
}

function ChallengeTiles({ c, edit, err, id }: TileProps & { c: KindConfig['challenge'] }) {
  const ed = (fn: (x: KindConfig['challenge']) => void) => edit<KindConfig['challenge']>(fn);
  const link = c.lastDayLink ?? { label: '', url: '' };
  const setLink = (k: 'label' | 'url', v: string) => ed((x) => { const n = { ...(x.lastDayLink ?? { label: '', url: '' }), [k]: v }; x.lastDayLink = n.label || n.url ? n : null; });
  return <>
    <Tile label="Length" value={`${c.days} days`} hpId={id('length')}>
      <Slider label="Days in a row" min={CHALLENGE.days.min} max={CHALLENGE.days.max} value={c.days} ticks={CHALLENGE.days.ticks} id={id('days')} valueText={`${c.days} days`}
        onChange={(n) => ed((x) => { x.days = n; if (x.restTotal >= n) x.restTotal = Math.max(1, Math.min(CHALLENGE.restTotal.max, n - 1)); })} />
    </Tile>
    <Tile label="Reward" value={c.reward || '–'} hpId={id('reward')}>
      <TextIn label="Reward on the last day" hideLabel value={c.reward} max={CHALLENGE.rewardMax} hpId={id('reward-text')} error={err('reward')} onChange={(v) => ed((x) => { x.reward = v; })} />
    </Tile>
    <Tile label="A day counts" value={delayLabel(c.countAfterMinutes)} hpId={id('counts-after')}
      note="The wait starts at the counter scan. It does not check how long someone stays.">
      <Chips label="When a day counts" value={c.countAfterMinutes} hpId={id('delay')} onPick={(v) => ed((x) => { x.countAfterMinutes = v; })}
        options={CHALLENGE.delays.map((n) => [n, n === 0 ? 'At the scan' : n < 60 ? `${n} min` : n === 60 ? '1 h' : n === 90 ? '1½ h' : '2 h'] as [number, string])} />
    </Tile>
    <Tile label="Rest days" value={`${c.restTotal} in all`} hpId={id('rest')} note="A missed day becomes a rest day by itself. When they run out, a missed day ends the run.">
      <span className="hp-earn-inline">
        <span className="k-field hp-earn-field"><span>Each week</span>
          <Chips label="Rest days each week" value={c.restPerWeek} hpId={id('rest-week')} onPick={(v) => ed((x) => { x.restPerWeek = v; })} options={CHALLENGE.restPerWeek.map((n) => [n, n === 1 ? 'One' : 'Two'] as [number, string])} />
        </span>
        <span className="k-field hp-earn-field"><span>In the whole challenge</span>
          <Stepper label="Rest days in total" value={c.restTotal} min={CHALLENGE.restTotal.min} max={Math.min(CHALLENGE.restTotal.max, c.days - 1)} hpId={id('rest-total')} onChange={(n) => ed((x) => { x.restTotal = n; })} />
          <Err text={err('restTotal')} />
        </span>
      </span>
    </Tile>
    <Tile label="Closed days" value={c.closedWeekdays.length ? c.closedWeekdays.map((d) => MON_FIRST[d]).join(', ') : 'Open every day'} hpId={id('closed')} note="Closed days still count, so nobody loses a streak when you are shut.">
      <Chips label="Closed days" multi value={c.closedWeekdays} hpId={id('closed-day')} options={MON_FIRST.map((d, i) => [i, d] as [number, string])}
        onPick={(i) => ed((x) => { x.closedWeekdays = x.closedWeekdays.includes(i) ? x.closedWeekdays.filter((y) => y !== i) : [...x.closedWeekdays, i].sort((a, b) => a - b); })} />
      <Err text={err('closedWeekdays')} />
    </Tile>
    <Tile label="Evening reminder" value={c.reminderHour == null ? 'Off' : hourLabel(c.reminderHour)} hpId={id('reminder')}>
      <Chips label="Evening reminder" value={c.reminderHour ?? -1} hpId={id('reminder-hour')} onPick={(v) => ed((x) => { x.reminderHour = v < 0 ? null : v; })}
        options={[[-1, 'Off'], ...Array.from({ length: CHALLENGE.reminder.max - CHALLENGE.reminder.min + 1 }, (_, i) => [CHALLENGE.reminder.min + i, hourLabel(CHALLENGE.reminder.min + i)] as [number, string])]} />
      <Err text={err('reminderHour')} />
    </Tile>
    <Tile wide label="Last-day link" value={c.lastDayLink?.label || 'No link'} hpId={id('link')} note="Optional. It shows on the customer’s web card once the last day counts. Wallet passes don’t show it yet.">
      <span className="hp-earn-inline">
        <TextIn label="What it is called" value={link.label} max={CHALLENGE.linkLabelMax} placeholder="Book your next visit" hpId={id('link-label')} error={err('lastDayLink.label')} onChange={(v) => setLink('label', v)} />
        <TextIn label="The link" value={link.url} max={300} placeholder="https://" hpId={id('link-url')} error={err('lastDayLink.url') ?? (link.label && !link.url ? 'Add the https:// link, or clear the name.' : undefined)} onChange={(v) => setLink('url', v.trim())} />
      </span>
    </Tile>
    <Tile wide label="Card layout" value={LAYOUT_LABEL[c.layout]} hpId={id('layout')} note="The small card shows the layout you pick.">
      <Chips label="Card layout" value={c.layout} hpId={id('layout-pick')} onPick={(v) => ed((x) => { x.layout = v; })} options={CHALLENGE.layouts.map((l) => [l, LAYOUT_LABEL[l]] as [typeof l, string])} />
    </Tile>
  </>;
}

function PointsTiles({ c, edit, err, id, code }: TileProps & MoneyProps & { c: KindConfig['points'] }) {
  const ed = (fn: (x: KindConfig['points']) => void) => edit<KindConfig['points']>(fn);
  const unit = moneyText(100, code);
  return <>
    <Tile wide label="How they earn" value={c.earnBy === 'visit' ? `${c.pointsPerVisit || '–'} ${c.pointsPerVisit === 1 ? 'point' : 'points'} per visit` : `${c.pointsPerEuro || '–'} ${c.pointsPerEuro === 1 ? 'point' : 'points'} per ${unit}`} hpId={id('earn')}>
      <Choice label="How customers earn points" value={c.earnBy} hpId={id('earn-by')} onPick={(v) => ed((x) => { x.earnBy = v; })} options={[
        ['spend', 'By spend', `Points for every ${unit} on the bill.`],
        ['visit', 'By visit', 'The same points every visit.'],
      ]} />
      {c.earnBy === 'spend'
        ? <IntIn key="per-euro" label={`Points per ${unit}`} value={c.pointsPerEuro} min={1} max={20} hpId={id('per-euro')} error={err('pointsPerEuro')} onChange={(v) => ed((x) => { x.pointsPerEuro = v; })} />
        : <IntIn key="per-visit" label="Points per visit" value={c.pointsPerVisit} min={1} max={50} hpId={id('per-visit')} error={err('pointsPerVisit')} onChange={(v) => ed((x) => { x.pointsPerVisit = v; })} />}
      {c.earnBy === 'spend' && c.pointsPerEuro > 0 && c.rewards[0] && Number.isFinite(c.rewards[0].points) && (
        <output className="hp-earn-computed">{c.rewards[0].title} takes about {moneyText(Math.ceil(c.rewards[0].points / c.pointsPerEuro) * 100, code)} of spending.</output>
      )}
    </Tile>
    <Tile label="Joining bonus" value={c.welcomePoints ? `${c.welcomePoints} points` : 'None'} hpId={id('welcome')}>
      <Stepper label="Points for joining" value={Number.isFinite(c.welcomePoints) ? c.welcomePoints : 0} min={0} max={100} step={5} hpId={id('welcome-points')} onChange={(n) => ed((x) => { x.welcomePoints = n; })} />
    </Tile>
    <Tile label="Points expire" value={c.expiryMonths ? `After ${c.expiryMonths} months` : 'Never'} hpId={id('expiry')}>
      <Chips label="Points expire" value={c.expiryMonths ?? 0} hpId={id('expiry-months')} onPick={(v) => ed((x) => { x.expiryMonths = v === 0 ? null : (v as 6 | 12 | 24); })}
        options={[[0, 'Never'], [6, '6 months'], [12, '12 months'], [24, '24 months']]} />
    </Tile>
    <Tile wide label="Rewards" value={`${c.rewards.length} ${c.rewards.length === 1 ? 'reward' : 'rewards'}`} hpId={id('rewards')} note="Customers see them sorted by points.">
      <ol className="hp-earn-rows">
        {c.rewards.map((r, i) => (
          <li key={i} className="hp-earn-row hp-earn-row--reward">
            <TextIn label={`Reward ${i + 1}`} value={r.title} max={40} hpId={id(`reward-${i + 1}-title`)} error={err(`rewards.${i}.title`)} onChange={(v) => ed((x) => { x.rewards[i]!.title = v; })} />
            <IntIn label="Points" value={r.points} min={1} max={100_000} hpId={id(`reward-${i + 1}-points`)} error={err(`rewards.${i}.points`)} onChange={(v) => ed((x) => { x.rewards[i]!.points = v; })} />
            {c.earnBy === 'visit' && c.pointsPerVisit > 0 && Number.isFinite(r.points)
              ? <output className="hp-earn-computed">{Math.ceil(r.points / c.pointsPerVisit)} visits</output>
              : c.pointsPerEuro > 0 && Number.isFinite(r.points) ? <output className="hp-earn-computed">{moneyText(Math.ceil(r.points / c.pointsPerEuro) * 100, code)} spent</output> : <span />}
            <RowTools label={`reward ${i + 1}`} canRemove={c.rewards.length > 1} hpId={id(`reward-${i + 1}-remove`)} onRemove={() => ed((x) => { x.rewards.splice(i, 1); })} />
          </li>
        ))}
      </ol>
      <button type="button" className="k-btn hp-earn-add" disabled={c.rewards.length >= 5} data-hp-id={id('reward-add')}
        onClick={() => ed((x) => { x.rewards.push({ title: 'A free treat', points: Math.max(...x.rewards.map((r) => (Number.isFinite(r.points) ? r.points : 0)), 0) + 50 }); })}>Add a reward</button>
    </Tile>
  </>;
}

function LevelsTiles({ c, edit, err, id }: TileProps & { c: KindConfig['levels'] }) {
  const ed = (fn: (x: KindConfig['levels']) => void) => edit<KindConfig['levels']>(fn);
  const top = c.levels.at(-1);
  return <>
    <Tile label="Levels" value={`${c.levels.length} levels`} hpId={id('count')}>
      <p className="hp-earn-note">Customers move up by recorded visits. Each level can have its own perk.</p>
    </Tile>
    <Tile label="Top level" value={top ? `${top.name || '–'} at ${Number.isFinite(top.after) ? top.after : '–'} visits` : '–'} hpId={id('top')}>
      <p className="hp-earn-note">Staff give the perk at the counter.</p>
    </Tile>
    <Tile wide label="Levels and perks" value={c.levels.map((l) => l.name).filter(Boolean).join(' → ')} hpId={id('levels')}>
      <ol className="hp-earn-rows">
        {c.levels.map((l, i) => (
          <li key={i} className="hp-earn-row hp-earn-row--level">
            <TextIn label={`Level ${i + 1} name`} value={l.name} max={24} hpId={id(`level-${i + 1}-name`)} error={err(`levels.${i}.name`)} onChange={(v) => ed((x) => { x.levels[i]!.name = v; })} />
            {i === 0
              ? <span className="k-field hp-earn-field"><span>From visit</span><output className="hp-earn-locked">First visit</output></span>
              : <IntIn label="From visit" value={l.after} min={1} max={1000} hpId={id(`level-${i + 1}-after`)} error={err(`levels.${i}.after`) ?? (Number.isFinite(l.after) && l.after <= (c.levels[i - 1]!.after || 0) ? 'Each level needs more visits than the one before.' : undefined)} onChange={(v) => ed((x) => { x.levels[i]!.after = v; })} />}
            <TextIn label="Perk" value={l.perk ?? ''} max={60} placeholder="Optional" hpId={id(`level-${i + 1}-perk`)} error={err(`levels.${i}.perk`)} onChange={(v) => ed((x) => { x.levels[i]!.perk = v || null; })} />
            <RowTools label={`level ${i + 1}`} canRemove={i > 0 && c.levels.length > 2} hpId={id(`level-${i + 1}-remove`)} onRemove={() => ed((x) => { x.levels.splice(i, 1); })} />
          </li>
        ))}
      </ol>
      <button type="button" className="k-btn hp-earn-add" disabled={c.levels.length >= 5} data-hp-id={id('level-add')}
        onClick={() => ed((x) => { const last = x.levels.at(-1)!; x.levels.push({ name: `Level ${x.levels.length + 1}`, after: (Number.isFinite(last.after) ? last.after : 0) + 10, perk: null }); })}>Add a level</button>
    </Tile>
  </>;
}

function PrepaidTiles({ c, edit, err, id, code, symbol }: TileProps & MoneyProps & { c: KindConfig['prepaid'] }) {
  const ed = (fn: (x: KindConfig['prepaid']) => void) => edit<KindConfig['prepaid']>(fn);
  return <>
    <Tile wide label="Top-up amounts" value={c.amountsCents.filter((a) => a >= 100).map((a) => moneyText(a, code)).join(' · ') || '–'} hpId={id('topups')}>
      <ol className="hp-earn-rows">
        {c.amountsCents.map((a, i) => (
          <li key={i} className="hp-earn-row hp-earn-row--topup">
            <MoneyIn label={`Top-up ${i + 1} (${code})`} cents={a} symbol={symbol} hpId={id(`topup-${i + 1}`)} error={err(`amountsCents.${i}`)} onChange={(v) => ed((x) => { x.amountsCents[i] = v ?? -1; })} />
            <output className="hp-earn-computed">{a >= 100 ? `Pay ${moneyText(a, code)}, get ${moneyText(a + prepaidBonusCents(a, c.bonusPercent), code)}` : ''}</output>
            <RowTools label={`top-up ${i + 1}`} canRemove={c.amountsCents.length > 1} hpId={id(`topup-${i + 1}-remove`)} onRemove={() => ed((x) => { x.amountsCents.splice(i, 1); })} />
          </li>
        ))}
      </ol>
      <Err text={err('amountsCents')} />
      <button type="button" className="k-btn hp-earn-add" disabled={c.amountsCents.length >= MAX_PREPAID_AMOUNTS} data-hp-id={id('topup-add')}
        onClick={() => ed((x) => { x.amountsCents.push(Math.max(...x.amountsCents.filter((v) => v > 0), 0) + 2500); })}>Add an amount</button>
    </Tile>
    <Tile label="Bonus credit" value={c.bonusPercent ? `${c.bonusPercent}% extra` : 'None'} hpId={id('bonus')}>
      <Slider label="Bonus on a top-up" min={0} max={30} step={5} value={c.bonusPercent} id={id('bonus-range')} valueText={`${c.bonusPercent}%`} onChange={(n) => ed((x) => { x.bonusPercent = n; })} />
    </Tile>
    <Tile label="Example" value={c.amountsCents[0] && c.amountsCents[0] >= 100 ? `${moneyText(prepaidBonusCents(c.amountsCents[0], c.bonusPercent), code)} free` : '–'} hpId={id('example')}>
      <p className="hp-earn-note">{c.amountsCents[0] && c.amountsCents[0] >= 100 ? `A ${moneyText(c.amountsCents[0], code)} top-up becomes ${moneyText(c.amountsCents[0] + prepaidBonusCents(c.amountsCents[0], c.bonusPercent), code)} of credit.` : 'Add a top-up amount to see the credit.'}</p>
    </Tile>
  </>;
}

function MembershipTiles({ c, edit, err, id, code, symbol }: TileProps & MoneyProps & { c: KindConfig['membership'] }) {
  const ed = (fn: (x: KindConfig['membership']) => void) => edit<KindConfig['membership']>(fn);
  const ok = c.priceCents >= 100 && c.visits > 0;
  return <>
    <Tile label="Plan name" value={c.planName || '–'} hpId={id('plan')}>
      <TextIn label="Plan name" hideLabel value={c.planName} max={40} hpId={id('plan-name')} error={err('planName')} onChange={(v) => ed((x) => { x.planName = v; })} />
    </Tile>
    <Tile label="Price" value={ok ? `${moneyText(c.priceCents, code)} a ${c.period}` : '–'} hpId={id('price')}>
      <MoneyIn label={`Price (${code})`} cents={c.priceCents} symbol={symbol} hpId={id('price-amount')} error={err('priceCents')} onChange={(v) => ed((x) => { x.priceCents = v ?? -1; })} />
      {ok && <output className="hp-earn-computed">{moneyExact(perVisitCents(c.priceCents, c.visits), code)} a visit</output>}
    </Tile>
    <Tile label="Period" value={c.period === 'month' ? 'Each month' : 'Each week'} hpId={id('period')}>
      <Chips label="Period" value={c.period} hpId={id('period-pick')} onPick={(v) => ed((x) => { x.period = v; })} options={[['month', 'Month'], ['week', 'Week']]} />
    </Tile>
    <Tile label="Visits included" value={`${c.visits} a ${c.period}`} hpId={id('visits')}>
      <Stepper label={`Visits each ${c.period}`} value={c.visits} min={1} max={30} hpId={id('visits-count')} onChange={(n) => ed((x) => { x.visits = n; })} />
    </Tile>
  </>;
}

function PackTiles({ c, edit, err, id, code, symbol }: TileProps & MoneyProps & { c: KindConfig['visit_pack'] }) {
  const ed = (fn: (x: KindConfig['visit_pack']) => void) => edit<KindConfig['visit_pack']>(fn);
  const ok = c.priceCents >= 100;
  return <>
    <Tile label="Pack name" value={c.packName || '–'} hpId={id('pack')}>
      <TextIn label="Pack name" hideLabel value={c.packName} max={40} hpId={id('pack-name')} error={err('packName')} onChange={(v) => ed((x) => { x.packName = v; })} />
    </Tile>
    <Tile label="Visits in the pack" value={`${c.visits} visits`} hpId={id('visits')}>
      <Slider label="Visits in the pack" min={2} max={20} value={c.visits} id={id('visits-range')} onChange={(n) => ed((x) => { x.visits = n; })} />
    </Tile>
    <Tile label="Price" value={ok ? moneyText(c.priceCents, code) : '–'} hpId={id('price')}>
      <MoneyIn label={`Price (${code})`} cents={c.priceCents} symbol={symbol} hpId={id('price-amount')} error={err('priceCents')} onChange={(v) => ed((x) => { x.priceCents = v ?? -1; })} />
      {ok && <output className="hp-earn-computed">{moneyExact(perVisitCents(c.priceCents, c.visits), code)} per visit</output>}
    </Tile>
    <Tile label="Valid for" value={c.validDays == null ? 'No end date' : `${c.validDays} days`} hpId={id('valid')}>
      <Chips label="Valid for" value={c.validDays ?? 0} hpId={id('valid-days')} onPick={(v) => ed((x) => { x.validDays = v === 0 ? null : v; })}
        options={[...VALID_DAYS.map((d) => [d, `${d} days`] as [number, string]), [0, 'No end']]} />
      {c.validDays != null && !(VALID_DAYS as readonly number[]).includes(c.validDays) && <p className="hp-earn-note">Set to {c.validDays} days in setup.</p>}
    </Tile>
  </>;
}

function CouponTiles({ c, edit, err, id }: TileProps & { c: KindConfig['coupon'] }) {
  const ed = (fn: (x: KindConfig['coupon']) => void) => edit<KindConfig['coupon']>(fn);
  return <>
    <Tile wide label="Offer" value={c.offer || '–'} hpId={id('offer')}>
      <TextIn label="Offer" hideLabel value={c.offer} max={60} hpId={id('offer-text')} error={err('offer')} onChange={(v) => ed((x) => { x.offer = v; })} />
    </Tile>
    <Tile label="Valid for" value={c.days == null ? 'No end date' : `${c.days} ${c.days === 1 ? 'day' : 'days'}`} hpId={id('valid')}>
      <Switch label="No end date" checked={c.days == null} hpId={id('no-end')} onChange={(v) => ed((x) => { x.days = v ? null : 30; })} />
      {c.days != null && <IntIn label="Days from joining" value={c.days} min={1} max={730} hpId={id('days')} error={err('days')} onChange={(v) => ed((x) => { x.days = v; })} />}
    </Tile>
    <Tile label="Used" value="Once" hpId={id('uses')}>
      <p className="hp-earn-note">Each customer can use the coupon one time.</p>
    </Tile>
    <Tile wide label="Small print" value={c.smallPrint ? `${c.smallPrint.length} of 150 characters` : 'None'} hpId={id('print')}>
      <TextIn label="Small print" hideLabel area value={c.smallPrint} max={150} placeholder="Optional" hpId={id('print-text')} error={err('smallPrint')} onChange={(v) => ed((x) => { x.smallPrint = v; })} />
    </Tile>
  </>;
}
