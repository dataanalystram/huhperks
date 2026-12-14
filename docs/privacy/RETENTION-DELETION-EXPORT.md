# Retention, deletion and export

Status: what the code does **today** vs what the draft privacy notice promises. Gaps are open issues, not claims.

## Retention
| Data | Implemented today | Draft notice says | Gap / proposal |
|---|---|---|---|
| Sessions | deleted after 14-day expiry (cron every 5 min, staging/prod) | — | ok |
| Idempotency keys | 24 h (cron) | — | ok |
| Rate-limit buckets (hashed IP) | 2 h (cron) | not mentioned | add to notice; pepper the hash (HP-SEC-12) |
| Member cards (active) | kept until deleted | "while the programme runs and up to 24 months of inactivity" | **Not implemented.** Add a cron job: members with no visit/redemption/view for 24 months → `deleteMember` (scrub) |
| Deleted cards | row kept with scrubbed code + token hash; visits/redemptions kept (pseudonymous ledger) | "deleted" | Decide with legal: keep pseudonymous ledger for the shop's records (proposed: 6 years? accounting relevance is weak for free rewards → proposal 24 months) then hard-delete |
| Audit events | kept indefinitely | "security logs 30 days" (ambiguous) | Clarify: shop audit log ≠ security log. Proposal: audit 24 months; Workers Logs per Cloudflare default (short) |
| Workers Logs (Cloudflare) | Cloudflare-managed retention | "30 days" | Confirm actual retention on the plan; notice must match |
| Owner/staff accounts | kept until disabled (no self-delete UI) | — | Add account deletion (owner) and staff removal → anonymise `users` row |
| Mock wallet tables | staging only | — | — |

## Deletion paths that exist
- **Customer:** "Delete my card" (`POST /api/public/card/delete`): scrubs member code + token hash, marks `deleted`, supersedes pending wallet jobs, expires the Google pass, audits `member.deleted` (actor customer).
- **Owner:** delete a member via the API (no dashboard control yet) (`POST /api/t/:tid/members/:id/delete`) — same effect, actor owner (tenant-scoped since HP-SEC-01 fix).
- **Staff removal:** `POST /api/t/:tid/staff/:userId/revoke` — immediate loss of access; user row remains.
- **Shop/tenant deletion:** not implemented (column `tenants.deleted_at` exists). Needed before launch: owner-initiated close-down → export → soft delete → hard delete after 30 days.

## Export (portability / access)
- **Owner export** `GET /api/t/:tid/export` (JSON) and `?format=csv` (visits): tenant, locations, programs + revisions, members (code tail only), visits, redemptions, booking opens, audit. Excludes token hashes, session data, password hashes, full member codes. CSV is formula-injection safe.
- **Customer access request:** no self-serve export. Process: customer gives their card code to the shop (controller); shop filters its export by code tail + date; HuhPerks assists on request. Document this in the shop agreement.

## Backups
Encrypted D1 exports (see `docs/runbooks/BACKUP-RESTORE.md`) contain everything in D1. Keep at most 3 rolling backups, 30 days, on Ram's encrypted disk; deletions propagate when old backups expire — say so in the notice.
