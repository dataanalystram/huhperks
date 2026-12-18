import { describe, expect, it } from 'vitest';
import { CAMPAIGN_OFFER_VALUE_MAX, campaignOffer, campaignOfferFirstDay, campaignOfferTimingIssue } from '../../src/shared/schemas/settings';

describe('campaign-offer guardrails', () => {
  const validDay = '2028-02-29';

  it.each(Object.keys(CAMPAIGN_OFFER_VALUE_MAX) as (keyof typeof CAMPAIGN_OFFER_VALUE_MAX)[])('enforces the whole-number bounds for %s', kind => {
    const max = CAMPAIGN_OFFER_VALUE_MAX[kind];
    const offer = { kind, onWhat: 'Tea', lastDay: validDay };
    expect(campaignOffer.safeParse({ ...offer, value: max }).success).toBe(true);
    for (const value of [0, -1, 0.5, max + 1, NaN]) expect(campaignOffer.safeParse({ ...offer, value }).success).toBe(false);
  });

  it('requires a named free item and rejects impossible or missing dates', () => {
    expect(campaignOffer.safeParse({ kind: 'free_item', onWhat: '  ', value: 1, lastDay: validDay }).success).toBe(false);
    expect(campaignOffer.parse({ kind: 'free_item', onWhat: ' Iced   tea ', value: 1, lastDay: validDay }).onWhat).toBe('Iced tea');
    for (const lastDay of ['', '2027-02-29', '2027-04-31', '2027-7-02']) {
      expect(campaignOffer.safeParse({ kind: 'percent_off', value: 10, lastDay }).success, lastDay).toBe(false);
    }
  });

  it('uses the shop’s local calendar and permits expiry on the scheduled send day', () => {
    const now = Date.parse('2026-12-18T23:30:00Z');
    const scheduled = Date.parse('2026-12-21T23:30:00Z');
    expect(campaignOfferFirstDay('Pacific/Auckland', now)).toBe('2026-12-19');
    expect(campaignOfferFirstDay('Pacific/Auckland', now, scheduled)).toBe('2026-12-22');
    expect(campaignOfferFirstDay('America/Los_Angeles', now, scheduled)).toBe('2026-12-21');
    expect(campaignOfferTimingIssue({ lastDay: '2026-12-18' }, 'Pacific/Auckland', now)).toMatch(/before today/);
    expect(campaignOfferTimingIssue({ lastDay: '2026-12-21' }, 'Pacific/Auckland', now, scheduled)).toMatch(/scheduled send day/);
    expect(campaignOfferTimingIssue({ lastDay: '2026-12-22' }, 'Pacific/Auckland', now, scheduled)).toBeNull();
    expect(campaignOfferFirstDay('Pacific/Auckland', now, Number.MAX_SAFE_INTEGER)).toBe('2026-12-19');
  });
});
