/**
 * Ram's card studio (chatgpt/dist desk.js on origin/main 91fe8c2: renderStampArt, studioFrame, studioBentoSummaries,
 * studioStampShowcase / studio-stamp-stage), redrawn in React with the prototype's own markup and class names so
 * desk/proto.css (scoped under .hp-desk) draws it. Every value comes from the shop's saved card or the open draft.
 *
 * The Google face shows the SAME hero picture the server puts on the real pass (walletHero: pre-rendered theme or the
 * generated /brand/wallet/gen/v2 PNG), so what the designer shows is what Google Wallet shows. The Apple face (design
 * preview only) and the stamp strip use the prototype's renderStampArt.
 */
import { useEffect, useRef, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { inkOn, patternById, photoUrl, type CardDesign, type StampSymbol, STAMP_SYMBOLS, PHOTO_LABELS, PATTERN_LABELS } from '../../../shared/schemas/design';
import { patternSvg } from '../../../shared/patterns';
import { SYMBOLS, SYMBOL_LABEL } from '../pass';
import { useQr } from '../../components/cards';

/** Prototype cardTextInk (WCAG luminance pick), lower-case like the prototype. */
export const cardTextInk = (hex: string) => (inkOn(hex) === '#111111' ? '#08080c' : '#ffffff');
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

/** Card backdrop layers (prototype cardBackdropMarkup): base, photo + tint or line pattern, optional initials watermark. */
function Backdrop({ design, label }: { design: CardDesign; label: string }) {
  const pat = patternById(design.pattern);
  const base = design.background === 'photo' ? design.cardColor : pat.fixed?.base ?? design.cardColor;
  const tint = pat.fixed?.line ?? (design.lineSame || !design.lineColor ? design.stampColor : design.lineColor);
  const pos = design.photoCrop < 34 ? 'xMinYMin' : design.photoCrop > 66 ? 'xMaxYMax' : 'xMidYMid';
  return (
    <>
      <rect width="480" height="185" fill={base} />
      {design.background === 'photo' ? (
        <>
          <image data-artwork-photo href={photoUrl(design.photo)} width="480" height="185" preserveAspectRatio={`${pos} slice`} />
          <rect width="480" height="185" fill={design.cardColor} opacity={design.photoShade / 100} />
        </>
      ) : (
        // patternSvg builds markup from constants only (src/shared/patterns.ts), never from user input
        <g data-linework={pat.id} fill="none" stroke={tint} color={tint} strokeWidth="1.25" opacity={design.lineOpacity / 100} dangerouslySetInnerHTML={{ __html: patternSvg(pat.generator) }} />
      )}
      {design.watermark && (
        <text x="452" y="175" textAnchor="end" fontFamily="system-ui,sans-serif" fontWeight="850" fontSize="142" fill={cardTextInk(base)} opacity=".055">
          {cardInitials(label)}
        </text>
      )}
    </>
  );
}

export interface StampArtProps {
  design: CardDesign;
  label: string;
  logoUrl?: string | null;
  n: number;
  count: number;
  redeemed?: boolean;
  /** Tap a slot to preview that balance (designer only; never adds a stamp). */
  onSlot?: (n: number) => void;
}

/** Prototype renderStampArt: two rows of round slots on the card's own backdrop, the last slot is the reward. */
export function StampArt({ design, label, logoUrl, n, count, redeemed, onSlot }: StampArtProps) {
  const photo = design.background === 'photo';
  const pat = patternById(design.pattern);
  const base = photo ? '#111116' : pat.fixed?.base ?? design.cardColor;
  const ink = photo ? '#f3f5ff' : cardTextInk(base);
  const brand = design.stampColor;
  const fillInk = cardTextInk(brand);
  const cols = Math.ceil(count / 2), gap = Math.min(122, Math.floor(432 / cols)), radius = Math.min(28, Math.round(gap * 0.34));
  const interactive = !!onSlot;
  const key = (e: KeyboardEvent, i: number) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSlot?.(i);
    }
  };
  return (
    <svg className="stamp-panel" viewBox="0 0 480 185" role={interactive ? 'group' : 'img'} aria-label={`${n} of ${count} stamps${redeemed ? ', reward redeemed' : ''}`}>
      <Backdrop design={design} label={label} />
      <line x1="20" y1="167" x2="460" y2="167" stroke={ink} opacity=".22" />
      {Array.from({ length: count }, (_, i) => {
        const row = i < cols ? 0 : 1, j = row ? i - cols : i, rowCount = row ? count - cols : cols;
        const x = 240 + (j - (rowCount - 1) / 2) * gap, y = row ? 127 : 57, last = i === count - 1, on = i < n;
        const stroke = on ? brand : last ? brand : ink, opacity = on || last || photo ? 1 : 0.52;
        const custom = on && !last && design.stampStyle !== 'symbol'
          ? design.stampStyle === 'logo' && logoUrl
            ? <image x="-12" y="-12" width="24" height="24" href={logoUrl} />
            : <text x="0" y="5" textAnchor="middle" fill={fillInk} fontSize="13" fontWeight="850">{cardInitials(label)}</text>
          : null;
        const icon = custom ?? (on || last
          ? <svg x="-14" y="-14" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={on ? fillInk : ink} strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">{SYMBOLS[last ? 'gift' : design.symbol]}</svg>
          : <text x="0" y="6" textAnchor="middle" fill={ink} fillOpacity=".72" fontSize="17" fontWeight="700">{i + 1}</text>);
        const slot = i + 1;
        return (
          <g
            key={i}
            data-slot={slot}
            data-state={on ? 'filled' : last ? 'reward' : 'empty'}
            transform={`translate(${x} ${y})`}
            {...(interactive ? { role: 'button', tabIndex: 0, 'aria-label': `Preview ${slot} of ${count} stamps`, 'data-studio-slot': slot, onClick: () => onSlot!(slot), onKeyDown: (e: KeyboardEvent) => key(e, slot) } : {})}
          >
            <circle cx="0" cy="0" r={radius} fill={on ? brand : base} fillOpacity={on ? 1 : photo ? 0.78 : 0.38} stroke={stroke} strokeWidth={on ? 2 : 1.75} strokeDasharray={on ? undefined : '4 4'} opacity={opacity} />
            {on && <circle cx="0" cy="0" r={radius - 5} fill="none" stroke={fillInk} strokeOpacity=".46" />}
            {icon}
            {interactive && <circle r={radius + 8} fill="transparent" />}
          </g>
        );
      })}
    </svg>
  );
}

