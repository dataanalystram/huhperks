/**
 * Live pass previews (Apple Wallet layout / Google Wallet layout) for all 8 kinds.
 * Stamp symbols and background line art are ported from the prototype (app.js stampSymbols,
 * card-design.js cardPatternPaths) and redrawn as React SVG.
 */
import type { ReactNode } from 'react';
import type { ProgramKind, AnyKindConfig, ChallengeLayout } from '../../shared/schemas/programs';
import { stampsRequiredFor } from '../../shared/schemas/programs';
import type { CardDesign, StampSymbol } from '../../shared/schemas/design';
import { inkOn, patternById, photoHeroPath, photoUrl } from '../../shared/schemas/design';
import { patternSvg } from '../../shared/patterns';
import { passModel } from '../../shared/card-model';
import { renderStampArt, type PreviewStampGift } from '../../shared/proto-card';
import { useQr } from '../components/cards';
import { CardScene } from '../components/CardScene';
import { HERO_MOTION_CONFIRMED_ON_DEVICE, programTitle, rewardLine, walletBackground } from '../../shared/wallet-rules';
import { heroFile, stripFile, themeFor } from '../../worker/wallet/artwork';
import { genSpecFor, genUrl, STAMP_LIKE } from '../../worker/wallet/hero-gen';
import { heroBandOf, logoAssetOf, plainBand, plainHero, type GenSpec } from '../../shared/card-scene';
import { heroColorOf, heroPatternOf } from '../../shared/schemas/design';

