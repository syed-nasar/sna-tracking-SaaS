# TZ-01 — Asia/Karachi operational timezone

**Application correction prepared locally on 18 December 2026. AWS release and Product Owner acceptance pending.**

## Behavior and scope

The shared formatter defaulted to UTC, several screens formatted instants using the browser, and Reports derived presets and day boundaries from the browser timezone. The central application timezone is now `Asia/Karachi`. The instant formatter serves Platform and Reseller records, activity and installation history, dashboards and tracking, alerts and notifications, invitations, driver assignments, reports and playback. Browsers display the applicable GMT+5 offset without altering the source instant. Date-only or missing values take their existing field workflow or fallback.

Operational filters use inclusive local midnight and exclusive next local midnight. For 18 December 2026 this is `[2026-12-17T19:00:00.000Z, 2026-12-18T19:00:00.000Z)`. Reports already accept UTC instants and an IANA zone, and the same parameters drive playback windows, aggregation and CSV/XLSX/PDF exports. Audit accepts additive `fromInstant` and `until` parameters and still supports legacy UTC date-only filters. Alert history and notifications accept the additive exclusive `until` while retaining the old inclusive `to`.

Billing, subscription and SIM planned-period dates follow their existing UTC calendar contracts. Preserve their literal date and business meaning. UTC timestamps and storage, PostgreSQL/Traccar/AWS timezones, elapsed durations, token/security comparisons, and GPS freshness and installation rules have no migration or configuration change. [Billing dates](backend/database/013_subscriptions_billing_licensing.md), [SIM periods](backend/database/012_sim_connectivity_management.md), [TZ-01 register](MASTER_PENDING_ITEMS_REGISTER.md#ui-and-timezone-follow-through)

## Verification

- The affected unit run used `node --experimental-test-isolation=none --test frontend/test/*.test.js backend/test/vehicle-reports.test.js backend/test/alert-forwarding.test.js backend/test/gps-provisioning.test.js`. 40 passed, zero failed/skipped. Coverage includes the four required instant displays, four host zones, calendar shifts, Karachi report grouping/CSV offset, exports, playback gaps and telemetry boundaries.
- The changed HTTP filters were verified with `step42-auth.integration.test.js` and `platform-operations.integration.test.js` in a new disposable PostgreSQL 16 cluster on loopback port 55486. 7 and 15 TAP results passed respectively, with zero failures/skips. Tests exercised microseconds at end boundaries, preserved legacy audit date-only behavior, and verified role and tenant isolation. The respective Node test durations were 19.76 s and 17.06 s. The cluster was stopped after the run. [Audit test](backend/test/platform-operations.integration.test.js), [tenant test](backend/test/step42-auth.integration.test.js)
- The targeted Chrome run checked non-default browser timezone overrides for UTC, Asia/Karachi, America/New_York and Asia/Dubai using the actual Audit and Reports screens. All four sent the same audit bounds and Reports timezone and rendered identical fixture timestamps. Light and Dark audit screenshots were captured and inspected. [Chrome fixture](backend/test/step42-navigation.browser.test.js)
- Evidence roots are `D:/Excluded/CRM/sna-fleet/tz01-pg-20261218/` and `D:/Excluded/CRM/sna-fleet/tz01-final-20261218/`. Unit, build and browser timings are stored in `timings.txt` under the final UI root. Light/Dark screenshot filenames under `screenshots/` are `audit-light.png` and `audit-dark.png`.
- Initial runs encountered Windows test-process restrictions, insufficient C: storage, an unpadded report midnight, missing ESLint Node global in the test, and Chrome fixture expectations that still asserted UTC or had not applied report filters. Unisolated Node mode, D: fixtures and the corresponding test/code updates addressed those issues. AWS, desktop end-user accounts and live trackers were out of scope for this local run.

- Final execution timings were 2.35 s for units, 10.03 s for the production build, 7.31 s for the browser fixture build, 7.77 s for targeted Chrome, 92.86 s for the broader Chrome navigation run and 41.32 s for frontend ESLint. Both Chrome configurations passed one harness execution apiece. They exercise the same registered suite. The disposable database was stopped and its data directory removed. Logs were retained.

## Changed files

- Planning, register and evidence: `ROADMAP.md`, `MASTER_PENDING_ITEMS_REGISTER.md`, `STEP_43_6_IMPLEMENTATION_PLAN.md`, `TZ_01_TIMEZONE_EVIDENCE.md`.
- Backend: `backend/src/routes/alerts.routes.js`, `backend/src/services/platform-audit.service.js`.
- Backend and browser tests: `backend/test/platform-operations.integration.test.js`, `backend/test/step42-auth.integration.test.js`, `backend/test/step42-navigation.browser.test.js`, `backend/test/vehicle-reports.test.js`.
- Frontend time and formatting: `frontend/src/services/application-time.js`, `frontend/src/components/design-system-format.js`.
- Frontend pages: `frontend/src/pages/AlertsPage.jsx`, `frontend/src/pages/FleetOperationsPage.jsx`, `frontend/src/pages/ResellerWorkspace.jsx`, `frontend/src/pages/VehicleReportsPage.jsx`, `frontend/src/pages/platform/CompanyOnboarding.jsx`, `frontend/src/pages/platform/DeviceInventoryPage.jsx`, `frontend/src/pages/platform/PlatformAudit.jsx`, `frontend/src/pages/platform/platform-operations-data.js`.
- Frontend tests: `frontend/test/application-time.test.js`, `frontend/test/design-system-format.test.js`.

## Subsequent AWS release and owner acceptance

1. After release authorization, commit the reviewed TZ-01 changes. Record the new exact revision, compare it to the AWS deployed baseline and obtain approval to use it. The existing AWS-04 source pin and allowlist still describe the previous release. Update the deployment inputs under the separate deployment authorization before transferring the new revision.
2. Build the Linux application for the same-origin API path, verify the new immutable release, and retain the preceding release and assets for rollback. TZ-01 needs no database migration. Apply the reviewed private/public deployment gates for the actual AWS topology and verify health, existing access controls and the two calendar filter queries.
3. Run one consolidated manual check after deployment with an authorized **Business Tenant Manager** on the existing synthetic Business tenant. The confirmed route is `/login` → Business. The deployed origin, exact verified login email and tenant slug are unavailable in the reviewed local evidence, so this owner check remains blocked on the private account handoff. Use the verified values when available. In the same session, open Live Tracking, then Reports and trip playback. Check an authorized known fix and a report day around Karachi midnight, compare the displayed timestamp with the corresponding exported offset, switch Light/Dark once and confirm the date-only subscription day stays literal if visible to that role. Use existing approved demo data and credentials.
4. Record deployed acceptance only after evidence. Track remaining AWS-05 public readiness and physical ingress as applicable, AWS-06 Brevo under SMTP-DEMO-01 and AWS-07 acceptance. Preserve DEMO-SCOPE-01 and independent physical movement acceptance.
