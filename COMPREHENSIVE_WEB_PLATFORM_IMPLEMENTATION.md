# Comprehensive remaining web platform implementation

## Published checkpoint

The Product Owner approved checkpoint one. Commit a59e3507af036f6d24f8c9f9bf56372c7266df6e was pushed to origin/main and the actual remote hash matched. The Product Owner then approved the 11-file daily operations and forwarding checkpoint. Commit 128674dbe8e314db18f91bff07a807662089a98d was pushed to origin/main. An independent remote query returned the same hash as local main. The next approved 11-file capacity and recorded-alert ordering checkpoint was pushed as fe7bd800beb2b0f54451cf5a9039dc607a04e214. Local main and the actual remote main were independently verified at that commit. The Product Owner approved the four-file fleet reporting verification checkpoint, published as c711a9fa895399209df1bdb6d3c74bac86a7ca19. The actual GitHub main ref matched local main after publication. The approved four-file Driver Assignment History checkpoint was published as dece3c5c51a4b58fb47302d8517564ad6b50ac2b. Actual origin/main matched local main. The five-file operational foundation was approved and published as 7ef436e6dfb9ed51b6b421430b59d07877b5c98b. Actual GitHub main matched local HEAD. The nine-file Driver Activity checkpoint was published as 8f904f6555c7b3feb846dae987303318ee8de134. GitHub main independently matched local HEAD. The approved twelve-file Manual Fuel Purchases checkpoint was published as c326832108e63641d67d1aed71fab1abfd9f2f2d; a later `git ls-remote` confirmed GitHub main at that hash. Batch B remains active locally.

## Baseline and continuation

- Branch main at 98b749d130d69d662090b60c23dda1330d0924f9, matching the local origin/main reference at kickoff. The tracked tree and index started clean.
- Initial register contained 162 unique references. The five original AWS entries stayed untracked and the original RAR stayed ignored. No AWS resources or development data are part of this initiative.
- This document records execution and traceability. Requirement descriptions, priority and acceptance criteria remain authoritative in the [Master Pending Items Register](MASTER_PENDING_ITEMS_REGISTER.md). The [roadmap](ROADMAP.md) and [approved Step 43.6 plan](STEP_43_6_IMPLEMENTATION_PLAN.md) retain historical workstream identities and decisions.
- The newly authorized web initiative begins with Batch A. Other batches retain their dependency and policy gates. Native apps, AutoTel discovery, live infrastructure work, physical tracker configuration, paid services and explicit deferrals remain excluded.

## Batch sequence and gates

| Batch | Focus | Gate and reuse |
|---|---|---|
| A | Trusted data, capacity and requirements | Reuse UVW and TZ-01 verification, reports, current installation timestamps and role scope. Treat unknown signals separately. Do not reconstruct untrusted intervals. |
| B | Operational intelligence | Reuse maps, alerts, drivers and reports. Real telemetry hardware claims require representative traces. Agree utilization, fuel and driver attribution rules before producing such metrics. |
| C | Convenience and commercial operations | Preserve current invoices and existing provider allocation. Charging basis and conversion policies need owner decisions. Confirm import scope and device/provider cooperation. Sharing needs permissions, privacy and expiry decisions. |
| D | UI and platform | Preserve accepted UI and deferred design. Reuse shared components. Catalog requires licensed sample assets and search needs approved role visibility. |
| E | Security, reliability and performance | Protect tenant scope and image ownership. Establish trusted proxy hops, direct-access behavior and test evidence before deployment. Measure representative performance before significant changes. |
| F | Local deployment and recovery | Work from the sanitized bundle. AWS-DEP-05/06 retain their reuse blockers. Email sender/domain, actual on-host execution, tracker ingress and cloud resources require separate authorization. |
| G | Consolidated verification | Reuse valid scoped evidence. Verify new affected paths with isolated fixtures and prepare owner acceptance only for completed workflows. Physical tracker and external email acceptance stay separate. |

## Checkpoint on 19 December 2026

Batch A's initial trusted-telemetry slice, two independent Batch B tracking controls and the Batch D/E image ownership slice are locally verified. The full web initiative remains open. No migration, schema-preflight change, application deployment or provider command was part of this checkpoint.

### Implemented and credited

- Batch A, related to AWS-DEP-12/16, Step 44 and FLT-20. Bulk and single live position reads only accept valid positions tied to the current tenant-scoped vehicle and a known installation. GPS fix and provider receipt must both be after installation and within current time. Known invalid coordinates and malformed times are filtered before a response is selected. Later receipt of an older fix does not replace a newer valid fix in the provider response. The client checks the installation timestamp across the separate vehicle and position reads. Vehicle report parsing reuses the provider time and coordinate guards. Existing fixture tests still cover authorized completed installation windows and Karachi boundaries. Physical validation of forwarded packets remains separate.
- Batch A capacity. Credit the implemented UVW-05/07 model and [workspace evidence](UNIFIED_VEHICLE_WORKSPACE_EVIDENCE.md). This slice changed neither billing nor capacity. The final isolated HTTP run also exercised existing vehicle creation, GPS registration/correction and history behavior.
- Batch B, FLT-20/23/27/29. Tracking details distinguish ignition On, Off, Unknown, Unavailable and Last known only, and label device time, last fix, server receipt and communication time separately. The Business roster accepts an inclusive speed range in km/h and optional fastest-first sorting. A zero reading remains numeric. Stale, offline, degraded or missing readings do not match speed ranges and sort after fresh readings. Ties preserve roster order. Roster filtering does not remove map markers. Credit the existing contextual playback shortcut for FLT-23.
- Batch D/E, Step 33.9.8. General vehicle writes reject image URLs and image types. Metadata edits no longer write image fields. Upload and removal use their existing tenant-scoped routes and a conditional image update to prevent competing uploads/removals from overwriting each other. Ambiguous legacy cross-tenant image references cannot be read while shared files are not removed until their last reference disappears. The existing extension, signature and request-size rules remain. This slice does not certify ownership of old unshared references or add a vehicle catalog.

### Shared operational definitions

- Connectivity describes the provider's status after an eligible post-installation communication timestamp. Missing or unreliable communication is unknown. Last Updated is provider communication; Last GPS Fix is the validated fix timestamp. Device time is not used in place of fix time. Browser refresh time is a separate application timestamp.
- Valid live positions require a provider validity flag and coordinates in range. A valid reported zero is preserved. No blanket zero-coordinate rejection is applied without a confirmed device or protocol sentinel. Existing freshness for UI motion and speed is 120 seconds. Motion, speed and ignition are separate. Speed is converted from knots to km/h consistently with the existing UI.
- Reports use verified installation windows, normalized GPS distance and Karachi calendar days. Hardware odometer, signal, battery and fuel remain unverified as operational inputs. An approved utilization denominator, driver attribution, alert policy and fuel measurement model are prerequisites for new aggregates and comparisons.

### Verification and artifacts

| Check | Result |
|---|---|
| `node --experimental-test-isolation=none --test backend/test/vehicle-telemetry.test.js backend/test/vehicle-reports.test.js frontend/test/live-tracking-data.test.js frontend/test/vehicle-workspace-trail.test.js frontend/test/application-time.test.js` | 22 passed, zero failed or skipped in 0.53 s. |
| `node --experimental-test-isolation=none --test backend/test/step42-auth.integration.test.js` with disposable PostgreSQL 16, `STEP42_INTEGRATION=1` | Final run 8 passing TAP results, zero failed or skipped in 10.78 s. Covered read scope, provider outage, authorized latest fix, scoped playback, image metadata rejection, ambiguous legacy association and safe removal. PostgreSQL fixture was stopped. |
| `node --experimental-test-isolation=none --test backend/test/step42-navigation.browser.test.js` with `SNA_UVW` and same-origin Vite fixture build | One focused Chrome harness passed in 4.55 s, zero failed or skipped. Business and Personal workspace paths, Karachi reports and history, filter behavior, map marker retention, Light and Dark, and widths of 1440, 768, 390 and 360 CSS pixels. Broader six-role verification remains outstanding. |
| Production build, frontend ESLint, changed JavaScript syntax and Git whitespace checks | Passed. Frontend ESLint took 14.19 s. |

Evidence locations are `D:/Excluded/CRM/sna-fleet/web-batch-a-20261219/` for HTTP and PostgreSQL logs and `D:/Excluded/CRM/sna-fleet/web-batch-a-browser-20261219/` for Chrome. Screenshots include `workspace-light.png`, `workspace-dark.png`, `workspace-mobile-light.png` and `workspace-mobile-dark.png`. The desktop Light and mobile Dark renderings were inspected. This verification used simulated position data. No installed office Traccar instance or physical tracker was tested.

### Exact resume point

1. Keep the current unstaged work on main at 98b749d130d69d662090b60c23dda1330d0924f9. Review the checkpoint diff and its focused tests before adding features. A separate owner-approved commit boundary for this slice would keep later billing, sharing and deployment work independently reviewable.
2. Resume Batch B at FLT-01/06/07 and FLT-13/26/28. Reuse authoritative reports and alerts after agreeing daily reporting coverage, alert counting and threshold precedence. Verify fixture-backed dashboard summaries before joining driver or fuel projections. Keep hardware-specific fields and measured fuel behind authorized protocol evidence.
3. Continue approved independent slices with resolved scope. MIG-01–07 still need the approved software subset and provider/hardware gates reconciled. UVW-10 needs a decision on allocated versus utilized billing quantity and archived vehicle timing. Sharing requires permitted actors, minimum disclosure, expiry and revocation scope. Catalog needs asset licenses and search needs approved domains. AWS-PUB-03 needs a reviewed proxy trust boundary and direct-access tests. AWS-DEP-05/06 remain open pending actual failure evidence.
4. Refresh the checkpoint log after each coherent slice. Do not proceed to consolidated acceptance until the remaining relevant batch work and evidence are in place. Actual provider behavior, authorized tracker examples, email delivery, native handsets and broader accessibility remain separate.


### Checkpoint changed-file inventory

- `backend/src/repositories/vehicle.repository.js`
- `backend/src/routes/vehicle.routes.js`
- `backend/src/routes/vehicle-image.routes.js`
- `backend/src/services/vehicle-reports.js`
- `backend/src/services/vehicle-telemetry.js`
- `backend/test/step42-auth.integration.test.js`
- `backend/test/step42-navigation.browser.test.js`
- `backend/test/vehicle-telemetry.test.js`
- `COMPREHENSIVE_WEB_PLATFORM_IMPLEMENTATION.md`
- `frontend/src/pages/live-tracking-data.js`
- `frontend/src/pages/LiveTrackingPage.jsx`
- `frontend/test/live-tracking-data.test.js`
- `MASTER_PENDING_ITEMS_REGISTER.md`
- `ROADMAP.md`
- `STEP_43_6_IMPLEMENTATION_PLAN.md`

