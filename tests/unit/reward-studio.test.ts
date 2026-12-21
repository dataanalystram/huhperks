// Reward Studio (16 Dec 2026): presets, palette, finish recommendation, config mapping, per-event resolution, the
// engraved pattern, the ticket policy, the redemption reference and the library's flash-rate guard. Pure functions only.
import { describe, expect, it } from 'vitest';
import {
  AFTER_REDEEM_EFFECTS, CHECK_BACKGROUNDS, DORMANT_EVENTS, EFFECT_GROUPS, EVENTS, FINISHES, FINISH_META, LEGACY_EFFECTS, LEGACY_TO_STUDIO, LIVE_EVENTS,
  PARTICLE_MIN_CONTRAST, PRESETS, PRESET_IDS, STUDIO_EFFECTS, TICKET_POLICY_MS,
  contrast, fromPreset, initials, normaliseReference, paletteFor, recommendFinish, redemptionReference, resolveCelebration, seasonalFor, seedOf,
  signaturePattern, stampEvent, studioFromLegacy, ticketTiming, visitMilestone, type StudioConfig,
} from '../../src/shared/studio';
import { rewardStudioSection, studioConfig } from '../../src/shared/schemas/studio';
import { rewardMoment, parseKindConfig } from '../../src/shared/schemas/programs';
import { parseSection } from '../../src/shared/schemas/settings';
import { celebrationColours } from '../../src/shared/schemas/design';
import * as lib from '../../src/web/premium/celebrations.mjs';

describe('effects', () => {
  it('the studio names exactly the library\'s 21 effects, each in one gallery group', () => {
    expect([...STUDIO_EFFECTS]).toEqual([...lib.EFFECTS]);
    const grouped = EFFECT_GROUPS.flatMap((g) => g.effects);
    expect(grouped).toHaveLength(21);
    expect(new Set(grouped)).toEqual(new Set(STUDIO_EFFECTS));
    expect(EFFECT_GROUPS.map((g) => g.label)).toEqual(['Popular', 'Elegant', 'Party', 'Luxury', 'Seasonal', 'Minimal']);
  });
  it('fireworks never burst more than 2.5 times a second at any length (WCAG 2.3.1: under 3 flashes per second)', () => {
    for (let d = 1; d <= 10; d += 0.5) {
      const bursts = lib.fireworkTimes(d).map((t: number, i: number) => t + lib.rocketClimb(i)).sort((a: number, b: number) => a - b);
      for (let i = 1; i < bursts.length; i++) expect(bursts[i]! - bursts[i - 1]!, `duration ${d}`).toBeGreaterThanOrEqual(lib.FLASH_GAP_S);
      // and never three bursts inside any one-second window
      for (let i = 2; i < bursts.length; i++) expect(bursts[i]! - bursts[i - 2]!).toBeGreaterThan(0.8);
    }
  });
  it('low-end devices get a smaller particle budget', () => {
    expect(lib.defaultParticleCap({ hardwareConcurrency: 4, deviceMemory: 4 })).toBe(180);
    expect(lib.defaultParticleCap({ hardwareConcurrency: 8, deviceMemory: 2 })).toBe(180);
    expect(lib.defaultParticleCap({ hardwareConcurrency: 8, deviceMemory: 8 })).toBe(350);
  });
});

describe('presets', () => {
  it('eight one-click presets match the brief table', () => {
    expect(PRESETS.map((p) => [p.id, p.effect, p.finish])).toEqual([
      ['signature', 'confetti', 'lavender-titanium'],
      ['luxury', 'gold-rain', 'champagne-gold'],
      ['executive', 'light-burst', 'black-titanium'],
      ['boutique', 'petals', 'rose-gold'],
      ['modern', 'magic-stars', 'brushed-silver'],
      ['playful', 'streamers', 'holographic'],
      ['minimal', 'ripple', 'midnight-chrome'],
      ['grand', 'grand', 'champagne-gold'],
    ]);
    expect(PRESETS.map((p) => p.id)).toEqual([...PRESET_IDS]);
  });
  it('choosing a preset sets everything, keeps the owner\'s own extras, and the result is valid config', () => {
    const before = fromPreset('signature');
    before.card.pattern = true;
    before.celebration.duration = 6;
    const after = fromPreset('executive', before);
    expect(after.preset).toBe('executive');
    expect(after.celebration).toMatchObject({ mode: 'pick', effect: 'light-burst', intensity: 'low', duration: 6, sound: false });
    expect(after.card).toEqual({ finish: 'black-titanium', seal: true, pattern: true });
    expect(after.palette.mode).toBe('original');
    for (const id of PRESET_IDS) expect(studioConfig.safeParse(fromPreset(id)).success).toBe(true);
  });
});

