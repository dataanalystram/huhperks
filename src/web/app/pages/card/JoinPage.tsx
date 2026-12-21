/**
 * "The page they join on" (/app/join-page), card spec §4. A bento of tiles (join link, welcome, what you ask, visit us,
 * website buttons) beside a sticky phone that shows THE page: the same React component customers get at /j/<code>
 * (pages/join/JoinScreen) and the same "You're in" screen (pages/join/JoinSuccess), drawn with the shop's current card
 * and this form's unsaved values. Below 900 px the phone opens from the "Preview" bar (DevicePhone bottom sheet).
 *
 * Saving writes both settings sections together (join_page, details); the custom link words have their own save (PUT join-link)
 * because a link change is live at once. The website buttons are previewed in a sandboxed srcdoc iframe (no scripts,
 * not same-origin) holding exactly the HTML the owner copies.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { welcomeStampAllowed } from '../../../../shared/schemas/programs';
import { A } from '../../../lib/router';
import { api, ApiFailure } from '../../../lib/api';
import { UI } from '../../../../shared/ui-ids';
import { useCurrency, useShop } from '../../shell';
import { MerchantBanner } from '../MerchantBanner';
import type { Settings } from '../../../../shared/schemas/settings';
import { esc } from '../../../../shared/proto-card';
import { JOIN_LIMITS, joinInstagram, joinSettingsFrom, joinSettingsTo, joinWidgetCode, joinWidgetHints, joinWidgetOptions, joinWidgetLook, joinHeroUrl, type JoinCard, type JoinSettings, type JoinWidget } from '../../desk/protoJoin';
import { DevicePhone } from '../../../components/DevicePhone';
import { OLD_DEFAULT_HEADLINE, OLD_DEFAULT_WELCOME, defaultHeadline, defaultWelcome } from '../../../../shared/join-welcome';
import { JoinScreen, type JoinShop } from '../../../pages/join/JoinScreen';
import { JoinSuccess } from '../../../pages/join/JoinSuccess';
import { draftCopy } from '../../../pages/join/copy';
import { blocksStampFallback } from '../../../../shared/schemas/programs';
import { cardLabel } from '../../cardState';
import { WidgetCardSource, type HubPassInput } from './HubPass';
import './editor-actions.css';
import './join-editor.css';

type Status = { text: string; tone: 'muted' | 'ok' | 'error' };

export function JoinPageSettings() {
  const { tid, role, program, settings, setSettings, setProgram, shopName } = useShop();
  const rev = program!.revision!;
  const kind = rev.kind ?? 'stamps';
  const cfg = rev.config as { stamps?: number; reward?: string; line?: string; days?: number };
  const cardTitle = rev.cardName ?? (rev.design.cardName?.trim() || shopName);
  const count = cfg.stamps ?? rev.stampsRequired ?? 8;
  const reward = kind === 'spin' ? 'a spin for a prize' : cfg.reward ?? cfg.line ?? rev.rewardText;
  const card: JoinCard = { name: cardTitle, reward, count, design: rev.design, logoUrl: rev.logoUrl };
  const { code: currency } = useCurrency();

  // The saved settings as the form shows them: an untouched default headline / welcome is shown kind-aware (B7); a
  // shop's own words stay exactly as written.
  const saved = useMemo<JoinSettings>(() => {
    const jp = settings!.join_page;
    return joinSettingsFrom({
      ...jp,
      headline: jp.headline === OLD_DEFAULT_HEADLINE ? defaultHeadline(kind, rev.config) : jp.headline,
      welcome: jp.welcome === OLD_DEFAULT_WELCOME ? defaultWelcome(kind, jp.welcomeStamp, rev.config) : jp.welcome,
    }, settings!.details);
  }, [settings, kind, rev.config]);
  const [js, setJs] = useState<JoinSettings>(saved);
  const norm = (s: JoinSettings) => JSON.stringify({ ...s, instagram: joinInstagram(s.instagram) || s.instagram.trim(), headline: s.headline.trim(), welcome: s.welcome.trim(), hours: s.hours.trim(), address: s.address.trim() });
  const dirty = norm(js) !== norm(saved);
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [igError, setIgError] = useState('');
  const [headlineError, setHeadlineError] = useState('');
  const igRef = useRef<HTMLInputElement>(null);
  const headRef = useRef<HTMLInputElement>(null);

  // One interactive browser preview; it never creates a customer or issues a Wallet pass.
  const [screen, setScreen] = useState<'form' | 'in'>('form');
  const [sampleName, setSampleName] = useState('Lena');
  const previewRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    previewRef.current?.closest('.hp-phone__viewport')?.scrollTo({ top: 0 });
  }, [screen]);

  const resetPreview = () => {
    setScreen('form');
    previewRef.current?.focus({ preventScroll: true });
  };

  const welcome = welcomeStampAllowed(kind, rev.config, js.welcomeStamp);
  const canWelcome = welcomeStampAllowed(kind, rev.config, true);
  const stampCard = kind === 'stamps' || kind === 'spin';
  const edit = (patch: Partial<JoinSettings>) => { setJs((x) => ({ ...x, ...patch })); setStatus(null); };
  const save = async () => {
    if (!js.headline.trim()) { setHeadlineError('Write a headline.'); headRef.current?.focus(); return; }
    if (js.instagram.trim() && !joinInstagram(js.instagram)) { setIgError('Enter an Instagram handle or an instagram.com profile link.'); igRef.current?.focus(); return; }
    setBusy(true);
    try {
      const next = joinSettingsTo(js, settings!.details);
      const result = await api<Pick<Settings, 'join_page' | 'details'>>('PUT', `/api/t/${tid}/join-page`, next);
      setSettings({ ...settings!, ...result });
      setJs(joinSettingsFrom(result.join_page, result.details));
      setStatus({ text: 'Saved. Your join page shows it now.', tone: 'ok' });
    } catch (e) {
      const field = e instanceof ApiFailure ? e.fields?.[0] : undefined;
      const labels: Record<string, string> = { 'join_page.headline': 'Headline', 'join_page.welcome': 'Welcome text', 'details.hours': 'Opening hours', 'details.address': 'Address', 'details.instagram': 'Instagram' };
      const label = labels[field?.field ?? ''];
      setStatus({ text: field ? `${label ? label + ': ' : ''}${field.message}` : ((e as Error).message || 'Couldn’t save. Try again.'), tone: 'error' });
    } finally { setBusy(false); }
  };
  const discard = () => { setJs(saved); setIgError(''); setHeadlineError(''); setStatus({ text: 'Edits discarded. This is your saved join page.', tone: 'muted' }); };

  const shop: JoinShop = { shopName, cardTitle, logoUrl: rev.logoUrl, kind, config: rev.config, design: rev.design, currency };
  const copy = { ...js, welcomeStamp: welcome, instagram: joinInstagram(js.instagram) };
  const draft = blocksStampFallback(kind) ? draftCopy(kind) : null;

  return (
    <div className="jp">
      <MerchantBanner title="The page they join on" sub="What people see after scanning your poster or opening your join link." back={['/app/card', 'Your card']} hpId="join-page.header.banner" />
      <div className="jp-layout">
        <form className="jp-bento" id="join-manager-settings" aria-label="Join page settings" noValidate onSubmit={(e) => { e.preventDefault(); if (!busy) void save(); }}>
          <JoinLinkTile canEdit={role === 'owner'} onSaved={(joinUrl, slug) => setProgram({ ...program!, joinUrl, joinSlug: slug })} joinUrl={program!.joinUrl} joinCode={program!.joinCode} slug={program!.joinSlug ?? null} tid={tid} />

          <WidgetsTile card={card} kind={kind} config={rev.config} count={count} reward={reward} design={rev.design} logoUrl={rev.logoUrl} joinUrl={program!.joinUrl} currency={currency} shopName={shopName}
            hub={{ kind, config: rev.config, design: rev.design, cardName: cardLabel(rev), shopName: rev.shopName, logoUrl: rev.logoUrl, rewardText: rev.rewardText }} />

          <section className="jp-tile" aria-labelledby="jp-welcome-title">
            <h2 id="jp-welcome-title" className="jp-tile__title">Welcome</h2>
            <p className="jp-tile__help">The first thing they read, on the card colour at the top.</p>
            <div className="jp-field">
              <label htmlFor="join-settings-headline">Headline</label>
              <input ref={headRef} className="jp-input" id="join-settings-headline" name="headline" value={js.headline} maxLength={JOIN_LIMITS.headline} placeholder={defaultHeadline(kind, rev.config)}
                aria-describedby="jp-headline-help" aria-invalid={headlineError ? true : undefined} data-hp-id={UI.joinPage.settings.headline}
                onChange={(e) => { setHeadlineError(''); edit({ headline: e.target.value }); }} />
              <small id="jp-headline-help" className={headlineError ? 'jp-error' : undefined} role={headlineError ? 'alert' : undefined}>{headlineError || 'The big line at the top.'}</small>
            </div>
            <div className="jp-field">
              <span className="jp-field__row"><label htmlFor="join-settings-welcome">Welcome text</label><output id="join-welcome-count" htmlFor="join-settings-welcome" aria-live="off">{js.welcome.length}/{JOIN_LIMITS.welcome}</output></span>
              <textarea className="jp-input jp-textarea" id="join-settings-welcome" name="welcome" rows={3} value={js.welcome} maxLength={JOIN_LIMITS.welcome} placeholder={defaultWelcome(kind, welcome, rev.config)}
                aria-describedby="join-welcome-count" data-hp-id={UI.joinPage.settings.welcome} onChange={(e) => edit({ welcome: e.target.value })} />
              {(js.headline !== defaultHeadline(kind, rev.config) || js.welcome !== defaultWelcome(kind, welcome, rev.config)) && (
                <button type="button" className="jp-textbtn" data-hp-id="join-page.settings.suggested" onClick={() => edit({ headline: defaultHeadline(kind, rev.config), welcome: defaultWelcome(kind, welcome, rev.config) })}>Use the suggested words for this card</button>
              )}
            </div>
          </section>

          <section className="jp-tile" aria-labelledby="jp-ask-title">
            <h2 id="jp-ask-title" className="jp-tile__title">What you ask</h2>
            <p className="jp-tile__help">First name is always there, and optional for them. Details are kept only if they tick the consent box.</p>
            {stampCard && (
              <Switch name="welcomeStamp" title="Welcome stamp" checked={js.welcomeStamp && canWelcome} disabled={!canWelcome} hpId={UI.joinPage.settings.welcomeStamp} onChange={(v) => edit({ welcomeStamp: v })}
                help={canWelcome ? 'Their first stamp is on you.' : 'Your card’s rules don’t give a first free stamp. Turn it on in What they earn.'} />
            )}
            <Switch name="birthday" title="Ask for their birthday" checked={js.birthday} hpId={UI.joinPage.settings.birthday} onChange={(v) => edit({ birthday: v })} help="Optional for them. Used for the birthday stamp." />
            <Switch name="email" title="Ask for their email" checked={js.email} hpId={UI.joinPage.settings.email} onChange={(v) => edit({ email: v })} help="Optional. Saved with their consent; it doesn’t recover a lost card." />
          </section>

          <section className="jp-tile jp-tile--wide" aria-labelledby="jp-visit-title">
            <h2 id="jp-visit-title" className="jp-tile__title">Visit us</h2>
            <p className="jp-tile__help">Shown under the form. Leave a field empty to hide it.</p>
            <div className="jp-grid3">
              <div className="jp-field">
                <label htmlFor="join-settings-hours">Opening hours</label>
                <input className="jp-input" id="join-settings-hours" name="hours" value={js.hours} maxLength={JOIN_LIMITS.hours} placeholder="Tue–Sat, 8–6" data-hp-id={UI.joinPage.settings.hours} onChange={(e) => edit({ hours: e.target.value })} />
              </div>
              <div className="jp-field">
                <label htmlFor="join-settings-instagram">Instagram</label>
                <input ref={igRef} className="jp-input" id="join-settings-instagram" name="instagram" value={js.instagram} maxLength={JOIN_LIMITS.instagram} placeholder="@yourshop" spellCheck={false} autoComplete="off" autoCapitalize="none"
                  aria-describedby="jp-ig-help" aria-invalid={igError ? true : undefined} data-hp-id={UI.joinPage.settings.instagram} onChange={(e) => { setIgError(''); edit({ instagram: e.target.value }); }} />
                <small id="jp-ig-help" className={igError ? 'jp-error' : undefined} role={igError ? 'alert' : undefined}>{igError || (joinInstagram(js.instagram) ? `Shows as @${joinInstagram(js.instagram)}` : 'A handle or a profile link.')}</small>
              </div>
              <div className="jp-field">
                <label htmlFor="join-settings-address">Address</label>
                <input className="jp-input" id="join-settings-address" name="address" value={js.address} maxLength={JOIN_LIMITS.address} placeholder="Street, town" autoComplete="off" data-hp-id={UI.joinPage.settings.address} onChange={(e) => edit({ address: e.target.value })} />
              </div>
            </div>
          </section>

          <div className="jp-savebar" data-dirty={dirty || undefined}>
            <p className="jp-savebar__status" role="status" data-join-settings-status data-tone={status?.tone ?? (dirty ? 'muted' : undefined)}>
              {status?.text ?? (dirty ? 'Not saved yet. Customers still see your last saved version.' : 'Customers see this version.')}
            </p>
            <button type="button" className="editor-action" data-join-reset data-hp-id={UI.joinPage.settings.discard} disabled={!dirty || busy} onClick={discard}>Discard edits</button>
            <button type="submit" className="editor-action editor-action--publish" data-hp-id={UI.joinPage.settings.save} disabled={busy || !dirty} aria-busy={busy || undefined}>{busy ? 'Saving…' : 'Save join page'}</button>
          </div>
        </form>

        <aside className="jp-preview" aria-label="Customer preview">
          <DevicePhone device="iphone" fit="device" scroll inset="none" tone="auto" topColor={rev.design.cardColor} bottomColor="#FFFFFF" screenColor={rev.design.cardColor}
            label="Preview: the page customers join on, with your unsaved changes" hpId="join-page.preview.device" sheetTitle="Preview" fullSheet screenLabel="Interactive customer preview">
            <div ref={previewRef} tabIndex={-1} className="jp-phone-screen" data-join-phone data-hp-id={UI.joinPage.preview.phone}>
              {screen === 'form' ? (
                <JoinScreen mode="practice" shop={shop} copy={copy} state="form" draft={draft} test={program!.status !== 'live'}
                  onSubmit={(d) => { setSampleName(d.firstName || 'Lena'); setScreen('in'); }} />
              ) : (
                <JoinSuccess practice shop={shop} firstName={sampleName}
                  card={{ member: sampleName, code: 'HPSAMPLE01', qrValue: 'HUHPERKS-PREVIEW-HPSAMPLE01', filled: welcome && !draft ? 1 : 0, visits: 0 }}
                  wallet={{ mode: 'off', apple: false }} platform="other"
                  rules={{ stamps: count, reward, days: cfg.days }} welcomeStamp={welcome}
                  onSkip={resetPreview} />
              )}
            </div>
          </DevicePhone>
        </aside>
      </div>
    </div>
  );
}

function Switch(p: { name: string; title: string; help: string; checked: boolean; disabled?: boolean; hpId: string; onChange: (v: boolean) => void }) {
  const helpId = `jp-${p.name}-help`;
  return (
    <label className="jp-switch" data-disabled={p.disabled || undefined}>
      <span className="jp-switch__text"><strong>{p.title}</strong><small id={helpId}>{p.help}</small></span>
      <input type="checkbox" role="switch" name={p.name} aria-describedby={helpId} data-hp-id={p.hpId} checked={p.checked} disabled={p.disabled} onChange={(e) => p.onChange(e.target.checked)} />
    </label>
  );
}

/** Your join link: copy, open, print; the owner can change the link words (old links keep working). */
function JoinLinkTile(p: { tid: string; joinUrl: string; joinCode: string; slug: string | null; canEdit: boolean; onSaved: (joinUrl: string, slug: string) => void }) {
  const [feedback, setFeedback] = useState('');
  const [slug, setSlug] = useState(p.slug ?? '');
  const [slugMsg, setSlugMsg] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const url = useRef<HTMLInputElement>(null);
  const host = (() => { try { return new URL(p.joinUrl).host; } catch { return ''; } })();
  const changed = slug.trim() !== '' && slug.trim() !== (p.slug ?? '');
  const copy = async () => {
    try { await navigator.clipboard.writeText(p.joinUrl); setFeedback('Join link copied.'); }
    catch { url.current?.focus(); url.current?.select(); setFeedback('Selected. Use your device’s Copy command.'); }
  };
  const saveSlug = async () => {
    setBusy(true);
    setSlugMsg(null);
    try {
      const r = await api<{ joinUrl: string; slug: string }>('PUT', `/api/t/${p.tid}/join-link`, { slug: slug.trim() });
      p.onSaved(r.joinUrl, r.slug);
      setSlugMsg({ text: 'Saved. Your new link works now, and the old one still does.', tone: 'ok' });
    } catch (e) {
      setSlugMsg({ text: e instanceof ApiFailure ? e.message : 'Couldn’t save the link. Try again.', tone: 'error' });
    } finally { setBusy(false); }
  };
  return (
    <section className="jp-tile jp-tile--wide jp-tile--link" aria-labelledby="join-link-title">
      <h2 id="join-link-title" className="jp-tile__title">Your join link</h2>
      <p className="jp-tile__help">The same page your poster’s QR code opens. Anyone with it can get your card.</p>
      <div className="jp-linkrow">
        <input ref={url} className="jp-input jp-input--mono join-manager-url" aria-label="Join link" value={p.joinUrl} readOnly spellCheck={false} data-hp-id={UI.joinPage.link.url} onFocus={(e) => e.target.select()} />
        <button type="button" className="editor-action editor-action--strong" data-hp-id={UI.joinPage.link.copy} onClick={() => void copy()}>Copy link</button>
        <a className="editor-action" href={p.joinUrl} target="_blank" rel="noopener" data-hp-id={UI.joinPage.link.open}>Open <span aria-hidden="true">↗</span></a>
      </div>
      <p className="jp-feedback" role="status">{feedback}</p>
      <div className="jp-linkmore">
        {p.canEdit && (
          <details className="jp-slug">
            <summary data-hp-id="join-page.link.words">Change the link words</summary>
            <div className="jp-slug__row">
              <span className="jp-affix"><span aria-hidden="true">{host}/j/</span>
                <input className="jp-input" aria-label="Your join link words" placeholder={p.joinCode.toLowerCase()} maxLength={30} value={slug} data-hp-id="join-page.link.words-input"
                  onChange={(e) => { setSlugMsg(null); setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '')); }} />
              </span>
              <button type="button" className="jp-btn jp-btn--ghost" disabled={!changed || busy} data-hp-id="join-page.link.words-save" onClick={() => void saveSlug()}>{busy ? 'Saving…' : 'Save link'}</button>
            </div>
            <small className={slugMsg?.tone === 'error' ? 'jp-error' : undefined} role="status">{slugMsg?.text ?? '3 to 30 letters, numbers or dashes. Old links and printed posters keep working.'}</small>
          </details>
        )}
        <A className="jp-textlink" href="/app/poster" data-hp-id="join-page.link.poster">Print a poster with the QR code</A>
      </div>
    </section>
  );
}

