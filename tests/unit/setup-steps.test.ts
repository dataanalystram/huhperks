/** design-2: the setup stepper takes a step name or its number in the URL, on the Worker route table and in the page. */
import { describe, expect, it } from 'vitest';
import { setupStepFromUrl, setupSteps } from '../../src/shared/card-model';
import { PROGRAM_KINDS } from '../../src/shared/schemas/programs';
import { isKnownPage, pageFor } from '../../src/shared/routes';

describe('setup stepper URLs', () => {
  it('offers the same ordered appearance steps on every card type', () => {
    for (const kind of PROGRAM_KINDS) {
      expect(setupSteps(kind).slice(-5)).toEqual(['colours', 'background', 'stamp', 'name', 'review']);
      expect(setupStepFromUrl(kind, 'stamp')).toBe('stamp');
      expect(pageFor('/app/card/setup/' + kind + '/stamp')?.key).toBe('card-setup');
    }
  });
  it('a number names the step at that position; /1 is the first named step', () => {
    for (const kind of ['challenge', 'membership'] as const) {
      const steps = setupSteps(kind);
      expect(setupStepFromUrl(kind, '1')).toBe(steps[0]);
      expect(setupStepFromUrl(kind, '2')).toBe(steps[1]);
      expect(setupStepFromUrl(kind, String(steps.length))).toBe('review');
    }
    expect(setupStepFromUrl('challenge', '1')).toBe('length');
  });
  it('names still work; unknown names, 0 and out-of-range numbers fall back to the first step', () => {
    expect(setupStepFromUrl('challenge', 'layout')).toBe('layout');
    expect(setupStepFromUrl('challenge', 'review')).toBe('review');
    for (const bad of ['nope', '0', '99', '-1', '', undefined]) expect(setupStepFromUrl('challenge', bad)).toBe('length');
  });
  it('the Worker serves numbered step URLs as known pages (200), not the 404 shell', () => {
    expect(pageFor('/app/card/setup/challenge/1')?.key).toBe('card-setup');
    expect(pageFor('/app/card/setup/membership/3')?.key).toBe('card-setup');
    expect(isKnownPage('/app/card/setup/challenge/length')).toBe(true);
    expect(isKnownPage('/app/card/setup/challenge/0')).toBe(false);
    expect(isKnownPage('/app/card/setup/challenge/1x')).toBe(false);
  });
});
