BEGIN;

CREATE TABLE vehicle_completed_installations (
    tenant_id bigint NOT NULL,
    vehicle_id bigint NOT NULL,
    device_id bigint NOT NULL CHECK (device_id > 0),
    inventory_id bigint NOT NULL,
    started_at timestamptz NOT NULL,
    ended_at timestamptz NOT NULL,
    PRIMARY KEY (tenant_id, vehicle_id, started_at),
    FOREIGN KEY (vehicle_id, tenant_id) REFERENCES vehicles (id, tenant_id) ON DELETE CASCADE,
    CHECK (ended_at > started_at)
);

CREATE FUNCTION record_completed_vehicle_installation() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    device_inventory_id bigint;
    ended timestamptz := clock_timestamp();
BEGIN
    IF OLD.traccar_device_id IS NULL OR OLD.gps_installed_at IS NULL
       OR (NEW.traccar_device_id IS NOT DISTINCT FROM OLD.traccar_device_id
           AND NEW.gps_installed_at IS NOT DISTINCT FROM OLD.gps_installed_at)
       OR ended <= OLD.gps_installed_at THEN
        RETURN NEW;
    END IF;

    SELECT id INTO device_inventory_id
    FROM gps_devices
    WHERE traccar_device_id = OLD.traccar_device_id AND tenant_id = OLD.tenant_id
      AND lifecycle_status = 'installed';

    IF FOUND THEN
        INSERT INTO vehicle_completed_installations
            (tenant_id, vehicle_id, device_id, inventory_id, started_at, ended_at)
        VALUES (OLD.tenant_id, OLD.id, OLD.traccar_device_id, device_inventory_id, OLD.gps_installed_at, ended);
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER record_completed_vehicle_installation
BEFORE UPDATE OF traccar_device_id, gps_installed_at ON vehicles
FOR EACH ROW EXECUTE FUNCTION record_completed_vehicle_installation();

COMMIT;
