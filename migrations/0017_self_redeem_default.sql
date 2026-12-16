-- ROADMAP-2 Phase 1 (16 Dec 2026), security High, decision E12: customer self-redeem ("swipe to use it") is OFF by
-- default for new cards (shared/schemas/programs.ts rewardMoment.selfRedeem default false; services/programs.ts
-- momentFor). Existing shops keep the value they had: every stamp/spin revision written before this migration that
-- never saved selfRedeem was effectively ON (old default), so write that `true` explicitly. Revisions that saved a
-- value (true or false) are untouched. The owner sees a warning on "When it is full" while it is on.
-- Data-only and idempotent (a second run finds nothing NULL).
UPDATE program_revisions
SET config_json = json_set(config_json, '$.moment.selfRedeem', json('true'))
WHERE json_valid(config_json)
  AND kind IN ('stamps', 'spin')
  AND json_type(config_json, '$.moment.selfRedeem') IS NULL;
