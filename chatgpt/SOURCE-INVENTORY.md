# HuhPerks source inventory

The app and its project materials are in this folder. This archive was audited against private Sites source `afa30d6319a3083839cda0f61880a313c3644d25`.

| Path | Contents |
| --- | --- |
| `dist/` | App pages, styles, storefront and merchant scripts, and production artwork, including the 22 brand GIFs and 20 optimized card backgrounds |
| `worker/`, `drizzle/`, `scripts/` | Site Worker source, ordered data migrations, build and art tools |
| `design/backgrounds/` | 20 original PNG exports, four contact sheets, and artwork assembly script |
| `design/concepts/` | 13 original HuhPerks UI and motion design concepts |
| `wallet-layering/` | Wallet artwork source, renderer, examples and tests |
| `tests/`, `docs/` | Verification suites, product and design history, and Wallet integration evidence |
| `legacy/` | Preserved earlier prototype material |

From this folder, run `node scripts/build-worker.mjs`, then `node tests/check_hosted_static_assets.mjs`. For the owner-only birthday flow, see [Birthday Wallet demo](docs/BIRTHDAY-WALLET-DEMO.md) and run `node tests/check_wallet_birthday_demo.mjs` with Node 22 or newer.

Environment variables, private credentials, browser customer data, deployment caches, generated build bundles, and duplicated ZIP exports are intentionally excluded. The deployed manifest is site-specific; use the example manifest to configure a separate deployment. References from other products and private QA screenshots are not development assets.
