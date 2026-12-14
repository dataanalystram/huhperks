/**
 * Idempotency-Key for mutating endpoints (Stripe-style):
 *  - first request with a key stores a placeholder, runs, then stores status + body;
 *  - a retry with the same key and same body replays the stored response (Idempotent-Replayed: true);
 *  - same key with a different body -> 422 IDEMPOTENCY_KEY_REUSED;
 *  - same key while the first is still running -> 409 IDEMPOTENCY_IN_PROGRESS (retryable);
 *  - 5xx responses are not stored, so the client can retry the same key.
 * Keys are scoped per signed-in user (or per public scope) and pruned after 24 h.
 */
import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from './types';
import { ApiError, sendError } from '../lib/errors';
import { sha256Hex } from '../lib/crypto';

const KEY_RE = /^[A-Za-z0-9_.:-]{8,100}$/;
export const IDEMPOTENCY_TTL_MS = 24 * 3600_000;

export function idempotent(opts: { required: boolean } = { required: true }): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const key = c.req.header('idempotency-key');
    if (!key) {
      if (opts.required) return sendError(c, new ApiError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Send an Idempotency-Key header'));
      return next();
    }
    if (!KEY_RE.test(key)) return sendError(c, new ApiError(400, 'BAD_REQUEST', 'Idempotency-Key must be 8-100 safe characters'));
    const user = c.get('user');
    const scope = user ? `u:${user.id}` : `p:${c.req.path}`;
    const body = await c.req.raw.clone().text();
    const hash = await sha256Hex(`${c.req.method} ${c.req.path}\n${body}`);
    const db = c.env.DB;
    const now = Date.now();
    const ins = await db
      .prepare(`INSERT INTO idempotency_keys (scope, idem_key, request_hash, created_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING`)
      .bind(scope, key, hash, now)
      .run();
    if (ins.meta.changes === 0) {
      const prev = await db
        .prepare(`SELECT request_hash, status_code, response_body, created_at FROM idempotency_keys WHERE scope = ? AND idem_key = ?`)
        .bind(scope, key)
        .first<{ request_hash: string; status_code: number | null; response_body: string | null; created_at: number }>();
      if (prev && prev.created_at < now - IDEMPOTENCY_TTL_MS) {
        await db.prepare(`DELETE FROM idempotency_keys WHERE scope = ? AND idem_key = ?`).bind(scope, key).run();
        return sendError(c, new ApiError(409, 'IDEMPOTENCY_IN_PROGRESS', 'Key expired; retry', undefined, true));
      }
      if (!prev || prev.request_hash !== hash) {
        return sendError(c, new ApiError(422, 'IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was used for a different request'));
      }
      if (prev.status_code == null) {
        return sendError(c, new ApiError(409, 'IDEMPOTENCY_IN_PROGRESS', 'The first request with this key is still running', undefined, true));
      }
      return new Response(prev.response_body, {
        status: prev.status_code,
        headers: { 'content-type': 'application/json; charset=utf-8', 'idempotent-replayed': 'true' },
      });
    }
    try {
      await next();
    } catch (e) {
      await db.prepare(`DELETE FROM idempotency_keys WHERE scope = ? AND idem_key = ?`).bind(scope, key).run();
      throw e;
    }
    const status = c.res.status;
    if (status >= 500) {
      await db.prepare(`DELETE FROM idempotency_keys WHERE scope = ? AND idem_key = ?`).bind(scope, key).run();
      return;
    }
    const text = await c.res.clone().text();
    await db
      .prepare(`UPDATE idempotency_keys SET status_code = ?, response_body = ? WHERE scope = ? AND idem_key = ?`)
      .bind(status, text.slice(0, 32_000), scope, key)
      .run();
  };
}
