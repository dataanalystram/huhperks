# HuhPerks ChatGPT prototype

This is the exported source of the private HuhPerks practice site, source revision `4dd1db9`, including the responsive card overview and merchant join studio. It is not a production loyalty service.

## Run locally

From this directory:

```sh
python3 -m http.server 4173 --bind 127.0.0.1 --directory dist
```

Open http://127.0.0.1:4173/. The static preview runs the merchant UI and browser-only practice flows, including Card Studio, programme setup, reward previews, Customers, Counter, Numbers, Messages, and Shop. The 20-second Counter QR is a practice QR, not a production credential. Wallet previews do not issue or update native passes.

## Worker and tests

```sh
node scripts/build-worker.mjs
node tests/check_hosted_static_assets.mjs
node tests/check_onboarding_templates.mjs
node tests/check_program_rules.mjs
node wallet-layering/test.mjs
```

The build produces `dist/server/index.js`; regenerate it rather than committing it. See `drizzle/` for the test D1 migrations. The Worker needs a trusted hosting gateway and test bindings; do not expose it directly and trust caller-supplied identity headers. See the test headers for Miniflare and Python Playwright requirements.

- `dist/assets/`: Runtime artwork, including all 20 WebP card backgrounds.
- `design/`: Original artwork, full-resolution backdrop pack, and visual concepts. Historical mockups are not live UI.
- `docs/`: Practice checkout, shop workspace, Wallet messaging and redemption notes.
- `wallet-layering/`: Separate Google Wallet demo artwork renderer and its tests.

No service-account keys, credentials, customer data, or private deployment bindings are included. Optional Wallet code requires separately configured test credentials; no real pass, messages, or billing are affected by this repository export.
