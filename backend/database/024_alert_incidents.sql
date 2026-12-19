-- FLT-13/26/28 active incident lifecycle.
-- Recorded alert events, notification cooldowns and alert_state are unchanged.
-- An incident is a current condition (overspeed, offline, prohibited geofence presence)
-- scoped to one tenant, vehicle installation, rule and condition key. It opens only on
-- trustworthy evidence, can be acknowledged without closing, and is resolved by later
-- corresponding evidence or when its installation or rule no longer applies.
BEGIN;
CREATE TABLE alert_incidents (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 tenant_id bigint NOT NULL REFERENCES tenants(id),
 vehicle_id bigint NOT NULL,
 installed_at timestamptz NOT NULL,
 rule_id bigint NOT NULL,
 condition_key text NOT NULL CHECK (char_length(condition_key) BETWEEN 1 AND 200),
 type text NOT NULL CHECK (type IN ('overspeed','offline','entry','exit')),
 severity text NOT NULL CHECK (severity IN ('info','warning','critical')),
 detail text NOT NULL CHECK (char_length(detail) BETWEEN 1 AND 200),
 status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','acknowledged','resolved')),
 opened_at timestamptz NOT NULL,
 evidence_at timestamptz NOT NULL,
 acknowledged_at timestamptz,
 acknowledged_by bigint,
 resolved_at timestamptz,
 resolution text CHECK (resolution IN ('cleared','installation_changed','rule_changed')),
 revision integer NOT NULL DEFAULT 1,
 UNIQUE(id,tenant_id),
 FOREIGN KEY(vehicle_id,tenant_id) REFERENCES vehicles(id,tenant_id) ON DELETE CASCADE,
 CHECK (evidence_at >= opened_at),
 CHECK ((status='resolved') = (resolved_at IS NOT NULL AND resolution IS NOT NULL)),
 CHECK (resolved_at IS NULL OR resolved_at >= opened_at),
 CHECK ((acknowledged_at IS NULL) = (acknowledged_by IS NULL)),
 CHECK (status<>'acknowledged' OR acknowledged_at IS NOT NULL)
);
-- Deduplication: one open incident per installation, rule and condition.
CREATE UNIQUE INDEX alert_incidents_open_idx ON alert_incidents(vehicle_id,installed_at,rule_id,condition_key)
 WHERE status<>'resolved';
CREATE INDEX alert_incidents_tenant_idx ON alert_incidents(tenant_id,status,id DESC);
CREATE INDEX alert_incidents_vehicle_open_idx ON alert_incidents(vehicle_id) WHERE status<>'resolved';
CREATE TABLE alert_incident_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 tenant_id bigint NOT NULL,
 incident_id bigint NOT NULL,
 action text NOT NULL CHECK (action IN ('opened','acknowledged','resolved')),
 actor_id bigint,
 evidence_at timestamptz,
 resolution text,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(incident_id,tenant_id) REFERENCES alert_incidents(id,tenant_id) ON DELETE CASCADE
);
CREATE INDEX alert_incident_audit_idx ON alert_incident_audit(tenant_id,incident_id,id);
COMMIT;
