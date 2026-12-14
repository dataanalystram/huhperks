/**
 * Counter-print brand art, ported from Ram's chatgpt/ prototype (origin/main 91fe8c2):
 * dist/app.js `stampSymbols`, dist/practice-brand.js `hpBrandArtThemes` + `hpCounterBrandShell`,
 * dist/desk.js `shopArcadeArt`. Every string here is built from constants only (no shop or customer text),
 * so the SVG markup is safe to set as innerHTML.
 */
export const STAMP_PATHS: Record<string, string> = {
 barber:'<circle cx="7" cy="7" r="3.2"/><circle cx="7" cy="17" r="3.2"/><path d="M10 9l11 9M10 15l11-9"/>',
 cafe:'<path d="M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V8ZM17 9h2a2 2 0 1 1 0 4h-2M3 22h17M8 3v2m4-2v2"/>',
 beauty:'<path d="M12 2c1.6 6 3.5 8 9.5 10-6 2-8 4-9.5 10C10 16 8 14 2 12c6-2 8-4 10-10Z"/>',
 bakery:'<path d="M2 16c1-6 5-10 10-10s9 4 10 10l-6-3-4 4-4-4-6 3Zm6-8 2 7m6-7-2 7"/>',
 fitness:'<path d="M3 7v10M6 4v16M18 4v16M21 7v10M6 12h12"/>',
 pet:'<ellipse cx="5" cy="9" rx="1.7" ry="2.7"/><ellipse cx="10" cy="5" rx="1.6" ry="2.5"/><ellipse cx="15" cy="6" rx="1.6" ry="2.5"/><ellipse cx="20" cy="10" rx="1.65" ry="2.6"/><path d="M5 18c0-2 4-6 7-6s7 4 7 6c0 3-3 4-7 2-4 2-7 1-7-2Z"/>',
 restaurant:'<path d="M3 16h18v2H3zM5 15a7 7 0 1 1 14 0M12 6V3"/>',
 retail:'<path d="M5 7h14l2 14H3L5 7Zm4 2V5a3 3 0 1 1 6 0v4"/>',
 florist:'<path d="M12 14c-6 2-9-4-4-6-2-5 5-7 6-2 5-3 8 3 3 5 1 4-4 5-5 3Zm0 0v8m0-4c-3-3-6-2-7-1 2 3 5 4 7 1Z"/>',
 auto:'<path d="M3 17v3m18-3v3M5 10l2-5h10l2 5M3 11h18v6H3zM6 14h2m8 0h2"/>',
 custom:'<path d="M12 2l2.7 6.7L22 9l-5.7 4.5L18 21l-6-4-6 4 1.7-7.5L2 9l7.3-.3L12 2Z"/>',
 bolt:'<path d="M13 2 4 14h7l-1 8 10-13h-7z"/>',
 heart:'<path d="M12 21 3.8 13A5 5 0 0 1 12 7a5 5 0 0 1 8.2 6Z"/>',
 tea:'<path d="M5 8h13l-1.6 12H6.6L5 8Zm-1 0h15M6 4h11v4m-4 4 2-2m-5 5 2-2"/>',
 pizza:'<path d="M3 5a18 18 0 0 1 18 0l-9 16L3 5Zm2 3a14 14 0 0 1 14 0"/><circle cx="10" cy="10" r="1"/><circle cx="14" cy="12" r="1"/>',
 book:'<path d="M12 6C9 3 6 3 3 4v15c3-1 6-1 9 2 3-3 6-3 9-2V4c-3-1-6-1-9 2Zm0 0v15"/>',
 camera:'<rect x="3" y="6" width="18" height="14" rx="2"/><circle cx="12" cy="13" r="3.1"/><path d="M8 6l1-2h6l1 2m2 3h.1"/>',
 bike:'<circle cx="5.5" cy="16.5" r="3.8"/><circle cx="18.5" cy="16.5" r="3.8"/><path d="m5.5 16.5 4-7h5l4 7m-13 0h7l4-11h3M8 7h3"/>',
 music:'<path d="M9 17V5l12-2v12M9 9l12-2"/><ellipse cx="6" cy="17" rx="3" ry="2.3"/><ellipse cx="18" cy="15" rx="3" ry="2.3"/>',
 massage:'<path d="M12 19c-6 0-9-3-9-8 4 0 7 2 9 5 2-3 5-5 9-5 0 5-3 8-9 8Zm0-3c-3-2-4-7 0-11 4 4 3 9 0 11Z"/>',
 icecream:'<path d="M7 12a5 5 0 1 1 10 0H7Zm0 0 5 9 5-9m-9 3 4 2 4-2"/>',
 gift:'<path d="M4 10h16v11H4zM3 6h18v5H3zM12 6v15M12 6C7 7 5 2 8 2c2 0 4 4 4 4ZM12 6c5 1 7-4 4-4-2 0-4 4-4 4Z"/>'
};