/** Buttons for your website: five styles, drawn from the shop's current card, previewed on a sandboxed sample site. */
function WidgetsTile(p: { card: JoinCard; kind: string; config: unknown; count: number; reward: string; design: JoinCard['design']; logoUrl: string | null; joinUrl: string; currency: string; shopName: string; hub: HubPassInput }) {
  const [widget, setWidget] = useState<JoinWidget>('card');
  // "Your card" is the hub's own pass (owner decision 2026-12-19), drawn offscreen and snapshotted to inline HTML
  const [cardHtml, setCardHtml] = useState('');
  const origin = useMemo(() => { try { return new URL(p.joinUrl).origin; } catch { return location.origin; } }, [p.joinUrl]);
  const [feedback, setFeedback] = useState('');
  const codeRef = useRef<HTMLTextAreaElement>(null);
  const look = joinWidgetLook({ kind: p.kind, config: p.config, count: p.count, reward: p.reward, design: p.design, currency: p.currency, challengeCard: { card: p.card, joinUrl: p.joinUrl },
    heroUrl: p.kind === 'challenge' ? '' : joinHeroUrl(p.joinUrl, { kind: p.kind, config: p.config, count: p.count, design: p.design, shopName: p.shopName, logoUrl: p.logoUrl }) });
  if (cardHtml) look.cardHtml = cardHtml;
  const snippet = joinWidgetCode(widget, p.joinUrl, p.card, look);
  const copy = async () => {
    try { await navigator.clipboard.writeText(snippet); setFeedback('HTML copied. Paste it into an HTML or Embed block on your site.'); }
    catch {
      (codeRef.current?.closest('details') as HTMLDetailsElement | null)?.setAttribute('open', '');
      codeRef.current?.focus(); codeRef.current?.select();
      setFeedback('Selected. Use your device’s Copy command.');
    }
  };
  return (
    <section className="jp-tile jp-tile--wide jp-tile--widgets" aria-labelledby="join-widgets-title" data-testid="website-buttons">
      <h2 id="join-widgets-title" className="jp-tile__title">Buttons for your website</h2>
      <p className="jp-tile__help">Choose a style and paste the HTML into your website. It opens your current join page. The button’s design is a snapshot: replace the old HTML on your website to change it.</p>
      <div className="jp-chips" role="group" aria-label="Website button style">
        {joinWidgetOptions.map(([key, label]) => (
          <button key={key} type="button" className="editor-action editor-action--choice" data-join-widget={key} data-hp-id={`${UI.joinPage.widgets.style}-${key}`} aria-pressed={widget === key} onClick={() => { setWidget(key); setFeedback(''); }}>{label}</button>
        ))}
      </div>
      <iframe key={widget === 'card' ? (cardHtml ? 'card-snapshot' : 'card-fallback') : widget} className="jp-site" data-widget={widget} title={`Sample website showing the ${joinWidgetOptions.find((o) => o[0] === widget)?.[1] ?? ''} button`} sandbox="allow-popups allow-popups-to-escape-sandbox"
        srcDoc={sampleSite(p.shopName, widget, snippet)} data-hp-id="join-page.widgets.preview-frame" loading="lazy" />
      <p className="jp-widget-hint" data-join-variant-hint>{joinWidgetHints[widget]}</p>
      <div className="jp-export">
        <button type="button" className="editor-action editor-action--strong" data-hp-id={UI.joinPage.widgets.copy} onClick={() => void copy()}>Copy HTML</button>
        <details className="jp-code">
          <summary className="editor-action" data-hp-id={UI.joinPage.widgets.viewHtml}><span className="jp-code-show">Show HTML</span><span className="jp-code-hide">Hide HTML</span></summary>
          <textarea ref={codeRef} className="jp-input jp-input--mono" aria-label="Website button HTML" data-join-snippet readOnly rows={5} spellCheck={false} value={snippet} data-hp-id={UI.joinPage.widgets.html} />
        </details>
      </div>
      <p className="jp-feedback" role="status">{feedback}</p>
      <WidgetCardSource {...p.hub} origin={origin} onHtml={setCardHtml} />
    </section>
  );
}

