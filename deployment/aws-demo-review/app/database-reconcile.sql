\set ON_ERROR_STOP on
-- Run after exact release/ledger and pre-reconciliation ownership/ACL verification.
BEGIN;
GRANT CONNECT ON DATABASE sna_fleet_demo TO sna_demo_app;
GRANT USAGE ON SCHEMA public TO sna_demo_app;
DO $$
DECLARE object record;
BEGIN
 FOR object IN SELECT relname, relkind FROM pg_class c
   JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE nspname='public' AND relkind IN ('r','v','S') LOOP
  CASE object.relkind
   WHEN 'r' THEN EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON TABLE public.%I TO sna_demo_app',object.relname);
   WHEN 'v' THEN EXECUTE format('GRANT SELECT ON TABLE public.%I TO sna_demo_app',object.relname);
   WHEN 'S' THEN EXECUTE format('GRANT USAGE,SELECT ON SEQUENCE public.%I TO sna_demo_app',object.relname);
  END CASE;
 END LOOP;
END $$;
COMMIT;
