// D1 (decided 14 Dec 2026, Worker hero-gen): the hero the card designer previews is the SAME picture the Wallet pass
// carries. Both sides start from the same CardDesign + balance: the preview through walletHero (src/web/app/pass.tsx),
// the pass through walletDesignFields (programs.ts) -> GoogleWalletProvider.objectBody. Same generator, same inputs,
// so the same file path. Photo cards are the one place the preview may differ on purpose (see below).
import { describe, expect, it } from 'vitest';
import { GoogleWalletProvider } from '../../src/worker/wallet/google';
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
        const wallet = walletHeroPath(kind, d, stamps, filled);
        expect(preview?.png ?? null, `${kind} ${pr.id} ${pattern} ${symbol} ${filled}/${stamps}`).toBe(wallet);
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(5000);
  });

  it('custom line colour and intensity reach both sides identically', () => {
    for (const lineOpacity of [cardDesign.parse({}).lineOpacity, 10, 40]) {
      const d = cardDesign.parse({ cardColor: '#1B2A41', stampColor: '#E9B44C', pattern: PATTERNS[1], lineSame: false, lineColor: '#FF5A1F', lineOpacity: Math.min(lineOpacity, 40) });
      expect(walletHero('stamps', d, 8, 3)?.png).toBe(walletHeroPath('stamps', d, 8, 3));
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
