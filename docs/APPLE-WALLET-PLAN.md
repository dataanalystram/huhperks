# Apple Wallet plan (designed, not built, not bought)

Status: `APPLE_WALLET_ENABLED=false` everywhere; the editor shows an Apple preview labelled "Design preview · not available yet"; no download button exists. Nothing in this plan may be activated or purchased without Ram's approval (Apple Developer Program is a paid annual membership).

## Same provider contract
`src/worker/wallet/provider.ts` (`ensureClass`, `upsertObject`, `expireObject`, `saveUrl`, `verifyIssuer`, `classId`, `objectId`) is provider-neutral. Apple adds `src/worker/wallet/apple.ts` implementing it; ledger, outbox and versioning stay unchanged (`wallet_refs.provider` already allows `'apple'`).

## Layout mapping (storeCard)
| HuhPerks | Google loyalty | Apple `storeCard` pass.json |
|---|---|---|
| Shop name | `programName`/issuer name | `organizationName`, `logoText` |
| Logo | `programLogo` | `logo.png`/`@2x` (raster, from the same asset) |
| Accent | `hexBackgroundColor` | `backgroundColor`, `foregroundColor`, `labelColor` (contrast-checked) |
| Stamps x / N | `loyaltyPoints.balance` | `primaryFields[stamps]` with `changeMessage: "You now have %@"` |
| Reward | text module | `secondaryFields[reward]` |
| Terms, privacy, booking | links module | `backFields` (+ `url` entries) |
| Member code barcode | `barcode` QR | `barcodes[{format: PKBarcodeFormatQR, message}]` |
| Stable id | object id | `serialNumber` = member id; `passTypeIdentifier` per environment |

No promise of custom native layouts or stamp animations (the same rule as Google).

## Signing
`.pkpass` = zip of `pass.json`, images, `manifest.json` (SHA-1 per file) and a PKCS#7 detached `signature` using the Pass Type ID certificate + Apple WWDR intermediate. WebCrypto lacks PKCS#7; options in order: (1) a small pure-JS PKCS#7 signer (e.g. node-forge) bundled into the Worker — check CPU (10 ms Free limit is tight for RSA-2048 signing + zip; likely needs Workers Paid), (2) **Cloudflare Container fallback** running a tiny signer, (3) pre-signing at save time only and caching the zip in D1/R2. Certificates stored as wrangler secrets.

## Device registration and push refresh
Implement Apple's PassKit web service on the Worker: `POST/DELETE /v1/devices/:device/registrations/:passType/:serial`, `GET /v1/devices/:device/registrations/:passType?passesUpdatedSince=`, `GET /v1/passes/:passType/:serial` (auth: `ApplePass <authenticationToken>`, per-pass random token, stored hashed), `POST /v1/log`. New tables: `apple_devices`, `apple_registrations`. Outbox job for Apple sends an APNs push (HTTP/2, token-based `.p8` key) — Workers `fetch` cannot speak HTTP/2 to APNs directly in all cases → Container fallback or a relay; verify before committing.

## Privacy
Apple receives nothing from us unless push is used (APNs gets only the device push token + empty payload). Add Apple to the subprocessor list only if/when APNs is used.

## Order of work (when approved)
1. Ram buys/approves Apple Developer membership (decision + cost).
2. Pass Type ID + certificate; secrets.
3. Signer spike measuring CPU on Workers Free vs Paid; decide Container fallback.
4. Web service endpoints + tests (registration auth, `passesUpdatedSince`, versioning).
5. Physical iPhone acceptance mirroring the Android test.
