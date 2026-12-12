# Google Wallet stamp artwork

**The layering runs in HuhPerks, not inside Wallet.** Card Studio draws the background, Arcade Rings, and nine stamp slots into one image. Filled slots show the coffee stamp, upcoming slots show their numbers, and the final slot is a gift. The browser editor displays SVG; Google Wallet receives the flattened PNG. The separate round badge is class artwork, not a stamp layer.

## Reproduce the test artwork

Run from the repository root with Node.js:

    node chatgpt/wallet-layering/test.mjs
    node chatgpt/wallet-layering/render.mjs /tmp/wallet-art

Rasterize the files at their declared dimensions. For example, with Inkscape:

    inkscape /tmp/wallet-art/huhperks-rings-02.svg \
      --export-type=png --export-filename=/tmp/wallet-art/huhperks-rings-02.png

There are ten 1032×352 strips (0–9 stamps) and one 660×660 badge. The examples folder contains the exact two-stamp PNG and badge used in the test. The stamp strip reuses Card Studio’s layout and paths from [app.js](../dist/app.js) and [card-design.js](../dist/card-design.js). There is no customer name, QR, or Wallet object ID in the art.

## Handoff for the cloud agent

1. **The database owns the balance.** A verified paid checkout writes one event. Use a unique checkout ID, and make retries safe before advancing the balance.
2. **Serve only public artwork over HTTPS.** Use a stable asset origin and versioned, immutable URLs keyed by design and balance, not member. Verify that Google can fetch the matching PNG without signing in. The temporary Mac tunnel used for the demo is not a production host.
3. **Update the existing object.** For a design-only change, GET the existing Google Wallet loyalty object, read its balance, and generate the hero-only PATCH body with artworkPatch(imageUrl, earned). Send it server-side to the object’s PATCH endpoint using separately configured credentials. Read back the same object and confirm that the QR/barcode, balance and object ID didn’t change. Never issue a replacement pass to change artwork.
4. **For a real new stamp**, have the server sync the authoritative new balance and matching image together to the same object. Queue retries without awarding another stamp, and don’t let an older retry overwrite a newer balance. A class logo change is separate and may affect every pass in that class; don’t do it for an individual customer.
5. **Acceptance:** On an Android test handset, save one pass. Confirm a paid visit once, verify the next cup appears on that same pass, retry the same checkout, and verify neither the balance nor the QR changes on retry.

**Evidence:** The native test pass visibly advanced from one cup to two on Android. A later design-only update reused that same pass at 2/9; Google verified the new artwork and badge and unchanged QR and balance. The published HuhPerks demo’s live staff-to-Wallet sync has not been verified. This folder contains a renderer and a pure payload helper, not a live payment or Wallet integration.

[Google Wallet loyalty object fields](https://developers.google.com/wallet/reference/rest/v1/loyaltyobject) · [Google’s guide to updating Wallet passes](https://developers.google.com/wallet/retail/loyalty-cards/use-cases/updates)
