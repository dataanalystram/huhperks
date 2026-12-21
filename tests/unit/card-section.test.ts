// Card-section fixes (19 Dec 2026), pure parts: human validation messages, the Reward line per earning model (N12),
// the pass name, stale automatic messages (#13), dates for people, card name vs shop name, per-kind saved configs.
import { describe, expect, it } from 'vitest';
import { parseKindConfig } from '../../src/shared/schemas/programs';
import { cardNameOf, parseDesign } from '../../src/shared/schemas/design';
import { parseKindDesigns } from '../../src/shared/schemas/kind-designs';
import { passFirstName, rewardLine } from '../../src/shared/wallet-rules';
import { peopleDay } from '../../src/shared/tz';
import { staleAutoMessages, rewardMessageId, welcomeMessageId } from '../../src/worker/services/wallet-auto';
import { GoogleWalletProvider } from '../../src/worker/wallet/google';
import type { ProgramSnapshot } from '../../src/worker/wallet/provider';
import { kindDefaults, type CardDraft } from '../../src/web/app/cardState';

describe('validation messages for people (fix 10)', () => {
  const msg = (kind: Parameters<typeof parseKindConfig>[0], cfg: unknown) => {
    const r = parseKindConfig(kind, cfg);
    return r.ok ? [] : r.errors.map((e) => e.message);
  };
  it('never shows zod wording', () => {
    const all = [
      ...msg('prepaid', { amountsCents: [-1] }), ...msg('prepaid', { bonusPercent: 7 }), ...msg('stamps', { stamps: 2 }),
      ...msg('stamps', { stamps: 'x' }), ...msg('spin', { prizes: [] }), ...msg('coupon', { offer: '' }), ...msg('membership', { period: 'year' }),
    ];
    expect(all.length).toBeGreaterThan(5);
    for (const m of all) expect(m, m).not.toMatch(/Too (small|big)|expected|Invalid (input|option)|>=|<=/);
    expect(msg('prepaid', { bonusPercent: 7 })).toEqual(['Use steps of 5']);
    expect(msg('stamps', { stamps: 2 })).toEqual(['Use 4 or more']);
    expect(msg('membership', { priceCents: 50 })).toEqual(['Use an amount of at least 1.00']);
    expect(msg('spin', { prizes: [{ title: 'A', odds: 'often' }] })).toEqual(['Add at least 2']);
  });
  it('keeps the messages a schema wrote itself', () => {
    expect(msg('prepaid', { amountsCents: [500, 500] })).toEqual(['Use a different amount for each top-up option']);
    const d = parseDesign({ cardColor: 'red' });
    expect(d.ok ? [] : d.errors.map((e) => e.message)).toEqual(['Use a colour like #1B2A41']);
  });
});

describe('Reward line on the pass (N12)', () => {
  it('describes visits, items or money spent', () => {
    expect(rewardLine({ kind: 'stamps', rewardText: 'A free coffee', stampsRequired: 8 })).toBe('A free coffee after 8 visits');
    expect(rewardLine({ kind: 'stamps', rewardText: 'A free coffee', stampsRequired: 8, earn: { model: 'per_item', amountPerStampCents: 1000 } })).toBe('A free coffee after 8 stamps. One stamp per item bought.');
    expect(rewardLine({ kind: 'stamps', rewardText: 'A free cut', stampsRequired: 6, earn: { model: 'per_amount', amountPerStampCents: 1000 }, currency: 'EUR' })).toBe('A free cut after 6 stamps. One stamp for every €10 spent.');
    expect(rewardLine({ kind: 'stamps', rewardText: 'Tea', stampsRequired: 5, earn: { model: 'per_amount', amountPerStampCents: 750 }, currency: 'GBP' })).toBe('Tea after 5 stamps. One stamp for every £7.50 spent.');
    expect(rewardLine({ kind: 'challenge', rewardText: 'A free class', stampsRequired: 20, challengeDays: 30 })).toBe('A free class after 30 days in a row');
    expect(rewardLine({ kind: 'coupon', rewardText: '20% off', stampsRequired: 10 })).toBe('20% off');
  });
  it('the Google class carries it (no more "paid visits")', () => {
    const gw = new GoogleWalletProvider({ issuerId: '3388000000022222222', saEmail: 'sa@test', saKey: '', envTag: 'stg', origin: 'https://perks.test' });
    const p: ProgramSnapshot = {
      tenantId: 'ten_a', programId: 'prg_1', revisionId: 'rev_1', revision: 1, template: 'barber', shopName: 'Test Barbers', accent: '#1B2A41', stampIcon: 'scissors',
      stampsRequired: 8, rewardText: 'A free cut', rewardTerms: 'One stamp per paid cut. No cash value.', bookingUrl: null, logoUrl: null, privacyUrl: 'https://perks.test/privacy',
      wallet: { kind: 'stamps', cardName: 'Cut Club', cardColor: '#1B2A41', stampColor: '#E9B44C', fallbackLogoUrl: 'https://perks.test/x.png', heroImageUrl: null, website: null, reviewUrl: null, address: null, hours: null, locations: [], earn: { model: 'per_amount', amountPerStampCents: 2000 }, currency: 'EUR' },
    };
    const body = gw.classBody(p) as { textModulesData: { id: string; body: string }[]; programName: string; issuerName: string };
    expect(body.textModulesData.find((t) => t.id === 'reward')!.body).toBe('A free cut after 8 stamps. One stamp for every €20 spent.');
    expect(JSON.stringify(body)).not.toContain('paid visits');
    expect(body.programName).toBe('Cut Club');
    expect(body.issuerName).toBe('Test Barbers');
  });
});

