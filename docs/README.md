# HuhPerks docs

Start with [`../AGENTS.md`](../AGENTS.md) (product, architecture map, commands, gates, hard rules, branches) and the
root [`README.md`](../README.md) (run it locally in one step). This index lists every document by area.
(`INDEX.md` is the older, shorter index; this page supersedes it.)

| Area | Documents |
|---|---|
| Start here | [ARCHITECTURE.md](ARCHITECTURE.md) — how the Worker, D1, Wallet, cron, card rendering and tests fit together |
| Product & decisions | [BRIEF.md](BRIEF.md), [PROGRESS.md](PROGRESS.md), [OPEN-ISSUES.md](OPEN-ISSUES.md) (decisions D1–D7, gaps), [EVIDENCE-MATRIX.md](EVIDENCE-MATRIX.md), [CTA-INVENTORY.md](CTA-INVENTORY.md) |
| Cards (port of the prototype) | [REWARD-STUDIO.md](REWARD-STUDIO.md) (premium reward moment, metal cards, live vs dormant events), [cards/REVIEW.md](cards/REVIEW.md), [cards/CUSTOMER-DETAIL.md](cards/CUSTOMER-DETAIL.md), [DESIGN-REFERENCES.md](DESIGN-REFERENCES.md), [references/21st-dev.md](references/21st-dev.md) |
| Data | [DATA-MODEL.md](DATA-MODEL.md), [data-model-v2.md](data-model-v2.md), [data-model-v5.md](data-model-v5.md), [data-residency.md](data-residency.md) |
| API & UI ids | [ROUTE-CONTRACTS.md](ROUTE-CONTRACTS.md) (and `/openapi.json`), [ANALYTICS-IDS.md](ANALYTICS-IDS.md) (`data-hp-id`) |
| Auth | [AUTH.md](AUTH.md) |
| Wallet | [GOOGLE-WALLET-SETUP.md](GOOGLE-WALLET-SETUP.md), [APPLE-WALLET-PLAN.md](APPLE-WALLET-PLAN.md), [APPLE-WALLET.md](APPLE-WALLET.md) |
| Security | [security/THREAT-MODEL.md](security/THREAT-MODEL.md), [security/LIVE-TESTS.md](security/LIVE-TESTS.md), [security/crypto-inventory.md](security/crypto-inventory.md), audits [2026-12-11](security/audit-2026-12-11.md) / [2026-12-14](security/audit-2026-12-14.md), [security/supply-chain-2026-12-11.md](security/supply-chain-2026-12-11.md), [references/quality-and-security-tools.md](references/quality-and-security-tools.md), [../SECURITY.md](../SECURITY.md) |
| Privacy (drafts for legal review) | [privacy/PRIVACY-NOTICE-REVIEW.md](privacy/PRIVACY-NOTICE-REVIEW.md), [privacy/DATA-FLOWS-AND-SUBPROCESSORS.md](privacy/DATA-FLOWS-AND-SUBPROCESSORS.md), [privacy/RETENTION-DELETION-EXPORT.md](privacy/RETENTION-DELETION-EXPORT.md), [LEGAL-REVIEW.md](LEGAL-REVIEW.md) |
| Cloudflare & cost | [cloudflare-setup.md](cloudflare-setup.md), [FREE-PLAN-AND-COSTS.md](FREE-PLAN-AND-COSTS.md) |
| Operations | [RUNBOOK-deploy.md](RUNBOOK-deploy.md) (production needs Ram's approval), [RELEASE-CHECKLIST.md](RELEASE-CHECKLIST.md), [runbooks/BACKUP-RESTORE.md](runbooks/BACKUP-RESTORE.md), [runbooks/INCIDENT-AND-KEY-ROTATION.md](runbooks/INCIDENT-AND-KEY-ROTATION.md) |
| Contributing | [../CONTRIBUTING.md](../CONTRIBUTING.md), PR template `.github/pull_request_template.md` |
| Only Ram | [RAM-ACTIONS.md](RAM-ACTIONS.md) (phone checks, approvals, repo settings) |

CI: `.github/workflows/ci.yml` (typecheck, tests, build, Playwright), `security.yml` (gitleaks, npm audit,
osv-scanner, Semgrep), `setup-smoke.yml` (one-command setup on a clean runner), `staging-security.yml` (manual).
Scanner config: `.gitleaks.toml`, `osv-scanner.toml`, `.semgrep/huhperks.yml`.