export const SYMBOLS: Record<StampSymbol | 'gift' | 'wheel', ReactNode> = {
  cup: <path d="M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V8ZM17 9h2a2 2 0 1 1 0 4h-2M8 3v2m4-2v2" />,
  scissors: <><circle cx="7" cy="7" r="3.2" /><circle cx="7" cy="17" r="3.2" /><path d="M10 9l11 9M10 15l11-9" /></>,
  paw: <><ellipse cx="5" cy="9" rx="1.7" ry="2.7" /><ellipse cx="10" cy="5" rx="1.6" ry="2.5" /><ellipse cx="15" cy="6" rx="1.6" ry="2.5" /><ellipse cx="20" cy="10" rx="1.65" ry="2.6" /><path d="M5 18c0-2 4-6 7-6s7 4 7 6c0 3-3 4-7 2-4 2-7 1-7-2Z" /></>,
  heart: <path d="M12 21 3.8 13A5 5 0 0 1 12 7a5 5 0 0 1 8.2 6Z" />,
  star: <path d="M12 2l2.7 6.7L22 9l-5.7 4.5L18 21l-6-4-6 4 1.7-7.5L2 9l7.3-.3L12 2Z" />,
  leaf: <path d="M5 19C5 9 11 4 20 4c0 9-5 15-15 15Zm0 0 8-8" />,
  sparkle: <path d="M12 2c1.6 6 3.5 8 9.5 10-6 2-8 4-9.5 10C10 16 8 14 2 12c6-2 8-4 10-10Z" />,
  dumbbell: <path d="M3 7v10M6 4v16M18 4v16M21 7v10M6 12h12" />,
  croissant: <path d="M2 16c1-6 5-10 10-10s9 4 10 10l-6-3-4 4-4-4-6 3Zm6-8 2 7m6-7-2 7" />,
  drop: <path d="M12 3s7 7.5 7 12a7 7 0 0 1-14 0c0-4.5 7-12 7-12Z" />,
  flower: <path d="M12 14c-6 2-9-4-4-6-2-5 5-7 6-2 5-3 8 3 3 5 1 4-4 5-5 3Zm0 0v8m0-4c-3-3-6-2-7-1 2 3 5 4 7 1Z" />,
  bolt: <path d="M13 2 4 14h7l-1 8 10-13h-7z" />,
  bag: <path d="M5 7h14l2 14H3L5 7Zm4 2V5a3 3 0 1 1 6 0v4" />,
  cloche: <path d="M3 16h18v2H3zM5 15a7 7 0 1 1 14 0M12 6V3" />,
  car: <path d="M3 17v3m18-3v3M5 10l2-5h10l2 5M3 11h18v6H3zM6 14h2m8 0h2" />,
  gift: <path d="M4 10h16v11H4zM3 6h18v4H3zM12 6v15M12 6C7 7 5 2 8 2c2 0 4 4 4 4ZM12 6c5 1 7-4 4-4-2 0-4 4-4 4Z" />,
  tea: <path d="M5 8h13l-1.6 12H6.6L5 8Zm-1 0h15M6 4h11v4m-4 4 2-2m-5 5 2-2"/>,
  pizza: <><path d="M3 5a18 18 0 0 1 18 0l-9 16L3 5Zm2 3a14 14 0 0 1 14 0"/><circle cx="10" cy="10" r="1"/><circle cx="14" cy="12" r="1"/></>,
  icecream: <path d="M7 12a5 5 0 1 1 10 0H7Zm0 0 5 9 5-9m-9 3 4 2 4-2"/>,
  book: <path d="M12 6C9 3 6 3 3 4v15c3-1 6-1 9 2 3-3 6-3 9-2V4c-3-1-6-1-9 2Zm0 0v15"/>,
  camera: <><rect x="3" y="6" width="18" height="14" rx="2"/><circle cx="12" cy="13" r="3.1"/><path d="M8 6l1-2h6l1 2m2 3h.1"/></>,
  bike: <><circle cx="5.5" cy="16.5" r="3.8"/><circle cx="18.5" cy="16.5" r="3.8"/><path d="m5.5 16.5 4-7h5l4 7m-13 0h7l4-11h3M8 7h3"/></>,
  music: <><path d="M9 17V5l12-2v12M9 9l12-2"/><ellipse cx="6" cy="17" rx="3" ry="2.3"/><ellipse cx="18" cy="15" rx="3" ry="2.3"/></>,
  massage: <path d="M12 19c-6 0-9-3-9-8 4 0 7 2 9 5 2-3 5-5 9-5 0 5-3 8-9 8Zm0-3c-3-2-4-7 0-11 4 4 3 9 0 11Z"/>,
  wheel: <><circle cx="12" cy="12" r="9" /><path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4" /></>,
};
export const SYMBOL_LABEL: Record<StampSymbol, string> = { cup: 'Coffee cup', scissors: 'Scissors', paw: 'Paw', heart: 'Heart', star: 'Star', leaf: 'Leaf', sparkle: 'Sparkle', dumbbell: 'Dumbbell', croissant: 'Croissant', drop: 'Drop', flower: 'Flower', bolt: 'Bolt', bag: 'Shopping bag', gift: 'Gift', cloche: 'Cloche', car: 'Car', tea: 'Tea & boba', pizza: 'Pizza', icecream: 'Ice cream', book: 'Open book', camera: 'Camera', bike: 'Bicycle', music: 'Music note', massage: 'Lotus' };

export function Glyph({ s, size }: { s: keyof typeof SYMBOLS; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {SYMBOLS[s]}
    </svg>
  );
}

export function CardArt({ design, tall }: { design: CardDesign; tall?: boolean }) {
  if (design.background === 'photo') {
    const pos = design.photoCrop <= 0 ? 'left center' : design.photoCrop >= 100 ? 'right center' : 'center';
    return (
      <span className="k-pass-art" aria-hidden="true">
        <img src={photoUrl(design.photo)} alt="" loading="lazy" style={{ objectPosition: pos }} />
        <i className="k-pass-tint" style={{ background: design.cardColor, opacity: design.photoShade / 100 }} />
      </span>
    );
  }
  const ink = inkOn(design.cardColor);
  const pat = patternById(design.pattern);
  const line = pat.fixed?.line ?? (design.lineSame || !design.lineColor ? design.stampColor : design.lineColor);
  return (
    <span className="k-pass-art" aria-hidden="true">
      <svg viewBox={tall ? '0 0 480 700' : '0 0 480 185'} preserveAspectRatio="xMidYMid slice">
        {pat.fixed && <rect width="480" height={tall ? 700 : 185} fill={pat.fixed.base} />}
        {/* patternSvg builds markup from constants only (src/shared/patterns.ts) */}
        <g fill="none" stroke={line} color={line} strokeWidth="1.25" opacity={design.lineOpacity / 100} dangerouslySetInnerHTML={{ __html: patternSvg(pat.generator) }} />
        {design.watermark && (
          <g transform="translate(300 40) scale(7)" fill="none" stroke={ink} strokeWidth="1.2" opacity="0.07">
            {SYMBOLS[design.symbol]}
          </g>
        )}
      </svg>
    </span>
  );
}

