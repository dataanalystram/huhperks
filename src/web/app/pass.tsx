/**
 * Live pass previews (Apple Wallet layout / Google Wallet layout) for all 8 kinds.
 * Stamp symbols and background line art are ported from the prototype (app.js stampSymbols,
 * card-design.js cardPatternPaths) and redrawn as React SVG.
 */
import type { ReactNode } from 'react';
import type { ProgramKind, AnyKindConfig } from '../../shared/schemas/programs';
import type { CardDesign, StampSymbol } from '../../shared/schemas/design';
import { inkOn } from '../../shared/schemas/design';
import { passModel } from '../../shared/card-model';
import { useQr } from '../components/cards';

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
  gift: <path d="M4 10h16v11H4zM3 6h18v4H3zM12 6v15M12 6C7 7 5 2 8 2c2 0 4 4 4 4ZM12 6c5 1 7-4 4-4-2 0-4 4-4 4Z" />,
  wheel: <><circle cx="12" cy="12" r="9" /><path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4" /></>,
};
export const SYMBOL_LABEL: Record<StampSymbol, string> = { cup: 'Coffee cup', scissors: 'Scissors', paw: 'Paw', heart: 'Heart', star: 'Star', leaf: 'Leaf', sparkle: 'Sparkle', dumbbell: 'Dumbbell', croissant: 'Croissant', drop: 'Drop', flower: 'Flower', bolt: 'Bolt' };

export function Glyph({ s, size }: { s: keyof typeof SYMBOLS; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {SYMBOLS[s]}
    </svg>
  );
}

function patternPaths(mode: CardDesign['pattern']): ReactNode {
  const list = (n: number, f: (i: number) => ReactNode) => Array.from({ length: n }, (_, i) => f(i));
  switch (mode) {
    case 'rings': return list(19, (i) => <ellipse key={i} cx="437" cy="107" rx={13 + i * 19} ry={11 + i * 16} />);
    case 'contours': return list(15, (i) => { const y = 12 * i - 65; return <path key={i} d={`M-16 ${y} C70 ${y + 70} 128 ${y - 28} 239 ${y + 35} S411 ${y + 112} 503 ${y + 21}`} />; });
    case 'pinstripe': return list(32, (i) => <path key={i} d={`M${i * 25 - 260} 188 l215 -200`} />);
    case 'grid': return [...list(19, (i) => <path key={`v${i}`} d={`M${i * 27} 0 v185`} />), ...list(9, (i) => <path key={`h${i}`} d={`M0 ${i * 24} H480`} />)];
    case 'halftone': return <g fill="currentColor" stroke="none">{list(14, (j) => list(42, (i) => <circle key={`${i}-${j}`} cx={i * 12} cy={j * 15} r={Math.round((0.5 + 3 * (i / 41) ** 1.7) * 10) / 10} />))}</g>;
    default: return null;
  }
}