## Batch B checkpoint – daily operations and forwarding

The published base is a59e3507af036f6d24f8c9f9bf56372c7266df6e. This follow-on is locally verified and published in 128674dbe8e314db18f91bff07a807662089a98d. Scope covers FLT-01, FLT-04, FLT-06, FLT-13 and the customer timestamp refinement. Register statuses preserve the broader pending requirements.

- The Business and Personal dashboards show a scoped Asia/Karachi day of recorded alert events with up to five recent entries linked to existing alert detail. The count is a count of stored events, independent of notification readership and trip telemetry availability.
- The on-demand trip snapshot reuses the existing verified Reports engine for current vehicles with recorded GPS installations. It displays verified trip count, GPS-derived distance and the same verified-trip duration average. It indicates report coverage and missing data. Above the existing ten-vehicle report limit the dashboard directs the customer to Reports and does not silently sample the fleet. Opening the dashboard does not start historical provider requests.
- Alert forwarding now shares strict provider timestamps and valid-fix checks. A packet timestamp does not substitute for a GPS fix. The existing ingestion uniqueness, per-rule cooldown, tenant scoping and transition policies are preserved. Disposable HTTP verification proved duplicate replay queues one provisional position. Cross-channel grouping, escalation and quiet rules remain separate decisions.
- Live Tracking keeps Last Updated and Last GPS Fix in the primary view. The technical timing disclosure retains device and server receipt times when a position is available.

| Focused verification | Final result |
|---|---|
| Alert forwarding, provider telemetry, vehicle reports and application time units | 17 passed, 0 failed or skipped, 0.56 s. |
| Disposable PostgreSQL HTTP, STEP42_INTEGRATION=1 | 8 TAP results passed, 0 failed or skipped, 10.54 s. Karachi boundaries, count versus five-item preview, anonymous and foreign-tenant behavior, duplicate forwarding and malformed fix. Fixture stopped. |
| Chrome with SNA_BATCH_B | One harness passed, 0 failed or skipped, 3.24 s. Business Light at 1440×900 and Personal Dark at 390×844. Verified report date, scope, manual loading and alerts remaining available through provider outage. |
| Chrome with SNA_UVW | One execution of the same harness passed, 0 failed or skipped, 4.45 s. Confirmed timing disclosure, selected vehicle, tracking, route/history, and responsive behavior. |
| Production and fixture builds, frontend lint, changed JavaScript syntax and Git whitespace | Passed. Fixture compilation 2.10 s and frontend lint 14.69 s. |

Use `node --experimental-test-isolation=none --test backend/test/alert-forwarding.test.js backend/test/vehicle-telemetry.test.js backend/test/vehicle-reports.test.js frontend/test/application-time.test.js` for the unit run. The HTTP run used `backend/test/step42-auth.integration.test.js` with the isolated loopback fixture. Both browser runs used `backend/test/step42-navigation.browser.test.js` with the locally built same-origin distribution. See `D:/Excluded/CRM/sna-fleet/web-batch-a-20261219/http-daily-final.txt` and browser evidence under `D:/Excluded/CRM/sna-fleet/web-batch-b-browser-20261219/`. The Business Light and Personal Dark dashboard screenshots were inspected. No new schema migration, development database write or physical tracker verification was performed.

### Continuation

Resume Batch B at FLT-07, FLT-13/26/28 and report-scale follow-through for FLT-01. Agree on the eligible fleet and time denominator, alert and overspeed precedence, and attention-state ordering before deriving those metrics. Preserve the existing scoped report budget until larger fleet rollups are measured. Confirm driver attribution across assignment changes, fuel data and calculation rules, and trip category taxonomy before adding policy-dependent outputs. Tracker-specific signals still require authorized samples. Existing AWS, live provider and native-app restrictions remain active. No additional commit is authorized.

### Published Batch B commit inventory


- `backend/src/routes/alerts.routes.js`
- `backend/src/services/alert-worker.js`
- `backend/test/alert-forwarding.test.js`
- `backend/test/step42-auth.integration.test.js`
- `backend/test/step42-navigation.browser.test.js`
- `COMPREHENSIVE_WEB_PLATFORM_IMPLEMENTATION.md`
- `frontend/src/components/DailyOperations.jsx`
- `frontend/src/pages/DashboardPage.jsx`
- `frontend/src/pages/LiveTrackingPage.jsx`
- `MASTER_PENDING_ITEMS_REGISTER.md`
- `STEP_43_6_IMPLEMENTATION_PLAN.md`

## Batch B continuation on 19 December 2026

- Business and Personal dashboards and the Vehicle Workspace reuse the existing vehicle allocation read. Capacity utilization is nonarchived vehicles divided by positive allocated slots. A zero allocation or absent limit receives a text state, and overages above a positive limit remain visible. This display does not change billing or activation.
- The Business tracking roster offers Recorded alerts first. It uses the existing authenticated tenant alert history for the current Karachi day, separately for critical and warning severity. Within each severity newer qualifying events lead, and ties preserve roster order. Only events after the current installation timestamp qualify. Historical activity does not imply an incident is still active. Offline and stale GPS keep their existing independent indicators. If either result is paginated or unavailable, the roster retains its ordinary order and explains the limitation. No change to event generation, cooldown, notification delivery, alert status, thresholds or backend permissions.
- FLT-01 retains the ten-vehicle dashboard trip snapshot. The interactive report engine has a shared concurrency cap and per-request vehicle and installation window budgets. Splitting a dashboard load into many requests would multiply provider work and can produce misleading partial totals. In Step 43.6.1, prototype a bounded per-tenant Karachi-day rollup using the existing verified Reports definitions and installation rechecks, with a hard provider concurrency budget, explicit eligible/verified counts and last successful coverage, and a tenant-safe key and invalidation plan. Baseline and load-test at the Step 44 performance gate before raising any budget. Credit accepted numbers and show coverage or unavailable when work cannot finish. Persistence is a separate design decision supported by measurements.
- FLT-07 decisions remain open. One option is the share of eligible vehicles with verified activity on a Karachi calendar day, showing observed and eligible vehicle counts and marking insufficient coverage unavailable. Another is verified moving time divided by verified observation time in that day, excluding unknown and long gaps, with coverage shown separately. These answer different questions. Confirm denominator, eligible installations and vehicle population, minimum observation and gap thresholds, and whether reporting occurs on partial days before selecting a KPI.
- Continue FLT-13/26/28 with recorded-severity ordering credited. Active alert and overspeed precedence, any escalation rules, and weighting of stale or unavailable telemetry remain policy decisions. Credit existing trusted trip and playback behavior. New editable trip categories require a taxonomy and stable trip identity. Driver attribution across transfers, driver scoring weights, measured versus estimated fuel inputs, further tracker capability evidence, billing quantity, location-sharing policy and catalog licensing remain separate gates. Continue independent read-only or already approved work without redefining those policies.

### Local changed-file inventory

- `backend/test/step42-navigation.browser.test.js`
- `COMPREHENSIVE_WEB_PLATFORM_IMPLEMENTATION.md`
- `MASTER_PENDING_ITEMS_REGISTER.md`
- `frontend/src/components/VehicleCapacity.jsx`
- `frontend/src/components/vehicle-capacity.js`
- `frontend/src/pages/DashboardPage.jsx`
- `frontend/src/pages/LiveTrackingPage.jsx`
- `frontend/src/pages/VehicleWorkspace.jsx`
- `frontend/src/pages/WorkspaceGps.jsx`
- `frontend/src/pages/vehicle-attention.js`
- `frontend/test/operational-roster.test.js`

No migration or runtime backend source change in this slice. No extra commit is authorized.

### Local verification

- Targeted units (operational roster, tracking data, application time) passed 10/10 with zero skips in 0.076 s.
- Same-origin Chrome fixture passed 1/1 with zero skips in 4.12 s. It verifies Business Light and Personal Dark dashboards, vehicle capacity, bounded trip loading, independent alert availability and recorded-alert ordering with a pagination fallback.
- Production and fixture builds passed (2.26 s and 2.32 s Vite compilation), as did frontend ESLint, browser harness syntax and Git whitespace checks. Fixture output is under `D:/Excluded/CRM/sna-fleet/web-batch-b-roster-20261219/`. Physical trackers, a live provider, isolated PostgreSQL tests for this frontend-only slice and the complete baseline regression were outside this run. The published checkpoint retains its prior disposable PostgreSQL results.

## Batch B continuation after fe7bd80

A local prototype for FLT-01 reuses the same trusted route, trip, distance and duration normalization as Reports. It scopes the current nonarchived fleet to the authenticated tenant and active session, prioritizes current verified installation records, and rechecks its selected rows and fleet count after provider work. It covers the current Karachi day through request time. Completed installations and trips spanning midnight are outside the pilot; the existing Reports path remains available for historical analysis. No new migration, persistent cache, scheduler, route or UI was introduced.

The pilot admits one fleet job per backend process and shares the existing three-report admission counter. At most 20 vehicles are inspected, with one route and one trip query per eligible vehicle and at most two simultaneous provider queries per fleet job. The 35-second provider deadline, per-response size limits and aggregate trip record cap remain explicit. Provider errors, vehicles without verified fixes or an installation, and vehicles left outside the budget are exposed in coverage counts. Even a valid fix proves only observed coverage, so values are labeled observed subtotals. A 250-vehicle synthetic case verified 38 calls and at most two simultaneous fleet provider requests, with 230 vehicles outside the inspection budget. This process-local guard does not coordinate horizontally scaled backends.

Driver CRUD, deactivation, vehicle assignment, and the paginated driver assignment history already exist. A targeted regression now checks the closed interval and a Personal account's rejection. Historical attribution of a trip to a driver remains separate. Existing tracker telemetry definitions, provider-validated trips, stored alerts and cooldowns are reused. Fuel calculations, new signal projection, and classification policies stay behind the following decision gates.

### Consolidated Product Owner decisions

This table records pre-approval options for traceability. The approved decisions at the end of this document supersede it.