describe('palette', () => {
  it('brand = the card\'s colours plus neighbours; original = the library\'s own; custom = the owner\'s (max 4, valid hex only)', () => {
    expect(paletteFor('brand', '#1B2A41', '#E9B44C', [], '#FFFFFF').length).toBe(celebrationColours('#1B2A41', '#E9B44C').length);
    expect(paletteFor('original', '#1B2A41', '#E9B44C')).toEqual([]);
    expect(paletteFor('custom', '#111111', '#B8F000', ['#FF0000', 'nope', '#00FF00', '#0000FF', '#FFFF00', '#FF00FF'], '#777777')).toHaveLength(4);
  });
  it('every colour stands out on light, dark and photo screens (too-close colours are lifted)', () => {
    for (const bg of Object.values(CHECK_BACKGROUNDS)) {
      for (const [card, stamp] of [['#111111', '#B8F000'], ['#FCE4EC', '#D6336C'], ['#F6F4EE', '#FFFFFF'], ['#111111', '#141414'], ['#6B6B6B', '#707070']]) {
        for (const c of paletteFor('brand', card!, stamp!, [], bg)) expect(contrast(c, bg), `${c} on ${bg}`).toBeGreaterThanOrEqual(PARTICLE_MIN_CONTRAST);
      }
      for (const c of paletteFor('custom', '#111111', '#111111', ['#FFFFFF', '#111111', '#6B6B6B'], bg)) expect(contrast(c, bg)).toBeGreaterThanOrEqual(PARTICLE_MIN_CONTRAST);
    }
  });
  it('material effects keep their material: the palette is only colours, the library draws gold/coins/bubbles itself', () => {
    expect(lib.palette('#123456', '#abcdef')[0]).toBe('#123456');
  });
});

describe('finish recommendation', () => {
  it('is deterministic and follows the colour rules', () => {
    expect(recommendFinish('#3B1F4A', '#D6336C').finish).toBe('lavender-titanium'); // plum card
    expect(recommendFinish('#1E1B2E', '#C9B6FF').finish).toBe('lavender-titanium'); // very dark violet
    expect(recommendFinish('#FCE4EC', '#D6336C').finish).toBe('rose-gold'); // blush
    expect(recommendFinish('#1B2A41', '#E9B44C').finish).toBe('champagne-gold'); // gold stamp
    expect(recommendFinish('#7A1F1F', '#FFFFFF').finish).toBe('brushed-copper'); // brick
    expect(recommendFinish('#111111', '#B8F000').finish).toBe('midnight-chrome'); // black + neon
    expect(recommendFinish('#111111', '#FFFFFF').finish).toBe('black-titanium');
    expect(recommendFinish('#F6F4EE', '#3E8E5A').finish).toBe('brushed-silver');
    for (let i = 0; i < 3; i++) expect(recommendFinish('#0F3B2E', '#B8F000')).toEqual(recommendFinish('#0F3B2E', '#B8F000'));
  });
  it('always names one of the eight finishes with a reason', () => {
    for (const c of ['#000000', '#FFFFFF', '#FF0000', '#00FF00', '#0000FF', '#888888', '#FFD700', '#E6E6FA']) {
      const r = recommendFinish(c, '#B8F000');
      expect(FINISHES).toContain(r.finish);
      expect(r.reason.length).toBeGreaterThan(10);
    }
    expect(Object.keys(FINISH_META)).toEqual([...FINISHES]);
  });
});