export const BRAND_THEMES: Record<string, [string, string, string, string]> = {
 custom:['Star','#e0fb55','#ff8d81','ticket'],beauty:['Sparkle','#fac3ff','#8ee9dc','gem'],bakery:['Croissant','#ffbb75','#fff3bd','sun'],
 fitness:['Dumbbell','#dcfc56','#68ddff','octagon'],pet:['Paw','#dcfc56','#ffaa9d','round'],restaurant:['Cloche','#ffe998','#edb4f4','sun'],
 retail:['Shopping bag','#7be4ff','#f8c962','ticket'],florist:['Flower','#ff8ed0','#b6fa9b','sun'],auto:['Car','#ff8679','#ffeaa4','octagon'],
 bolt:['Lightning','#ffe55e','#9ac6ff','gem'],heart:['Heart','#ff8fa9','#fff1d0','round'],tea:['Tea and boba','#b4f18a','#eaaefd','round'],
 pizza:['Pizza','#ffba62','#ff9377','gem'],book:['Open book','#fbeb9b','#8fd6ff','ticket'],camera:['Camera','#c5a9ff','#99eff3','octagon'],
 bike:['Bicycle','#97f5ea','#ed84ad','round'],music:['Music note','#adbdff','#fefa76','gem'],massage:['Lotus','#8cdfc1','#f5a9d8','sun'],
 icecream:['Ice cream','#ff96de','#b1f2eb','sun'],gift:['Gift','#fbae8b','#e2f466','ticket'],
 cafe:['Coffee cup','#ffe6ab','#ff887c','round'],barber:['Scissors','#dcfc56','#ffaaa2','octagon']
};

/** Our stamp symbol -> the prototype's brand-art family. */
const BY_SYMBOL: Record<string, string> = { cup: 'cafe', scissors: 'barber', paw: 'pet', heart: 'heart', star: 'custom', leaf: 'tea', sparkle: 'beauty', dumbbell: 'fitness', croissant: 'bakery', drop: 'beauty', flower: 'florist', bolt: 'bolt', bag: 'retail', gift: 'gift', cloche: 'restaurant', car: 'auto' };
export function brandKind(symbol: string | undefined, placeType?: string | null): string {
  if (placeType && placeType in BRAND_THEMES && (!symbol || BY_SYMBOL[symbol] === undefined)) return placeType;
  const k = symbol ? BY_SYMBOL[symbol] : undefined;
  return k && k in BRAND_THEMES ? k : placeType && placeType in BRAND_THEMES ? placeType : 'custom';
}
export function brandName(kind: string): string { return (BRAND_THEMES[kind] ?? BRAND_THEMES.custom!)[0]; }

