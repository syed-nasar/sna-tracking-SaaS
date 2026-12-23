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

## Migrations 025–027 (Batch C)

**Status: applied to the office development database on 19 December 2026** under the Product Owner authorization for 025–027 only (record below). Other environments have not been upgraded. Never apply them to AWS from this procedure.

| File | Adds | Rewrites existing rows |
|---|---|---|
| `025_location_sharing.sql` | `tenants.location_sharing_managers` (default false), `location_shares`, `location_share_audit` | No |
| `026_vehicle_commands.sql` | `users.vehicle_command_permission` (default false), `gps_device_immobilizer_compatibility`, `vehicle_commands`, `vehicle_command_events`, index `vehicle_commands_in_progress_idx` | No |
| `027_vehicle_map_icons.sql` | `vehicle_map_icons` | No |

None needs a backfill. Defaults keep manager sharing and manager commands off, and no device has verified immobilizer compatibility, so every command request is rejected until a Platform administrator records evidence.

**Consequence of not applying them** (any other database). The preflight (`npm run db:check`, which runs before `npm start` and `npm run dev`) requires the 025–027 objects, so a fresh start stops and lists them. A nodemon process that is already running reloads without the preflight; existing pages keep working, and only the new sharing, command and icon endpoints fail.

**Procedure, once authorized.**
1. Verify the target as in step 1 above. On a consistent schema through 024, confirm that `public.location_shares`, `public.vehicle_commands` and `public.vehicle_map_icons` are absent.
2. Take and verify a fresh `pg_dump -Fc` backup as in step 3 above.
3. Apply the migrations:

```powershell
psql -X -h 127.0.0.1 -p 5433 -U sna_fleet_app -d sna_fleet -v ON_ERROR_STOP=1 -f backend/database/025_location_sharing.sql
if ($LASTEXITCODE) { throw 'Migration 025 failed. Review before proceeding.' }
psql -X -h 127.0.0.1 -p 5433 -U sna_fleet_app -d sna_fleet -v ON_ERROR_STOP=1 -f backend/database/026_vehicle_commands.sql
if ($LASTEXITCODE) { throw 'Migration 026 failed. Review before proceeding.' }
psql -X -h 127.0.0.1 -p 5433 -U sna_fleet_app -d sna_fleet -v ON_ERROR_STOP=1 -f backend/database/027_vehicle_map_icons.sql
if ($LASTEXITCODE) { throw 'Migration 027 failed. Review before proceeding.' }
```

4. Run `npm run db:check` and compare record counts against the backup.

Keep `VEHICLE_COMMANDS_MODE` unset (disabled) or `simulated`. No other value enables anything, and there is no transmission path. An application-only rollback can retain all three migrations, but dropping them discards sharing and command audit history.

## Migrations 028–038 (Batch C continuation)

**Status: applied to the office development database on 20 December 2026** (see "Office application of 028–035" below). They were first applied and tested on disposable PostgreSQL 16 clusters (upgrade path 024 → 025–035 with preflight before and after). The autonomous directive of 20 December 2026 (§8) authorizes non-destructive application to the office development database through the full procedure below; the outcome is recorded in its own section. Never apply them to AWS from this procedure.

