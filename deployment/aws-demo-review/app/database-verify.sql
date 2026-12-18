\set ON_ERROR_STOP on
DO $$
DECLARE owner_id oid := 'sna_demo_owner'::regrole;
        app_id oid := 'sna_demo_app'::regrole;
        tracker_id oid := 'sna_demo_traccar_db'::regrole;
BEGIN
 IF current_database()<>'sna_fleet_demo' OR current_setting('listen_addresses')<>'127.0.0.1'
 OR current_setting('password_encryption')<>'scram-sha-256' THEN
  RAISE EXCEPTION 'Unexpected demo database, listener or password policy';
 END IF;
 IF EXISTS (SELECT FROM pg_roles WHERE oid IN (owner_id,app_id,tracker_id)
  AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls
       OR rolcanlogin<>(oid<>owner_id)))
 OR EXISTS (SELECT FROM pg_auth_members WHERE member IN (owner_id,app_id,tracker_id)
             OR roleid IN (owner_id,app_id,tracker_id)) THEN
  RAISE EXCEPTION 'Unexpected demo role attributes or membership';
 END IF;
 IF NOT EXISTS (SELECT FROM pg_database WHERE datname='sna_fleet_demo' AND datdba=owner_id)
 OR NOT EXISTS (SELECT FROM pg_database WHERE datname='sna_traccar_demo' AND datdba=tracker_id)
 OR EXISTS (SELECT FROM pg_database d CROSS JOIN LATERAL aclexplode(coalesce(d.datacl,acldefault('d',d.datdba))) a
   WHERE (datname='sna_fleet_demo' AND a.grantee<>owner_id
     AND (a.grantee<>app_id OR a.privilege_type<>'CONNECT' OR a.is_grantable))
   OR (datname='sna_traccar_demo' AND a.grantee<>tracker_id))
 OR (current_setting('sna_demo.reconcile',true) IS DISTINCT FROM 'on'
     AND NOT has_database_privilege(app_id,'sna_fleet_demo','CONNECT'))
 OR has_database_privilege(app_id,'sna_traccar_demo','CONNECT')
 OR has_database_privilege(tracker_id,'sna_fleet_demo','CONNECT')
 OR has_database_privilege(app_id,'sna_fleet_demo','CREATE,TEMPORARY') THEN
  RAISE EXCEPTION 'Unexpected database ownership or privilege';
 END IF;
 IF EXISTS (SELECT FROM pg_namespace n CROSS JOIN LATERAL aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a
   WHERE nspname IN ('public','deploy_meta') AND a.grantee<>nspowner
   AND (nspname<>'public' OR a.grantee<>app_id OR a.privilege_type<>'USAGE' OR a.is_grantable))
 OR (current_setting('sna_demo.reconcile',true) IS DISTINCT FROM 'on'
     AND NOT has_schema_privilege(app_id,'public','USAGE'))
 OR has_schema_privilege(app_id,'public','CREATE')
 OR has_schema_privilege(app_id,'deploy_meta','USAGE,CREATE')
 OR (SELECT nspowner FROM pg_namespace WHERE nspname='deploy_meta')<>owner_id THEN
  RAISE EXCEPTION 'Unexpected schema or metadata access';
 END IF;
 IF EXISTS (SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE nspname IN ('public','deploy_meta') AND relowner<>owner_id)
 OR EXISTS (
  SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  CROSS JOIN LATERAL aclexplode(c.relacl) a
  WHERE nspname IN ('public','deploy_meta') AND a.grantee<>owner_id
  AND (nspname<>'public' OR a.grantee<>app_id OR a.is_grantable OR NOT (
    (relkind='r' AND a.privilege_type IN ('SELECT','INSERT','UPDATE','DELETE')) OR
    (relkind='v' AND a.privilege_type='SELECT') OR
    (relkind='S' AND a.privilege_type IN ('USAGE','SELECT')))))
 OR (current_setting('sna_demo.reconcile',true) IS DISTINCT FROM 'on' AND EXISTS (
  SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE nspname='public' AND (
    (relkind IN ('r','v') AND NOT has_table_privilege(app_id,c.oid,'SELECT')) OR
    (relkind='r' AND NOT (has_table_privilege(app_id,c.oid,'INSERT') AND
      has_table_privilege(app_id,c.oid,'UPDATE') AND has_table_privilege(app_id,c.oid,'DELETE'))) OR
    (relkind='S' AND NOT (has_sequence_privilege(app_id,c.oid,'USAGE') AND
      has_sequence_privilege(app_id,c.oid,'SELECT'))))))
 OR EXISTS (SELECT FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid
  JOIN pg_namespace n ON n.oid=c.relnamespace WHERE nspname IN ('public','deploy_meta') AND a.attacl IS NOT NULL)
 THEN RAISE EXCEPTION 'Unexpected table, column, sequence or ledger ownership/privilege'; END IF;
 IF EXISTS (SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE nspname IN ('public','deploy_meta') AND (proowner<>owner_id OR prosecdef OR
   EXISTS (SELECT FROM aclexplode(coalesce(proacl,acldefault('f',proowner))) a WHERE a.grantee<>owner_id))) THEN
  RAISE EXCEPTION 'Unexpected routine privileges or ownership';
 END IF;
 IF EXISTS (SELECT FROM pg_default_acl d CROSS JOIN LATERAL aclexplode(d.defaclacl) a
   WHERE a.grantee<>owner_id AND
    (d.defaclrole<>owner_id OR d.defaclnamespace<>'public'::regnamespace OR a.grantee<>app_id OR a.is_grantable
      OR NOT ((d.defaclobjtype='r' AND a.privilege_type IN ('SELECT','INSERT','UPDATE','DELETE'))
           OR (d.defaclobjtype='S' AND a.privilege_type IN ('USAGE','SELECT')))))
 OR NOT EXISTS (SELECT FROM pg_default_acl WHERE defaclrole=owner_id AND defaclnamespace=0 AND defaclobjtype='f')
 OR (SELECT count(*) FROM pg_default_acl d CROSS JOIN LATERAL aclexplode(d.defaclacl) a
   WHERE d.defaclrole=owner_id AND d.defaclnamespace='public'::regnamespace AND a.grantee=app_id
   AND ((d.defaclobjtype='r' AND a.privilege_type IN ('SELECT','INSERT','UPDATE','DELETE'))
     OR (d.defaclobjtype='S' AND a.privilege_type IN ('USAGE','SELECT'))))<>6 THEN
  RAISE EXCEPTION 'Unexpected default privilege policy';
 END IF;
END $$;
\connect sna_traccar_demo
DO $$
DECLARE tracker_id oid := 'sna_demo_traccar_db'::regrole;
BEGIN
 IF NOT has_schema_privilege(tracker_id,'public','CREATE')
 OR EXISTS (SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE nspname='public' AND (relowner<>tracker_id OR
   EXISTS (SELECT FROM aclexplode(relacl) a WHERE a.grantee<>tracker_id)))
 OR EXISTS (SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE nspname='public' AND (proowner<>tracker_id OR prosecdef))
 OR EXISTS (SELECT FROM pg_namespace n CROSS JOIN LATERAL aclexplode(n.nspacl) a
  WHERE nspname='public' AND a.grantee NOT IN (nspowner,tracker_id))
 THEN RAISE EXCEPTION 'Unexpected Traccar schema ownership or privileges'; END IF;
END $$;
