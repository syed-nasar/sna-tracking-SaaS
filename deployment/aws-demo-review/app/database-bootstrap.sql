\set ON_ERROR_STOP on
-- Run against postgres as local postgres on the reviewed demo-only cluster.
-- Existing matching databases are preserved; credential setup is separate.
SELECT 'CREATE ROLE sna_demo_owner NOLOGIN'
 WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname='sna_demo_owner') \gexec
SELECT 'CREATE ROLE sna_demo_app LOGIN'
 WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname='sna_demo_app') \gexec
SELECT 'CREATE ROLE sna_demo_traccar_db LOGIN'
 WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname='sna_demo_traccar_db') \gexec
DO $$
BEGIN
  IF EXISTS (
    SELECT FROM pg_roles r WHERE rolname IN ('sna_demo_owner','sna_demo_app','sna_demo_traccar_db')
    AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls
      OR rolcanlogin <> (rolname <> 'sna_demo_owner')
      OR EXISTS (SELECT FROM pg_auth_members WHERE member=r.oid))
  ) THEN RAISE EXCEPTION 'Unexpected existing demo role privileges'; END IF;
  IF EXISTS (
    SELECT FROM pg_database WHERE
      (datname='sna_fleet_demo' AND pg_get_userbyid(datdba)<>'sna_demo_owner')
      OR (datname='sna_traccar_demo' AND pg_get_userbyid(datdba)<>'sna_demo_traccar_db')
  ) THEN RAISE EXCEPTION 'Unexpected existing demo database ownership'; END IF;
END $$;
SELECT 'CREATE DATABASE sna_fleet_demo OWNER sna_demo_owner'
 WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname='sna_fleet_demo') \gexec
SELECT 'CREATE DATABASE sna_traccar_demo OWNER sna_demo_traccar_db'
 WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname='sna_traccar_demo') \gexec
REVOKE ALL ON DATABASE sna_fleet_demo FROM PUBLIC, sna_demo_traccar_db;
REVOKE ALL ON DATABASE sna_traccar_demo FROM PUBLIC, sna_demo_app;
GRANT CONNECT ON DATABASE sna_fleet_demo TO sna_demo_app;
\connect sna_fleet_demo
REVOKE ALL ON SCHEMA public FROM PUBLIC, sna_demo_traccar_db;
GRANT USAGE ON SCHEMA public TO sna_demo_app;
ALTER DEFAULT PRIVILEGES FOR ROLE sna_demo_owner IN SCHEMA public
 GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO sna_demo_app;
ALTER DEFAULT PRIVILEGES FOR ROLE sna_demo_owner IN SCHEMA public
 GRANT USAGE, SELECT ON SEQUENCES TO sna_demo_app;
ALTER DEFAULT PRIVILEGES FOR ROLE sna_demo_owner REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
\connect sna_traccar_demo
REVOKE ALL ON SCHEMA public FROM PUBLIC, sna_demo_app;
