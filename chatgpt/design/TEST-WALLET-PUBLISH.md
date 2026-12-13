# Test-pass artwork publishing
The private Card Studio can save a local practice preview or export a nine-slot Google Wallet hero image with the selected balance. This prototype does not have the credential, permanent artwork hosting, or the real checkout connection needed to operate the Wallet from inside Sites. Your saved Wallet test pass is separate from the preview.

The Mac-only operator utility below changes hero artwork on one pinned existing test object. It does not create passes, change points or the QR, edit the shared class, send notifications, or enable billing. Names, links, rewards, and entitlements are not changed by an artwork publish. A real checkout → same saved native pass flow is a separate integration.

1. On the Mac, use the already approved local service-account file (owner read only). Configure `WALLET_CREDENTIALS_FILE`, `WALLET_OBJECT_ID` and `WALLET_TEST_CLASS_ID` in the operator shell. Never put their values in frontend code or Git.
2. Run `node scripts/publish-wallet-art.mjs inspect` to read the current balance from Google without changing anything.
3. In Card Studio choose **Publish changes → Google Wallet test pass**, select that balance, and download the artwork package. Review it and use only artwork the shop has approved for anonymous hosting. Do not include names of customers, account data, barcode payloads, or private images.
4. Run `node scripts/publish-wallet-art.mjs stage path/to/export.json path/to/public/wallet`. Publish only the emitted, versioned PNG under a stable publicly accessible HTTPS asset directory. Keep old images on later releases.
5. Set `WALLET_ART_BASE_URL` to the permanent directory URL. Run `node scripts/publish-wallet-art.mjs apply path/to/export.json path/to/public/wallet --confirm-test-pass`. The tool checks the live balance and signed-out PNG bytes, patches only the single object's hero, then checks the balance, QR and hero again.
6. Reopen the existing pass on Android and check the new image. A successful Google API read-back is not physical-device verification.
