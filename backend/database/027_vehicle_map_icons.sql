-- VEH-ICON-01 / PO Decision 8: vehicle category and authorized map icon override.
-- A separate table keeps existing vehicle queries unchanged. Additive; no backfill: vehicles
-- without a row use the suggestion from make and model, then the generic car icon.
BEGIN;

CREATE TABLE vehicle_map_icons (
  vehicle_id BIGINT PRIMARY KEY,
  tenant_id BIGINT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  category VARCHAR(20) CHECK (category IN ('car','suv','pickup','van','truck','bus','motorcycle','rickshaw','tractor','trailer')),
  icon VARCHAR(20) CHECK (icon IN ('car','suv','pickup','van','truck','bus','motorcycle','rickshaw','tractor','trailer')),
  updated_by BIGINT NOT NULL REFERENCES users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (vehicle_id, tenant_id) REFERENCES vehicles(id, tenant_id) ON DELETE CASCADE,
  CHECK (category IS NOT NULL OR icon IS NOT NULL)
);
CREATE INDEX vehicle_map_icons_tenant_idx ON vehicle_map_icons(tenant_id);

COMMIT;
