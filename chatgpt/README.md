# HuhPerks ChatGPT prototype

This folder contains the HuhPerks Arcade demo as built in ChatGPT, including the browser UI, practice checkout Worker, database migration, tests, and design assets. It is a prototype, not a production loyalty service.

## Run locally

```sh
cd chatgpt
python3 -m http.server 4173 --bind 127.0.0.1 --directory dist
```

Open [the local demo](http://127.0.0.1:4173/). Static serving runs the UI and isolated browser demos only. The shared checkout endpoint needs the Worker and a test D1 binding.

## Build and test

```sh
node scripts/build-worker.mjs
node tests/check_program_rules.mjs
```

For browser checks, install Python Playwright and its Chromium build, then run `python3 tests/check_preview.py`, `python3 tests/check_programmes.py`, and `python3 tests/check_customer.py`. Set `CHROMIUM_PATH` to use an existing compatible Chromium binary. The pilot checkout tests use Miniflare and the migration in `drizzle/`; see the test headers for commands. The Worker expects an authenticated identity from a trusted hosting gateway. Do not expose it directly and trust caller-supplied identity headers.

## Artwork

- `dist/assets/`: Artwork used by the app, including the 20 WebP card backgrounds.
- `design/background-pack/`: Four source boards, all 20 full-size PNG backgrounds, the collection sheets, and the export script. The script takes the board images in the listed collection order: Night Cartography, Printed Matter, Arcade After Hours, Material Studio.
- `design/artwork/` and `design/mockups/`: Original artwork and HuhPerks concepts, including onboarding, customer detail, Wallet, and Card Studio.

The Wallets and programme checkouts here use practice data. The Spin to Win dashboard includes a sample wheel; its separate guided onboarding is not built yet. No live Wallet keys, customer data, or private deployment bindings are included.

The earlier Form & Fringe local Wallet prototype is included as source only in `legacy/form-and-fringe/`. It requires your own optional test configuration. The demo database, logs, service-account keys and environment files are not included.
