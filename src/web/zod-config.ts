/**
 * celebration-lottie (15 Dec 2026): zod 4 probes for JIT support with `new Function('')` the first time a schema parses.
 * Our CSP has no 'unsafe-eval', so the browser blocks it (zod catches that and carries on) but still raises a CSP
 * violation report on every page that parses a schema (seen on /app/reward). Telling zod up front that it runs jitless
 * skips the probe: same results, no blocked eval, no report. Imported first by main.tsx.
 */
import { config } from 'zod';

config({ jitless: true });
