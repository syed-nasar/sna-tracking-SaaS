-- C8 / VEH-ICON-01 and IMG-CATALOG-01: the vehicle category catalog grows from 10 to 20 keys so that it
-- covers passenger car, sedan, hatchback, SUV, crossover, pickup, van, minibus, bus, light truck, heavy
-- truck, tractor-trailer, motorcycle, scooter, rickshaw, agricultural tractor, construction equipment,
-- trailer and generic, plus the existing general "truck" key, which stays valid for existing records.
-- The artwork for the new keys is original SNA Technologies work (frontend/src/components/
-- vehicle-icon-catalog.js), at no cost; no third-party, manufacturer or scraped asset is used.
-- Existing rows keep their values; only the allowed sets widen and ten category illustrations are added.
BEGIN;

ALTER TABLE vehicle_map_icons DROP CONSTRAINT vehicle_map_icons_category_check;
ALTER TABLE vehicle_map_icons DROP CONSTRAINT vehicle_map_icons_icon_check;
ALTER TABLE vehicle_map_icons
  ADD CONSTRAINT vehicle_map_icons_category_check CHECK (category IN ('car','sedan','hatchback','suv','crossover','pickup','van',
    'minibus','bus','light_truck','truck','heavy_truck','tractor_trailer','motorcycle','scooter','rickshaw','tractor','construction',
    'trailer','generic')),
  ADD CONSTRAINT vehicle_map_icons_icon_check CHECK (icon IN ('car','sedan','hatchback','suv','crossover','pickup','van',
    'minibus','bus','light_truck','truck','heavy_truck','tractor_trailer','motorcycle','scooter','rickshaw','tractor','construction',
    'trailer','generic'));

ALTER TABLE vehicle_image_catalog DROP CONSTRAINT vehicle_image_catalog_category_check;
ALTER TABLE vehicle_image_catalog
  ADD CONSTRAINT vehicle_image_catalog_category_check CHECK (category IN ('car','sedan','hatchback','suv','crossover','pickup','van',
    'minibus','bus','light_truck','truck','heavy_truck','tractor_trailer','motorcycle','scooter','rickshaw','tractor','construction',
    'trailer','generic'));

-- Seeded like the ten illustrations of migration 033: the catalog audit records administrator changes only.
INSERT INTO vehicle_image_catalog(kind,category,title,source_type,author,licence,asset_reference,acquired_on)
SELECT 'category_illustration', c, t || ' category illustration', 'original_sna', 'SNA Technologies',
  'SNA Technologies original work; all rights reserved', 'frontend/src/components/vehicle-icon-catalog.js#' || c, DATE '2026-12-20'
FROM (VALUES ('sedan','Sedan'),('hatchback','Hatchback'),('crossover','Crossover'),('minibus','Minibus'),('light_truck','Light truck'),
  ('heavy_truck','Heavy truck'),('tractor_trailer','Tractor-trailer'),('scooter','Scooter'),('construction','Construction equipment'),
  ('generic','Generic vehicle')) AS v(c,t)
WHERE NOT EXISTS (SELECT 1 FROM vehicle_image_catalog e WHERE e.kind='category_illustration' AND e.category=v.c AND e.active);

COMMIT;
