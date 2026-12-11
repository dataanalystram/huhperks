// Card renderings. Three different things, labelled honestly:
//  - WebStampCard: the HuhPerks web card (our own page; stamp grid is ours to draw).
//  - GooglePassPreview: an approximation of Google Wallet's generic loyalty layout. Google renders
//    the real pass; it shows the balance as text (e.g. "3/8"), not a custom stamp grid.
//  - ApplePassPreview: design preview only. Apple Wallet is not available yet.
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { TEMPLATES, type ProgramInput } from '../../shared/program';
import { cardView, type CardView } from '../../shared/rules';
import { StampGlyph } from './brand';

export type PreviewState = 'empty' | 'progress' | 'ready';

export function stampsFor(state: PreviewState, required: number): number {
  return state === 'empty' ? 0 : state === 'progress' ? Math.max(1, Math.floor(required / 2)) : required;
}

function lum(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const LIGHT_INK = '#FBF8F2';
const DARK_INK = '#1E1A16';

/** The readable ink for text on a merchant colour, and how readable it is (WCAG ratio). */
export function inkFor(hex: string): { ink: string; ratio: number } {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return { ink: LIGHT_INK, ratio: 21 };
  const l = lum(hex);
  const light = ratio(l, lum(LIGHT_INK));
  const dark = ratio(l, lum(DARK_INK));
  return light >= dark ? { ink: LIGHT_INK, ratio: light } : { ink: DARK_INK, ratio: dark };
}
const inkOn = (hex: string) => inkFor(hex).ink;

export function useQr(value: string | null, size = 200): string | null {
  const [svg, setSvg] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    if (!value) return setSvg(null);
    QRCode.toString(value, { type: 'svg', margin: 1, width: size, errorCorrectionLevel: 'M', color: { dark: '#111111', light: '#FCFCFA' } })
      .then((s) => live && setSvg(s))
      .catch(() => live && setSvg(null));
    return () => {
      live = false;
    };
  }, [value, size]);
  return svg;
}

export function Qr({ value, label, size = 180 }: { value: string; label: string; size?: number }) {
  const svg = useQr(value, size);
  if (!svg) return <span className="hp-qr hp-qr--loading" style={{ width: size, height: size }} aria-label="Loading QR code" />;
  return <img className="hp-qr" width={size} height={size} alt={label} src={`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`} />;
}

function Logo({ program, logoUrl, size = 40 }: { program: ProgramInput; logoUrl?: string | null; size?: number }) {
  if (logoUrl) return <img className="hp-logo" src={logoUrl} alt="" width={size} height={size} />;
  return (
    <span className="hp-logo hp-logo--glyph" style={{ width: size, height: size, color: program.accent }} aria-hidden="true">
      <StampGlyph icon={program.stampIcon} monogram={program.shopName} size={size * 0.62} />
    </span>
  );
}

export function StampGrid({ program, view }: { program: ProgramInput; view: CardView }) {
  return (
    <ol className="hp-stamps" aria-label={view.label} style={{ ['--n' as string]: Math.min(program.stampsRequired, 10), ['--cols' as string]: stampCols(program.stampsRequired) }}>
      {Array.from({ length: program.stampsRequired }, (_, i) => {
        const filled = i < view.filled;
        const isReward = i === program.stampsRequired - 1;
        return (
          <li key={i} className={`hp-stamp${filled ? ' is-filled' : ''}${isReward ? ' is-reward' : ''}`} aria-hidden="true">
            {filled ? <StampGlyph icon={program.stampIcon} monogram={program.shopName} size={20} /> : isReward ? <span className="hp-stamp-gift">★</span> : <span className="hp-stamp-num">{i + 1}</span>}
          </li>
        );
      })}
    </ol>
  );
}

