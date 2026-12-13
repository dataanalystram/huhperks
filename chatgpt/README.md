# HuhPerks ChatGPT prototype

This folder contains the HuhPerks Arcade demo as built in ChatGPT, including the browser UI, practice checkout and Shop settings Worker, D1 migrations, tests, and design assets. [SOURCE_SYNC.md](SOURCE_SYNC.md) records the exact source snapshot. It is a prototype, not a production loyalty service.

## Run locally

```sh
cd chatgpt
python3 -m http.server 4173 --bind 127.0.0.1 --directory dist
```

Open [the local demo](http://127.0.0.1:4173/). Static serving runs the UI and isolated browser demos only. Shared checkout and persistent Shop settings need the Worker, an isolated D1 binding, both SQL migrations, and the trusted owner-only hosting boundary. Static serving cannot exercise these routes.

## Build and test

Use Node.js 22.13 or newer (the Shop API test uses Node’s SQLite module). Run from the `chatgpt` directory.

```sh
node scripts/build-worker.mjs
node tests/check_program_rules.mjs
node tests/check_shop_settings.mjs
node tests/check_shop_backend.mjs
node tests/check_stamp_personalisation.mjs
node tests/check_reward_swipe.mjs
node tests/check_wallet_publish.mjs
node wallet-layering/test.mjs
```

For browser checks, install Python Playwright and its Chromium build, then run `python3 tests/check_preview.py`, `python3 tests/check_programmes.py`, and `python3 tests/check_customer.py`. Set `CHROMIUM_PATH` to use an existing compatible Chromium binary. The pilot checkout tests use Miniflare and the migration in `drizzle/`; see the test headers for commands. Checkout expects authenticated identity from a trusted hosting gateway. The single-workspace Shop route additionally requires the owner-only Site boundary and exact origin described in [docs/SHOP_WORKSPACE_BACKEND.md](docs/SHOP_WORKSPACE_BACKEND.md). Do not expose either as-is on a public Worker or trust caller-supplied identity headers.

## Artwork

- `dist/assets/`: Artwork used by the app, including the 20 WebP card backgrounds.
- `design/background-pack/`: Four source boards, all 20 full-size PNG backgrounds, the collection sheets, and the export script. The script takes the board images in the listed collection order: Night Cartography, Printed Matter, Arcade After Hours, Material Studio.
- `design/artwork/` and `design/mockups/`: Original artwork and HuhPerks concepts, including onboarding, customer detail, Wallet, and Card Studio.

The Wallets and programme checkouts here use practice data. The Spin to Win dashboard includes a sample wheel; its separate guided onboarding is not built yet. No live Wallet keys, customer data, or private deployment bindings are included.

The earlier Form & Fringe local Wallet prototype is included as source only in `legacy/form-and-fringe/`. It requires your own optional test configuration. The demo database, logs, service-account keys and environment files are not included.