| File | Adds or changes | Rewrites existing rows |
|---|---|---|
| `028_operator_actions.sql` | Platform/Reseller actor columns on `location_shares`, `location_share_audit`, `vehicle_commands`, `vehicle_command_events`, `vehicle_map_icons`; trip-bound share columns (`ends_with_trip`, `trip_stopped_since`, `trip_ended_at`); `tenants.provider_vehicle_commands` (default false); command resolution columns; `vehicle_command_notifications` (delivery fixed to `simulated`); widens `vehicle_command_events.event` to `VARCHAR(24)` | No. Constraints are replaced and revalidated; existing rows keep their tenant-user attribution |
| `029_tracking_subscriptions.sql` | `tracking_subscriptions`, immutable `tracking_subscription_events`, `billing_device_snapshots.tracking_subscription_id` | No |
| `030_customer_sim_details.sql` | `sim_cards.customer_label`, `sim_cards.customer_notes`; `sim_audit_events.tenant_user_id` and `reseller_admin_id`, `platform_admin_id` nullable with one-actor and customer-scope checks | No. Existing audit rows all have a Platform actor and satisfy the new checks |
| `031_reseller_gps_registration.sql` | `gps_provisioning_attempts.reseller_admin_id` and `reseller_actor_version`; the actor check gains a Reseller branch | No. Existing attempts satisfy the replaced check |
| `032_gps_diagnostics.sql` | GPS-TRACE-01: `gps_diagnostic_captures` (bounded to 30 minutes and 500 records, one active capture per tracker, Platform or Reseller actor), `gps_diagnostic_records` (masked trace records, deleted with their capture), append-only `gps_diagnostic_audit` | No. New tables only |
| `033_vehicle_image_catalog.sql` | IMG-CATALOG-01: `vehicle_image_catalog` (source, author, licence and acquisition records; cost fixed at PKR 0; one active illustration per category) and append-only `vehicle_image_catalog_audit`; seeds the ten original SNA category illustrations | No. New tables and ten seeded catalog rows |
| `034_import_batches.sql` | Decision 6: append-only `import_batches` (one per executed vehicle import, keyed per operator for idempotency, with a content fingerprint and a single Platform or Reseller actor) and `import_batch_rows` (the completion report: the vehicle and tracker each row created) | No. New tables only |
| `035_subscription_lifecycle.sql` | Batch C C1/C2: optional `tracking_subscriptions.term_ends_on` (fixed service term; billing stops after it); `tracking_subscription_events` gains `reseller_id`, `reseller_admin_id`, `term_ends_on`, `transition_id`, a one-actor check, and the `renewed` action (`platform_admin_id` becomes nullable); append-only `tracking_subscription_transitions` (one row per executed bulk transition, idempotency key per administrator, fingerprint) | No. Existing events all have a Platform actor and satisfy the new check; no subscription is created |
| `036_vehicle_onboarding.sql` | UVW-13 (C4): `gps_provisioning_attempts.install_vehicle_id` (FK to `vehicles`, `ON DELETE RESTRICT`) and `install_outcome` (`installed`, `vehicle_unavailable`, `vehicle_has_tracker`, `scope_changed`); checks that an install intent belongs to a new-tracker provision attempt (request nonce present, not a correction); unique partial index `gps_one_pending_install_idx` (one pending install intent per vehicle) | No. Existing attempts have no install intent and satisfy the checks |
| `037_import_jobs.sql` | C6: `import_jobs` (one per staged import of customers, SIM cards, GPS devices, associations, drivers, geofences, alert rules, users or tracking subscriptions; one operator; idempotency key per operator; fingerprint), `import_job_rows` (validated values, outcome, created record; succeeded rows are final by trigger) and append-only `import_job_events` | No. New tables only |
| `038_vehicle_icon_categories.sql` | C8: widens the vehicle category checks of `vehicle_map_icons` (category, icon) and `vehicle_image_catalog` (category) from 10 to 20 keys and seeds ten original SNA category illustrations (`original_sna`, PKR 0) for the new keys | No. The three checks are replaced and revalidated; existing rows keep their values |

**Billing transition (029), decision required before office application.** PO Decision 1 bills only explicit active GPS tracking subscriptions. Migration 029 does not create subscriptions for trackers that are installed today. After it is applied, invoices generated for a period bill no trackers for a customer until a Platform administrator activates that customer's subscriptions (Billing → Tracking Subscriptions). Already generated invoices are not changed. Whether to backfill subscriptions for currently installed trackers, and from which start date, is a Product Owner decision. No backfill script is included. Migration 035 adds an owner-controlled transition instead (Billing → Tracking Subscriptions → Transition Installed Trackers): explicit customer, devices, a start date of today or later, a billing-impact preview and a confirmed, idempotent, all-or-nothing execution. Applying 029 and 035 creates no subscription and changes no invoice.