| Decision and approved scope | Current behavior and options | Recommendation and customer example | Implications, dependencies and deferral |
|---|---|---|---|
| FLT-07 operational utilization denominator | Reports show verified activity, distance and movement. Capacity utilization is already separate. Options are vehicles used out of eligible vehicles or movement minutes out of verified observation minutes. | Start with vehicle-days used out of eligible vehicle-days. Show coverage alongside it. For 100 eligible vehicles with coverage for 90 and verified use for 60, show 60 verified used and 90 observed. Apply the approved coverage rule before publishing a percentage. | Define eligible vehicles and observation rules before computing the ratio. The vehicle-day option answers fleet usage, while minute-based utilization measures intensity. Deferral retains Reports and avoids a misleading KPI. |
| FLT-01/07 minimum telemetry coverage | Reports disclose incomplete observations and provider failures. Options are a single fixed observation threshold or a threshold tied to reporting cadence with a separate minimum fleet coverage gate. | Agree a cadence-aware vehicle coverage rule and separate fleet threshold. A depot with missing telemetry for 10 of 40 eligible vehicles should show its verified activity and missing coverage even when the utilization percentage is withheld. | Requires supported reporting cadence examples, outage fixtures and a definition for partial days. Avoids treating silence as idle. Deferral retains verified subtotals and excludes the utilization percentage. |
| FLT-13/28 active alert definition and precedence | Stored critical events precede warnings in optional roster ordering. Cooldowns and channel policies exist. Options are a recent-event lookback or explicit persisted open, acknowledged and resolved states. | Use explicit incident states only for alert types with an agreed clearing condition. For example an offline incident remains open until reliable communication clears it. Keep other historical events in the recorded list. | Requires an event-by-event lifecycle, permissions and audit design. Explicit transitions need more implementation but make urgency actionable. Deferral keeps the existing recorded order and avoids representing a historical event as active. |
| FLT-26 overspeed attention precedence | Configured rules evaluate overspeed. Raw numeric speed and recorded severity are independent. Options include ranking by current confirmed breach or by a recent recorded overspeed event. | Use a current eligible fix and the applicable configured rule for a current breach. For a 50 km/h rule, a fresh verified speed of 58 may qualify. A stale 58 must remain last known, with any prior recorded overspeed visible in history. | Define which rule wins across tenant, group and vehicle rules and whether current critical incidents take precedence. Requires coverage, fixture and representative tracker evidence. Deferral leaves the present raw speed and recorded alerts views. |
| FLT-02 historical driver attribution | Driver assignment intervals are stored. Reports remain vehicle-based. Options include attribution at start, attribution only when one driver covers the whole trip, or splitting at assignment changes. | Attribute only when one trusted assignment covers the whole trip. A handoff during a trip leaves it unassigned for analytics rather than giving the whole trip to either driver. | Requires consistent assignment clocks and treatment of gaps and imported history. This conservative initial option reduces disputes and avoids speculative mileage splits. Deferral keeps assignment history and vehicle reports. |
| FLT-02 driver scoring | No approved scoring policy. Options are count-based indicators or weighted composite scores with exposure and attribution controls. | Start with unscored counts and exposure when driver attribution is approved. For example, show two confirmed events over 300 verified kilometres, with coverage separately. | Requires validated event sources, attribution, privacy permissions and a policy for low sample sizes. A weighted score could have employment implications. Deferral excludes rankings and scores. |
| FLT-03/22 fuel measurement and estimation | Reports show verified GPS distance. No accepted fuel calculation or sensor mapping. Options are measured data only, manual records, or estimates from approved model inputs. | Start with clearly labeled manual fill records or verified measured telemetry where supported. A manually recorded 40-litre fill should not appear as measured journey consumption. Keep calculated estimates separate pending approved inputs. | Requires supported hardware mapping, units, currency, price source, quality rules and correction permissions. Deferral leaves GPS mileage available and no inferred fuel savings, cost or consumption. |
| FLT-05 trip categories and classification | Report IDs identify verified intervals. No accepted editable classification. Options include manual labels or rule-driven classification after manual policy is stable. | Start with manual categories and an Unclassified state after the taxonomy and permitted actors are approved. A dispatcher could label a delivery trip Business without changing its GPS record. | Requires stable identity across provider recalculations, an audit record and export behavior. Deferral keeps trip report and playback available without new classification. |

Billing quantity, location-sharing policy, representative tracker evidence and catalog licensing remain with their existing decision gates. Physical tracker acceptance and provider performance evaluation remain external.

### Changed files and exact resume point

- `backend/src/services/vehicle-reports.js` contains the bounded local fleet-day prototype.
- `backend/test/vehicle-reports.test.js` exercises synthetic large-fleet limits, verified subtotals, missing and foreign telemetry, provider isolation, concurrent admission and installation recheck.
- `backend/test/step42-auth.integration.test.js` covers the disposable database scope and existing driver assignment history.
- `COMPREHENSIVE_WEB_PLATFORM_IMPLEMENTATION.md` records the publication, proposed decisions and continuation.

### Verification

- `node --experimental-test-isolation=none --test backend/test/vehicle-reports.test.js` passed 11 TAP results, zero failures or skips in 0.57 s. Provider reads were mocked. The deadline fixture discards a 40,001-point payload and checks that two later vehicles never start provider reads after the deadline. It verifies the resulting unavailable and deadline coverage counts and the absence of a subtotal.
- `node --experimental-test-isolation=none --test backend/test/step42-auth.integration.test.js` with `STEP42_INTEGRATION=1` passed 9 TAP results, zero failures or skips in 11.34 s, including the parent harness. Applied the existing migrations excluding 002 to a new disposable database on loopback port 55491. The test exercised tenant/session matching, archived exclusion and driver assignment history. The cluster was stopped afterwards. One existing step logged a refused GPS position connection, and that run is not evidence of live provider availability.
- Backend JavaScript syntax and Git whitespace passed. The continuation changed no frontend files or migrations. Reused the prior approved frontend verification without rerunning the full baseline. Provider load, process coordination across instances and real tracker telemetry remain unverified.

A rollback-only PostgreSQL EXPLAIN ANALYZE run used the exact fleet scope SQL and returned 20 rows for each synthetic fleet. Execution was 0.602 ms at 250 vehicles and 6.124 ms at 5,000 vehicles. Both used a 25 kB top-N sort. The exact coverage count scanned all matching vehicles. This fixture had no installation rows and very little other-tenant data, so it is a baseline for the scope query only. It does not establish production query or provider throughput. The transactions rolled back and the disposable cluster stopped.

For coverage above the fixed budget, prefer a tenant/day job with a resumable cursor and shared admission control over independent dashboard requests or rotating the lowest 20 by wall-clock time. Tie checkpoints to day, tenant and verified installation identity. Recheck authorization on reads and discard affected slices after installation changes. Publish the last verified coverage and its timestamp while remaining slices are pending. Select storage and scheduler only after testing installation-heavy, multi-tenant fixture plans and measuring provider load.

Continue FLT-01 with the installation-heavy query plan and separately authorized provider-load measurements before exposing a dashboard endpoint. Continue the independently approved telemetry and alert work only from confirmed provider data and the existing behavior. Await decisions for new driver attribution, fuel inputs, active incidents and trip categorization. Additional commits and pushes require approval.

## Batch B continuation after c711a9f

Business Driver Assignment History now filters all, current or completed assignments through the existing tenant-scoped read endpoint. Filtering uses recorded interval closure before cursor pagination. Changing filters clears the old results and aborts requests from the previous result list. Karachi timestamp formatting and existing role boundaries carry forward. This is an assignment activity view. It makes no claims about who drove a trip, driver performance, fuel usage, or alert resolution.

Fleet reporting remains incomplete. The published prototype has no customer route and leaves the ten-vehicle dashboard snapshot in place. Coverage counting scans matching records. SQL execution measurements of 0.602 ms and 6.124 ms apply only to the synthetic 250- and 5,000-vehicle fixture queries. Those fixtures had no installed trackers and limited other-tenant records. Installation-heavy plans, provider load and end-to-end dashboard scalability remain unverified. Preserve the resumable tenant/day proposal in the preceding section.

The eight-decision package was subsequently approved. See the approved rules at the end of this document. Fuel is approved at P2, including the manual record fields and verified sensor rules recorded below. No existing approved manual fuel record contract or representative sensor mapping was identified. Existing trip history, filters, exports and playback are credited. New editable categories and stable identity remain decision-gated. Continue next with independently supported trip metadata and hardware-proven telemetry, or further driver activity using recorded assignment intervals without inferring trip attribution. Preserve existing alert rules, cooldowns and delivery until active-alert and overspeed policies are settled.

Local inventory covers `backend/src/routes/fleet.routes.js`, `backend/test/step42-auth.integration.test.js`, `frontend/src/pages/FleetOperationsPage.jsx` and this progress document. There is no migration. Further commits require approval.

Targeted Step 42 HTTP verification on a fresh disposable PostgreSQL database passed 9 TAP results in 17.08 s, with zero failures and skips. Assertions cover current and completed intervals, cursor filtering, invalid status, and the existing Personal-account restriction. An initial run on a reused fixture passed the assignment test but failed GPS registration with an identifier conflict (7 passing and 2 failing TAP results including the parent). The fresh run used existing migrations and the cluster was stopped. Frontend production build compiled in 2.24 s. Frontend ESLint, backend syntax and Git whitespace passed. The new selector was not exercised in Chrome in this cycle. No live provider, physical tracker or AWS verification occurred.

## Reference coverage at kickoff

Each link points to the authoritative description, prior verification, dependencies and completion criteria. The batch column is an execution cross-reference, not a priority or approval change. Existing deferrals and external verification requirements carry forward.

