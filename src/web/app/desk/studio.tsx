/**
 * Ram's card studio (chatgpt/dist desk.js on origin/main 91fe8c2: renderStampArt, studioFrame, studioBentoSummaries,
 * studioStampShowcase / studio-stamp-stage), redrawn in React with the prototype's own markup and class names so
 * desk/proto.css (scoped under .hp-desk) draws it. Every value comes from the shop's saved card or the open draft.
 *
 * Since 9614679 both faces draw the prototype's stamp band (renderStampArt), not the shared card scene; the hero on the
 * real Google pass is still the card scene (walletHero / hero-gen drawScene), so the two differ until the Worker draws
 * the band too.
 */
import { useEffect, useRef, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { photoUrl, type CardDesign, type StampEdge, type StampSymbol, STAMP_EDGES, STAMP_SYMBOLS, PHOTO_LABELS, PATTERN_LABELS } from '../../../shared/schemas/design';
import { SYMBOLS, SYMBOL_LABEL } from '../pass';
import { ORIGINAL_ART, PROTO_SYMBOLS, cardPatternPaths, cardTextInk as protoInk, esc, protoDesign, renderStampArt, safeImageUrl, studioSampleQR, type PreviewStampGift } from '../../../shared/proto-card';
import type { ProgramKind } from '../../../shared/schemas/programs';
import { stampEdgePath } from '../../../shared/stamp-edge';
import { CardKindIcon } from './CardKindIcon';
import { previewVector } from './preview-artwork';
import './preview-artwork.css';

/** Prototype cardTextInk (WCAG luminance pick), lower-case like the prototype. */
export const cardTextInk = protoInk;
/** Prototype cardInitials: first letters of the first two words, upper case. */
export function cardInitials(v: string): string {
  return ((String(v || '').trim().match(/[\p{L}\p{N}]+/gu) || []).slice(0, 2).map((s) => Array.from(s)[0]).join('').toUpperCase().slice(0, 4)) || 'HP';
}
/** Our symbol ids -> the prototype's studioMarks ids (proto.css tunes a few medals by data-stamp-symbol). */
const PROTO_MARK: Partial<Record<StampSymbol, string>> = { cup: 'cafe', scissors: 'barber', paw: 'pet', heart: 'heart', flower: 'florist', sparkle: 'beauty', dumbbell: 'fitness', croissant: 'bakery', bag: 'retail', cloche: 'restaurant', car: 'auto' };
export const protoMark = (s: StampSymbol) => PROTO_MARK[s] ?? s;

function Glyph24({ s, stroke = 'currentColor', width = 1.45 }: { s: keyof typeof SYMBOLS; stroke?: string; width?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {SYMBOLS[s]}
    </svg>
  );
}

export interface StudioFrameProps {
  platform: 'apple' | 'google';
  /** Card kind (stamp-like kinds only draw the stamp band). */
  kind?: ProgramKind;
  design: CardDesign;
  shopName: string;
  title: string;
  reward: string;
  rule: string;
  logoUrl?: string | null;
  n: number;
  count: number;
  redeemed?: boolean;
  member: string;
  code: string;
  onSlot?: (n: number) => void;
  /** Prototype rewardEmbedded: the compact face inside the reward-moment phone (no status bar, "Stamp card" title). */
  compact?: boolean;
  /** Prototype googleViewport: the scrolling Google viewport of the card studio. Also used by the Card hub; off for the compact Today tile. */
  inStudio?: boolean;
  /** fullTicketCard: the final slot shows the stamp once it is filled. */
  finishWithStamp?: boolean;
  previewGift?: PreviewStampGift;
  /**
   * Prototype studioFrame `notices` (merchant-messaging.js huhWalletUpdates -> walletCurrent): the Wallet messages on the
   * pass, as .hp-pass-updates articles after the Google details (after the QR on Apple). Plain text; escaped here.
   */
  updates?: { kicker: string; title: string; text: string }[];
}

/**
 * Prototype studioFrame(p, {editor:true}) — desk.js, PORTED: the same markup, class names and order, with the
 * prototype's illustrative QR (studioSampleQR, "PREVIEW · NOT SCANNABLE") because every studio face is a sample.
 * The stamp band is the ported renderStampArt (src/shared/proto-card.ts); the Wallet hero is still the card scene.
 */
export function studioFrameParts(p: StudioFrameProps): { cls: string; device: 'apple' | 'android'; style: Record<string, string>; inner: string } {
  const apple = p.platform === 'apple', n = Math.max(0, Math.min(p.count, p.n));
  const remain = p.count - n, ready = remain === 0 && !p.redeemed;
  const pd = protoDesign(p.design);
  const artFull = renderStampArt({ design: p.design, n, count: p.count, shopName: p.shopName, logoUrl: p.logoUrl, redeemed: p.redeemed, finishWithStamp: p.finishWithStamp, previewGift: p.previewGift }, { interactive: !!p.onSlot });
  const art = p.compact ? artFull : previewVector(artFull);
  const logo = safeImageUrl(p.logoUrl);
  const logoHTML = logo ? `<img alt="" src="${esc(logo)}">` : `<span aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">${PROTO_SYMBOLS[p.design.symbol] ?? PROTO_SYMBOLS.custom}</svg></span>`;
  const nLabel = `${n} of ${p.count} stamps`;
  const code = esc(p.code);
  const qrLabel = 'Illustrative QR, not scannable', qrNote = 'PREVIEW · NOT SCANNABLE';
  const qr = `<div class="studio-scan" aria-label="${qrLabel}"><div class="studio-scan-paper">${studioSampleQR}${apple ? `<span>${code}</span>` : ''}</div>${!apple ? `<span>${code}</span>` : ''}<small>${qrNote}</small></div>`;
  const badge = `<div class="studio-logo">${logoHTML}</div>`;
  const score = `<div class="studio-balance"><span>Stamps</span><b class="studio-score" aria-label="${nLabel}">${n}<span> / ${p.count}</span></b></div>`;
  const member = esc(p.member), remaining = p.redeemed ? 'Redeemed' : ready ? 'Reward ready' : `${remain} to go`;
  const reward = `<div class="studio-reward" data-ready="${ready}"><span>Reward</span><strong>${esc(p.reward)}</strong></div>`;
  const data = (title: string, value: string) => `<div><dt>${title}</dt><dd>${value}</dd></div>`;
  const giftInfo = p.previewGift ? data('Halfway gift', `${esc(p.previewGift.text)} · Stamp ${p.previewGift.at}`) : '';
  const details = `<dl class="wallet-google-fields">${data('Member name', member)}${data('Member ID', code)}<div><dt>Reward</dt><dd>${reward.replace('<span>Reward</span>', '')}</dd></div>${data('To go', remaining)}${giftInfo}</dl>`;
  const custom = pd.mode !== 'legacy';
  const style: Record<string, string> = { '--merchant-ink': pd.fill, ...(custom ? { '--wallet-base': pd.base, '--wallet-text': cardTextInk(pd.base) } : {}) };
  const notices = p.updates?.length ? `<div class="hp-pass-updates" aria-label="Current updates">${p.updates.map((u) => `<article><small>${esc(u.kicker)}</small><strong>${esc(u.title)}</strong><p>${esc(u.text)}</p></article>`).join('')}</div>` : '';
  const title = `<strong>${esc(p.shopName)}</strong>`;
  const label = `${esc(p.shopName)} loyalty card`;
  if (apple) return { cls: 'studio-phone studio-wallet-preview wallet-apple', device: 'apple', style, inner: `<article class="studio-pass" aria-label="${label}"><div class="studio-pass-head">${badge}${title}${score}</div>${art}<div class="wallet-apple-fields">${reward}<div><span>To go</span><b>${remaining}</b></div><div><span>Member</span><b>${member}</b></div></div>${p.previewGift ? `<p class="hp-halfway-pass-note">Halfway gift · ${esc(p.previewGift.text)} · stamp ${p.previewGift.at}</p>` : ''}${qr}${notices}</article>` };
  const inStudio = !!p.inStudio;
  const displayQr = inStudio ? `<div class="studio-scan wallet-google-code" aria-label="${qrLabel}"><div class="studio-scan-paper">${studioSampleQR}</div><span>${code}</span></div>` : qr;
  const info = inStudio ? `<details class="wallet-google-how"><summary data-hp-id="card.preview.how">How it works</summary><p>${esc(p.rule)}</p></details>` : '';
  const compact = !!p.compact;
  const chrome = compact ? '' : '<div class="studio-status" aria-hidden="true"><span>9:41</span><i></i><span>◢ ▰ ▮</span></div><div class="wallet-google-nav" aria-hidden="true"><span>←</span><span>☆</span></div>';
  const face = `${chrome}<article class="studio-pass" aria-label="${label}"><div class="studio-pass-head">${badge}${title}<p>${compact ? 'Stamp card' : esc(p.title)}</p></div>${displayQr}${score}${art}${details}${notices}${info}</article>`;
  return { cls: `studio-phone studio-wallet-preview wallet-google${inStudio ? ' wallet-google-editor' : ''}`, device: 'android', style, inner: inStudio ? `<div class="wallet-google-viewport" role="region" aria-label="Google Wallet preview, scroll for card details" tabindex="0" data-hp-id="card.preview.viewport">${face}</div>` : face };
}

/** React host for the ported frame: the studio phone element itself (no wrapper, so the prototype's child selectors hold); taps on a slot preview that balance. */
export function StudioFrame(p: StudioFrameProps) {
  const f = studioFrameParts(p);
  const onSlot = p.onSlot;
  const pick = (e: { target: EventTarget | null; preventDefault(): void }) => {
    const g = (e.target as Element | null)?.closest?.('[data-studio-slot]');
    if (!g || !onSlot) return;
    e.preventDefault();
    onSlot(Number(g.getAttribute('data-studio-slot')));
  };
  return (
    <div
      className={f.cls} data-device={f.device} style={f.style as CSSProperties}
      onClick={onSlot ? pick : undefined}
      onKeyDown={onSlot ? (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') pick(e); } : undefined}
      // nosemgrep: react-dangerouslysetinnerhtml -- reviewed: studioFrameParts() escapes every shop value (esc), passes every URL through safeImageUrl (https: or same-site only) and builds the rest from constants; proven by tests/unit/proto-markup-xss.test.ts
      dangerouslySetInnerHTML={{ __html: f.inner }}
    />
  );
}

/** The chosen stamp face (prototype studioStampShowcase): symbol, name initials or the shop's logo. */
export function stampFace(design: CardDesign, shopName: string, logoUrl?: string | null) {
  const s = design.stampStyle;
  const face: 'symbol' | 'initials' | 'logo' = s === 'logo' ? (logoUrl ? 'logo' : 'initials') : s === 'seal' ? 'initials' : 'symbol';
  const html = face === 'logo' ? <img src={logoUrl!} alt="" /> : face === 'initials' ? <span>{cardInitials(shopName)}</span> : <Glyph24 s={design.symbol} />;
  const title = s === 'seal' ? 'Name initials' : s === 'logo' ? 'Shop logo' : SYMBOL_LABEL[design.symbol];
  const mode = s === 'seal' ? 'Pressed name seal' : s === 'logo' ? (logoUrl ? 'Your uploaded mark' : 'Add a logo to see it here') : 'Embossed symbol';
  const index = STAMP_SYMBOLS.indexOf(design.symbol);
  const more = s !== 'symbol' ? '' : `${String(index + 1).padStart(2, '0')} / ${String(STAMP_SYMBOLS.length).padStart(2, '0')}`;
  return { face, html, title, mode, more, symbol: protoMark(design.symbol) };
}

const EDGE_LABELS: Record<StampEdge, string> = { round: 'Round', scalloped: 'Scalloped', rosette: 'Rosette' };
function StampEdgeArt({ edge, colour }: { edge: StampEdge; colour: string }) {
  const shape = stampEdgePath(edge, 21);
  const ink = protoInk(colour);
  return <svg viewBox="-23 -23 46 46" width="46" height="46" aria-hidden="true">
    {shape ? <path d={shape} fill={colour} stroke={ink} strokeOpacity=".65" strokeLinejoin="round" />
      : <circle r="21" fill={colour} stroke={ink} strokeOpacity=".65" />}
    <circle r="15.3" fill="none" stroke={ink} strokeOpacity=".62" />
  </svg>;
}
function StampEdgeMark({ edge, colour, children }: { edge: StampEdge; colour: string; children: ReactNode }) {
  return <span className="hp-stamp-edge-mark" data-stamp-edge-art={edge} style={{ color: protoInk(colour) }} aria-hidden="true">
    <StampEdgeArt edge={edge} colour={colour} />
    <span>{children}</span>
  </span>;
}

/** The ceramic medal used on the Stamp tile (prototype studio-ceramic-medal). */
export function CeramicMedal({ design, shopName, logoUrl }: { design: CardDesign; shopName: string; logoUrl?: string | null }) {
  const x = stampFace(design, shopName, logoUrl);
  if (design.stampEdge && design.stampEdge !== 'round') {
    return <span className="hp-stamp-tile-edge" data-stamp-face={x.face} data-stamp-symbol={x.symbol} aria-hidden="true">
      <StampEdgeMark edge={design.stampEdge} colour={design.stampColor}>{x.html}</StampEdgeMark>
    </span>;
  }
  if (x.face === 'symbol' && design.symbol === 'cup') return <img className="studio-tile-ceramic" src="/brand/proto/studio-coffee-ceramic.webp" alt="" aria-hidden="true" data-stamp-face="symbol" data-stamp-symbol="cafe" />;
  return (
    <span className="studio-tile-stamp studio-ceramic-medal" aria-hidden="true" data-stamp-face={x.face} data-stamp-symbol={x.symbol}>
      <span className="studio-ceramic-face">{x.face === 'symbol' && <span className="studio-ceramic-impression">{x.html}</span>}{x.html}</span>
    </span>
  );
}

/** Embossed stamp stage with tilt light and the symbol rail (prototype studioStampFields + studioUpdateStampStage). */
export function StampStage({ design, shopName, logoUrl, onSymbol, onStyle, onEdge, logoTools, businessSymbol }: { design: CardDesign; shopName: string; logoUrl?: string | null; onSymbol: (s: StampSymbol) => void; onStyle: (s: CardDesign['stampStyle']) => void; onEdge: (e: StampEdge) => void; logoTools?: ReactNode; businessSymbol: StampSymbol }) {
  const x = stampFace(design, shopName, logoUrl);
  const edge = design.stampEdge ?? 'round';
  const stage = useRef<HTMLDivElement>(null);
  const relief = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const el = relief.current;
    if (!el?.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const a of el.getAnimations()) a.cancel();
    el.animate([{ opacity: 0.55, transform: 'rotateY(-27deg) scale(.93)' }, { opacity: 1, transform: 'rotateY(0deg) scale(1)' }], { duration: 280, easing: 'cubic-bezier(.15,.75,.22,1)' });
  }, [x.title, x.face, design.stampColor]);
  useEffect(() => {
    const r = rail.current, b = r?.querySelector<HTMLElement>(`[data-studio-symbol="${design.symbol}"]`);
    if (!r || !b) return;
    const rr = r.getBoundingClientRect(), bb = b.getBoundingClientRect();
    r.scrollTo({ left: r.scrollLeft + bb.left - rr.left - (rr.width - bb.width) / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }, [design.symbol, design.stampStyle]);
  const tilt = (e: React.PointerEvent) => {
    const el = stage.current;
    if (!el || e.pointerType !== 'mouse' || !matchMedia('(hover: hover) and (pointer: fine)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const r = el.getBoundingClientRect(), px = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), py = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    el.style.setProperty('--seal-ry', `${((px - 0.5) * 16).toFixed(2)}deg`);
    el.style.setProperty('--seal-rx', `${((0.5 - py) * 12).toFixed(2)}deg`);
    el.style.setProperty('--seal-x', `${(px * 100).toFixed(1)}%`);
    el.style.setProperty('--seal-y', `${(py * 100).toFixed(1)}%`);
  };
  const untilt = () => { for (const k of ['--seal-ry', '--seal-rx', '--seal-x', '--seal-y']) stage.current?.style.removeProperty(k); };
  const stepBy = (k: number) => onSymbol(STAMP_SYMBOLS[(STAMP_SYMBOLS.indexOf(design.symbol) + k + STAMP_SYMBOLS.length) % STAMP_SYMBOLS.length]!);
  const railKey = (e: KeyboardEvent) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const next = e.key === 'Home' ? STAMP_SYMBOLS[0] : e.key === 'End' ? STAMP_SYMBOLS[STAMP_SYMBOLS.length - 1] : STAMP_SYMBOLS[(STAMP_SYMBOLS.indexOf(design.symbol) + (e.key === 'ArrowRight' ? 1 : -1) + STAMP_SYMBOLS.length) % STAMP_SYMBOLS.length];
    onSymbol(next!);
    requestAnimationFrame(() => rail.current?.querySelector<HTMLElement>(`[data-studio-symbol="${next}"]`)?.focus({ preventScroll: true }));
  };
  return (
    <div className="hp-desk studio-editorial-page hp-stamp-editor">
      <div className="studio-mode-switch" role="radiogroup" aria-label="Stamp style" onKeyDown={(e) => {
        const styles = ['symbol', 'seal', 'logo'] as const;
        const key = e.key;
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(key)) return;
        e.preventDefault();
        const index = styles.indexOf(design.stampStyle);
        const next = styles[key === 'Home' ? 0 : key === 'End' ? 2 : (index + (key === 'ArrowRight' || key === 'ArrowDown' ? 1 : 2)) % styles.length]!;
        e.currentTarget.querySelector<HTMLButtonElement>(`[data-studio-badge=${next}]`)?.focus();
        onStyle(next);
      }}>
        {([['symbol', 'Symbol'], ['seal', 'Name initials'], ['logo', 'Shop logo']] as const).map(([k, t]) => (
          <button key={k} type="button" role="radio" data-studio-badge={k} aria-checked={design.stampStyle === k} tabIndex={design.stampStyle === k ? 0 : -1} onClick={() => onStyle(k)}>{t}</button>
        ))}
      </div>
      <div id="studio-stamp-stage" data-testid="stamp-stage" data-stamp-edge={edge} ref={stage} className="studio-stamp-stage" data-stamp-face={x.face} data-stamp-symbol={x.symbol} data-logo-pending={design.stampStyle === 'logo' && !logoUrl ? 'true' : undefined} style={{ ['--press-colour' as string]: design.stampColor }} onPointerMove={tilt} onPointerLeave={untilt}>
        <span className="studio-press-kicker">STAMP PREVIEW</span>
        <div className="studio-press-light" aria-hidden="true" />
        <div className="studio-press-angle" aria-hidden="true">
          {edge === 'round' ? <div className="studio-press-seal"><div className="studio-press-relief" ref={relief}>{x.html}</div></div>
            : <StampEdgeMark edge={edge} colour={design.stampColor}>{x.html}</StampEdgeMark>}
        </div>
        <div className="studio-press-caption"><div><strong id="studio-press-label" aria-live="polite">{x.title}</strong><small id="studio-press-mode">{x.mode}</small></div><span id="studio-press-index">{x.more}</span></div>
      </div>
      <div className="k-field">
        <span id="studio-edge-label">Stamp edge</span>
        <div className="studio-mode-switch hp-stamp-edge-options" role="group" aria-labelledby="studio-edge-label">
          {STAMP_EDGES.map((variant) => <button key={variant} type="button" aria-pressed={edge === variant} onClick={() => onEdge(variant)}>
            <StampEdgeArt edge={variant} colour={design.stampColor} />{EDGE_LABELS[variant]}
          </button>)}
        </div>
      </div>
      <div className="studio-symbol-controls" hidden={design.stampStyle !== 'symbol'}>
        <div className="studio-template-heading">
          <span>Stamp templates</span>
          <div>
            <button type="button" data-studio-stamp-step="-1" aria-label="Previous stamp template" onClick={() => stepBy(-1)}>‹</button>
            <button type="button" data-studio-stamp-step="1" aria-label="Next stamp template" onClick={() => stepBy(1)}>›</button>
          </div>
        </div>
        <div id="studio-symbol-grid" ref={rail} className="studio-symbol-grid studio-symbol-rail" role="group" aria-label="Stamp symbols" onKeyDown={railKey}>
          {STAMP_SYMBOLS.map((s) => (
            <button key={s} type="button" data-studio-symbol={s} aria-pressed={design.symbol === s} tabIndex={design.symbol === s ? 0 : -1} onClick={() => onSymbol(s)}>
              <i aria-hidden="true"><Glyph24 s={s} /></i><span>{SYMBOL_LABEL[s]}</span>
            </button>
          ))}
        </div>
        <div className="hp-stamp-rail-footer">
          <small>Swipe or use the arrow keys to browse.</small>
          <button type="button" className="k-link" onClick={() => onSymbol(businessSymbol)}>Match business type</button>
        </div>
      </div>
      {logoTools}
    </div>
  );
}

/** Bento tile summaries (prototype studioBentoSummaries) for the parts this kind of card has. */
export function bentoSummary(part: string, d: {
  kind: ProgramKind; design: CardDesign; shopName: string; logoUrl?: string | null; count: number; value: string;
  allowance?: { period: 'week' | 'month'; name: string };
}): ReactNode {
  const { design } = d;
  // Prototype studioBentoSummaries (desk.js): the original artwork keeps its navy card; patterns use the card colour.
  const pd = protoDesign(design);
  const origin = pd.mode === 'legacy';
  const stamp = pd.fill, ink = pd.same ? stamp : pd.line;
  const base = origin ? ORIGINAL_ART.bg : pd.base;
  switch (part) {
    case 'kind':
      return <div className="hp-kind-tile-summary"><strong>{d.value}</strong><CardKindIcon kind={d.kind} /></div>;
    case 'visits':
      return d.allowance ? (
        <div className="hp-allowance-summary">
          <div className="hp-allowance-line"><strong>{d.count}</strong><span className="hp-allowance-caption">a {d.allowance.period}</span></div>
          <span className="hp-allowance-name">{d.allowance.name || 'Unnamed plan'}</span>
        </div>
      ) : <strong>{d.value}</strong>;
    case 'stamps':
    case 'pack':
      return <><strong>{d.count}</strong><span className="studio-tile-pips" aria-hidden="true">{Array.from({ length: d.count }, (_, i) => <i key={i} />)}</span></>;
    case 'gift':
      return <><strong>{d.value}</strong><span className="studio-tile-gift" aria-hidden="true"><Glyph24 s="gift" width={1.25} /></span></>;
    case 'colours':
      return <span className="studio-tile-swatches" aria-hidden="true"><i style={{ background: base }} /><i style={{ background: stamp }} /><i style={{ background: ink }} /></span>;
    case 'background':
      return (
        <>
          {design.background === 'photo'
            ? <img className="studio-tile-photo" alt="" src={photoUrl(design.photo)} />
            : <svg className="studio-tile-art" viewBox="0 0 480 185" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><g
                fill="none" stroke={origin ? '#9b95ab' : ink} color={ink} opacity=".65" strokeWidth="2.4"
                // nosemgrep: react-dangerouslysetinnerhtml -- reviewed: cardPatternPaths() builds markup only from constants (src/shared/proto-card.ts)
                dangerouslySetInnerHTML={{ __html: cardPatternPaths(origin ? 'rings' : pd.mode) }} /></svg>}
          <strong>{design.background === 'photo' ? PHOTO_LABELS[design.photo] : PATTERN_LABELS[design.pattern]}</strong>
        </>
      );
    case 'stamp':
      return <CeramicMedal design={design} shopName={d.shopName} logoUrl={d.logoUrl} />;
    case 'name':
      return <><strong>{d.shopName}</strong><span className="studio-tile-logo" aria-hidden="true">{d.logoUrl ? <img alt="" src={d.logoUrl} /> : <Glyph24 s={design.symbol} width={1.25} />}</span></>;
    default:
      return <strong>{d.value}</strong>;
  }
}
/** Our part ids -> the prototype tile keys proto.css styles. */
export const TILE_KEY: Record<string, string> = { kind: 'kind', stamps: 'count', pack: 'count', visits: 'count', reward: 'reward', prizes: 'reward', offer: 'reward', rewards: 'reward', levels: 'reward', topups: 'reward', gift: 'gift', bonus: 'gift', days: 'gift', price: 'gift', earn: 'gift', colours: 'colours', background: 'background', stamp: 'stamp', name: 'identity', print: 'gift' };
