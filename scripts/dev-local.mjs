#!/usr/bin/env node
/**
 * npm run dev:local  — builds the web app, applies any new local migrations, then runs the Worker on :8788
 * (wrangler dev, local D1, simulated Wallet) and prints the URLs and demo sign-in once /healthz answers.
 *
 * Flags:  --no-build   reuse dist/client as it is (faster restart when only Worker code changed)
 *         --watch      also rebuild the web app on every front-end change (vite build --watch)
 * Env:    PORT (default 8788). Keep 8787 free: other tools use it.
 *
 * wrangler dev reloads the Worker by itself when src/worker changes. Ctrl+C stops everything.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import {
  appOrigin, bad, buildWeb, c, DEFAULT_PORT, DEV_VARS, killTree, migrateLocal, nodeProblem, portFree, printUrls,
  ROOT, startWorker, viteArgs, waitForHealth, warn,
} from './lib/local.mjs';

const args = new Set(process.argv.slice(2));
const PORT = Number(process.env.PORT ?? DEFAULT_PORT);

const np = nodeProblem();
if (np) { bad(np); process.exit(1); }
if (!existsSync(path.join(ROOT, 'node_modules', 'wrangler'))) { bad('Dependencies are not installed. Run: npm run setup'); process.exit(1); }
if (!existsSync(DEV_VARS)) { bad('.dev.vars is missing. Run: npm run setup'); process.exit(1); }
if (!(await portFree(PORT))) {
  bad(`Port ${PORT} is already in use. Is HuhPerks already running? Otherwise stop that program or use another port: PORT=8790 npm run dev:local`);
  process.exit(1);
}

try {
  if (!args.has('--no-build') || !existsSync(path.join(ROOT, 'dist', 'client', 'index.html'))) {
    console.log(c.dim('Building the web app…'));
    buildWeb();
  }
  console.log(c.dim('Applying any new local migrations…'));
  migrateLocal();
} catch (e) {
  bad(e.message);
  console.log(`Run ${c.bold('npm run doctor')} to diagnose.`);
  process.exit(1);
}

const origin = appOrigin(PORT);
const base = `http://localhost:${PORT}`;
const children = [];
const w = startWorker(PORT, { origin });
children.push(w.child);
if (args.has('--watch')) {
  children.push(spawn(process.execPath, viteArgs(['build', '--watch', '--logLevel', 'warn']), { cwd: ROOT, stdio: 'inherit' }));
}
const stop = (code = 0) => { for (const ch of children) killTree(ch); process.exit(code); };
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
w.child.on('exit', (code) => { for (const ch of children) killTree(ch); process.exit(code ?? 0); });

if (await waitForHealth(base, 120_000, w.child)) {
  printUrls(origin);
  if (origin !== base) console.log(c.dim(`  (Codespaces: open the forwarded URL above; the Ports tab shows ${PORT})`));
  console.log(`\n${c.dim('Ctrl+C to stop.')}`);
} else if (w.child.exitCode === null) {
  warn(`${base}/healthz has not answered after 2 minutes; the Worker log above says why. Run npm run doctor in another terminal.`);
}