| Reference | Baseline status | Recorded assignment or priority | Execution cross-reference | Carry-forward |
|---|---|---|---|---|
| [BUG-01](MASTER_PENDING_ITEMS_REGISTER.md#step-425-defects) | Requires reconciliation | 42.5 → Unconfirmed | D | Recover evidence or policy before expanding scope |
| [BUG-02](MASTER_PENDING_ITEMS_REGISTER.md#step-425-defects) | Requires reconciliation | 42.5 → Unconfirmed | D | Recover evidence or policy before expanding scope |
| [BUG-03](MASTER_PENDING_ITEMS_REGISTER.md#step-425-defects) | Requires reconciliation | 42.5 → Unconfirmed | D | Recover evidence or policy before expanding scope |
| [BUG-04](MASTER_PENDING_ITEMS_REGISTER.md#step-425-defects) | Closed — not a defect | 42.5 → None | D | Preserve disposition and credited evidence |
| [BUG-05](MASTER_PENDING_ITEMS_REGISTER.md#step-425-defects) | Closed — accepted | 42.5 → None | D | Preserve disposition and credited evidence |
| [UI-IMP-01](MASTER_PENDING_ITEMS_REGISTER.md#ui-improvements) | Partially implemented | Unconfirmed → Unconfirmed | D | Credit existing work; use register acceptance criteria and master-prompt scope |
| [UI-IMP-02](MASTER_PENDING_ITEMS_REGISTER.md#ui-improvements) | Partially implemented | Unconfirmed → Unconfirmed (related global work in 43.5.10) | D | Credit existing work; use register acceptance criteria and master-prompt scope |
| [UI-IMP-03](MASTER_PENDING_ITEMS_REGISTER.md#ui-improvements) | Partially implemented | Unconfirmed → Unconfirmed | D | Credit existing work; use register acceptance criteria and master-prompt scope |
| [UI-IMP-04](MASTER_PENDING_ITEMS_REGISTER.md#ui-improvements) | Requires reconciliation | Unconfirmed → Unconfirmed | D | Recover evidence or policy before expanding scope |
| [UI-IMP-05](MASTER_PENDING_ITEMS_REGISTER.md#ui-improvements) | Partially implemented | Unconfirmed → Unconfirmed | D | Credit existing work; use register acceptance criteria and master-prompt scope |
| [UI-IMP-06](MASTER_PENDING_ITEMS_REGISTER.md#ui-improvements) | Partially implemented | Unconfirmed → Unconfirmed | D | Credit existing work; use register acceptance criteria and master-prompt scope |
| [UI-IMP-07](MASTER_PENDING_ITEMS_REGISTER.md#ui-improvements) | Partially implemented | Unconfirmed → Unconfirmed | D | Credit existing work; use register acceptance criteria and master-prompt scope |
| [UI-IMP-08](MASTER_PENDING_ITEMS_REGISTER.md#ui-improvements) | Partially implemented | Unconfirmed → Unconfirmed | D | Credit existing work; use register acceptance criteria and master-prompt scope |
| [UI-IMP-09](MASTER_PENDING_ITEMS_REGISTER.md#ui-improvements) | Requires reconciliation | Unconfirmed → Unconfirmed | D | Recover evidence or policy before expanding scope |
| [UI-IMP-10](MASTER_PENDING_ITEMS_REGISTER.md#ui-improvements) | Closed — accepted | UI-REG-01 manual verification; Step 43.5.10 Global Standardization | D | Preserve disposition and credited evidence |
| [UX01](MASTER_PENDING_ITEMS_REGISTER.md#consolidated-ux-register) | Partially implemented | Unconfirmed → Unconfirmed (related global work in 43.5.10) | D | Credit existing work; use register acceptance criteria and master-prompt scope |
| [UX02](MASTER_PENDING_ITEMS_REGISTER.md#consolidated-ux-register) | Partially implemented | Unconfirmed → 43.5.11 candidate scope | D | Credit existing work; use register acceptance criteria and master-prompt scope |
| [UX03](MASTER_PENDING_ITEMS_REGISTER.md#consolidated-ux-register) | Partially implemented | Unconfirmed → Owner decision / 43.5.11 | D | Credit existing work; use register acceptance criteria and master-prompt scope |
| [UX04](MASTER_PENDING_ITEMS_REGISTER.md#consolidated-ux-register) | Partially implemented | Unconfirmed → Unconfirmed | D | Credit existing work; use register acceptance criteria and master-prompt scope |
| [UX05](MASTER_PENDING_ITEMS_REGISTER.md#consolidated-ux-register) | Partially implemented | Unconfirmed → Unconfirmed | D | Credit existing work; use register acceptance criteria and master-prompt scope |
| [UX06](MASTER_PENDING_ITEMS_REGISTER.md#consolidated-ux-register) | Partially implemented | Unconfirmed → Unconfirmed | D | Credit existing work; use register acceptance criteria and master-prompt scope |
| [UX07](MASTER_PENDING_ITEMS_REGISTER.md#consolidated-ux-register) | Partially implemented | Unconfirmed → Owner decision / 43.5.11 | D | Credit existing work; use register acceptance criteria and master-prompt scope |
| [UX08](MASTER_PENDING_ITEMS_REGISTER.md#consolidated-ux-register) | Partially implemented | Unconfirmed → Owner decision / 43.5.11 | D | Credit existing work; use register acceptance criteria and master-prompt scope |
| [UX09](MASTER_PENDING_ITEMS_REGISTER.md#consolidated-ux-register) | Partially implemented | Unconfirmed → Owner decision / 43.5.11 | D | Credit existing work; use register acceptance criteria and master-prompt scope |
| [UX10](MASTER_PENDING_ITEMS_REGISTER.md#consolidated-ux-register) | Partially implemented | Unconfirmed → Step 44 | E | Credit existing work; use register acceptance criteria and master-prompt scope |
| [UX11](MASTER_PENDING_ITEMS_REGISTER.md#consolidated-ux-register) | Partially implemented | Unconfirmed → Owner decision / 43.5.11 | D | Credit existing work; use register acceptance criteria and master-prompt scope |
| [UX12](MASTER_PENDING_ITEMS_REGISTER.md#consolidated-ux-register) | Partially implemented | Unconfirmed → Unconfirmed | D | Credit existing work; use register acceptance criteria and master-prompt scope |
| [UX13](MASTER_PENDING_ITEMS_REGISTER.md#consolidated-ux-register) | Implemented for recovered module navigation | Unconfirmed → Batch G / 43.5.10 | D | Credit existing work; use register acceptance criteria and master-prompt scope |
| [UX14](MASTER_PENDING_ITEMS_REGISTER.md#consolidated-ux-register) | Implemented and verified for the recovered scope | Unconfirmed → Batch G / 43.5.10 | D | Credit existing work; use register acceptance criteria and master-prompt scope |
| [UX15](MASTER_PENDING_ITEMS_REGISTER.md#consolidated-ux-register) | Partially implemented | Unconfirmed → Unconfirmed (related global work in 43.5.10) | D | Credit existing work; use register acceptance criteria and master-prompt scope |
| [UX16](MASTER_PENDING_ITEMS_REGISTER.md#consolidated-ux-register) | Partially implemented | Unconfirmed → 43.5.10 | D | Credit existing work; use register acceptance criteria and master-prompt scope |
| [UX17](MASTER_PENDING_ITEMS_REGISTER.md#consolidated-ux-register) | Deferred | Unconfirmed → Advanced Live Tracking investigation | D | Preserve deferral or existing explicit authorization gate |
| [UX18](MASTER_PENDING_ITEMS_REGISTER.md#consolidated-ux-register) | Deferred | Unconfirmed → Advanced Live Tracking investigation | D | Preserve deferral or existing explicit authorization gate |
| [UX19](MASTER_PENDING_ITEMS_REGISTER.md#consolidated-ux-register) | Partially implemented | Unconfirmed → Owner decision / 43.5.11 candidate | D | Credit existing work; use register acceptance criteria and master-prompt scope |
| [GS01](MASTER_PENDING_ITEMS_REGISTER.md#step-43510-global-usability-and-consistency) | Closed — accepted | Owner-approved Step 43.5.10 scope | D | Preserve disposition and credited evidence |
| [GS02](MASTER_PENDING_ITEMS_REGISTER.md#step-43510-global-usability-and-consistency) | Closed — accepted | Owner-approved Step 43.5.10 scope | D | Preserve disposition and credited evidence |
| [GS03](MASTER_PENDING_ITEMS_REGISTER.md#step-43510-global-usability-and-consistency) | Closed — accepted | Owner-approved Step 43.5.10 scope | D | Preserve disposition and credited evidence |
| [GS04](MASTER_PENDING_ITEMS_REGISTER.md#step-43510-global-usability-and-consistency) | Closed — accepted | Owner-approved Step 43.5.10 scope | D | Preserve disposition and credited evidence |
| [GS05](MASTER_PENDING_ITEMS_REGISTER.md#step-43510-global-usability-and-consistency) | Closed — accepted | Owner-approved Step 43.5.10 scope | D | Preserve disposition and credited evidence |
| [GS06](MASTER_PENDING_ITEMS_REGISTER.md#step-43510-global-usability-and-consistency) | Closed — accepted | Owner-approved Step 43.5.10 scope | D | Preserve disposition and credited evidence |
| [GS07](MASTER_PENDING_ITEMS_REGISTER.md#step-43510-global-usability-and-consistency) | Closed — accepted | Owner-approved Step 43.5.10 scope | D | Preserve disposition and credited evidence |
| [GS08](MASTER_PENDING_ITEMS_REGISTER.md#step-43510-global-usability-and-consistency) | Closed — accepted | Owner-approved Step 43.5.10 scope | D | Preserve disposition and credited evidence |
| [GS09](MASTER_PENDING_ITEMS_REGISTER.md#step-43510-global-usability-and-consistency) | Closed — accepted | Owner-approved Step 43.5.10 scope | D | Preserve disposition and credited evidence |
| [GS10](MASTER_PENDING_ITEMS_REGISTER.md#step-43510-global-usability-and-consistency) | Closed — accepted | Owner-approved Step 43.5.10 scope | D | Preserve disposition and credited evidence |
| [GS11](MASTER_PENDING_ITEMS_REGISTER.md#step-43510-global-usability-and-consistency) | Closed — accepted | Owner-approved Step 43.5.10 scope | D | Preserve disposition and credited evidence |
| [GS12](MASTER_PENDING_ITEMS_REGISTER.md#step-43510-global-usability-and-consistency) | Closed — accepted | Owner-approved Step 43.5.10 scope | D | Preserve disposition and credited evidence |
| [Batch G](MASTER_PENDING_ITEMS_REGISTER.md#step-43510-global-usability-and-consistency) | Closed — Accepted | Owner-authorized reopened Step 43.5.10 scope | D | Preserve disposition and credited evidence |
| [CV06](MASTER_PENDING_ITEMS_REGISTER.md#step-43510-global-usability-and-consistency) | Closed — accepted | Unconfirmed → 43.5.10 | D | Preserve disposition and credited evidence |
| [CV series, other IDs unrecovered](MASTER_PENDING_ITEMS_REGISTER.md#step-43510-global-usability-and-consistency) | Requires reconciliation | Unconfirmed → Unconfirmed | D | Recover evidence or policy before expanding scope |
| [Finance navigation separation, original ID unrecovered](MASTER_PENDING_ITEMS_REGISTER.md#step-43510-global-usability-and-consistency) | Partially implemented | Unconfirmed → Unconfirmed | D | Credit existing work; use register acceptance criteria and master-prompt scope |
| [AU-F01](MASTER_PENDING_ITEMS_REGISTER.md#authentication-findings-and-next-gate) | Closed — accepted | 43.5.9.4 → 43.5.9.5 | D | Preserve disposition and credited evidence |
| [AU-F02](MASTER_PENDING_ITEMS_REGISTER.md#authentication-findings-and-next-gate) | Closed — accepted | 43.5.9.4 → 43.5.9.5 | D | Preserve disposition and credited evidence |
| [AU-F03](MASTER_PENDING_ITEMS_REGISTER.md#authentication-findings-and-next-gate) | Closed — accepted | 43.5.9.4 → 43.5.9.5 | D | Preserve disposition and credited evidence |
| [AUTH-R12](MASTER_PENDING_ITEMS_REGISTER.md#authentication-findings-and-next-gate) | Partially implemented | 43.5.9.4 → Unconfirmed | D | Credit existing work; use register acceptance criteria and master-prompt scope |
| [AUTH-V02-12](MASTER_PENDING_ITEMS_REGISTER.md#authentication-findings-and-next-gate) | Partially implemented | 43.5.9.4 → Unconfirmed | D | Credit existing work; use register acceptance criteria and master-prompt scope |
| [ENH-AUTH-01](MASTER_PENDING_ITEMS_REGISTER.md#authentication-findings-and-next-gate) | Deferred | 43.5.9.4 → To be decided | D | Preserve deferral or existing explicit authorization gate |
| [UI-REG-01](MASTER_PENDING_ITEMS_REGISTER.md#authentication-findings-and-next-gate) | Closed — accepted | 43.5.9.4 verification/owner brief; gate before 43.5.9.5 | D | Preserve disposition and credited evidence |
| [Step 33.9.8](MASTER_PENDING_ITEMS_REGISTER.md#historical-deferred-work-and-roadmap) | Deferred | 33.9.8 → Step 44 | E | Credit existing work; use register acceptance criteria and master-prompt scope |
| [Vehicle make/model/variant image catalog](MASTER_PENDING_ITEMS_REGISTER.md#historical-deferred-work-and-roadmap) | Deferred | Unconfirmed → Unconfirmed | D | Preserve deferral or existing explicit authorization gate |
| [ADM-09](MASTER_PENDING_ITEMS_REGISTER.md#historical-deferred-work-and-roadmap) | Deferred | Unconfirmed → Unconfirmed | E | Preserve deferral or existing explicit authorization gate |
| [Step 43.5.4.10](MASTER_PENDING_ITEMS_REGISTER.md#historical-deferred-work-and-roadmap) | Implemented — verification pending | 43.5.4.10 → 43.5.4.10 | D | Credit existing work; use register acceptance criteria and master-prompt scope |
| [Step 43.5.4.11](MASTER_PENDING_ITEMS_REGISTER.md#historical-deferred-work-and-roadmap) | Open | 43.5.4.11 → 43.5.4.11 | C | Credit existing work; use register acceptance criteria and master-prompt scope |
| [Subscription conversion](MASTER_PENDING_ITEMS_REGISTER.md#historical-deferred-work-and-roadmap) | Requires reconciliation | Unconfirmed → Unconfirmed | C | Recover evidence or policy before expanding scope |
| [Advanced map redesign](MASTER_PENDING_ITEMS_REGISTER.md#historical-deferred-work-and-roadmap) | Deferred | Unconfirmed → Unconfirmed | D | Preserve deferral or existing explicit authorization gate |
| [Inventory-wide GPS connectivity projection and filtering](MASTER_PENDING_ITEMS_REGISTER.md#historical-deferred-work-and-roadmap) | Deferred | Unconfirmed → Unconfirmed | E | Preserve deferral or existing explicit authorization gate |
| [Step 44](MASTER_PENDING_ITEMS_REGISTER.md#historical-deferred-work-and-roadmap) | Open | 44 → 44 | E | Credit existing work; use register acceptance criteria and master-prompt scope |
| [Step 45](MASTER_PENDING_ITEMS_REGISTER.md#historical-deferred-work-and-roadmap) | Open | 45 → 45 | G | Credit existing work; use register acceptance criteria and master-prompt scope |
| [Step 46](MASTER_PENDING_ITEMS_REGISTER.md#historical-deferred-work-and-roadmap) | Open | 46 → 46 | F | Credit existing work; use register acceptance criteria and master-prompt scope |
| [Android application](MASTER_PENDING_ITEMS_REGISTER.md#historical-deferred-work-and-roadmap) | Deferred | Unconfirmed → Step 43.7 | Excluded native | Preserve deferral or existing explicit authorization gate |
| [iOS application](MASTER_PENDING_ITEMS_REGISTER.md#historical-deferred-work-and-roadmap) | Deferred | Unconfirmed → Step 43.7 | Excluded native | Preserve deferral or existing explicit authorization gate |
| [Production infrastructure planning](MASTER_PENDING_ITEMS_REGISTER.md#historical-deferred-work-and-roadmap) | Open | Unconfirmed → Related to Step 46, assignment unconfirmed | F | Credit existing work; use register acceptance criteria and master-prompt scope |
| [IMG-CATALOG-01](MASTER_PENDING_ITEMS_REGISTER.md#historical-deferred-work-and-roadmap) | Deferred | Owner-approved Step 43.6 P2 scope → Step 43.6 | D | Preserve deferral or existing explicit authorization gate |
| [ORACLE-DEMO-01](MASTER_PENDING_ITEMS_REGISTER.md#historical-deferred-work-and-roadmap) | Blocked | Owner-approved sequence → After Step 43.5, before Step 43.6 | F | External prerequisite in register |
| [SMTP-DEMO-01](MASTER_PENDING_ITEMS_REGISTER.md#historical-deferred-work-and-roadmap) | Approved — Pending Implementation | Owner-approved decision → AWS-06 | F | Credit existing work; use register acceptance criteria and master-prompt scope |
| [Batch G Tailwind editor suggestions](MASTER_PENDING_ITEMS_REGISTER.md#historical-deferred-work-and-roadmap) | Deferred | 43.5.10 Batch G → Unassigned | D | Preserve deferral or existing explicit authorization gate |
| [Batch G home fixture cleanup](MASTER_PENDING_ITEMS_REGISTER.md#historical-deferred-work-and-roadmap) | Open | 43.5.10 Batch G → Home PC | D | Credit existing work; use register acceptance criteria and master-prompt scope |
| [AutoTel operational feature parity](MASTER_PENDING_ITEMS_REGISTER.md#historical-deferred-work-and-roadmap) | Open | Unconfirmed → Unconfirmed | On hold | Credit existing work; use register acceptance criteria and master-prompt scope |
| [Production hostname routing/proxy/TLS](MASTER_PENDING_ITEMS_REGISTER.md#historical-deferred-work-and-roadmap) | Deferred | 42 → 46 | F | Preserve deferral or existing explicit authorization gate |
| [Step 42.5 owner-approved provider verification](MASTER_PENDING_ITEMS_REGISTER.md#historical-deferred-work-and-roadmap) | Blocked | 42.5 → 42.5 verification | G | External prerequisite in register |
| [Original office reload timeout](MASTER_PENDING_ITEMS_REGISTER.md#verification-register) | Requires reconciliation | 43.5.9.4 office verification → Unconfirmed | G | Recover evidence or policy before expanding scope |
| [Chrome resource failure](MASTER_PENDING_ITEMS_REGISTER.md#verification-register) | Open | 43.5.9.4 office/Cycle 1 → Unconfirmed | G | Credit existing work; use register acceptance criteria and master-prompt scope |
| [Disposable PostgreSQL integration suites](MASTER_PENDING_ITEMS_REGISTER.md#verification-register) | Closed — accepted | Steps 42, 42.5 and 43 → Their disposable suites | G | Preserve disposition and credited evidence |
| [Physical handset verification](MASTER_PENDING_ITEMS_REGISTER.md#verification-register) | Open | 43.5.9.4 → Unconfirmed | G | Credit existing work; use register acceptance criteria and master-prompt scope |
| [Hardware GPU utilization](MASTER_PENDING_ITEMS_REGISTER.md#verification-register) | Open | 43.5.9.4 → Unconfirmed | G | Credit existing work; use register acceptance criteria and master-prompt scope |
| [FLT-01](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Partially implemented | P1 / C | B | Credit existing work; use register acceptance criteria and master-prompt scope |
| [FLT-02](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Partially implemented | P2 / C | B | Credit existing work; use register acceptance criteria and master-prompt scope |
| [FLT-03](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Missing | P2 / C | B | Credit existing work; use register acceptance criteria and master-prompt scope |
| [FLT-04](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Implemented | Preserve and regression-test / C regression | A/B | Credit existing work; use register acceptance criteria and master-prompt scope |
| [FLT-05](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Missing (now Implemented — acceptance pending locally) | P2 / A | A/B | Credit local evidence; deployed acceptance pending |
| [FLT-06](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Partially implemented | P2 / C | B | Credit existing work; use register acceptance criteria and master-prompt scope |
| [FLT-07](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Partially implemented | P2 / C | B | Credit existing work; use register acceptance criteria and master-prompt scope |
| [FLT-08](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Requires investigation | Investigation only / Independent discovery | Evidence or provider decision | Recover evidence or policy before expanding scope |
| [FLT-09](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Requires investigation | Investigation only / Independent discovery | Evidence or provider decision | Recover evidence or policy before expanding scope |
| [FLT-10](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Missing | P1 / D | C | Credit existing work; use register acceptance criteria and master-prompt scope |
| [FLT-11](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Partially implemented | P2 / E | D | Credit existing work; use register acceptance criteria and master-prompt scope |
| [FLT-12](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Missing | P3 / E | D | Credit existing work; use register acceptance criteria and master-prompt scope |
| [FLT-13](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Partially implemented | P1 / B | B | Credit existing work; use register acceptance criteria and master-prompt scope |
| [FLT-14](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Implemented | Preserve and regression-test / B regression | B | Credit existing work; use register acceptance criteria and master-prompt scope |
| [FLT-15](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Implemented | Preserve and regression-test / B regression | B | Credit existing work; use register acceptance criteria and master-prompt scope |
| [FLT-16](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Implemented | Preserve and regression-test / B regression | B | Credit existing work; use register acceptance criteria and master-prompt scope |
| [FLT-17](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Partially implemented | P3 / B | B | Credit existing work; use register acceptance criteria and master-prompt scope |
| [FLT-18](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Missing | P2 / A | A/B | Credit existing work; use register acceptance criteria and master-prompt scope |
| [FLT-19](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Missing | P2 / A | A/B | Credit existing work; use register acceptance criteria and master-prompt scope |
| [FLT-20](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Partially implemented | P1 / A | A/B | Credit existing work; use register acceptance criteria and master-prompt scope |
| [FLT-21](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Missing | P3 / A | A/B | Credit existing work; use register acceptance criteria and master-prompt scope |
| [FLT-22](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Partially implemented | P1 / A | A/B | Credit existing work; use register acceptance criteria and master-prompt scope |
| [FLT-23](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Partially implemented | P1 / A/B | A/B | Credit existing work; use register acceptance criteria and master-prompt scope |
| [FLT-24](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Missing | P2 / D | C | Credit existing work; use register acceptance criteria and master-prompt scope |
| [FLT-25](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Requires investigation | Investigation only / B provider evaluation | Evidence or provider decision | Recover evidence or policy before expanding scope |
| [FLT-26](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Partially implemented | P1 / B | B | Credit existing work; use register acceptance criteria and master-prompt scope |
| [FLT-27](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Missing | P2 / B | B | Credit existing work; use register acceptance criteria and master-prompt scope |
| [FLT-28](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Missing | P2 / B | B | Credit existing work; use register acceptance criteria and master-prompt scope |
| [FLT-29](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Missing | P2 / B | B | Credit existing work; use register acceptance criteria and master-prompt scope |
| [FLT-30](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Implemented — acceptance pending | P2 / B | B | Credit local evidence; deployed acceptance pending |
| [FLT-31](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Missing | P1 / D | C | Credit existing work; use register acceptance criteria and master-prompt scope |
| [FLT-32](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Missing | P2 / D | C | Credit existing work; use register acceptance criteria and master-prompt scope |
| [FLT-33](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Missing | P2 / D | C | Credit existing work; use register acceptance criteria and master-prompt scope |
| [FLT-34](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Missing | P1 / D | C | Credit existing work; use register acceptance criteria and master-prompt scope |
| [FLT-35](MASTER_PENDING_ITEMS_REGISTER.md#fleetile-assessment-reconciliation) | Missing | P3 / B | Evidence or provider decision | Credit existing work; use register acceptance criteria and master-prompt scope |
| [AWS-DEP-05](MASTER_PENDING_ITEMS_REGISTER.md#aws-deployment-and-acceptance) | Open | AWS installer reuse | F | Credit existing work; use register acceptance criteria and master-prompt scope |
| [AWS-DEP-06](MASTER_PENDING_ITEMS_REGISTER.md#aws-deployment-and-acceptance) | Open | AWS installer reuse | F | Credit existing work; use register acceptance criteria and master-prompt scope |
| [AWS-DEP-07](MASTER_PENDING_ITEMS_REGISTER.md#aws-deployment-and-acceptance) | Requires reconciliation | AWS deployment automation | F | Recover evidence or policy before expanding scope |
| [AWS-DEP-08](MASTER_PENDING_ITEMS_REGISTER.md#aws-deployment-and-acceptance) | Requires reconciliation | AWS deployment automation | F | Recover evidence or policy before expanding scope |
| [AWS-DEP-09](MASTER_PENDING_ITEMS_REGISTER.md#aws-deployment-and-acceptance) | Requires reconciliation | AWS deployment automation | F | Recover evidence or policy before expanding scope |
| [AWS-DEP-10](MASTER_PENDING_ITEMS_REGISTER.md#aws-deployment-and-acceptance) | Requires reconciliation | AWS deployment automation | F | Recover evidence or policy before expanding scope |
| [AWS-DEP-11](MASTER_PENDING_ITEMS_REGISTER.md#aws-deployment-and-acceptance) | Requires reconciliation | AWS deployment automation | F | Recover evidence or policy before expanding scope |
| [AWS-DEP-12](MASTER_PENDING_ITEMS_REGISTER.md#aws-deployment-and-acceptance) | Open | Controlled AWS telemetry verification | E | Credit existing work; use register acceptance criteria and master-prompt scope |
| [AWS-DEP-13](MASTER_PENDING_ITEMS_REGISTER.md#aws-deployment-and-acceptance) | Closed — not a defect | AWS deployment history | F | Preserve disposition and credited evidence |
| [AWS-DEP-14](MASTER_PENDING_ITEMS_REGISTER.md#aws-deployment-and-acceptance) | Partially implemented | AWS deployment automation | F | Credit existing work; use register acceptance criteria and master-prompt scope |
| [AWS-DEP-15](MASTER_PENDING_ITEMS_REGISTER.md#aws-deployment-and-acceptance) | Open | Step 44 candidate, proposed P1 | E | Credit existing work; use register acceptance criteria and master-prompt scope |
| [AWS-DEP-16](MASTER_PENDING_ITEMS_REGISTER.md#aws-deployment-and-acceptance) | Open | AWS-07 / Step 44 candidate, proposed P1 | E | Credit existing work; use register acceptance criteria and master-prompt scope |
| [AWS-PUB-03](MASTER_PENDING_ITEMS_REGISTER.md#aws-deployment-and-acceptance) | Deferred | Step 44 or earlier for larger pilots/mobile, approved P1 launch blocker | E | Preserve deferral or existing explicit authorization gate |
| [AWS-PUB-04](MASTER_PENDING_ITEMS_REGISTER.md#aws-deployment-and-acceptance) | Open | Production readiness / Step 46 | F | Credit existing work; use register acceptance criteria and master-prompt scope |
| [AWS-PUB-05](MASTER_PENDING_ITEMS_REGISTER.md#aws-deployment-and-acceptance) | Open | AWS deployment automation / Step 46 | F | Credit existing work; use register acceptance criteria and master-prompt scope |
| [AWS-PUB-06](MASTER_PENDING_ITEMS_REGISTER.md#aws-deployment-and-acceptance) | Open | AWS public readiness / Step 44 | E | Credit existing work; use register acceptance criteria and master-prompt scope |
| [AWS-ACCEPT-01](MASTER_PENDING_ITEMS_REGISTER.md#aws-deployment-and-acceptance) | Open | AWS-07 | G | Credit existing work; use register acceptance criteria and master-prompt scope |
| [AWS-ACCEPT-02](MASTER_PENDING_ITEMS_REGISTER.md#aws-deployment-and-acceptance) | Open | AWS-07 | G | Credit existing work; use register acceptance criteria and master-prompt scope |
| [AWS-ACCEPT-03](MASTER_PENDING_ITEMS_REGISTER.md#aws-deployment-and-acceptance) | Open | AWS-07 | G | Credit existing work; use register acceptance criteria and master-prompt scope |
| [UVW-01](MASTER_PENDING_ITEMS_REGISTER.md#unified-vehicle-workspace-and-billing) | Implemented — acceptance pending | Authorized local workspace, proposed P1 | A/G | Credit local evidence; deployed acceptance pending |
| [UVW-02](MASTER_PENDING_ITEMS_REGISTER.md#unified-vehicle-workspace-and-billing) | Implemented — acceptance pending | Authorized local workspace, proposed P1 | A/G | Credit local evidence; deployed acceptance pending |
| [UVW-03](MASTER_PENDING_ITEMS_REGISTER.md#unified-vehicle-workspace-and-billing) | Implemented — acceptance pending | Authorized local workspace, proposed P1 | A/G | Credit local evidence; deployed acceptance pending |
| [UVW-04](MASTER_PENDING_ITEMS_REGISTER.md#unified-vehicle-workspace-and-billing) | Implemented — acceptance pending | Authorized local workspace, proposed P1 | A/G | Credit local evidence; deployed acceptance pending |
| [UVW-05](MASTER_PENDING_ITEMS_REGISTER.md#unified-vehicle-workspace-and-billing) | Implemented — acceptance pending | Authorized local workspace, proposed P1 | A/G | Credit local evidence; deployed acceptance pending |
| [UVW-06](MASTER_PENDING_ITEMS_REGISTER.md#unified-vehicle-workspace-and-billing) | Implemented — acceptance pending | Authorized local workspace, proposed P1 | A/G | Credit local evidence; deployed acceptance pending |
| [UVW-07](MASTER_PENDING_ITEMS_REGISTER.md#unified-vehicle-workspace-and-billing) | Implemented — acceptance pending | Authorized local workspace, proposed P2 | A/G | Credit local evidence; deployed acceptance pending |
| [UVW-08](MASTER_PENDING_ITEMS_REGISTER.md#unified-vehicle-workspace-and-billing) | Implemented — acceptance pending | Authorized local workspace, proposed P1 | A/G | Credit local evidence; deployed acceptance pending |
| [UVW-09](MASTER_PENDING_ITEMS_REGISTER.md#unified-vehicle-workspace-and-billing) | Implemented — acceptance pending | Authorized local workspace, proposed P1 | A/G | Credit local evidence; deployed acceptance pending |
| [UVW-10](MASTER_PENDING_ITEMS_REGISTER.md#unified-vehicle-workspace-and-billing) | Partially implemented | Step 43.6 candidate, proposed P1 | C | Credit existing work; use register acceptance criteria and master-prompt scope |
| [UVW-11](MASTER_PENDING_ITEMS_REGISTER.md#unified-vehicle-workspace-and-billing) | Deferred | Separate owner approval | C | Preserve deferral or existing explicit authorization gate |
| [UVW-12](MASTER_PENDING_ITEMS_REGISTER.md#unified-vehicle-workspace-and-billing) | Deferred | Separate owner approval | C | Preserve deferral or existing explicit authorization gate |
| [MIG-01](MASTER_PENDING_ITEMS_REGISTER.md#bidirectional-gps-migration) | Open | Step 43.6 candidate, proposed P1 | C | Candidate; confirm local scope, hardware and partner gates |
| [MIG-02](MASTER_PENDING_ITEMS_REGISTER.md#bidirectional-gps-migration) | Open | Step 43.6 candidate, proposed P1 | C | Candidate; confirm local scope, hardware and partner gates |
| [MIG-03](MASTER_PENDING_ITEMS_REGISTER.md#bidirectional-gps-migration) | Open | Step 43.6 candidate, proposed P1 | C | Candidate; confirm local scope, hardware and partner gates |
| [MIG-04](MASTER_PENDING_ITEMS_REGISTER.md#bidirectional-gps-migration) | Open | Step 43.6 candidate, proposed P1 | C | Candidate; confirm local scope, hardware and partner gates |
| [MIG-05](MASTER_PENDING_ITEMS_REGISTER.md#bidirectional-gps-migration) | Open | Step 43.6 candidate, proposed P1 | C | Candidate; confirm local scope, hardware and partner gates |
| [MIG-06](MASTER_PENDING_ITEMS_REGISTER.md#bidirectional-gps-migration) | Open | Step 43.6 candidate, proposed P1 | C | Candidate; confirm local scope, hardware and partner gates |
| [MIG-07](MASTER_PENDING_ITEMS_REGISTER.md#bidirectional-gps-migration) | Open | Step 43.6 candidate, proposed P2 | C | Candidate; confirm local scope, hardware and partner gates |
| [UI-IMP-11](MASTER_PENDING_ITEMS_REGISTER.md#ui-and-timezone-follow-through) | Open | AWS UI follow-through, unassigned | D | Credit existing work; use register acceptance criteria and master-prompt scope |
| [GPS-MOTION-01](MASTER_PENDING_ITEMS_REGISTER.md#ui-and-timezone-follow-through) | Requires investigation | Step 43.6 Batch B candidate | D | Recover evidence or policy before expanding scope |
| [VEH-ON-BEHALF-01](MASTER_PENDING_ITEMS_REGISTER.md#ui-and-timezone-follow-through) | Requires reconciliation | Step 43.6 candidate | C | Recover evidence or policy before expanding scope |
| [TZ-01](MASTER_PENDING_ITEMS_REGISTER.md#ui-and-timezone-follow-through) | Implemented — verification pending | Immediate correction, AWS deployment and owner acceptance pending | A/F | Credit local evidence; deployed acceptance pending |
| [LOCAL-MIG-01](MASTER_PENDING_ITEMS_REGISTER.md#local-database-upgrade) | Implemented | Local upgrade follow-through | A/F | Credit existing work; use register acceptance criteria and master-prompt scope |

## Approved Batch B operational rules

Product Owner approval supersedes the earlier proposal and decision gates for the following eight rules. Software implementation and external evidence remain separately tracked. Existing priorities and all 162 references are retained.

- **FLT-07 operational utilization.** Use eligible Asia/Karachi vehicle-days. A verified utilized day requires actual movement under the existing trusted telemetry and trip definitions. Divide verified utilized days by sufficiently observed eligible days. Count verified non-utilized and insufficient days separately. Evaluate as-of lifecycle, archival dates and installation intervals, including historical intervals of vehicles archived later. For an in-progress day, use elapsed eligible intervals only. UTC timestamps remain authoritative. Capacity and live connectivity remain separate.
- **FLT-01/07 coverage.** Divide sufficiently observed eligible days by all eligible days. Use verified cadence, applicable tracker state, communication and GPS observations over the eligible intervals. Unknown cadence, isolated fixes and offline time cannot prove continuous observation. Withhold the KPI below 80%, show observed utilization and actual coverage at 80% through less than 100%, and show verified utilization at complete coverage. Preserve counts even when withholding the percentage. A material threshold change requires owner approval.
- **FLT-13/28 active incidents.** Distinguish recorded events, confirmed active, acknowledged, resolved and uncertain current conditions. Acknowledgement leaves the condition open. Connectivity, overspeed and prohibited geofence conditions may open and clear on trustworthy corresponding evidence. Preserve event history and notification cooldowns, scope every transition to tenant and installation, deduplicate, protect permissions, audit changes and reject stale or reordered transitions.
- **FLT-26/28 overspeed.** A valid fresh fix must breach an applicable configured rule on the correct installation. Order confirmed incidents by configured severity with deterministic ties. Retain recorded-alert ordering and fallback. Stale speed is last-known information. Existing rule resolution carries forward where defined. Overlapping scopes with no established outcome remain an implementation gate.
- **FLT-02 driver attribution.** Attribute only when one trustworthy assignment covers the complete verified trip. Mid-trip handoffs, overlaps, gaps and unreliable imports leave the trip unattributed. Preserve vehicle history, including archived vehicles. Scope reads by tenant, vehicle and historical intervals.
- **FLT-02 driver statistics.** Use verified trip count, distance, driving and idle duration, supported confirmed events and disclosed observation coverage. Normalize only against reliable nonzero exposure and show underlying counts. Composite scoring, unsupported classifications and rankings remain deferred.
- **FLT-03/22 fuel.** Approve labeled manual transactions and verified sensor observations. Capture vehicle, fill date, quantity, cost, relevant unit price and optional notes with scoped audited corrections. Purchases are separate from consumed fuel. Efficiency requires reliable consumed fuel and distance. Sensor mappings require evidence. Estimation formulas and unsupported anomaly claims remain excluded.
- **FLT-05 trip categories.** Approve manual Unclassified, Business and Personal labels with stable trip identity, scoped authorized changes, audit, relevant filters, summaries and exports. Support authorized reasons and notes, with tags only where already approved. The classified metadata leaves GPS evidence and installation boundaries intact. Automatic classification remains excluded.

### Local continuation after dece3c5

The calculation foundation in `backend/src/services/operational-metrics.js` implements the approved utilization arithmetic, coverage gate and whole-trip assignment rule for trusted inputs. Its companion `backend/test/operational-metrics.test.js` verifies below, exactly at and above 80%, complete, zero and unavailable cases, and interval boundaries, tenant/vehicle scope, overlaps and handoffs. With process isolation disabled, the combined operational-metrics and report run passed 15/15 in 0.88 s, zero skipped. The initial isolated runner was unable to spawn a subprocess in the sandbox. Syntax and Git whitespace passed. There is no migration or customer-facing behavior change in this slice. Coverage eligibility and cadence signals still need a trusted backend feed. Trip attribution needs the authorized report join and driver statistics integration. Browser verification of the published assignment selector remains pending.

Next, wire tenant-scoped assignment intervals into trusted reports and build verified driver statistics. Then add manual fuel records and trip metadata with ordered migrations, schema preflight and disposable existing-schema upgrades. Implement cadence-aware eligibility before displaying utilization. Add incident state transitions against trusted provider evidence while retaining the existing notification engine. Fleet reporting retains the ten-vehicle limit and prior external load gates. Billing quantity, sharing and other unrelated gates remain open. No additional commit is authorized.

### Driver Activity integration after 7ef436e

FLT-02 now exposes a Business Driver Activity report using existing Reports vehicle and date filters and the same trusted trips and stops as GPS history. The route inherits the existing tenant session and permission checks, applies its own Business gate, bounds assignment reads, rechecks report scope, and evaluates tenant-matched assignment intervals. Whole-trip coverage is required. The view discloses unattributed trips and stops, trips contributing usable GPS distance, partial distance, observed idle where supported and ignition observation duration. Trip duration means an attributed verified trip interval. It does not imply continuous motion. No score or unsupported driving event is generated. Existing reports and exports keep their current behavior. No migration is needed.

- Targeted operational metrics, driver activity and report tests passed 16/16 in 0.55 s with zero skips. A first combined run exposed that importing the database-backed report service before the existing provider mocks contaminated that runner's module cache. The pure statistics aggregation now loads independently and the final combined run passed.
- Fresh disposable Step 42 HTTP passed 9 TAP results, zero failures or skips in 10.64 s. The test uses the real assignment query, valid and shortened historical assignments, Personal rejection and anonymous rejection. The disposable database used existing migrations and the cluster was stopped.
- Focused isolated Chrome passed 1/1 in 3.38 s, zero skips. Verified All, Current and Completed assignment filters, attributed report numbers, Light desktop and Dark mobile layout. Production build compiled in 2.20 s. Frontend ESLint passed after simplifying export button rendering. Syntax and Git whitespace passed.
- Report omissions and assignment coverage are shown. Confirmed driving events need a time- and installation-scoped event join with reliable provenance. Temporal observation coverage, cadence and actual hardware behavior remain outside this release slice.

Local inventory is `backend/src/routes/vehicle-reports.routes.js`, `backend/src/services/driver-activity.js`, `backend/src/services/operational-metrics.js`, `backend/test/driver-activity.test.js`, `backend/test/step42-auth.integration.test.js`, `backend/test/step42-navigation.browser.test.js`, `frontend/src/pages/VehicleReportsPage.jsx`, `MASTER_PENDING_ITEMS_REGISTER.md` and this progress document.

Resume with historical eligible intervals and a cadence evidence contract for utilization. Where cadence is unverified, preserve the insufficient-coverage state and the ten-vehicle trip snapshot. Manual fuel records and trip metadata can proceed independently with ordered migrations, preflight and upgrade verification. Active incidents need trustworthy clearing evidence and overlapping-rule reconciliation. All eight approved decisions remain in force. No additional commit is authorized.

### Manual Fuel Purchases after 8f904f6

Reports now links to Fuel Purchases at /reports/fuel. Tenant vehicle read/write permissions govern browsing and correction. Customers can record dated litre purchases, costs, currency and notes. Cost per litre is derived from recorded cost and quantity. Existing currency precision rules apply. Date and vehicle filtering applies before totals or pagination. Totals separate currencies. Scoped CSV exports are capped at 2,000 records and neutralize leading spreadsheet formula characters in labels and notes. Revision-checked corrections and prior-value audit entries are written atomically. The view discloses the latest 100 revisions. Creation requires a current vehicle. Existing archived-vehicle purchases remain readable and may be corrected in place.

Migration 021 is additive and required before application startup. Updated the read-only schema preflight and local upgrade instructions. The disposable database rejected schema through 020, preserved a pre-existing vehicle across 021, and then passed preflight and 10 HTTP TAP results in 10.58 s (zero failed or skipped). The PostgreSQL fixture was stopped. The HTTP tests cover tenant boundaries, write permissions, exact amount validation, multi-currency summaries, CSV safety, audited corrections and stale revision rejection.

Focused Chrome passed 1/1 in 3.40 s with zero failures or skips. It covered navigation from Reports, creation, correction history, read-only Viewer controls, Light desktop and tablet, and Dark mobile. The first browser attempt stopped at a fixture syntax error before running tests. Production build compiled in 2.44 s, the final Chrome fixture compiled in 2.10 s, and ESLint, JavaScript syntax and Git whitespace passed. Screenshots are in `D:/Excluded/CRM/sna-fleet/web-fuel-20261219/`.

The twelve-file unstaged inventory is `COMPREHENSIVE_WEB_PLATFORM_IMPLEMENTATION.md`, `LOCAL_DATABASE_UPGRADE.md`, `MASTER_PENDING_ITEMS_REGISTER.md`, `backend/database/021_manual_fuel_purchases.sql`, `backend/src/app.js`, `backend/src/routes/fuel.routes.js`, `backend/src/scripts/check-database-schema.js`, `backend/test/step42-auth.integration.test.js`, `backend/test/step42-navigation.browser.test.js`, `frontend/src/App.jsx`, `frontend/src/pages/FuelPurchasesPage.jsx` and `frontend/src/pages/VehicleReportsPage.jsx`. Existing AWS artifacts remain outside this inventory. All 162 original register references remain.

No fuel consumption, efficiency, estimates or sensor integration is inferred from purchase records. Continue next with stable trip classification metadata and its migration, report filtering and exports. Verified driver events, cadence-aware utilization, fleet aggregation and incident lifecycle remain open under the approved rules. No additional commit or deployment is authorized.

### Manual Trip Classification after c326832

Coding agent handover: the interrupted Codex session had committed and pushed the fuel checkpoint as c326832. The working tree had no tracked changes and no trip classification work, so this slice started fresh. The original Codex continuation prompt was not available to the new agent; scope came from this document, the register and the approved FLT-05 rule.

FLT-05 implements the approved manual Unclassified, Business and Personal labels for Business and Personal customers.

- **Stable identity.** The verified report ID was a SHA-256 over vehicle, installation, provider boundary positions and trip times, but the installation component was PostgreSQL `timestamptz::text`, which depends on the session time zone. The office fixture cluster defaults to Asia/Karachi while deployment hosts may use UTC. The ID now hashes the normalized installation instant, so persisted classifications survive time zone differences. The ID still changes with the installation, the boundary positions or the trip times. Trip detail and playback links are transient and unaffected. A trip served from completed installation history keeps the same identity.
- **Writes.** `PUT /api/reports/trips/:id/classification` needs `vehicles:write` (tenant_admin, manager), one vehicle and a date range. It validates input before provider I/O, re-fetches the authorized dataset (including the post-I/O access recheck), and only accepts an ID matching a verified trip. The tenant, vehicle and trip bounds come from that verified trip, not from client input. Revision 0 creates; otherwise the current revision is required, and stale or concurrent saves return 409. Unchanged saves create no revision. Each change writes the new values and the prior values to an audit row in the same transaction. Archived vehicles that remain in report scope can be classified, consistent with preserved history.
- **Reads.** Trips, mileage and activity reports add classification fields to verified trips before category filtering, summaries, pagination and exports. The response carries per-category trip count, distance, duration and partial-distance flags over all verified trips. It also discloses classified trips in the period that no longer match a verified provider trip. Stops reject a category filter, and stop totals are never category-filtered. Driver Activity rejects a category filter. `GET .../classification/history` returns tenant-scoped audit entries (latest 100, actor name).
- **Exports.** CSV, XLSX and PDF trip exports add Category and Reason columns; Notes appear in CSV and XLSX only, to keep the PDF legible. Metadata rows give the filter, the per-category totals and the unmatched count. User text uses the existing formula neutralization.
- **UI.** Reports adds a Trip category filter for trips, mileage and activity, a Trip categories summary with the unmatched notice, a Category column, and a classification panel. Writers see a form plus history; viewers see the current label and history only. GPS evidence, trip boundaries and installation records are never modified. Tags, automatic classification and new taxonomy values remain excluded.

Migration `022_trip_classifications.sql` is additive and must be applied before the new backend starts. Schema preflight and [local upgrade](LOCAL_DATABASE_UPGRADE.md) instructions cover it.

| Verification | Result |
|---|---|
| `node --experimental-test-isolation=none --test backend/test/vehicle-reports.test.js backend/test/trip-classification.test.js backend/test/driver-activity.test.js backend/test/operational-metrics.test.js backend/test/vehicle-telemetry.test.js` | 23 passed, 0 failed or skipped, 0.95 s. Covers identity independence from time zone text, installation and vehicle binding, input bounds, vehicle-matched merge, category summaries, and classified CSV, XLSX and PDF exports with formula neutralization. |
| Disposable PostgreSQL 16.1, loopback port 55493, migrations except 002 | Seeded a vehicle on the 021 schema. Preflight exited 1 listing exactly the four missing 022 prerequisites. Applied 022; preflight exited 0 and the vehicle was preserved. `STEP42_INTEGRATION=1` HTTP passed 10 TAP results, 0 failed or skipped, 17.21 s. Covers viewer 403, foreign-tenant 404, anonymous 401, invalid category and reason 400, stale revision 409, unknown and malformed trip 404, unchanged no-op, audit previous values and actor, stored vehicle and bounds, foreign-tenant history isolation, category filters, mileage summary, stop and driver-report rejection, classified CSV, identity surviving installation completion, and unmatched disclosure after the provider trip disappears. Cluster stopped. |
| Chrome, `SNA_TRIP_CLASSIFICATION` with same-origin build | 1 passed, 0 failed or skipped, 4.77 s. Manager classifies, corrects and sees history; table refresh; Business and Personal filters, with the request parameter checked; unmatched notice; viewer sees read-only label and history. Light 1440, Dark 390 and Light 768 with no page overflow. Light desktop and Dark mobile screenshots were inspected. |
| Frontend production build (`VITE_API_BASE_URL=/api`), ESLint, backend `node --check`, `git diff --check` | Passed. Vite compiled in 2.63 s and ESLint took 39.17 s. |

#### Reconciliation against the original FLT-05 requirements

The Product Owner restated the original requirements; each was checked against the code and the evidence above.

- **Categories:**
  - Unclassified is the default: no row, revision 0.
  - Business and Personal are the only other values. There is no mandatory category and no automatic classification.
- **Changes:**
  - Authorized assignment and correction require `vehicles:write`.
  - Stale revisions return 409, and the audit keeps previous values with the actor.
- **Reasons, notes and tags:**
  - Reasons are optional free text (up to 200 characters). No predefined reason list is documented or approved, so none was invented.
  - Notes are optional, up to 500 characters.
  - Tags were not previously approved and are not implemented.
- **Views and exports:** filters, summaries and export fields are in place. Viewers are read-only in both the API (403) and the UI.
- **Tenant isolation:** writes, reads and history are tenant-scoped, and foreign tenants get 404 or empty history.
- **Driver attribution:** Driver Activity behavior is unchanged and rejects a category filter.
- **GPS evidence is never modified:**
  - Classification only appends `category*` fields to the response; a unit test asserts that every GPS-derived field is identical and the input is not mutated.
  - No telemetry, trip, route, timestamp, distance, duration or installation record is written.

Stable identity:

- **Same ID:**
  - Repeated requests.
  - Different or wider date ranges (unit).
  - Different vehicle filters, because the ID has no request-scope input.
  - Completed installations after GPS device removal (HTTP).
  - Archived vehicles, which stay readable and correctable (HTTP).
  - Database session time zone text (unit).
- **New ID:** a different installation, vehicle, or delayed provider data that changes trip boundaries (unit and HTTP).
- **Unmatched labels:** when the ID changes, the old label is never transferred. It is kept in storage and reported only as unmatched, outside category totals (HTTP). The same applies when historical provider data disappears (HTTP). An outage returns 502 rather than a partial report.
- **Effect of the time zone correction on old IDs:** report trip IDs were never persisted before migration 022. They were used only for transient route-detail requests within one loaded report. No stored identifier or existing consumer is invalidated.

No material defect was found. Telemetry safeguards are unchanged.

Reconciliation verification:

- The same unit command passed 23 tests, 0 failed or skipped, in 0.70 s. It adds the window-invariance, boundary-change and GPS-field-preservation assertions.
- Fresh disposable PostgreSQL HTTP (upgrade from 021 again) passed 10 TAP results, 0 failed or skipped, in 16.98 s. It adds the archived-vehicle and boundary-change assertions. The cluster was stopped.
- The frontend was unchanged, so the earlier Chrome evidence still applies.

Evidence is in `D:/Excluded/CRM/sna-fleet/web-trip-classification-20261219/`: `http-*.txt`, `postgres-*.log`, `chrome.txt` and `trip-classification-*.png`. The first fixture attempt hung because `pg_ctl` inherited a PowerShell pipe; it was stopped before any test ran. The second exited at the expected preflight failure because PowerShell treated stderr as terminating. Neither produced test results. All runs used mocked provider data, with no Traccar, physical tracker or AWS access. The full baseline regression was not rerun; unchanged areas keep their prior evidence.

Local unstaged inventory (no commit authorized):

- `backend/database/022_trip_classifications.sql` (new)
- `backend/src/services/trip-classification.js` (new)
- `backend/test/trip-classification.test.js` (new)
- `backend/src/routes/vehicle-reports.routes.js`
- `backend/src/services/vehicle-reports.js`
- `backend/src/services/report-export.js`
- `backend/src/scripts/check-database-schema.js`
- `backend/test/vehicle-reports.test.js`
- `backend/test/step42-auth.integration.test.js`
- `backend/test/step42-navigation.browser.test.js`
- `frontend/src/pages/VehicleReportsPage.jsx`
- `COMPREHENSIVE_WEB_PLATFORM_IMPLEMENTATION.md`
- `MASTER_PENDING_ITEMS_REGISTER.md`
- `LOCAL_DATABASE_UPGRADE.md`

The six original AWS artifacts remain untracked or ignored and outside this inventory. All 162 register references and the eight approved decisions are retained.

**Exact resume point.**

1. Get Product Owner approval for this fourteen-file checkpoint commit and push. Apply migration 022 to the office development database per the upgrade guide; the running office backend needs it before trip reports work.
2. Resume Batch B with independently supported work under the approved rules:
   - Utilization requires a trusted cadence evidence contract and historical eligibility intervals; until then, preserve insufficient coverage.
   - Active incidents need trustworthy clearing evidence and reconciliation of overlapping rules.
   - Verified driver events need a time- and installation-scoped provenance join.
   - Fleet aggregation keeps the ten-vehicle snapshot and its external load gates.

   Billing quantity, sharing, catalog licensing, AWS and native work keep their existing gates.
