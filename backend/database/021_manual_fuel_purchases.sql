BEGIN;

CREATE TABLE fuel_purchases (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id bigint NOT NULL,
  vehicle_id bigint NOT NULL,
  filled_on date NOT NULL,
  litres numeric(12,3) NOT NULL CHECK (litres > 0),
  cost numeric(18,4) NOT NULL CHECK (cost >= 0),
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 500),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (vehicle_id, tenant_id) REFERENCES vehicles(id, tenant_id)
);

CREATE INDEX fuel_purchases_tenant_date_idx ON fuel_purchases(tenant_id,filled_on DESC,id DESC);
CREATE INDEX fuel_purchases_vehicle_idx ON fuel_purchases(tenant_id,vehicle_id,filled_on DESC,id DESC);

CREATE TABLE fuel_purchase_audit (
  purchase_id bigint NOT NULL,
  tenant_id bigint NOT NULL,
  revision integer NOT NULL,
  actor_id bigint NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  previous jsonb,
  PRIMARY KEY (purchase_id, tenant_id, revision),
  FOREIGN KEY (purchase_id, tenant_id) REFERENCES fuel_purchases(id, tenant_id)
);

COMMIT;
