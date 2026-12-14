import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// The sign-in page follows ?next= only when it matches SAFE_NEXT (src/web/pages/Misc.tsx), then navigates with
// history.pushState, which cannot leave the origin. The rule is read from the page source so this test checks the
// regex the app really ships (the page module itself needs a browser to import).
const src = fs.readFileSync(path.resolve(__dirname, '../../src/web/pages/Misc.tsx'), 'utf8');
const m = /const SAFE_NEXT = \/(.+)\/;/.exec(src);
const SAFE_NEXT = new RegExp(m![1]!);

describe('sign-in next parameter (open redirects)', () => {
  it('finds the rule in the page source', () => expect(m).not.toBeNull());
  it.each([
    '//evil.example',
    'https://evil.example',
    '/\\evil.example',
    '/app/../../evil.example',
    'javascript:alert(1)',
    '%2F%2Fevil.example',
    '/app@evil.example',
    '/app//evil.example',
    '/app?x=//evil.example',
    '/app#//evil.example',
    ' /app',
    '/app\n//evil.example',
    '',
  ])('refuses %j', (next) => expect(SAFE_NEXT.test(next)).toBe(false));
  it.each(['/app', '/app/stamp', '/app/card/design', '/create', '/create/save'])('follows %j', (next) => expect(SAFE_NEXT.test(next)).toBe(true));
});