**Consequence of not applying them.** The office backend runs from this working tree under nodemon, so the current code is already live there.
- With the office database at 027, endpoints that use 028–035 objects return HTTP 500:
  - Platform/Reseller vehicle actions;
  - trip-bound sharing;
  - provider command consent, resolution and notifications;
  - tracking subscriptions and invoice generation;
  - customer SIM details;
  - Reseller GPS registration;
  - GPS diagnostic captures;
  - the Platform vehicle image catalog;
  - vehicle import.
- Pages that do not use them keep working.
- A fresh start (`npm start` or `npm run dev`) runs the preflight. The preflight now requires the 028–035 objects, so the backend stops and lists them until the migrations are applied.

**Procedure, once authorized.**
1. Verify the target as in step 1 above. Confirm the 025–027 objects exist and `public.tracking_subscriptions` is absent.
2. Take and verify a fresh `pg_dump -Fc` backup as in step 3 above.
3. Apply the migrations in order:

```powershell
foreach ($m in '028_operator_actions','029_tracking_subscriptions','030_customer_sim_details','031_reseller_gps_registration','032_gps_diagnostics','033_vehicle_image_catalog','034_import_batches','035_subscription_lifecycle') {
  psql -X -h 127.0.0.1 -p 5433 -U sna_fleet_app -d sna_fleet -v ON_ERROR_STOP=1 -f "backend/database/$m.sql"
  if ($LASTEXITCODE) { throw "Migration $m failed. Review before proceeding." }
}
```

4. Run `npm run db:check` and compare record counts against the backup.
5. Apply the Product Owner's billing-transition decision before the next invoice generation.

An application-only rollback can retain all eight migrations. Dropping them discards operator attribution, subscription history, SIM customer details, the diagnostic audit trail, the image catalog with its audit, and import records.

## Office application of 028–035 on 20 December 2026

Authorized by the autonomous directive of 20 December 2026 (§8) for non-destructive migrations on the office development database only. AWS was not contacted.

- **Target verified before any write:** database `sna_fleet`, role `sna_fleet_app`, 127.0.0.1:5433, PostgreSQL 16.1, size 12 MB. The 025–027 objects were present; `tracking_subscriptions` and the other 028–035 objects were absent.
- **Backup:** `D:\Excluded\CRM\sna-fleet\SNA-Database-Backups\sna_fleet_before_028-035_20261220-215506.backup`, kept outside the repository.
  - 276,631 bytes, SHA-256 `A4B80D74A53338B5F21A90587020AFA1D07A2E998A4B2EDCCA7E5357116854C2`.
  - 563 archive entries, 66 of them table data.
- **Restore verification:** restored into a scratch PostgreSQL 16 cluster on port 55497. All 66 tables matched the office counts (0 differences).
- **Rehearsal on the restored copy:** 028–035 applied in order with `ON_ERROR_STOP`. Row counts in all 66 existing tables were unchanged, and the preflight passed. The scratch cluster was then stopped and deleted.
- **Financial side effects:** none. The office data has no billing invoices, invoice lines or billing events (0/0/0) before or after. No tracking subscription was created, activated or backfilled.
- **Applied once each, in order, with `ON_ERROR_STOP`.** First 16 hex characters of each SHA-256:

| Migration | SHA-256 prefix |
|---|---|
| 028_operator_actions | `21ABA26D6CE370D5` |
| 029_tracking_subscriptions | `A7A69B76A12810FB` |
| 030_customer_sim_details | `1123992BF3616758` |
| 031_reseller_gps_registration | `D6F501E406C23BD5` |
| 032_gps_diagnostics | `8FA18ECEEC0ADEF1` |
| 033_vehicle_image_catalog | `3C29AE5CB42BE242` |
| 034_import_batches | `5844BB2327C413BD` |
| 035_subscription_lifecycle | `FFDFEAFC03811A95` |

- **After applying:**
  - Row counts in all 66 existing tables were unchanged.
  - The new tables are empty, except for the 10 seeded category illustrations in `vehicle_image_catalog`.
  - `npm run db:check` (the preflight) passes.
