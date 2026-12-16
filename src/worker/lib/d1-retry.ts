/**
 * Retry for D1's transient errors (real Google Wallet test finding B8, 16 Dec 2026).
 *
 * Staging logged one owner signup failing with "D1_ERROR: Internal error while starting up D1 DB storage caused object
 * to be reset" (Workers Observability, the only D1_ERROR in 7 days). Cloudflare documents these as transient: the
 * Durable Object behind the database restarted, and the same query succeeds when sent again. Only those messages are
 * retried, a few times with a short backoff; every other error (a constraint, bad SQL) is thrown at once.
 * Callers wrap only writes that are safe to send twice, or that detect their own earlier success (see auth signup).
 */
const TRANSIENT = /Network connection lost|object to be reset|reset because its code was updated|transient issue|D1 DB is overloaded|Too many requests queued/i;

export function isTransientD1Error(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : typeof e === 'string' ? e : '';
  return TRANSIENT.test(msg);
}

export const D1_RETRY_DELAYS_MS = [60, 250] as const;

export async function withD1Retry<T>(fn: () => Promise<T>, delays: readonly number[] = D1_RETRY_DELAYS_MS): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= delays.length || !isTransientD1Error(e)) throw e;
      await new Promise((r) => setTimeout(r, delays[i]));
    }
  }
}
