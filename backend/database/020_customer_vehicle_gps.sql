BEGIN;

ALTER TABLE vehicles ADD COLUMN archived_at timestamptz;
ALTER TABLE vehicles DROP CONSTRAINT vehicles_tenant_id_registration_number_key;
CREATE UNIQUE INDEX vehicles_active_registration_idx ON vehicles(tenant_id,registration_number)
WHERE archived_at IS NULL;
CREATE INDEX vehicles_active_tenant_idx ON vehicles(tenant_id) WHERE archived_at IS NULL;

ALTER TABLE vehicle_completed_installations
  ADD COLUMN device_identifier text,
  ADD COLUMN completion_reason text CHECK (completion_reason IN ('removed','replaced','transferred','identifier_corrected','vehicle_archived'));

ALTER TABLE gps_devices ADD COLUMN customer_managed boolean NOT NULL DEFAULT false;
ALTER TABLE gps_provisioning_attempts
  ALTER COLUMN platform_admin_id DROP NOT NULL,
  ADD COLUMN tenant_user_id bigint REFERENCES users(id) ON DELETE RESTRICT,
  ADD COLUMN tenant_actor_version integer,
  ADD COLUMN customer_nonce uuid,
  ADD COLUMN correction_vehicle_id bigint REFERENCES vehicles(id) ON DELETE RESTRICT,
  ADD COLUMN correction_started_at timestamptz,
  ADD COLUMN correction_from_device_id bigint REFERENCES gps_devices(id) ON DELETE RESTRICT,
  ADD CONSTRAINT gps_provisioning_actor_check CHECK (
    (platform_admin_id IS NOT NULL AND tenant_user_id IS NULL AND customer_nonce IS NULL AND tenant_actor_version IS NULL
      AND correction_vehicle_id IS NULL AND correction_from_device_id IS NULL AND correction_started_at IS NULL)
    OR (platform_admin_id IS NULL AND tenant_user_id IS NOT NULL AND customer_nonce IS NOT NULL
      AND tenant_actor_version IS NOT NULL AND mode='provision'
      AND (correction_vehicle_id IS NULL)=(correction_from_device_id IS NULL)
      AND (correction_vehicle_id IS NULL)=(correction_started_at IS NULL))
  );
CREATE UNIQUE INDEX gps_one_active_correction_idx ON gps_provisioning_attempts(correction_vehicle_id)
  WHERE correction_vehicle_id IS NOT NULL AND status IN ('pending','processing','retry');

COMMIT;
