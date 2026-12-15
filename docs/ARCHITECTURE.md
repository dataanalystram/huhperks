# HuhPerks architecture

The short map is in [`../AGENTS.md`](../AGENTS.md) §3. This page explains how the parts work together.

## 1. Runtime topology

```
 browser (owner / staff / customer)
        │  HTTPS
        ▼
 Cloudflare Worker  "huhperks-<env>"           src/worker/index.ts (Hono)
   ├─ Static Assets  dist/client (React SPA)   run_worker_first for /api/*, /apple/*, /media/*, /healthz, /openapi.json,
   │                                           /brand/wallet/themes/*, /brand/wallet/gen/* ; SPA fallback otherwise
   ├─ D1  "DB"       SQLite, EU jurisdiction   migrations/0001…0015
   ├─ Rate limiting  RL_AUTH / RL_JOIN / RL_STAMP (+ D1 fixed windows in rate_limits)
   ├─ Turnstile      sign-up, sign-in, join (Siteverify from the Worker)
   └─ Cron */5 min   runMaintenance: outbox → Wallet, campaigns, automations, challenge jobs, webhooks, retention
        │
        ▼
 Google Wallet API (WALLET_MODE google/auto)   service-account JWT; never called in mock mode
```

One Worker per environment, each with its own D1, rate-limit namespaces and secrets (`wrangler.jsonc`; bindings are not
inherited between envs). Local runs use the same config with a local D1 under `.wrangler/` and `WALLET_MODE=mock`.
Staging deploys use `wrangler.embedded.jsonc` (the SPA embedded into the Worker bundle by `scripts/embed-assets.mjs`),
which is why the Worker size gate (`npm run size`, gzip < 3 MiB) matters.

## 2. Request lifecycle

1. `secureHeaders` sets CSP, HSTS (https origins), frame and referrer headers.
2. `originGuard` rejects state-changing requests whose `Origin` is not `APP_ORIGIN` (CSRF).
3. `loadSession` reads the session cookie (`__Host-hp_session` on https, `hp_session` on http localhost).
4. The route runs `requireUser` / `requireRole('owner'|'manager'|'staff')`; `requireRole` resolves the caller's role for
   `:tid` and an unknown or foreign tenant is a **404**.
5. Handlers validate input with zod schemas from `src/shared/schemas/`, call a service, and bind `tenant_id` in every
   SQL statement. Writes that matter take an `idempotency-key` header (`http/idempotency.ts`).
6. Side effects go to the **outbox** (`services/outbox.ts`); the Wallet provider applies them inline when it can and the
   cron retries the rest with backoff. Domain events fan out to webhooks (`services/webhooks.ts`, HMAC-signed).
7. Errors are `ApiError` → JSON `{ error: { code, message } }` (`lib/errors.ts`).

## 3. Data model (D1)

Core: `tenants`, `users`, `tenant_users` (roles), `sessions`, `programs` + `program_revisions` (one card per shop, with
kind, config and design), `members` (a customer's card in a shop), `customers` (optional details given at join, with
consent), `visits` + `ledger_events` (stamps), `redemptions`, `rewards`/`customer_rewards`, `challenge_runs` +
`challenge_checkins`. Wallet: `wallet_classes`, `wallet_refs`, `wallet_messages`, `mock_wallet_*` (simulated provider).
Messaging: `campaigns`, `campaign_deliveries`, `automations`, `auto_sends`. Growth: `join_slugs`, `join_views`,
`referrals`, `gifts`. Platform: `outbox`, `domain_events`, `webhook_endpoints`/`deliveries`, `audit_events`,
`idempotency_keys`, `rate_limits`, `tenant_settings`, `media`/`media_chunks`, `stations`. Full detail:
`docs/DATA-MODEL.md` and `docs/data-model-v5.md`. Public ids use prefixes from `src/shared/ids.ts`.

## 4. Card rendering pipeline

- **Card face (web)**: `src/shared/proto-card.ts` + `src/web/app/desk/*` are ports of the `chatgpt/` prototype
  (markup, classes, SVG, CSS). `desk/proto.css` is the prototype CSS scoped under `.hp-desk`.
- **Google Wallet hero**: `src/shared/card-scene.ts` builds a scene; `src/worker/wallet/hero-gen.ts` rasterises it to a
  1032×812 PNG at `/brand/wallet/gen/<v>/<spec>.png` (design + balance only, never a member, so it is cacheable).
  Pre-rendered themes live under `/brand/wallet/themes/` and are never pruned (`theme-history.json`), because saved
  passes keep the URL they were last updated with.
- **Parity**: `scripts/card-parity.mjs` compares our surfaces with the prototype's pixel by pixel (≤ 3 % per surface).
  Known gap (docs/OPEN-ISSUES.md): the web previews draw the prototype band while the real Google hero still draws the
  card scene.

## 5. Customer side

`/j/<code>` (join page) → `POST /api/public/join/:code` (Turnstile, consent-gated details) → a random 256-bit card token
kept in the customer's browser → `/card#<token>` (fragment, never sent in a URL to the server) → "Save to Google
Wallet" (JWT save link) or the simulated Wallet at `/mock-wallet`. The token grants only: view the card, save it,
delete it, rate a visit, and self-redeem the customer's own ready reward when the shop allows it.

## 6. Tests

| Layer | Where | Runs in |
|---|---|---|
| Unit | `tests/unit` | Node (Vitest project `unit`) |
| Integration | `tests/integration` | workerd via `@cloudflare/vitest-pool-workers`, in-memory D1 with every migration; the client calls `worker.fetch` directly |
| End to end | `e2e/*.spec.ts` | Playwright against `wrangler dev` on :8788 (desktop, Pixel 7, iPhone 14 viewport) |
| Setup smoke | `e2e/smoke.spec.ts` | after `npm run setup`; CI job `setup-smoke` |
| Live security | `tests/security/staging-live.test.mjs` | manual workflow against staging |
| Card parity | `scripts/card-parity.mjs` | Playwright + pixelmatch, app vs `chatgpt/dist` |

## 7. Local developer tooling

`scripts/setup.mjs`, `dev-local.mjs`, `doctor.mjs`, `seed-demo.mjs`, `serve-proto.mjs` share
`scripts/lib/local.mjs` (Node built-ins only, cross-platform). The demo shop is seeded through the public API so it is
exactly what a real owner would have. `.devcontainer/devcontainer.json` runs the same commands in Codespaces.
