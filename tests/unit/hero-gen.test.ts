// v3.2: every card the designer can make (8 kinds x 8 colour presets x 12 symbols x 4..12 stamps) gets a valid Wallet
// hero: either the pre-rendered theme art or the Worker-generated PNG. Before v3.2, every design except two had no
// hero at all (Ram's pet-groomer pass looked bare next to the barber test card).
import { describe, expect, it } from 'vitest';
import { GoogleWalletProvider } from '../../src/worker/wallet/google';
import { genHeroResponse, genSpecFor, genUrl, genFile, parseGenFile, renderHeroPng, drawHero, GEN_W, GEN_H, genLayout, HERO_PATTERNS } from '../../src/worker/wallet/hero-gen';
import { patternById } from '../../src/shared/schemas/design';
import { PRESETS, STAMP_SYMBOLS } from '../../src/shared/schemas/design';
import { PROGRAM_KINDS } from '../../src/shared/schemas/programs';
import { cardView } from '../../src/shared/rules';
import type { ProgramSnapshot } from '../../src/worker/wallet/provider';

const provider = new GoogleWalletProvider({ issuerId: '3388000000000000001', saEmail: 'x@y.iam.gserviceaccount.com', saKey: 'unused', envTag: 'stg', origin: 'https://perks.test' });
const snap = (kind: string, cardColor: string, stampColor: string, symbol: string, stamps: number, photo = false): ProgramSnapshot => ({
  tenantId: 'ten_a', programId: 'prg_b', revisionId: 'rev_1', revision: 1, template: 'beauty', shopName: 'Waggy Tails', accent: stampColor, stampIcon: 'mark',
  stampsRequired: stamps, rewardText: 'A free nail trim', rewardTerms: 'One stamp per paid visit.', bookingUrl: null, logoUrl: null, privacyUrl: 'https://perks.test/privacy',
  wallet: { kind, cardName: null, cardColor, stampColor, symbol, fallbackLogoUrl: `https://perks.test/brand/wallet/logo-${symbol}.png`, heroImageUrl: photo ? 'https://perks.test/brand/wallet/hero-crt.jpg' : null, website: null, reviewUrl: null, address: null, hours: null, locations: [] },
});
const heroOk = (h: any) => {
  expect(h, 'hero present').toBeTruthy();
  const u = new URL(h.sourceUri.uri);
  expect(u.protocol).toBe('https:');
  expect(u.search + u.hash + u.username).toBe('');
  if (u.pathname.startsWith('/brand/wallet/gen/v1/')) expect(parseGenFile(u.pathname.split('/').pop()!)).not.toBeNull();
  else if (u.pathname.startsWith('/brand/wallet/gen/v2/')) expect(parseGenFile(u.pathname.split('/').pop()!, 'v2')).not.toBeNull();
  else expect(u.pathname).toMatch(/^\/brand\/wallet\/(themes\/[a-z0-9-]+\/huhperks-rings-\d\d\.png|hero-[a-z]+\.jpg)$/);
  expect(h.contentDescription.defaultValue.value.length).toBeGreaterThan(0);
};

