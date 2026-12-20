-- PO Decision 1 (19 December 2026), UVW-10, Step 43.5.4.11: bill active GPS tracking subscriptions.
--
-- A tracking subscription is the billable service for one GPS device of one customer. It is created,
-- suspended, resumed, cancelled, moved to a replacement device or moved to another vehicle only by an
-- explicit, audited Platform action. Registration, installation, removal and vehicle archival never change
-- it, and inventory is independent of it. Invoices count active subscriptions, not installed devices.
-- The per-device price stays configured in the plan version (excess_price); nothing is hardcoded.
BEGIN;

CREATE TABLE tracking_subscriptions (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id BIGINT NOT NULL REFERENCES tenants(id),
  device_id BIGINT NOT NULL REFERENCES gps_devices(id),
  vehicle_id BIGINT,
  status VARCHAR(10) NOT NULL CHECK (status IN ('active','suspended','cancelled')),
  starts_on DATE NOT NULL,
  ends_on DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (vehicle_id, tenant_id) REFERENCES vehicles(id, tenant_id),
  CONSTRAINT tracking_subscriptions_end CHECK ((status = 'cancelled') = (ends_on IS NOT NULL) AND (ends_on IS NULL OR ends_on >= starts_on))
);
-- One current subscription per device: a transfer or replacement can never duplicate a billable service.
CREATE UNIQUE INDEX tracking_subscriptions_device_current_idx ON tracking_subscriptions (device_id) WHERE status <> 'cancelled';
CREATE INDEX tracking_subscriptions_tenant_idx ON tracking_subscriptions (tenant_id, status, id);

CREATE TABLE tracking_subscription_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  subscription_id BIGINT NOT NULL,
  tenant_id BIGINT NOT NULL,
  action VARCHAR(20) NOT NULL CHECK (action IN ('activated','suspended','resumed','cancelled','device_replaced','vehicle_transferred')),
  effective_on DATE NOT NULL,
  from_device_id BIGINT REFERENCES gps_devices(id),
  to_device_id BIGINT REFERENCES gps_devices(id),
  from_vehicle_id BIGINT,
  to_vehicle_id BIGINT,
  reason VARCHAR(500) NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 3 AND 500),
  platform_admin_id BIGINT NOT NULL REFERENCES platform_admins(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (subscription_id, tenant_id) REFERENCES tracking_subscriptions(id, tenant_id)
);
CREATE INDEX tracking_subscription_events_idx ON tracking_subscription_events (subscription_id, id DESC);
CREATE TRIGGER tracking_subscription_events_immutable BEFORE UPDATE OR DELETE ON tracking_subscription_events
  FOR EACH ROW EXECUTE FUNCTION billing_reject_mutation();

-- Traceability from each billed device period to the subscription it was billed for.
ALTER TABLE billing_device_snapshots ADD COLUMN tracking_subscription_id BIGINT REFERENCES tracking_subscriptions(id);

COMMIT;
