# Release checklist

Copy into the release PR and tick with evidence links. A box without evidence stays unticked.

## Code and CI
- [ ] Release commit on `main` via reviewed PR (agents never merge to `main`).
- [ ] `ci` green: typecheck, unit + D1 integration, build, Playwright desktop + phone.
- [ ] `security` green: gitleaks, `npm audit --omit=dev`, osv-scanner (no expired ignores), Semgrep (incl. tenant rule).
- [ ] No open High/Critical in `docs/security/audit-*.md`; Medium items fixed or explicitly accepted by Ram.
- [ ] `staging-security` workflow green against staging running the release commit.

## Data and privacy
- [ ] Privacy notice items P1–P11 (`docs/privacy/PRIVACY-NOTICE-REVIEW.md`) resolved; legal review done (`docs/LEGAL-REVIEW.md`); no "GDPR compliant" wording anywhere.
- [ ] Subprocessor list matches config (Clerk absent unless enabled).
- [ ] Retention jobs implemented for what the notice promises.
- [ ] Encrypted backup taken immediately before deploy; restore drill passed within the last 30 days.

## Wallet
- [ ] Production issuer has publishing access (or release is explicitly "demo issuer, allow-listed accounts only").
- [ ] Separate production service account; key in wrangler secrets only; old/test keys deleted.
- [ ] Physical Android acceptance passed on the release build (`docs/GOOGLE-WALLET-SETUP.md` §6) — recorded in `docs/EVIDENCE-MATRIX.md`.
- [ ] `APPLE_WALLET_ENABLED=false`.

## Config and deploy
- [ ] `wrangler.jsonc` production: `APP_ORIGIN=https://perks.huhbyteai.com`, `SIGNUP_ENABLED` as approved, `WALLET_MODE=google`, no test overrides, real `database_id`.
- [ ] DNS/custom domain approved by Ram (exact text in `docs/RUNBOOK-deploy.md` §3).
- [ ] Rollback version id noted before deploy.
- [ ] Post-deploy smoke: `/healthz`, headers incl. HSTS, `/api/config`, sign-in page; no secrets in bundle (rerun bundle check against production read-only).
- [ ] Free-plan headroom checked (`docs/FREE-PLAN-AND-COSTS.md`); no payment method required.

## People
- [ ] Shop agreement (controller/processor terms) signed by the pilot shop — Ram's decision; no business contacted by agents.
- [ ] Incident contact and key-rotation owner confirmed (`docs/runbooks/INCIDENT-AND-KEY-ROTATION.md`).
