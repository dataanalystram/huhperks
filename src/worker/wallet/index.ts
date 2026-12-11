import type { Env } from '../env';
import type { WalletProvider } from './provider';
import { GoogleWalletProvider } from './google';
import { MockWalletProvider } from './mock';

export function envTag(env: Env): string {
  return env.APP_ENV === 'production' ? 'prd' : env.APP_ENV === 'staging' ? 'stg' : 'loc';
}

/** Google mode is only enabled when all three secrets exist; otherwise null (and the UI says why). */
export function googleConfigured(env: Env): boolean {
  return Boolean(env.GOOGLE_WALLET_ISSUER_ID && env.GOOGLE_WALLET_SA_EMAIL && env.GOOGLE_WALLET_SA_KEY);
}

export function walletProvider(env: Env, fetchImpl?: typeof fetch): WalletProvider | null {
  if (env.WALLET_MODE === 'google') {
    if (!googleConfigured(env)) return null;
    return new GoogleWalletProvider({
      issuerId: env.GOOGLE_WALLET_ISSUER_ID!,
      saEmail: env.GOOGLE_WALLET_SA_EMAIL!,
      saKey: env.GOOGLE_WALLET_SA_KEY!,
      envTag: envTag(env),
      origin: env.APP_ORIGIN,
      // Test-only endpoint overrides are ignored in production, so a stray var can never send the
      // service-account assertion or pass data anywhere but Google.
      apiBase: env.APP_ENV === 'production' ? undefined : env.GOOGLE_WALLET_API_BASE,
      tokenUrl: env.APP_ENV === 'production' ? undefined : env.GOOGLE_OAUTH_TOKEN_URL,
      fetchImpl,
    });
  }
  if (env.WALLET_MODE === 'mock') {
    if (env.APP_ENV === 'production') return null; // never simulate passes in production
    return new MockWalletProvider(env.DB, env.APP_ORIGIN, envTag(env));
  }
  return null;
}