export function Seal({ design, shopName, logoUrl, size }: { design: CardDesign; shopName: string; logoUrl?: string | null; size?: number }) {
  const st = { width: size, height: size };
  // The shop's logo fills the header seal whenever there is one (FV parity); stamps carry it only with "Your logo".
  if (logoUrl) return <span className="k-seal k-seal--logo" style={st}><img src={logoUrl} alt="" /></span>;
  if (design.stampStyle === 'seal') return <span className="k-seal" style={{ ...st, fontWeight: 900, fontSize: size ? size * 0.42 : 14 }}>{(shopName.trim()[0] ?? 'H').toUpperCase()}</span>;
  return <span className="k-seal" style={st}><Glyph s={design.symbol} /></span>;
}

function StampFace({ design, shopName, logoUrl }: { design: CardDesign; shopName: string; logoUrl?: string | null }) {
  if (design.stampStyle === 'logo' && logoUrl) return <img src={logoUrl} alt="" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} />;
  if (design.stampStyle === 'seal') return <span style={{ fontWeight: 900 }}>{(shopName.trim()[0] ?? 'H').toUpperCase()}</span>;
  return <Glyph s={design.symbol} />;
}

function Slots({ m, design, shopName, logoUrl }: { m: NonNullable<ReturnType<typeof passModel>['slots']>; design: CardDesign; shopName: string; logoUrl?: string | null }) {
  const cols = m.total <= 5 ? m.total : m.total <= 8 ? 4 : m.total <= 10 ? 5 : 6;
  return (
    <span className="k-slots" style={{ ['--cols' as string]: cols }} role="img" aria-label={`${m.filled} of ${m.total}`}>
      {Array.from({ length: m.total }, (_, i) => {
        const n = i + 1;
        const filled = n <= m.filled;
        const last = n === m.total && m.last !== 'number';
        return (
          <span key={n} className="k-slot" data-filled={filled} data-last={last}>
            {filled ? <StampFace design={design} shopName={shopName} logoUrl={logoUrl} /> : last ? <Glyph s={m.last === 'wheel' ? 'wheel' : 'gift'} /> : n}
            {m.giftAt === n && !last && (
              <span className="k-giftdot" aria-label="Gift">
                <Glyph s="gift" />
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}

export function MiniQr({ value, size = 92 }: { value: string; size?: number }) {
  const svg = useQr(value, size);
  return <span className="k-qrbox">{svg ? <img width={size} height={size} alt="" src={`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`} /> : <span style={{ display: 'block', width: size, height: size }} />}</span>;
}

export interface PassProps {
  /** Customer web card: use the same stamp strip as the merchant's preview, not the native Wallet hero. */
  webStampCard?: boolean;
  stampGift?: PreviewStampGift;
  kind: ProgramKind;
  config: AnyKindConfig;
  design: CardDesign;
  shopName: string;
  logoUrl?: string | null;
  member?: string;
  code?: string;
  /** design-2: a design preview; the QR caption says it is a sample that cannot be scanned. */
  sample?: boolean;
  filled?: number;
  wallet?: 'apple' | 'google';
  qrValue?: string;
  hideCode?: boolean;
  /** Google Wallet layout only: the details screen under the pass (messages, Reward, Terms, links), as Google lists it. */
  details?: { terms?: string; messages?: { header: string; body: string }[]; links?: string[] };
  /** Google Wallet layout only: the consented first name shown on row 2 (hidden when absent, like the real pass). */
  firstName?: string | null;
  /** Design pass 1: draw the card picture with the shared card scene (<CardScene>, the Wallet hero model) on both faces. */
  scene?: boolean;
  /** design-2: Challenge previews: weekday of day 1 (Monday = 0) in the shop's zone. */
  startWeekday?: number;
  /** The shop's currency, for the Reward line of a per-amount stamp card (default EUR). */
  currency?: string;
}

/**
 * The Google Wallet hero for this design and balance: the SAME public PNG the server puts in object.heroImage
 * (pre-rendered theme artwork, keyed by design + balance). Designs without a theme get no stamp picture on the pass,
 * so the preview shows none either. The animated GIF is only used once it has been confirmed on a device
 * (HERO_MOTION_CONFIRMED_ON_DEVICE), and never with prefers-reduced-motion.
 */
export function walletHero(kind: ProgramKind, design: CardDesign, total: number | null, filled: number | null, who: HeroWho = {}): { png: string; gif: string | null; alt: string } | null {
  const r = heroRoute(kind, design, total, filled, who);
  if (!r) return null;
  if (r.photo) return { png: r.photo, gif: null, alt: '' };
  if (r.spec) return { png: genUrl('', r.spec), gif: null, alt: r.spec.mode === 's' ? `${r.spec.filled} of ${r.spec.total} stamps` : '' };
  const theme = r.theme!, f = Math.max(0, Math.min(filled!, total!));
  const motion = HERO_MOTION_CONFIRMED_ON_DEVICE && heroFile(theme, f, true) !== stripFile(f);
  return { png: `${theme.path}/${stripFile(f)}`, gif: motion ? `${theme.path}/${heroFile(theme, f, true)}` : null, alt: `${f} of ${total} ${theme.unit}` };
}

/** Who the card belongs to, for the stamp face: the shop name (initials) and its logo URL (/media/<asset>). */
export interface HeroWho { shopName?: string; logoUrl?: string | null; challenge?: { layout: ChallengeLayout; startWeekday: number; closedWeekdays: readonly number[] }; gift?: { on?: boolean; atStamp?: number | null; text?: string } | null }
/** design-2: a Challenge card draws its days (mode 'c') when the day layout is known, even on a photo background. */
const drawsDays = (kind: ProgramKind, who: HeroWho) => kind === 'challenge' && !!who.challenge;

/**
 * Which picture the pass carries for this design + balance, the same decision google.ts makes: a photo banner
 * (photo backgrounds; the server keeps it for non-stamp kinds), a pre-rendered theme (plain symbol stamps only), or the
 * generated scene (src/shared/card-scene.ts) that <CardScene> draws on screen.
 */
export function heroRoute(kind: ProgramKind, design: CardDesign, total: number | null, filled: number | null, who: HeroWho = {}): { photo?: string; theme?: NonNullable<ReturnType<typeof themeFor>>; spec?: GenSpec } | null {
  const photo = design.background === 'photo';
  // Photo cards: non-stamp kinds show the class photo banner; stamp kinds carry the stamps hero in the photo's tone.
  if (photo && !STAMP_LIKE.has(kind) && !drawsDays(kind, who)) return { photo: photoHeroPath(design.photo) };
  if (total == null || filled == null) return null;
  const face = { stampStyle: design.stampStyle, watermark: design.watermark, shopName: who.shopName, logoAsset: logoAssetOf(who.logoUrl), ...(drawsDays(kind, who) ? { challenge: who.challenge } : {}) };
  // roadmap3: the same band the Worker builds (programs.ts walletDesignFields): edge, halfway gift, Original artwork, photo
  const band = heroBandOf(design, STAMP_LIKE.has(kind) ? who.gift ?? null : null, total);
  // stamp-like cards always draw the v5 band (google.ts heroTheme): the theme art keeps the older 4/6-column grid
  const theme = plainHero(face) && plainBand(band) && !STAMP_LIKE.has(kind) && kind !== 'challenge' ? themeFor({ kind, symbol: design.symbol, cardColor: design.cardColor, stampColor: design.stampColor }, total) : null;
  if (theme) return { theme };
  {
    // Same generated picture the server puts on the pass (google.ts genHero): /brand/wallet/gen/v2|v3/…
    const hp = photo ? null : heroPatternOf(design);
    const spec = genSpecFor({ kind, cardColor: heroColorOf(design), stampColor: design.stampColor, symbol: design.symbol, ...(hp ? { pattern: hp.generator, lineColor: hp.line, lineOpacity: hp.opacity } : {}), ...face, band }, total, filled);
    return spec ? { spec } : null;
  }
}

function GoogleWalletPass(p: PassProps & { m: ReturnType<typeof passModel>; code: string }) {
  const { m } = p;
  const bg = walletBackground(p.design.cardColor);
  const ink = inkOn(bg);
  const stampKind = p.kind === 'stamps' || p.kind === 'spin';
  const cfg = p.config as { stamps?: number; reward?: string; line?: string };
  const total = stampKind ? m.slots?.total ?? null : null;
  const filled = stampKind ? m.slots?.filled ?? null : null;
  const ready = stampKind && total != null && filled != null && filled >= total ? 1 : 0;
  const title = programTitle({ rewardText: cfg.reward ?? m.fields[0]?.value ?? '', stampsRequired: total ?? cfg.stamps ?? stampsRequiredFor(p.kind, p.config), shopName: p.shopName, wallet: { cardName: p.design.cardName ?? null, kind: p.kind, ...(m.days ? { challenge: { days: m.days.total } } : {}) } });
  const days = m.days ?? null;
  const hero = days ? walletHero(p.kind, p.design, days.total, days.done, { shopName: p.shopName, logoUrl: p.logoUrl, challenge: days }) : walletHero(p.kind, p.design, total, filled, { shopName: p.shopName, logoUrl: p.logoUrl });
  const d = p.details;
  return (
    <figure className="k-gphone" aria-label={`${title} in Google Wallet, ${m.headLabel}: ${m.headValue}${ready ? ', reward ready' : ''}`} style={{ margin: 0 }}>
      <span className="k-gscreen" style={{ display: 'block', background: bg, color: ink }}>
        <span className="k-gstatus"><span>9:30</span><span aria-hidden="true">▾ ▮</span></span>
        <span className="k-gtop" aria-hidden="true"><span>←</span><span>☆</span></span>
        <span className="k-gw" style={{ ['--gw-bg' as string]: bg, ['--gw-ink' as string]: ink }}>
          <span className="k-gw-logo">
            {p.logoUrl ? <img src={p.logoUrl} alt="" /> : <Glyph s={p.design.symbol} />}
          </span>
          <span className="k-gw-issuer">{p.shopName}</span>
          <span className="k-gw-title">{title}</span>
          {!p.hideCode && (
            <span className="k-gw-code">
              <MiniQr value={p.qrValue ?? `HUHPERKS-PREVIEW-${p.code}`} size={104} />
              <span>{p.sample ? 'Sample · not scannable' : p.code}</span>
            </span>
          )}
          <span className="k-gw-row">
            <span><small>{m.headLabel}</small><b>{m.headValue}</b></span>
            {ready > 0 && <span style={{ textAlign: 'right' }}><small>{p.kind === 'spin' ? 'Spins' : 'Rewards'}</small><b>{ready}</b></span>}
          </span>
          {p.firstName && <span className="k-gw-row"><span><b>{p.firstName}</b></span></span>}
          {p.stampGift && total != null ? (
            <span className="k-web-stamp-strip"
              // nosemgrep: react-dangerouslysetinnerhtml -- Shared artwork escapes labels and sanitizes logo URLs.
              dangerouslySetInnerHTML={{ __html: renderStampArt({ design: p.design, n: filled ?? 0, count: total, shopName: p.shopName, logoUrl: p.logoUrl, endMark: p.kind === 'spin' ? 'wheel' : 'gift', previewGift: p.stampGift }) }} />
          ) : p.scene && days ? (
            <span className="k-gw-hero"><CardScene kind={p.kind} design={p.design} total={days.total} filled={days.done} shopName={p.shopName} logoUrl={p.logoUrl} challenge={days} /></span>
          ) : p.scene && stampKind && total != null ? (
            <span className="k-gw-hero"><CardScene kind={p.kind} design={p.design} total={total} filled={filled ?? undefined} shopName={p.shopName} logoUrl={p.logoUrl} /></span>
          ) : hero ? (
            <span className="k-gw-hero">
              {hero.gif ? (
                <picture>
                  <source srcSet={hero.png} media="(prefers-reduced-motion: reduce)" />
                  <img src={hero.gif} alt={hero.alt} width={1032} height={812} />
                </picture>
              ) : (
                <img src={hero.png} alt={hero.alt} width={1032} height={812} />
              )}
            </span>
          ) : (
            m.block && (
              <span className="k-pass-block" role="img" aria-label={m.alt}>
                <small>{m.block.eyebrow}</small>
                <b>{m.block.big}</b>
                <span>{m.block.sub}</span>
              </span>
            )
          )}
        </span>
        {d && (
          <span className="k-gw-details" aria-label="Pass details">
            {(d.messages ?? []).map((x, i) => (
              <span key={i} className="k-gw-tile"><b>{x.header}</b><span>{x.body}</span></span>
            ))}
            {stampKind && <span className="k-gw-tile"><b>{p.kind === 'spin' ? 'Prizes' : 'Reward'}</b><span>{rewardLine({ kind: p.kind, rewardText: (p.kind === 'spin' ? cfg.line : cfg.reward) ?? cfg.reward ?? '', stampsRequired: total ?? cfg.stamps ?? 0, earn: (p.config as { earn?: { model: 'per_visit' | 'per_item' | 'per_amount'; amountPerStampCents: number } }).earn ?? null, currency: p.currency ?? null })}</span></span>}
            {d.terms && <span className="k-gw-tile"><b>Terms</b><span>{d.terms}</span></span>}
            {(d.links ?? []).map((l) => <span key={l} className="k-gw-tile k-gw-link">{l}</span>)}
          </span>
        )}
      </span>
    </figure>
  );
}

export function Pass(p: PassProps) {
  const member = p.member ?? 'Lena M.';
  const code = p.code ?? 'Q7K2ZD';
  const m = passModel(p.kind, p.config, { shopName: p.shopName, member, filled: p.filled, startWeekday: p.startWeekday });
  const webStampCard = p.webStampCard && p.kind === 'stamps' && p.wallet !== 'google';
  const passFields = webStampCard ? m.fields.filter((f) => f.label !== 'Gift on the way') : m.fields;
  const style = { ['--pass-bg' as string]: p.design.cardColor, ['--pass-ink' as string]: inkOn(p.design.cardColor), ['--pass-stamp' as string]: p.design.stampColor, ['--pass-stamp-ink' as string]: inkOn(p.design.stampColor) };
  const body = (
    <>
      {m.slots && (
        <span className="k-pass-strip">
          {webStampCard || p.stampGift ? (
            <span className="k-web-stamp-strip"
              // nosemgrep: react-dangerouslysetinnerhtml -- Shared stamp artwork escapes all shop names and sanitizes logo URLs.
              dangerouslySetInnerHTML={{ __html: renderStampArt({ design: p.design, n: m.slots.filled, count: m.slots.total, shopName: p.shopName, logoUrl: p.logoUrl, endMark: p.kind === 'spin' ? 'wheel' : 'gift', previewGift: p.stampGift }) }} />
          ) : p.scene ? (
            <CardScene className="k-pass-scene" kind={p.kind} design={p.design} total={m.slots.total} filled={m.slots.filled} shopName={p.shopName} logoUrl={p.logoUrl} />
          ) : (
            <Slots m={m.slots} design={p.design} shopName={p.shopName} logoUrl={p.logoUrl} />
          )}
        </span>
      )}
      {m.days && (
        <span className="k-pass-strip">
          <CardScene className="k-pass-scene" kind={p.kind} design={p.design} total={m.days.total} filled={m.days.done} shopName={p.shopName} logoUrl={p.logoUrl} challenge={m.days} />
        </span>
      )}
      {m.block && !m.days && (
        <span className="k-pass-block" role="img" aria-label={m.alt}>
          <small>{m.block.eyebrow}</small>
          <b>{m.block.big}</b>
          <span>{m.block.sub}</span>
          {m.block.progress != null && (
            <span className="k-bar">
              <i style={{ width: `${Math.round(Math.max(0.06, Math.min(1, m.block.progress)) * 100)}%` }} />
            </span>
          )}
        </span>
      )}
    </>
  );
  if (p.wallet === 'google') return <GoogleWalletPass {...p} m={m} code={code} />;
  return (
    <figure className={`k-pass${passFields.length > 3 ? ' k-pass--four' : ''}${webStampCard ? ' k-pass--web-stamps' : ''}`} style={{ ...style, margin: 0 }} aria-label={`${m.passName}${webStampCard ? '' : ' in Apple Wallet'}, ${m.headLabel}: ${m.headValue}`}>
      {!webStampCard && <CardArt design={p.design} tall />}
      <span className="k-pass-head">
        <Seal design={p.design} shopName={p.shopName} logoUrl={p.logoUrl} />
        <strong>{p.shopName}</strong>
        <span className="k-pass-kv">
          <small>{m.headLabel}</small>
          <b>{m.headValue}</b>
        </span>
      </span>
      {body}
      <span className="k-pass-fields">
        {passFields.map((f) => (
          <span key={f.label} style={{ minWidth: 0 }}>
            <small>{f.label}</small>
            <b title={f.value}>{f.value}</b>
          </span>
        ))}
      </span>
      {!p.hideCode && (
        <span className="k-pass-code">
          <MiniQr value={p.qrValue ?? `HUHPERKS-PREVIEW-${code}`} size={webStampCard ? 132 : undefined} />
          <span>{code}</span>
        </span>
      )}
    </figure>
  );
}

/** Prize wheel SVG (spin kind): segments sized by chance. */
export function PrizeWheel({ prizes, chances, colour, spin }: { prizes: string[]; chances: number[]; colour: string; spin?: number }) {
  let a0 = -90;
  const total = chances.reduce((a, b) => a + b, 0) || 1;
  const segs = prizes.map((p, i) => {
    const sweep = (chances[i]! / total) * 360;
    const a1 = a0 + sweep;
    const r = (d: number) => (d * Math.PI) / 180;
    const large = sweep > 180 ? 1 : 0;
    const d = `M100 100 L${100 + 92 * Math.cos(r(a0))} ${100 + 92 * Math.sin(r(a0))} A92 92 0 ${large} 1 ${100 + 92 * Math.cos(r(a1))} ${100 + 92 * Math.sin(r(a1))} Z`;
    const mid = r(a0 + sweep / 2);
    const out = { d, i, tx: 100 + 56 * Math.cos(mid), ty: 100 + 56 * Math.sin(mid), label: p };
    a0 = a1;
    return out;
  });
  return (
    <svg viewBox="0 0 200 200" width="100%" style={{ maxWidth: 260, transition: 'transform 3s cubic-bezier(.16,1,.3,1)', transform: `rotate(${spin ?? 0}deg)` }} role="img" aria-label={`Prize wheel: ${prizes.map((p, i) => `${p}, ${chances[i]}%`).join('; ')}`}>
      {segs.map((s) => (
        <g key={s.i}>
          <path d={s.d} fill={s.i % 2 ? '#111' : colour} stroke="#fff" strokeWidth="2" />
          <text x={s.tx} y={s.ty} fill={s.i % 2 ? '#fff' : inkOn(colour)} fontSize="8" fontWeight="800" textAnchor="middle" dominantBaseline="middle">
            {s.label.length > 14 ? `${s.label.slice(0, 13)}…` : s.label}
          </text>
        </g>
      ))}
      <circle cx="100" cy="100" r="14" fill="#fff" stroke="#111" strokeWidth="3" />
    </svg>
  );
}
