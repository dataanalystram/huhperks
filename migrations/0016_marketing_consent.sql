-- ROADMAP-2 Phase 1 (16 Dec 2026): separate marketing consent (Irish ePrivacy S.I. 336/2011 Reg. 13, GDPR Art. 7).
-- Additive only.
-- customers.marketing_consent_at already exists (0002) and was never written. It is now set ONLY by the separate,
-- optional, unticked "Send me offers" box on the join page, or by the customer switching offers on from their card
-- page, and cleared when they switch it off or delete the card. marketing_consent_version records which wording they
-- agreed to (shared/messaging-policy.ts MARKETING_CONSENT_VERSION).
-- No backfill: the old single tick bundled "keep my details" with "send me offers", which is not separate consent,
-- so existing customers start without marketing consent and can opt in from their card page.
ALTER TABLE customers ADD COLUMN marketing_consent_version TEXT;
CREATE INDEX idx_customers_marketing ON customers(tenant_id, marketing_consent_at);
