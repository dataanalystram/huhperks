// Shared helpers for the local developer scripts (setup, dev:local, doctor, seed:demo).
// Node built-ins only: setup.mjs imports this BEFORE `npm ci`, so nothing here may need node_modules.
// Cross-platform: no bash, no shell strings; Windows gets taskkill and the .cmd shims where needed.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const IS_WIN = process.platform === 'win32';
export const DEFAULT_PORT = 8788;
/** Wrangler 4.17x needs Node >= 22.19 (its package.json engines). CI and .nvmrc use Node 22. */
export const NODE_MIN = [22, 19, 0];
export const NODE_RECOMMENDED = '22';
/** Local-only demo state written by seed-demo.mjs (inside .wrangler/, which git ignores). */
export const DEMO_FILE = path.join(ROOT, '.wrangler', 'huhperks-demo.json');
export const DEV_VARS = path.join(ROOT, '.dev.vars');
export const DEV_VARS_EXAMPLE = path.join(ROOT, '.dev.vars.example');
export const D1_DIR = path.join(ROOT, '.wrangler', 'state', 'v3', 'd1');

const tty = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code) => (s) => (tty ? `\x1b[${code}m${s}\x1b[0m` : String(s));
export const c = { bold: paint('1'), dim: paint('2'), green: paint('32'), red: paint('31'), yellow: paint('33'), cyan: paint('36') };
export const ok = (msg) => console.log(`${c.green('✔')} ${msg}`);
export const warn = (msg) => console.log(`${c.yellow('!')} ${msg}`);
export const bad = (msg) => console.log(`${c.red('✖')} ${msg}`);
export const step = (n, total, msg) => console.log(`\n${c.cyan(`[${n}/${total}]`)} ${c.bold(msg)}`);

export function parseVersion(v) {
  return String(v).replace(/^v/, '').split('.').map((x) => Number.parseInt(x, 10) || 0);
}
export function versionAtLeast(have, min) {
  for (let i = 0; i < 3; i++) {
    if ((have[i] ?? 0) > min[i]) return true;
    if ((have[i] ?? 0) < min[i]) return false;
  }
  return true;
}
/** null when the running Node is fine, otherwise a human explanation with the fix. */
export function nodeProblem(version = process.version) {
  if (versionAtLeast(parseVersion(version), NODE_MIN)) return null;
  return [
    `Node ${version} is too old. HuhPerks needs Node ${NODE_MIN.join('.')} or newer (Node ${NODE_RECOMMENDED} LTS recommended).`,
    'Fix it with one of:',
    `  • nvm (macOS/Linux):  nvm install ${NODE_RECOMMENDED} && nvm use        (reads .nvmrc)`,
    `  • fnm (any OS):       fnm install ${NODE_RECOMMENDED} && fnm use        (reads .node-version)`,
    `  • nvm-windows:        nvm install ${NODE_RECOMMENDED} && nvm use ${NODE_RECOMMENDED}`,
    `  • Homebrew (macOS):   brew install node@${NODE_RECOMMENDED} && brew link --overwrite --force node@${NODE_RECOMMENDED}`,
    `  • Installer:          https://nodejs.org/en/download (choose ${NODE_RECOMMENDED}.x LTS)`,
    'Then open a NEW terminal and run `npm run setup` again.',
  ].join('\n');
}

/** Run a command, inheriting stdio. Throws with the command line when it fails. */
export function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, ...(opts.env ?? {}) }, shell: opts.shell ?? false });
  if (r.error) throw new Error(`${cmd} ${args.join(' ')}: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`\`${[cmd, ...args].join(' ')}\` failed (exit ${r.status}).`);
}
/** Same, capturing output (for doctor). Never throws. */
export function capture(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', env: { ...process.env, ...(opts.env ?? {}) }, shell: opts.shell ?? false, timeout: opts.timeout ?? 120_000 });
  return { status: r.status ?? -1, out: `${r.stdout ?? ''}${r.stderr ?? ''}`, error: r.error };
}

/** npm itself: the npm-cli.js that launched us when we run under `npm run`, else the npm shim on PATH. */
export function npmCmd(args) {
  const cli = process.env.npm_execpath;
  if (cli && /npm-cli\.[cm]?js$/.test(cli) && existsSync(cli)) return [process.execPath, [cli, ...args], false];
  return [IS_WIN ? 'npm.cmd' : 'npm', args, IS_WIN];
}
export const binJs = (pkg, rel) => path.join(ROOT, 'node_modules', pkg, rel);
export const wranglerArgs = (args) => [binJs('wrangler', 'bin/wrangler.js'), ...args];
export const viteArgs = (args) => [binJs('vite', 'bin/vite.js'), ...args];

/** Wrangler quietly, with no telemetry prompt (also keeps CI logs clean). */
export const WRANGLER_ENV = { WRANGLER_SEND_METRICS: 'false', WRANGLER_LOG: process.env.WRANGLER_LOG ?? 'warn' };