- **Backend:** the office backend (port 3000, nodemon, not started by this work) was not restarted.
  - `/api/health` returns 200.
  - The new protected routes return 401 without a session.
  - Read-only service calls against the office database succeed: tracking subscriptions, transitions, the active image catalog (10 entries) and import batches.
  - Authenticated UI checks on the office instance need the owner's own login.
- **Evidence:** `D:\Excluded\CRM\sna-fleet\Development-Workspace\verification-evidence\office-rehearsal-20261220-220545.txt` and `office-apply-20261220-220643.txt`.
- **Rollback:** restore the backup above into a fresh database after stopping the backend. Do not drop objects by hand.
## Office application of 025–027 on 19 December 2026

Authorized by the Product Owner for the office development database only. Further persistent migrations need separate authorization.

- Target verified before writes: database `sna_fleet`, role `sna_fleet_app`, 127.0.0.1:5433, PostgreSQL 16.1, server binary `D:\Tools\PostgreSQL\16\bin\postgres.exe`. All 019–024 objects were present and none of the 025–027 objects.
- Safety review: each file is a single transaction. The only changes to existing tables are `tenants.location_sharing_managers` and `users.vehicle_command_permission`, both `BOOLEAN NOT NULL DEFAULT false` (a constant default, so no table rewrite). No updates or deletes.
- Backup: `D:\Excluded\CRM\sna-fleet\SNA-Database-Backups\sna_fleet_before_025-027_20261219-154756.backup`, outside the repository.
  - Size and hash: 246,615 bytes, SHA-256 `4DC96D19BB961531E2543A2A9921D0947180263C60D9B9648014CB4926DA545E`.
  - Contents: 500 archive entries, 60 of them table data.
  - Verified by restoring into a scratch cluster on port 55497; all 17 counted tables matched. The scratch cluster was then stopped and deleted.
- Applied once each, in order, with `ON_ERROR_STOP`. First 16 hex characters of each SHA-256:
  - 025 `5A28179F52988AA3`
  - 026 `433A76681E79C81F`
  - 027 `A27D3734C29B342F`
- Afterwards:
  - The preflight passed.
  - Counts before and after were identical: alert_events 6, alert_incidents 0, alert_rules 3, alert_state 5, billing_invoices 0, billing_subscriptions 0, driver_assignments 0, drivers 0, fuel_purchases 0, gps_device_events 25, gps_devices 8, sim_cards 0, tenants 10, trip_classifications 0, users 13, vehicle_completed_installations 0, vehicles 7.
  - Controlled restart: the running nodemon reloaded the backend after `server.js` was touched; the new child process started at 15:48. Health returned 200.
  - Read-only authenticated checks on port 3000 returned 200 for the existing endpoints and for connectivity, map icons, sharing policy, manager permissions, vehicle shares and vehicle commands. Daily summary and fuel returned 400 because they require a date parameter, the same as the 021–024 baseline.
- Logs: `office-migration-025-027-log.txt` and `post-migration-025-027-api-checks.txt` in the backup folder.
- Recovery: as for 021–024 below. A restore discards writes made after 15:47 on 19 December 2026.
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

## Office application of 036 on 20 December 2026

Same procedure as 028–035. Evidence: `Development-Workspace\verification-evidence\office-rehearsal-036-20261220-223439.txt` and `office-apply-036-20261220-223439.txt`.

| Step | Result |
|---|---|
| Backup | `sna_fleet_before_036_20261220-223439.backup`, 353,695 bytes, SHA-256 `219A7652…B9458D`, 707 entries, 77 table-data entries |
| Restore verification (scratch cluster, port 55497) | 77 tables, 0 count differences |
| Rehearsal | 036 applied; 0 existing tables changed; billing 0/0/0, 0 subscriptions; preflight passes; scratch cluster removed |
| Identity check | `127.0.0.1:5433/sna_fleet`, 036 objects absent before |
| Application | 036 applied; 77 tables, 0 row-count changes; both columns and `gps_one_pending_install_idx` present; preflight passes |
| Running backend | Health 200; `GET /api/vehicles/onboarding/options` returns 401 without a session. The backend was not restarted by this procedure |

