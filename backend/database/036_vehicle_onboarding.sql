-- Batch C C4 / UVW-13: single-window vehicle onboarding.
--
-- A customer administrator or a reseller administrator can add a vehicle and register a new GPS tracker for it
-- in one submission. Provider verification of a new tracker is asynchronous, so the provisioning attempt
-- records the vehicle the tracker is intended for. When the worker verifies the tracker it installs it on that
-- vehicle only if the vehicle is still active, still has no tracker and (for reseller stock) the customer is
-- still assigned to the same reseller. Otherwise the tracker stays reserved for an explicit installation, and
-- the outcome is recorded. Vehicle, tracker, SIM and installation remain separate records.
--
-- Schema only. No existing row is changed.
BEGIN;

ALTER TABLE gps_provisioning_attempts
  ADD COLUMN install_vehicle_id bigint REFERENCES vehicles(id) ON DELETE RESTRICT,
  ADD COLUMN install_outcome varchar(24) CHECK (install_outcome IN ('installed','vehicle_unavailable','vehicle_has_tracker','scope_changed'));

-- Only Customer and Reseller registrations (both carry a provisioning reference) can request an installation,
-- and an identifier correction never does.
ALTER TABLE gps_provisioning_attempts ADD CONSTRAINT gps_provisioning_install_intent CHECK (
  install_vehicle_id IS NULL OR (customer_nonce IS NOT NULL AND correction_vehicle_id IS NULL AND mode = 'provision'));
ALTER TABLE gps_provisioning_attempts ADD CONSTRAINT gps_provisioning_install_outcome CHECK (
  install_outcome IS NULL OR install_vehicle_id IS NOT NULL);

-- At most one pending installation intent per vehicle.
CREATE UNIQUE INDEX gps_one_pending_install_idx ON gps_provisioning_attempts (install_vehicle_id)
  WHERE install_vehicle_id IS NOT NULL AND install_outcome IS NULL AND status IN ('pending','processing','retry');

COMMIT;
