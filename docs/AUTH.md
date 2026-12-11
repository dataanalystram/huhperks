# Auth decision record (ADR-001)

Date: 11 Dec 2026 · Status: accepted for pilot · Code: `src/worker/auth/adapter.ts`, `src/worker/http/session.ts`, `src/worker/routes/auth.ts`

## Context
Owners and staff need accounts; customers must not (brief: no customer password/email/phone/payment). Constraints: Cloudflare-only hosting, EU data residency preferred, no spending, "proven auth", Secure HttpOnly cookies, CSRF/origin checks, expiring invites, scoped roles.

## Options considered
| Option | Pros | Cons |
|---|---|---|
| **A. Native** email+password in the Worker, server-side sessions in D1 (EU) | No extra processor, no US transfer, free, fully testable offline, sessions revocable instantly | HuhPerks holds password hashes; PBKDF2 capped at 100k iterations in Workers (HP-SEC-07); no MFA/breached-password check; we own reset flows (none yet) |
| **B. Clerk** (hosted sign-in, verify session JWT with instance public key) | Proven provider: MFA (paid), breached-password checks, brute-force protection, email verification; HuhPerks stores no passwords | US processor → transfer safeguards + DPA; extra script origin in CSP; Hobby plan free to 50,000 MRU (clerk.com/pricing, checked 11 Dec 2026) but MFA needs Pro ($20/mo) — not to be bought without Ram |
| C. Cloudflare Access / Zero Trust | Free up to 50 users | Built for internal apps, not self-serve merchant sign-up |
| D. Magic links | No passwords | Needs an email provider (new processor, possible cost) |

## Decision
- **Default `AUTH_PROVIDER=native`** for local, staging and the pilot. Roles, tenants, invites and every authorization decision live in HuhPerks/D1 regardless of provider, so switching providers never changes who can see what.
- **Clerk is an adapter behind a flag** (`AUTH_PROVIDER=clerk`, `CLERK_JWT_KEY`, `CLERK_ISSUER`, `CLERK_PUBLISHABLE_KEY`, all public values). Networkless RS256 verification, exact issuer, `azp`=origin when present, mirror `users` row. Turning it on requires: Ram's approval, Clerk DPA, adding Clerk to the subprocessor list and privacy notice, fixing HP-SEC-13/14.
- Production `SIGNUP_ENABLED=false` until approved: shops are onboarded deliberately during the pilot.

## Session design (native)
32-byte random token → `__Host-hp_session` cookie (Secure, HttpOnly, SameSite=Lax, Path=/); only `sha256(token)` in D1; 14-day absolute expiry; rotated on sign-in and password change (all sessions dropped on password change); logout deletes the row. Unsafe methods require `Origin == APP_ORIGIN` (or `Sec-Fetch-Site: same-origin`) and JSON bodies; no CORS.

## Invites
Owner creates a staff invite → 32-byte token shown once in a URL fragment, stored as a hash, 72 h, single use (atomic accept), revocable, pinned to a location. Open item HP-SEC-06: move the token from the API path to the request body.

## Follow-ups before public launch
Per-account login limit (HP-SEC-08); password reset flow (needs an email processor → decision); stronger KDF or move owners to Clerk (HP-SEC-07); account deletion.
