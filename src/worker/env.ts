import type { WalletMode } from '../shared/program';

export interface Env {
  DB: D1Database;
  ASSETS?: Fetcher;
  /** local | staging | production — controls cookie names, fixtures and labels */
  APP_ENV: 'local' | 'staging' | 'production' | 'test';
  /** canonical https origin, e.g. https://huhperks-staging.<sub>.workers.dev */
  APP_ORIGIN: string;
  /** mock | google | off | auto. google requires the three GOOGLE_* secrets below; auto = google when they are set, else mock (never mock in production). */
  WALLET_MODE: WalletMode | 'auto';
  /** Google Pay & Wallet Console issuer id (numeric string). wrangler secret. */
  GOOGLE_WALLET_ISSUER_ID?: string;
  /** service-account client_email. wrangler secret. */
  GOOGLE_WALLET_SA_EMAIL?: string;
  /** service-account private_key (PKCS#8 PEM). wrangler secret. Never logged. */
  GOOGLE_WALLET_SA_KEY?: string;
  /** Override for tests only. */
  GOOGLE_WALLET_API_BASE?: string;
  GOOGLE_OAUTH_TOKEN_URL?: string;
  /** Non-production: comma-separated shop ids whose full card uses the animated GIF hero (device test). */
  WALLET_HERO_MOTION_TENANTS?: string;
  /** "true" allows new owner sign-ups. Staging: true. Production: off until approved. */
  SIGNUP_ENABLED?: string;
  /** native (default) | clerk. See src/worker/auth/adapter.ts and docs/AUTH.md. */
  AUTH_PROVIDER?: 'native' | 'clerk';
  /** Clerk publishable key (public; sent to the browser). */
  CLERK_PUBLISHABLE_KEY?: string;
  /** Clerk instance PEM public key for networkless JWT verification (public). */
  CLERK_JWT_KEY?: string;
  /** Clerk issuer, e.g. https://<instance>.clerk.accounts.dev (public). */
  CLERK_ISSUER?: string;
  /** Turnstile widget site key (public). local/staging: Cloudflare's always-pass test key. */
  TURNSTILE_SITE_KEY?: string;
  /** Turnstile secret. local/staging: Cloudflare's public test secret (var). production: wrangler secret, real key only. */
  TURNSTILE_SECRET_KEY?: string;
  /** Workers Rate Limiting bindings (free plan). Optional: D1 fixed-window limits always apply as well. */
  RL_AUTH?: RateLimit;
  RL_JOIN?: RateLimit;
  RL_STAMP?: RateLimit;
  /** Apple Wallet is designed, not shipped. Must stay "false". */
  APPLE_WALLET_ENABLED?: string;
  /** "true" once Google approves publishing for the issuer (any Google account can save). Unset = demo mode. */
  WALLET_ISSUER_PUBLISHED?: string;
}

/** Owner / Manager / Staff (v3.2). A manager can do everything the owner can except plan & billing, diagnostics and
 * managing other managers; staff stamp, find and (per person) redeem. */
export type Role = 'owner' | 'manager' | 'staff';

export interface Actor {
  userId: string;
  tenantId: string;
  role: Role;
  locationId: string | null;
}