export function buildWeb() {
  run(process.execPath, viteArgs(['build', '--logLevel', 'warn']));
}
export function migrateLocal() {
  // CI=1 makes wrangler skip its interactive "apply these migrations?" prompt.
  run(process.execPath, wranglerArgs(['d1', 'migrations', 'apply', 'DB', '--local']), { env: { ...WRANGLER_ENV, CI: '1' } });
}

/** The public origin the app should put in links. Codespaces: the forwarded https URL for the port. */
export function appOrigin(port) {
  if (process.env.HP_APP_ORIGIN) return process.env.HP_APP_ORIGIN.replace(/\/$/, '');
  const cs = process.env.CODESPACE_NAME, dom = process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN;
  if (cs && dom) return `https://${cs}-${port}.${dom}`;
  return `http://localhost:${port}`;
}

/** Start `wrangler dev` on a port. Returns { child, stop() }. stop() kills the whole process tree on every OS. */
// group: true puts it in its own process group (setup's short seeding run, so stop() reaches workerd too);
// dev:local keeps it in the terminal's group so Ctrl+C and a process-group kill reach every process.
export function startWorker(port, { origin = appOrigin(port), quiet = false, group = false } = {}) {
  const child = spawn(process.execPath, wranglerArgs(['dev', '--port', String(port), '--var', `APP_ORIGIN:${origin}`]), {
    cwd: ROOT,
    env: { ...process.env, ...WRANGLER_ENV, CI: process.env.CI ?? '' },
    stdio: quiet ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    detached: group && !IS_WIN,
  });
  child.hpGroup = group && !IS_WIN;
  let log = '';
  if (quiet) for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { log = (log + d).slice(-8000); });
  const stop = () => killTree(child);
  return { child, stop, log: () => log };
}
export function killTree(child) {
  if (!child || child.exitCode !== null || child.pid === undefined) return;
  try {
    if (IS_WIN) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else if (child.hpGroup) process.kill(-child.pid, 'SIGTERM');
    else child.kill('SIGTERM'); // wrangler stops its workerd on SIGTERM
  } catch {
    try { child.kill('SIGKILL'); } catch { /* already gone */ }
  }
}

export async function waitForHealth(base, ms = 120_000, child) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (child && child.exitCode !== null) return false;
    try {
      const r = await fetch(`${base}/healthz`, { signal: AbortSignal.timeout(3000) });
      if (r.ok) return true;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 750));
  }
  return false;
}

/** true when nothing listens on the port (checked on both IPv4 and IPv6 localhost). */
export function portFree(port) {
  const probe = (host) => new Promise((resolve) => {
    const s = net.createServer();
    s.once('error', (e) => resolve(e.code === 'EADDRNOTAVAIL' || e.code === 'EAFNOSUPPORT'));
    s.once('listening', () => s.close(() => resolve(true)));
    s.listen(port, host);
  });
  return probe('127.0.0.1').then((a) => (a ? probe('::1') : false));
}

export function readDevVars() {
  if (!existsSync(DEV_VARS)) return null;
  const out = {};
  for (const line of readFileSync(DEV_VARS, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m) out[m[1]] = m[2].replace(/^"(.*)"$/, '$1');
  }
  return out;
}
export function readDemo() {
  try { return JSON.parse(readFileSync(DEMO_FILE, 'utf8')); } catch { return null; }
}

/** The lines printed at the end of setup and when dev:local is up. */
export function printUrls(base, demo = readDemo(), title = 'HuhPerks is running locally') {
  console.log(`\n${c.bold(title)}  ${c.dim('(local D1, simulated Wallet, nothing leaves your machine except the Turnstile test check)')}`);
  console.log(`  App            ${c.cyan(base)}`);
  console.log(`  Health         ${base}/healthz`);
  if (demo) {
    console.log(`  Owner sign-in  ${base}/signin  →  "I have an account"`);
    console.log(`                 email     ${c.bold(demo.email)}`);
    console.log(`                 password  ${c.bold(demo.password)}   ${c.dim('(random, made on this machine, kept in .wrangler/huhperks-demo.json)')}`);
    console.log(`  Card designer  ${base}/app/card`);
    console.log(`  Counter        ${base}/app/stamp`);
    console.log(`  Customer join  ${base}/j/${demo.joinCode}   ${c.dim('(open in a phone-sized window)')}`);
    if (demo.cardToken) console.log(`  Customer card  ${base}/card#${demo.cardToken}`);
  } else {
    console.log(`  No demo shop yet: run ${c.bold('npm run seed:demo')} while the app is running.`);
  }
  console.log(`  Prototype      ${c.dim('npm run proto  →  http://localhost:4173 (the chatgpt/ reference UI)')}`);
}
