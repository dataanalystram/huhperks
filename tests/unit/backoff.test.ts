import { describe, expect, it } from 'vitest';
import { backoffMs, MAX_ATTEMPTS } from '../../src/worker/services/outbox';

describe('outbox backoff', () => {
  it('is exponential and capped', () => {
    expect(backoffMs(1)).toBe(30_000);
    expect(backoffMs(2)).toBe(60_000);
    expect(backoffMs(3)).toBe(120_000);
    expect(backoffMs(20)).toBe(3_600_000);
  });
  it('retry is bounded', () => {
    expect(MAX_ATTEMPTS).toBeGreaterThan(3);
    expect(MAX_ATTEMPTS).toBeLessThanOrEqual(10);
  });
});
