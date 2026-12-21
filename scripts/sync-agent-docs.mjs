#!/usr/bin/env node
/** npm run agents:sync — CLAUDE.md is an exact copy of AGENTS.md (a copy, not a symlink, so it works on Windows).
 *  --check: exit 1 when they differ (CI). */
import { readFileSync, writeFileSync } from 'node:fs';
const a = readFileSync('AGENTS.md', 'utf8');
let b = '';
try { b = readFileSync('CLAUDE.md', 'utf8'); } catch { /* missing */ }
if (process.argv.includes('--check')) {
  if (a !== b) { console.error('CLAUDE.md differs from AGENTS.md: run `npm run agents:sync` and commit.'); process.exit(1); }
  console.log('CLAUDE.md matches AGENTS.md');
} else if (a !== b) { writeFileSync('CLAUDE.md', a); console.log('CLAUDE.md updated from AGENTS.md'); }
else console.log('CLAUDE.md already matches AGENTS.md');
