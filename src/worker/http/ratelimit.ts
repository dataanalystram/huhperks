/**
 * Fixed-window rate limiter on D1 (free plan; no KV/DO needed). One upsert per checked request.
 * Client IPs are hashed before storage. Buckets are pruned by the cron job.
 */
import type { Context, MiddlewareHandler } from 'hono';
import type { AppEnv } from './types';
import { ApiError, sendError } from '../lib/errors';
import { sha256Hex } from '../lib/crypto';
import { withD1Retry } from '../lib/d1-retry';

export interface Limit {
  name: string;
  max: number;
  windowMs: number;
  key: (c: Context<AppEnv>) => string | Promise<string>;
}

export async function ipKey(c: Context<AppEnv>): Promise<string> {
  const ip = c.req.header('cf-connecting-ip') ?? c.req.header('x-real-ip') ?? 'local';
  // HP-SEC-12 (v5): peppered with a server secret when set, so a leaked rate_limits table cannot be brute-forced back to IPs.
  return (await sha256Hex(`ip:${c.env.IP_HASH_PEPPER ?? ''}:${ip}`)).slice(0, 24);
}

export async function hit(db: D1Database, bucket: string, max: number, windowMs: number, now = Date.now()): Promise<{ ok: boolean; retryAfter: number }> {
  const start = Math.floor(now / windowMs) * windowMs;
  // B8: a transient D1 error here used to fail the whole request (signup, join, stamps); at worst a retry counts twice.
  const row = await withD1Retry(() =>
    db
      .prepare(
        `INSERT INTO rate_limits (bucket, window_start, count) VALUES (?, ?, 1)
       ON CONFLICT(bucket, window_start) DO UPDATE SET count = count + 1 RETURNING count`,
      )
      .bind(bucket, start)
      .first<{ count: number }>(),
  );
  const n = row?.count ?? 1;
  return { ok: n <= max, retryAfter: Math.ceil((start + windowMs - now) / 1000) };
}

export function rateLimit(limit: Limit): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const k = await limit.key(c);
    const r = await hit(c.env.DB, `${limit.name}:${k}`, limit.max, limit.windowMs);
    if (!r.ok) {
      c.header('Retry-After', String(r.retryAfter));
      return sendError(c, new ApiError(429, 'RATE_LIMITED', 'Too many attempts. Please wait a moment and try again.', undefined, true));
    }
    return next();
  };
}

export const LIMITS = {
  signup: { name: 'signup', max: 5, windowMs: 3600_000, key: ipKey },
  login: { name: 'login', max: 10, windowMs: 900_000, key: ipKey },
  join: { name: 'join', max: 20, windowMs: 600_000, key: ipKey },
  publicCard: { name: 'card', max: 120, windowMs: 60_000, key: ipKey },
  invite: { name: 'invite', max: 20, windowMs: 3600_000, key: ipKey },
  staffWrite: { name: 'staffw', max: 120, windowMs: 60_000, key: (c: Context<AppEnv>) => c.get('user')?.id ?? 'anon' },
  walletProcess: { name: 'wproc', max: 6, windowMs: 60_000, key: (c: Context<AppEnv>) => c.get('user')?.id ?? 'anon' },
  lookup: { name: 'lookup', max: 90, windowMs: 60_000, key: (c: Context<AppEnv>) => c.get('user')?.id ?? 'anon' },
} satisfies Record<string, Limit>;

/**
 * Edge limiter in front of the D1 limiter: Workers Rate Limiting binding (free plan, per-colo, eventually consistent).
 * Cheap first gate for bursts; the D1 fixed windows above stay as the durable, global limit. A missing binding
 * (tests, older runtimes) just skips this gate.
 */
export function edgeLimit(binding: 'RL_AUTH' | 'RL_JOIN' | 'RL_STAMP', key: (c: Context<AppEnv>) => string | Promise<string>): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const rl = c.env[binding];
    if (rl) {
      const { success } = await rl.limit({ key: `${binding}:${await key(c)}` });
      if (!success) {
        c.header('Retry-After', '60');
        return sendError(c, new ApiError(429, 'RATE_LIMITED', 'Too many attempts. Please wait a moment and try again.', undefined, true));
      }
    }
    return next();
  };
}
export const userKey = (c: Context<AppEnv>) => c.get('user')?.id ?? 'anon';
