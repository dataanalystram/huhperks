/** Prints docs/ROUTE-CONTRACTS.md from src/worker/contracts.ts: which /api routes are fully pinned (strict) and which are still loose (legacy). Run: npx tsx scripts/contracts-report.ts > docs/ROUTE-CONTRACTS.md */
import { CONTRACTS } from '../src/worker/contracts';

const all = Object.entries(CONTRACTS);
const strict = all.filter(([, c]) => c.strict).map(([k]) => k);
const loose = all.filter(([, c]) => !c.strict);
const reqKind = (k: string) => {
  const c = CONTRACTS[k]!;
  if (c.request.description === 'no body') return 'no body';
  if (c.request.description?.startsWith('raw')) return 'raw bytes';
  const shape = (c.request as unknown as { shape?: Record<string, unknown> }).shape;
  return shape && Object.keys(shape).length ? `validated: ${Object.keys(shape).join(', ')}` : 'handler-validated JSON';
};
const out: string[] = [];
out.push('# API route contracts (generated)', '');
out.push('Generated from `src/worker/contracts.ts` by `npx tsx scripts/contracts-report.ts > docs/ROUTE-CONTRACTS.md`. Do not edit by hand.', '');
out.push(`**${all.length} routes: ${strict.length} strict (request and response fully pinned), ${loose.length} loose (request validated by the handler; response pinned only as "a JSON object").**`, '');
out.push('Strict schemas are the documented shape (OpenAPI `x-contract: strict`); the v5 routes and the 21 routes tightened on 2026-12-14 are also checked against real responses in `tests/integration/v5-foundations.test.ts` and `tests/integration/contracts-tight.test.ts`. Every route registered in the router must have a contract (`v5-foundations.test.ts`, "every registered /api route has a request and a response schema"). Loose routes still validate their input in the handler (zod or field checks) and are covered by the integration and authz tests; tightening them is OPEN-ISSUES Z1.', '');
out.push('## Loose routes (still to pin)', '', '| Route | Request today |', '|---|---|');
for (const [k] of loose) out.push(`| \`${k}\` | ${reqKind(k)} |`);
out.push('', '## Strict routes', '');
for (const k of strict) out.push(`- \`${k}\``);
console.log(out.join('\n'));
