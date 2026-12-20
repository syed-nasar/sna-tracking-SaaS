-- PO Decision 2 / Decision 4 (19 December 2026): Reseller administrators register new GPS identities
-- into their own reseller stock, under their own identity. The provisioning attempt records the
-- reseller administrator and token version so the worker revalidates them before and after any
-- provider call, and carries a provisioning reference (customer_nonce) so the worker only links a
-- provider device it created for this attempt; it never claims a pre-existing provider device.
BEGIN;

ALTER TABLE gps_provisioning_attempts
  ADD COLUMN reseller_admin_id bigint REFERENCES reseller_admins(id) ON DELETE RESTRICT,
  ADD COLUMN reseller_actor_version integer;

ALTER TABLE gps_provisioning_attempts DROP CONSTRAINT gps_provisioning_actor_check;
ALTER TABLE gps_provisioning_attempts ADD CONSTRAINT gps_provisioning_actor_check CHECK (
  (platform_admin_id IS NOT NULL AND tenant_user_id IS NULL AND reseller_admin_id IS NULL
    AND customer_nonce IS NULL AND tenant_actor_version IS NULL AND reseller_actor_version IS NULL
    AND correction_vehicle_id IS NULL AND correction_from_device_id IS NULL AND correction_started_at IS NULL)
  OR (platform_admin_id IS NULL AND tenant_user_id IS NOT NULL AND reseller_admin_id IS NULL
    AND customer_nonce IS NOT NULL AND tenant_actor_version IS NOT NULL AND reseller_actor_version IS NULL
    AND mode='provision'
    AND (correction_vehicle_id IS NULL)=(correction_from_device_id IS NULL)
    AND (correction_vehicle_id IS NULL)=(correction_started_at IS NULL))
  OR (platform_admin_id IS NULL AND tenant_user_id IS NULL AND reseller_admin_id IS NOT NULL
    AND customer_nonce IS NOT NULL AND tenant_actor_version IS NULL AND reseller_actor_version IS NOT NULL
    AND mode='provision'
    AND correction_vehicle_id IS NULL AND correction_from_device_id IS NULL AND correction_started_at IS NULL)
);

COMMIT;
