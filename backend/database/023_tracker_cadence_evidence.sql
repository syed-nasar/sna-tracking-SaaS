BEGIN;

-- Cadence evidence contract for operational utilization (FLT-01/07). An SNA platform administrator
-- records the verified maximum interval between tracker reports, in every tracker state including
-- parked or ignition-off heartbeats, with the evidence and the instant from which it applies.
-- Without a record the cadence is unknown and no vehicle-day can be sufficiently observed.
ALTER TABLE gps_devices
  ADD COLUMN verified_max_report_interval_seconds integer
    CHECK (verified_max_report_interval_seconds BETWEEN 10 AND 86400),
  ADD COLUMN cadence_effective_from timestamptz,
  ADD COLUMN cadence_evidence text CHECK (char_length(cadence_evidence) BETWEEN 10 AND 500),
  ADD CONSTRAINT gps_devices_cadence_complete CHECK (
    num_nulls(verified_max_report_interval_seconds, cadence_effective_from, cadence_evidence) IN (0, 3)
  );

COMMIT;
