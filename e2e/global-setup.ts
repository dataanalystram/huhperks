/** Local runs only: reset fixed-window rate-limit buckets so repeated e2e runs from one IP aren't throttled.
 * Never touches staging/production (those keep their real limits; e2e there uses fresh accounts sparingly). */
import { execSync } from 'node:child_process';

export default function globalSetup() {
  const base = process.env.E2E_BASE_URL ?? 'http://localhost:8787';
  if (!/^http:\/\/(localhost|127\.0\.0\.1)/.test(base)) return;
  execSync('npx wrangler d1 execute DB --local --command "DELETE FROM rate_limits"', { stdio: 'ignore' });
}
