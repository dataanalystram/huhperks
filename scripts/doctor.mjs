#!/usr/bin/env node
/**
 * npm run doctor — checks this machine for everything the local app needs and says how to fix each problem.
 * Read-only: it changes nothing. Exit code 1 when a required check fails.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import {
  bad, binJs, c, capture, D1_DIR, DEFAULT_PORT, DEV_VARS, IS_WIN, nodeProblem, npmCmd, ok, portFree, readDemo,
  readDevVars, ROOT, warn, WRANGLER_ENV, wranglerArgs,
} from './lib/local.mjs';

const PORT = Number(process.env.PORT ?? DEFAULT_PORT);
let failures = 0;
const fail = (msg, fix) => { failures++; bad(msg); if (fix) console.log(`   ${c.dim('fix:')} ${fix}`); };
const hint = (msg, fix) => { warn(msg); if (fix) console.log(`   ${c.dim('tip:')} ${fix}`); };

console.log(c.bold(`HuhPerks doctor  ${c.dim(`(${process.platform}/${process.arch}, ${ROOT})`)}\n`));

// 1. Node + npm
const np = nodeProblem();
if (np) fail(np.split('\n')[0], 'see `npm run setup` output, or install Node 22 LTS (nvm install 22 && nvm use)');
else ok(`Node ${process.version}`);
{
  const [cmd, a, shell] = npmCmd(['--version']);
  const r = capture(cmd, a, { shell });
  if (r.status === 0) ok(`npm ${r.out.trim()}`);
  else fail('npm is not on PATH', 'npm ships with Node: reinstall Node 22 LTS from https://nodejs.org');
}
const nvmrc = readFileSync(path.join(ROOT, '.nvmrc'), 'utf8').trim();
if (!process.version.startsWith(`v${nvmrc}.`)) hint(`.nvmrc pins Node ${nvmrc}; you run ${process.version}. Newer usually works, CI uses ${nvmrc}.`, 'nvm use (or fnm use)');

// 2. Dependencies
if (!existsSync(path.join(ROOT, 'node_modules'))) fail('node_modules is missing', 'npm run setup');
else {
  const missing = ['wrangler', 'vite', '@playwright/test', 'vitest'].filter((p) => !existsSync(path.join(ROOT, 'node_modules', p, 'package.json')));
  if (missing.length) fail(`packages missing: ${missing.join(', ')}`, 'npm ci');
  else {
    const lock = path.join(ROOT, 'package-lock.json'), inst = path.join(ROOT, 'node_modules', '.package-lock.json');
    if (existsSync(inst) && statSync(lock).mtimeMs > statSync(inst).mtimeMs + 1000) hint('package-lock.json changed since the last install', 'npm ci');
    else ok('dependencies installed');
  }
}

// 3. .dev.vars
const vars = readDevVars();
if (!vars) fail('.dev.vars is missing', 'npm run setup (creates it with random local-only secrets)');
else {
  const short = ['WEBHOOK_SIGNING_MASTER', 'IP_HASH_PEPPER'].filter((k) => (vars[k] ?? '').length < 43);
  if (short.length) fail(`.dev.vars: ${short.join(', ')} empty or shorter than 43 characters`, 'npm run setup (fills empty values; it never overwrites yours)');
  else ok('.dev.vars has its local secrets');
  if (vars.WALLET_MODE && vars.WALLET_MODE !== 'mock') hint(`.dev.vars sets WALLET_MODE=${vars.WALLET_MODE}: real Google Wallet calls need the GOOGLE_WALLET_* values too`, 'delete that line for the simulated Wallet');
}
{
  const r = capture('git', ['check-ignore', '-q', '.dev.vars']);
  if (r.status === 0) ok('.dev.vars is git-ignored');
  else if (r.error) hint('git not found; could not confirm .dev.vars is ignored');
  else fail('.dev.vars is NOT git-ignored', 'restore .gitignore from the repo (it lists .dev.vars*)');
}

// 4. Build output
if (existsSync(path.join(ROOT, 'dist', 'client', 'index.html'))) ok('web app built (dist/client)');
else fail('dist/client is missing (the Worker serves it)', 'npm run build   (npm run dev:local builds it too)');

// 5. Local D1 + migrations
const sqlite = existsSync(D1_DIR) && readdirSync(D1_DIR, { recursive: true }).some((f) => String(f).endsWith('.sqlite'));
if (!sqlite) fail('no local D1 database yet', 'npm run setup   (or: npm run db:migrate:local)');
else if (existsSync(binJs('wrangler', 'bin/wrangler.js'))) {
  const r = capture(process.execPath, wranglerArgs(['d1', 'migrations', 'list', 'DB', '--local']), { env: { ...WRANGLER_ENV, WRANGLER_LOG: 'log', CI: '1' }, timeout: 60_000 });
  if (/No migrations to apply/i.test(r.out)) ok('local D1 has every migration');
  else if (r.status === 0) fail('local D1 is missing migrations', 'npm run db:migrate:local   (dev:local does this on start)');
  else hint('could not list local migrations', r.out.trim().split('\n').slice(-2).join(' '));
}

// 6. Demo shop
const demo = readDemo();
if (demo?.email && demo.password) ok(`demo shop seeded (${demo.shop}; sign in as ${demo.email})`);
else hint('no demo shop recorded', 'npm run setup   (or, with the app running: npm run seed:demo)');

// 7. Port + running app
const base = `http://localhost:${PORT}`;
let up = false;
try { up = (await fetch(`${base}/healthz`, { signal: AbortSignal.timeout(2500) })).ok; } catch { /* not running */ }
if (up) ok(`app is running at ${base} (/healthz OK)`);
else if (await portFree(PORT)) ok(`port ${PORT} is free (start the app with npm run dev:local)`);
else fail(`port ${PORT} is taken by another program`, `stop it, or run on another port: PORT=8790 npm run dev:local`);
if (PORT === 8787 || process.env.PORT === '8787') hint('8787 is wrangler\'s default and often used by other projects; HuhPerks uses 8788');

