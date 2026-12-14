-- v3.2 (12 Dec 2026): reward moment. Additive only.
-- bonus_stamps: the shop's "thank-you stamps" put on the next card when this reward was redeemed (config
--   moment.thankYouStamps at the time; reversed together with the redemption).
-- source: who pressed redeem: staff at the counter, or the customer's own swipe on their card page (the live
--   "show this screen" ticket staff check).
ALTER TABLE redemptions ADD COLUMN bonus_stamps INTEGER NOT NULL DEFAULT 0 CHECK (bonus_stamps BETWEEN 0 AND 5);
ALTER TABLE redemptions ADD COLUMN source TEXT NOT NULL DEFAULT 'staff' CHECK (source IN ('staff','customer'));

-- Thank-you stamps show in the card's history as a bonus event next to the redeem.
CREATE TRIGGER redemptions_bonus_to_ledger AFTER INSERT ON redemptions WHEN NEW.bonus_stamps > 0 BEGIN
  INSERT INTO ledger_events (id, tenant_id, program_id, member_id, customer_id, location_id, kind, quantity, ref, source_type, source_id, actor_user_id, meta_json, created_at)
  SELECT 'ledb_' || NEW.id, NEW.tenant_id, m.program_id, NEW.member_id, m.customer_id, NEW.location_id, 'bonus', NEW.bonus_stamps,
         'redemption-bonus:' || NEW.id, 'counter', NEW.id, NEW.staff_user_id, json_object('reason', 'thank_you'), NEW.created_at
  FROM members m WHERE m.id = NEW.member_id;
END;

-- Thank-you stamps were saved as 1 by the old schema default but never applied before v3.2. Every revision that exists
-- when this migration runs was written before v3.2, so the implicit 1 becomes 0 (owners opt in on "When it is full").
UPDATE program_revisions SET config_json = json_set(config_json, '$.moment.thankYouStamps', 0)
WHERE json_valid(config_json) AND json_extract(config_json, '$.moment.thankYouStamps') IS NOT NULL;
