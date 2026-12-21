-- WEB-CLOSURE-01 WC-10, decision WC-D09: protect existing prepaid tracking service during conversion.
--
-- Schema only. This migration creates no subscription, changes no invoice and adds no financial obligation.
-- * prepaid_until: the last day (Asia/Karachi calendar day) of tracking service the customer has already paid
--   for outside SNA invoicing (for example an annual fee collected before the subscription model). NULL means
--   no prepaid entitlement, exactly as before. A prepaid subscription is billed only for invoice periods that
--   start after prepaid_until, so a paid day is never charged again and nothing is charged retrospectively.
-- * prepaid_reference: the receipt or commercial approval that evidences the entitlement.
-- * Transitions and subscription events record the entitlement they applied, for audit.
BEGIN;

ALTER TABLE tracking_subscriptions
  ADD COLUMN prepaid_until DATE,
  ADD COLUMN prepaid_reference VARCHAR(200);
ALTER TABLE tracking_subscriptions ADD CONSTRAINT tracking_subscriptions_prepaid CHECK (
  (prepaid_until IS NULL AND prepaid_reference IS NULL) OR
  (prepaid_until IS NOT NULL AND prepaid_reference IS NOT NULL AND prepaid_until >= starts_on
    AND char_length(btrim(prepaid_reference)) BETWEEN 3 AND 200));

ALTER TABLE tracking_subscription_transitions
  ADD COLUMN prepaid_until DATE,
  ADD COLUMN prepaid_reference VARCHAR(200);
ALTER TABLE tracking_subscription_transitions ADD CONSTRAINT tracking_subscription_transitions_prepaid CHECK (
  (prepaid_until IS NULL AND prepaid_reference IS NULL) OR
  (prepaid_until IS NOT NULL AND prepaid_reference IS NOT NULL AND prepaid_until >= starts_on
    AND char_length(btrim(prepaid_reference)) BETWEEN 3 AND 200));

ALTER TABLE tracking_subscription_events ADD COLUMN prepaid_until DATE;

COMMIT;