describe('pass name (accountName)', () => {
  it('first name + last initial, no stray punctuation, within Google\'s field limit', () => {
    expect(passFirstName('ra,')).toBe('Ra');
    expect(passFirstName('Ram Somaraju')).toBe('Ram S.');
    expect(passFirstName('  aoife  o\'brien ')).toBe("Aoife O.");
    expect(passFirstName('Maximilianus Augustus')).toBe('Maximilianus');
    expect(passFirstName('Bartholomewsson')!.length).toBeLessThan(15);
    expect(passFirstName('  ,  ')).toBeNull();
    expect(passFirstName(null)).toBeNull();
  });
});

describe('automatic messages that went stale (#13)', () => {
  const mid = 'mbr_1';
  const h = 'abc123';
  it('reward-ready comes off once the card is not ready; only the current cycle stays while it is', () => {
    const sent = [welcomeMessageId(mid, h), rewardMessageId(mid, 0, h), rewardMessageId(mid, 1, h)];
    expect(staleAutoMessages(sent, { memberId: mid, wantRR: false, currentRR: null, h })).toEqual([rewardMessageId(mid, 0, h), rewardMessageId(mid, 1, h)]);
    expect(staleAutoMessages(sent, { memberId: mid, wantRR: true, currentRR: rewardMessageId(mid, 1, h), h })).toEqual([rewardMessageId(mid, 0, h)]);
  });
  it('a renamed shop replaces hashed messages; older unhashed ids of the current cycle and welcome stay', () => {
    const sent = [welcomeMessageId(mid, 'old111'), welcomeMessageId(mid), rewardMessageId(mid, 2)];
    expect(staleAutoMessages(sent, { memberId: mid, wantRR: true, currentRR: rewardMessageId(mid, 2, h), currentRRLegacy: rewardMessageId(mid, 2), h })).toEqual([welcomeMessageId(mid, 'old111')]);
    // another member's ids are never touched
    expect(staleAutoMessages([rewardMessageId('mbr_2', 0, h)], { memberId: mid, wantRR: false, currentRR: null, h })).toEqual([]);
  });
});

describe('dates for people (AGENTS.md rule 4)', () => {
  it('formats a stored day', () => {
    expect(peopleDay('2026-12-19')).toBe('19 Dec 2026');
    expect(peopleDay('not-a-day')).toBe('not-a-day');
  });
});

describe('card name vs shop name (fix 3)', () => {
  it('reads leniently and falls back to the shop', () => {
    expect(cardNameOf({ cardName: 'Bean Club' }, 'Shop')).toBe('Bean Club');
    expect(cardNameOf({}, 'Shop')).toBe('Shop');
    const d = parseDesign({ cardName: 'B' });
    expect(d.ok && d.value.cardName).toBeUndefined(); // an old 1-character value never breaks a revision
  });
});

describe('per-kind saved configs (fixes 2 + 6)', () => {
  it('parses each kind with its own schema and drops broken entries', () => {
    const k = parseKindDesigns({ spin: { config: { prizes: [{ title: 'Cake', odds: 'often' }, { title: 'Tea', odds: 'rarely' }] }, design: {}, savedAt: '2026-12-19T10:00:00.000Z' }, points: { config: { pointsPerEuro: 99 }, design: {} }, nope: {} });
    expect(Object.keys(k)).toEqual(['spin']);
    expect(k.spin!.placeType).toBeNull();
  });
  it('kindDefaults restores the saved config of another kind', () => {
    const saved = parseKindDesigns({ spin: { config: { prizes: [{ title: 'Cake', odds: 'often' }, { title: 'Tea', odds: 'rarely' }] }, design: {} } });
    const draft = { kind: 'stamps', config: {}, design: {}, shopName: 'S', logoUrl: null, logoAssetId: null, placeType: 'cafe', saved } as unknown as CardDraft;
    expect((kindDefaults('spin', 'cafe', draft) as { prizes: { title: string }[] }).prizes.map((p) => p.title)).toEqual(['Cake', 'Tea']);
  });
});
