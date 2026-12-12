// v3.2: every card the designer can make (8 kinds x 8 colour presets x 12 symbols x 4..12 stamps) gets a valid Wallet
// hero: either the pre-rendered theme art or the Worker-generated PNG. Before v3.2, every design except two had no
// hero at all (Ram's pet-groomer pass looked bare next to the barber test card).
import { describe, expect, it } from 'vitest';
import { GoogleWalletProvider } from '../../src/worker/wallet/google';
import { genHeroResponse, genSpecFor, genUrl, parseGenFile, renderHeroPng, drawHero, GEN_W, GEN_H, genLayout } from '../../src/worker/wallet/hero-gen';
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
