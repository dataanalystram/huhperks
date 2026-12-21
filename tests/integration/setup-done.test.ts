// "Done" on the card setup steps publishes the draft as it stands: every step the owner never opened keeps the default
// it got when the kind was picked. Those defaults must pass the same PUT /program validation the full walk-through does,
// for every kind and every kind of place.
import { describe, expect, it } from 'vitest';
import { ownerWithShop } from './client';
import { draftFrom, kindDefaults, presetDesign, publishBody } from '../../src/web/app/cardState';
import { COUNTER_READY_KINDS, PROGRAM_KINDS, type ProgramKind } from '../../src/shared/schemas/programs';
import { PLACES } from '../../src/shared/card-model';

describe('setup Done: defaults for unopened steps', () => {
  for (const kind of PROGRAM_KINDS as readonly ProgramKind[]) {
    it(`${kind}: the defaults publish for every place, and the card becomes that kind (or its saved design)`, async () => {
      const o = await ownerWithShop(`Synthetic Done ${kind}`);
      for (const place of PLACES) {
        const g = await o.c.get(`/api/t/${o.tid}/program`);
        expect(g.status, g.text).toBe(200);
        const rev = g.json.program.revision;
        const base = draftFrom(rev);
        // what picking the kind gives the draft (designer useKind / stepper startDraft), then Done straight away
        const d = { ...base, kind, placeType: place.id, design: presetDesign(kind, base.design), config: kindDefaults(kind, place.id, kind === base.kind ? base : undefined) };
        const put = await o.c.put(`/api/t/${o.tid}/program`, publishBody(rev, d));
        expect(put.status, `${kind} @ ${place.id}: ${put.text}`).toBe(200);
        // design-only kinds are kept as that kind's saved design while the stamp card stays active (card-section fix 2)
        if (COUNTER_READY_KINDS.includes(kind)) expect(put.json.program.revision.kind).toBe(kind);
        else {
          expect(put.json.savedAs).toBe('design');
          expect(put.json.program.revision.kind).toBe('stamps');
          expect(put.json.program.kindDesigns[kind].placeType).toBe(place.id);
        }
      }
    });
  }
});