function counterBrandShell(kind: string): string {
  const [, base, accent, tone] = BRAND_THEMES[kind] ?? BRAND_THEMES.custom!;
  const plate = ({ round: 'M121 35a58 58 0 1 1 0 116 58 58 0 0 1 0-116Z', gem: 'M121 29l60 36v59l-60 34-60-34V65Z', octagon: 'M91 36h60l27 28v57l-26 27H90l-26-27V63Z', sun: 'M121 33l17 10 20-1 7 19 18 11-2 20 8 17-13 15-3 20-20 1-13 13-19-7-19 7-14-13-19-1-3-20-13-15 8-17-2-20 18-11 7-19 20 1Z', ticket: 'M78 42h86q5 14 17 17v21a12 12 0 0 0 0 24v24q-13 4-17 18H78q-5-14-17-18v-24a12 12 0 0 0 0-24V59q13-4 17-17Z' } as Record<string, string>)[tone]!;
  const prop = ({ round: 'M181 42h23m-12-10v20M42 126h14', gem: 'M47 57l11-12m-5 25 14-7M183 138l14 7', octagon: 'M47 39h21m-10 10h13m116 94h17', sun: 'M121 12v14m-41-7 6 10m75-11-7 13M40 118l13 3', ticket: 'M48 51v24m-10-12h20m136 65 11 1' } as Record<string, string>)[tone]!;
  const icon = STAMP_PATHS[kind] ?? STAMP_PATHS.custom;
  return '<path d="' + plate + '" transform="translate(6 7)" fill="#172036"/><path d="' + plate + '" fill="' + base + '"/><path d="' + plate + '" transform="translate(12 9.5) scale(.9)" fill="none" stroke="#fff9dd" stroke-width="2.6"/><path d="' + prop + '" stroke="' + accent + '" stroke-width="6"/><circle cx="121" cy="93" r="37" fill="' + accent + '"/><g transform="translate(89 61) scale(2.67)" stroke="#19253c" stroke-width="1.45" fill="none" stroke-linecap="round" stroke-linejoin="round">' + icon + '</g>';
}

/** The skating counter-print character for a brand-art family (prototype `shopArcadeArt`). */
export function shopArcadeArt(kind: string): string {

 const brew = kind === 'cafe', cuts = kind === 'barber';
 const shell=brew
  ? '<path class="arc-cream" d="M75 64h99l-15 80c-3 15-14 20-30 20h-13c-14 0-22-9-24-20z"/><path class="arc-coral" d="M81 86h88l-9 49H90z"/><path class="arc-lime" d="M71 56q0-12 12-12h81q12 0 15 13l1 10H70z"/><path d="M99 35c-11-8 9-12 3-20m25 20c-11-8 10-12 4-20m25 20c-11-8 8-12 4-20"/><path d="M108 104h1m33 0h1m-28 11q12 11 22 0"/>'
  : cuts
  ? '<path class="arc-coral" d="M114 91 71 29q-9-15 7-14l60 59zm18-12 49-64q15-1 6 14l-42 61z"/><path class="arc-lime" d="M133 79c-9-1-18 6-24 13-21-9-46 6-46 31 0 20 18 37 39 34 21-4 30-20 27-37 12 0 21-8 22-18 2-11-8-22-18-23z"/><path class="arc-cream" d="M112 125a15 15 0 1 1-30 0 15 15 0 1 1 30 0"/><path class="arc-lime" d="M144 99c17-8 41 5 41 26 0 23-26 39-46 25-16-11-16-32-3-45z"/><path class="arc-cream" d="M169 125a13 13 0 1 1-26 0 13 13 0 1 1 26 0"/><circle class="arc-cream" cx="133" cy="96" r="6"/>'
  : counterBrandShell(kind);
 return '<svg class="counter-arcade-drawing" viewBox="0 0 248 224" data-brand-art="'+kind+'" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="5.6" stroke-linecap="round" stroke-linejoin="round"><path class="arc-track" d="M33 193h179M43 198h145"/><path d="M19 93h27M30 80h24M197 85h29M201 100h35M17 141h20"/><g class="arc-character" transform="rotate(-10 124 102)">'+shell+'<path d="M82 112 57 113 48 94m125 15 24-5 9-19"/><path class="arc-cream" d="M37 87q2-9 11-7l7 10-5 11-11-2zm163-9 9-8 9 2 3 10-7 9-13-3z"/><path d="M112 153l-9 19-16 7m62-25 16 17 10 6"/><path class="arc-lime" d="M89 166l13 6 1 12H76l1-8zm77 1 12 6 7 11h-27l-5-7z"/><path class="arc-coral" d="M53 182q6 8 20 8h100q15 0 23-8l-5 11q-5 7-20 7H73q-15 0-20-10z"/><circle class="arc-cream" cx="86" cy="206" r="7"/><circle class="arc-cream" cx="164" cy="206" r="7"/></g><path class="arc-lime" d="m218 31 4 11 11 3-11 5-4 10-4-10-10-5 10-3zM27 29l3 7 8 3-8 3-3 7-3-7-8-3 8-3z"/></g></svg>';
}
