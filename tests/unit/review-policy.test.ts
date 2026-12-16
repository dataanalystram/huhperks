// ROADMAP-2 Phase 1: the Google review ask is never gated on a rating and never rewarded.
import { describe, expect, it } from 'vitest';
import { googleAskDue } from '../../src/shared/review-policy';
import { AUTOMATION_DEFAULTS, reviewsSection } from '../../src/shared/schemas/settings';

const on = { askGoogle: true, afterVisits: 3, googleLink: 'https://g.page/r/synthetic/review' };

describe('google review ask', () => {
  it('depends on the switch, an https link and the visit count only (the function takes no rating at all)', () => {
    expect(googleAskDue(on, 3)).toBe(true);
    expect(googleAskDue(on, 2)).toBe(false);
    expect(googleAskDue({ ...on, askGoogle: false }, 10)).toBe(false);
    expect(googleAskDue({ ...on, googleLink: '' }, 10)).toBe(false);
    expect(googleAskDue({ ...on, googleLink: 'http://g.page/x' }, 10)).toBe(false);
    expect(googleAskDue.length).toBe(2);
  });
  it('the settings schema has no "happy" threshold any more and drops one an old client sends', () => {
    const r = reviewsSection.parse({ askGoogle: true, afterVisits: 2, happyFrom: 4, googleLink: on.googleLink });
    expect(r).toEqual({ askGoogle: true, afterVisits: 2, googleLink: on.googleLink });
    expect(Object.keys(reviewsSection.parse({}))).not.toContain('happyFrom');
  });
  it('the review ask carries no bonus stamps by default', () => {
    expect(AUTOMATION_DEFAULTS.review_request.config.bonusStamps).toBe(0);
  });
});
