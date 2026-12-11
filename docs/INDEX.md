# HuhPerks docs index

| Area | Document |
|---|---|
| Brief / progress | `BRIEF.md`, `PROGRESS.md` (owned by the build track) |
| Security | `security/audit-2026-12-11.md`, `security/supply-chain-2026-12-11.md`, `security/THREAT-MODEL.md`, `security/LIVE-TESTS.md` |
| Auth | `AUTH.md` (ADR-001) |
| Data | `DATA-MODEL.md` |
| Privacy (drafts for legal review) | `privacy/PRIVACY-NOTICE-REVIEW.md`, `privacy/DATA-FLOWS-AND-SUBPROCESSORS.md`, `privacy/RETENTION-DELETION-EXPORT.md`, `LEGAL-REVIEW.md` |
| Cloudflare | `cloudflare-setup.md` (every resource + id, env, free-plan status, production steps pending approval) |
| Operations | `RUNBOOK-deploy.md`, `runbooks/BACKUP-RESTORE.md`, `runbooks/INCIDENT-AND-KEY-ROTATION.md`, `RELEASE-CHECKLIST.md` |
| Wallet | `GOOGLE-WALLET-SETUP.md`, `APPLE-WALLET-PLAN.md` |
| Evidence | `EVIDENCE-MATRIX.md`, `CTA-INVENTORY.md` |
| Cost | `FREE-PLAN-AND-COSTS.md` |
| Design | `DESIGN-REFERENCES.md`, `references/*` |
| Backlog | `OPEN-ISSUES.md` |

CI: `.github/workflows/ci.yml`, `security.yml`, `staging-security.yml` (manual). Scanner config: `.gitleaks.toml`, `osv-scanner.toml`, `.semgrep/huhperks.yml`. Security tests: `tests/security/`.
