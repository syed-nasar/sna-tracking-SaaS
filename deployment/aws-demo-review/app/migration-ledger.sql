BEGIN;
DO $$
BEGIN
 IF EXISTS (SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public')
 OR EXISTS (SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public') THEN
   RAISE EXCEPTION 'Untracked existing public schema requires reconciliation';
 END IF;
END $$;
CREATE SCHEMA deploy_meta AUTHORIZATION sna_demo_owner;
REVOKE ALL ON SCHEMA deploy_meta FROM PUBLIC, sna_demo_app, sna_demo_traccar_db;
CREATE TABLE deploy_meta.schema_migrations (
 filename text PRIMARY KEY, sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
 applied_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE deploy_meta.schema_state (singleton boolean PRIMARY KEY CHECK (singleton), fingerprint text NOT NULL);
CREATE FUNCTION deploy_meta.public_fingerprint() RETURNS text LANGUAGE sql STABLE
 SET search_path TO pg_catalog, public
AS $body$
 SELECT md5(COALESCE(string_agg(item, E'\n' ORDER BY item COLLATE "C"), ''))
 FROM (
   SELECT jsonb_build_array('relation',c.relname,c.relkind,c.relowner,
     CASE WHEN c.relkind IN ('v','m') THEN pg_get_viewdef(c.oid) END,
     CASE WHEN c.relkind='i' THEN pg_get_indexdef(c.oid) END)::text item
   FROM pg_class c JOIN pg_namespace n ON c.relnamespace=n.oid WHERE n.nspname='public'
   UNION ALL
   SELECT jsonb_build_array('column', c.relname,a.attname,a.attnum,a.atttypid,a.atttypmod,
     a.attnotnull,a.attidentity,a.attgenerated,pg_get_expr(d.adbin,d.adrelid))::text
   FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
   LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
   WHERE n.nspname='public' AND a.attnum>0 AND NOT a.attisdropped
   UNION ALL
   SELECT jsonb_build_array('constraint',c.conname,c.conrelid,pg_get_constraintdef(c.oid))::text
   FROM pg_constraint c JOIN pg_namespace n ON c.connamespace=n.oid WHERE n.nspname='public'
   UNION ALL
   SELECT jsonb_build_array('trigger',c.relname,pg_get_triggerdef(t.oid),t.tgenabled)::text
   FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid
   JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND NOT t.tgisinternal
   UNION ALL
   SELECT jsonb_build_array('function',p.proname,pg_get_functiondef(p.oid),p.proowner)::text
   FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.prokind IN ('f','p','w')
 ) facts;
$body$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA deploy_meta FROM PUBLIC, sna_demo_app, sna_demo_traccar_db;
INSERT INTO deploy_meta.schema_state VALUES (true, deploy_meta.public_fingerprint());
COMMIT;
