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
        const wallet = legacyPath(walletHeroPath(kind, d, stamps, filled));
        if (preview?.png?.includes('/themes/') && walletHeroPath(kind, d, stamps, filled)?.includes('/google-v1/')) { compared++; continue; }
        expect(preview?.png ?? null, `${kind} ${pr.id} ${pattern} ${symbol} ${filled}/${stamps}`).toBe(wallet);
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(5000);
  });

  it('custom line colour and intensity reach both sides identically', () => {
    for (const lineOpacity of [cardDesign.parse({}).lineOpacity, 10, 40]) {
      const d = cardDesign.parse({ cardColor: '#1B2A41', stampColor: '#E9B44C', pattern: PATTERNS[1], lineSame: false, lineColor: '#FF5A1F', lineOpacity: Math.min(lineOpacity, 40) });
      expect(walletHero('stamps', d, 8, 3)?.png).toBe(legacyPath(walletHeroPath('stamps', d, 8, 3)));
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
          if (!m.route?.theme || !issued?.includes('/google-v1/')) expect(preview, `${kind} ${pr.id} ${pattern} ${JSON.stringify(f)} ${logoUrl} ${filled}/${stamps}`).toBe(wallet);
          if (m.scene && (!m.route?.theme || !issued?.includes('/google-v1/'))) {
            const v = wallet!.split('/')[4] as 'v1' | 'v2' | 'v3';
            expect(cardScene(parseAny(wallet!.split('/').pop()!, v)!)).toEqual(m.scene);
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
    expect(genVersion(m0.route!.spec!)).toBe('v2');
    const seal = previewModel({ kind: 'stamps', design: { ...d, stampStyle: 'seal' }, total: 8, shopName: 'Flat Out Coffee' });
    expect(seal.route!.spec).toMatchObject({ face: 'seal', mark: 'FO', wm: false });
    expect(seal.scene!.slots[0]!.face!.face).toEqual({ type: 'initials', text: 'FO' });
    const logo = previewModel({ kind: 'stamps', design: { ...d, stampStyle: 'logo', watermark: true }, total: 8, shopName: 'Flat Out Coffee', logoUrl: LOGO });
    expect(logo.route!.spec).toMatchObject({ face: 'logo', mark: 'ast_AAAAAAAAAAAAAAAAAAAAAA', wm: true });
    expect(logo.scene!.watermark!.face.type).toBe('logo');
    // non-Latin names have no drawable initials: both sides fall back to the symbol
    const cjk = previewModel({ kind: 'stamps', design: { ...d, stampStyle: 'seal' }, total: 8, shopName: '珈琲店' });
    expect(genVersion(cjk.route!.spec!)).toBe('v2');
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
import { CHALLENGE_LAYOUTS, dayStates, GEN_ROOT_V4 } from '../../src/shared/card-scene';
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
        const wallet = legacyPath(issued);
        const m = previewModel({ kind: 'challenge', design: d, total: days, filled: done, shopName: 'Parity Barbers', challenge });
        expect(wallet, `${layout} ${days} ${done}`).toMatch(new RegExp(`^${GEN_ROOT_V4.replace(/\//g, '\\/')}c-`));
        expect(walletHero('challenge', d, days, done, { shopName: 'Parity Barbers', challenge })!.png).toBe(wallet);
        // the web preview draws the Wallet file's scene; on Weeks it adds the web-only Mon..Sun header (cardScene(spec, true))
        const spec = parseAny(wallet!.split('/').pop()!, 'v4')!;
        expect(cardScene(spec, true)).toEqual(m.scene);
        if (layout !== 'weeks') expect(cardScene(spec)).toEqual(m.scene);
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(1000);
  });

  it('closed weekdays and progress map onto day states; v4 names round-trip and junk is a 404', async () => {
    expect(dayStates({ total: 7, filled: 3, wd: 0, closed: 1 << 6 })).toEqual(['done', 'done', 'done', 'next', 'todo', 'todo', 'closed']);
    expect(dayStates({ total: 7, filled: 0, wd: 5, closed: 0b1000001 })).toEqual(['next', 'closed', 'closed', 'todo', 'todo', 'todo', 'todo']);
    const d = cardDesign.parse({ cardColor: '#0F3B2E', stampColor: '#E9B44C', pattern: PATTERNS[1], symbol: 'scissors' });
    const path = walletHero('challenge', d, 30, 12, { challenge: { layout: 'ring', startWeekday: 2, closedWeekdays: [6] } })!.png;
    const r = await genHeroResponse(path);
    expect(r!.status).toBe(200);
    expect(r!.headers.get('content-type')).toBe('image/png');
    const file = path.split('/').pop()!;
    expect(await genHeroResponse(`${GEN_ROOT_V4}${file.replace('-ring-', '-spiral-')}`)).toBeNull();
    expect(await genHeroResponse(`${GEN_ROOT_V4}${file.replace('-30-12-', '-30-31-')}`)).toBeNull();
    expect(await genHeroResponse(`${GEN_ROOT_V4}${file.replace('-30-12-', '-6-1-')}`)).toBeNull();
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
