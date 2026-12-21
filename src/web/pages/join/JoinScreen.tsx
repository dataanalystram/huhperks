/**
 * The page a customer joins on (/j/<code>), and the same page inside the owner's join page preview (mode="practice"),
 * so the preview is the page. Mobile first (390 × 844: the button sits above the fold), two columns when the page's
 * own box is 860 px or wider (a container query, so the phone preview never switches to the desktop layout).
 *
 * The page around the card is ours (owner decision 2026-12-19); the card itself is the ported face (CardFace).
 * Shop strings render as React text (escaped). Nothing here logs or stores what the customer types; details are sent
 * only with the consent tick (the server enforces the same rule: shared/schemas/settings.ts joinDetails).
 */
import { useId, useMemo, useRef, useState, type CSSProperties, type ReactNode, type Ref } from 'react';
import { UI } from '../../../shared/ui-ids';
import { inkOn, mixHex, type CardDesign } from '../../../shared/schemas/design';
import type { ProgramKind } from '../../../shared/schemas/programs';
import { joinConsentText, marketingConsentText } from '../../../shared/messaging-policy';
import { JOIN_MONTHS, contrast, daysIn, joinInstagram, towardContrast } from '../../app/desk/protoJoin';
import { Seal } from '../../app/pass';
import { A } from '../../lib/router';
import { CardFace } from './CardFace';
import { HubStampFace } from '../../app/pages/card/HubPass';
import { kindNoun } from './copy';
import './join.css';

export interface JoinShop {
  shopName: string;
  /** the name on the card (design.cardName, else the shop name) */
  cardTitle: string;
  logoUrl: string | null;
  kind: ProgramKind;
  config: unknown;
  design: CardDesign;
  currency?: string;
}
export interface JoinCopy { headline: string; welcome: string; welcomeStamp: boolean; birthday: boolean; email: boolean; hours: string; instagram: string; address: string }
export interface JoinDetailsInput { firstName: string; email: string; birthdayMonth: number | null; birthdayDay: number | null; consent: boolean; marketing: boolean }
export type JoinField = 'firstName' | 'birthday' | 'email' | 'consent';
export interface JoinProblem { message: string; fields?: Partial<Record<JoinField, string>> }

/** The shop's colours as the join page uses them, every pair readable (WCAG 4.5:1 text, 3:1 edges). */
export function joinPalette(design: Pick<CardDesign, 'cardColor' | 'stampColor'>): Record<string, string> {
  const ok = (c: string | undefined, fb: string) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c.toUpperCase() : fb);
  const card = ok(design.cardColor, '#14141A'), stamp = ok(design.stampColor, '#D5FF39');
  const ink = inkOn(card);
  // the main button is the stamp colour on the white sheet: a pale stamp colour gets a darker edge so it still reads
  const edge = contrast(stamp, '#FFFFFF') >= 3 ? stamp : towardContrast(mixHex(stamp, card, 0.35), '#FFFFFF', '#111111');
  // links, focus rings and ticked boxes on the white sheet: the card colour, darkened until it reads on white
  const strong = towardContrast(card, '#FFFFFF', '#111111', 4.5);
  return {
    '--hpj-card': card, '--hpj-ink': ink, '--hpj-ink-2': towardContrast(mixHex(ink, card, 0.24), card, ink, 4.5),
    '--hpj-btn': stamp, '--hpj-btn-ink': inkOn(stamp), '--hpj-btn-edge': edge,
    '--hpj-strong': strong, '--hpj-strong-ink': inkOn(strong),
    // the shop seal (app/pass.tsx Seal) draws in the stamp colour, as on the card
    '--pass-stamp': stamp, '--pass-stamp-ink': inkOn(stamp),
  };
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface JoinScreenProps {
  shop: JoinShop;
  copy: JoinCopy;
  mode: 'live' | 'practice';
  /** what the sheet holds: the form, "you already have this card", or "not taking new cards" */
  state: 'form' | 'existing' | 'closed';
  /** a design-only kind: its own headline and line, and no Wallet promise */
  draft?: { title: string; line: string; button: string } | null;
  /** the card is in test mode (footer label, "start another customer" on the existing state) */
  test?: boolean;
  busy?: boolean;
  problem?: JoinProblem | null;
  onSubmit: (d: JoinDetailsInput) => void;
  onOpenExisting?: () => void;
  onAnother?: () => void;
  /** where the bot check widget mounts (live only; invisible unless Cloudflare needs a tap) */
  humanRef?: Ref<HTMLDivElement>;
  /** the bot check could not load */
  humanFailed?: boolean;
}

