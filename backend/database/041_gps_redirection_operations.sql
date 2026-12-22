-- Step 43.6 MIG-03 / D-22: tracked tracker redirection operations.
-- An operation records one manual reconfiguration of a tracker towards SNA (inbound) or another provider
-- (outbound): who started it, the destination, when the change was applied and the telemetry evidence.
-- SNA sends no command or SMS: the only method is manual. Physical verification stays separate.
-- Additive: no existing table changes and no backfill. Operations and their events are audit records:
-- they cannot be deleted, events cannot change, and a finished operation is frozen.
BEGIN;

CREATE TABLE gps_redirection_operations (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    device_id BIGINT NOT NULL REFERENCES gps_devices(id) ON DELETE RESTRICT,
    device_identifier VARCHAR(100),
    tenant_id BIGINT REFERENCES tenants(id) ON DELETE RESTRICT,
    reseller_id BIGINT REFERENCES resellers(id) ON DELETE RESTRICT,
    direction VARCHAR(10) NOT NULL CHECK (direction IN ('inbound','outbound')),
    method VARCHAR(10) NOT NULL DEFAULT 'manual' CHECK (method = 'manual'),
    destination_host VARCHAR(253) NOT NULL CHECK (btrim(destination_host) <> ''),
    destination_port INTEGER NOT NULL CHECK (destination_port BETWEEN 1 AND 65535),
    status VARCHAR(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','attempted','confirmed','failed','cancelled')),
    idempotency_key UUID NOT NULL UNIQUE,
    requested_platform_admin_id BIGINT REFERENCES platform_admins(id),
    requested_reseller_admin_id BIGINT REFERENCES reseller_admins(id),
    baseline_contact_at TIMESTAMPTZ,
    attempted_at TIMESTAMPTZ,
    provider_confirmation VARCHAR(200),
    evidence JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    completed_at TIMESTAMPTZ,
    revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
    CHECK (num_nonnulls(requested_platform_admin_id, requested_reseller_admin_id) = 1),
    CHECK ((status IN ('confirmed','failed','cancelled')) = (completed_at IS NOT NULL)),
    CHECK (status NOT IN ('attempted','confirmed') OR attempted_at IS NOT NULL),
    -- Leaving SNA is confirmed only with the receiving provider's confirmation, never by silence alone.
    CHECK (status <> 'confirmed' OR direction = 'inbound' OR provider_confirmation IS NOT NULL)
);
-- At most one open operation per device: duplicate and unsafe-retry protection.
CREATE UNIQUE INDEX gps_redirection_open_idx ON gps_redirection_operations (device_id) WHERE status IN ('pending','attempted');
CREATE INDEX gps_redirection_device_idx ON gps_redirection_operations (device_id, id DESC);

CREATE TABLE gps_redirection_events (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    operation_id BIGINT NOT NULL REFERENCES gps_redirection_operations(id) ON DELETE RESTRICT,
    action VARCHAR(10) NOT NULL CHECK (action IN ('started','attempted','checked','confirmed','failed','cancelled')),
    status VARCHAR(10) NOT NULL CHECK (status IN ('pending','attempted','confirmed','failed','cancelled')),
    platform_admin_id BIGINT REFERENCES platform_admins(id),
    reseller_admin_id BIGINT REFERENCES reseller_admins(id),
    detail VARCHAR(500),
    evidence JSONB,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    CHECK (num_nonnulls(platform_admin_id, reseller_admin_id) = 1)
);
CREATE INDEX gps_redirection_events_operation_idx ON gps_redirection_events (operation_id, id);

CREATE FUNCTION gps_redirection_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'Redirection history is retained' USING ERRCODE = '23514';
    END IF;
    IF TG_TABLE_NAME = 'gps_redirection_events' THEN
        RAISE EXCEPTION 'Redirection events are immutable' USING ERRCODE = '23514';
    END IF;
    IF OLD.completed_at IS NOT NULL
       OR NEW.id <> OLD.id OR NEW.device_id <> OLD.device_id OR NEW.direction <> OLD.direction
       OR NEW.destination_host <> OLD.destination_host OR NEW.destination_port <> OLD.destination_port
       OR NEW.idempotency_key <> OLD.idempotency_key OR NEW.created_at <> OLD.created_at
       OR NEW.requested_platform_admin_id IS DISTINCT FROM OLD.requested_platform_admin_id
       OR NEW.requested_reseller_admin_id IS DISTINCT FROM OLD.requested_reseller_admin_id
       OR NEW.revision <> OLD.revision + 1 THEN
        RAISE EXCEPTION 'Invalid redirection history change' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER gps_redirection_operations_history BEFORE UPDATE OR DELETE ON gps_redirection_operations
    FOR EACH ROW EXECUTE FUNCTION gps_redirection_guard();
CREATE TRIGGER gps_redirection_events_history BEFORE UPDATE OR DELETE ON gps_redirection_events
    FOR EACH ROW EXECUTE FUNCTION gps_redirection_guard();

COMMIT;
