/**
 * The card picture on every screen (design pass 1, P3/P4): Today, the Card tab, both designer faces, the kind picker,
 * the counter and the wizard. It draws the scene from src/shared/card-scene.ts as SVG, the same scene the Worker
 * rasterises into the Google Wallet hero (src/worker/wallet/hero-gen.ts), so the preview is the pass. Designs with a
 * pre-rendered theme or a photo banner show that exact file instead (heroRoute decides, like google.ts does).
 */
import { useEffect, useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { CardDesign } from '../../shared/schemas/design';
import type { ChallengeLayout, ProgramKind } from '../../shared/schemas/programs';
import { cardScene, hexOf, initialsStrokes, sampleFilled, type FaceDraw, type Scene, type SceneSlot, type Shape } from '../../shared/card-scene';
import { patternSvg } from '../../shared/patterns';
import { PROTO_SYMBOLS, wavePath } from '../../shared/proto-card';
import { photoUrl, type StampSymbol } from '../../shared/schemas/design';
import { stampEdgePath } from '../../shared/stamp-edge';
import { UI } from '../../shared/ui-ids';
import { SYMBOLS, heroRoute } from '../app/pass';
import './card-scene.css';

export interface CardSceneProps {
  kind: ProgramKind;
  design: CardDesign;
  total: number;
  /** Balance to show; defaults to the shared sample balance (sampleFilled). */
  filled?: number;
  shopName: string;
  logoUrl?: string | null;
  /** Tap a slot to preview that balance (designer only; never adds a stamp). */
  onSlot?: (n: number) => void;
  className?: string;
  /** design-2: Challenge cards draw days: layout, weekday of day 1 (Monday = 0) and closed weekdays. */
  challenge?: { layout: ChallengeLayout; startWeekday: number; closedWeekdays: readonly number[] };
  /** roadmap3: the stamps config's halfway gift, drawn on its stamp like the pass. */
  gift?: { on?: boolean; atStamp?: number | null; text?: string } | null;
}

/** Everything a preview needs to draw: the route the pass takes and, for generated heroes, the scene itself. */
export function previewModel(p: Pick<CardSceneProps, 'kind' | 'design' | 'total' | 'filled' | 'shopName' | 'logoUrl' | 'challenge' | 'gift'>) {
  const filled = p.filled ?? sampleFilled(p.total);
  const route = heroRoute(p.kind, p.design, p.total, filled, { shopName: p.shopName, logoUrl: p.logoUrl, ...(p.challenge ? { challenge: p.challenge } : {}), ...(p.gift ? { gift: p.gift } : {}) });
  return { filled, route, scene: route?.spec ? cardScene(route.spec, true) : null };
}

export function CardScene(p: CardSceneProps) {
  const { filled, route, scene } = previewModel(p);
  const cls = `hp-card-scene${p.className ? ` ${p.className}` : ''}`;
  if (!route) return null;
  if (!scene) {
    const src = route.photo ?? `${route.theme!.path}/huhperks-rings-${String(Math.max(0, Math.min(filled, p.total))).padStart(2, '0')}.png`;
    const alt = route.photo ? '' : `${filled} of ${p.total} stamps`;
    return (
      <span className={cls} data-hp-id={UI.card.preview.scene} data-scene="file">
        {p.onSlot && !route.photo ? (
          <button type="button" className="hp-card-scene-step" aria-label={`${alt}. Preview the next stamp`} onClick={() => p.onSlot!(filled >= p.total ? 0 : filled + 1)}>
            <img src={src} alt="" width={1032} height={812} />
          </button>
        ) : (
          <img src={src} alt={alt} width={1032} height={812} />
        )}
      </span>
    );
  }
  return <SceneSvg scene={scene} logoUrl={p.logoUrl} onSlot={p.onSlot} className={cls} />;
}

/**
 * design-2: the Worker draws "Your logo" stamps from PNG logos only (hero-gen decodes PNG); an older JPEG or WebP logo
 * gets the stamp symbol on the pass. The preview asks the logo's type once (cached per URL) and does the same, so the
 * screen and the Wallet hero always show the same stamp face.
 */
const logoKind = new Map<string, Promise<boolean>>();
export function logoIsPng(url: string): Promise<boolean> {
  if (url.startsWith('data:')) return Promise.resolve(url.startsWith('data:image/')); // signed-out wizard: pushLogo converts it to PNG on upload
  let p = logoKind.get(url);
  if (!p) {
    p = fetch(url, { credentials: 'same-origin' })
      .then(async (r) => {
        if (!r.ok) return false;
        const b = new Uint8Array(await r.arrayBuffer(), 0, 8);
        return b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
      })
      .catch(() => false);
    logoKind.set(url, p);
  }
  return p;
}
function useLogoPng(url: string | null | undefined): boolean {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    let live = true;
    setOk(false);
    if (url) void logoIsPng(url).then((v) => live && setOk(v));
    return () => { live = false; };
  }, [url]);
  return ok;
}