describe('config mapping and validation (backward compatible)', () => {
  it('every saved legacy effect maps explicitly; quiet maps to no animation', () => {
    expect(Object.keys(LEGACY_TO_STUDIO).sort()).toEqual([...LEGACY_EFFECTS].sort());
    expect(LEGACY_TO_STUDIO.quiet.mode).toBe('none');
    expect(LEGACY_TO_STUDIO.finale.effect).toBe('grand');
    expect(LEGACY_TO_STUDIO.sparkle.effect).toBe('magic-stars');
    const s = studioFromLegacy('fireworks', '#111111', '#B8F000');
    expect(s.celebration).toMatchObject({ mode: 'pick', effect: 'fireworks' });
    expect(s.card.finish).toBe('midnight-chrome');
    expect(studioFromLegacy('not-an-effect', '#111111', '#FFFFFF').celebration.effect).toBe('confetti');
  });
  it('a card saved before the studio has NO studio: the reward moment schema adds no default', () => {
    const m = rewardMoment.parse({ effect: 'foil' });
    expect(m.effect).toBe('foil');
    expect('studio' in m).toBe(false);
    const k = parseKindConfig('stamps', { stamps: 8, reward: 'A free coffee', moment: { effect: 'quiet' } });
    expect(k.ok && 'studio' in (k.value as { moment: object }).moment).toBe(false);
  });
  it('the published studio and the draft section validate with zod and reject junk', () => {
    const k = parseKindConfig('stamps', { stamps: 8, reward: 'A free coffee', moment: { studio: fromPreset('luxury') } });
    expect(k.ok).toBe(true);
    expect(studioConfig.safeParse({ ...fromPreset('luxury'), card: { finish: 'platinum' } }).success).toBe(false);
    expect(studioConfig.safeParse({ ...fromPreset('luxury'), celebration: { effect: 'lasers' } }).success).toBe(false);
    expect(studioConfig.safeParse({ ...fromPreset('luxury'), celebration: { duration: 30 } }).success).toBe(false);
    expect(studioConfig.safeParse({ ...fromPreset('luxury'), palette: { mode: 'custom', custom: ['red'] } }).success).toBe(false);
    expect(studioConfig.parse({}).celebration.sound).toBe(false); // sound off by default
    expect(rewardStudioSection.parse({})).toEqual({ draft: null, savedAt: null, moment: null, pass: null });
    const sec = parseSection('reward_studio', { draft: fromPreset('modern'), savedAt: '2026-12-16T12:00:00.000Z' });
    expect(sec.ok).toBe(true);
    expect(parseSection('reward_studio', { draft: { preset: 'nope' } }).ok).toBe(false);
  });
});