/**
 * The sample site around the widget (srcdoc of a sandboxed iframe: no scripts run, no same-origin access). The widget
 * HTML is the snippet itself (joinWidgetCode: every shop value esc()'d, https: links only); the rest is constant.
 */
export function sampleSite(shopName: string, widget: JoinWidget, snippet: string): string {
  const bars = '<i style="width:72%"></i><i style="width:88%"></i><i style="width:54%"></i>';
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<style>*{box-sizing:border-box}html,body{margin:0;min-height:100%}body{background:#f8f6fb;color:#1d1d21;font:14px/1.45 system-ui,-apple-system,sans-serif}'
    + 'header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 14px;background:#fff;border-bottom:1px solid #e8e1ef}'
    + 'header b{font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}nav{display:flex;gap:6px}nav i{display:block;width:19px;height:4px;border-radius:4px;background:#e6e0ee}'
    + 'main{display:grid;gap:10px;padding:12px 14px 14px;justify-items:start}main.c{justify-items:center}main.c>a{zoom:.68}main.c>a:focus-visible{outline:2px solid #6445aa;outline-offset:3px}.t{display:grid;gap:6px;width:100%;max-width:325px}.t b{font-size:14px}.t i{display:block;height:4px;border-radius:5px;background:#e7e1ef}</style></head><body>'
    + `<header><b>${esc(shopName)}</b><nav aria-hidden="true"><i></i><i></i><i></i></nav></header>`
    + `<main class="${widget === 'card' ? 'c' : ''}">${widget === 'card' ? '' : `<div class="t" aria-hidden="true"><b>${esc(shopName)}</b>${bars}</div>`}${snippet}</main></body></html>`;
}
