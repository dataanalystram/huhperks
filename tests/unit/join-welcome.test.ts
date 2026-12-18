// B7 (real Wallet test): the join page never promises a welcome stamp the card kind does not give.
import { describe, expect, it } from 'vitest';
import { OLD_DEFAULT_WELCOME, defaultWelcome, grantsWelcomeStamp, joinPageFor } from '../../src/shared/join-welcome';
import { PROGRAM_KINDS } from '../../src/shared/schemas/programs';
import { joinPageSection } from '../../src/shared/schemas/settings';

describe('kind-aware join welcome', () => {
  it('the settings default is still the stamp-card line (so saved shops are recognisable)', () => {
    expect(joinPageSection.parse({}).welcome).toBe(OLD_DEFAULT_WELCOME);
  });
  it('only a stamp card with the switch on grants (and promises) the welcome stamp', () => {
    for (const k of PROGRAM_KINDS) {
      for (const on of [true, false]) {
        const promised = /on us|free|first one/i.test(defaultWelcome(k, on));
        expect(promised, `${k} ${on}`).toBe(grantsWelcomeStamp(k, on));
        expect(joinPageFor({ welcome: OLD_DEFAULT_WELCOME, welcomeStamp: on }, k).welcomeStamp).toBe((k === 'stamps' || k === 'spin') && on);
      }
    }
    expect(defaultWelcome('challenge', true)).toBe('Check in every time you visit and build your streak.');
  });
  it("a shop's own text is never replaced, only the exact old default", () => {
    const own = 'One stamp every time you visit. The first one is on us!'; // not byte-identical: theirs
    expect(joinPageFor({ welcome: own, welcomeStamp: true }, 'challenge').welcome).toBe(own);
    expect(joinPageFor({ welcome: '', welcomeStamp: true }, 'challenge').welcome).toBe('');
    expect(joinPageFor({ welcome: OLD_DEFAULT_WELCOME, welcomeStamp: true }, 'stamps').welcome).toBe(OLD_DEFAULT_WELCOME);
    expect(joinPageFor({ welcome: OLD_DEFAULT_WELCOME, welcomeStamp: false }, 'stamps').welcome).toBe('One stamp every time you visit.');
  });
  it('uses the Spin welcome draft setting and preserves merchant-written text', () => {
    const jp = { welcome: OLD_DEFAULT_WELCOME, welcomeStamp: true };
    expect(joinPageFor(jp, 'spin', { firstStampFree: true })).toEqual(jp);
    expect(joinPageFor(jp, 'spin', { firstStampFree: false })).toEqual({
      welcome: 'One stamp every time you visit. A full card earns you a spin.', welcomeStamp: false,
    });
  });

});
