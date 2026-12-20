-- C6: staged imports for entities other than vehicles (vehicles keep the all-or-nothing batches of 034).
-- A job is created only after a preview without errors. Each row is then applied through the same
-- validation and records as the equivalent manual action, in its own transaction, and its outcome is kept,
-- so rows that fail (for example because a dependency was not imported yet) can be retried without
-- repeating rows that succeeded. The idempotency key per operator makes a resubmitted file return the
-- original job instead of importing twice. Invitations created by imports are never delivered by email
-- from the import itself. Development uses synthetic data only; no customer dataset is migrated.
BEGIN;

CREATE TABLE import_jobs (
  id bigserial PRIMARY KEY,
  entity text NOT NULL CHECK (entity IN ('customers','sims','gps_devices','sim_assignments','drivers','geofences',
    'alert_rules','users','tracking_subscriptions')),
  tenant_id bigint REFERENCES tenants(id) ON DELETE RESTRICT,
  source_format text NOT NULL CHECK (source_format IN ('csv','xlsx')),
  file_name text CHECK (file_name IS NULL OR length(file_name) BETWEEN 1 AND 200),
  idempotency_key text NOT NULL CHECK (idempotency_key ~ '^[A-Za-z0-9_-]{16,100}$'),
  fingerprint char(64) NOT NULL CHECK (fingerprint ~ '^[0-9a-f]{64}$'),
  platform_admin_id bigint REFERENCES platform_admins(id) ON DELETE RESTRICT,
  reseller_id bigint REFERENCES resellers(id) ON DELETE RESTRICT,
  reseller_admin_id bigint REFERENCES reseller_admins(id) ON DELETE RESTRICT,
  row_count integer NOT NULL CHECK (row_count BETWEEN 1 AND 500),
  succeeded_count integer NOT NULL DEFAULT 0 CHECK (succeeded_count BETWEEN 0 AND row_count),
  failed_count integer NOT NULL DEFAULT 0 CHECK (failed_count BETWEEN 0 AND row_count),
  status text NOT NULL DEFAULT 'processing' CHECK (status IN ('processing','completed','completed_with_errors')),
  runs integer NOT NULL DEFAULT 1 CHECK (runs BETWEEN 1 AND 20),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT import_jobs_one_actor CHECK (
    (platform_admin_id IS NOT NULL AND reseller_id IS NULL AND reseller_admin_id IS NULL) OR
    (platform_admin_id IS NULL AND reseller_id IS NOT NULL AND reseller_admin_id IS NOT NULL)),
  CONSTRAINT import_jobs_scope CHECK (
    (entity IN ('customers','sims','gps_devices','sim_assignments')) = (tenant_id IS NULL)),
  CONSTRAINT import_jobs_counts CHECK (succeeded_count + failed_count <= row_count)
);
CREATE UNIQUE INDEX import_jobs_platform_key_idx ON import_jobs(platform_admin_id, idempotency_key) WHERE platform_admin_id IS NOT NULL;
CREATE UNIQUE INDEX import_jobs_reseller_key_idx ON import_jobs(reseller_admin_id, idempotency_key) WHERE reseller_admin_id IS NOT NULL;
CREATE INDEX import_jobs_tenant_idx ON import_jobs(tenant_id, created_at DESC) WHERE tenant_id IS NOT NULL;
CREATE INDEX import_jobs_reseller_idx ON import_jobs(reseller_id, created_at DESC) WHERE reseller_id IS NOT NULL;

-- One row per source row: the validated values (needed to retry), the outcome and the record it created.
CREATE TABLE import_job_rows (
  job_id bigint NOT NULL REFERENCES import_jobs(id) ON DELETE RESTRICT,
  row_number integer NOT NULL CHECK (row_number >= 2),
  row_values jsonb NOT NULL CHECK (jsonb_typeof(row_values) = 'object'),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','succeeded','failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 20),
  error text CHECK (error IS NULL OR length(error) <= 500),
  result_id text CHECK (result_id IS NULL OR result_id ~ '^[1-9][0-9]{0,18}$'),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (job_id, row_number),
  CONSTRAINT import_job_rows_outcome CHECK (
    (status = 'succeeded' AND result_id IS NOT NULL AND error IS NULL) OR
    (status = 'failed' AND result_id IS NULL AND error IS NOT NULL) OR
    (status = 'pending' AND result_id IS NULL AND error IS NULL))
);

-- A succeeded row is final: it can never be re-run, reverted or deleted.
CREATE FUNCTION protect_import_job_rows() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD.status = 'succeeded' OR NEW.row_values IS DISTINCT FROM OLD.row_values
     OR NEW.job_id IS DISTINCT FROM OLD.job_id OR NEW.row_number IS DISTINCT FROM OLD.row_number THEN
    RAISE EXCEPTION 'Completed import rows cannot be changed or deleted' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER import_job_rows_protect BEFORE UPDATE OR DELETE ON import_job_rows
  FOR EACH ROW EXECUTE FUNCTION protect_import_job_rows();

-- Append-only history of each run (created, retried) with the acting operator.
CREATE TABLE import_job_events (
  id bigserial PRIMARY KEY,
  job_id bigint NOT NULL REFERENCES import_jobs(id) ON DELETE RESTRICT,
  action text NOT NULL CHECK (action IN ('created','retried')),
  platform_admin_id bigint REFERENCES platform_admins(id) ON DELETE RESTRICT,
  reseller_admin_id bigint REFERENCES reseller_admins(id) ON DELETE RESTRICT,
  succeeded integer NOT NULL CHECK (succeeded >= 0),
  failed integer NOT NULL CHECK (failed >= 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT import_job_events_one_actor CHECK ((platform_admin_id IS NULL) <> (reseller_admin_id IS NULL))
);
CREATE INDEX import_job_events_job_idx ON import_job_events(job_id, id);
CREATE TRIGGER import_job_events_append_only BEFORE UPDATE OR DELETE ON import_job_events
  FOR EACH ROW EXECUTE FUNCTION protect_import_records();

COMMIT;
