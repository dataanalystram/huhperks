import { Buffer } from 'node:buffer';
import { Resvg, initWasm } from '@resvg/resvg-wasm';
import rendererWasm from '@resvg/resvg-wasm/index_bg.wasm';
import { photoHeroPath } from '../../shared/schemas/design';
import { googleArtRequest, googleArtSvg } from './google-art-spec';

let ready: Promise<void> | undefined;
const FONTS = ['/fonts/figtree-latin-800-normal.woff2', '/fonts/figtree-latin-900-normal.woff2'];
let cachedFonts: Uint8Array[] | undefined;
type Asset = { bytes: Uint8Array; mime: string };
type Load = (path: string) => Promise<Asset | null>;
const asData = (asset: Asset) => 'data:' + asset.mime + ';base64,' + Buffer.from(asset.bytes).toString('base64');

/** The same SVG as the dashboard, converted for Google only. The pass still owns its native barcode and fields. */
export async function googleArtResponse(path: string, load: Load): Promise<Response | null> {
  const requested = googleArtRequest(path);
  if (!requested) return null;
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
  if (!fonts.length) return new Response('Artwork fonts unavailable', { status: 503 });
  if (design.background === 'photo' && !photo) return new Response('Artwork photo unavailable', { status: 503 });
  const logoData = logo && /^image\/(?:png|jpeg)$/.test(logo.mime) ? asData(logo) : undefined;
  const svg = googleArtSvg(requested, logoData)
    .replace('<svg ', '<svg xmlns:xlink="http://www.w3.org/1999/xlink" ')
    .replace(/(<svg\b[^>]*?) viewBox="0 0 480 185"/, (_, tag) => tag + (requested.kind === 'challenge' ? '' : ' xmlns="http://www.w3.org/2000/svg"') + ' width="480" height="185" viewBox="0 0 480 185"')
    .replaceAll('font-family="system-ui,sans-serif"', 'font-family="Figtree"')
    .replaceAll(' data-artwork-photo ', ' data-artwork-photo="" ')
    .replaceAll(' href="', ' xlink:href="')
    .replace(/xlink:href="\/brand\/bg\/[^"]+"/g, photo ? 'xlink:href="' + asData(photo) + '"' : 'xlink:href=""');
  await (ready ??= initWasm(rendererWasm).catch(e => { ready = undefined; throw e; }));
  const r = new Resvg(svg, { fitTo: { mode: 'width', value: 1920 }, font: { fontBuffers: fonts, defaultFontFamily: 'Figtree' } });
  try {
    const raster = r.render();
    try {
      // Copy out of WASM memory before freeing; never leak render buffers across requests.
      const bytes = new Uint8Array(raster.asPng());
      return new Response(bytes, { headers: {
        'content-type': 'image/png', 'cache-control': 'public, max-age=31536000, immutable',
        'cross-origin-resource-policy': 'cross-origin', 'x-content-type-options': 'nosniff',
      } });
    } finally { raster.free(); }
  } finally { r.free(); }
}