Rollback: restore the backup above. Never apply this procedure to AWS.

## Office application of 037 on 20 December 2026

Same procedure. Evidence: `Development-Workspace\verification-evidence\office-rehearsal-037-20261220-233056.txt` and `office-apply-037-20261220-233056.txt`.

| Step | Result |
|---|---|
| Backup | `sna_fleet_before_037_20261220-233056.backup`, 355,446 bytes, SHA-256 `3D491170…D9CA60A`, 709 entries, 77 table-data entries |
| Restore verification | 77 tables, 0 count differences |
| Rehearsal | 037 applied; 0 existing tables changed; 3 new empty tables; billing 0/0/0; preflight passes; scratch cluster removed |
| Identity check | `127.0.0.1:5433/sna_fleet`, `import_jobs` absent before |
| Application | 037 applied; 77 existing tables unchanged; `import_jobs`, `import_job_rows`, `import_job_events` created empty; preflight passes |
| Running backend | Health 200; `GET /api/platform/imports/jobs` returns 401 without a session |

Rollback: restore the backup above. Never apply this procedure to AWS.

## Office application of 038 on 20 December 2026

Same procedure. Evidence: `Development-Workspace\verification-evidence\office-rehearsal-038-20261220-235523.txt` and `office-apply-038-20261220-235523.txt`.

| Step | Result |
|---|---|
| Backup | `sna_fleet_before_038_20261220-235523.backup`, 371,707 bytes, SHA-256 `BD61E3A1…AF514C844`, 742 entries, 80 table-data entries |
| Restore verification | 80 tables, 0 count differences |
| Rehearsal | 038 applied; the only change is `vehicle_image_catalog` 10 → 20 rows (the seeded category illustrations); billing 0/0/0; preflight passes; scratch cluster removed |
| Identity check | `127.0.0.1:5433/sna_fleet`, 80 tables, `vehicle_map_icons_category_check` without `tractor_trailer` before |
| Application | A first attempt with `psql -1` stopped on the file's own `BEGIN` and rolled back, with no change (re-checked). The file was then applied as written: both checks include the 20 keys, 20 catalog illustrations, 80 tables, 0 invoices, preflight passes |
| Running backend | Health 200; `GET /api/platform/image-catalog` returns 401 without a session |

Rollback: restore the backup above. Never apply this procedure to AWS.

## Migration 039 (WEB-CLOSURE-01, WC-09)

`039_history_summaries.sql` is additive: it creates `vehicle_history_summaries` (trip and stop summaries kept for 12 months, unique per tenant and verified report id) and `history_retention_runs` (retention audit). No existing table, column or row changes.

1. Verify the target as in step 1 above. On a consistent schema through 038, confirm `public.vehicle_history_summaries` and `public.history_retention_runs` are absent.
2. Take and verify a fresh `pg_dump -Fc` backup as in step 3 above, and rehearse on a restored copy.
3. Apply the file as written. It has its own `BEGIN` and `COMMIT`, so do not add `-1`:

```powershell
psql -h 127.0.0.1 -p 5433 -U <role> -d sna_fleet -X -v ON_ERROR_STOP=1 -f backend/database/039_history_summaries.sql
```

4. Run `npm run db:check`.
5. Retention stays a dry run unless `HISTORY_RETENTION_ENFORCEMENT=enabled` is set. Do not enable it without an owner decision.

Rollback: restore the backup. Dropping the two new tables is possible only after confirming nothing depends on the stored summaries.

## Office application of 039 on 21 December 2026

Evidence: `Development-Workspace\verification-evidence\office-rehearsal-039-20261221-160252.txt` and `office-apply-039-20261221-160252.txt`.

