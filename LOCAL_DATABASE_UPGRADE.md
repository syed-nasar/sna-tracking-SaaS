# Local database upgrade

Use this procedure after pulling a release that changes the schema. The Windows development instance runs on loopback port 5433 in the office. Verify the target against the backend configuration before any writes. The separate Windows PostgreSQL service may be listening on port 5432.

## Schema preflight

From `backend`, run `npm run db:check`. The same check runs before `npm start` and `npm run dev`. It reads the catalog and exits with a list of missing application columns, indexes or triggers. It applies no migrations. If launching `node src/server.js` directly, run the check first.

## Upgrade an existing database through migration 022

1. Confirm the configured database and role using `SELECT current_database(), current_user, inet_server_addr(), inet_server_port();`. Reconcile any local migration ledger and inspect the actual schema. In the office development instance there was no ledger. Deployment automation's ledger is a separate mechanism.
2. Distinguish a schema through 018 from an already upgraded or inconsistent schema. Confirm `public.reseller_audit.lifecycle_details` exists. Confirm that `public.vehicle_completed_installations` is absent before applying 019 and that `public.vehicles.archived_at`, `public.gps_devices.customer_managed` and `public.gps_provisioning_attempts.customer_nonce` are absent before applying 020. For drift or unexpected partial state, investigate before proceeding. Do not replay applied files. On a consistent schema through 020, confirm both fuel tables are absent before applying 021. If only one exists or an applied migration fails preflight, investigate schema drift before proceeding. On a consistent schema through 021, confirm `public.trip_classifications` and `public.trip_classification_audit` are both absent before applying 022.
3. Back up the verified target with `pg_dump -Fc` using the same host, port, database and applicable role. Put the dump outside the repository in a private directory, retain its SHA-256 and inspect the archive table of contents with `pg_restore --list`. Supply authentication at the prompt or via a protected local mechanism.
4. From the repository root, apply only outstanding checked-in migrations in order, using the office instance arguments below. Use the appropriate local path to the PostgreSQL 16 binaries if they are not on PATH.

```powershell
psql -X -h 127.0.0.1 -p 5433 -U sna_fleet_app -d sna_fleet -v ON_ERROR_STOP=1 -f backend/database/019_vehicle_completed_installations.sql
if ($LASTEXITCODE) { throw 'Migration 019 failed. Review before proceeding.' }
psql -X -h 127.0.0.1 -p 5433 -U sna_fleet_app -d sna_fleet -v ON_ERROR_STOP=1 -f backend/database/020_customer_vehicle_gps.sql
if ($LASTEXITCODE) { throw 'Migration 020 failed. Review before proceeding.' }
psql -X -h 127.0.0.1 -p 5433 -U sna_fleet_app -d sna_fleet -v ON_ERROR_STOP=1 -f backend/database/021_manual_fuel_purchases.sql
if ($LASTEXITCODE) { throw 'Migration 021 failed. Review before proceeding.' }
psql -X -h 127.0.0.1 -p 5433 -U sna_fleet_app -d sna_fleet -v ON_ERROR_STOP=1 -f backend/database/022_trip_classifications.sql
if ($LASTEXITCODE) { throw 'Migration 022 failed. Review before proceeding.' }
```

5. Run the catalog preflight again and check that existing vehicle and installation records are preserved. Verify the authenticated vehicle list, capacity and installation history, then open the workspace. Traccar availability is a separate functional check. Keep the backup and a private record containing the applied filenames, hashes and date.
6. If an application rollback is required after new archive or registration activity, follow the combined-release rollback requirements. Retain completed installation and provisioning evidence. [Combined-release evidence](UNIFIED_VEHICLE_WORKSPACE_EVIDENCE.md#final-local-implementation--vehicle-allocation-and-customer-gps)

Migration 021 adds fuel purchase and correction history tables without rewriting existing vehicle records. Apply it before launching the new backend. An application rollback can retain the additive tables. Keep purchases and their audit history together. Dropping the tables after use loses that history. Any database restore needs a separate recovery decision because it can discard writes after the backup. Deployment automation needs explicit ledger and runtime privilege reconciliation for both new tables before a deployment.

Migration 022 adds trip classification and classification audit tables. It rewrites no existing rows and needs no backfill, because unclassified trips have no stored row. Apply it before launching the new backend: report reads join these tables, so an unmigrated database fails the preflight and trip reports. The same additive rollback, history-retention and deployment-privilege notes as 021 apply.

## Office incident on 19 December 2026

The running backend was connected to the intended development database. Its schema had the 018 lifecycle field and neither 019 nor 020. Disposable test databases had applied the checked-in migrations during setup. The established local startup command starts the backend and workers and has no migration execution step. Apply the migrations explicitly when updating an existing database. [Register entry](MASTER_PENDING_ITEMS_REGISTER.md#local-database-upgrade)