describe('per-event celebrations', () => {
  const base = (): StudioConfig => fromPreset('signature');
  it('simple: progress plays the small ladder, the unlock plays the shop\'s pick, a redemption plays nothing big', () => {
    expect(resolveCelebration(base(), 'unlocked', '2026-06-01').effect).toBe('confetti');
    expect(resolveCelebration(base(), 'first_stamp', '2026-06-01')).toMatchObject({ effect: 'stamp', intensity: 'low' });
    expect(resolveCelebration(base(), 'halfway', '2026-06-01').effect).toBe('magic-stars');
    expect(resolveCelebration(base(), 'one_left', '2026-06-01').effect).toBe('ripple');
    expect(resolveCelebration(base(), 'redeemed', '2026-06-01').effect).toBeNull();
  });
  it('none, seasonal, auto and surprise', () => {
    const c = base();
    c.celebration.mode = 'none';
    for (const e of EVENTS) expect(resolveCelebration(c, e, '2026-12-25').effect).toBeNull();
    c.celebration.mode = 'seasonal';
    expect(resolveCelebration(c, 'unlocked', '2026-12-25').effect).toBe('snow');
    expect(resolveCelebration(c, 'unlocked', '2026-03-17').effect).toBe('shamrocks');
    expect(resolveCelebration(c, 'unlocked', '2026-06-01').effect).toBe('confetti');
    c.celebration.mode = 'auto';
    expect(resolveCelebration(c, 'unlocked', '2026-10-31').effect).toBe('pumpkins');
    c.celebration.mode = 'surprise';
    expect(resolveCelebration(c, 'unlocked', '2026-06-01', (xs) => xs[2]!).effect).toBe('magic-stars');
    expect(seasonalFor('2026-02-14')).toBe('hearts');
    expect(seasonalFor('2027-01-01')).toBe('fireworks');
  });
  it('advanced: per-event choices win; after a redemption only gentle effects at low intensity', () => {
    const c = base();
    c.events = { mode: 'advanced', overrides: { first_stamp: { effect: 'none', intensity: 'high' }, halfway: { effect: 'balloons', intensity: 'high' }, redeemed: { effect: 'grand', intensity: 'high' } } };
    expect(resolveCelebration(c, 'first_stamp', '2026-06-01').effect).toBeNull();
    expect(resolveCelebration(c, 'halfway', '2026-06-01')).toMatchObject({ effect: 'balloons', intensity: 'high' });
    const r = resolveCelebration(c, 'redeemed', '2026-06-01');
    expect(AFTER_REDEEM_EFFECTS).toContain(r.effect);
    expect(r.intensity).toBe('low');
  });
  it('the card page detects the stamp events and visit milestones from what the server already sends', () => {
    expect(stampEvent(0, 1, 8)).toBe('first_stamp');
    expect(stampEvent(3, 4, 8)).toBe('halfway');
    expect(stampEvent(6, 7, 8)).toBe('one_left');
    expect(stampEvent(7, 8, 8)).toBe('unlocked');
    expect(stampEvent(4, 5, 8)).toBeNull();
    expect(stampEvent(5, 5, 8)).toBeNull();
    expect(visitMilestone(9, 10)).toBe(10);
    expect(visitMilestone(10, 11)).toBeNull();
    expect(visitMilestone(99, 100)).toBe(100);
    expect([...LIVE_EVENTS, ...DORMANT_EVENTS].sort()).toEqual([...EVENTS].sort());
    expect(DORMANT_EVENTS).toEqual(['birthday', 'anniversary']);
  });
});