function StudioQr({ value, code, note }: { value: string; code: string; note?: string }) {
  const svg = useQr(value, 132);
  return (
    <div className="studio-scan wallet-google-code" aria-label={note ?? 'Preview code'}>
      <div className="studio-scan-paper">{svg ? <img alt="" width={132} height={132} src={`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`} /> : <span style={{ display: 'block', width: 132, height: 132 }} />}</div>
      <span>{code}</span>
      {note && <small>{note}</small>}
    </div>
  );
}

export interface StudioFrameProps {
  platform: 'apple' | 'google';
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
  /** Google face: the real pass hero for this design and balance (walletHero). */
  hero?: { png: string; alt: string } | null;
  onSlot?: (n: number) => void;
  /** Extra Google pass rows (messages) under the fields, as the details screen lists them. */
  notices?: ReactNode;
  /** Non-stamp kinds: a ready pass drawn by the shared pass preview instead of the stamp art. */
  body?: ReactNode;
  compact?: boolean;
}

/** Prototype studioFrame (editor:true, googleViewport:true): Apple and Google Wallet phones around the live pass. */
export function StudioFrame(p: StudioFrameProps) {
  const ready = p.n >= p.count && !p.redeemed;
  const remaining = p.redeemed ? 'Redeemed' : ready ? 'Reward ready' : `${p.count - p.n} to go`;
  const pat = patternById(p.design.pattern);
  const base = p.design.background === 'photo' ? p.design.cardColor : pat.fixed?.base ?? p.design.cardColor;
  const css = { ['--merchant-ink' as string]: p.design.stampColor, ['--wallet-base' as string]: base, ['--wallet-text' as string]: cardTextInk(base) } as CSSProperties;
  const badge = <div className="studio-logo">{p.logoUrl ? <img alt="" src={p.logoUrl} /> : <span aria-hidden="true"><Glyph24 s={p.design.symbol} width={1.6} /></span>}</div>;
  const score = <div className="studio-balance"><span>Stamps</span><b className="studio-score" aria-label={`${p.n} of ${p.count} stamps`}>{p.n}<span> / {p.count}</span></b></div>;
  const reward = <div className="studio-reward" data-ready={String(ready)}><span>Reward</span><strong>{p.reward}</strong></div>;
  const art = p.body ?? <StampArt design={p.design} label={p.shopName} logoUrl={p.logoUrl} n={p.n} count={p.count} redeemed={p.redeemed} onSlot={p.onSlot} />;
  const label = `${p.shopName} loyalty card`;
  const qrValue = `HUHPERKS-PREVIEW-${p.code}`;
  if (p.platform === 'apple') {
    return (
      <div className="studio-phone studio-wallet-preview wallet-apple" data-device="apple" style={css}>
        <article className="studio-pass" aria-label={label}>
          <div className="studio-pass-head">{badge}<strong>{p.shopName}</strong>{!p.body && score}</div>
          {art}
          {!p.body && <div className="wallet-apple-fields">{reward}<div><span>To go</span><b>{remaining}</b></div><div><span>Member</span><b>{p.member}</b></div></div>}
          <StudioQr value={qrValue} code={p.code} note="Design preview · not a real card" />
        </article>
      </div>
    );
  }
  const step = () => p.onSlot?.(p.n >= p.count ? 0 : p.n + 1);
  const hero = p.body ? null : p.hero ? (
    p.onSlot ? (
      <button type="button" className="hp-studio-hero" onClick={step} aria-label={`${p.hero.alt}. Preview the next stamp`}>
        <img src={p.hero.png} alt="" width={1032} height={812} />
      </button>
    ) : (
      <span className="hp-studio-hero"><img src={p.hero.png} alt={p.hero.alt} width={1032} height={812} /></span>
    )
  ) : art;
  const face = (
    <>
      {!p.compact && (
        <>
          <div className="studio-status" aria-hidden="true"><span>9:41</span><i /><span>◢ ▰ ▮</span></div>
          <div className="wallet-google-nav" aria-hidden="true"><span>←</span><span>☆</span></div>
        </>
      )}
      <article className="studio-pass" aria-label={label}>
        <div className="studio-pass-head">{badge}<strong>{p.shopName}</strong><p>{p.title}</p></div>
        <StudioQr value={qrValue} code={p.code} />
        {!p.body && score}
        {p.body ?? hero}
        {!p.body && (
          <dl className="wallet-google-fields">
            <div><dt>Member name</dt><dd>{p.member}</dd></div>
            <div><dt>Member ID</dt><dd>{p.code}</dd></div>
            <div><dt>Reward</dt><dd><div className="studio-reward" data-ready={String(ready)}><strong>{p.reward}</strong></div></dd></div>
            <div><dt>To go</dt><dd>{remaining}</dd></div>
          </dl>
        )}
        {p.notices}
        {!p.compact && <details className="wallet-google-how"><summary>How it works</summary><p>{p.rule}</p></details>}
      </article>
    </>
  );
  return (
    <div className="studio-phone studio-wallet-preview wallet-google wallet-google-editor" data-device="android" style={css}>
      <div className="wallet-google-viewport" role="region" aria-label="Google Wallet preview, scroll for card details" tabIndex={0}>{face}</div>
    </div>
  );
}

