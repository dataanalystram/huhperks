// "Done" on the card setup steps: where it goes, and which draft it publishes when steps were never opened.
import { describe, expect, it } from 'vitest';
import { CARD_DESIGN_PATH, DONE_TARGET, isFirstSetup, kindDefaults, publishBody, type CardDraft } from '../../src/web/app/cardState';
import { PROGRAM_KINDS, kindConfigSchemas, type ProgramKind } from '../../src/shared/schemas/programs';
import { PLACES } from '../../src/shared/card-model';

describe('setup Done', () => {
  it('signed-in setup steps finish at the designer overview regardless of card type or setup state', () => {
    expect(CARD_DESIGN_PATH).toBe('/app/card/design');
  });

  it('the signed-out wizard lands on the card hub, never the reward moment', () => {
    expect(DONE_TARGET).toBe('/app/card');
  });

  it('it is a first setup only when the published card is another kind', () => {
    expect(isFirstSetup('stamps', 'stamps')).toBe(false);
    expect(isFirstSetup('stamps', 'visit_pack')).toBe(true);
    expect(isFirstSetup('coupon', 'stamps')).toBe(true);
  });

  it('the defaults every unopened step keeps parse under the kind schema the server validates with, for every place', () => {
    for (const k of PROGRAM_KINDS as readonly ProgramKind[]) {
      for (const p of PLACES) {
        const cfg = kindDefaults(k, p.id);
        const r = kindConfigSchemas[k].safeParse(cfg);
        expect(r.success, `${k} @ ${p.id}: ${r.success ? '' : JSON.stringify(r.error.issues)}`).toBe(true);
      }
    }
  });

  it('Done publishes exactly the body Publish changes sends (the draft as it stands)', () => {
    const rev = { template: 'cafe', shopName: 'Synthetic Cafe', accent: '#B8F000', stampIcon: 'cup', stampsRequired: 8, rewardText: 'A free coffee', rewardTerms: 'One stamp per paid visit.', bookingUrl: null } as any;
    const d: CardDraft = { kind: 'visit_pack', config: kindDefaults('visit_pack', 'cafe'), design: { cardName: 'Synthetic Cafe' } as any, shopName: '  ', logoUrl: null, logoAssetId: null, placeType: 'cafe' };
    const b = publishBody(rev, d);
    expect(b.v2.kind).toBe('visit_pack');
    expect(b.v2.config).toEqual(kindDefaults('visit_pack', 'cafe'));
    expect(b.program.shopName).toBe('Synthetic Cafe'); // a blank name falls back to the shop's own
    expect(b.v2.design.cardName).toBe('Synthetic Cafe');
  });
});
