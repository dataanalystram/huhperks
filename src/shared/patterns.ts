/**
 * Card line patterns, ported unchanged from the chatgpt/ prototype (chatgpt/dist/card-design.js cardPatternPaths) on
 * main. Each generator returns SVG markup for a 480x185 card, drawn with stroke/currentColor set by the caller. The
 * markup is built only from these constants (no user input), so it is safe to inject.
 */
export const PATTERN_GENERATORS = ['none', 'rings', 'contour', 'maze', 'ribbon', 'pinstripe', 'grid', 'dots'] as const;
export type PatternGenerator = (typeof PATTERN_GENERATORS)[number];

export function patternSvg(gen: string): string {
  const list = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i)).join('');
  const path = (d: string) => `<path d="${d}"/>`;
  switch (gen) {
    case 'rings': return list(19, (i) => `<ellipse cx="437" cy="107" rx="${13 + i * 19}" ry="${11 + i * 16}" />`);
    case 'contour': return list(15, (i) => { const y = 12 * i - 65; return path(`M-16 ${y} C70 ${y + 70} 128 ${y - 28} 239 ${y + 35} S411 ${y + 112} 503 ${y + 21}`); });
    case 'maze': return list(11, (i) => { const y = i * 19 - 17; return path(`M-4 ${y} H${49 + (i % 3) * 15} l32 32 h67 l17 -17 h${63 + (i % 4) * 19} l32 32 H508`); });
    case 'ribbon': return list(19, (i) => { const y = 8 * i - 31; return path(`M-12 ${y + 94} C174 ${y + 125} 298 ${y - 75} 499 ${y + 10}`); });
    case 'pinstripe': return list(32, (i) => { const x = i * 25 - 260; return path(`M${x} 188 l215 -200`) + (i % 4 === 0 ? path(`M${x + 4} 188 l215 -200`) : ''); });
    case 'grid': return list(19, (i) => path(`M${i * 27} 0 v185`)) + list(9, (i) => path(`M0 ${i * 24} H480`));
    case 'dots': return `<g fill="currentColor" stroke="none">${list(14, (j) => list(42, (i) => `<circle cx="${i * 12}" cy="${j * 15}" r="${Math.round((0.5 + 3 * (i / 41) ** 1.7) * 10) / 10}"/>`))}</g>`;
    default: return '';
  }
}
