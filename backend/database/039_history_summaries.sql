-- WC-09 / WC-D02: persistent trip and stop summaries kept for 12 months, while raw GPS points and route
-- playback stay with the tracking provider for 30 days. Summaries are written idempotently from verified
-- report records (the same 64-hex identity that trip classification uses), so repeated reports never
-- duplicate them. Retention runs are recorded for audit; enforcement is disabled by default (dry run only).
-- Additive only: no existing table, column or row changes.
BEGIN;

CREATE TABLE vehicle_history_summaries (
  id bigserial PRIMARY KEY,
  tenant_id bigint NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  vehicle_id bigint NOT NULL,
  report_id text NOT NULL CHECK (report_id ~ '^[a-f0-9]{64}$'),
  kind text NOT NULL CHECK (kind IN ('trip','stop')),
  gps_device_id bigint REFERENCES gps_devices(id) ON DELETE SET NULL,
  traccar_device_id bigint,
  installed_at timestamptz,
  started_at timestamptz NOT NULL,
  ended_at timestamptz NOT NULL CHECK (ended_at > started_at),
  business_day date NOT NULL,
  duration_seconds integer NOT NULL CHECK (duration_seconds > 0),
  distance_km numeric(10,3) CHECK (distance_km >= 0),
  max_speed_kmh numeric(6,1) CHECK (max_speed_kmh >= 0),
  average_speed_kmh numeric(6,1) CHECK (average_speed_kmh >= 0),
  idle_seconds integer CHECK (idle_seconds >= 0),
  ignition_off_seconds integer CHECK (ignition_off_seconds >= 0),
  gaps integer NOT NULL DEFAULT 0 CHECK (gaps >= 0),
  completeness text NOT NULL CHECK (completeness IN ('complete','gaps','distance_unknown')),
  start_latitude double precision CHECK (start_latitude BETWEEN -90 AND 90),
  start_longitude double precision CHECK (start_longitude BETWEEN -180 AND 180),
  end_latitude double precision CHECK (end_latitude BETWEEN -90 AND 90),
  end_longitude double precision CHECK (end_longitude BETWEEN -180 AND 180),
  source text NOT NULL DEFAULT 'traccar_reports' CHECK (source IN ('traccar_reports','synthetic')),
  source_version integer NOT NULL DEFAULT 1 CHECK (source_version > 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (tenant_id, report_id),
  FOREIGN KEY (vehicle_id, tenant_id) REFERENCES vehicles(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX vehicle_history_summaries_vehicle_idx ON vehicle_history_summaries(tenant_id, vehicle_id, started_at);
CREATE INDEX vehicle_history_summaries_retention_idx ON vehicle_history_summaries(ended_at, id);

CREATE TABLE history_retention_runs (
  id bigserial PRIMARY KEY,
  job text NOT NULL CHECK (job IN ('history_summaries','raw_positions')),
  mode text NOT NULL CHECK (mode IN ('dry_run','enforce')),
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running','completed','stopped','failed','refused')),
  cutoff timestamptz NOT NULL,
  batch_size integer NOT NULL CHECK (batch_size BETWEEN 1 AND 10000),
  max_batches integer NOT NULL CHECK (max_batches BETWEEN 1 AND 1000),
  batches integer NOT NULL DEFAULT 0,
  examined bigint NOT NULL DEFAULT 0,
  deleted bigint NOT NULL DEFAULT 0,
  kept_latest bigint NOT NULL DEFAULT 0,
  platform_admin_id bigint REFERENCES platform_admins(id) ON DELETE SET NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  finished_at timestamptz
);
CREATE INDEX history_retention_runs_job_idx ON history_retention_runs(job, started_at DESC);

COMMIT;