/** The chosen stamp face (prototype studioStampShowcase): symbol, name initials or the shop's logo. */
export function stampFace(design: CardDesign, shopName: string, logoUrl?: string | null) {
  const s = design.stampStyle;
  const face: 'symbol' | 'initials' | 'logo' = s === 'logo' ? (logoUrl ? 'logo' : 'initials') : s === 'seal' ? 'initials' : 'symbol';
  const html = face === 'logo' ? <img src={logoUrl!} alt="" /> : face === 'initials' ? <span>{cardInitials(shopName)}</span> : <Glyph24 s={design.symbol} />;
  const title = s === 'seal' ? 'Name initials' : s === 'logo' ? 'Shop logo' : SYMBOL_LABEL[design.symbol];
  const mode = s === 'seal' ? 'Pressed name seal' : s === 'logo' ? (logoUrl ? 'Your uploaded mark' : 'Initials until you add a logo') : 'Embossed symbol';
  const index = STAMP_SYMBOLS.indexOf(design.symbol);
  const more = s !== 'symbol' ? '' : `${String(index + 1).padStart(2, '0')} / ${String(STAMP_SYMBOLS.length).padStart(2, '0')}`;
  return { face, html, title, mode, more, symbol: protoMark(design.symbol) };
}

/** The ceramic medal used on the Stamp tile (prototype studio-ceramic-medal). */
export function CeramicMedal({ design, shopName, logoUrl }: { design: CardDesign; shopName: string; logoUrl?: string | null }) {
  const x = stampFace(design, shopName, logoUrl);
  if (x.face === 'symbol' && design.symbol === 'cup') return <img className="studio-tile-ceramic" src="/brand/proto/studio-coffee-ceramic.webp" alt="" aria-hidden="true" data-stamp-face="symbol" data-stamp-symbol="cafe" />;
  return (
    <span className="studio-tile-stamp studio-ceramic-medal" aria-hidden="true" data-stamp-face={x.face} data-stamp-symbol={x.symbol}>
      <span className="studio-ceramic-face">{x.face === 'symbol' && <span className="studio-ceramic-impression">{x.html}</span>}{x.html}</span>
    </span>
  );
}