| Step | Result |
|---|---|
| Backup | `sna_fleet_before_039_20261221-160252.backup`, 373,015 bytes, SHA-256 `1153DDB1…D69ADD7C`, 742 entries, 80 table-data entries |
| Restore verification | 80 tables, 0 count differences |
| Rehearsal | 039 applied; pre-existing tables changed 0; new tables `history_retention_runs` and `vehicle_history_summaries`; billing 0/0/0; preflight passes; scratch cluster removed |
| Identity check | `127.0.0.1:5433/sna_fleet`, 80 tables, summaries table absent |
| Application | Exit 0; 82 tables, 0 summaries, 0 runs, 0 invoices; preflight passes |
| Running backend | Health 200; `GET /api/platform/ops/retention` returns 401 without a session |

The first rehearsal invocation did not write its backup file and stopped before restoring; nothing was applied. The backup was then taken directly and the rehearsal rerun against it.

Rollback: restore the backup above. Never apply this procedure to AWS.

## Migration 040 (WEB-CLOSURE-01, WC-10)

`040_prepaid_entitlements.sql` is additive. It adds nullable `prepaid_until` and `prepaid_reference` columns to `tracking_subscriptions` and `tracking_subscription_transitions`, and `prepaid_until` to `tracking_subscription_events`. A CHECK constraint requires both values or neither, and coverage that ends on or after the service start. It creates no subscription, changes no invoice and leaves existing rows NULL. With NULL, billing is exactly as before.

1. Verify the target as in step 1 above. On a consistent schema through 039, confirm that `tracking_subscriptions.prepaid_until` is absent.
2. Take and verify a fresh `pg_dump -Fc` backup as in step 3 above, and rehearse on a restored copy.
3. Apply the file as written. It has its own `BEGIN` and `COMMIT`, so do not add `-1`.
4. Run `npm run db:check`.

Rollback: restore the backup. The columns can be dropped only if no prepaid entitlement has been recorded.

## Office application of 040 on 21 December 2026

Evidence: `Development-Workspace\verification-evidence\office-rehearsal-040-20261221-162335.txt` and `office-apply-040-20261221-162335.txt`.

| Step | Result |
|---|---|
| Identity check | `sna_fleet:5433`, 82 tables, 039 present, prepaid column absent, 0 tracking subscriptions |
| Backup | `sna_fleet_before_040_20261221-162335.backup`, 385,871 bytes, SHA-256 `F53E897A…1FE8C32D`, 764 entries, 82 table-data entries |
| Restore verification | 82 tables, 0 count differences |
| Rehearsal | 040 applied; pre-existing tables changed 0; billing 0/0/0; preflight passes; scratch cluster removed |
| Application | Exit 0; 82 tables; 5 new columns; 0 subscriptions; 0 invoices; preflight passes |
| Running backend | Health 200; `GET /api/platform/imports/jobs/rollout` returns 401 without a session |

Never apply this procedure to AWS.

## Migration 041 (Step 43.6 D-22, MIG-03 tracked redirection)

**Status: prepared and tested on disposable PostgreSQL only.** It is not applied to the office database or to any other environment. Applying it to the office database needs separate owner authorization.

`041_gps_redirection_operations.sql` is additive. It adds:

| Object | Purpose |
|---|---|
| `gps_redirection_operations` | One row for each manual redirection of a tracker: direction, destination host and port, status, revision, request key, requester, baseline provider contact, when the change was applied, the receiving provider's confirmation (outbound) and the last evidence |
| `gps_redirection_events` | The history of each operation: started, change applied, checked, confirmed, failed, cancelled, with the actor |
| `gps_redirection_open_idx` | A unique partial index: at most one open (`pending` or `attempted`) operation per device |
| `gps_redirection_guard()` and two triggers | Rows cannot be deleted, events cannot change, and a finished operation is frozen. Updates must advance `revision` by one and cannot change the device, destination, requester or request key |

The only method is `manual`: SNA sends no command or SMS. An inbound operation is confirmed only by a valid GPS fix received after the change. An outbound operation is confirmed only when SNA stopped receiving the tracker *and* the receiving provider's confirmation is recorded. A table CHECK enforces the outbound rule as well.

It changes no existing table, and there is no backfill.

