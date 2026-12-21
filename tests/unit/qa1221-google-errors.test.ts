/** QA 21 Dec 2026: transient Google artwork failures retry; Google's message is kept, sanitised, in last_error. */
import { describe, expect, it } from 'vitest';
import { TRANSIENT_GOOGLE_400, classify, cleanGoogleMessage } from '../../src/worker/wallet/google';

describe('Google errors: transient artwork failures and sanitised messages', () => {
  it('"Image cannot be loaded" (a 400) is retryable; other 4xx stay final; 5xx/429 retry', () => {
    expect(classify(400, 'class insert 400: Image cannot be loaded').retryable).toBe(true);
    expect(classify(400, 'object patch 400: Invalid barcode').retryable).toBe(false);
    expect(classify(400, '').retryable).toBe(false);
    expect(classify(403, 'object patch 403: Image cannot be loaded').retryable).toBe(false);
    expect(classify(503, 'x').retryable).toBe(true);
    expect(classify(429, 'x').retryable).toBe(true);
    expect(TRANSIENT_GOOGLE_400.test('Unable to fetch image')).toBe(true);
  });
  it('keeps the message but drops ids, query strings and line breaks', () => {
    const m = cleanGoogleMessage('Image cannot be loaded: https://perks.example/brand/a.png?x=1\nfor 1000000000000000001.mbr_ABCDEFGHIJKLMNOPQRSTUV object mbr_ABCDEFGHIJKLMNOPQRSTUV issuer 1000000000000000001');
    expect(m).toBe('Image cannot be loaded: https://perks.example/brand/a.png for <id> object <id> issuer <id>');
    expect(cleanGoogleMessage('x'.repeat(400)).length).toBe(160);
  });
});