function Face({ f, logoUrl, clip }: { f: FaceDraw; logoUrl?: string | null; clip: string }) {
  const { face } = f;
  const png = useLogoPng(face.type === 'logo' ? logoUrl : null);
  if (face.type === 'initials') {
    const { lines, width } = initialsStrokes(face.text, f.cx, f.cy, f.size);
    return <path d={lines.map((pl) => `M${pl.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}`).join('')} fill="none" stroke={hexOf(f.color)} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" opacity={f.alpha} />;
  }
  if (face.type === 'logo' && logoUrl && png) {
    const r = f.size / 2;
    return (
      <>
        <clipPath id={clip}><circle cx={f.cx} cy={f.cy} r={r} /></clipPath>
        <image href={logoUrl} x={f.cx - r} y={f.cy - r} width={f.size} height={f.size} preserveAspectRatio="xMidYMid slice" clipPath={`url(#${clip})`} opacity={f.alpha} />
      </>
    );
  }
  const name = (face.type === 'logo' ? face.fallback : face.name) as keyof typeof SYMBOLS;
  if (name.startsWith('p.')) {
    // v5: the preview band's own icons (proto-card PROTO_SYMBOLS, stroke 1.65), the same glyphs the hero blits
    return (
      <svg x={f.cx - f.size / 2} y={f.cy - f.size / 2} width={f.size} height={f.size} viewBox="0 0 24 24" fill="none" stroke={hexOf(f.color)} strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" opacity={f.alpha} overflow="visible"
        // nosemgrep: react-dangerouslysetinnerhtml -- reviewed: PROTO_SYMBOLS are constant icon paths in src/shared/proto-card.ts (no user input)
        dangerouslySetInnerHTML={{ __html: PROTO_SYMBOLS[name.slice(2) as StampSymbol] ?? PROTO_SYMBOLS.custom }} />
    );
  }
  return (
    <svg x={f.cx - f.size / 2} y={f.cy - f.size / 2} width={f.size} height={f.size} viewBox="0 0 24 24" fill="none" stroke={hexOf(f.color)} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" opacity={f.alpha} overflow="visible">
      {SYMBOLS[name] ?? SYMBOLS.star}
    </svg>
  );
}

/** v5: the photo as the preview band slices it, mirrored above and below the band, tinted by the card colour. */
function PhotoBand({ p, uid, h }: { p: NonNullable<Scene['photo']>; uid: string; h: number }) {
  const href = photoUrl(p.id), bh = p.bottom - p.top;
  return (
    <g data-artwork-photo={p.id}>
      <clipPath id={`p${uid}`}><rect x={0} y={0} width={10000} height={h} /></clipPath>
      <g clipPath={`url(#p${uid})`}>
        <image href={href} x={p.x} y={p.y} width={p.w} height={p.h} preserveAspectRatio="none" />
        <image href={href} x={p.x} y={p.y} width={p.w} height={p.h} preserveAspectRatio="none" transform={`translate(0 ${2 * p.top}) scale(1 -1)`} />
        <image href={href} x={p.x} y={p.y} width={p.w} height={p.h} preserveAspectRatio="none" transform={`translate(0 ${2 * p.bottom}) scale(1 -1)`} />
      </g>
      <rect width="100%" height={h} fill={hexOf(p.base)} opacity={p.shade} />
    </g>
  );
}

