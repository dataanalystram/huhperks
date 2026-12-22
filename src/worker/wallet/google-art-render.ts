import { Buffer } from 'node:buffer';
import { Resvg, initWasm } from '@resvg/resvg-wasm';
import rendererWasm from '@resvg/resvg-wasm/index_bg.wasm';
import { photoHeroPath } from '../../shared/schemas/design';
import { googleArtRequest, googleArtSvg } from './google-art-spec';
import { smallLogo } from './google-art-logo';
import { oneAtATime, type ArtStore } from './google-art-store';

/**
 * QA 21 Dec 2026 (P0): Google's recommended hero width. The art was drawn at 1920 px, which on a cold cache cost
 * ~1.1 s CPU and ~110 MB for a logo + photo + gift card and ended in Cloudflare 1102 (Free plan limits). 1032 px is
 * what Google shows and cuts the raster work ~3.5x. Bump ART_KEY whenever the output changes, so stored PNGs are redrawn.
 */
export const GOOGLE_ART_WIDTH = 1032;
export const ART_KEY = 'w1032-1:';

let ready: Promise<void> | undefined;
const FONTS = ['/fonts/figtree-latin-800-normal.woff2', '/fonts/figtree-latin-900-normal.woff2'];
let cachedFonts: Uint8Array[] | undefined;
type Asset = { bytes: Uint8Array; mime: string };
type Load = (path: string) => Promise<Asset | null>;
type Requested = NonNullable<ReturnType<typeof googleArtRequest>>;
const asData = (asset: Asset) => 'data:' + asset.mime + ';base64,' + Buffer.from(asset.bytes).toString('base64');
const HEADERS = {
  'content-type': 'image/png', 'cache-control': 'public, max-age=31536000, immutable',
  'cross-origin-resource-policy': 'cross-origin', 'x-content-type-options': 'nosniff',
};
const pngResponse = (bytes: Uint8Array) => new Response(bytes as Uint8Array<ArrayBuffer>, { headers: HEADERS });
/** Never cached (index.ts caches ok answers only); Google and the outbox try again later. */
const unavailable = (why: string) => new Response(why, { status: 503, headers: { 'retry-after': '30', 'cache-control': 'no-store' } });

/**
 * The same SVG as the dashboard, converted for Google only. The pass still owns its native barcode and fields.
 * Order: stored PNG (D1) -> draw (one render at a time per isolate) -> store. `store` is optional (tests, tools).
 */
export async function googleArtResponse(path: string, load: Load, store?: ArtStore): Promise<Response | null> {
  const requested = googleArtRequest(path);
  if (!requested) return null;
  const key = ART_KEY + path;
  const stored = await store?.get(key);
  if (stored) return pngResponse(stored);
  return oneAtATime(async () => {
    // Another request in this isolate may have drawn it while this one waited.
    const again = await store?.get(key);
    if (again) return pngResponse(again);
    const png = await renderGoogleArt(requested, load);
    if (!(png instanceof Uint8Array)) return png;
    await store?.put(key, png);
    return pngResponse(png);
  });
}

/** The compact artwork's SVG with fonts, logo (shrunk) and photo inlined, ready for resvg. */
export async function googleArtRasterSvg(requested: Requested, load: Load): Promise<{ svg: string; fonts: Uint8Array[] } | Response> {
  const { design, spec } = requested;
  const [fonts, logo, photo] = await Promise.all([
    cachedFonts ?? Promise.all(FONTS.map(f => load(f))).then(files => {
      const loaded = files.flatMap(file => file ? [file.bytes] : []);
      if (loaded.length) cachedFonts = loaded;
      return loaded;
    }),
    spec.face === 'logo' && spec.mark ? load('/media/' + spec.mark) : null,
    design.background === 'photo' ? load(photoHeroPath(design.photo)) : null,
  ]);
  if (!fonts.length) return unavailable('Artwork fonts unavailable');
  if (design.background === 'photo' && !photo) return unavailable('Artwork photo unavailable');
  const small = logo && /^image\/(?:png|jpeg)$/.test(logo.mime) ? await smallLogo(logo) : null;
  const logoData = small ? asData(small) : undefined;
  const svg = googleArtSvg(requested, logoData)
    .replace('<svg ', '<svg xmlns:xlink="http://www.w3.org/1999/xlink" ')
    .replace(/(<svg\b[^>]*?) viewBox="0 0 480 185"/, (_, tag) => tag + (requested.kind === 'challenge' ? '' : ' xmlns="http://www.w3.org/2000/svg"') + ' width="480" height="185" viewBox="0 0 480 185"')
    .replaceAll('font-family="system-ui,sans-serif"', 'font-family="Figtree"')
    .replaceAll(' data-artwork-photo ', ' data-artwork-photo="" ')
    .replaceAll(' href="', ' xlink:href="')
    .replace(/xlink:href="\/brand\/bg\/[^"]+"/g, photo ? 'xlink:href="' + asData(photo) + '"' : 'xlink:href=""');
  return { svg, fonts };
}

export async function renderGoogleArt(requested: Requested, load: Load, width = GOOGLE_ART_WIDTH): Promise<Uint8Array | Response> {
  const prepared = await googleArtRasterSvg(requested, load);
  if (prepared instanceof Response) return prepared;
  await (ready ??= initWasm(rendererWasm).catch(e => { ready = undefined; throw e; }));
  // Hotfix 22 Dec 2026: keep resvg's default (quality) image filter so the compact look is unchanged; the draw happens
  // once per variant (D1 store), so the ~30% speed-up of optimizeSpeed is not worth a look change.
  const r = new Resvg(prepared.svg, { fitTo: { mode: 'width', value: width }, font: { fontBuffers: prepared.fonts, defaultFontFamily: 'Figtree' } });
  try {
    const raster = r.render();
    // Copy out of WASM memory before freeing; never leak render buffers across requests.
    try { return new Uint8Array(raster.asPng()); } finally { raster.free(); }
  } finally { r.free(); }
}
