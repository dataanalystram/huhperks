#!/usr/bin/env node
/**
 * Turns the button audit rows (test-results/button-audit/<project>-<page>.json, written by e2e/button-audit.spec.ts)
 * into one Markdown table: page, data-hp-id, label, expected, actual, status, with counts per project and status.
 *   node scripts/button-audit-report.mjs [out.md] [rows-dir]   (defaults: test-results/button-audit/report.md, test-results/button-audit)
 */
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const DIR = process.argv[3] ?? 'test-results/button-audit';
const out = process.argv[2] ?? join(DIR, 'report.md');
if (!existsSync(DIR)) { console.error(`no ${DIR}: run the audit first`); process.exit(1); }

const PROJECTS = ['desktop', 'phone', 'iphone'];
const LABEL = { desktop: 'Desktop 1280×800', phone: 'Pixel 7', iphone: 'iPhone 14' };
const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

const byProject = {};
for (const f of readdirSync(DIR).filter((f) => f.endsWith('.json')).sort()) {
  const proj = PROJECTS.find((p) => f.startsWith(`${p}-`));
  if (!proj) continue;
  const d = JSON.parse(readFileSync(join(DIR, f), 'utf8'));
  (byProject[proj] ??= []).push(...d.rows);
}

const STATUSES = ['ok', 'skipped', 'dead', 'wrong', '404', 'error'];
const lines = ['# Button and link audit', '', `Generated ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC from e2e/button-audit.spec.ts (one synthetic shop per page).`, ''];
lines.push('## Counts', '', `| project | pages | controls | ${STATUSES.join(' | ')} |`, `|---|---:|---:|${STATUSES.map(() => '---:').join('|')}|`);
let failing = 0;
for (const p of PROJECTS) {
  const rows = byProject[p] ?? [];
  const c = Object.fromEntries(STATUSES.map((s) => [s, rows.filter((r) => r.status === s).length]));
  failing += rows.length - c.ok - c.skipped;
  lines.push(`| ${LABEL[p]} | ${new Set(rows.map((r) => r.page)).size} | ${rows.length} | ${STATUSES.map((s) => c[s]).join(' | ')} |`);
}
lines.push('', failing ? `**${failing} control(s) not ok.**` : '**Every audited control works (ok, or deliberately skipped with the reason in "actual").**', '');
for (const p of PROJECTS) {
  const rows = byProject[p];
  if (!rows?.length) { lines.push(`## ${LABEL[p]}`, '', '_not run_', ''); continue; }
  lines.push(`## ${LABEL[p]}`, '', '| page | data-hp-id | label | expected | actual | status |', '|---|---|---|---|---|---|');
  for (const r of rows) lines.push(`| ${cell(r.page)} | ${cell(r.hpId || '—')} | ${cell(r.label)} | ${cell(r.expected)} | ${cell(r.actual)} | ${r.status} |`);
  lines.push('');
}
writeFileSync(out, lines.join('\n'));
console.log(`${out}: ${PROJECTS.map((p) => `${p} ${(byProject[p] ?? []).length}`).join(', ')}; not ok ${failing}`);