/** The HuhPerks web card (customer's browser fallback + editor's "web" preview). */
export function WebStampCard({ program, stamps, logoUrl, memberCode }: { program: ProgramInput; stamps: number; logoUrl?: string | null; memberCode?: string }) {
  const t = TEMPLATES[program.template];
  const view = cardView(stamps, program.stampsRequired);
  return (
    <article className={`hp-webcard hp-font-${t.font}`} style={{ background: t.surface, color: t.ink, ['--accent' as string]: program.accent }} aria-label={`${program.shopName} stamp card`}>
      <header className="hp-webcard-head">
        <Logo program={program} logoUrl={logoUrl} size={44} />
        <span className="hp-webcard-shop">{program.shopName}</span>
      </header>
      <StampGrid program={program} view={view} />
      <p className="hp-webcard-status" aria-live="polite">
        {view.state === 'reward_ready' ? (
          <>
            <strong>Reward ready:</strong> {program.rewardText}
          </>
        ) : (
          <>
            {program.stampsRequired - view.filled} more for <strong>{program.rewardText.toLowerCase()}</strong>
          </>
        )}
      </p>
      {memberCode && (
        <footer className="hp-webcard-code">
          <Qr value={memberCode} label={`Card code ${memberCode}`} size={132} />
          <span className="hp-mono">{memberCode.replace(/(.{4})/g, '$1 ').trim()}</span>
        </footer>
      )}
    </article>
  );
}

export function GooglePassPreview({ program, stamps, logoUrl }: { program: ProgramInput; stamps: number; logoUrl?: string | null }) {
  const view = cardView(stamps, program.stampsRequired);
  const ink = inkOn(program.accent);
  return (
    <figure className="hp-pass hp-pass--google" aria-label="Approximate Google Wallet pass preview">
      <div className="hp-pass-body" style={{ background: program.accent, color: ink }}>
        <div className="hp-pass-row">
          <Logo program={program} logoUrl={logoUrl} size={34} />
          <span className="hp-pass-issuer">{program.shopName}</span>
        </div>
        <p className="hp-pass-title">{program.shopName} stamp card</p>
        <dl className="hp-pass-fields">
          <div>
            <dt>Stamps</dt>
            <dd>
              {view.filled}/{view.required}
            </dd>
          </div>
          <div>
            <dt>Rewards ready</dt>
            <dd>{view.rewardsReady}</dd>
          </div>
        </dl>
        <div className="hp-pass-qr">
          <Qr value="HPPREVIEW00000" label="Example barcode" size={104} />
          <span>Example code</span>
        </div>
      </div>
      <figcaption>An approximate Google Wallet preview. Google draws the final pass and shows the balance as text, not a stamp grid.</figcaption>
    </figure>
  );
}

export function ApplePassPreview({ program, stamps }: { program: ProgramInput; stamps: number }) {
  const view = cardView(stamps, program.stampsRequired);
  const ink = inkOn(program.accent);
  return (
    <figure className="hp-pass hp-pass--apple" aria-label="Apple Wallet design preview, not available yet">
      <span className="hp-pass-flag">Design preview, not available yet</span>
      <div className="hp-pass-body" style={{ background: program.accent, color: ink }}>
        <div className="hp-pass-row">
          <span className="hp-pass-issuer">{program.shopName}</span>
          <span className="hp-pass-right">
            {view.filled}/{view.required}
          </span>
        </div>
        <div className="hp-pass-strip" style={{ color: ink }}>
          {Array.from({ length: program.stampsRequired }, (_, i) => (
            <span key={i} className={i < view.filled ? 'on' : ''}>
              <StampGlyph icon={program.stampIcon} monogram={program.shopName} size={14} />
            </span>
          ))}
        </div>
        <p className="hp-pass-title">{view.state === 'reward_ready' ? `Reward ready: ${program.rewardText}` : program.rewardText}</p>
      </div>
      <figcaption>Apple Wallet is designed but switched off. There is no Apple download today.</figcaption>
    </figure>
  );
}

/** Columns for the stamp grid that never leave one stamp alone on the last row (6 -> 3x2, 7/8 -> 4, else up to 5). */
export function stampCols(n: number): number {
  if (n <= 5) return n;
  if (n === 6) return 3;
  if (n <= 8) return 4;
  return 5;
}