describe('generated Wallet hero', () => {
  it('every designer kind x preset x symbol x stamp count yields a valid class + object hero', () => {
    let n = 0;
    for (const kind of PROGRAM_KINDS) for (const pr of PRESETS) for (const sym of STAMP_SYMBOLS) for (let stamps = 4; stamps <= 12; stamps += kind === 'stamps' ? 1 : 4) {
      const p = snap(kind, pr.card, pr.stamp, sym, stamps, sym === 'leaf');
      const c = provider.classBody(p) as any;
      heroOk(c.heroImage);
      for (const filled of [0, Math.floor(stamps / 2), stamps]) {
        const o = provider.objectBody(p, { tenantId: 'ten_a', memberId: 'mbr_c', memberCode: 'HPABCDEFGHJK', stamps: filled, version: 1, view: cardView(filled, stamps) }) as any;
        // stamp kinds always carry their own balance hero; non-stamp kinds with a photo let the class banner show
        if (kind === 'stamps' || kind === 'spin' || sym !== 'leaf') heroOk(o.heroImage);
        else expect(o.heroImage).toBeNull();
        n++;
      }
    }
    expect(n).toBeGreaterThan(2000);
  });

  it("Ram's groomer design (forest, paw, 6 stamps) gets a stamp hero for 0..6", () => {
    for (let f = 0; f <= 6; f++) {
      const s = genSpecFor({ kind: 'stamps', cardColor: '#0F3B2E', stampColor: '#B8F000', symbol: 'paw' }, 6, f)!;
      expect(genUrl('https://x.test', s)).toBe(`https://x.test/brand/wallet/gen/v1/s-0f3b2e-b8f000-paw-6-${f}.png`);
    }
  });

  it('only exact canonical specs are served (no path tricks, no out-of-range balances)', async () => {
    for (const bad of ['s-0f3b2e-b8f000-paw-6-7.png', 's-0f3b2e-b8f000-paw-3-0.png', 's-0F3B2E-b8f000-paw-6-0.png', 's-0f3b2e-b8f000-cat-6-0.png', 's-0f3b2e-b8f000-paw-06-0.png', 'b-0f3b2e-b8f000-paw-6-0.png', '../x.png', 's-0f3b2e-b8f000-paw-6-0.png?x=1'])
      expect(parseGenFile(bad), bad).toBeNull();
    expect(await genHeroResponse('/brand/wallet/gen/v1/s-0f3b2e-b8f000-paw-6-7.png')).toBeNull();
    expect(await genHeroResponse('/brand/wallet/gen/v2/s-0f3b2e-b8f000-paw-6-1.png')).toBeNull();
  });

  it('renders a real 1032x812 PNG (Google hero size), no text, stamps centred, clear padding', async () => {
    const png = await renderHeroPng(parseGenFile('s-0f3b2e-b8f000-paw-6-6.png')!);
    expect([...png.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const dv = new DataView(png.buffer, png.byteOffset);
    expect(dv.getUint32(16)).toBe(GEN_W);
    expect(dv.getUint32(20)).toBe(GEN_H);
    expect(png.length).toBeLessThan(80_000);
    for (const total of [4, 6, 8, 9, 12]) {
      const L = genLayout(total);
      const ys = L.slots.map((s) => s.y), xs = L.slots.map((s) => s.x);
      expect(Math.min(...ys) - L.r).toBeGreaterThanOrEqual(150); // >= 20dp padding top/bottom at any scale
      expect(GEN_H - (Math.max(...ys) + L.r)).toBeGreaterThanOrEqual(150);
      expect(Math.abs((Math.min(...xs) + Math.max(...xs)) / 2 - GEN_W / 2)).toBeLessThan(1);
    }
  });

  it('the full card differs from one-to-go (reward-ready halo), and a filled slot uses the stamp colour', () => {
    const a = drawHero(parseGenFile('s-111111-b8f000-cup-8-7.png')!);
    const b = drawHero(parseGenFile('s-111111-b8f000-cup-8-8.png')!);
    let diff = 0;
    for (let i = 0; i < a.px.length; i++) if (a.pal[a.px[i]!]!.join() !== b.pal[b.px[i]!]!.join()) diff++;
    expect(diff).toBeGreaterThan(5000);
    const L = genLayout(8);
    const s0 = L.slots[0]!;
    expect(a.pal[a.px[Math.round(s0.y - L.r * 0.8) * GEN_W + Math.round(s0.x)]!]).toEqual([184, 240, 0]);
  });

  it('the image response is public, immutable and cross-origin (Google fetches it)', async () => {
    const r = (await genHeroResponse('/brand/wallet/gen/v1/b-3b1f4a-d6336c-heart-1-0.png'))!;
    expect(r.headers.get('content-type')).toBe('image/png');
    expect(r.headers.get('cache-control')).toContain('immutable');
    expect(r.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
  });
});

// v3.2 hero layering (chatgpt/wallet-layering on main): the chosen line pattern is drawn under the stamps.
describe('generated Wallet hero v2: the designer pattern layered under the stamps', () => {
  const base = { kind: 'stamps', cardColor: '#1B2A41', stampColor: '#E9B44C', symbol: 'car' };
  it('every pattern generator and every stamp symbol (incl. bag, gift, cloche, car) gets a canonical v2 URL that serves a PNG', async () => {
    for (const gen of HERO_PATTERNS) {
      const s = genSpecFor({ ...base, pattern: gen, lineColor: '#E9B44C', lineOpacity: 30 }, 8, 3)!;
      const url = genUrl('https://x.test', s);
      expect(url).toBe(`https://x.test/brand/wallet/gen/v2/s-1b2a41-e9b44c-car-8-3-${gen}-e9b44c-30.png`);
      const r = await genHeroResponse(new URL(url).pathname);
      expect(r?.headers.get('content-type')).toBe('image/png');
    }
    for (const sym of STAMP_SYMBOLS) expect(parseGenFile(genFile(genSpecFor({ ...base, symbol: sym, pattern: 'grid' }, 6, 1)!), 'v2')?.symbol).toBe(sym);
    expect(STAMP_SYMBOLS).toEqual(expect.arrayContaining(['bag', 'gift', 'cloche', 'car']));
  });
  it('v1 URLs (passes already saved) still render unchanged; no pattern info stays v1', async () => {
    expect(genUrl('https://x.test', genSpecFor(base, 8, 3)!)).toContain('/gen/v1/');
    expect(await genHeroResponse('/brand/wallet/gen/v1/s-0f3b2e-b8f000-paw-6-1.png')).not.toBeNull();
  });
  it('rejects unknown patterns, out-of-range intensity and non-canonical v2 names', () => {
    for (const bad of ['s-1b2a41-e9b44c-car-8-3-waves-e9b44c-30.png', 's-1b2a41-e9b44c-car-8-3-grid-e9b44c-99.png', 's-1b2a41-e9b44c-car-8-3-grid-e9b44c-1.png', 's-1b2a41-e9b44c-car-8-3-grid-E9B44C-30.png', 's-1b2a41-e9b44c-car-8-3-grid-e9b44c-030.png'])
      expect(parseGenFile(bad, 'v2'), bad).toBeNull();
  });
  it('the pattern really reaches the pixels: grid differs from none, and lines use the chosen colour at the chosen intensity', () => {
    const none = drawHero(parseGenFile('s-1b2a41-e9b44c-car-8-3-none-e9b44c-30.png', 'v2')!);
    const grid = drawHero(parseGenFile('s-1b2a41-e9b44c-car-8-3-grid-ff0000-80.png', 'v2')!);
    let diff = 0, reddish = 0;
    for (let i = 0; i < none.px.length; i += 7) {
      const a = none.pal[none.px[i]!]!, b = grid.pal[grid.px[i]!]!;
      if (a.join() !== b.join()) diff++;
      if (b[0] > 150 && b[1] < 90) reddish++;
    }
    expect(diff).toBeGreaterThan(1000);
    expect(reddish).toBeGreaterThan(500);
  });
  it('heroPatternOf follows the card: Original artwork keeps its own line colour, match-stamp uses the stamp colour', async () => {
    const { heroPatternOf } = await import('../../src/worker/services/programs');
    const { parseDesign } = await import('../../src/shared/schemas/design');
    const d = (x: object) => { const r = parseDesign(x); if (!r.ok) throw new Error('bad design'); return r.value; };
    expect(heroPatternOf(d({ pattern: 'legacy' })).line).toBe(patternById('legacy').fixed!.line);
    expect(heroPatternOf(d({ pattern: 'maze', stampColor: '#2D6BFF', lineSame: true }))).toMatchObject({ generator: 'maze', line: '#2D6BFF' });
    expect(heroPatternOf(d({ pattern: 'grid', lineSame: false, lineColor: '#FF5A1F', lineOpacity: 40 }))).toEqual({ generator: 'grid', line: '#FF5A1F', opacity: 40 });
  });
  it('prototype looks (Arcade, Paper, After Hours, Titanium) are data and every one is a valid design', async () => {
    const { BACKGROUNDS, parseDesign } = await import('../../src/shared/schemas/design');
    expect(BACKGROUNDS.looks.map((l) => l.label)).toEqual(['Arcade', 'Paper', 'After Hours', 'Titanium']);
    for (const l of BACKGROUNDS.looks) {
      const r = parseDesign({ cardColor: l.card, stampColor: l.stamp ?? '#B8F000', background: l.background, ...(l.pattern ? { pattern: l.pattern } : {}), ...(l.photo ? { photo: l.photo } : {}), lineOpacity: l.lineOpacity });
      expect(r.ok, l.id).toBe(true);
    }
  });
});

// design pass 1 (P5): stamp faces and the watermark in the generated hero (v3 file names)
import { decodePng } from '../../src/worker/wallet/png-decode';
import { encodePng as enc } from '../../src/worker/wallet/hero-gen';
describe('v3 hero: name initials, logo stamps, watermark', () => {
  it('parses only canonical v3 names, and never one that adds nothing to v1/v2', () => {
    const ok = ['s-111111-d5ff39-cup-6-3-rings-d5ff39-30-i-0-FO.png', 's-111111-d5ff39-cup-6-3-v1-000000-0-s-1-x.png', 's-111111-d5ff39-cup-6-3-grid-d5ff39-30-l-1-ast_AAAAAAAAAAAAAAAAAAAAAA.png', 'b-111111-d5ff39-cup-1-0-v1-000000-0-i-1-A.png'];
    for (const f of ok) expect(parseGenFile(f, 'v3'), f).not.toBeNull();
    const bad = ['s-111111-d5ff39-cup-6-3-rings-d5ff39-30-s-0-x.png', 's-111111-d5ff39-cup-6-3-rings-d5ff39-30-i-0-fo.png', 's-111111-d5ff39-cup-6-3-rings-d5ff39-30-i-0-ABC.png', 's-111111-d5ff39-cup-6-3-rings-d5ff39-30-l-0-ast_short.png', 's-111111-d5ff39-cup-6-3-rings-d5ff39-30-s-1-FO.png', 's-111111-d5ff39-cup-6-3-nope-d5ff39-30-i-0-FO.png'];
    for (const f of bad) expect(parseGenFile(f, 'v3'), f).toBeNull();
  });
  it('initials and watermark change the picture; a logo PNG is decoded and drawn; an unreadable logo falls back to the symbol', async () => {
    const plain = drawHero(parseGenFile('s-111111-d5ff39-cup-6-3-rings-d5ff39-30.png', 'v2')!);
    const ini = drawHero(parseGenFile('s-111111-d5ff39-cup-6-3-rings-d5ff39-30-i-0-FO.png', 'v3')!);
    const wm = drawHero(parseGenFile('s-111111-d5ff39-cup-6-3-rings-d5ff39-30-s-1-x.png', 'v3')!);
    expect(Buffer.compare(Buffer.from(ini.px), Buffer.from(plain.px))).not.toBe(0);
    expect(Buffer.compare(Buffer.from(wm.px), Buffer.from(plain.px))).not.toBe(0);
    // a 64x64 red/blue logo as a real PNG
    const px = new Uint8Array(64 * 64).map((_, i) => ((i % 64) < 32 ? 0 : 1));
    const png = await enc([[220, 30, 30], [30, 30, 220]], px, 64, 64);
    const bmp = (await decodePng(png))!;
    expect([bmp.w, bmp.h, bmp.rgba[0], bmp.rgba[2], bmp.rgba[63 * 4 + 2]]).toEqual([64, 64, 220, 30, 220]);
    const spec = parseGenFile('s-111111-d5ff39-cup-6-3-rings-d5ff39-30-l-0-ast_AAAAAAAAAAAAAAAAAAAAAA.png', 'v3')!;
    const withLogo = drawHero(spec, new Map([['ast_AAAAAAAAAAAAAAAAAAAAAA', bmp]]));
    expect(withLogo.pal.some(([r, g, b]) => r > 200 && g < 50 && b < 50)).toBe(true);
    const fallback = drawHero(spec);
    expect(Buffer.compare(Buffer.from(fallback.px), Buffer.from(plain.px))).toBe(0); // symbol face, nothing else added
    const res = await genHeroResponse('/brand/wallet/gen/v3/s-111111-d5ff39-cup-6-3-rings-d5ff39-30-l-0-ast_AAAAAAAAAAAAAAAAAAAAAA.png', async () => png);
    expect(res!.status).toBe(200);
    expect(await decodePng(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});