export function CardArt({ design, tall }: { design: CardDesign; tall?: boolean }) {
  if (design.background === 'photo') {
    return (
      <span className="k-pass-art" aria-hidden="true">
        <img src={`/brand/bg/${design.photo}.webp`} alt="" loading="lazy" style={{ opacity: 0.85 }} />
      </span>
    );
  }
  const ink = inkOn(design.cardColor);
  return (
    <span className="k-pass-art" aria-hidden="true">
      <svg viewBox={tall ? '0 0 480 700' : '0 0 480 185'} preserveAspectRatio="xMidYMid slice">
        <g fill="none" stroke={design.stampColor} color={design.stampColor} strokeWidth="1.25" opacity={design.pattern === 'plain' ? 0 : 0.32}>
          {patternPaths(design.pattern)}
        </g>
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
  if (design.stampStyle === 'logo' && logoUrl) return <span className="k-seal" style={st}><img src={logoUrl} alt="" /></span>;
  if (design.stampStyle === 'seal') return <span className="k-seal" style={{ ...st, fontWeight: 900, fontSize: size ? size * 0.42 : 14 }}>{(shopName.trim()[0] ?? 'H').toUpperCase()}</span>;
  return <span className="k-seal" style={st}><Glyph s={design.symbol} /></span>;
}

function StampFace({ design, shopName, logoUrl }: { design: CardDesign; shopName: string; logoUrl?: string | null }) {
  if (design.stampStyle === 'logo' && logoUrl) return <img src={logoUrl} alt="" style={{ width: '70%', height: '70%', borderRadius: '50%', objectFit: 'cover' }} />;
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
  kind: ProgramKind;
  config: AnyKindConfig;
  design: CardDesign;
  shopName: string;
  logoUrl?: string | null;
  member?: string;
  code?: string;
  filled?: number;
  wallet?: 'apple' | 'google';
  qrValue?: string;
  hideCode?: boolean;
}

export function Pass(p: PassProps) {
  const member = p.member ?? 'Lena M.';
  const code = p.code ?? 'Q7K2ZD';
  const m = passModel(p.kind, p.config, { shopName: p.shopName, member, filled: p.filled });
  const style = { ['--pass-bg' as string]: p.design.cardColor, ['--pass-ink' as string]: inkOn(p.design.cardColor), ['--pass-stamp' as string]: p.design.stampColor, ['--pass-stamp-ink' as string]: inkOn(p.design.stampColor) };
  const body = (
    <>
      {m.slots && (
        <span className="k-pass-strip">
          <Slots m={m.slots} design={p.design} shopName={p.shopName} logoUrl={p.logoUrl} />
        </span>
      )}
      {m.block && (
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
  if (p.wallet === 'google') {
    return (
      <figure className="k-gphone" aria-label={`${m.passName} in Google Wallet, ${m.headLabel}: ${m.headValue}`} style={{ margin: 0 }}>
        <span className="k-gscreen" style={{ display: 'block' }}>
          <span className="k-gstatus"><span>9:30</span><span>▾ ▮</span></span>
          <span className="k-gtop" aria-hidden="true"><span>←</span><span>☆</span></span>
          <span className="k-gpass" style={{ ...style, display: 'block' }}>
            <CardArt design={p.design} tall />
            <span className="k-pass-head">
              <Seal design={p.design} shopName={p.shopName} logoUrl={p.logoUrl} />
              <strong>{p.shopName}</strong>
            </span>
            <span className="k-gname" style={{ display: 'block' }}>{m.passName}</span>
            <span className="k-pass-code">
              <MiniQr value={p.qrValue ?? `HUHPERKS-PREVIEW-${code}`} size={110} />
              <span>{code}</span>
            </span>
            <span className="k-pass-head" style={{ paddingTop: 0 }}>
              <span className="k-pass-kv" style={{ textAlign: 'left' }}>
                <small>{m.headLabel}</small>
                <b>{m.headValue}</b>
              </span>
            </span>
            {body}
            <dl className="k-gdl">
              <dt>Member name</dt>
              <dd>{member}</dd>
              <dt>Member ID</dt>
              <dd>{code}</dd>
              {m.fields.filter((f) => f.label !== 'Member').map((f) => (
                <FieldPair key={f.label} f={f} />
              ))}
            </dl>
            <span className="k-gfoot" style={{ display: 'block' }}>Your card online</span>
          </span>
        </span>
      </figure>
    );
  }
  return (
    <figure className={`k-pass${m.fields.length > 3 ? ' k-pass--four' : ''}`} style={{ ...style, margin: 0 }} aria-label={`${m.passName} in Apple Wallet, ${m.headLabel}: ${m.headValue}`}>
      <CardArt design={p.design} tall />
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
        {m.fields.map((f) => (
          <span key={f.label} style={{ minWidth: 0 }}>
            <small>{f.label}</small>
            <b title={f.value}>{f.value}</b>
          </span>
        ))}
      </span>
      {!p.hideCode && (
        <span className="k-pass-code">
          <MiniQr value={p.qrValue ?? `HUHPERKS-PREVIEW-${code}`} />
          <span>{code}</span>
        </span>
      )}
    </figure>
  );
}

function FieldPair({ f }: { f: { label: string; value: string } }) {
  return (
    <>
      <dt>{f.label}</dt>
      <dd>{f.value}</dd>
    </>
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
