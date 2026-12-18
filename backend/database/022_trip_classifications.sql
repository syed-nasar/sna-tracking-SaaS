BEGIN;

-- Manual trip categories (FLT-05). trip_id is the verified report identity derived from the
-- vehicle, installation start, provider boundary positions and trip times. Classification is
-- metadata only: GPS evidence and installation boundaries are never modified.
CREATE TABLE trip_classifications (
  tenant_id bigint NOT NULL,
  trip_id text NOT NULL CHECK (trip_id ~ '^[a-f0-9]{64}$'),
  vehicle_id bigint NOT NULL,
  trip_start timestamptz NOT NULL,
  trip_end timestamptz NOT NULL CHECK (trip_end > trip_start),
  category text NOT NULL CHECK (category IN ('unclassified','business','personal')),
  reason text NOT NULL DEFAULT '' CHECK (char_length(reason) <= 200),
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 500),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_by bigint NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, trip_id),
  FOREIGN KEY (vehicle_id, tenant_id) REFERENCES vehicles(id, tenant_id)
);

CREATE INDEX trip_classifications_vehicle_idx ON trip_classifications(tenant_id, vehicle_id, trip_start);

CREATE TABLE trip_classification_audit (
  tenant_id bigint NOT NULL,
  trip_id text NOT NULL,
  revision integer NOT NULL,
  actor_id bigint NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  category text NOT NULL,
  reason text NOT NULL,
  notes text NOT NULL,
  previous jsonb,
  PRIMARY KEY (tenant_id, trip_id, revision),
  FOREIGN KEY (tenant_id, trip_id) REFERENCES trip_classifications(tenant_id, trip_id)
);

COMMIT;