export function JoinScreen(p: JoinScreenProps) {
  const live = p.mode === 'live';
  const uid = useId().replace(/:/g, '');
  const id = (k: string) => (live ? `join-${k}` : `phone-join-${k}-${uid}`);
  const hp = live ? UI.join.form : UI.joinPage.preview;
  const [d, setD] = useState<JoinDetailsInput>({ firstName: '', email: '', birthdayMonth: null, birthdayDay: null, consent: false, marketing: false });
  const [local, setLocal] = useState<Partial<Record<JoinField, string>>>({});
  const form = useRef<HTMLFormElement>(null);
  const errors = { ...(p.problem?.fields ?? {}), ...local };
  const palette = useMemo(() => joinPalette(p.shop.design), [p.shop.design]);
  const days = daysIn(d.birthdayMonth);
  const ig = joinInstagram(p.copy.instagram);
  const set = (patch: Partial<JoinDetailsInput>, clear: JoinField[]) => {
    setD((x) => ({ ...x, ...patch }));
    if (clear.some((k) => local[k])) setLocal((e) => { const n = { ...e }; for (const k of clear) delete n[k]; return n; });
  };
  const needsConsent = Boolean(d.firstName.trim() || d.email.trim() || d.birthdayMonth || d.birthdayDay);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (p.busy) return;
    const errs: Partial<Record<JoinField, string>> = {};
    if (p.copy.birthday && (d.birthdayMonth === null) !== (d.birthdayDay === null)) errs.birthday = 'Pick both a month and a day, or leave both empty.';
    if (p.copy.email && d.email.trim() && !EMAIL.test(d.email.trim())) errs.email = 'Enter an email like name@example.com, or leave it empty.';
    if (needsConsent && !d.consent) errs.consent = 'Tick the box to keep your name or birthday, or leave them empty.';
    setLocal(errs);
    const first = (['birthday', 'email', 'consent'] as const).find((k) => errs[k]);
    if (first) {
      form.current?.querySelector<HTMLElement>(first === 'birthday' ? 'select' : first === 'email' ? 'input[type=email]' : 'input[name=consent]')?.focus();
      return;
    }
    p.onSubmit({ ...d, firstName: d.firstName.trim(), email: p.copy.email ? d.email.trim() : '', ...(p.copy.birthday ? {} : { birthdayMonth: null, birthdayDay: null }) });
  };
  const err = (k: JoinField) => errors[k] ? <p className="hpj-error" id={id(`${k}-error`)} role="alert">{errors[k]}</p> : null;
  const described = (k: JoinField) => (errors[k] ? { 'aria-invalid': true as const, 'aria-describedby': id(`${k}-error`) } : {});
  const filled = p.copy.welcomeStamp && !p.draft ? 1 : 0;
  const H = live ? 'h1' : 'h3';
  const headline = p.draft ? p.draft.title : p.copy.headline || 'Get your stamp card';
  const welcome = p.draft ? p.draft.line : p.copy.welcome;
  const visit = p.copy.hours || p.copy.address || ig;

  const body: ReactNode = p.state === 'closed' ? (
    <p className="hpj-note hpj-note--block" role="status">{p.shop.shopName} isn’t taking new cards right now. Cards people already have still work.</p>
  ) : p.state === 'existing' ? (
    <div className="hpj-existing">
      <p className="hpj-existing__title">You already have this card on this phone.</p>
      <button type="button" className="hpj-primary" data-hp-id={UI.join.card.open} onClick={p.onOpenExisting}>{p.shop.kind === 'coupon' ? 'Open coupon preview' : 'Open my card'}</button>
      {p.test && <button type="button" className="hpj-secondary" data-hp-id={UI.join.card.another} onClick={p.onAnother}>Test card: start another customer on this phone</button>}
    </div>
  ) : (
    <form ref={form} className="hpj-form" id={live ? 'join-preview-form' : undefined} data-join-form={live ? 'page' : 'phone'} onSubmit={submit} aria-label="Get your card" noValidate>
      <div className="hpj-field">
        <label className="hpj-label" htmlFor={id('first-name')}>First name <small>Optional</small></label>
        <input className="hpj-input" id={id('first-name')} name="firstName" autoComplete={live ? 'given-name' : 'off'} enterKeyHint="go" maxLength={40} placeholder={live ? 'Your first name' : 'Lena'}
          data-hp-id={hp.firstName} value={d.firstName} onChange={(e) => set({ firstName: e.target.value }, ['consent'])} />
      </div>
      {p.copy.birthday && (
        <fieldset className="hpj-field hpj-birthday" {...(errors.birthday ? { 'aria-describedby': id('birthday-error') } : {})}>
          <legend className="hpj-label">Birthday <small>Optional</small></legend>
          <div className="hpj-pair">
            <select className="hpj-input hpj-select" name="month" data-native-select aria-label="Birthday, month" data-hp-id={hp.birthdayMonth} value={d.birthdayMonth ?? ''} {...(errors.birthday ? { 'aria-invalid': true } : {})}
              onChange={(e) => { const m = e.target.value ? Number(e.target.value) : null; set({ birthdayMonth: m, birthdayDay: d.birthdayDay && d.birthdayDay <= daysIn(m) ? d.birthdayDay : null }, ['birthday', 'consent']); }}>
              <option value="">Month</option>{JOIN_MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
            </select>
            <select className="hpj-input hpj-select" name="day" data-native-select aria-label="Birthday, day" data-hp-id={hp.birthdayDay} value={d.birthdayDay ?? ''} {...(errors.birthday ? { 'aria-invalid': true } : {})}
              onChange={(e) => set({ birthdayDay: e.target.value ? Number(e.target.value) : null }, ['birthday', 'consent'])}>
              <option value="">Day</option>{Array.from({ length: days }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
            </select>
          </div>
          {err('birthday')}
        </fieldset>
      )}
      {p.copy.email && (
        <div className="hpj-field">
          <label className="hpj-label" htmlFor={id('email')}>Email <small>Optional</small></label>
          <input className="hpj-input" id={id('email')} name="customerEmail" type="email" inputMode="email" autoComplete={live ? 'email' : 'off'} maxLength={120} placeholder="you@example.com"
            data-hp-id={hp.email} value={d.email} {...described('email')} onChange={(e) => set({ email: e.target.value }, ['email', 'consent'])} />
          {err('email')}
        </div>
      )}
      <div className="hpj-checks">
        <label className="hpj-check">
          <input type="checkbox" name="consent" id={id('consent')} data-hp-id={hp.consent} checked={d.consent} {...described('consent')} onChange={(e) => set({ consent: e.target.checked }, ['consent'])} />
          <span data-hp-id={live ? UI.join.form.consentText : undefined}>{joinConsentText(p.shop.shopName)} {live ? <A href="/privacy" data-hp-id={UI.join.form.privacy}>Privacy</A> : <span className="hpj-fake-link">Privacy</span>}</span>
        </label>
        {err('consent')}
        <label className="hpj-check hpj-check--quiet">
          <input type="checkbox" name="marketing" id={id('marketing')} data-hp-id={live ? UI.join.form.marketing : 'join-page.preview.marketing'} checked={d.marketing} onChange={(e) => set({ marketing: e.target.checked }, [])} />
          <span data-hp-id={live ? UI.join.form.marketingText : undefined}>{marketingConsentText(p.shop.shopName)}</span>
        </label>
      </div>
      {live && <div ref={p.humanRef} className="hpj-human" />}
      {p.problem && !p.problem.fields && <p className="hpj-error hpj-error--block" role="alert">{p.problem.message}</p>}
      {p.humanFailed && <p className="hpj-error hpj-error--block" role="alert">We couldn’t load the quick bot check. Check your connection and try again.</p>}
      <button className="hpj-primary" type="submit" id={live ? 'join-preview-save' : undefined} data-hp-id={hp.getCard} aria-busy={p.busy || undefined} disabled={p.busy}>
        {p.busy ? <><span className="hpj-spinner" aria-hidden="true" />Getting your card…</> : p.draft?.button ?? 'Get my card'}
      </button>
      {!p.draft && <p className="hpj-note">No app needed. Your card goes in your phone’s Wallet.</p>}
    </form>
  );

  const Root = live ? 'main' : 'section';
  return (
    <Root {...(live ? { id: 'main', tabIndex: -1 } : { 'aria-label': 'Join page preview' })} className={`hpj${live ? ' hpj--live' : ' hpj--practice'}`} data-kind={p.shop.kind} style={palette as CSSProperties}>
      <div className="hpj-panel">
        <header className="hpj-head">
          <div className="hpj-brand">
            <span className="hpj-seal"><Seal design={p.shop.design} shopName={p.shop.shopName} logoUrl={p.shop.logoUrl} size={44} /></span>
            <p className="hpj-shop">{p.shop.shopName}</p>
          </div>
          <H className="hpj-title" id={live ? 'join-heading' : undefined}>{headline}</H>
          {welcome && <p className="hpj-welcome">{welcome}</p>}
          <figure className="hpj-peek" aria-label={`${p.shop.cardTitle}: the card you get`}>
            <div className="hpj-peek__card" aria-hidden="true" inert>
              {/* the same drawing as the hub (/app/card): Stamps is the hub's StudioFrame pass; every other kind is the
                  ported programme pass CardFace draws (the hub's programmeWallet), both in the customer's starting state */}
              {(p.shop.kind ?? 'stamps') === 'stamps' ? (
                <HubStampFace kind="stamps" config={p.shop.config ?? {}} design={p.shop.design} cardName={p.shop.cardTitle} shopName={p.shop.shopName} logoUrl={p.shop.logoUrl}
                  rewardText="" member={d.firstName.trim() || 'You'} n={filled} />
              ) : (
                <CardFace kind={p.shop.kind} config={p.shop.config} design={p.shop.design} title={p.shop.cardTitle} logoUrl={p.shop.logoUrl} currency={p.shop.currency}
                  member={d.firstName.trim() || 'You'} code="YOURCARD" qrValue="HUHPERKS-PREVIEW-YOURCARD" filled={filled} />
              )}
            </div>
          </figure>
        </header>
        <div className="hpj-sheet">
          {body}
          {visit && (
            <section className="hpj-visit" aria-labelledby={id('visit-title')}>
              <h2 className="hpj-visit__title" id={id('visit-title')}>Visit us</h2>
              <dl>
                {p.copy.hours && <div><dt><Glyph name="clock" /><span className="hpj-sr">Opening hours</span></dt><dd>{p.copy.hours}</dd></div>}
                {p.copy.address && <div><dt><Glyph name="pin" /><span className="hpj-sr">Address</span></dt><dd><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.copy.address)}`} target="_blank" rel="noopener noreferrer" data-hp-id={live ? 'join.visit.address' : 'join-page.preview.address'}>{p.copy.address}</a></dd></div>}
                {ig && <div><dt><Glyph name="instagram" /><span className="hpj-sr">Instagram</span></dt><dd><a href={`https://www.instagram.com/${encodeURIComponent(ig)}/`} target="_blank" rel="noopener noreferrer" data-hp-id={live ? 'join.visit.instagram' : 'join-page.preview.instagram'}>@{ig}</a></dd></div>}
              </dl>
            </section>
          )}
          <footer className="hpj-foot">
            <span>{kindNoun(p.shop.kind)} by <b>HuhPerks</b></span>
            {p.test && <span className="hpj-test">Test card</span>}
            {live ? <A href="/privacy" data-hp-id="join.footer.privacy">Privacy</A> : <span className="hpj-fake-link">Privacy</span>}
          </footer>
        </div>
      </div>
    </Root>
  );
}

/** Small line icons for "Visit us" (decorative; each row has a visually hidden label). */
export function Glyph({ name }: { name: 'clock' | 'pin' | 'instagram' }) {
  const paths = {
    clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
    pin: <><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" /><circle cx="12" cy="10" r="2.4" /></>,
    instagram: <><rect x="4" y="4" width="16" height="16" rx="4.5" /><circle cx="12" cy="12" r="3.6" /><circle cx="16.6" cy="7.4" r=".6" fill="currentColor" /></>,
  }[name];
  return <svg className="hpj-glyph" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths}</svg>;
}
