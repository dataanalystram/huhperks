#!/usr/bin/env bash
# Encrypted backup + restore drill for a HuhPerks D1 database (docs/runbooks/BACKUP-RESTORE.md).
#
#   HP_BACKUP_PASSPHRASE_FILE=~/.huhperks-backup-pass  tests/security/restore-drill.sh staging
#
# 1. wrangler d1 export (remote, read-only)      -> plaintext SQL in a 0700 temp dir
# 2. openssl AES-256-CBC + PBKDF2 (600k) + HMAC  -> <name>.sql.enc  (+ .sha256)   [kept]
# 3. plaintext shredded; ciphertext decrypted again from scratch
# 4. restored into a throwaway LOCAL D1 (wrangler --local --persist-to <tmp>)
# 5. per-table row counts: remote vs restored must match exactly
#
# Needs CLOUDFLARE_API_TOKEN with D1 read for the account. Spends nothing. Never writes to the remote DB.
set -euo pipefail
ENVNAME="${1:-staging}"
DBNAME="huhperks-${ENVNAME}"
PASSFILE="${HP_BACKUP_PASSPHRASE_FILE:?set HP_BACKUP_PASSPHRASE_FILE to a file holding the backup passphrase}"
OUT="${HP_BACKUP_DIR:-$PWD/backups}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
WORK="$(mktemp -d)"; chmod 700 "$WORK"
trap 'shred -u "$WORK"/*.sql 2>/dev/null || true; rm -rf "$WORK"' EXIT
mkdir -p "$OUT"; chmod 700 "$OUT"

TABLES="tenants users locations tenant_users sessions invites assets programs program_revisions members wallet_refs wallet_classes visits redemptions outbox audit_events booking_clicks idempotency_keys rate_limits checkout_timings"

echo "1/5 export $DBNAME (remote, read-only)"
npx wrangler d1 export "$DBNAME" --remote --env "$ENVNAME" --output "$WORK/plain.sql" >/dev/null 2>&1

echo "2/5 encrypt"
ENC="$OUT/${DBNAME}-${STAMP}.sql.enc"
openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -in "$WORK/plain.sql" -out "$ENC" -pass "file:$PASSFILE"
# Encrypt-then-MAC with a key derived from the same passphrase, so tampering is detected before restore.
MACKEY="$(openssl dgst -sha256 -hex <"$PASSFILE" | awk '{print $2}')"
openssl dgst -sha256 -mac HMAC -macopt "hexkey:$MACKEY" "$ENC" | awk '{print $2}' >"$ENC.hmac"
sha256sum "$ENC" >"$ENC.sha256"
chmod 600 "$ENC" "$ENC.hmac" "$ENC.sha256"

echo "3/5 verify + decrypt from the ciphertext only"
shred -u "$WORK/plain.sql"
[ "$(openssl dgst -sha256 -mac HMAC -macopt "hexkey:$MACKEY" "$ENC" | awk '{print $2}')" = "$(cat "$ENC.hmac")" ] || { echo "HMAC mismatch: refusing to restore"; exit 1; }
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -in "$ENC" -out "$WORK/restored.sql" -pass "file:$PASSFILE"

echo "4/5 restore into a throwaway local D1"
npx wrangler d1 execute "$DBNAME" --env "$ENVNAME" --local --persist-to "$WORK/d1" --file "$WORK/restored.sql" >/dev/null 2>&1

echo "5/5 compare row counts (remote vs restored)"
# One row of scalar sub-queries (D1 rejects long UNION ALL chains).
SQL="SELECT "; for t in $TABLES; do SQL+="(SELECT COUNT(*) FROM $t) AS $t, "; done; SQL="${SQL%, }"
npx wrangler d1 execute "$DBNAME" --env "$ENVNAME" --remote --json --command "$SQL" 2>/dev/null >"$WORK/remote.json"
npx wrangler d1 execute "$DBNAME" --env "$ENVNAME" --local --persist-to "$WORK/d1" --json --command "$SQL" 2>/dev/null >"$WORK/local.json"
node -e '
const fs = require("fs");
const r = JSON.parse(fs.readFileSync(process.argv[1]))[0].results[0];
const l = JSON.parse(fs.readFileSync(process.argv[2]))[0].results[0];
let ok = true;
for (const t of Object.keys(r)) { const same = l[t] === r[t]; ok &&= same; console.log(`${same ? "ok " : "BAD"} ${t.padEnd(18)} remote=${r[t]} restored=${l[t]}`); }
if (!ok) { console.log("Row counts differ (a write may have landed between export and count; re-run)."); process.exit(1); }
console.log("RESTORE DRILL PASSED");
' "$WORK/remote.json" "$WORK/local.json"
echo "encrypted backup kept: $ENC"