**Consequence of not applying it.** The application keeps working:
- the tracked-operation endpoints return 503, naming migration 041;
- the Redirection Assistance panel shows that notice;
- plans and connection checks work as before;
- decommissioning skips the open-redirection blocker;
- `npm run db:check` prints a non-fatal advisory.

This is deliberate: the office backend must keep starting until the owner authorizes 041.

**Procedure, once authorized.**
1. Verify the target as in step 1 above. On a consistent schema through 040, confirm that `gps_redirection_operations` and `gps_redirection_events` are absent.
2. Take and verify a fresh `pg_dump -Fc` backup as in step 3 above, and rehearse on a restored copy (WC-D06).
3. Apply the file as written. It has its own `BEGIN` and `COMMIT`, so do not add `-1`.
4. Run `npm run db:check`. The 041 advisory must be gone.
5. A running backend detects the tables on the next request. A restart is not required.

**Rollback.**
- **Before any operation is recorded:** `DROP TABLE gps_redirection_events, gps_redirection_operations; DROP FUNCTION gps_redirection_guard();`. The application returns to the 503 behaviour.
- **After operations are recorded:** the rows are audit records. Export them first, for example with `\copy (SELECT ...) TO ...` for both tables, or keep the tables. Dropping them loses the redirection history, while the `platform_audit_logs` and `reseller_audit` entries remain.
- **Restoring the backup** also discards later writes in other tables, so it needs a separate recovery decision.

**Disposable evidence.** The `mig` suite in `backend/test/run-disposable-integration.ps1` (subtest "D-22 tracked redirection"). It covers:
- lifecycle, stale revisions, the request key, including a concurrent retry;
- one open operation per device, and concurrent checks;
- unknown, awaiting and confirmed evidence;
- the outbound provider-confirmation rule;
- cross-reseller isolation and customer refusal;
- cancel and fail;
- the decommissioning blocker;
- audit records and the immutability triggers.

## Migration 042 (Step 43.6 D-24, DEF-436-01)

**Status: prepared and tested on disposable PostgreSQL only.** It is not applied to the office database or to any other environment. Applying it to the office database needs separate owner authorization.

**Apply migration 043 with it.** 042's helper function fails for an application role that cannot execute it (DEF-436-02); see migration 043 below.

`042_billing_karachi_day.sql` makes billing "today" the Asia/Karachi calendar day, as WC-D01 requires. Migration 013 compared two rules against the UTC date. Between 00:00 and 05:00 PKT, the UTC date is still the previous day, so:
- a payment dated the Karachi day was rejected; the API returned 409;
- an invoice due on the previous Karachi day was not yet shown as overdue.

What it changes:

| Object | Change |
|---|---|
| `billing_business_date(timestamptz)` | New. Returns the Karachi date of an instant, whatever the session TimeZone |
| `billing_guard_payment_insert()` | Body replaced. The future-date check uses `billing_business_date(now())` |
| `billing_invoice_balances` view | Replaced with the same columns. The overdue status uses `billing_business_date(now())` |

It changes no tables, columns or rows and needs no backfill. Stored dates are not reinterpreted. Statuses are computed by the view, so the overdue status is correct as soon as the migration is applied. Applying it twice changes nothing.

**Consequence of not applying it.** The application keeps working. The defect remains in those five hours. `npm run db:check` prints a non-fatal advisory naming migration 042.

**Procedure, once authorized.**
1. Verify the target as in step 1 above. On a consistent schema through 040 (or 041), confirm `billing_business_date(timestamptz)` is absent.
2. Take and verify a fresh `pg_dump -Fc` backup as in step 3 above.
3. Apply the file as written. It has its own `BEGIN` and `COMMIT`, so do not add `-1`.
4. Run `npm run db:check`. The 042 advisory must be gone.

**Rollback.** Restoring the backup is not necessary, because no data changes. Re-run the two migration 013 definitions of `billing_guard_payment_insert()` and `billing_invoice_balances` with `CREATE OR REPLACE`. They are at lines 185–198 and 273–285 of `013_subscriptions_billing_licensing.sql`. Then optionally run `DROP FUNCTION billing_business_date(timestamptz)`; drop it only after both definitions are restored, because they depend on it. Rolling back brings DEF-436-01 back.

