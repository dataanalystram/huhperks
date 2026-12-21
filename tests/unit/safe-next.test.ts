import { describe, expect, it } from 'vitest';
import { safeSignInNext } from '../../src/shared/routes';

describe('sign-in next parameter (open redirects)', () => {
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
  ])('refuses %j', (next) => expect(safeSignInNext(next)).toBe(false));
  it.each(['/app', '/app/stamp', '/app/card/design', '/create', '/create/save', '/create/points-welcome', '/create/points-expiry'])('follows %j', (next) => expect(safeSignInNext(next)).toBe(true));
});
