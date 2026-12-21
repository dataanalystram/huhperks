import { describe, expect, it } from 'vitest';
import { programmePhone } from '../../src/web/app/desk/protoProgramme';
import { GoogleWalletProvider } from '../../src/worker/wallet/google';
import { cardDesign, heroColorOf, heroPatternOf } from '../../src/shared/schemas/design';
import { challengeConfig } from '../../src/shared/schemas/programs';
import { cardView } from '../../src/shared/rules';
import { googleArtworkUrl, googleArtRequest, googleArtSvg } from '../../src/worker/wallet/google-art-spec';
import { googleChallengeFields } from '../../src/shared/google-challenge';
import type { MemberSnapshot, ProgramSnapshot, WalletExtras } from '../../src/worker/wallet/provider';

const origin = 'https://perks.test';
const provider = new GoogleWalletProvider({ issuerId: '3388000000022222222', saEmail: 'not-used@example.test', saKey: '', envTag: 'stg', origin });
const design = cardDesign.parse({ cardColor: '#171A33', stampColor: '#19D1EC', symbol: 'dumbbell', watermark: true, cardName: 'Gym' });

describe('Challenge Google Wallet and preview parity', () => {
  for (const layout of ['weeks', 'calendar', 'count', 'ring', 'stamps'] as const) {
    it(`${layout}: keeps the original preview and issues the same design with real pass state`, () => {
      const config = challengeConfig.parse({ days: 30, layout, reward: 'A free bath', closedWeekdays: [1, 2, 3] });
      const wallet: WalletExtras = {
        kind: 'challenge', cardName: 'Gym', cardColor: design.cardColor, stampColor: design.stampColor, heroColor: heroColorOf(design),
        heroFace: { stampStyle: design.stampStyle, watermark: design.watermark }, heroPattern: heroPatternOf(design), symbol: design.symbol,
        locations: [], fallbackLogoUrl: origin + '/logo.png', heroImageUrl: null, website: null, reviewUrl: null, address: null, hours: null, challenge: { days: 30, layout, reward: 'A free bath', closedWeekdays: config.closedWeekdays },
      };
      const p: ProgramSnapshot = {
        tenantId: 'ten_test', programId: 'prg_test', revisionId: 'rev_test', revision: 1, template: 'cafe', shopName: 'Gym',
        accent: design.stampColor, stampIcon: 'cup', stampsRequired: 8, rewardText: 'A free bath',
        rewardTerms: 'One check-in each day.', bookingUrl: null, logoUrl: null, privacyUrl: origin + '/privacy', wallet,
      };
      for (const done of [0, 12, 30]) {
        const state = { done, days: 30, status: done === 30 ? 'ready' : done === 12 ? 'active' : 'none', countsAtText: null, todayDone: done > 0, toGo: 30 - done, startWeekday: 0 };
        const m: MemberSnapshot = { tenantId: p.tenantId, memberId: 'mbr_test', memberCode: 'HPABCDEFGHJK', firstName: 'Aoife Murphy', stamps: 0, version: 1, view: cardView(0, 8), challenge: state };
        const cls = provider.classBody(p);
        const object = provider.objectBody(p, m);
        expect(object.barcode.value).toBe(m.memberCode);
        expect(object.loyaltyPoints.balance.string).toBe(`${done}/30`);
        expect(object.secondaryLoyaltyPoints?.balance).toEqual({ string: done === 30 ? 'Reward ready' : done === 12 ? 'Counted' : 'Check in' });
        expect(object.textModulesData).toEqual([{ id: 'streak', header: 'Streak', body: `${done} days` }]);
        expect(JSON.stringify(cls.classTemplateInfo.cardTemplateOverride)).toContain("object.textModulesData['streak']");
        expect(cls.textModulesData).toHaveLength(1);
        expect(cls.textModulesData[0]?.body).toMatch(/free bath.*One check-in each day/s);
        const output = programmePhone({ kind: 'challenge', config, design, shopName: 'Gym', member: 'Aoife Murphy', platform: 'google', mode: 'setup', practice: done });
        expect(output.artwork).toContain('data-challenge-layout="' + layout + '"');
        const uri = object.heroImage!.sourceUri.uri;
        expect(uri).toContain('/gen/google-v1/challenge/');
        expect(uri).not.toContain(m.memberCode);
        const artwork = googleArtRequest(new URL(uri).pathname);
        expect(artwork?.spec.filled).toBe(done);
        const svg = googleArtSvg(artwork!);
        expect(svg).toContain('data-challenge-layout="' + layout + '"');
        expect(svg).toContain('aria-label="Day ' + done + ' of 30"');
        if (layout === 'weeks') {
          expect(svg.match(/data-weekday=/g)).toHaveLength(7);
          expect(svg).toContain('STREAK');
          expect(svg).toContain('>' + done + '<tspan');
        }
        expect(output.inner).not.toContain(m.memberCode);
        expect(output.inner).toContain('SAMPLE · NOT SCANNABLE');
      }
    });
  }
  it('preserves the halfway gift in compact Spin artwork without putting its copy in a public URL', () => {
    const original = '/brand/wallet/gen/google-v1/spin/check/ribbon/151d3d/rosette/-/v2/s-151d3d-1cd9ef-dumbbell-8-4-ribbon-1cd9ef-20.png';
    const old = googleArtRequest(original)!;
    expect(old.giftAt).toBeUndefined();
    const url = googleArtworkUrl(origin, 'spin', old.spec, { pattern: 'ribbon', base: '#151d3d', edge: 'rosette' }, 'check', 4);
    const art = googleArtRequest(new URL(url).pathname)!;
    expect(art.giftAt).toBe(4);
    expect(googleArtSvg(art)).not.toBe(googleArtSvg(old));
    expect(googleArtRequest(original + '/gift-8')).toBeNull();
    expect(googleArtRequest(original + '/gift-80')).toBeNull();
  });
  it('distinguishes future, counted, closed, ended and redeemed state within Google’s short field limit', () => {
    const base = { days: 30, done: 4, startWeekday: 2, countsAtText: null };
    expect(googleChallengeFields({ ...base, status: 'pending', countsAtText: '5:30 p.m.' }, true)).toMatchObject({ today: 'At 5:30 p.m.', streak: '4 days', alt: expect.stringContaining('Wednesday') });
    expect(googleChallengeFields({ ...base, status: 'closed' }, false).today).toBe('Closed today');
    expect(googleChallengeFields({ ...base, status: 'broken' }, false).streak).toBe('Ended');
    expect(googleChallengeFields({ ...base, status: 'redeemed' }, false).today).toBe('Reward given');
  });
});
