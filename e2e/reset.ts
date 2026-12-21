/** Local runs only: reset fixed-window rate-limit buckets and mock-wallet fault injection in the LOCAL D1 file
 * so repeated e2e runs from one IP aren't throttled. Never touches staging/production (they keep real limits). */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export const isLocal = () => /^http:\/\/(localhost|127\.0\.0\.1)/.test(process.env.E2E_BASE_URL ?? 'http://localhost:8788');
const DIR = '.wrangler/state/v3/d1/miniflare-D1DatabaseObject';
const PY = [
  'import sqlite3, sys',
  'c = sqlite3.connect(sys.argv[1], timeout=10)',
  'try:',
  "    c.execute('DELETE FROM rate_limits'); c.execute('UPDATE mock_wallet_faults SET remaining = 0'); c.commit()",
  'except sqlite3.OperationalError:',
  '    pass',
  'try:',
  "    c.execute('DELETE FROM mock_wallet_faults_t'); c.commit()",
  'except sqlite3.OperationalError:',
  '    pass',
].join('\n');

export function resetLocal() {
  if (!isLocal() || !existsSync(DIR)) return;
  const py = process.platform === 'win32' ? 'python' : 'python3';
  for (const f of readdirSync(DIR).filter((n) => /^[0-9a-f]{64}\.sqlite$/.test(n))) {
    try {
      execFileSync(py, ['-c', PY, join(DIR, f)], { stdio: 'ignore', timeout: 15_000 });
    } catch (e) {
      // No Python on this machine (common on Windows): skip the reset. Short runs (npm run e2e:smoke) stay far
      // below the local rate limits; long full-suite re-runs may need it (see AGENTS.md).
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw e;
    }
  }
}
