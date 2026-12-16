// Prepare a LottieFiles free animation (Lottie Simple License) for HuhPerks: drop layers we do not use, strip
// editor-only metadata, round numbers, and write public/lottie/<name>.json. Colours are NOT changed here: the player
// wrapper (src/web/lib/lottie.ts) maps each original colour to a theme token at run time (src/web/lib/lottie-manifest.ts).
//
//   node scripts/lottie-prep.mjs <source.json | source.lottie> <name> [--drop-layer=<ind>,...] [--drop-assets]
//
// Sources, authors, source hashes and the exact prep command per file are in public/lottie/ATTRIBUTION.md. Re-running on
// the same source gives the same file. Download sources by hand from their public pages: this script never fetches.
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const [src, name, ...flags] = process.argv.slice(2);
if (!src || !/^[a-z][a-z0-9-]{1,30}$/.test(name ?? '')) {
  console.error('usage: node scripts/lottie-prep.mjs <source.json|source.lottie> <name> [--drop-layer=2,5] [--drop-assets]');
  process.exit(2);
}
const opt = Object.fromEntries(flags.map((f) => f.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? true]));
let text;
if (src.endsWith('.lottie')) {
  // a .lottie is a zip: animations/<id>.json (v1) or a/<id>.json (v2)
  const dir = mkdtempSync(join(tmpdir(), 'lottie-'));
  execFileSync('unzip', ['-q', '-o', src, '-d', dir]);
  const list = execFileSync('find', [dir, '-name', '*.json', '!', '-name', 'manifest.json']).toString().trim().split('\n');
  const anim = list.find((p) => /\/(animations|a)\//.test(p));
  if (!anim) throw new Error('no animation json in ' + src);
  text = readFileSync(anim, 'utf8');
} else text = readFileSync(src, 'utf8');
const a = JSON.parse(text);

const drop = new Set(String(opt['drop-layer'] ?? '').split(',').filter(Boolean).map(Number));
if (drop.size) a.layers = a.layers.filter((l) => !drop.has(l.ind));
if (opt['drop-assets']) {
  const used = new Set(a.layers.map((l) => l.refId).filter(Boolean));
  a.assets = (a.assets ?? []).filter((x) => used.has(x.id));
}
const embeddedImages = (a.assets ?? []).filter((x) => x.p && !x.layers);
if (embeddedImages.length) throw new Error('raster images inside the animation are not allowed (size, recolouring)');
if (/"x":"/.test(JSON.stringify(a))) throw new Error('expressions found: lottie_light cannot run them (and they need eval)');

const META = new Set(['nm', 'mn', 'cl', 'ln', 'hd_', 'meta', 'markers', 'props', 'chars', 'fonts']);
const round = (v) => (Number.isInteger(v) ? v : Math.round(v * 1000) / 1000);
function clean(o, top = false) {
  if (Array.isArray(o)) return o.map((x) => clean(x));
  if (o && typeof o === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(o)) {
      if (META.has(k) && !(top && k === 'nm')) continue;
      out[k] = clean(v);
    }
    return out;
  }
  return typeof o === 'number' ? round(o) : o;
}
const out = clean(a, true);
out.nm = name;
const json = JSON.stringify(out);
writeFileSync(`public/lottie/${name}.json`, json + '\n');

const colours = new Map();
(function walk(o) {
  if (Array.isArray(o)) return o.forEach(walk);
  if (!o || typeof o !== 'object') return;
  if ((o.ty === 'fl' || o.ty === 'st') && o.c?.a === 0 && Array.isArray(o.c.k)) {
    const hex = '#' + o.c.k.slice(0, 3).map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('');
    colours.set(hex, (colours.get(hex) ?? 0) + 1);
  }
  Object.values(o).forEach(walk);
})(out);
console.log(JSON.stringify({ name, bytes: json.length, seconds: +((out.op - out.ip) / out.fr).toFixed(2), size: `${out.w}x${out.h}`, colours: Object.fromEntries(colours) }));
