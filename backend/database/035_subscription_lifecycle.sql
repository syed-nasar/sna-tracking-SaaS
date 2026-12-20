-- Batch C completion, PO Decisions 1 and 4: tracking-subscription lifecycle, reseller operations and the
-- owner-controlled bulk transition of existing installed trackers.
--
-- Schema only. This migration creates no subscription, changes no invoice and adds no financial obligation.
-- * term_ends_on: an optional fixed service term. NULL means open-ended, as before. A subscription whose term
--   has passed is expired: it is not billed for any day after term_ends_on. Renewal records a new term.
-- * Subscription events may now be recorded by a Reseller administrator for an assigned customer. Every
--   event still has exactly one actor.
-- * tracking_subscription_transitions records each executed bulk transition. Previews write nothing.
--   The idempotency key makes a retried submission return the original result.
BEGIN;

ALTER TABLE tracking_subscriptions ADD COLUMN term_ends_on DATE;
ALTER TABLE tracking_subscriptions ADD CONSTRAINT tracking_subscriptions_term
  CHECK (term_ends_on IS NULL OR term_ends_on >= starts_on);

CREATE TABLE tracking_subscription_transitions (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id BIGINT NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  platform_admin_id BIGINT NOT NULL REFERENCES platform_admins(id) ON DELETE RESTRICT,
  idempotency_key TEXT NOT NULL CHECK (idempotency_key ~ '^[A-Za-z0-9_-]{16,100}$'),
  fingerprint CHAR(64) NOT NULL CHECK (fingerprint ~ '^[0-9a-f]{64}$'),
  starts_on DATE NOT NULL,
  term_ends_on DATE CHECK (term_ends_on IS NULL OR term_ends_on >= starts_on),
  device_count INTEGER NOT NULL CHECK (device_count BETWEEN 1 AND 500),
  reason VARCHAR(500) NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 3 AND 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (platform_admin_id, idempotency_key)
);
CREATE INDEX tracking_subscription_transitions_tenant_idx ON tracking_subscription_transitions (tenant_id, created_at DESC);
CREATE TRIGGER tracking_subscription_transitions_immutable BEFORE UPDATE OR DELETE ON tracking_subscription_transitions
  FOR EACH ROW EXECUTE FUNCTION billing_reject_mutation();

ALTER TABLE tracking_subscription_events ALTER COLUMN platform_admin_id DROP NOT NULL;
ALTER TABLE tracking_subscription_events
  ADD COLUMN reseller_id BIGINT REFERENCES resellers(id) ON DELETE RESTRICT,
  ADD COLUMN reseller_admin_id BIGINT REFERENCES reseller_admins(id) ON DELETE RESTRICT,
  ADD COLUMN term_ends_on DATE,
  ADD COLUMN transition_id BIGINT REFERENCES tracking_subscription_transitions(id) ON DELETE RESTRICT;
-- Existing events all have a Platform actor and satisfy the new check.
ALTER TABLE tracking_subscription_events ADD CONSTRAINT tracking_subscription_events_one_actor CHECK (
  (platform_admin_id IS NOT NULL AND reseller_id IS NULL AND reseller_admin_id IS NULL) OR
  (platform_admin_id IS NULL AND reseller_id IS NOT NULL AND reseller_admin_id IS NOT NULL));
ALTER TABLE tracking_subscription_events DROP CONSTRAINT tracking_subscription_events_action_check;
ALTER TABLE tracking_subscription_events ADD CONSTRAINT tracking_subscription_events_action_check
  CHECK (action IN ('activated','suspended','resumed','cancelled','device_replaced','vehicle_transferred','renewed'));

COMMIT;
