# Contributing to HuhPerks

Read [`AGENTS.md`](AGENTS.md) first: it has the architecture map, the gates and the hard rules. This page is the
workflow.

## 1. Get it running (one step)

```sh
git clone https://github.com/dataanalystram/huhperks.git && cd huhperks
npm run setup && npm run dev:local     # Node 22 (>= 22.19). Problems? npm run doctor
```

Or open it in GitHub Codespaces (button in the README). Sign in with the demo owner `npm run setup` printed.

## 2. Branch

Cut a branch from `build/v1`: `feat/<topic>` or `wip/<name>-<topic>`. Open the PR into `build/v1`.
`main` is Ram's: only he merges into it, and nothing deploys from it.

## 3. Change

- Card visuals: port the code from `chatgpt/dist` (markup, classes, CSS), change only the data plumbing, then run
  `npm run parity` (≤ 3 % per surface). Never redraw a card by hand.
- UI: Astryx components and tokens (see the Astryx block in AGENTS.md); every interactive element gets a `data-hp-id`.
- API: validate with the zod schemas in `src/shared/schemas`, bind `tenant_id` in every query, 404 for foreign ids,
  add an integration test in `tests/integration`.
- Database: add the next numbered file in `migrations/`; `npm run dev:local` applies it locally. Never edit an applied
  migration.
- Dates ISO, EU only, free services only, no secrets or personal data anywhere in the repo.

## 4. Check

```sh
npm run typecheck && npm test
npm run dev:local                                 # in one terminal
E2E_BASE_URL=http://localhost:8788 npx playwright test   # desktop, Pixel 7, iPhone 14 viewport
npm run e2e:smoke && npm run size                 # quick smoke + Worker size
```

First time Playwright: `npx playwright install chromium`. Don't commit `test-results/` from local runs
(`git restore --source=HEAD test-results`).

## 5. Pull request

Fill in the PR template's gate checklist. CI runs `ci` (typecheck, tests, build, Playwright), `security`
(gitleaks, npm audit, osv-scanner, Semgrep) and `setup-smoke` (the one-command setup on a clean runner).
Small, focused commits with messages that say what changed and why.

## Security

Found a vulnerability? Report it privately (see [`SECURITY.md`](SECURITY.md)), not in an issue.
