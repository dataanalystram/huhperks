## What and why

<!-- One or two lines: what changed and why. Link the issue / decision (docs/OPEN-ISSUES.md) if there is one. -->

Base branch: `build/v1` (or the wip branch this continues). Never `main` — only Ram merges into `main`.

## Gates (AGENTS.md §5)

- [ ] `npm run typecheck` — 0 errors
- [ ] `npm test` — unit + integration green
- [ ] Playwright green on **desktop**, **phone** (Pixel 7) and **iphone** projects (`E2E_BASE_URL=http://localhost:8788 npx playwright test`)
- [ ] `npm run e2e:smoke` green after `npm run setup` (CI `setup-smoke`)
- [ ] Card parity ≤ 3 % on every surface (`npm run parity`) — required when a card, designer, reward moment, kind showcase or join page changed; otherwise N/A
- [ ] Theme URLs all answer (`node scripts/check-theme-urls.mjs`, after a staging deploy) — or N/A
- [ ] Worker gzip < 3 MiB (`npm run size`) — paste the number: ____ KiB
- [ ] gitleaks clean; `security` workflow green

## Hard rules (AGENTS.md §6)

- [ ] No secrets, real emails, sign-in details, pass/object ids, customer data or competitor/reference-product names
- [ ] Every new interactive element has a `data-hp-id`
- [ ] Card faces use `system-ui`; dates are ISO in data and APIs
- [ ] EU only, free services only
- [ ] Card code is ported from `chatgpt/`, not redrawn
- [ ] Nothing touches production
- [ ] New migration? Numbered next in `migrations/`, applied locally (`npm run dev:local` does it), covered by an integration test

## Screenshots (UI changes)

<!-- Desktop + phone. Synthetic data only. -->
