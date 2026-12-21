// "When it's full" (/app/reward): the editor's pure rules — token insertion at the caret, validation copy, which
// preview states a card has, per-kind pages and the draft round trip.
import { describe, expect, it } from 'vitest';
import { draftEdit, draftValue, insertToken, kindPage, liveEdit, PASS_MAX, previewStates, problems, publishedMoment, same, stateLabel } from '../../src/web/app/pages/card/reward/model';
import { rewardStudioSection } from '../../src/shared/schemas/studio';

const moment = { effect: 'finale' as const, headline: '{name}, you made it!', message: 'Thanks for coming back {visits} times.', thankYouStamps: 0, selfRedeem: true };
const design = { cardColor: '#14141A', stampColor: '#D5FF39' };

describe('insertToken', () => {
  it('puts the token at the caret, replaces a selection and moves the caret after it', () => {
    expect(insertToken('Hi there', 'name', 3, 3, 60)).toEqual({ text: 'Hi {name}there', caret: 9 });
    expect(insertToken('Hi there', 'name', 3, 8, 60)).toEqual({ text: 'Hi {name}', caret: 9 });
  });
  it('appends when no field had focus, and refuses to overflow the limit', () => {
    expect(insertToken('Hi ', 'reward', null, null, 60).text).toBe('Hi {reward}');
    expect(insertToken('x'.repeat(58), 'name', 0, 0, 60)).toEqual({ text: 'x'.repeat(58), caret: 0 });
  });
});

describe('problems', () => {
  const base = liveEdit(moment, null, design);
  it('a fresh card has none', () => expect(problems(base)).toEqual({}));
  it('names the field and says what to do', () => {
    expect(problems({ ...base, headline: '  ' }).headline).toBe('Write a headline.');
    expect(problems({ ...base, message: 'a <b>' }).message).toMatch(/Angle brackets/);
    expect(problems({ ...base, pass: { enabled: true, message: 'x'.repeat(PASS_MAX + 1) } }).pass).toMatch(/Google cuts/);
    expect(problems({ ...base, pass: { enabled: true, message: '' } }).pass).toMatch(/switch it off/);
    expect(problems({ ...base, pass: { enabled: false, message: '' } }).pass).toBeUndefined();
  });
});

describe('preview states', () => {
  it('with swipe the phone walks the whole journey; without swipe it stops at the counter', () => {
    expect(previewStates(true)).toEqual(['available', 'celebrating', 'swipe', 'processing', 'redeemed', 'expired', 'wallet']);
    expect(previewStates(false)).toEqual(['available', 'celebrating', 'swipe', 'wallet']);
    expect(previewStates(false, false)).toEqual(['available', 'message', 'swipe', 'wallet']);
    expect(stateLabel('message', false, false)).toBe('Reward message');
    expect(stateLabel('swipe', false, false)).toBe('At the counter');
  });
  it('a spin card swipes to spin and lands on a prize', () => {
    expect(stateLabel('swipe', true, true)).toBe('Swipe to spin');
    expect(stateLabel('processing', true, true)).toBe('Spinning');
    expect(stateLabel('redeemed', true, true)).toBe('Prize ticket');
  });
});

describe('kind pages', () => {
  it('only stamp and spin cards have a full-card moment', () => {
    expect(kindPage('stamps')).toBe('full');
    expect(kindPage('spin')).toBe('spin');
    expect(kindPage('challenge')).toBe('challenge');
    for (const k of ['points', 'levels', 'prepaid', 'membership', 'visit_pack', 'coupon'] as const) expect(kindPage(k)).toBe('design-only');
  });
});

describe('draft round trip', () => {
  it('a saved draft parses on the server and reloads as the same edit', () => {
    const live = liveEdit(moment, null, design);
    const edit = { ...live, headline: 'Well done {name}', selfRedeem: false, pass: { enabled: true, message: 'Your reward is ready.' } };
    const value = rewardStudioSection.parse(draftValue(edit, '2026-12-19T10:00:00.000Z'));
    expect(same(draftEdit(live, value), edit)).toBe(true);
    expect(draftEdit(live, { draft: null, moment: null, pass: null })).toBeNull();
  });
  it('an old draft that picked a classic effect still loads, as a studio edit', () => {
    const live = liveEdit(moment, null, design);
    const old = rewardStudioSection.parse({ draft: null, savedAt: '2026-12-18T10:00:00.000Z', moment: { engine: 'classic', effect: 'fireworks', headline: 'Done', message: 'Thanks', thankYouStamps: 1, selfRedeem: false }, pass: null });
    const e = draftEdit(live, old)!;
    expect(e).not.toHaveProperty('engine');
    expect(e.headline).toBe('Done');
    expect(e.studio).toEqual(live.studio);
    // a draft written today parses without an engine and defaults to studio
    expect(rewardStudioSection.parse({ moment: { effect: 'confetti', headline: 'a', message: 'b', thankYouStamps: 0, selfRedeem: false } }).moment?.engine).toBe('studio');
  });
});

describe('every card plays a studio celebration', () => {
  it('a moment saved with only a classic effect reads as its studio equivalent', () => {
    const live = liveEdit(moment, null, design);
    expect(live.studio.celebration).toMatchObject({ mode: 'pick', effect: 'grand' });
    expect(liveEdit({ ...moment, effect: 'quiet' }, null, design).studio.celebration.mode).toBe('none');
  });
  it('Publish always writes the studio, with the nearest classic effect beside it for older readers', () => {
    const live = liveEdit(moment, null, design);
    expect(publishedMoment(live)).toHaveProperty('studio');
    expect(publishedMoment(live).effect).toBe('finale');
    const petals = { ...live, studio: { ...live.studio, celebration: { ...live.studio.celebration, effect: 'petals' as const } } };
    expect(publishedMoment(petals).effect).toBe('finale'); // no classic twin: the saved one stays
    const sparkle = { ...live, studio: { ...live.studio, celebration: { ...live.studio.celebration, effect: 'magic-stars' as const } } };
    expect(publishedMoment(sparkle).effect).toBe('sparkle');
    const none = { ...live, studio: { ...live.studio, celebration: { ...live.studio.celebration, mode: 'none' as const } } };
    expect(publishedMoment(none).effect).toBe('quiet');
  });
  it('a shop that never published a studio is shown as published (customers already see the derived one)', () => {
    const live = liveEdit(moment, null, design);
    expect(same(publishedMoment(liveEdit(moment, null, design)), publishedMoment(live))).toBe(true);
  });
});
