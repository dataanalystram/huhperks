# Where HuhPerks data lives (data residency) — 2026-12-14

Rule (Ram, 2026-12-14): **free Cloudflare services only, and all stored data stays in the EU.** No R2, no KV for personal data, no paid add-ons.

## 1. Stored data: Cloudflare D1, EU jurisdiction

| Database | Location | What is in it |
|---|---|---|
| `huhperks-staging` | D1, EU jurisdiction | Synthetic test data only (plus Ram's own test pass, read-only) |
| `huhperks-production` | D1, EU jurisdiction (id `c226cf3f-…`) | Created and migrated; no production Worker uses it yet |

Everything we store is in D1: owners, shops, cards, visits, rewards, messages, settings, audit log, domain events, webhook endpoints and deliveries, Apple pass rows (off), recovery codes, and **owners' own photos** (decision D5).

**Photos (D5):** stored in D1 as `media` + `media_chunks` (≤ 200 KB per image, PNG/JPEG/WebP checked by magic bytes, chunks of 128 KB, at most 4 chunks). Served only through the shop's own signed-in route. No R2 (an R2 bucket made by mistake on 2026-12-14 was empty, never bound, and deleted the same morning).

## 2. Compute: Cloudflare Workers run at the edge

The Worker runs in the Cloudflare data centre nearest the visitor, which may be outside the EU (for example a customer on holiday). While a request is handled, data passes through that data centre in memory. It is **not stored** there by us. Cloudflare's own logs: Workers Logs keep console lines (invocation logs off, query strings redacted, HP-SEC-06); we do not log personal data.

**Caches:** public, non-personal files (the app's JavaScript/CSS, card artwork, the generated stamp pictures under `/brand/wallet/gen/…`) may be cached at any Cloudflare edge. These contain no personal data: the stamp picture depends only on the design and the stamp count, not on who owns the card.

## 3. Google Wallet (live on staging with a demo issuer)

When a customer saves a card, **Google** receives the pass content (shop name, card design, stamp count, card code, and the customer's first name only if they ticked consent) and stores it in the customer's Google account. Google **fetches our images** (logo, hero/stamp picture) from our public URLs and **caches them on Google's side**, outside our control and not necessarily in the EU. This is listed in `docs/privacy/DATA-FLOWS-AND-SUBPROCESSORS.md`. Publishing (making it available to everyone, not just test accounts) waits on Ram (D4).

## 4. Apple Wallet (later, D6)

Not live. When it is, the signed pass goes to the customer's iPhone, and Apple Push Notification service receives only a device push token and an empty payload. Apple will be added to the subprocessor list then. See `docs/APPLE-WALLET.md`.

## 5. Webhooks (owner's choice)

If a shop adds a webhook, event messages (public ids only, never names, emails or birthdays) go to the HTTPS address the shop chose. Where that server is located is the shop's choice and responsibility.

## 6. Retention (cron)

- Cards with no visit for **24 months** are deleted.
- Logs older than **30 days** are deleted.
- A closed shop is exported, then **purged after 30 days**.
- Account deletion removes the owner's account and sessions.

See `docs/privacy/RETENTION-DELETION-EXPORT.md`.
