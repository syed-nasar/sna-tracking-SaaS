-- IMG-CATALOG-01 / PO Decision 8 (Option B hybrid, budget PKR 0): provenance and licensing records for
-- vehicle imagery. Resolution order: an authorized customer upload, then a licensed or original catalog
-- match, then a category illustration, then the generic fallback. No asset is scraped; every catalog entry
-- records its source, author, licence and cost, and the cost must be zero under the approved budget.
-- The ten category illustrations are original SNA Technologies artwork (the VEH-ICON-01 catalog, 19 December
-- 2026) and are recorded here. Licensed photographs need an approved asset store and are not added here.
BEGIN;

CREATE TABLE vehicle_image_catalog (
  id bigserial PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('category_illustration','original_illustration','licensed_photo')),
  category text NOT NULL CHECK (category IN ('car','suv','pickup','van','truck','bus','motorcycle','rickshaw','tractor','trailer')),
  make text CHECK (make IS NULL OR length(btrim(make)) BETWEEN 1 AND 100),
  model text CHECK (model IS NULL OR length(btrim(model)) BETWEEN 1 AND 100),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 150),
  source_type text NOT NULL CHECK (source_type IN ('original_sna','licensed')),
  author text NOT NULL CHECK (length(btrim(author)) BETWEEN 1 AND 150),
  licence text NOT NULL CHECK (length(btrim(licence)) BETWEEN 1 AND 150),
  licence_url text CHECK (licence_url IS NULL OR (length(licence_url) <= 480 AND licence_url ~ '^https://[^\s]{3,}$')),
  source_reference text CHECK (source_reference IS NULL OR length(source_reference) <= 500),
  asset_reference text CHECK (asset_reference IS NULL OR length(asset_reference) <= 200),
  acquired_on date NOT NULL,
  cost_pkr numeric(12,2) NOT NULL DEFAULT 0 CHECK (cost_pkr = 0),
  active boolean NOT NULL DEFAULT true,
  created_by_platform bigint REFERENCES platform_admins(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  -- Category illustrations are generic; make and model belong only to specific images.
  CONSTRAINT vehicle_image_catalog_category_generic CHECK (kind <> 'category_illustration' OR (make IS NULL AND model IS NULL)),
  -- Licensed material always names where it came from.
  CONSTRAINT vehicle_image_catalog_licensed_source CHECK (source_type <> 'licensed' OR source_reference IS NOT NULL)
);
CREATE UNIQUE INDEX vehicle_image_catalog_category_idx ON vehicle_image_catalog(category) WHERE kind = 'category_illustration' AND active;

-- Every catalog change, with the record before and after.
CREATE TABLE vehicle_image_catalog_audit (
  id bigserial PRIMARY KEY,
  entry_id bigint NOT NULL REFERENCES vehicle_image_catalog(id) ON DELETE RESTRICT,
  action text NOT NULL CHECK (action IN ('created','updated','deactivated','reactivated')),
  platform_admin_id bigint REFERENCES platform_admins(id) ON DELETE RESTRICT,
  before jsonb,
  after jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE FUNCTION protect_vehicle_image_catalog_audit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Vehicle image catalog audit records cannot be changed or deleted' USING ERRCODE = '55000';
END $$;
CREATE TRIGGER vehicle_image_catalog_audit_append_only BEFORE UPDATE OR DELETE ON vehicle_image_catalog_audit
  FOR EACH ROW EXECUTE FUNCTION protect_vehicle_image_catalog_audit();

INSERT INTO vehicle_image_catalog(kind,category,title,source_type,author,licence,asset_reference,acquired_on)
SELECT 'category_illustration', c, initcap(c) || ' category illustration', 'original_sna', 'SNA Technologies',
  'SNA Technologies original work; all rights reserved', 'frontend/src/components/vehicle-icon-catalog.js#' || c, DATE '2026-12-19'
FROM unnest(ARRAY['car','suv','pickup','van','truck','bus','motorcycle','rickshaw','tractor','trailer']) AS c;

COMMIT;