/** Embossed stamp stage with tilt light and the symbol rail (prototype studioStampFields + studioUpdateStampStage). */
export function StampStage({ design, shopName, logoUrl, onSymbol, onStyle, onAddLogo }: { design: CardDesign; shopName: string; logoUrl?: string | null; onSymbol: (s: StampSymbol) => void; onStyle: (s: CardDesign['stampStyle']) => void; onAddLogo: () => void }) {
  const x = stampFace(design, shopName, logoUrl);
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
  }, [design.symbol]);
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
    <>
      <p>Try a design and see it on the Wallet preview.</p>
      <div className="studio-mode-switch" role="group" aria-label="Stamp style">
        {([['symbol', 'Symbol'], ['seal', 'Name initials'], ['logo', 'Shop logo']] as const).map(([k, t]) => (
          <button key={k} type="button" data-studio-badge={k} aria-pressed={design.stampStyle === k} onClick={() => onStyle(k)}>{t}</button>
        ))}
      </div>
      <div id="studio-stamp-stage" ref={stage} className="studio-stamp-stage" data-stamp-face={x.face} data-stamp-symbol={x.symbol} style={{ ['--press-colour' as string]: design.stampColor }} onPointerMove={tilt} onPointerLeave={untilt}>
        <span className="studio-press-kicker">STAMP PREVIEW</span>
        <div className="studio-press-light" aria-hidden="true" />
        <div className="studio-press-angle" aria-hidden="true"><div className="studio-press-seal"><div className="studio-press-relief" ref={relief}>{x.html}</div></div></div>
        <div className="studio-press-caption"><div><strong id="studio-press-label" aria-live="polite">{x.title}</strong><small id="studio-press-mode">{x.mode}</small></div><span id="studio-press-index">{x.more}</span></div>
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
        <small>Swipe the templates or use the arrow keys to browse.</small>
      </div>
      {design.stampStyle === 'logo' && !logoUrl && (
        <div id="studio-press-logo-cta" className="studio-option-info"><span>Add a logo to preview it on your stamp.</span><button type="button" className="desk-btn desk-btn-alt" onClick={onAddLogo}>Add a logo</button></div>
      )}
    </>
  );
}

/** Bento tile summaries (prototype studioBentoSummaries) for the parts this kind of card has. */
export function bentoSummary(part: string, d: { design: CardDesign; shopName: string; logoUrl?: string | null; count: number; value: string }): ReactNode {
  const { design } = d;
  const pat = patternById(design.pattern);
  const base = design.background === 'photo' ? design.cardColor : pat.fixed?.base ?? design.cardColor;
  const line = pat.fixed?.line ?? (design.lineSame || !design.lineColor ? design.stampColor : design.lineColor);
  switch (part) {
    case 'kind':
      return <><strong>{d.value}</strong><span className="studio-dash-seal" aria-hidden="true" /></>;
    case 'stamps':
    case 'pack':
      return <><strong>{d.count}</strong><span className="studio-tile-pips" aria-hidden="true">{Array.from({ length: d.count }, (_, i) => <i key={i} />)}</span></>;
    case 'gift':
      return <><strong>{d.value}</strong><span className="studio-tile-gift" aria-hidden="true"><Glyph24 s="gift" width={1.25} /></span></>;
    case 'colours':
      return <span className="studio-tile-swatches" aria-hidden="true"><i style={{ background: base }} /><i style={{ background: design.stampColor }} /><i style={{ background: line }} /></span>;
    case 'background':
      return (
        <>
          {design.background === 'photo'
            ? <img className="studio-tile-photo" alt="" src={photoUrl(design.photo)} />
            : <svg className="studio-tile-art" viewBox="0 0 480 185" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><g
                fill="none" stroke={line} color={line} opacity=".65" strokeWidth="2.4"
                // nosemgrep: react-dangerouslysetinnerhtml -- reviewed: patternSvg() builds markup only from constants in src/shared/patterns.ts (no user input)
                dangerouslySetInnerHTML={{ __html: patternSvg(pat.generator === 'none' ? 'rings' : pat.generator) }} /></svg>}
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
