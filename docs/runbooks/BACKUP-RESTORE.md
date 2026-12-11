# Encrypted backup, export and restore

Script: `tests/security/restore-drill.sh <env>` (bash, openssl, wrangler). It never writes to the remote database.

## Backup (operator machine)
1. Create a passphrase file once, outside the repo, mode 600: `openssl rand -base64 32 > ~/.huhperks-backup-pass && chmod 600 ~/.huhperks-backup-pass`. Store a copy of the passphrase in Ram's password manager (losing it = losing every backup).
2. `HP_BACKUP_PASSPHRASE_FILE=~/.huhperks-backup-pass HP_BACKUP_DIR=~/huhperks-backups tests/security/restore-drill.sh production`
3. Output: `huhperks-<env>-<UTC stamp>.sql.enc` (AES-256-CBC, PBKDF2-SHA256 600k iterations, random salt) + `.hmac` (HMAC-SHA256 over the ciphertext, encrypt-then-MAC) + `.sha256`. Plaintext lives only in a 0700 temp dir and is shredded.
4. Keep 3 rolling backups / 30 days on an encrypted disk. Never commit, email or upload them to a third party.

Notes: `wrangler d1 export` prints a pre-signed R2 download URL valid for 1 hour — do not paste that output anywhere. D1 export briefly blocks other queries on the database; run it at a quiet time. D1 Time Travel (point-in-time restore, last 7 days on the Free plan per Cloudflare docs — confirm on the account) is the first line for accidental writes; encrypted exports cover account loss and longer horizons.

## Restore
- **Drill (non-destructive):** the script restores into a throwaway local D1 (`--local --persist-to <tmp>`) and compares per-table row counts with the remote database.
- **Real restore:** create a new D1 (`wrangler d1 create huhperks-<env>-restore --jurisdiction eu`), verify the HMAC, decrypt, `wrangler d1 execute <new> --remote --file restored.sql`, run the count compare, then point `d1_databases[].database_id` at the new database and deploy. Keep the broken DB untouched for investigation.

## Drill evidence — 11 Dec 2026, staging
Export of `huhperks-staging` (EU) → encrypted (30,784 B plaintext → 30,816 B ciphertext) → plaintext shredded → HMAC verified → decrypted → restored into a local D1 → per-table counts:

| table | remote | restored |
|---|---|---|
| tenants | 2 | 2 |
| users | 4 | 4 |
| locations | 2 | 2 |
| tenant_users | 3 | 3 |
| sessions | 7 | 7 |
| invites | 1 | 1 |
| programs / program_revisions | 2 / 2 | 2 / 2 |
| members | 3 | 3 |
| visits | 1 | 1 |
| outbox | 1 | 1 |
| audit_events | 15 | 15 |
| idempotency_keys | 7 | 7 |
| rate_limits | 14 | 14 |
| assets, wallet_refs, wallet_classes, redemptions, booking_clicks, checkout_timings | 0 | 0 |

**RESTORE DRILL PASSED.** A one-byte tamper of the ciphertext was rejected by the HMAC check. The restored copy also let us confirm HP-SEC-01 offline (a `member.deleted` row in shop B about a shop-A card). All drill files were deleted afterwards. (The script's per-table query was changed from a 20-term `UNION ALL` to scalar sub-queries because D1 rejects long compound selects; the drill above ran that form.)