function Disc({ x, y, d }: { x: number; y: number; d: SceneSlot['discs'][number] }) {
  if (d.r0 <= 0) return <circle cx={x} cy={y} r={d.r1} fill={hexOf(d.color)} opacity={d.alpha} />;
  const rm = (d.r0 + d.r1) / 2, c = 2 * Math.PI * rm;
  const dash = d.dash ? `${((c / d.dash.n) * d.dash.on).toFixed(2)} ${((c / d.dash.n) * (1 - d.dash.on)).toFixed(2)}` : undefined;
  return <circle cx={x} cy={y} r={rm} fill="none" stroke={hexOf(d.color)} strokeWidth={d.r1 - d.r0} strokeDasharray={dash} opacity={d.alpha} transform={`rotate(-90 ${x} ${y})`} />;
}

/** design-2: Challenge day shapes; a box stroke sits inside the box edge, exactly as hero-gen rasterises it. */
function ShapeSvg({ sh }: { sh: Shape }) {
  if (sh.t === 'line') return <line x1={sh.x0} y1={sh.y0} x2={sh.x1} y2={sh.y1} stroke={hexOf(sh.color)} strokeWidth={sh.w} strokeLinecap="round" opacity={sh.alpha} />;
  const sw = sh.sw ?? 2;
  return (
    <>
      {sh.fill && <rect x={sh.x} y={sh.y} width={sh.w} height={sh.h} rx={sh.r} fill={hexOf(sh.fill)} opacity={sh.alpha} />}
      {sh.stroke && <rect x={sh.x + sw / 2} y={sh.y + sw / 2} width={Math.max(0, sh.w - sw)} height={Math.max(0, sh.h - sw)} rx={Math.max(0, sh.r - sw / 2)} fill="none" stroke={hexOf(sh.stroke)} strokeWidth={sw} opacity={sh.alpha} />}
    </>
  );
}

