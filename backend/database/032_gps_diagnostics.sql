-- GPS-TRACE-01 (Batch C, 20 December 2026): authorized, bounded GPS diagnostic captures.
-- A capture is started by a Platform or Reseller administrator for the tracker installed on one
-- customer vehicle, has a fixed end time and record limit, and is attributed and audited.
-- Trace records are stored already masked: device identifiers never appear in clear in a payload,
-- an ASCII view or decoded values. Records belong to their capture and are purged with it after
-- the retention period. The only provider implemented is a mock that produces synthetic traces;
-- a real provider (Traccar logs, raw position attributes or a forwarding extension) is a separate,
-- unverified dependency.
BEGIN;

CREATE TABLE gps_diagnostic_captures (
  id bigserial PRIMARY KEY,
  tenant_id bigint NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  vehicle_id bigint NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  device_id bigint NOT NULL REFERENCES gps_devices(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('mock')),
  protocol text NOT NULL CHECK (length(protocol) BETWEEN 1 AND 40),
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 5 AND 500),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','stopped')),
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ends_at timestamptz NOT NULL,
  max_records integer NOT NULL CHECK (max_records BETWEEN 10 AND 500),
  record_count integer NOT NULL DEFAULT 0 CHECK (record_count >= 0 AND record_count <= max_records),
  finished_at timestamptz,
  started_by_platform bigint REFERENCES platform_admins(id) ON DELETE RESTRICT,
  started_by_reseller bigint REFERENCES reseller_admins(id) ON DELETE RESTRICT,
  stopped_by_platform bigint REFERENCES platform_admins(id) ON DELETE RESTRICT,
  stopped_by_reseller bigint REFERENCES reseller_admins(id) ON DELETE RESTRICT,
  CONSTRAINT gps_diagnostic_capture_window CHECK (ends_at > started_at AND ends_at <= started_at + interval '30 minutes'),
  CONSTRAINT gps_diagnostic_capture_actor CHECK ((started_by_platform IS NULL) <> (started_by_reseller IS NULL)),
  CONSTRAINT gps_diagnostic_capture_stopper CHECK (stopped_by_platform IS NULL OR stopped_by_reseller IS NULL),
  CONSTRAINT gps_diagnostic_capture_finished CHECK ((status = 'active') = (finished_at IS NULL))
);
-- One active capture per tracker.
CREATE UNIQUE INDEX gps_diagnostic_one_active_idx ON gps_diagnostic_captures(device_id) WHERE status = 'active';
CREATE INDEX gps_diagnostic_captures_vehicle_idx ON gps_diagnostic_captures(vehicle_id, started_at DESC);
CREATE INDEX gps_diagnostic_captures_started_idx ON gps_diagnostic_captures(started_at);

CREATE TABLE gps_diagnostic_records (
  capture_id bigint NOT NULL REFERENCES gps_diagnostic_captures(id) ON DELETE CASCADE,
  seq integer NOT NULL CHECK (seq >= 1),
  occurred_at timestamptz NOT NULL,
  direction text NOT NULL CHECK (direction IN ('inbound','outbound','none')),
  kind text NOT NULL CHECK (kind IN ('packet','connection','error')),
  summary text NOT NULL CHECK (length(summary) <= 300),
  payload_hex text CHECK (payload_hex IS NULL OR length(payload_hex) <= 2048),
  payload_ascii text CHECK (payload_ascii IS NULL OR length(payload_ascii) <= 1024),
  decoded jsonb,
  error text CHECK (error IS NULL OR length(error) <= 300),
  PRIMARY KEY (capture_id, seq)
);

-- Every start, view, stop and export, attributed to the operator.
CREATE TABLE gps_diagnostic_audit (
  id bigserial PRIMARY KEY,
  capture_id bigint REFERENCES gps_diagnostic_captures(id) ON DELETE SET NULL,
  tenant_id bigint REFERENCES tenants(id) ON DELETE RESTRICT,
  action text NOT NULL CHECK (action IN ('capture_started','capture_viewed','capture_stopped','capture_exported','unknown_devices_viewed')),
  actor_platform bigint REFERENCES platform_admins(id) ON DELETE RESTRICT,
  actor_reseller bigint REFERENCES reseller_admins(id) ON DELETE RESTRICT,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT gps_diagnostic_audit_actor CHECK ((actor_platform IS NULL) <> (actor_reseller IS NULL))
);
CREATE INDEX gps_diagnostic_audit_capture_idx ON gps_diagnostic_audit(capture_id, id);

-- The audit trail is append-only. The only permitted change is the capture reference becoming NULL
-- when a capture is purged at the end of its retention period; the audit row itself is kept.
CREATE FUNCTION protect_gps_diagnostic_audit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.capture_id IS NULL AND OLD.capture_id IS NOT NULL
     AND (to_jsonb(NEW) - 'capture_id') = (to_jsonb(OLD) - 'capture_id') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'GPS diagnostic audit records cannot be changed or deleted' USING ERRCODE = '55000';
END $$;
CREATE TRIGGER gps_diagnostic_audit_append_only BEFORE UPDATE OR DELETE ON gps_diagnostic_audit
  FOR EACH ROW EXECUTE FUNCTION protect_gps_diagnostic_audit();

COMMIT;
