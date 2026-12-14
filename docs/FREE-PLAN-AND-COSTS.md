# Free-plan limits and pilot cost estimate

Checked 11 Dec 2026 against the providers' own pages. Target: **€0** for the pilot.

## Limits that matter
| Service | Free allowance (source) | HuhPerks usage driver |
|---|---|---|
| Workers requests | 100,000/day per account; Error 1027 above it (developers.cloudflare.com/workers/platform/limits) | page loads + API calls + cron |
| Workers CPU | **10 ms per request / per cron invocation** | PBKDF2 sign-in (100k iterations) and RS256 JWT signing are the heaviest; measure with `wrangler tail` — sign-in may exceed 10 ms (isolates get some burst headroom, but consistent overruns are terminated) |
| Subrequests | 50 per request (D1 counts) | busiest handler (visit) ≈ 8–10 D1 calls + ≤ 3 Google calls in `waitUntil` |
| Cron triggers | 5 per account | HuhPerks uses 1 per environment with a cron (staging + production = 2) |
| D1 rows read | 5 million/day (developers.cloudflare.com/d1/platform/pricing) | lookups, dashboard counts (indexed) |
| D1 rows written | 100,000/day | each stamp ≈ 6–8 rows incl. indexes + rate-limit upserts |
| D1 storage | 5 GB total; 10 databases | logos ≤ 256 KB each in D1 |
| Static Assets | 20,000 files/version, 25 MiB/file | ~30 files |
| Workers Rate Limiting binding | Available on Workers Free; accepted by the staging deploy 11 Dec 2026 | RL_AUTH / RL_JOIN / RL_STAMP, 3 namespaces per env |
| Turnstile | Free (managed widgets, no per-challenge charge) | 1 Siteverify subrequest per sign-up / sign-in / join |
| Workers Logs | Free tier: 200,000 log events/day, 3-day retention; invocation logs are OFF for HuhPerks so only explicit console lines count | a handful of error lines/day |
| Google Wallet API | No charge for the API; no billing account needed | class/object upserts |
| GitHub Actions (private repo) | 2,000 min/month on GitHub Free; with no payment method, jobs stop at the limit rather than bill | ci ≈ 6–10 min/push (Playwright is the bulk), security ≈ 3 min |
| Clerk (optional, off) | Hobby: free to 50,000 monthly retained users per app (clerk.com/pricing) | not used |

## Pilot estimate (1 barber shop, Ireland)
Assumptions: 40 paid visits/day, 10 new members/day, 3 staff, owner checks dashboard 5×/day.
- Requests/day: visits 40 × ~6 (lookup, visit, card refreshes, wallet sync) + joins 10 × ~8 + staff/owner page loads ~300 + cron 288 ≈ **1,000/day** (1% of the free limit).
- D1 writes/day: 40 × ~8 + 10 × ~6 + rate limits ~500 + sessions/outbox ~100 ≈ **1,000/day** (1%).
- D1 reads/day: ≈ **50,000** (1%).
- Storage after 1 year: < 50 MB.
- Google Wallet: ≈ 50 object updates/day, free.

**Estimated monthly cost: €0.** Headroom ≈ 50–100 similar shops before any daily limit is a concern; the first real constraint is the 10 ms CPU limit on sign-in, not volume.

## What would cost money (do not do without Ram)
Workers Paid ($5/month minimum) if CPU limits bite or Queues/Containers are needed; Apple Developer Program; Clerk Pro (MFA); any SMS/email provider; Google Cloud billing (not required for Wallet); GitHub Code Security (CodeQL on a private repo).
