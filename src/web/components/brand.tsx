// Original HuhPerks artwork: wordmark + stamp icons. Hand-drawn SVG paths, no third-party art.
import type { StampIcon as StampIconId } from '../../shared/program';

export function Wordmark({ size = 22, tone = 'ink' }: { size?: number; tone?: 'ink' | 'paper' }) {
  const ink = tone === 'ink' ? 'var(--hp-ink)' : 'var(--hp-paper)';
  return (
    <span className="hp-wordmark" style={{ fontSize: size, color: ink }} aria-label="HuhPerks">
      <svg viewBox="0 0 24 24" width={size * 1.05} height={size * 1.05} aria-hidden="true">
        <circle cx="12" cy="12" r="9.6" fill="none" stroke="currentColor" strokeWidth="2.1" strokeDasharray="3 2.1" />
        <path d="M7.9 12.3l2.7 2.7 5.4-6" fill="none" stroke="var(--hp-stamp)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span aria-hidden="true">
        huh<b>perks</b>
      </span>
    </span>
  );
}

export function ByHuhbyte() {
  return <span className="hp-by">by Huhbyte</span>;
}

/** Stamp glyphs. `mark` renders the shop's own monogram (Beauty template "custom mark"). */
export function StampGlyph({ icon, monogram = 'J', size = 24 }: { icon: StampIconId; monogram?: string; size?: number }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': true as const, fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  switch (icon) {
    case 'scissors':
      return (
        <svg {...common}>
          <circle cx="6.2" cy="17.2" r="2.7" />
          <circle cx="17.8" cy="17.2" r="2.7" />
          <path d="M8.1 15.3L17.6 3.6M15.9 15.3L6.4 3.6" />
          <circle cx="12" cy="9.6" r="0.6" fill="currentColor" />
        </svg>
      );
    case 'comb':
      return (
        <svg {...common}>
          <path d="M3.5 8.2h17v3.2h-17z" />
          <path d="M5.5 11.4v7M8.3 11.4v7M11.1 11.4v7M13.9 11.4v7M16.7 11.4v5M19.2 11.4v5" />
        </svg>
      );
    case 'cup':
      return (
        <svg {...common}>
          <path d="M4.5 9.5h12v5.2a4.6 4.6 0 0 1-4.6 4.6H9.1a4.6 4.6 0 0 1-4.6-4.6z" />
          <path d="M16.5 11h1.4a2.3 2.3 0 0 1 0 4.6h-1.6" />
          <path d="M8.2 6.8c-.8-1 .8-1.8 0-3M11.6 6.8c-.8-1 .8-1.8 0-3" />
        </svg>
      );
    case 'bean':
      return (
        <svg {...common}>
          <ellipse cx="12" cy="12" rx="6.2" ry="8.4" transform="rotate(32 12 12)" />
          <path d="M9.2 5.6c3.6 2.4-.9 8.4 5.6 12.8" />
        </svg>
      );
    case 'leaf':
      return (
        <svg {...common}>
          <path d="M5 19c0-8.6 5.3-13.6 14-14-.2 8.6-5.4 14-14 14z" />
          <path d="M5 19l8.6-8.6" />
        </svg>
      );
    case 'mark':
    default: {
      const m = (monogram.trim()[0] ?? 'H').toUpperCase();
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 2.6l1.7 2.3 2.8-.6.6 2.8 2.6 1.2-1.1 2.6 1.1 2.6-2.6 1.2-.6 2.8-2.8-.6L12 19.2l-1.7-2.3-2.8.6-.6-2.8-2.6-1.2L5.4 11 4.3 8.4l2.6-1.2.6-2.8 2.8.6z" transform="translate(0 1.2)" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
          <text x="12" y="16.2" textAnchor="middle" fontSize="8.6" fontWeight="700" fontFamily="Figtree, system-ui, sans-serif" fill="currentColor">
            {m}
          </text>
        </svg>
      );
    }
  }
}

export const ICON_LABEL: Record<StampIconId, string> = {
  scissors: 'Scissors',
  comb: 'Comb',
  cup: 'Cup',
  bean: 'Coffee bean',
  mark: 'Your monogram',
  leaf: 'Leaf',
};
