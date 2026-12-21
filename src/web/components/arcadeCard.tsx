/** The prototype's arcade loyalty card (chatgpt/dist app.js labArt, legacy look), shared by the landing and Today. */
import type { ReactNode } from 'react';
import type { StampSymbol } from '../../shared/schemas/design';
import { SYMBOLS } from '../app/pass';

/** WCAG-style ink pick for text on a fill (same rule as the prototype's cardTextInk). */
export function inkFor(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const L = 0.2126 * ch[0]! + 0.7152 * ch[1]! + 0.0722 * ch[2]!;
  return (L + 0.05) / 0.05 > 1.05 / (L + 0.05) ? '#111116' : '#f3f5ff';
}

/** The prototype's arcade stamp panel (renderStampArt, legacy look), redrawn in React. */
export function StampPanel({ symbol, color, n, count }: { symbol: StampSymbol; color: string; n: number; count: number }) {
  const bg = '#142143', ink = '#f3f5ff', fillInk = inkFor(color);
  const cols = Math.ceil(count / 2), gap = Math.min(122, Math.floor(432 / cols)), radius = Math.min(28, Math.round(gap * 0.34));
  return (
    <svg className="stamp-panel" viewBox="0 0 480 185" role="img" aria-label={`${n} of ${count} stamps`}>
      <rect width="480" height="185" fill={bg} />
      <g fill="none" stroke={color} opacity=".27" strokeWidth=".75">
        {Array.from({ length: 13 }, (_, i) => <path key={i} d={`M-25 ${i * 15 - 9} Q103 ${i * 14 - 45} 240 ${i * 15 + 9} T505 ${i * 15 + 10}`} />)}
      </g>
      <line x1="20" y1="167" x2="460" y2="167" stroke={ink} opacity=".22" />
      {Array.from({ length: count }, (_, i) => {
        const row = i < cols ? 0 : 1, j = row ? i - cols : i, rowCount = row ? count - cols : cols;
        const x = 240 + (j - (rowCount - 1) / 2) * gap, y = row ? 127 : 57, last = i === count - 1, on = i < n;
        return (
          <g key={i} transform={`translate(${x} ${y})`} data-state={on ? 'filled' : last ? 'reward' : 'empty'}>
            <circle r={radius} fill={on ? color : bg} fillOpacity={on ? 1 : 0.38} stroke={on || last ? color : ink} strokeWidth={on ? 2 : 1.75} strokeDasharray={on ? undefined : '4 4'} opacity={on || last ? 1 : 0.52} />
            {on && <circle r={radius - 5} fill="none" stroke={fillInk} strokeOpacity=".46" />}
            {on || last ? (
              <svg x="-14" y="-14" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={on ? fillInk : ink} strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">{SYMBOLS[last ? 'gift' : symbol]}</svg>
            ) : (
              <text x="0" y="6" textAnchor="middle" fill={ink} fillOpacity=".72" fontSize="17" fontWeight="700">{i + 1}</text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** `art` replaces the legacy strip with the shop's real card picture (<CardScene>, design pass 1); the landing keeps the strip. */
export function ArcadeCard({ name, reward, color, symbol, n, count, note, art }: { name: string; reward: string; color: string; symbol: StampSymbol; n: number; count: number; note?: string; art?: ReactNode }) {
  return (
    <article className="lab-pass">
      <div className="pass-head"><span className="pass-shop">{name}</span><span className="pass-counter"><small>STAMPS</small>{n}/{count}</span></div>
      {art ?? <StampPanel symbol={symbol} color={color} n={n} count={count} />}
      <div className="pass-metadata"><div><small>REWARD</small><p className="pass-rule">{reward}</p></div><div><small>TO GO</small><p className="pass-rule">{count - n}</p></div></div>
      <span className="lab-footnote">{note ?? (n === count ? 'Reward unlocked · illustration' : 'Illustrative card · no Wallet pass issued')}</span>
    </article>
  );
}

