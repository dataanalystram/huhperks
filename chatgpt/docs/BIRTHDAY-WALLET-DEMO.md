# Birthday → Google Wallet demo

This is an owner-initiated test from **Messages → On their birthday**, not a background scheduler. It targets the existing saved **Ram** test pass only. The ordinary composer, practice win-back, and all other customers remain practice-only. The test button appears only when the server is armed for the current Europe/Dublin day, the authenticated Sites visitor is the explicitly configured owner, and all prerequisites are present.

## What the test itself does

1. Save an enabled birthday draft with **1 bonus stamp**. The Ram practice profile must show today's birthday.
2. **Test on Ram’s Wallet** verifies the configured card, expected starting balance, and publicly retrievable, hash-matched PNG for the resulting balance. It refuses to put a new balance on the old stamp artwork.
3. It reserves a pass/year in D1 before making a Google write. It updates that pass, including the numeric balance and matching artwork, and verifies the unchanged identity and barcode. Only then does it request one birthday alert. A timed-out write is read back, never repeated automatically. The pass message expires after two minutes; the stamp remains.
4. Only a Google read-back reports acceptance. It is not proof that Android displayed the notification. A partial or uncertain result is surfaced and not automatically retried.

## Deployment and arming

Apply the ordered D1 migration at `drizzle/0004_wallet_birthday_demo.sql`. Private Sites ownership and authenticated visitor checks are mandatory. Keep the route disabled by default. Arming a test requires the exact owner’s site-scoped identity, the authorized date, exact expected balance, the target-balance image and hash on a trusted public image origin, and short-lived Google test access. Use deployment secrets and the existing demo pass configuration, never Git or chat; do not switch on billing or production issuer access. Disarm and remove the temporary credential after verification. Required gates: `HP_WALLET_BIRTHDAY_OWNER`, `HP_WALLET_BIRTHDAY_DAY`, `HP_WALLET_BIRTHDAY_FROM`, `HP_WALLET_BIRTHDAY_ART_SHA`, plus the existing `HP_WALLET_TEST_*` settings.

Run `node tests/check_wallet_birthday_demo.mjs` (Node 22+). Tests use synthetic data and mocked Google, and check duplicate requests, ambiguous writes, expiry, artwork and identity gates, and an unchanged barcode. No automatic recurring send should be enabled until there is durable merchant enrollment, a verified unattended scheduler, quiet-hour and opt-in enforcement, and a real Android acceptance run for this flow.
