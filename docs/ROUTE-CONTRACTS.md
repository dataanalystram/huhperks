# API route contracts (generated)

Generated from `src/worker/contracts.ts` by `npx tsx scripts/contracts-report.ts > docs/ROUTE-CONTRACTS.md`. Do not edit by hand.

**100 routes: 59 strict (request and response fully pinned), 41 loose (request validated by the handler; response pinned only as "a JSON object").**

Strict schemas are the documented shape (OpenAPI `x-contract: strict`); the v5 routes and the 21 routes tightened on 2026-12-14 are also checked against real responses in `tests/integration/v5-foundations.test.ts` and `tests/integration/contracts-tight.test.ts`. Every route registered in the router must have a contract (`v5-foundations.test.ts`, "every registered /api route has a request and a response schema"). Loose routes still validate their input in the handler (zod or field checks) and are covered by the integration and authz tests; tightening them is OPEN-ISSUES Z1.

## Loose routes (still to pin)

| Route | Request today |
|---|---|
| `GET /api/auth/invite/{token}` | no body |
| `POST /api/auth/invite/{token}/accept` | handler-validated JSON |
| `GET /api/public/join/{code}` | no body |
| `POST /api/public/join/{code}` | validated: cardToken |
| `POST /api/public/card` | validated: cardToken |
| `POST /api/public/card/redeem` | validated: cardToken |
| `POST /api/public/card/feedback` | validated: cardToken |
| `POST /api/public/card/booking` | validated: cardToken |
| `POST /api/public/card/delete` | validated: cardToken |
| `GET /api/public/mock-wallet/{objectId}` | no body |
| `POST /api/public/station/stamp` | handler-validated JSON |
| `GET /api/station/code` | no body |
| `POST /api/shops` | handler-validated JSON |
| `GET /api/t/{tid}/program` | no body |
| `PUT /api/t/{tid}/program` | validated: counter |
| `POST /api/t/{tid}/program/logo` | raw bytes |
| `GET /api/t/{tid}/dashboard` | no body |
| `GET /api/t/{tid}/export` | no body |
| `GET /api/t/{tid}/settings` | no body |
| `PUT /api/t/{tid}/settings/{section}` | validated: value |
| `GET /api/t/{tid}/today` | no body |
| `GET /api/t/{tid}/members` | no body |
| `GET /api/t/{tid}/members/{id}` | no body |
| `GET /api/t/{tid}/numbers` | no body |
| `GET /api/t/{tid}/campaigns` | no body |
| `POST /api/t/{tid}/campaigns` | validated: kind, audience, message, offer, sendAt, keepDays, repeatRule, send |
| `POST /api/t/{tid}/campaigns/{id}/send` | handler-validated JSON |
| `POST /api/t/{tid}/campaigns/{id}/delete` | handler-validated JSON |
| `POST /api/t/{tid}/campaigns/{id}/cancel` | handler-validated JSON |
| `PUT /api/t/{tid}/locations/{id}` | handler-validated JSON |
| `GET /api/t/{tid}/locations/stats` | no body |
| `GET /api/t/{tid}/feedback` | no body |
| `GET /api/t/{tid}/growth` | no body |
| `GET /api/t/{tid}/team` | no body |
| `PUT /api/t/{tid}/staff/{userId}/permissions` | handler-validated JSON |
| `POST /api/t/{tid}/stations` | handler-validated JSON |
| `GET /api/t/{tid}/stations` | no body |
| `POST /api/t/{tid}/stations/{id}/revoke` | handler-validated JSON |
| `POST /api/t/{tid}/dev/mock-wallet-faults` | validated: remaining |
| `GET /api/t/{tid}/dev/wallet/{memberId}` | no body |
| `POST /api/t/{tid}/wallet/process` | handler-validated JSON |

## Strict routes

- `GET /api/config`
- `POST /api/auth/signup`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `POST /api/auth/invite/describe`
- `POST /api/auth/invite/accept`
- `POST /api/auth/password`
- `POST /api/auth/recovery-codes`
- `POST /api/auth/reset`
- `POST /api/auth/account/delete`
- `POST /api/public/card/save`
- `POST /api/public/card/apple`
- `POST /api/public/card/marketing`
- `GET /api/t/{tid}/programs/vip-counts`
- `GET /api/t/{tid}/program/impact`
- `PUT /api/t/{tid}/shop/name`
- `POST /api/t/{tid}/program/status`
- `GET /api/t/{tid}/locations`
- `POST /api/t/{tid}/locations`
- `GET /api/t/{tid}/staff`
- `POST /api/t/{tid}/invites`
- `POST /api/t/{tid}/invites/{id}/revoke`
- `POST /api/t/{tid}/staff/{userId}/revoke`
- `POST /api/t/{tid}/lookup`
- `PUT /api/t/{tid}/join-link`
- `GET /api/t/{tid}/members/{id}/offers`
- `POST /api/t/{tid}/members/{id}/offers/{oid}/use`
- `GET /api/t/{tid}/members/{id}/gift`
- `POST /api/t/{tid}/members/{id}/gift/use`
- `POST /api/t/{tid}/members/{id}/checkin`
- `POST /api/t/{tid}/members/{id}/claim`
- `POST /api/t/{tid}/visits`
- `POST /api/t/{tid}/visits/{id}/reverse`
- `POST /api/t/{tid}/redemptions`
- `POST /api/t/{tid}/redemptions/{id}/reverse`
- `GET /api/t/{tid}/redemptions/by-ref/{ref}`
- `GET /api/t/{tid}/activity`
- `GET /api/t/{tid}/audit`
- `POST /api/t/{tid}/members/{id}/delete`
- `POST /api/t/{tid}/wallet/retry`
- `PUT /api/t/{tid}/automations/{kind}`
- `GET /api/t/{tid}/members/{id}/messages`
- `GET /api/t/{tid}/members/{id}/activity`
- `POST /api/t/{tid}/campaigns/{id}/withdraw`
- `POST /api/t/{tid}/feedback/{id}/reply`
- `GET /api/t/{tid}/events`
- `GET /api/t/{tid}/webhooks`
- `POST /api/t/{tid}/webhooks`
- `POST /api/t/{tid}/webhooks/{id}/rotate`
- `POST /api/t/{tid}/webhooks/{id}/disable`
- `GET /api/t/{tid}/webhooks/{id}/deliveries`
- `GET /api/t/{tid}/integrations`
- `GET /api/t/{tid}/media`
- `POST /api/t/{tid}/media`
- `GET /api/t/{tid}/media/{id}`
- `POST /api/t/{tid}/media/{id}/delete`
- `GET /api/t/{tid}/shop/close`
- `POST /api/t/{tid}/shop/close`
