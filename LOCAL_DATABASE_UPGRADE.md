# Local database upgrade

Use this procedure after pulling a release that changes the schema. The Windows development instance runs on loopback port 5433 in the office. Verify the target against the backend configuration before any writes. The separate Windows PostgreSQL service may be listening on port 5432.

## Schema preflight

From `backend`, run `npm run db:check`. The same check runs before `npm start` and `npm run dev`. It reads the catalog and exits with a list of missing application columns, indexes or triggers. It applies no migrations. If launching `node src/server.js` directly, run the check first.

## Upgrade an existing database through migration 024

1. Confirm the configured database and role using `SELECT current_database(), current_user, inet_server_addr(), inet_server_port();`. Reconcile any local migration ledger and inspect the actual schema. In the office development instance there was no ledger. Deployment automation's ledger is a separate mechanism.
2. Distinguish a schema through 018 from an already upgraded or inconsistent schema. Confirm `public.reseller_audit.lifecycle_details` exists. Confirm that `public.vehicle_completed_installations` is absent before applying 019 and that `public.vehicles.archived_at`, `public.gps_devices.customer_managed` and `public.gps_provisioning_attempts.customer_nonce` are absent before applying 020. For drift or unexpected partial state, investigate before proceeding. Do not replay applied files. On a consistent schema through 020, confirm both fuel tables are absent before applying 021. If only one exists or an applied migration fails preflight, investigate schema drift before proceeding. On a consistent schema through 021, confirm `public.trip_classifications` and `public.trip_classification_audit` are both absent before applying 022. On a consistent schema through 022, confirm that `public.gps_devices` has none of `verified_max_report_interval_seconds`, `cadence_effective_from` and `cadence_evidence` before applying 023. On a consistent schema through 023, confirm `public.alert_incidents` and `public.alert_incident_audit` are both absent before applying 024.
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
psql -X -h 127.0.0.1 -p 5433 -U sna_fleet_app -d sna_fleet -v ON_ERROR_STOP=1 -f backend/database/023_tracker_cadence_evidence.sql
if ($LASTEXITCODE) { throw 'Migration 023 failed. Review before proceeding.' }
psql -X -h 127.0.0.1 -p 5433 -U sna_fleet_app -d sna_fleet -v ON_ERROR_STOP=1 -f backend/database/024_alert_incidents.sql
if ($LASTEXITCODE) { throw 'Migration 024 failed. Review before proceeding.' }
```

5. Run the catalog preflight again and check that existing vehicle and installation records are preserved. Verify the authenticated vehicle list, capacity and installation history, then open the workspace. Traccar availability is a separate functional check. Keep the backup and a private record containing the applied filenames, hashes and date.
6. If an application rollback is required after new archive or registration activity, follow the combined-release rollback requirements. Retain completed installation and provisioning evidence. [Combined-release evidence](UNIFIED_VEHICLE_WORKSPACE_EVIDENCE.md#final-local-implementation--vehicle-allocation-and-customer-gps)

Migration 021 adds fuel purchase and correction history tables without rewriting existing vehicle records. Apply it before launching the new backend. An application rollback can retain the additive tables. Keep purchases and their audit history together. Dropping the tables after use loses that history. Any database restore needs a separate recovery decision because it can discard writes after the backup. Deployment automation needs explicit ledger and runtime privilege reconciliation for both new tables before a deployment.

Migration 022 adds trip classification and classification audit tables. It rewrites no existing rows and needs no backfill, because unclassified trips have no stored row. Apply it before launching the new backend: report reads join these tables, so an unmigrated database fails the preflight and trip reports. The same additive rollback, history-retention and deployment-privilege notes as 021 apply.

Migration 023 adds three nullable reporting-cadence evidence columns to `gps_devices`: the verified maximum report interval, its effective time and an evidence note. A constraint requires all three or none. Existing devices start with no cadence. It needs no backfill: until an SNA platform administrator records verified evidence, operational utilization treats that device's days as insufficiently observed and withholds the percentage. Do not populate cadence from assumptions or tracker defaults. Apply it before launching the new backend: the device detail and utilization report read these columns, so an unmigrated database fails the preflight. An application rollback can retain the columns. Cadence changes are audited in `gps_device_events`.

Migration 024 adds `alert_incidents` and `alert_incident_audit`. It rewrites no existing alert, state or event rows and needs no backfill: incidents begin with the next forwarded evidence the alert worker processes. A unique partial index allows one open incident per vehicle installation, rule and condition. Apply it before launching the new backend. The alert worker and the incident routes use these tables, so an unmigrated database fails the preflight. An application rollback can retain the tables; recorded alerts, notifications and cooldowns do not depend on them.

## Office application of 021–024 on 19 December 2026

Authorized by the Product Owner for the office development database only. It does not apply to AWS or any other environment.

- Target verified before writes: database `sna_fleet`, role `sna_fleet_app`, 127.0.0.1:5433, PostgreSQL 16.1, server binary `D:\Tools\PostgreSQL\16\bin\postgres.exe`. Schema state: 019 and 020 present; none of the 021, 022, 023 or 024 objects present.
- Backup: `D:\Excluded\CRM\sna-fleet\SNA-Database-Backups\sna_fleet_before_021-024_20261219-050431.backup`, outside the repository.
  - Size and hash: 226,768 bytes, SHA-256 `1ABDEA91874F8696159464B75392226639D6D085C917F12D7BC6B747449A14D3`.
  - Contents: 460 archive entries, 54 of them table data.
  - Integrity was verified by restoring into a scratch PostgreSQL 16 cluster on another port; the eleven key table counts matched the source. The earlier `sna_fleet_before_022_20261219-040755.backup` is also retained.
  - A first attempt at 05:04 stopped at the test-restore step because of a script error (two statements in one `psql -c`). Nothing was applied in that attempt. Its backup, `…-050407.backup`, is also retained.
- Applied once each, in order, with `ON_ERROR_STOP`. First 16 hex characters of each file's SHA-256:
  - 021 `21C61758EE44490D`
  - 022 `0E808BC67721A5CE`
  - 023 `00A90455AD72827E`
  - 024 `A8DEFCA3F7CC91CC`
- Afterwards:
  - `npm run db:check` (catalog preflight) passed.
  - Record counts before and after were identical: alert_events 6, alert_rules 3, alert_state 5, driver_assignments 0, drivers 0, gps_device_events 25, gps_devices 8, tenants 10, users 13, vehicle_completed_installations 0, vehicles 7.
  - A separate backend instance on port 3099 started cleanly, with the alert worker and SMTP disabled.
  - Read-only, authenticated GET requests against that instance returned 200: auth, vehicles, open and resolved incidents, incident attention, alert settings and history, report vehicles, utilization, drivers, trips and fuel vehicles.
  - The backend already running on port 3000 was left untouched.
- Log: `D:/Excluded/CRM/sna-fleet/SNA-Database-Backups/office-migration-021-024-log.txt`, plus `post-migration-api-checks.txt` in the same folder.

**Recovery procedure.**
1. Stop the backend.
2. Restore the backup into a new database, for example `pg_restore -d sna_fleet_restore --no-owner` after `createdb`, and verify it.
3. Only with a separate Product Owner decision, repoint the backend to it or swap database names.

Never restore over the live database in place. A restore discards writes made after 05:04 on 19 December 2026. An application-only rollback can keep the additive 021–024 objects.

## Office incident on 19 December 2026

The running backend was connected to the intended development database. Its schema had the 018 lifecycle field and neither 019 nor 020. Disposable test databases had applied the checked-in migrations during setup. The established local startup command starts the backend and workers and has no migration execution step. Apply the migrations explicitly when updating an existing database. [Register entry](MASTER_PENDING_ITEMS_REGISTER.md#local-database-upgrade)