describe('metal card details', () => {
  it('seal initials and a deterministic engraved pattern per shop', () => {
    expect(initials('Fern & Finch Barbers')).toBe('FF');
    expect(initials('The Open Shelf')).toBe('OS');
    expect(initials('Kaffe')).toBe('KA');
    expect(initials('  ')).toBe('HP');
    const a = signaturePattern(seedOf('Fern & Finch Barbers'));
    expect(signaturePattern(seedOf('Fern & Finch Barbers'))).toEqual(a);
    expect(a.paths.length).toBeGreaterThan(3);
    expect(a.paths.join(' ')).not.toMatch(/[<>"]/);
    const kinds = new Set(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'].map((n) => signaturePattern(seedOf(`Shop ${n}`)).kind));
    expect(kinds.size).toBeGreaterThan(1);
  });
  it('remaining validity follows the EXISTING 15-minute ticket policy', () => {
    expect(TICKET_POLICY_MS).toBe(15 * 60_000);
    expect(ticketTiming(1000, 1000 + TICKET_POLICY_MS, 1000)).toEqual({ remaining: 900, expired: false, fraction: 1, label: '15:00' });
    expect(ticketTiming(0, TICKET_POLICY_MS, TICKET_POLICY_MS).expired).toBe(true);
    expect(() => ticketTiming(10, 5)).toThrow();
  });
  it('the redemption reference is 8 Crockford characters, stable per id, and staff typing is normalised', async () => {
    const r = await redemptionReference('red_AbCdEfGhIjKlMnOpQrStUv');
    expect(r).toMatch(/^[0-9A-HJKMNP-TV-Z]{4} [0-9A-HJKMNP-TV-Z]{4}$/);
    expect(await redemptionReference('red_AbCdEfGhIjKlMnOpQrStUv')).toBe(r);
    expect(await redemptionReference('red_AbCdEfGhIjKlMnOpQrStUw')).not.toBe(r);
    expect(normaliseReference(r.toLowerCase().replace(' ', '-'))).toBe(r);
    expect(normaliseReference('7k3m q9xo')).toBe('7K3M Q9X0');
    expect(normaliseReference('il00 0000')).toBe('1100 0000');
    expect(normaliseReference('short')).toBeNull();
    expect(normaliseReference("x'; drop")).toBeNull();
  });
});

// Owner decision 2026-12-19: every stamp and spin card plays a studio celebration. Old data is read, never migrated.
import { celebrationName, effectiveStudio, legacyFor, studioFromLegacy as fromLegacy } from '../../src/shared/studio';
import { prizeTurn } from '../../src/web/premium/RewardFlow';
import { samplePrize } from '../../src/web/premium/StudioPhone';

describe('every card plays a studio celebration (read path)', () => {
  it('a moment without a studio block reads as its classic effect, mapped; a published studio wins', () => {
    const old = rewardMoment.parse({ effect: 'foil' });
    expect(old).not.toHaveProperty('studio');
    expect(effectiveStudio(old, '#1E1B2E', '#C9B6FF').celebration).toMatchObject({ mode: 'pick', effect: 'gold-rain' });
    expect(effectiveStudio({ effect: 'quiet' }, '#1E1B2E', '#C9B6FF').celebration.mode).toBe('none');
    expect(effectiveStudio(null, '#1E1B2E', '#C9B6FF').celebration.effect).toBe('confetti');
    const published = { ...fromLegacy('confetti', '#1E1B2E', '#C9B6FF'), preset: 'luxury' as const };
    expect(effectiveStudio({ effect: 'foil', studio: published }, '#1E1B2E', '#C9B6FF')).toBe(published);
  });
  it('the classic effect kept beside a studio is its exact twin, Quiet for none, else the saved one', () => {
    const s = fromLegacy('confetti', '#1E1B2E', '#C9B6FF');
    const pick = (effect: Parameters<typeof legacyFor>[0]['celebration']['effect'], mode: 'pick' | 'none' = 'pick') => ({ ...s, celebration: { ...s.celebration, effect, mode } });
    expect(legacyFor(pick('grand'), 'confetti')).toBe('finale');
    expect(legacyFor(pick('stamp'), 'confetti')).toBe('stamp_rain');
    expect(legacyFor(pick('petals'), 'fireworks')).toBe('fireworks');
    expect(legacyFor(pick('petals'), 'quiet')).toBe('confetti');
    expect(legacyFor(pick('ripple', 'none'), 'fireworks')).toBe('quiet');
  });
  it('names what plays for the card hub', () => {
    const s = fromLegacy('fireworks', '#1E1B2E', '#C9B6FF');
    expect(celebrationName(s)).toBe('Fireworks');
    expect(celebrationName({ ...s, celebration: { ...s.celebration, mode: 'none' } })).toBe('No celebration');
    expect(celebrationName({ ...s, celebration: { ...s.celebration, mode: 'surprise' } })).toBe('Surprise me');
  });
});

describe('spin cards: the wheel only draws the server’s prize', () => {
  const prizes = [{ title: 'Free espresso', odds: 'very_often' as const }, { title: 'Free biscuit', odds: 'often' as const }, { title: 'Tote bag', odds: 'rarely' as const }];
  it('turns six times and stops on the middle of the prize’s slice (same maths as the counter)', () => {
    // weights 8, 4, 1 of 13: the biscuit's slice runs 8/13..12/13, middle 10/13
    expect(prizeTurn(prizes, 'Free biscuit')).toBeCloseTo(2160 - (10 / 13) * 360, 6);
    expect(prizeTurn(prizes, 'Free espresso')).toBeCloseTo(2160 - (4 / 13) * 360, 6);
  });
  it('draws nothing for an unknown or missing prize (a stale list never invents a slice)', () => {
    expect(prizeTurn(prizes, 'Something else')).toBeNull();
    expect(prizeTurn(prizes, null)).toBeNull();
  });
  it('the owner’s preview lands on the most likely prize, marked as a sample elsewhere', () => {
    expect(samplePrize(prizes)).toBe('Free espresso');
    expect(samplePrize([])).toBeNull();
  });
});
