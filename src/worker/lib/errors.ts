import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

/**
 * One error shape for every API response:
 *   { "error": { "code": "NO_REWARD_AVAILABLE", "message": "...", "fields"?: [...], "retryable": false } }
 * Codes are stable and documented in openapi.json. Messages are safe to show to staff.
 */
export type ErrorCode =
  | 'BAD_REQUEST'
  | 'VALIDATION_FAILED'
  | 'COOLDOWN'
  | 'NOT_A_CHALLENGE'
  | 'COUNTS_LATER'
  | 'NOT_READY'
  | 'COUNTER_ONLY'
  | 'CARD_KIND_NO_STAMPS'
  | 'CODE_EXPIRED'
  | 'CODE_USED'
  | 'NO_CARD_HERE'
  | 'ALREADY_RATED'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'IDEMPOTENCY_KEY_REQUIRED'
  | 'IDEMPOTENCY_KEY_REUSED'
  | 'IDEMPOTENCY_IN_PROGRESS'
  | 'IDEMPOTENCY_ABANDONED'
  | 'RATE_LIMITED'
  | 'CSRF_REJECTED'
  | 'NO_REWARD_AVAILABLE'
  | 'STAMP_ALREADY_SPENT'
  | 'ALREADY_REVERSED'
  | 'PROGRAM_NOT_ACCEPTING'
  | 'INVITE_INVALID'
  | 'PUBLISH_BLOCKED'
  | 'PAYLOAD_TOO_LARGE'
  | 'UNSUPPORTED_MEDIA'
  | 'WALLET_UNAVAILABLE'
  | 'HUMAN_CHECK_FAILED'
  | 'HUMAN_CHECK_UNAVAILABLE'
  | 'SCHEMA_OUTDATED'
  | 'SERVICE_NOTICE_LIMIT'
  | 'FEATURE_UNAVAILABLE'
  | 'INTERNAL';

export class ApiError extends Error {
  constructor(
    public status: ContentfulStatusCode,
    public code: ErrorCode,
    message: string,
    public fields?: { field: string; message: string }[],
    public retryable = false,
  ) {
    super(message);
  }
}

export const notFound = (what = 'Not found') => new ApiError(404, 'NOT_FOUND', what);
export const forbidden = (msg = 'You do not have access to this') => new ApiError(403, 'FORBIDDEN', msg);
export const badRequest = (msg: string) => new ApiError(400, 'BAD_REQUEST', msg);

export function errorBody(e: ApiError) {
  return {
    error: {
      code: e.code,
      message: e.message,
      ...(e.fields ? { fields: e.fields } : {}),
      retryable: e.retryable,
    },
  };
}

export function sendError(c: Context, e: ApiError) {
  return c.json(errorBody(e), e.status);
}
