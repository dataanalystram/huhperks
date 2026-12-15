#!/usr/bin/env node
/**
 * One-command local setup:  npm run setup
 *
 *   1. checks Node (and says exactly how to fix a wrong version)
 *   2. npm ci (exact versions from package-lock.json)
 *   3. .dev.vars from .dev.vars.example, with random LOCAL-ONLY secrets generated here (never committed)
 *   4. builds the web app (the Worker serves dist/client)
 *   5. applies every migration to the local D1 (SQLite under .wrangler/)
 *   6. starts the Worker for a moment and seeds the demo shop "Open Shelf Books" + customers through the API
 *   7. prints the URLs and the demo owner sign-in
 *
 * Flags:  --skip-install   skip npm ci (node_modules already current)
 *         --reset-db       delete the local D1 + demo login first (fresh database)
 *         --no-seed        skip the demo shop
 * Env:    PORT (default 8788) for the short seeding run.
 *
 * Cross-platform (macOS, Linux, Windows, Codespaces): Node built-ins only, no bash.
 */
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import {
  bad, buildWeb, c, D1_DIR, DEFAULT_PORT, DEMO_FILE, DEV_VARS, DEV_VARS_EXAMPLE, migrateLocal, nodeProblem, npmCmd, ok,
  portFree, printUrls, run, appOrigin, startWorker, step, waitForHealth, warn,
} from './lib/local.mjs';

const args = new Set(process.argv.slice(2));
const PORT = Number(process.env.PORT ?? DEFAULT_PORT);
const TOTAL = 6;
const t0 = Date.now();
const secs = (t) => `${((Date.now() - t) / 1000).toFixed(1)}s`;

function fail(msg) {
  console.log('');
  bad(msg);
  console.log(`\nRun ${c.bold('npm run doctor')} for a full check of your machine.`);
  process.exit(1);
}

/** Fill empty secret lines in .dev.vars with 256-bit random values; never overwrite a value that is already set. */
function writeDevVars() {
  const secret = () => randomBytes(32).toString('base64url'); // 43 chars, >= 256 bits (webhooks need >= 43)
  const SECRET_KEYS = new Set(['WEBHOOK_SIGNING_MASTER', 'IP_HASH_PEPPER']);
  if (!existsSync(DEV_VARS_EXAMPLE)) fail('.dev.vars.example is missing from the checkout.');
  const existing = existsSync(DEV_VARS) ? readFileSync(DEV_VARS, 'utf8') : null;
  const src = existing ?? readFileSync(DEV_VARS_EXAMPLE, 'utf8');
  let filled = 0;
  const out = src.split(/\r?\n/).map((line) => {
    const m = /^([A-Z0-9_]+)=\s*$/.exec(line);
    if (m && SECRET_KEYS.has(m[1])) { filled++; return `${m[1]}=${secret()}`; }
    return line;
  });
  // An older .dev.vars may lack a key the example has now: append it.
  for (const k of SECRET_KEYS) if (!out.some((l) => l.startsWith(`${k}=`))) { out.push(`${k}=${secret()}`); filled++; }
  writeFileSync(DEV_VARS, out.join('\n'), { mode: 0o600 });
  if (existing === null) ok(`.dev.vars created with ${filled} random local-only secrets (git-ignored).`);
  else if (filled) ok(`.dev.vars kept; ${filled} missing secret(s) filled in.`);
  else ok('.dev.vars already set up; left unchanged.');
}

async function seed() {
  if (!(await portFree(PORT))) {
    fail(`Port ${PORT} is busy, so the demo shop can't be seeded. Stop whatever uses it (maybe \`npm run dev:local\` is already running) or pick another port: PORT=8790 npm run setup`);
  }
  const base = `http://localhost:${PORT}`;
  // Seed against a plain localhost origin even inside Codespaces: the data does not depend on the origin.
  const w = startWorker(PORT, { origin: base, quiet: true, group: true });
  const stopAll = () => w.stop();
  process.once('SIGINT', () => { stopAll(); process.exit(130); });
  try {
    if (!(await waitForHealth(base, 120_000, w.child))) {
      console.log(c.dim(w.log()));
      fail(`The Worker did not answer ${base}/healthz within 2 minutes (log above).`);
    }
    const { seedDemo } = await import('./seed-demo.mjs');
    return await seedDemo({ base, origin: base });
  } finally {
    stopAll();
  }
}

async function main() {
  console.log(c.bold('HuhPerks local setup'));

  step(1, TOTAL, 'Checking Node');
  const np = nodeProblem();
  if (np) fail(np);
  ok(`Node ${process.version} on ${process.platform}/${process.arch}`);

  step(2, TOTAL, 'Installing dependencies (npm ci)');
  if (args.has('--skip-install')) warn('skipped (--skip-install)');
  else {
    const t = Date.now();
    const [cmd, a, shell] = npmCmd(['ci', '--no-audit', '--no-fund']);
    try { run(cmd, a, { shell }); } catch (e) { fail(`${e.message}\n  Check your network, then run \`npm run setup\` again. Behind a proxy? Set HTTPS_PROXY.`); }
    ok(`dependencies installed (${secs(t)})`);
  }

  step(3, TOTAL, 'Local secrets (.dev.vars)');
  writeDevVars();

  step(4, TOTAL, 'Building the web app');
  { const t = Date.now(); try { buildWeb(); } catch (e) { fail(e.message); } ok(`dist/client built (${secs(t)})`); }

  step(5, TOTAL, 'Local database (D1 migrations)');
  if (args.has('--reset-db')) {
    rmSync(D1_DIR, { recursive: true, force: true });
    rmSync(DEMO_FILE, { force: true });
    warn('local D1 and demo login deleted (--reset-db)');
  }
  { const t = Date.now(); try { migrateLocal(); } catch (e) { fail(e.message); } ok(`migrations applied (${secs(t)})`); }

  step(6, TOTAL, 'Demo shop "Open Shelf Books"');
  let demo = null;
  if (args.has('--no-seed')) warn('skipped (--no-seed)');
  else {
    const t = Date.now();
    try { demo = await seed(); } catch (e) { fail(`Seeding failed: ${e.message}`); }
    ok(`demo ready (${secs(t)})`);
  }

  console.log(`\n${c.green(c.bold(`Setup finished in ${secs(t0)}.`))} Start the app with:  ${c.bold(process.env.PORT ? `PORT=${PORT} npm run dev:local` : 'npm run dev:local')}`);
  printUrls(appOrigin(PORT), demo ?? undefined, 'Once it is running');
  console.log('');
  process.exit(0);
}

main().catch((e) => fail(e?.stack ?? String(e)));
