-- PO Decision 9 / VEH-IMMOB-01 (P0): remote immobilization and mobilization foundation.
-- Simulated lifecycle and audit only. Real command transmission stays disabled until a separately
-- authorized hardware and safety validation milestone. Additive; no backfill.
BEGIN;

-- A Business Tenant Manager needs an explicit grant from a tenant administrator.
ALTER TABLE users ADD COLUMN vehicle_command_permission BOOLEAN NOT NULL DEFAULT false;

-- Verified tracker and immobilizer compatibility, recorded only by an SNA platform administrator
-- from installation evidence. Without it every command is rejected.
-- A separate table keeps existing device queries unchanged.
CREATE TABLE gps_device_immobilizer_compatibility (
  device_id BIGINT PRIMARY KEY REFERENCES gps_devices(id) ON DELETE CASCADE,
  verified_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  evidence VARCHAR(500) NOT NULL CHECK (char_length(btrim(evidence)) BETWEEN 10 AND 500)
);

CREATE TABLE vehicle_commands (
  id BIGSERIAL PRIMARY KEY,
  tenant_id BIGINT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  vehicle_id BIGINT NOT NULL,
  installed_at TIMESTAMPTZ,
  device_id VARCHAR(100),
  command VARCHAR(12) NOT NULL CHECK (command IN ('immobilize','mobilize')),
  status VARCHAR(12) NOT NULL CHECK (status IN ('requested','rejected','sent','acknowledged','confirmed','failed','unknown')),
  rejection_reason VARCHAR(40),
  provider VARCHAR(20) NOT NULL CHECK (provider IN ('simulated')),
  provider_reference VARCHAR(100),
  idempotency_key UUID NOT NULL,
  requested_by BIGINT NOT NULL REFERENCES users(id),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  -- Telemetry evidence evaluated by the safety checks, retained for audit.
  safety_evidence JSONB NOT NULL DEFAULT '{}'::jsonb,
  sent_at TIMESTAMPTZ,
  acknowledged_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  detail VARCHAR(200),
  revision INTEGER NOT NULL DEFAULT 1,
  UNIQUE (id, tenant_id),
  UNIQUE (tenant_id, idempotency_key),
  FOREIGN KEY (vehicle_id, tenant_id) REFERENCES vehicles(id, tenant_id) ON DELETE CASCADE,
  CHECK ((status = 'rejected') = (rejection_reason IS NOT NULL)),
  CHECK ((status IN ('confirmed','failed','unknown','rejected')) = (completed_at IS NOT NULL))
);
-- Duplicate prevention: at most one command in progress per vehicle.
CREATE UNIQUE INDEX vehicle_commands_in_progress_idx ON vehicle_commands(vehicle_id)
  WHERE status IN ('requested','sent','acknowledged');
CREATE INDEX vehicle_commands_vehicle_idx ON vehicle_commands(tenant_id, vehicle_id, requested_at DESC);

CREATE TABLE vehicle_command_events (
  id BIGSERIAL PRIMARY KEY,
  tenant_id BIGINT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  command_id BIGINT,
  -- permission_changed rows concern a user grant, not a command.
  event VARCHAR(20) NOT NULL CHECK (event IN ('requested','rejected','sent','acknowledged','confirmed','failed','unknown','permission_changed')),
  actor_id BIGINT REFERENCES users(id),
  subject_user_id BIGINT REFERENCES users(id),
  detail VARCHAR(200),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CHECK ((event = 'permission_changed') = (command_id IS NULL)),
  FOREIGN KEY (command_id, tenant_id) REFERENCES vehicle_commands(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX vehicle_command_events_command_idx ON vehicle_command_events(command_id, recorded_at);

COMMIT;