// 8. Network: sign-up, sign-in and join verify Cloudflare's Turnstile TEST token with the real Siteverify endpoint.
try {
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ secret: '1x0000000000000000000000000000000AA', response: 'XXXX.DUMMY.TOKEN.XXXX' }), signal: AbortSignal.timeout(8000),
  });
  const j = await r.json();
  if (j.success) ok('Cloudflare Turnstile test endpoint reachable (the one call the local app makes to the internet)');
  else fail('Turnstile test endpoint answered but did not pass', 'check a proxy or firewall rewriting challenges.cloudflare.com');
} catch {
  fail('cannot reach challenges.cloudflare.com: sign-up, sign-in and join will answer 503 locally', 'connect to the internet, or set HTTPS_PROXY if you are behind a proxy');
}

// 9. Optional: browsers for Playwright + python3 for the e2e reset helper
{
  const r = capture(process.execPath, [binJs('@playwright/test', 'cli.js'), 'install', '--dry-run', 'chromium'], { timeout: 30_000 });
  const dirs = [...r.out.matchAll(/Install location:\s+(.+)/g)].map((m) => m[1].trim());
  // Headless runs need only one of the listed builds (the headless shell or full Chromium).
  const chromiumOk = process.env.CHROMIUM_PATH ? existsSync(process.env.CHROMIUM_PATH) : dirs.some((d) => existsSync(d));
  if (chromiumOk) ok('Playwright Chromium available (for npm run e2e:smoke)');
  else hint('Playwright Chromium not installed (only needed for e2e tests)', `npx playwright install chromium${IS_WIN ? '' : '   (Linux CI: --with-deps)'}`);
}
{
  const py = capture(IS_WIN ? 'python' : 'python3', ['--version']);
  if (py.status === 0) ok(`${py.out.trim()} (e2e reset helper)`);
  else hint('python3 not found: the full e2e suite resets local rate limits with it (the app itself does not need it)', 'install Python 3, or run only npm run e2e:smoke');
}

console.log('');
if (failures) { console.log(c.red(c.bold(`${failures} problem(s) found.`)) + ' Fix them top to bottom, then run npm run doctor again.'); process.exit(1); }
console.log(c.green(c.bold('All required checks passed.')));
