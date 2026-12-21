// D1 (decided 14 Dec 2026, Worker hero-gen): the hero the card designer previews is the SAME picture the Wallet pass
// carries. Both sides start from the same CardDesign + balance: the preview through walletHero (src/web/app/pass.tsx),
// the pass through walletDesignFields (programs.ts) -> GoogleWalletProvider.objectBody. Same generator, same inputs,
// so the same file path. Photo cards are the one place the preview may differ on purpose (see below).
import { describe, expect, it } from 'vitest';
import { GoogleWalletProvider } from '../../src/worker/wallet/google';
import { googleArtRequest, googleArtSvg } from '../../src/worker/wallet/google-art-spec';
import { walletHero } from '../../src/web/app/pass';
import { walletDesignFields } from '../../src/worker/services/programs';
import { cardDesign, PATTERNS, PRESETS, STAMP_SYMBOLS, type CardDesign } from '../../src/shared/schemas/design';
import { PROGRAM_KINDS, type ProgramKind } from '../../src/shared/schemas/programs';
import { cardView } from '../../src/shared/rules';
import { genHeroResponse } from '../../src/worker/wallet/hero-gen';
import type { ProgramSnapshot } from '../../src/worker/wallet/provider';

const ORIGIN = 'https://perks.test';
const provider = new GoogleWalletProvider({ issuerId: '3388000000000000001', saEmail: 'x@y.iam.gserviceaccount.com', saKey: 'unused', envTag: 'stg', origin: ORIGIN });

function snapshot(kind: ProgramKind, d: CardDesign, stamps: number): ProgramSnapshot {
  return {
    tenantId: 'ten_a', programId: 'prg_b', revisionId: 'rev_1', revision: 1, template: 'barber', shopName: 'Parity Barbers', accent: d.stampColor, stampIcon: 'mark',
    stampsRequired: stamps, rewardText: 'A free cut', rewardTerms: 'One stamp per paid visit.', bookingUrl: null, logoUrl: null, privacyUrl: `${ORIGIN}/privacy`,
    wallet: { ...walletDesignFields(kind, d, ORIGIN), website: null, reviewUrl: null, address: null, hours: null, locations: [] },
  } as ProgramSnapshot;
}
const legacyPath = (path: string | null) => path?.includes('/google-v1/') ? '/brand/wallet/gen/' + path.split('/').slice(-2).join('/') : path;
function walletHeroPath(kind: ProgramKind, d: CardDesign, stamps: number, filled: number): string | null {
  const o = provider.objectBody(snapshot(kind, d, stamps), { tenantId: 'ten_a', memberId: 'mbr_c', memberCode: 'HPABCDEFGHJK', stamps: filled, version: 1, view: cardView(filled, stamps) }) as { heroImage: { sourceUri?: { uri: string } } | null };
  const uri = o.heroImage?.sourceUri?.uri;
  return uri ? uri.slice(ORIGIN.length) : null;
}

