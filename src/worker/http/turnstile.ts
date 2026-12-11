/**
 * Cloudflare Turnstile (free) on owner sign-up / sign-in and customer join.
 *
 * - The browser widget puts a one-time token in the JSON body as `turnstileToken`; the Worker verifies it with
 *   Siteverify before doing anything else in the handler. There is no header, flag or environment that skips this.
 * - local + staging use Cloudflare's public always-pass TEST keys (wrangler.jsonc), so automated suites still run
 *   against the real Siteverify endpoint. Production must have a real widget: a test secret or a missing secret
 *   there fails closed (503).
 * - Tokens are never logged.
 */
import type { Context } from 'hono';
import type { AppEnv } from './types';
import { ApiError } from '../lib/errors';

export const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
export type HumanAction = 'signup' | 'login' | 'join';

/** Cloudflare's documented dummy secrets (always pass / always fail / token spent). */
const TEST_SECRET_RE = /^[123]x0000000000000000000000000000000AA$/;

interface SiteverifyResult {
  success: boolean;
  'error-codes'?: string[];
  hostname?: string;
  action?: string;
  metadata?: { result_with_testing_key?: boolean };
}

export function turnstileConfigured(env: { APP_ENV: string; TURNSTILE_SECRET_KEY?: string; TURNSTILE_SITE_KEY?: string }): boolean {
  const secret = env.TURNSTILE_SECRET_KEY ?? '';
  if (!secret || !env.TURNSTILE_SITE_KEY) return false;
  if (env.APP_ENV === 'production' && TEST_SECRET_RE.test(secret)) return false;
  return true;
}

/** Throws unless the request carries a Turnstile token that Siteverify accepts for this action. */
export async function requireHuman(c: Context<AppEnv>, body: Record<string, unknown>, action: HumanAction): Promise<void> {
  if (!turnstileConfigured(c.env)) {
    console.error('turnstile not configured', c.env.APP_ENV);
    throw new ApiError(503, 'HUMAN_CHECK_UNAVAILABLE', 'This is switched off on our side right now. Please try again later.', undefined, true);
  }
  const token = typeof body.turnstileToken === 'string' ? body.turnstileToken : '';
  if (!token || token.length > 2048) throw new ApiError(400, 'HUMAN_CHECK_FAILED', 'Please complete the quick check that you are not a bot, then try again.');
  let r: SiteverifyResult;
  try {
    const res = await fetch(SITEVERIFY_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ secret: c.env.TURNSTILE_SECRET_KEY, response: token, remoteip: c.req.header('cf-connecting-ip') ?? undefined }),
    });
    r = (await res.json()) as SiteverifyResult;
  } catch {
    console.error('turnstile siteverify unreachable');
    throw new ApiError(503, 'HUMAN_CHECK_UNAVAILABLE', 'We could not run the bot check just now. Please try again in a moment.', undefined, true);
  }
  if (!r.success) throw new ApiError(403, 'HUMAN_CHECK_FAILED', 'The bot check did not pass or expired. Please try it again.');
  // Real widgets: the token must have been issued on our own hostname, for this form.
  if (!r.metadata?.result_with_testing_key) {
    const host = new URL(c.env.APP_ORIGIN).hostname;
    if (r.hostname !== host || (r.action && r.action !== action)) throw new ApiError(403, 'HUMAN_CHECK_FAILED', 'The bot check did not pass or expired. Please try it again.');
  }
}
