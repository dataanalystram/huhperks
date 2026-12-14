# Cryptography inventory (CBOM) — HuhPerks, 2026-12-14

This is the list of every place HuhPerks uses cryptography, which algorithm, who controls the choice, and what happens next. It is the first step the NSA advisory of 2026-12-01/02 asks for ("Inventory where cryptography is currently used").

Short version: **everything we control is symmetric or hash based** (SHA-256, HMAC-SHA-256, PBKDF2-SHA256, 256-bit random tokens). **We sign nothing with elliptic curves or EdDSA that we control.** The only public-key cryptography is forced on us by Google (RS256 save links), Apple (PKCS#7, not live) and Clerk (RS256, switched off). Transport is Cloudflare's TLS, which already offers hybrid post-quantum key agreement. We do **not** write our own post-quantum crypto.

## 1. What we control

| Where | What | Algorithm | Notes |
|---|---|---|---|
| Customer card links, sessions, invites, counter tablets, idempotency keys, Apple auth tokens, table QR tokens (future) | Bearer secrets | **256 random bits** from `crypto.getRandomValues`, base64url (43 chars) | Stored only as **SHA-256** hashes. Every stored hash names its algorithm (`hash_alg` / `link_token_alg` columns, migration 0012) so we can move to another hash without a flag day. |
| Recovery codes | One-time password-reset codes | ≥ 80 bits from an unambiguous alphabet | Stored as SHA-256 with `hash_alg`; using one ends every session. Brute force limited per IP and per account. |
| Owner passwords | Password hashing | **PBKDF2-SHA256**, 100,000 iterations (the Workers runtime maximum), 16-byte random salt | Format `pbkdf2-sha256$<iter>$<salt>$<hash>` so the cost or algorithm can be raised on next sign-in. |
| Webhooks | Message signing | **HMAC-SHA-256** | Per-endpoint secret derived as HMAC-SHA-256(master, `endpointId:keyVersion`), never stored; DB keeps SHA-256 of it. Header carries timestamp + key id; receivers reject anything older than 5 minutes (replay window). Master key is a Worker secret (≥ 256 bits). |
| Counter tablet code | Rotating code | HMAC-SHA-256 of a server-side station secret + time window | `code_alg` column. |
| Card content cache keys, media de-duplication | Integrity / identity | SHA-256 | Not a security boundary. |
| Apple manifest (simulated only) | File digests | SHA-1 per file | **Apple's required format** for `manifest.json`; not our choice. |

Symmetric algorithms with 256-bit keys/outputs are considered safe against known quantum attacks (Grover's algorithm only halves the effective strength). Nothing in this table needs a post-quantum replacement.

## 2. Externally constrained (we cannot choose the algorithm)

| Where | Algorithm | Who decides | Status / plan |
|---|---|---|---|
| Google Wallet "Add to Google Wallet" save link | **RS256** (RSA-2048 + SHA-256) JWT signed with the Google service-account key | Google | Required by the Google Wallet API. The save JWT has **no expiry claim** that Google honours, so link expiry is also externally constrained (OPEN-ISSUES Y1). Move to ML-DSA (JOSE: RFC 9964) **when Google accepts it**. |
| Google service-account OAuth token | RS256 | Google | Same. Key stored as a Worker secret only. |
| Apple Wallet `.pkpass` signature | **PKCS#7 / CMS** with the Pass Type ID certificate (RSA) | Apple | Not live (see `docs/APPLE-WALLET.md`). Follows Apple when they change it. |
| Clerk session JWT (optional auth adapter) | RS256 verify | Clerk | **Switched off** (native auth is the default). |
| TLS to the browser and to Google | Cloudflare edge TLS | Cloudflare | Cloudflare offers **hybrid post-quantum key agreement** (X25519 + ML-KEM) to clients that support it, and to origins/fetches where supported. |

## 3. TLS policy

- `*.workers.dev` (staging): Cloudflare-managed; we cannot change the minimum version.
- `perks.huhbyteai.com` (production, not live): in the Cloudflare zone, set **Minimum TLS Version = 1.3** if the Free plan offers that choice for the zone; otherwise 1.2, and record why. Keep "TLS 1.3" on. This is a zone setting, so it is in `docs/RAM-ACTIONS.md` (Ram approves DNS/zone changes).
- HSTS is sent by the Worker.

## 4. Post-quantum plan

1. **Done:** inventory (this file); algorithm names stored with every hash; no hand-rolled crypto; nothing EC/EdDSA we control.
2. **Watch:** Google Wallet and Apple Wallet signing. When Google accepts **ML-DSA** JWTs (RFC 9964 defines `ML-DSA-44/65/87` for JOSE), switch the save-link signer; the signer is one module (`src/worker/wallet/jwt.ts`) with the algorithm in the header.
3. **WebCrypto:** use ML-DSA / ML-KEM only once the Workers runtime ships them natively. **No hand-rolled post-quantum code**, no unaudited JS PQ libraries.
4. **Rotation:** webhook keys rotate by `key_version`; session and token hashes carry `hash_alg`.

## 5. References

- NSA Cybersecurity Advisory PP-26-4956, "Immediate Actions to Push Toward Post-Quantum" (PDF dated 2026-12-01, announced 2026-12-02): https://media.defense.gov/2026/Dec/01/2004039413/-1/-1/0/CSA_Immediate_Actions_Push_Toward_PQC.PDF — asks for a crypto inventory first, TLS 1.3, and flags elliptic curves other than P-384/P-521 and EdDSA. We use none of those ourselves.
- NSA press release, 2026-12-02: https://www.nsa.gov/Press-Room/Press-Releases-Statements/Press-Release-View/Article/4662430/nsa-advises-immediate-transition-to-post-quantum-cryptography-to-protect-nation/
- ONCD / NSA / CISA joint statement, 2026-12-02: https://www.cisa.gov/news-events/news/joint-statement-recent-advances-cryptographic-and-cybersecurity-capabilities
- RFC 9964, "ML-DSA for JSON Object Signing and Encryption (JOSE) and CBOR Object Signing and Encryption (COSE)", May 2026: https://www.rfc-editor.org/rfc/rfc9964
