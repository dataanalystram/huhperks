/**
 * Plain-language validation messages for owner-facing forms. zod's defaults ("Too small: expected number to be >=0")
 * leak schema words into the UI; every program, design and settings error goes through humanIssue instead.
 * Messages written in a schema's own refine(...) are already for people and are kept as they are.
 */
import type { z } from 'zod';

type Issue = z.core.$ZodIssue;

const isMoneyPath = (path: PropertyKey[]) => path.some((p) => typeof p === 'string' && /cents$/i.test(p));
const money = (cents: number) => (cents / 100).toFixed(2);

const ZOD_DEFAULT = /^(Invalid|Too small|Too big|Unrecognized)/;

export function humanIssue(issue: Issue): string {
  const i = issue as Issue & { origin?: string; minimum?: number | bigint; maximum?: number | bigint; expected?: string; divisor?: number; inclusive?: boolean };
  const path = issue.path ?? [];
  const n = (v: number | bigint | undefined) => Number(v ?? 0);
  // A message the schema wrote itself (refine, regex, min(n, 'message')) is already for people.
  if (issue.message && !ZOD_DEFAULT.test(issue.message)) return issue.message;
  switch (issue.code) {
    case 'too_small': {
      const min = n(i.minimum) + (i.inclusive === false ? 1 : 0);
      if (i.origin === 'string') return min <= 1 ? 'Fill this in' : `Use at least ${min} characters`;
      if (i.origin === 'array' || i.origin === 'set') return min <= 1 ? 'Add at least one' : `Add at least ${min}`;
      if (isMoneyPath(path)) return min <= 0 ? 'Use an amount of 0.00 or more' : `Use an amount of at least ${money(min)}`;
      return `Use ${min} or more`;
    }
    case 'too_big': {
      const max = n(i.maximum) - (i.inclusive === false ? 1 : 0);
      if (i.origin === 'string') return `Use at most ${max} characters`;
      if (i.origin === 'array' || i.origin === 'set') return `Use at most ${max}`;
      if (isMoneyPath(path)) return `Use an amount of at most ${money(max)}`;
      return `Use ${max} or less`;
    }
    case 'invalid_type':
      if (i.expected === 'int' || i.expected === 'number') return 'Enter a whole number';
      if (i.expected === 'string') return 'Fill this in';
      if (i.expected === 'boolean') return 'Choose on or off';
      if (i.expected === 'array') return 'Add at least one';
      return 'This value is not valid';
    case 'not_multiple_of':
      return isMoneyPath(path) ? `Use steps of ${money(i.divisor ?? 1)}` : `Use steps of ${i.divisor}`;
    case 'invalid_value':
      return 'Pick one of the options';
    case 'invalid_format':
      return 'This format is not valid';
    case 'unrecognized_keys':
      return 'Remove the fields that are not part of this card';
    default:
      return 'This value is not valid';
  }
}
