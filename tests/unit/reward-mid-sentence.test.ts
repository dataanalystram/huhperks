import { describe, expect, it } from 'vitest';
import { earnSummary, fillPlaceholders, rewardMidSentence } from '../../src/shared/card-model';

describe('rewardMidSentence (reward names read mid-sentence)', () => {
  it('lower-cases a common opening word', () => {
    expect(rewardMidSentence('A free lash fill')).toBe('a free lash fill');
    expect(rewardMidSentence('Free coffee')).toBe('free coffee');
    expect(rewardMidSentence('The 10th cut free')).toBe('the 10th cut free');
  });
  it('changes only the first word', () => {
    expect(rewardMidSentence('Free Lash Fill')).toBe('free Lash Fill');
    expect(rewardMidSentence('A Free Coffee')).toBe('a Free Coffee');
  });
  it('lower-cases sentence-case text', () => {
    expect(rewardMidSentence('Coffee on us')).toBe('coffee on us');
  });
  it('keeps acronyms and proper nouns', () => {
    expect(rewardMidSentence('VIP lounge pass')).toBe('VIP lounge pass');
    expect(rewardMidSentence('BOGO pizza')).toBe('BOGO pizza');
    expect(rewardMidSentence("McGrath's pint")).toBe("McGrath's pint");
    expect(rewardMidSentence('Costa Coffee voucher')).toBe('Costa Coffee voucher');
  });
  it('leaves lower-case, numbers, symbols and empty text alone', () => {
    expect(rewardMidSentence('free coffee')).toBe('free coffee');
    expect(rewardMidSentence('10% off')).toBe('10% off');
    expect(rewardMidSentence('€5 off')).toBe('€5 off');
    expect(rewardMidSentence('')).toBe('');
    expect(rewardMidSentence('A')).toBe('a');
  });
  it('is used by the hub summary and placeholders', () => {
    expect(earnSummary('stamps', { stamps: 6, reward: 'A free lash fill' } as never).line).toBe('stamps, then a free lash fill');
    expect(earnSummary('stamps', { stamps: 6, reward: 'VIP lounge pass' } as never).line).toBe('stamps, then VIP lounge pass');
    expect(fillPlaceholders('Enjoy {reward}', { name: 'x', visits: 1, reward: 'Free Coffee' })).toBe('Enjoy free Coffee');
  });
});