export function SceneSvg({ scene: sc, logoUrl, onSlot, className }: { scene: Scene; logoUrl?: string | null; onSlot?: (n: number) => void; className?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const interactive = !!onSlot;
  const key = (e: KeyboardEvent, n: number) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSlot?.(n); }
  };
  const total = sc.slots.length;
  let defs: ReactNode = null;
  if (sc.halo) {
    const h = sc.halo, col = hexOf(h.color);
    defs = (
      <radialGradient id={`h${uid}`} cx={h.x} cy={h.y} r={h.r} gradientUnits="userSpaceOnUse">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => <stop key={t} offset={t} stopColor={col} stopOpacity={(h.alpha * (1 - t) ** 2).toFixed(3)} />)}
      </radialGradient>
    );
  }
  return (
    <svg className={className} data-hp-id={UI.card.preview.scene} data-scene="svg" viewBox={`0 0 ${sc.w} ${sc.h}`} role={interactive ? 'group' : 'img'} aria-label={sc.alt || 'Card'}>
      {defs && <defs>{defs}</defs>}
      <rect width={sc.w} height={sc.h} fill={hexOf(sc.bg)} />
      {sc.rings && (
        <g fill="none" stroke={hexOf(sc.rings.color)} strokeWidth="2">
          {sc.rings.radii.map(([rx, ry], i) => <ellipse key={i} cx={sc.rings!.cx} cy={sc.rings!.cy} rx={rx} ry={ry} />)}
        </g>
      )}
      {sc.photo && <PhotoBand p={sc.photo} uid={uid} h={sc.h} />}
      {sc.pattern && (
        <g opacity={sc.pattern.alpha} fill="none" stroke={hexOf(sc.pattern.line)} color={hexOf(sc.pattern.line)}>
          {sc.pattern.offsets.map((oy, i) => {
            const art = sc.pattern!.gen === 'waves' ? Array.from({ length: 13 }, (_, k) => `<path d="${wavePath(k)}"/>`).join('') : patternSvg(sc.pattern!.gen);
            return (
              <g key={oy} clipPath={sc.pattern!.clip ? `url(#t${uid}${i})` : undefined}>
                {sc.pattern!.clip && <clipPath id={`t${uid}${i}`}><rect x={0} y={oy} width={sc.w} height={185 * sc.pattern!.scale} /></clipPath>}
                <g
                  transform={`translate(0 ${oy}) scale(${sc.pattern!.scale})`} strokeWidth={sc.pattern!.stroke / sc.pattern!.scale}
                  // nosemgrep: react-dangerouslysetinnerhtml -- reviewed: patternSvg()/wavePath() build markup only from constants in src/shared (no user input)
                  dangerouslySetInnerHTML={{ __html: art }}
                />
              </g>
            );
          })}
        </g>
      )}
      {sc.watermark && <Face f={sc.watermark} logoUrl={logoUrl} clip={`w${uid}`} />}
      {sc.badge && (
        <g>
          {sc.badge.discs.map((d, i) => <Disc key={i} x={sc.badge!.cx} y={sc.badge!.cy} d={d} />)}
          <Face f={sc.badge.face} logoUrl={logoUrl} clip={`b${uid}`} />
        </g>
      )}
      {sc.weekHeader?.map((heading, i) => <text key={heading.day} data-weekday={i} aria-label={heading.day}
        x={heading.x} y={heading.y} fontSize={heading.size} textAnchor="middle" fontWeight={760}
        fill={hexOf(heading.ink)} fillOpacity={0.85}>{heading.day[0]}</text>)}
      {(sc.shapes ?? []).map((sh, i) => <ShapeSvg key={i} sh={sh} />)}
      {sc.halo && <circle cx={sc.halo.x} cy={sc.halo.y} r={sc.halo.r} fill={`url(#h${uid})`} />}
      {(sc.rays ?? []).map((r, i) => <line key={i} x1={r.x0} y1={r.y0} x2={r.x1} y2={r.y1} stroke={hexOf(r.color)} strokeWidth={r.w} strokeLinecap="round" opacity={r.alpha} />)}
      {sc.slots.map((sl, i) => {
        const n = i + 1;
        return (
          <g
            key={i}
            data-slot={n}
            data-state={sl.state}
            {...(interactive ? { role: 'button', tabIndex: 0, 'aria-label': `Preview ${n} of ${total} stamps`, 'data-studio-slot': n, 'data-hp-id': `${UI.card.preview.slot}-${n}`, onClick: () => onSlot!(n), onKeyDown: (e: KeyboardEvent) => key(e, n), style: { cursor: 'pointer' } } : {})}
          >
            {sl.discs.map((d, j) => <Disc key={j} x={sl.x} y={sl.y} d={d} />)}
            {sl.edge && <path data-stamp-edge={sl.edge.kind} d={stampEdgePath(sl.edge.kind, sl.r)} transform={`translate(${sl.x} ${sl.y})`} fill={hexOf(sl.edge.fill)} stroke={hexOf(sl.edge.stroke)} strokeWidth={sl.edge.sw} strokeLinejoin="round" />}
            {(sl.after ?? []).map((d, j) => <Disc key={`a${j}`} x={sl.x} y={sl.y} d={d} />)}
            {sl.face && <Face f={sl.face} logoUrl={logoUrl} clip={`s${uid}${i}`} />}
            {sl.gift && (
              <g data-preview-gift-stamp={sl.gift.at}>
                <circle cx={sl.gift.x} cy={sl.gift.y} r={sl.gift.r} fill={hexOf(sl.gift.fill)} stroke={hexOf(sl.gift.ring)} strokeWidth={sl.gift.rw} />
                <Face f={sl.gift.face} logoUrl={logoUrl} clip={`g${uid}${i}`} />
              </g>
            )}
            {interactive && <circle cx={sl.x} cy={sl.y} r={sl.r + 14} fill="transparent" />}
          </g>
        );
      })}
    </svg>
  );
}
