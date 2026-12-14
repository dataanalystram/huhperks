/** design-2: every card kind has its own Wallet title rule; no kind ever shows "after 0", "undefined" or "NaN". */
import { describe, expect, it } from 'vitest';
import { programTitle } from '../../src/shared/wallet-rules';
import { KIND_ORDER, passModel } from '../../src/shared/card-model';
import { defaultKindConfig, stampsRequiredFor, type ProgramKind } from '../../src/shared/schemas/programs';

const BAD = /after 0\b|undefined|NaN|null|^\s*after\b/i;

describe('Wallet titles for all nine kinds', () => {
  it('covers nine kinds', () => expect(KIND_ORDER.length).toBe(9));
  for (const kind of KIND_ORDER as ProgramKind[]) {
    it(`${kind}: a sensible title from defaults, from an empty reward and from a zero or missing count`, () => {
      const cfg = defaultKindConfig(kind) as unknown as Record<string, unknown>;
      const m = passModel(kind, cfg as never, { shopName: 'Flat Out Coffee', member: 'Lena' });
      const reward = String(cfg.reward ?? m.fields[0]?.value ?? '');
      const variants = [
        { rewardText: reward, stampsRequired: stampsRequiredFor(kind, cfg as never) },
        { rewardText: reward, stampsRequired: 0 },
        { rewardText: '', stampsRequired: 0 },
        { rewardText: reward, stampsRequired: Number.NaN },
        { rewardText: undefined as unknown as string, stampsRequired: undefined as unknown as number },
      ];
      for (const v of variants) {
        const t = programTitle({ ...v, shopName: 'Flat Out Coffee', wallet: { cardName: null, kind, ...(kind === 'challenge' ? { challenge: { days: (cfg.days as number) ?? 0 } } : {}) } });
        expect(t, JSON.stringify(v)).not.toMatch(BAD);
        expect(t.trim().length).toBeGreaterThan(0);
        if (kind !== 'stamps' && kind !== 'spin' && kind !== 'challenge') expect(t).not.toMatch(/ after \d/);
      }
    });
  }
  it('keeps the counting kinds\' rules', () => {
    expect(programTitle({ rewardText: 'A free coffee', stampsRequired: 8, wallet: { kind: 'stamps' } })).toBe('Free coffee after 8');
    expect(programTitle({ rewardText: 'A free coffee', stampsRequired: 8, wallet: { kind: 'spin' } })).toBe('Spin to win after 8');
    expect(programTitle({ rewardText: 'A free coffee', stampsRequired: 20, wallet: { kind: 'challenge', challenge: { days: 30 } } })).toBe('Free coffee after 30 days');
    expect(programTitle({ rewardText: 'Monthly membership', stampsRequired: 0, wallet: { kind: 'membership' } })).toBe('Monthly membership');
  });
});
