-- PO Decision 3 (19 December 2026), UVW-13/UVW-14: SIM read/write for Business Tenant Administrators in
-- their own tenant and for Reseller administrators within their assigned customers.
--
-- Customer and reseller edits are limited to descriptive details kept apart from SNA's inventory record
-- (label and notes). They never change the operator, identifiers, lifecycle, assignment, plan periods or
-- billing, so a customer edit cannot alter a telecom service or a charge. Every edit is audited under the
-- editor's own identity.
BEGIN;

ALTER TABLE sim_cards
  ADD COLUMN customer_label VARCHAR(150) CHECK (customer_label IS NULL OR char_length(btrim(customer_label)) BETWEEN 1 AND 150),
  ADD COLUMN customer_notes VARCHAR(1000);

ALTER TABLE sim_audit_events
  ALTER COLUMN platform_admin_id DROP NOT NULL,
  ADD COLUMN tenant_user_id BIGINT REFERENCES users(id),
  ADD COLUMN reseller_admin_id BIGINT REFERENCES reseller_admins(id),
  DROP CONSTRAINT sim_audit_events_action_check,
  ADD CONSTRAINT sim_audit_events_action_check CHECK (action IN (
    'created','updated','lifecycle_changed','assigned','unassigned','replaced','moved','plan_changed','renewed','customer_details_updated')),
  ADD CONSTRAINT sim_audit_events_one_actor CHECK (num_nonnulls(platform_admin_id, tenant_user_id, reseller_admin_id) = 1),
  -- Only Platform administrators perform inventory, lifecycle, assignment and plan actions.
  ADD CONSTRAINT sim_audit_events_customer_scope CHECK (platform_admin_id IS NOT NULL OR action = 'customer_details_updated');

COMMIT;
