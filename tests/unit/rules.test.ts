import { describe, expect, it } from 'vitest';
import { applyRedemption, applyRedemptionReversal, applyVisit, applyVisitReversal, cardView, stampsToGo } from '../../src/shared/rules';

describe('rules engine', () => {
  it('empty card', () => {
    expect(cardView(0, 8)).toMatchObject({ state: 'empty', filled: 0, rewardsReady: 0, label: '0 of 8 stamps' });
  });
  it('in progress', () => {
    expect(cardView(3, 8)).toMatchObject({ state: 'in_progress', filled: 3, carry: 0 });
  });
  it('one below threshold is not reward-ready', () => {
    expect(cardView(7, 8).state).toBe('in_progress');
    expect(stampsToGo(7, 8)).toBe(1);
  });
  it('exactly at threshold is reward-ready', () => {
    expect(cardView(8, 8)).toMatchObject({ state: 'reward_ready', filled: 8, carry: 0, rewardsReady: 1, label: 'Reward ready' });
    expect(stampsToGo(8, 8)).toBe(0);
  });
  it('carry-over beyond threshold', () => {
    expect(cardView(10, 8)).toMatchObject({ state: 'reward_ready', carry: 2, rewardsReady: 1 });
    expect(cardView(16, 8).rewardsReady).toBe(2);
  });
  it('visit adds exactly one', () => {
    expect(applyVisit(7)).toEqual({ ok: true, stamps: 8 });
  });
  it('redeem needs a full card and spends exactly required', () => {
    expect(applyRedemption(7, 8)).toEqual({ ok: false, error: 'NO_REWARD_AVAILABLE' });
    expect(applyRedemption(8, 8)).toEqual({ ok: true, stamps: 0 });
    expect(applyRedemption(11, 8)).toEqual({ ok: true, stamps: 3 });
  });
  it('second redemption after spending is denied', () => {
    const first = applyRedemption(8, 8);
    expect(first.ok && applyRedemption(first.stamps, 8)).toEqual({ ok: false, error: 'NO_REWARD_AVAILABLE' });
  });
  it('reversal never goes below zero (stamp spent on reward)', () => {
    expect(applyVisitReversal(0)).toEqual({ ok: false, error: 'STAMP_ALREADY_SPENT' });
    expect(applyVisitReversal(1)).toEqual({ ok: true, stamps: 0 });
  });
  it('undo at threshold drops reward-ready', () => {
    const r = applyVisitReversal(8);
    expect(r.ok && cardView(r.stamps, 8).state).toBe('in_progress');
  });
  it('redemption reversal restores stamps', () => {
    expect(applyRedemptionReversal(0, 8)).toEqual({ ok: true, stamps: 8 });
  });
  it('rejects invalid rules', () => {
    expect(() => cardView(1, 2)).toThrow(RangeError);
    expect(() => cardView(1, 21)).toThrow(RangeError);
    expect(() => cardView(-1, 8)).toThrow(RangeError);
    expect(() => cardView(1.5, 8)).toThrow(RangeError);
  });
});