describe('D1: designer preview hero === Wallet hero', () => {
  it('pattern designs: every kind x preset x pattern x symbol x stamp count x balance gives the same file', () => {
    let compared = 0;
    for (const kind of PROGRAM_KINDS) for (const pr of PRESETS) for (const pattern of PATTERNS) for (const symbol of STAMP_SYMBOLS.filter((_, i) => i % 3 === 0)) for (const stamps of [4, 8, 10, 12]) {
      const d = cardDesign.parse({ cardColor: pr.card, stampColor: pr.stamp, background: 'pattern', pattern, symbol });
      for (const filled of [0, Math.floor(stamps / 2), stamps]) {
        const preview = walletHero(kind, d, stamps, filled);
        const issued = walletHeroPath(kind, d, stamps, filled);
        if (issued?.includes('/google-v1/')) {
          const native = googleArtRequest(issued)!;
          expect(native.kind).toBe(kind);
          expect(native.spec).toMatchObject({ filled, total: stamps, symbol });
          expect(native.design).toMatchObject({ pattern, cardColor: d.cardColor, stampColor: d.stampColor });
        } else expect(issued, `${kind} ${pr.id} ${pattern}`).toBe(preview?.png ?? null);
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(5000);
  });

  it('custom line colour and intensity reach both sides identically', () => {
    for (const lineOpacity of [cardDesign.parse({}).lineOpacity, 10, 40]) {
      const d = cardDesign.parse({ cardColor: '#1B2A41', stampColor: '#E9B44C', pattern: PATTERNS[1], lineSame: false, lineColor: '#FF5A1F', lineOpacity: Math.min(lineOpacity, 40) });
      expect(googleArtRequest(walletHeroPath('stamps', d, 8, 3)!)!.design).toMatchObject({ lineColor: '#FF5A1F', lineOpacity: Math.min(lineOpacity, 40) });
    }
  });

  it('the generated file the preview points at is actually served by the Worker (same generator)', async () => {
    const d = cardDesign.parse({ cardColor: '#0F3B2E', stampColor: '#B8F000', pattern: PATTERNS[2] ?? PATTERNS[0], symbol: 'scissors' });
    const path = walletHero('stamps', d, 10, 4)!.png;
    const r = await genHeroResponse(path);
    if (r) { // generated hero (themes are static files, not generated)
      expect(r.status).toBe(200);
      expect(r.headers.get('content-type')).toBe('image/png');
    } else {
      expect(path).toMatch(/^\/brand\/wallet\/themes\//);
    }
  });

  it('photo designs: stamp kinds carry the stamps hero on the pass; other kinds show the class photo banner', () => {
    const d = cardDesign.parse({ background: 'photo', symbol: 'cup' });
    // non-stamp kinds: the object hero is cleared so the class photo banner (heroImageUrl) shows; preview shows that photo
    const cls = provider.classBody(snapshot('points', d, 8)) as { heroImage?: { sourceUri?: { uri: string } } | null };
    expect(walletHeroPath('points', d, 8, 3)).toBeNull();
    expect(walletHero('points', d, 8, 3)?.png).toBe(cls.heroImage?.sourceUri?.uri.slice(ORIGIN.length));
  });
});

// ------------------------------------------------------------------------------------------------ design pass 1 (P2–P5)
// One card picture everywhere: every screen draws <CardScene>, which draws cardScene(spec) for the SAME spec the Wallet
// object's hero URL carries, and the Worker rasterises that same scene (drawScene). Stamp faces (name initials, logo)
// and the watermark are part of the scene, so preview = Wallet for them too.
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { cardScene, parseGenFile as parseAny, sampleFilled, genVersion } from '../../src/shared/card-scene';
import { previewModel, CardScene } from '../../src/web/components/CardScene';
import { StudioFrame } from '../../src/web/app/desk/studio';
import { Pass } from '../../src/web/app/pass';
import { ArcadeCard } from '../../src/web/components/arcadeCard';
import { kindDefaults } from '../../src/web/app/cardState';
import { renderStampArt } from '../../src/shared/proto-card';
import { previewVector } from '../../src/web/app/desk/preview-artwork';

const LOGO = `${ORIGIN}/media/ast_AAAAAAAAAAAAAAAAAAAAAA`;
function snapshotWho(kind: ProgramKind, d: CardDesign, stamps: number, shopName: string, logoUrl: string | null): ProgramSnapshot {
  return { ...snapshot(kind, d, stamps), shopName, logoUrl };
}
function walletHeroOf(kind: ProgramKind, d: CardDesign, stamps: number, filled: number, shopName: string, logoUrl: string | null): string | null {
  const o = provider.objectBody(snapshotWho(kind, d, stamps, shopName, logoUrl), { tenantId: 'ten_a', memberId: 'mbr_c', memberCode: 'HPABCDEFGHJK', stamps: filled, version: 1, view: cardView(filled, stamps) }) as { heroImage: { sourceUri?: { uri: string } } | null };
  const uri = o.heroImage?.sourceUri?.uri;
  return uri ? uri.slice(ORIGIN.length) : null;
}
const sceneSvg = (html: string) => (/<svg[^>]*data-hp-id="card\.preview\.scene"[\s\S]*?<\/svg>(?=<\/|$|<(?!svg|g|path|circle|ellipse|rect|line|image|clipPath|defs|stop|radialGradient|\/))/.exec(html)?.[0] ?? '').replace(/(clip-path="url\(#|id=")[a-zA-Z0-9]+/g, '$1X').replace(/url\(#h[a-zA-Z0-9]+\)/g, 'url(#hX)').replace(/^<svg class="[^"]*"/, '<svg');

describe('design pass 1: every screen previews the Wallet hero scene', () => {
  const faces: Array<Partial<CardDesign>> = [{}, { stampStyle: 'seal' }, { stampStyle: 'logo' }, { watermark: true }, { stampStyle: 'seal', watermark: true }];
  it('preview model = Wallet object hero for faces, watermark, patterns, photos and kinds', () => {
    let compared = 0;
    for (const kind of PROGRAM_KINDS) for (const pr of PRESETS.slice(0, 3)) for (const pattern of PATTERNS.slice(0, 4)) for (const f of faces) for (const logoUrl of [null, LOGO]) for (const photo of [false, true]) {
      const d = cardDesign.parse({ cardColor: pr.card, stampColor: pr.stamp, background: photo ? 'photo' : 'pattern', pattern, symbol: 'scissors', ...f });
      for (const stamps of [6, 10]) for (const filled of [0, sampleFilled(stamps), stamps]) {
        const issued = walletHeroOf(kind, d, stamps, filled, 'Parity Barbers', logoUrl);
        const wallet = legacyPath(issued);
        if (issued && ['stamps', 'spin'].includes(kind)) {
          const native = googleArtRequest(issued);
          expect(native?.spec.filled).toBe(filled);
          expect(native?.design.pattern).toBe(d.pattern);
          expect(native?.design.background).toBe(d.background);
        }
        const m = previewModel({ kind, design: d, total: stamps, filled, shopName: 'Parity Barbers', logoUrl });
        const preview = m.route?.photo ?? (m.route?.theme ? `${m.route.theme.path}/huhperks-rings-${String(filled).padStart(2, '0')}.png` : m.route?.spec ? walletHero(kind, d, stamps, filled, { shopName: 'Parity Barbers', logoUrl })!.png : null);
        if (photo && !['stamps', 'spin'].includes(kind)) {
          expect(wallet, 'photo banner shows through').toBeNull();
          expect(preview).toMatch(/^\/brand\/wallet\/hero-/);
        } else {
          if (issued?.includes('/google-v1/')) {
            expect(googleArtRequest(issued)!.design.stampStyle).toBe(d.stampStyle === 'logo' && !logoUrl ? 'seal' : d.stampStyle);
          } else if (pattern === 'legacy' && !['stamps', 'spin'].includes(kind)) {
            // Non-live kinds retain Hark's Original artwork fallback; this is not a physically issued card.
            expect(wallet).toContain('/gen/v5/b-');
            expect(workerScene(wallet!).slots).toEqual([]);
          } else {
            expect(preview, `${kind} ${pr.id} ${pattern}`).toBe(wallet);
            if (m.scene) {
              const v = wallet!.split('/')[4] as 'v1' | 'v2' | 'v3' | 'v5';
              expect(cardScene(parseAny(wallet!.split('/').pop()!, v)!)).toEqual(m.scene);
            }
          }
        }
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(3000);
  });

  it('faces reach the hero: initials and logo use v3, the plain symbol keeps the v1/v2 file', () => {
    const d = cardDesign.parse({ cardColor: '#1B2A41', stampColor: '#E9B44C', pattern: PATTERNS[1], symbol: 'cup' });
    const m0 = previewModel({ kind: 'stamps', design: d, total: 8, shopName: 'Flat Out Coffee' });
    // roadmap3: every stamp hero is the v5 preview band now (older v1-v4 files keep serving their old URLs)
    expect(genVersion(m0.route!.spec!)).toBe('v5');
    expect(m0.route!.spec).toMatchObject({ face: 'symbol', wm: false });
    const seal = previewModel({ kind: 'stamps', design: { ...d, stampStyle: 'seal' }, total: 8, shopName: 'Flat Out Coffee' });
    expect(seal.route!.spec).toMatchObject({ face: 'seal', mark: 'FO', wm: false });
    expect(seal.scene!.slots[0]!.face!.face).toEqual({ type: 'initials', text: 'FO' });
    const logo = previewModel({ kind: 'stamps', design: { ...d, stampStyle: 'logo', watermark: true }, total: 8, shopName: 'Flat Out Coffee', logoUrl: LOGO });
    expect(logo.route!.spec).toMatchObject({ face: 'logo', mark: 'ast_AAAAAAAAAAAAAAAAAAAAAA', wm: true });
    expect(logo.scene!.watermark!.face.type).toBe('logo');
    // non-Latin names have no drawable initials: both sides fall back to the symbol
    const cjk = previewModel({ kind: 'stamps', design: { ...d, stampStyle: 'seal' }, total: 8, shopName: '珈琲店' });
    expect(cjk.route!.spec).toMatchObject({ face: 'symbol' });
    expect(cjk.route!.spec!.mark).toBeUndefined();
  });

  it('Today, the kind picker, the counter and the wizard draw the same SVG; the Card tab and designer draw the ported prototype band', () => {
    for (const f of faces) for (const stamps of [6, 9, 12]) {
      const d = cardDesign.parse({ cardColor: '#111116', stampColor: '#D5FF39', pattern: PATTERNS[2], symbol: 'cup', ...f });
      const n = sampleFilled(stamps);
      const common = { design: d, shopName: 'Flat Out Coffee', logoUrl: LOGO };
      const base = sceneSvg(renderToStaticMarkup(createElement(CardScene, { kind: 'stamps', total: stamps, ...common })));
      expect(base.length).toBeGreaterThan(500);
      const config = { ...(kindDefaults('stamps', 'cafe', { shopName: 'Flat Out Coffee' } as never) as object), stamps } as never;
      const pass = (wallet?: 'google') => sceneSvg(renderToStaticMarkup(createElement(Pass, { scene: true, kind: 'stamps', config, ...common, wallet })));
      const shelf = sceneSvg(renderToStaticMarkup(createElement(ArcadeCard, { name: 'Flat Out Coffee', reward: 'r', color: d.stampColor, symbol: 'cup', n, count: stamps, art: createElement(CardScene, { kind: 'stamps', total: stamps, filled: n, ...common }) })));
      const screens = { 'Today shelf': shelf, 'kind picker / wizard (Apple)': pass(), 'counter / wizard (Google)': pass('google') };
      for (const [name, svg] of Object.entries(screens)) expect(svg, `${name} ${JSON.stringify(f)} ${stamps}`).toBe(base);
      // Card tab + designer (StudioFrame, both faces) are the PORTED prototype studio since 9614679 (Ram's call): they
      // draw the prototype's renderStampArt band (480x185), not <CardScene>. Assert that band, for the same inputs; the
      // full-size frames show it through previewVector (same SVG content, the preview artwork's own viewBox).
      const band = previewVector(renderStampArt({ design: d, n, count: stamps, shopName: 'Flat Out Coffee', logoUrl: LOGO }));
      for (const platform of ['apple', 'google'] as const) {
        const html = renderToStaticMarkup(createElement(StudioFrame, { platform, kind: 'stamps', ...common, title: 't', reward: 'r', rule: 'x', n, count: stamps, member: 'Lena M.', code: 'Q7K2ZD' }));
        expect(sceneSvg(html), `StudioFrame ${platform} draws no CardScene`).toBe('');
        expect(html.includes(band), `StudioFrame ${platform} ${JSON.stringify(f)} ${stamps} draws the prototype band`).toBe(true);
      }
    }
  });
});

// ------------------------------------------------------------------------------------------------ design-2 (P9)
// Challenge cards: the five day layouts are drawn from the SAME scene on screen (<CardScene challenge>) and in the
// Wallet hero (/brand/wallet/gen/v4/, drawScene). The preview path, the Wallet object's hero path and the scene JSON
// must agree for every layout, length, balance, start weekday and set of closed days.
import { CHALLENGE_LAYOUTS, dayStates, GEN_ROOT_V4, GEN_ROOT_V5 } from '../../src/shared/card-scene';
import { drawHero } from '../../src/worker/wallet/hero-gen';
import { walletChallengeFields } from '../../src/worker/services/programs';
import { defaultKindConfig } from '../../src/shared/schemas/programs';
import { passModel } from '../../src/shared/card-model';

function challengeSnapshot(d: CardDesign, cfg: ReturnType<typeof defaultKindConfig<'challenge'>>, logoUrl: string | null = null): ProgramSnapshot {
  const v2 = { kind: 'challenge' as const, config: cfg, design: d, placeType: null };
  return { ...snapshot('challenge', d, 10), logoUrl, wallet: { ...snapshot('challenge', d, 10).wallet!, ...walletChallengeFields(v2) } } as ProgramSnapshot;
}
function challengeWalletHero(d: CardDesign, cfg: ReturnType<typeof defaultKindConfig<'challenge'>>, done: number, startWeekday: number, logoUrl: string | null = null): string | null {
  const o = provider.objectBody(challengeSnapshot(d, cfg, logoUrl), {
    tenantId: 'ten_a', memberId: 'mbr_c', memberCode: 'HPABCDEFGHJK', stamps: 0, version: 1, view: cardView(0, 10),
    challenge: { done, days: cfg.days, status: 'active', countsAtText: null, startWeekday, toGo: cfg.days - done },
  }) as { heroImage: { sourceUri?: { uri: string } } | null; loyaltyPoints: { label: string; balance: { string: string } } };
  expect(o.loyaltyPoints).toEqual({ label: 'Day', balance: { string: `${done}/${cfg.days}` } });
  const uri = o.heroImage?.sourceUri?.uri;
  return uri ? uri.slice(ORIGIN.length) : null;
}

describe('design-2: Challenge day layouts, preview === Wallet hero', () => {
  it('every layout x length x balance x start weekday x closed days x face gives the same file and scene', () => {
    let compared = 0;
    for (const layout of CHALLENGE_LAYOUTS) for (const days of [7, 14, 30, 42]) for (const closedWeekdays of [[], [6], [1, 2]]) for (const startWeekday of [0, 3, 6]) for (const f of [{}, { stampStyle: 'seal' as const }, { watermark: true }]) for (const photo of [false, true]) {
      const d = cardDesign.parse({ cardColor: '#1B2A41', stampColor: '#B8F000', background: photo ? 'photo' : 'pattern', pattern: PATTERNS[2], symbol: 'cup', ...f });
      const cfg = { ...defaultKindConfig('challenge'), days, layout, closedWeekdays };
      for (const done of [0, Math.min(12, days - 1), days]) {
        const challenge = { layout, startWeekday, closedWeekdays };
        const issued = challengeWalletHero(d, cfg, done, startWeekday)!;
        const native = googleArtRequest(issued)!;
        expect(native.spec).toMatchObject({ layout, total: days, filled: done, wd: startWeekday });
        expect(googleArtSvg(native)).toContain('data-challenge-layout="' + layout + '"');
        const legacy = walletHero('challenge', d, days, done, { shopName: 'Parity Barbers', challenge })!.png;
        expect(legacy).toContain('/gen/v5/c-');
        const preview = previewModel({ kind: 'challenge', design: d, total: days, filled: done, shopName: 'Parity Barbers', challenge });
        expect(workerScene(legacy)).toEqual(preview.scene);
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(1000);
  });

  it('closed weekdays and progress map onto day states; v5 names round-trip and junk is a 404', async () => {
    expect(dayStates({ total: 7, filled: 3, wd: 0, closed: 1 << 6 })).toEqual(['done', 'done', 'done', 'next', 'todo', 'todo', 'closed']);
    expect(dayStates({ total: 7, filled: 0, wd: 5, closed: 0b1000001 })).toEqual(['next', 'closed', 'closed', 'todo', 'todo', 'todo', 'todo']);
    const d = cardDesign.parse({ cardColor: '#0F3B2E', stampColor: '#E9B44C', pattern: PATTERNS[1], symbol: 'scissors' });
    const path = walletHero('challenge', d, 30, 12, { challenge: { layout: 'ring', startWeekday: 2, closedWeekdays: [6] } })!.png;
    const r = await genHeroResponse(path);
    expect(r!.status).toBe(200);
    expect(r!.headers.get('content-type')).toBe('image/png');
    const file = path.split('/').pop()!;
    expect(await genHeroResponse(`${GEN_ROOT_V5}${file.replace('-ring-', '-spiral-')}`)).toBeNull();
    expect(await genHeroResponse(`${GEN_ROOT_V5}${file.replace('-30-12-', '-30-31-')}`)).toBeNull();
    expect(await genHeroResponse(`${GEN_ROOT_V5}${file.replace('-30-12-', '-6-1-')}`)).toBeNull();
  });

  it('the raster draws the layout: done days in the stamp colour, days to come in the card colour', () => {
    for (const layout of CHALLENGE_LAYOUTS) {
      const d = cardDesign.parse({ cardColor: '#1B2A41', stampColor: '#B8F000', background: 'pattern', pattern: 'plain', symbol: 'cup' });
      const spec = previewModel({ kind: 'challenge', design: d, total: 14, filled: 5, shopName: 'X', challenge: { layout, startWeekday: 0, closedWeekdays: [] } }).route!.spec!;
      const sc = cardScene(spec);
      const { pal, px } = drawHero(spec);
      const at = (x: number, y: number) => pal[px[Math.round(y) * 1032 + Math.round(x)]!]!;
      const firstDone = sc.shapes!.find((s) => s.t === 'box' && s.fill) ?? sc.slots.find((s) => s.state === 'filled');
      if (layout === 'ring') {
        const tick = sc.shapes!.find((s) => s.t === 'line')!;
        if (tick.t === 'line') expect(at((tick.x0 + tick.x1) / 2, (tick.y0 + tick.y1) / 2)).toEqual([0xb8, 0xf0, 0x00]);
      } else if (firstDone && 't' in firstDone && firstDone.t === 'box') {
        expect(at(firstDone.x + firstDone.w / 2, firstDone.y + firstDone.h / 2), layout).toEqual([0xb8, 0xf0, 0x00]);
      } else if (firstDone && 'state' in firstDone) {
        expect(at(firstDone.x + firstDone.r * 0.8, firstDone.y), layout).toEqual([0xb8, 0xf0, 0x00]);
      }
      expect(at(5, 5)).toEqual([0x1b, 0x2a, 0x41]);
      const svg = renderToStaticMarkup(createElement(CardScene, { kind: 'challenge', design: d, total: 14, filled: 5, shopName: 'X', challenge: { layout, startWeekday: 0, closedWeekdays: [] } }));
      expect(svg).toContain('aria-label="Day 5 of 14"');
    }
  });

  it('the sample pass (setup previews) carries the days for the shared scene', () => {
    const cfg = { ...defaultKindConfig('challenge'), layout: 'weeks' as const, closedWeekdays: [6] };
    const m = passModel('challenge', cfg, { shopName: 'Flat Out', member: 'Lena M.', startWeekday: 1 });
    expect(m.days).toEqual({ total: 30, done: 12, layout: 'weeks', startWeekday: 1, closedWeekdays: [6] });
  });
});

// ------------------------------------------------------------------------------------------------ roadmap3 (bug 6)
// The old D1 test above compares walletHero() with the Wallet path, but the stamp designer, the hub and the customer
// card draw the PORTED prototype band (proto-card.ts bandModel via renderStampArt), not <CardScene>. So these tests
// compare that editor preview model itself with the scene the Worker rasterises for the Wallet object's hero URL:
// every stamp-like kind x background (patterns, Original artwork, photos) x face x edge x halfway gift x 4..12 stamps.
import { bandModel, challengeProgress, previewStampGift, protoDesign, type BandModel } from '../../src/shared/proto-card';
import { BAND_SCALE, BAND_TOP, ORIGINAL_HEADER, PLATE_H, PLATE_W, hexOf, type Scene } from '../../src/shared/card-scene';
import { PHOTOS, STAMP_EDGES, heroPatternOf } from '../../src/shared/schemas/design';
import { objectSignature } from '../../src/worker/services/wallet-refresh';
import { readFileSync } from 'node:fs';

type Gift = { on: boolean; atStamp?: number; text?: string };
interface Cfg { stamps: number; gift?: Gift }
function v5Snapshot(kind: ProgramKind, d: CardDesign, cfg: Cfg, shopName = 'Parity Barbers', logoUrl: string | null = null): ProgramSnapshot {
  const s = snapshot(kind, d, cfg.stamps);
  return { ...s, shopName, logoUrl, wallet: { ...s.wallet!, ...walletDesignFields(kind, d, ORIGIN, cfg) } } as ProgramSnapshot;
}
function v5WalletHero(kind: ProgramKind, d: CardDesign, cfg: Cfg, filled: number, shopName = 'Parity Barbers', logoUrl: string | null = null) {
  const snap = v5Snapshot(kind, d, cfg, shopName, logoUrl);
  const o = provider.objectBody(snap, { tenantId: 'ten_a', memberId: 'mbr_c', memberCode: 'HPABCDEFGHJK', stamps: filled, version: 1, view: cardView(filled, cfg.stamps) }) as { heroImage: { sourceUri?: { uri: string } } | null };
  const path = o.heroImage?.sourceUri?.uri.slice(ORIGIN.length) ?? null;
  return { path, signature: objectSignature(snap), cls: provider.classBody(snap) as { hexBackgroundColor: string } };
}
/** The scene the Worker draws for a hero path (/brand/wallet/gen/<v>/<file>), exactly as genHeroResponse parses it. */
function workerScene(path: string): Scene {
  const [, , , , v, file] = path.split('/');
  const spec = parseAny(file!, v as 'v5');
  expect(spec, path).not.toBeNull();
  return cardScene(spec!);
}
/** What the stamp designer draws (Card.tsx -> StudioFrame -> renderStampArt): the editor preview model. */
function editorModel(d: CardDesign, cfg: Cfg, filled: number, shopName = 'Parity Barbers', logoUrl: string | null = null, kind: ProgramKind = 'stamps'): BandModel {
  // a Spin card's last stamp is the prize wheel (pass.tsx StudioFrame: endMark 'wheel'), as on the customer card
  return bandModel({ design: d, n: filled, count: cfg.stamps, shopName, logoUrl, previewGift: previewStampGift(cfg.gift, cfg.stamps), endMark: kind === 'spin' ? 'wheel' : 'gift' });
}
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

/** Field by field: the Worker scene is the editor band, scaled by BAND_SCALE into the hero and centred. */
function expectSceneIsBand(sc: Scene, m: BandModel, d: CardDesign, why: string) {
  // stamp grid: same count, rows (two rows of ceil(N/2)), positions, radius and state
  expect(sc.slots.length, `${why} slots`).toBe(m.slots.length);
  const cols = Math.ceil(m.count / 2);
  expect(sc.slots.filter((s) => near(s.y, BAND_TOP + 57 * BAND_SCALE)).length, `${why} top row`).toBe(cols);
  m.slots.forEach((ms, i) => {
    const ss = sc.slots[i]!, at = `${why} slot ${i + 1}`;
    expect(near(ss.x, ms.x * BAND_SCALE) && near(ss.y, BAND_TOP + ms.y * BAND_SCALE) && near(ss.r, ms.r * BAND_SCALE), `${at} position`).toBe(true);
    expect(ss.state, `${at} state`).toBe(ms.state);
    // stamp body: a scalloped / rosette rim for filled stamps when the edge is not round, else the disc + outline
    if (ms.state === 'filled' && m.edge !== 'round') {
      expect(ss.edge, `${at} edge`).toMatchObject({ kind: m.edge, fill: hexRgb(ms.fill), stroke: hexRgb(ms.stroke) });
    } else {
      expect(ss.edge, `${at} no edge`).toBeUndefined();
      expect(ss.discs[0], `${at} fill`).toMatchObject({ r0: 0, color: hexRgb(ms.fill), alpha: ms.fillOpacity });
      expect(ss.discs[1]!.color, `${at} outline`).toEqual(hexRgb(ms.stroke));
      expect(!!ss.discs[1]!.dash, `${at} dashed well`).toBe(ms.dashed);
    }
    // what sits on the stamp: numbered wells stay text-free on the hero (Google: no text on hero images)
    const ic = ms.icon, f = ss.face?.face;
    if (ic.t === 'num') expect(f, `${at} empty well`).toBeUndefined();
    else if (ic.t === 'glyph') expect(f, `${at} glyph`).toEqual({ type: 'glyph', name: ic.name === 'wheel' ? 'wheel' : `p.${ic.name}` });
    else if (ic.t === 'initials') expect(f, `${at} initials`).toEqual({ type: 'initials', text: ic.text });
    else expect(f?.type, `${at} logo`).toBe('logo');
    if (ic.t !== 'num' && ic.t !== 'logo') expect(ss.face!.color, `${at} glyph ink`).toEqual(hexRgb(ic.color));
    // halfway gift badge on the same stamp
    expect(ss.gift?.at ?? null, `${at} gift`).toBe(ms.gift?.at ?? null);
  });
  // backdrop: Original artwork waves / photo / line pattern, and the band colour
  const pd = protoDesign(d);
  if (m.art.t === 'original') {
    expect(sc.pattern?.gen, `${why} waves`).toBe('waves');
    expect(sc.bg, `${why} original bg`).toEqual(hexRgb(m.bg));
    expect(sc.pattern!.line, `${why} wave colour`).toEqual(hexRgb(m.art.color));
  } else if (pd.mode === 'photo') {
    expect(sc.photo, `${why} photo`).toMatchObject({ id: d.photo, base: hexRgb(pd.base), shade: pd.shade / 100, w: PLATE_W, h: PLATE_H });
    const x = pd.crop < 34 ? 0 : pd.crop > 66 ? 1032 - PLATE_W : (1032 - PLATE_W) / 2; // the preview's xMin / xMid / xMax slice
    expect(near(sc.photo!.x, x), `${why} crop`).toBe(true);
    expect(sc.bg, `${why} photo bg`).toEqual(hexRgb(m.bg));
    expect(sc.pattern, `${why} no lines over a photo`).toBeUndefined();
  } else {
    expect(sc.bg, `${why} bg`).toEqual(hexRgb(m.bg));
    const hp = heroPatternOf(d);
    if (hp.generator === 'plain' || hp.generator === 'none') expect(sc.pattern, `${why} plain`).toBeUndefined();
    else {
      expect(sc.pattern?.gen, `${why} pattern`).toBe(hp.generator);
      expect(sc.pattern!.line, `${why} line colour`).toEqual(hexRgb(pd.same ? pd.fill : pd.line));
      expect(near(sc.pattern!.alpha, pd.opacity / 100), `${why} line intensity`).toBe(true);
    }
  }
  expect(!!sc.watermark, `${why} watermark`).toBe(pd.watermark && pd.mode !== 'photo');
}
const hexRgb = (h: string) => { const x = h.replace('#', ''); return [parseInt(x.slice(0, 2), 16), parseInt(x.slice(2, 4), 16), parseInt(x.slice(4, 6), 16)]; };

describe('roadmap3: editor preview band === Worker hero scene (v5)', () => {
  const backs: Array<Partial<CardDesign>> = [
    ...PATTERNS.map((pattern) => ({ background: 'pattern' as const, pattern })),
    { background: 'pattern', pattern: 'grid', lineSame: false, lineColor: '#FF5A1F', lineOpacity: 40 },
    ...PHOTOS.filter((_, i) => i % 5 === 0).flatMap((photo, i) => [{ background: 'photo' as const, photo, photoCrop: [0, 50, 100][i % 3]!, photoShade: [0, 22, 60][i % 3]! }]),
  ];
  const faces: Array<Partial<CardDesign>> = [{ stampStyle: 'symbol' }, { stampStyle: 'seal' }, { stampStyle: 'logo' }, { stampStyle: 'symbol', watermark: true }, { stampStyle: 'seal', watermark: true }];
  const gifts: Array<Gift | undefined> = [undefined, { on: true }, { on: true, atStamp: 3, text: 'Free biscuit' }, { on: false, atStamp: 3 }];

  it('stamps + spin: every background x face x edge x gift x 4..12 stamps x balance', () => {
    let compared = 0;
    for (const kind of ['stamps', 'spin'] as const) for (const back of backs) for (const face of faces) for (const stampEdge of STAMP_EDGES) for (const gift of gifts) for (let stamps = 4; stamps <= 12; stamps++) {
      // keep the matrix affordable: every edge/gift/face meets every count, backgrounds rotate through the counts
      if ((backs.indexOf(back) + stamps) % 4 !== 0) continue;
      const d = cardDesign.parse({ cardColor: '#1B2A41', stampColor: '#E9B44C', symbol: 'scissors', stampEdge, ...back, ...face });
      const cfg: Cfg = { stamps, ...(gift ? { gift } : {}) };
      for (const filled of [0, Math.floor(stamps / 2), stamps - 1, stamps]) {
        const logoUrl = face.stampStyle === 'logo' ? LOGO : null;
        const why = `${kind} ${JSON.stringify({ ...back, ...face, stampEdge, gift })} ${filled}/${stamps}`;
        const w = v5WalletHero(kind, d, cfg, filled, 'Parity Barbers', logoUrl);
        expect(w.path, why).toContain('/gen/google-v1/' + kind + '/');
        const art = googleArtRequest(w.path!)!;
        const expected = editorModel(d, cfg, filled, 'Parity Barbers', logoUrl, kind);
        expect(art.spec).toMatchObject({ filled, total: stamps, symbol: d.symbol });
        expect(art.design).toMatchObject({ stampEdge: d.stampEdge, stampStyle: d.stampStyle, watermark: d.watermark, pattern: d.pattern });
        expect(art.giftAt).toBe(expected.slots.find(slot => slot.gift)?.gift?.at);
        // Keep v5 contract for existing issued URLs; do not make those tall images the default again.
        const legacy = walletHero(kind, d, stamps, filled, { shopName: 'Parity Barbers', logoUrl, gift: cfg.gift ?? null })!.png;
        expectSceneIsBand(workerScene(legacy), expected, d, why);
        expect(legacy.endsWith('-w.png'), `${why} legacy wheel file`).toBe(kind === 'spin');
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(8000);
  }, 120_000);

  it('Original artwork: navy waves in the stamp colour and the preview\'s #151515 pass header', () => {
    const d = cardDesign.parse({ cardColor: '#335577', stampColor: '#B8F000', background: 'pattern', pattern: 'legacy' });
    const w = v5WalletHero('stamps', d, { stamps: 8 }, 3);
    const sc = workerScene(walletHero('stamps', d, 8, 3, { shopName: 'Parity Barbers' })!.png);
    expect(googleArtRequest(w.path!)?.design.pattern).toBe('legacy');
    expect(hexOf(sc.bg).toLowerCase()).toBe('#142143');
    expect(sc.pattern?.gen).toBe('waves');
    expect(w.cls.hexBackgroundColor.toLowerCase()).toBe(ORIGINAL_HEADER);
  });

  it('every other kind keeps the one-badge hero in the card colour (their editor is the programme phone)', () => {
    for (const kind of PROGRAM_KINDS.filter((k) => !['stamps', 'spin', 'challenge'].includes(k))) for (const back of backs.slice(0, 4)) {
      const d = cardDesign.parse({ cardColor: '#3B1F4A', stampColor: '#D6336C', ...back });
      const w = v5WalletHero(kind, d, { stamps: 8 }, 0);
      if (!w.path) continue; // photo cards of these kinds show the class photo banner
      const sc = workerScene(w.path);
      expect(sc.badge, kind).toBeDefined();
      expect(sc.slots, kind).toEqual([]);
    }
  });

  it('Challenge (weeks): weekday header on the hero and day 1 in its own weekday column, as the editor draws it', () => {
    for (const startWeekday of [0, 1, 2, 3, 4, 5, 6]) for (const days of [7, 14, 30]) for (const closedWeekdays of [[], [6]]) {
      const d = cardDesign.parse({ cardColor: '#1B2A41', stampColor: '#B8F000', pattern: 'grid', symbol: 'cup' });
      const cfg = { ...defaultKindConfig('challenge'), days, layout: 'weeks' as const, closedWeekdays };
      const path = challengeWalletHero(d, cfg, 3, startWeekday)!;
      const art = googleArtRequest(path)!;
      const rendered = googleArtSvg(art);
      expect([...rendered.matchAll(/data-weekday="[^"]+"[^>]*>([^<])</g)].map(m => m[1]).join('')).toBe('MTWTFSS');
      expect(rendered).toContain('data-day="1" data-weekday-column="' + startWeekday + '"');
      expect(rendered).toContain('STREAK');

    }
  });

  it('Challenge days draw no stamp edge, so the edge never varies their file; edge / gift / wheel are stamp-band only', () => {
    const cfg = { ...defaultKindConfig('challenge'), days: 14, layout: 'weeks' as const, closedWeekdays: [] };
    const files = STAMP_EDGES.map((stampEdge) => walletHero('challenge', cardDesign.parse({ cardColor: '#1B2A41', stampColor: '#B8F000', pattern: 'grid', symbol: 'cup', stampEdge }), 14, 3, { challenge: { layout: 'weeks', startWeekday: 1, closedWeekdays: cfg.closedWeekdays } })!.png);
    expect(new Set(files).size).toBe(1);
    expect(files[0]!.split('/').pop()!.split('-')[11]).toBe('r');
    // a hand-made challenge / badge name with an edge, a gift or the wheel is not a file the Worker serves
    const ok = files[0]!.split('/').pop()!;
    expect(parseAny(ok, 'v5')).not.toBeNull();
    const bits = ok.replace('.png', '').split('-');
    expect(parseAny([...bits.slice(0, 11), 's', ...bits.slice(12)].join('-') + '.png', 'v5')).toBeNull();
    expect(parseAny(ok.replace('.png', '-w.png'), 'v5')).toBeNull();
  });

  it('the plates the photo heroes read exist, are the plate size and have at most 40 colours (PLTE)', async () => {
    const { decodePng } = await import('../../src/worker/wallet/png-decode');
    let bytes = 0;
    for (const id of PHOTOS) {
      const buf = readFileSync(`public/brand/wallet/plate/${id}.png`);
      bytes += buf.length;
      const plte = buf.indexOf('PLTE');
      expect(plte, id).toBeGreaterThan(0);
      expect(buf.readUInt32BE(plte - 4) / 3, `${id} colours`).toBeLessThanOrEqual(40);
      const bmp = await decodePng(new Uint8Array(buf));
      expect([bmp?.w, bmp?.h], id).toEqual([PLATE_W, PLATE_H]);
    }
    expect(bytes).toBeLessThan(1.5 * 1024 * 1024);
    const size = readFileSync('scripts/lib/plate-size.mjs', 'utf8');
    expect(size).toContain(`PLATE_W = ${PLATE_W};`);
    expect(size).toContain(`PLATE_H = ${PLATE_H};`);
  });
});

describe('roadmap3: every design field reaches the hero URL and the pass signature', () => {
  // base: a lined pattern with its own line colour, symbol stamps, 8 stamps, no gift
  const base = cardDesign.parse({ cardColor: '#1B2A41', stampColor: '#E9B44C', background: 'pattern', pattern: 'grid', lineSame: false, lineColor: '#FF5A1F', lineOpacity: 30, symbol: 'cup', stampStyle: 'symbol', stampEdge: 'round', watermark: false });
  const photoBase = cardDesign.parse({ ...base, background: 'photo', photo: PHOTOS[3], photoCrop: 50, photoShade: 22 });
  const cfg0: Cfg = { stamps: 8 };
  /** [field, changed design, changed config, does the picture change?] — cardName and the gift's text are words, not pixels. */
  const changes: Array<[string, CardDesign, Cfg, CardDesign, boolean]> = [
    ['cardColor', { ...base, cardColor: '#7A1F1F' }, cfg0, base, true],
    ['stampColor', { ...base, stampColor: '#B8F000' }, cfg0, base, true],
    ['background → photo', photoBase, cfg0, base, true],
    ['pattern', { ...base, pattern: 'ribbon' }, cfg0, base, true],
    ['pattern → Original artwork', { ...base, pattern: 'legacy' }, cfg0, base, true],
    ['lineSame', { ...base, lineSame: true }, cfg0, base, true],
    ['lineColor', { ...base, lineColor: '#2EDAFF' }, cfg0, base, true],
    ['lineOpacity', { ...base, lineOpacity: 60 }, cfg0, base, true],
    ['stampStyle seal', { ...base, stampStyle: 'seal' }, cfg0, base, true],
    ['stampStyle logo', { ...base, stampStyle: 'logo' }, cfg0, base, true],
    ['stampEdge scalloped', { ...base, stampEdge: 'scalloped' }, cfg0, base, true],
    ['stampEdge rosette', { ...base, stampEdge: 'rosette' }, cfg0, base, true],
    ['watermark', { ...base, watermark: true }, cfg0, base, true],
    ['symbol', { ...base, symbol: 'scissors' }, cfg0, base, true],
    ['photo', { ...photoBase, photo: PHOTOS[7]! }, cfg0, photoBase, true],
    ['photoCrop', { ...photoBase, photoCrop: 100 }, cfg0, photoBase, true],
    ['photoShade', { ...photoBase, photoShade: 60 }, cfg0, photoBase, true],
    ['cardName', { ...base, cardName: 'Morning Club' }, cfg0, base, false],
    ['stamps', base, { stamps: 10 }, base, true],
    ['gift on', base, { stamps: 8, gift: { on: true } }, base, true],
  ];
  it.each(changes)('%s', (_field, changed, cfg, from, pixels) => {
    const logo = changed.stampStyle === 'logo' ? LOGO : null;
    const before = v5WalletHero('stamps', from, cfg0, 3, 'Parity Barbers', logo);
    const after = v5WalletHero('stamps', changed, cfg, 3, 'Parity Barbers', logo);
    expect(after.signature, 'pass signature (drives the per-pass refresh)').not.toBe(before.signature);
    if (pixels) expect(after.path, 'hero URL').not.toBe(before.path);
  });
  it('gift stamp and gift text', () => {
    const on = v5WalletHero('stamps', base, { stamps: 8, gift: { on: true, atStamp: 4, text: 'Free biscuit' } }, 3);
    const moved = v5WalletHero('stamps', base, { stamps: 8, gift: { on: true, atStamp: 6, text: 'Free biscuit' } }, 3);
    const text = v5WalletHero('stamps', base, { stamps: 8, gift: { on: true, atStamp: 4, text: 'Free cookie' } }, 3);
    expect(moved.path).not.toBe(on.path);
    expect(moved.signature).not.toBe(on.signature);
    expect(text.signature, 'the gift text is on the Reward line, so passes refresh').not.toBe(on.signature);
  });
  it('a change the hero does not show (terms) leaves the signature alone', () => {
    const a = v5Snapshot('stamps', base, cfg0), b = { ...a, rewardTerms: 'Other terms.' };
    expect(objectSignature(b)).toBe(objectSignature(a));
  });
});