**Disposable evidence.** Suite `billing` in `backend/test/run-disposable-integration.ps1` (`step436-billing-day.integration.test.js`). It:
- applies migrations through 041;
- shows the defect when the clock is inside the window;
- applies 042 twice;
- checks the 19:00 UTC boundary under five session time zones;
- checks same-day payment, future-date rejection, overdue, paid and no overpayment.

Run on 23 December 2026 at 03:15 PKT, inside the window: 6/6. The step43 payment tests, which had failed 18/21 in the same window, passed 21/21.

## Migration 043 (Step 43.6 D-24 correction, DEF-436-02)

**Status: prepared and tested on disposable PostgreSQL only.** It is not applied to the office database, AWS or any other environment. Applying it anywhere other than a disposable database needs separate owner authorization.

**Defect DEF-436-02.** Migration 042 added `billing_business_date()` and called it from the payment guard trigger and the `billing_invoice_balances` view. PostgreSQL checks EXECUTE on a function called from a view, or from inside a trigger function, against the user running the query. If the application role cannot execute that function, invoice listing, billing reports and payment recording fail with `permission denied for function billing_business_date` (SQLSTATE 42501). The AWS demo database is set up exactly that way: `database-bootstrap.sql` revokes EXECUTE on new functions from PUBLIC, and `database-verify.sql` rejects any grant on a routine. A database whose functions keep the PostgreSQL default EXECUTE grant to PUBLIC is not affected. A `SELECT count(*)` probe does not show the defect, because it never evaluates the status column.

042 is already in the pushed history, and this guide tells developers to apply it, so 042 is left unchanged. 043 corrects it.

What 043 changes:

| Object | Change |
|---|---|
| `billing_guard_payment_insert()` | Body replaced. The future-date check uses `(now() AT TIME ZONE 'Asia/Karachi')::date` inline |
| `billing_invoice_balances` view | Replaced with the same columns and grants. The overdue status uses the same inline expression |
| `billing_business_date(timestamptz)` | Dropped (`IF EXISTS`), after the view stops depending on it |

The behaviour is identical to 042, and it uses built-in functions only. It changes no tables, columns or rows. It applies after 042, and also directly on a schema without 042, with the same result. Applying it twice changes nothing.

**Consequence of not applying it.** On a database where the application role can execute `billing_business_date()`, nothing changes. Where it cannot, billing is unusable while 042 is applied. `npm run db:check` prints a non-fatal advisory naming migration 043 whenever `billing_business_date()` exists. A separate advisory names 042 and 043 when billing still uses the UTC day.

**Procedure, once authorized.**
1. Verify the target as in step 1 above.
2. Take and verify a fresh `pg_dump -Fc` backup as in step 3 above.
3. Apply the file as written. It has its own `BEGIN` and `COMMIT`, so do not add `-1`.
4. Run `npm run db:check`. Neither billing advisory may remain.

**Rollback.** No data changes, so restoring the backup is not necessary. To return to the 042 state, re-run 042 (it recreates the function first). To return to the UTC behaviour of 013, use the migration 042 rollback above; there is then no function to drop.

**Disposable evidence.** Suite `billing` (`step436-billing-day.integration.test.js`). It now also:
- creates an application role like AWS's `sna_demo_app` (table privileges, SELECT only on the view, no EXECUTE on public functions);
- shows that after 042 alone, that role gets 42501 both reading invoice status and recording a payment;
- applies 043 twice, and checks that the helper is gone, the inline expression is in both definitions, the view has the same columns and only built-in function dependencies, and the role can read but not write it;
- checks the inline expression at the 19:00 UTC boundary under five session time zones;
- runs same-day payment, future-date rejection, overdue, paid, overpayment and before-issue checks as that role;
- checks that billing records written before 042 and 043 (invoices, lines, payments and a reversal) are byte-identical afterwards.

Run on 23 December 2026 at 05:59 PKT, outside the window: 9 subtests passed; the inside-window check was skipped. The earlier inside-window run of 042 is described above.
