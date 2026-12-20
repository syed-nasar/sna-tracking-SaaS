-- MIG-01 / MIG-02 / MIG-04 under PO Decision 6 (Option B): templated, validated, previewed, idempotent and
-- transactional import, with a completion report. This migration records executed imports only; previews
-- write nothing. A batch is all-or-nothing: either every row is imported in one transaction or none is.
-- The idempotency key makes a retried submission return the original report instead of importing twice;
-- the fingerprint makes a key reused for different content a conflict. Only synthetic data is used in
-- development and no actual customer migration is performed.
BEGIN;

CREATE TABLE import_batches (
  id bigserial PRIMARY KEY,
  tenant_id bigint NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  entity text NOT NULL CHECK (entity IN ('vehicles')),
  idempotency_key text NOT NULL CHECK (idempotency_key ~ '^[A-Za-z0-9_-]{16,100}$'),
  fingerprint char(64) NOT NULL CHECK (fingerprint ~ '^[0-9a-f]{64}$'),
  platform_admin_id bigint REFERENCES platform_admins(id) ON DELETE RESTRICT,
  reseller_id bigint REFERENCES resellers(id) ON DELETE RESTRICT,
  reseller_admin_id bigint REFERENCES reseller_admins(id) ON DELETE RESTRICT,
  row_count integer NOT NULL CHECK (row_count BETWEEN 1 AND 500),
  created_count integer NOT NULL CHECK (created_count BETWEEN 0 AND row_count),
  installed_count integer NOT NULL CHECK (installed_count BETWEEN 0 AND created_count),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT import_batches_one_actor CHECK (
    (platform_admin_id IS NOT NULL AND reseller_id IS NULL AND reseller_admin_id IS NULL) OR
    (platform_admin_id IS NULL AND reseller_id IS NOT NULL AND reseller_admin_id IS NOT NULL))
);
-- Keys are scoped to the acting operator, so one operator can never read another's report by guessing a key.
CREATE UNIQUE INDEX import_batches_platform_key_idx ON import_batches(platform_admin_id, idempotency_key) WHERE platform_admin_id IS NOT NULL;
CREATE UNIQUE INDEX import_batches_reseller_key_idx ON import_batches(reseller_admin_id, idempotency_key) WHERE reseller_admin_id IS NOT NULL;
CREATE INDEX import_batches_tenant_idx ON import_batches(tenant_id, created_at DESC);

-- The completion report: one row per imported source row, with the records it created.
CREATE TABLE import_batch_rows (
  batch_id bigint NOT NULL REFERENCES import_batches(id) ON DELETE RESTRICT,
  row_number integer NOT NULL CHECK (row_number >= 2),
  vehicle_id bigint NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT,
  gps_device_id bigint REFERENCES gps_devices(id) ON DELETE RESTRICT,
  PRIMARY KEY (batch_id, row_number)
);

CREATE FUNCTION protect_import_records() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Import records cannot be changed or deleted' USING ERRCODE = '55000';
END $$;
CREATE TRIGGER import_batches_append_only BEFORE UPDATE OR DELETE ON import_batches
  FOR EACH ROW EXECUTE FUNCTION protect_import_records();
CREATE TRIGGER import_batch_rows_append_only BEFORE UPDATE OR DELETE ON import_batch_rows
  FOR EACH ROW EXECUTE FUNCTION protect_import_records();

COMMIT;
