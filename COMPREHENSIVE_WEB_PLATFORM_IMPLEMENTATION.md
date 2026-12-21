# Comprehensive remaining web platform implementation

## Published checkpoint

The Product Owner approved checkpoint one. Commit a59e3507af036f6d24f8c9f9bf56372c7266df6e was pushed to origin/main and the actual remote hash matched. The Product Owner then approved the 11-file daily operations and forwarding checkpoint. Commit 128674dbe8e314db18f91bff07a807662089a98d was pushed to origin/main. An independent remote query returned the same hash as local main. The next approved 11-file capacity and recorded-alert ordering checkpoint was pushed as fe7bd800beb2b0f54451cf5a9039dc607a04e214. Local main and the actual remote main were independently verified at that commit. The Product Owner approved the four-file fleet reporting verification checkpoint, published as c711a9fa895399209df1bdb6d3c74bac86a7ca19. The actual GitHub main ref matched local main after publication. The approved four-file Driver Assignment History checkpoint was published as dece3c5c51a4b58fb47302d8517564ad6b50ac2b. Actual origin/main matched local main. The five-file operational foundation was approved and published as 7ef436e6dfb9ed51b6b421430b59d07877b5c98b. Actual GitHub main matched local HEAD. The nine-file Driver Activity checkpoint was published as 8f904f6555c7b3feb846dae987303318ee8de134. GitHub main independently matched local HEAD. The approved twelve-file Manual Fuel Purchases checkpoint was published as c326832108e63641d67d1aed71fab1abfd9f2f2d; a later `git ls-remote` confirmed GitHub main at that hash. After the FLT-05 reconciliation, the approved fourteen-file Manual Trip Classification checkpoint was published as dc53140ea0ee71f4c779ef78f6df5855b0e90396 by a fast-forward push from c326832. `git ls-remote` confirmed GitHub main matched local HEAD. Under the 19 December 2026 directive, d4763cf (dashboard key fix) and 613d3fb (Batch B utilization, incidents and driver statistics) were pushed and verified on the remote. The fleet-wide slice aggregation, the new register entries and the Batch C–G classification follow in a separate commit.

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
| DEMO-READY-01 | Product familiarization and client demo readiness | After Batch G closes and before Step 43.7. Guided walkthrough for all six roles, exact login paths, realistic demo data, benefits and objection handling, 5/20/60-minute scripts, and explicit labelling of functional, simulated, deferred and externally dependent capabilities. Not a regression cycle. Mobile extension after Step 43.7. [Register](MASTER_PENDING_ITEMS_REGISTER.md#requirements-registered-19-december-2026). |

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

### Post-publication operations on 19 December 2026

- **Publication.** dc53140 contains exactly the fourteen files above. No unrelated files, evidence, backups or AWS artifacts were included.
- **Office migration 022 was not applied, because its prerequisite failed.** The target was verified as the local loopback instance (127.0.0.1:5433, database `sna_fleet`, role `sna_fleet_app`, PostgreSQL 16.1, the office `D:/Tools/PostgreSQL/16` server, not AWS).
  - The schema has 018–020 (`reseller_audit.lifecycle_details`, `vehicle_completed_installations`, `vehicles.archived_at`) but **not 021**: `fuel_purchases` and `fuel_purchase_audit` are absent.
  - The read-only preflight lists the 021 and 022 prerequisites as missing.
  - The upgrade procedure requires a consistent schema through 021 before 022. The authorization covered 022 only and excluded unrelated migrations, so no schema change was made.
  - A pre-change backup was still taken and verified, and is retained: `D:/Excluded/CRM/sna-fleet/SNA-Database-Backups/sna_fleet_before_022_20261219-040755.backup`, 226,768 bytes, SHA-256 `5690C3BB133CC5B641521201C620B4B5DFDE6539D2DE130F1CD7441A076FBA55`. `pg_restore --list` succeeds with 460 entries, including 54 table-data entries, among them vehicles.
  - Consequence: the running office backend has not had the fuel tables since c326832, and now lacks the trip classification tables, so Fuel Purchases and trip-based reports fail there until 021 and 022 are applied. `npm run dev` and `npm start` would stop at the preflight; the currently running nodemon process restarted without it.
  - Next step: Product Owner authorization to apply 021 and then 022 in order, reusing or refreshing this backup.
- **Leftover process PID 25420.** It was positively identified as the abandoned Codex-launched UVW Chrome verification run from 18 December 2026, 18:15. Its chain was `codex.exe` app-server → PowerShell wrapper (PID 24704, with `SNA_UVW` and the `uvw-20261218` evidence directory) → `node --test backend/test/step42-navigation.browser.test.js`. It had no Chrome child, and only its fixture server was listening on 127.0.0.1:50811, owned by the office user. Only PID 25420 was stopped; its wrapper exited on its own, the port was released, and the Codex extension host was left running.

### Operational utilization after dc53140 (FLT-07, FLT-01 headline) — local, uncommitted

This implements the approved FLT-07 and FLT-01/07 coverage rules. It is not committed: commits and pushes need separate Product Owner approval.

**Model.**
- `GET /api/reports/utilization` evaluates every eligible Asia/Karachi vehicle-day for the authorized, bounded report scope (ten vehicles, 31 days). It requires whole Karachi days and rejects trip-category filters. The tenant is derived from the token, and access is rechecked after provider I/O, as in other reports.
- Eligibility comes from the current installation and every completed installation, clipped by vehicle archival and by the current time. An in-progress day uses only the elapsed eligible interval. UTC instants stay authoritative.
- A day is **insufficient** if any segment matches a reason. Reasons, in precedence order:
  - telemetry unavailable;
  - reporting cadence not verified, or verified only after the segment starts;
  - an observation gap (between validated fixes or at either segment edge) longer than the verified maximum report interval;
  - when no movement was verified, a provider trip the trusted normaliser could not verify.
- Otherwise a day is **utilized** when a verified trip overlaps it, or **not utilized** when it was observed without movement. Isolated fixes, offline time and unknown cadence never prove observation, and missing telemetry is never counted as non-use.
- Coverage = observed ÷ eligible days. Below 80% the percentage is withheld and all counts remain. From 80% to below 100% it is shown as observed utilization with the actual coverage, rounded down. At 100% it is verified utilization. Tracking-capacity utilization stays separate.

**Cadence evidence contract.**
- Migration 023 adds `verified_max_report_interval_seconds` (10–86,400 s), `cadence_effective_from` and `cadence_evidence` (10–500 characters) to `gps_devices`, all three or none.
- Only an SNA platform administrator can record or clear them, through `PUT /api/platform/devices/inventory/:id/cadence` and the "Verified Reporting Cadence" form in Device Details. The effective time must be in the past, and the form takes an Asia/Karachi day. Each change is audited as a `gps_device_events` `edited` entry with previous and next values.
- No values are seeded. Every real device-day therefore remains insufficient until SNA verifies the tracker configuration, including parked and ignition-off heartbeats.

**Interface.**
- Reports adds a Utilization tab: headline, per-vehicle table and vehicle-day evidence table. It has no export, and its result does not page.
- The dashboard trip snapshot loads today's headline for the same vehicles, on request only, with its own loading and error states.
- Both work in Light and Dark at desktop, tablet and mobile widths.

**Defects found during browser verification, fixed.** Both predate this work: they fail identically at dc53140.
- `DashboardPage` gave `VehicleCapacity` and `DailyOperations` the same sibling key. A key change after mount left a stale capacity panel, so it showed twice.
- `DeviceInventoryPage` gave `DeviceForm` and `DeviceHistory` the same `key={revision}`. Every successful device mutation left a stale second edit form.
- Distinct key prefixes fix both. The default browser path had also stopped at the Fleet Operations assignment drawer: filters added in dece3c5 meant two Tab presses no longer reached "Load More Assignments". The step now tabs until it is reached (at most eight presses).

**Verification.**
- Backend units: 27 passed (operational utilization, operational metrics, vehicle reports, trip classification). Frontend units: 7 passed.
- Disposable PostgreSQL 16 with migrations through 023: the preflight fails before the upgrade, listing the cadence and trip items, and passes after it; the seeded vehicle is preserved. HTTP suite: 10 passed. It covers the unproven day, aligned-range and category rejection, personal and anonymous refusal, tenant tokens refused by the cadence endpoint, validation, sparse fixes → observation gap, dense one-minute fixes → utilized at 100%, a gap → observation gap, clearing, and audited previous/next values.
- Chrome, `SNA_UTILIZATION`: withheld and observed states, request parameters, the dashboard headline, platform record and clear with the Karachi boundary `2025-12-31T19:00:00.000Z`, and a single device form. Three consecutive passes. Also passing: the full default browser suite (80.5 s), Batch B ×3, trip classification and fuel.
- Vite build, ESLint, `node --check` and `git diff --check` passed.
- Evidence: `D:/Excluded/CRM/sna-fleet/web-utilization-20261219` (`utilization-report-*`, `utilization-dashboard-*`, `utilization-cadence-*` screenshots and Chrome logs). This is simulated telemetry, not provider or physical tracker acceptance.

**Changed files (uncommitted).**
- New:
  - `backend/database/023_tracker_cadence_evidence.sql`
  - `backend/src/services/operational-utilization.js`
  - `backend/test/operational-utilization.test.js`
  - `frontend/src/components/operational-utilization.js`
  - `frontend/src/components/OperationalUtilization.jsx`
  - `frontend/test/operational-utilization.test.js`
- Modified:
  - `backend/src/routes/vehicle-reports.routes.js`
  - `backend/src/routes/platform-device.routes.js`
  - `backend/src/services/vehicle-reports.js` (observation evidence on request only)
  - `backend/src/services/operational-metrics.js`
  - `backend/src/scripts/check-database-schema.js`
  - `backend/test/vehicle-reports.test.js`
  - `backend/test/step42-auth.integration.test.js`
  - `backend/test/step42-navigation.browser.test.js`
  - `frontend/src/pages/VehicleReportsPage.jsx`
  - `frontend/src/components/DailyOperations.jsx`
  - `frontend/src/pages/DashboardPage.jsx`
  - `frontend/src/pages/platform/DeviceInventoryPage.jsx`
  - `COMPREHENSIVE_WEB_PLATFORM_IMPLEMENTATION.md`
  - `MASTER_PENDING_ITEMS_REGISTER.md`
  - `LOCAL_DATABASE_UPGRADE.md`

### Active incidents and fresh overspeed (FLT-13/26/28) — local, uncommitted

**Model.**
- Migration 024 adds `alert_incidents` and the append-only `alert_incident_audit`.
- An incident is a current condition for one tenant, vehicle installation, rule and condition key. A partial unique index allows only one open incident per key. Recorded alerts, notifications, cooldowns and `alert_state` are unchanged.
- The alert worker maintains incidents. A "fresh" fix means the provider received it within 120 s, the same freshness definition Live Tracking uses.
  - **Overspeed:** a fresh fix above an applicable rule's limit opens or refreshes the incident. A later fix at or below the limit clears it. Buffered or stale fixes still record alerts but never confirm a condition.
  - **Prohibited geofence presence** (inside for entry rules, outside for exit rules): opens only on an observed edge confirmed by a fresh fix, never on a first observation. Later fresh fixes refresh it, and the opposite edge clears it. Native provider geofence events follow the same rules.
  - **Offline:** opens when the confirmed outage is published, either immediately or after the rule's delay. The corresponding online event clears it.
- Order and staleness: the existing per-installation position ordering rejects reordered and stale observations, and a clearing observation must be later than the latest confirming evidence.
- Each processed observation also retires that vehicle's open incidents whose installation ended, or whose rule was disabled, deleted, edited or no longer applies.
- Reads mark an open incident **confirmed** or **uncertain** (stale fix, rule or installation changed, or alert monitoring not processing).
- Acknowledgement is limited to tenant administrators and managers. It is revision-checked and audited, and it leaves the condition open.
- Overlapping applicable rules keep the existing behaviour: each rule is evaluated independently. Overlapping scopes with no established outcome remain a gate.

**Interface.**
- Alerts has an Incidents tab: open and resolved views, vehicle filter, condition text, Acknowledge for writers, and the audited history.
- Live Tracking's roster order "Needs attention first" (formerly "Recorded alerts first") puts vehicles with confirmed incidents first: configured severity, then the longest running, then id. The rest keep the recorded-alert ordering, which is also the fallback when incident status is unavailable.
- Rows show a severity incident badge.
- Corrupted "?" characters in the previous attention status text were replaced.

**Verification.**
- Backend units: 33 passed. Frontend units: 37 passed.
- Disposable PostgreSQL 16:
  - The preflight fails before 024, listing the four incident items, and passes after it. The pre-existing vehicle and recorded event are preserved.
  - HTTP integration: 11 passed (19.2 s). The new subtest drives the real worker through the forwarding endpoint and covers:
    - a buffered breach → event only;
    - a fresh breach of two overlapping rules → two incidents in severity order;
    - duplicate and reordered fixes ignored;
    - acknowledgement: viewer 403, other tenant 404, stale revision 409, extra field 400, success, then repeat 409;
    - a partial clear;
    - audited history;
    - tenant isolation;
    - rule edit → uncertain, then retired as rule changed;
    - offline opened by an outage and cleared by online.
- Chrome, `SNA_INCIDENTS`: open, acknowledged, uncertain and resolved views; viewer read-only; roster order and badge; fallback during an incident-status outage. It passed first time.
- Regression runs passed: default suite (82.2 s), Batch B, utilization and trip classification.
- ESLint, `node --check` and `git diff --check` passed.
- Evidence: `D:/Excluded/CRM/sna-fleet/web-incidents-20261219`. This is simulated telemetry, not provider or physical tracker acceptance.

**Changed files (uncommitted, in addition to the utilization checkpoint).**
- New:
  - `backend/database/024_alert_incidents.sql`
  - `backend/src/services/alert-incidents.js`
  - `backend/test/alert-incidents.test.js`
  - `frontend/src/components/alert-incidents.js`
  - `frontend/test/alert-incidents.test.js`
- Modified:
  - `backend/src/services/alert-worker.js`
  - `backend/src/routes/alerts.routes.js`
  - `backend/src/scripts/check-database-schema.js`
  - `backend/test/step42-auth.integration.test.js`
  - `backend/test/step42-navigation.browser.test.js`
  - `frontend/src/pages/AlertsPage.jsx`
  - `frontend/src/pages/LiveTrackingPage.jsx`
  - `frontend/src/pages/live-tracking.css`
  - `frontend/src/pages/vehicle-attention.js`
  - the three persistent documents

### Driver telemetry statistics (FLT-02) — local, uncommitted

- Driver Activity now includes the one supported confirmed driving event: FLT-26 overspeed incidents.
  - An incident counts for a driver only when its opening fix falls within one of that driver's attributed verified trips (whole-trip, single-assignment attribution, unchanged).
  - Overlapping rules opened by the same fix count once.
  - Openings outside attributed trips are disclosed as unattributed.
  - The query is tenant- and vehicle-scoped and bounded to 10,000 openings (413 beyond that). Access is rechecked after provider I/O.
- The rate per 100 km appears only when every attributed trip has complete, nonzero GPS distance. Otherwise it shows "Unavailable" with the underlying counts.
- The disclosure states that incidents depend on forwarded telemetry, so zero is not proof of compliance, and that other driving events are unsupported. Composite scores and rankings remain deferred.
- Verification:
  - Backend units: 35 passed, including boundary, overlap, unassigned-vehicle, partial-distance and zero-exposure cases.
  - Disposable PostgreSQL HTTP: 11 passed (19.8 s). The incident subtest checks that two overlapping rules opened by one fix count as one unattributed incident.
  - Chrome `SNA_DRIVER_ACTIVITY` passed, with Light 1440 and Dark 390 screenshots in `D:/Excluded/CRM/sna-fleet/web-driver-overspeed-20261219`.
  - ESLint and `git diff --check` passed.
- Files:
  - `backend/src/services/operational-metrics.js`
  - `backend/src/services/driver-activity.js`
  - `backend/test/driver-activity.test.js`
  - `backend/test/step42-auth.integration.test.js`
  - `backend/test/step42-navigation.browser.test.js`
  - `frontend/src/pages/VehicleReportsPage.jsx`
  - the register

### FLT-01 installation-heavy query plan

- What ran: the exact `fleetDayScope` SQL with `EXPLAIN (ANALYZE, BUFFERS)`, after one warm-up execution, on a fresh disposable PostgreSQL 16 cluster with all migrations through 024.
- Fixture:
  - 22 tenants and 45,250 vehicles;
  - 42,988 installed tracker records, with 5% of vehicles archived;
  - 135,750 completed installation rows.
- Results (all shared-buffer hits):

  | Tenant | Active vehicles | Execution time |
  |---|---:|---:|
  | 250-vehicle tenant | 238 | 1.116 ms |
  | 5,000-vehicle tenant | 4,750 | 19.223 ms |

  - Both plans use the tenant indexes on vehicles and devices. Other tenants' rows are never scanned.
  - Cost is linear in the tenant's fleet size because of the exact `count(*) OVER()` and the top-N sort. The 5,000-vehicle page returned 20 installed vehicles first.
- Evidence and harness:
  - Results: `D:/Excluded/CRM/sna-fleet/web-fleet-plan-20261219/`.
  - Harness (scratchpad, not in Git): `fleet-plan-pg.ps1` and `fleet-plan.sql`.
- Remaining gate: the provider-load measurement. The documented plan requires separately authorized provider-load measurements before a fleet-wide endpoint or a raised budget. Those need a provider, but this initiative may not install Traccar locally or connect local development to AWS Traccar. The ten-vehicle snapshot and the unexposed pilot therefore remain as they are.

### UI-IMP-11 and Batches C–G gate assessment

- **UI-IMP-11 (duplicate GPS device edit forms) is resolved locally.** The cause was the duplicate sibling key found during utilization verification; no surface was removed. The register now marks it "Implemented — acceptance pending".
- Every other open item in Batches C–G still depends on a decision or authorization this initiative does not hold:
  - **Batch C:** UVW-10 billing quantity basis, subscription conversion policy, location sharing (actors, disclosure, expiry, revocation), and MIG-01–07 import scope with provider and device cooperation.
  - **Batch D:** catalog asset licensing, Tenant/Reseller search scope (FLT-11), the FLT-17 panel decision, and additional FLT-06 event sources.
  - **Batch E:**
    - AWS-PUB-03 needs a reviewed proxy trust boundary.
    - AWS-DEP-15 and AWS-DEP-16 need provider and device traces.
    - Step 44 freshness work depends on the performance gate.
  - **Batch F:** sanitized-bundle reuse is blocked by AWS-DEP-05 and AWS-DEP-06. Email sender and domain, on-host execution, tracker ingress and cloud resources need authorization.
  - **Batch G:** it is the consolidated cycle, and it should start only after the gated items are decided or explicitly deferred.
  - **Requires reconciliation:** BUG-01–03, UI-IMP-04 and UI-IMP-09 need the original reproductions recovered from the owner.
- No Batch C–G implementation was started without those inputs. The six original AWS artifacts are untouched.

### Batch B reconciliation (19 December 2026 directive)

Each point the directive raised was checked against the implementation. Two genuine gaps were corrected, with tests; the rest were confirmed as already implemented and were not redeveloped.

| Point | Finding |
|---|---|
| Universal 120 s freshness vs differing cadences | Opening an incident still requires the provider to receive the fix within 120 s. That limit measures transport delay, so it is right for every cadence. **Gap corrected:** the read model kept position-based incidents (overspeed, geofence presence) "confirmed" for only 120 s after the latest evidence, so a verified 300 s tracker turned "uncertain" between ordinary reports. Now the window is the verified maximum interval plus 120 s. It applies only when audited cadence evidence was effective at the evidence time. Without verified cadence it stays 120 s (`alert-incidents.js` `evidenceWindowMs`). Utilization already used the verified cadence for observation. |
| Offline opening and resolution without fresh GPS | Offline opens from a confirmed provider outage: communication time after installation, and the rule delay elapsed. It never needs GPS. It is shown as confirmed only while the alert worker is processing. **Gap corrected:** previously only the matching online event cleared it, so a lost online event left the vehicle "confirmed offline" while positions kept arriving. Now any forwarded position the provider *received* after the offline evidence clears it. A buffered position received before the outage evidence cannot. Recorded connectivity alerts and their state are unchanged. |
| Delayed and out-of-order telemetry | Per-installation position ordering rejects older and duplicate fixes. A clearing observation must be later than the latest confirming evidence. Buffered fixes record alerts but never confirm a condition. Pre-installation and future-dated telemetry is quarantined. Covered by HTTP tests. |
| Installation replacement and historical boundaries | Incidents are keyed by `installed_at` and retired as `installation_changed` on the next observation; reads show them as uncertain immediately. Utilization, trips and driver statistics use per-installation windows, including completed installations. |
| Rule changes and uncertain conditions | Rules apply only to evidence after their `updated_at`. An edited, disabled, deleted or out-of-scope rule makes its incident uncertain, and the worker then retires it as `rule_changed`. |
| Acknowledgement versus resolution | Separate. Acknowledgement is by writers, revision-checked and audited, and leaves the condition open. Only evidence, an installation change or a rule change resolves it. |
| Alert delivery, deduplication and cooldown | Unchanged. Incidents send no notifications and have no cooldown. The open-incident unique index deduplicates conditions. |
| Driver attribution, duplicate overspeed and distance completeness | Distinct opening fixes, counted only inside attributed verified trips; unattributed openings are disclosed. The rate per 100 km appears only with complete, nonzero distance. |
| Utilization coverage and 80% | Withheld below 80% with all counts shown; "observed" from 80% to below 100%; "verified" at 100%. Missing telemetry is never counted as non-use. |
| Cadence administration and audit | Recorded only by an SNA platform administrator, with an evidence note and a past effective time. Every change is audited with previous and next values. Limitation: one current value per device. A later effective time makes earlier days unverified rather than reusing superseded evidence. This is conservative, never optimistic. |

**Remaining limitation.** Suppose the online event is lost and the vehicle then goes offline again. The recorded-alert connectivity state never left "offline", so the second outage records no new alert and opens no incident. This predates incidents and belongs to recorded alert delivery. Fixing it would change existing alert deduplication, so it is left for Batch E reliability work, together with provider event-loss evidence.

**Verification.**
- Backend units: 46 passed, 0 failed, 4 skipped by their environment gates. The new unit test covers the cadence window boundaries, cadence effective after the evidence, and fast or invalid cadence.
- Disposable PostgreSQL HTTP: 11 passed (20.8 s). The incident subtest now also covers a second outage whose online event is lost: a buffered position received earlier does not clear it, and a later position clears it at its receipt time.
- No frontend change was needed.

**Office database.** Migrations 021–024 were applied on 19 December 2026 under the new authorization, with a verified backup, preserved counts, a clean backend start and read-only API checks. See [Local database upgrade](LOCAL_DATABASE_UPGRADE.md#office-application-of-021024-on-19-december-2026). The office DB had stayed at 020 because 021 was never applied, while the earlier authorization covered only 022.

### Publication on 19 December 2026

Under the 19 December directive, two commits were pushed to origin/main as a fast-forward from dc53140:
- d4763cf: the dashboard duplicate-key fix, on its own;
- 613d3fb: Batch B utilization, cadence, incidents, driver overspeed statistics, UI-IMP-11, browser harness corrections and documents.

`git ls-remote` returned 613d3fb6fb7ab407417b317caefa751d80f14eb8 for main, matching local HEAD. The two features share files (routes, schema check, integration and browser tests, report page), so they could not be split further without partial-file staging. Before pushing:
- the staged diff was scanned for credentials;
- only the five original AWS artifacts remained untracked;
- all 21 AWS artifact hashes matched the baseline taken at kickoff.

### Requirements registered and the UVW-10 collision

UVW-13, UVW-14, VEH-ICON-01, GPS-TRACE-01, VEH-IMMOB-01 and MOB-01 were added to the [register](MASTER_PENDING_ITEMS_REGISTER.md#requirements-registered-19-december-2026), which now has 168 rows. The directive's provisional "UVW-10" for onboarding collided with the existing billing-basis UVW-10. That reference keeps its meaning, and onboarding is UVW-13. No reference was removed or repurposed.

### Batches C–G classification of every outstanding entry

Seven classes; no batch is classified as a whole. "PO" means Product Owner. Each entry keeps its register status; this table only records what the next step depends on.

| Class | References and the exact decision or dependency |
|---|---|
| 1. Implemented and verified locally, acceptance pending | UVW-01–09, FLT-02, FLT-05, FLT-07, FLT-23, FLT-26, FLT-27, FLT-28, FLT-29, FLT-30, UI-IMP-11, TZ-01 and Step 43.5.4.10 (verification pending). They need Batch G consolidated verification and PO acceptance; FLT-07 and FLT-26 also need physical tracker evidence. |
| 2. Approved and independently implementable now | FLT-01 fleet-wide aggregation against simulated providers (in progress; see the next section). UVW-13 guided onboarding flow that composes the existing vehicle, allocation and registration APIs, with no permission change. VEH-ICON-01 using original in-repository icon artwork, which avoids third-party licensing, with visual acceptance in Batch G. GPS-MOTION-01 investigation with simulated cadence. Step 43.5.4.11 billing mutation verification in disposable fixtures, against the permissions defined in code. AWS-DEP-15 geocoding cache and throttling against a mocked provider (provider limits remain external). |
| 3. Approved but dependent | UVW-14: its SIM, icon, diagnostics and security panels depend on UVW-13, VEH-ICON-01, GPS-TRACE-01 and VEH-IMMOB-01. FLT-24 depends on FLT-10. FLT-32 needs real-time trip-end detection. FLT-03 efficiency needs sensor or consumption evidence. Step 44 depends on the performance gate. Step 45 UAT follows Batch G. Step 46 follows Step 45 and production infrastructure planning. MOB-01, Android and iOS belong to Step 43.7. |
| 4. Pending PO decision | UVW-10 billing basis (allocated versus utilized quantity, archived-vehicle timing). Subscription conversion scope. FLT-10, FLT-31, FLT-33, FLT-34 sharing (actors, disclosure, expiry, revocation). MIG-01–07 import scope and provider cooperation. FLT-11 Tenant/Reseller search visibility. IMG-CATALOG-01 and the vehicle image catalog (asset licensing). FLT-17 panel value. FLT-06 additional event sources. FLT-12 locales and translation ownership. FLT-13 grouping and quiet-hour policy. AUTH-R12 SNA support destination. VEH-ON-BEHALF-01 permission boundaries, which also affect UVW-13 reseller involvement and SIM capture. VEH-IMMOB-01: authorized roles, reauthentication method and the safety-evidence threshold. AWS-PUB-03 Option B trusted-proxy design. ADM-09 delegated roles. Production infrastructure planning. |
| 5. Pending external verification | Need AWS or provider access: AWS-DEP-05, 06, 07, 08, 09, 10, 11, 12, 14 and 16; AWS-PUB-04, 05 and 06; AWS-ACCEPT-01, 02 and 03.<br>Need authorized protocol and hardware evidence: FLT-18, 19, 20, 21 and 22.<br>Need provider access: GPS-TRACE-01, the FLT-01 provider-load measurement, and the Step 42.5 provider verification.<br>SMTP-DEMO-01 needs actual email delivery.<br>Need physical devices: physical handset verification, hardware GPU utilization and AUTH-V02-12.<br>Production hostname routing/proxy/TLS needs live DNS. |
| 6. Explicitly deferred | UVW-11, UVW-12, ENH-AUTH-01, UX10, UX17, UX18, advanced map redesign, inventory-wide GPS connectivity projection, Batch G Tailwind editor suggestions, and FLT-35 (P3, with lawful tile sources not assessed). |
| 7. Genuinely blocked | ORACLE-DEMO-01, blocked by provider capacity and temporarily deferred. Batch G home fixture cleanup, which can only be done on the home PC. |
| Requires historical reconciliation (evidence recovered below) | BUG-01, 02, 03; UI-IMP-01–09 audits whose original criteria are unrecovered; UX01–09, UX11, UX12, UX15, UX16, UX19; the CV series; Finance navigation; the original office reload timeout; Chrome resource failure; FLT-08 and FLT-09 investigations; AutoTel parity. |

**Recovered evidence; nothing fabricated.**
- **BUG-03 ("1 runs"):** the provisioning-attempt label was pluralized in every committed version.
  - 2736007 introduced `attemptCount === 1 ? "run" : "runs"`.
  - 2b3ae85 replaced it with `formatCount(…, "Run")` (Intl.PluralRules). `frontend/test/design-system-format.test.js` asserts 0, 1, 2 and 5.
  - So the defect cannot be reproduced from any committed source. It probably came from an uncommitted build or a different screen. The register status is unchanged until the PO confirms the screen.
- **BUG-01 and BUG-02:** the Platform GPS detail status line and the provisioning attempt and event rows use an inline " · " (U+00B7) separator, defined at `DeviceInventoryPage.jsx:23` since 2736007. No commit, document or evidence folder records the original complaint (spacing, legibility or encoding). Separately, other pages contained "?" corruption of non-ASCII characters (fixed in Live Tracking during Batch B), which suggests an encoding cause. This is a hypothesis, not a reproduction.
- **UI-IMP-04:** migration 014 documents notifications. `EnterpriseUi.jsx` and `AppShell.jsx` provide dismissible notices. No original dismissal rules were found.
- **UI-IMP-09:** no affected action or reproduction exists anywhere in the repository or Git history.

### FLT-01 fleet-wide reporting against simulated providers

**Feasibility.** Fleet-wide aggregation is feasible as bounded, resumable slices. A single request is not: provider reads, not SQL, dominate cost. The tenant-scope SQL costs 19 ms for 5,000 vehicles in the query plan above. Without a local or AWS Traccar, verification uses realistic simulated provider fixtures. It shows correctness, bounds and failure handling, not provider capacity.

**Implementation** (`vehicle-reports.js` `fleetDaySlice`, `GET /api/reports/fleet-day`):
- **Scope:** the current Asia/Karachi day for the authenticated tenant's non-archived vehicles. Tenant, session (user, active status, token version, role) and installation come from server-side context. The window is fixed by the first slice and reused by every later one.
- **Slices:** at most 20 vehicles in id order (keyset), with two vehicles, so four provider reads, in flight.
  - Each vehicle has a 10 s deadline and each slice 25 s.
  - Only a contiguous prefix of processed vehicles is committed. A vehicle cut off by the slice deadline is retried in the next slice, never skipped.
  - A genuine provider failure, timeout, invalid or oversized response is counted as unavailable.
  - One fleet slice runs per process; the shared report concurrency limit and the per-user rate limit still apply.
- **Continuation:** HMAC-SHA256 signed with a key derived from the server secret, never sent or logged. It is bound to tenant, user and token version, expires after 30 minutes and is at most 4 KB. It carries only counts and sums, so the payload stays bounded whatever the fleet size. Forged, cross-session, expired or extra-filter requests are rejected with 400.
- **Consistency:** access and installation are rechecked for committed vehicles after provider I/O (409 on change). A census at the start and at the finish detects fleet changes. Fleets above 10,000 vehicles are refused with 413.
- **Completeness:**
  - `complete` is true only when the run finished, the fleet did not change, and every tracked vehicle returned verified telemetry. Otherwise the result is partial.
  - The verified figures are labelled an observed subtotal. Coverage reports total, tracked, processed, verified, no installation, no valid fix, provider unavailable, omitted and remaining counts.
  - "Complete" means every tracked vehicle reported; it does not prove continuous observation, which is FLT-07's role.
- **Exposure:** the route returns 404 unless `REPORTS_FLEET_DAY=enabled`. The dashboard keeps its ten-vehicle snapshot, and the earlier pilot is unchanged.

**Verification:**
- Backend units: 53 tests, 49 passed, 0 failed, 4 skipped by their environment gates. The three new simulated-provider tests cover:
  - a 45-vehicle fleet over three slices, with every tracked vehicle read once, peak concurrency ≤ 4, an outage and a no-fix vehicle → partial, a fully verified fleet → complete, and a fleet change → not complete;
  - continuation forgery, other user, changed token version, oversize, extra filter, expiry, access change during reads (409) and the single-slice guard;
  - per-vehicle timeouts committed as unavailable, slice-deadline cut-off vehicles retried, and completion on resume.
- Disposable PostgreSQL HTTP: 11 passed. Covers the real-schema slice scope, tenant isolation, the disabled-by-default 404, enabled 200, forged continuation 400 and unauthenticated 401.

**Outstanding external acceptance:** actual Traccar provider-load measurement for representative fleet sizes and tracker cadences, before enabling the route or replacing the ten-vehicle snapshot. No production scalability is claimed from simulated tests. Remaining limitation: if the slice deadline fires before any vehicle finishes, a slice makes no progress; the client sees an unchanged processed count and may retry.

### Continuation checkpoint (19 December 2026)

1. Batch B is implemented and published (d4763cf, 613d3fb). Remaining Batch B work is consolidated acceptance in Batch G, plus physical tracker and provider evidence.
2. The office development DB is at 024; see [Local database upgrade](LOCAL_DATABASE_UPGRADE.md#office-application-of-021024-on-19-december-2026).
3. Next independently implementable Batch C items, in order:
   1. the UVW-13 guided onboarding flow composing existing APIs, with no permission change;
   2. VEH-ICON-01 with original in-repository icon artwork and a vehicle-type suggestion;
   3. GPS-MOTION-01 investigation;
   4. Step 43.5.4.11 billing mutation verification.

   UVW-14 panels follow as their dependencies land.
4. Items pending PO decision or external verification are listed in the classification above. No policy was assumed for billing, sharing, import scope, licensing, search visibility, deployment architecture or immobilization safety parameters.

**Exact resume point (superseded; see the sections that follow).**

1. Obtain authorization to apply office migrations 021, 022, 023 and 024 in order. Refresh the backup first if any data has changed since the retained one.
2. Obtain approval to commit and push the local checkpoints, together or separately:
   - utilization and cadence evidence (023);
   - incidents (024);
   - driver overspeed statistics;
   - the duplicate-key fixes, including UI-IMP-11.
3. Obtain the Product Owner decisions listed above for Batches C–F, or explicit deferrals. Also obtain authorization, or an alternative, for FLT-01 provider-load measurement.
4. Then run Batch G consolidated verification across the approved scope.

Billing quantity, sharing, catalog licensing, AWS and native work keep their existing gates.

## Batch C implementation (19 December 2026)

Local and uncommitted. Starting checkpoint: HEAD and origin/main `d7c7ba1`, register 168 rows, office database at migration 024, backend health and schema preflight passing. The nine Product Owner decisions are recorded in the [register](MASTER_PENDING_ITEMS_REGISTER.md#product-owner-decisions-of-19-december-2026-batch-c).

### Delivered

- **Decision 2, GPS registration (UVW-02).** `requireGpsRegistration` limits register, correct and retry to Business Tenant Administrators. Managers, viewers and Personal customers get 403. The workspace hides those actions and explains why.
- **Decision 3, SIM read access.** `requireSimRead` limits tenant SIM details to business administrators and managers. Viewers and Personal customers get 403, and the devices page hides the SIM section for them. Values stay masked.
- **Decision 5, secure live sharing (FLT-10, FLT-31, FLT-33, FLT-34; partial FLT-24).**
  - Migration 025 and the `location-sharing` service and routes.
  - Tokens are 32 random bytes; only a SHA-256 digest is stored. The token is shown once and travels in the URL fragment.
  - Expiry is a preset or custom duration from 5 minutes to 7 days, enforced by a constraint and on every read.
  - Optional scrypt PIN: a 15-minute lock after five failures, and signed 30-minute access grants bound to the link revision.
  - Limits: 10 active links per vehicle and 200 per tenant; per-user write and per-IP public rate limits; `no-store` and `no-referrer`.
  - Revocation is immediate. Every create, revoke, PIN lock and policy change is audited.
  - Restricted projection with live, last-known or unavailable freshness.
  - Manager sharing is a tenant policy toggle. Viewers are prohibited.
  - UI: workspace Location Sharing section, public `/share` page, and the policy control in User Management.
- **Decision 9, vehicle security (VEH-IMMOB-01), simulated only.**
  - Migration 026 and the `vehicle-commands` service and routes. Mode `disabled` by default; `simulated` is the only other mode, and no transmission path exists.
  - Authorization and confirmation: an explicit manager grant, a typed vehicle-name confirmation, and a bcrypt password reauthentication returning a 5-minute HMAC proof.
  - Abuse and duplicate protection: rate limiting, an idempotency key stable per dialog, and a unique index allowing one command in progress per vehicle.
  - Fail-closed safety checks against verified compatibility and fresh telemetry, with no queueing.
  - Seven-state lifecycle; acknowledgement is never presented as confirmation, and the outcome becomes unknown after 120 s.
  - Platform compatibility-evidence form; workspace Vehicle Security section; manager grants in User Management.
- **VEH-ICON-01 (Decision 8 icon catalog).**
  - Migration 027 and the `vehicle-map-icons` routes.
  - Ten original icons with provenance recorded in `vehicle-icon-catalog.js`.
  - Suggestion from make and model; authorized override in the workspace overview.
  - Heading-rotated Live Tracking markers that keep the status colour.
- **Design rule.** All new data is in new tables or new columns on core tables, so existing queries are unchanged and existing pages keep working on an unmigrated database. The new features themselves need 025–027.

### Not delivered in Batch C (remaining, not partial credit)

| Item | Status |
|---|---|
| Decision 1 billing (UVW-10) | Reconciled only. Invoices bill a tenant plan base plus installed GPS devices beyond the included count. Per-device tracking subscriptions with explicit activation, suspension and cancellation are not implemented, and installation and archival still change billing implicitly. The change needs a migration to the billing ledger and its own verification (Step 43.5.4.11). |
| Decision 3 SIM write for tenant administrators; reseller SIM scope | Not implemented. Editable fields need definition. |
| Decision 4 reseller authority (VEH-ON-BEHALF-01) | Not implemented. Includes Platform and Reseller sharing and commands. |
| Decision 6 import (MIG-01/02/04) | Not implemented at the time. Vehicle import partially implemented in the continuation (20 December 2026). |
| Decision 7 global search for Tenant and Reseller (FLT-11) | Not implemented. Existing Platform search unchanged. |
| Decision 8 image provenance records (IMG-CATALOG-01) | Not implemented at the time. Partially implemented in the continuation (20 December 2026). |
| VEH-ICON-01 in playback and lists | Not implemented at the time. Implemented in the continuation (20 December 2026). |
| VEH-IMMOB-01 customer notification, recovery procedures, Traccar transmission, hardware verification | Not implemented. Delivery and real commands are restricted. |
| FLT-24 Live Tracking shortcut; FLT-32 trip-based expiry | Not implemented. |
| UVW-13 guided onboarding; UVW-14 SIM and diagnostics panels; GPS-TRACE-01 mock diagnostics | Not implemented at the time. Partially implemented in the continuation (20 December 2026). |
| GPS-MOTION-01, geocoding caching review | Not started at the time. No defect was reproduced or invented. Both were assessed in the continuation (20 December 2026). |

### Verification

| Suite | Result |
|---|---|
| Frontend unit (`node --test "test/*.test.js"`) | 42 tests (37 existing, 5 new), 0 failed, 0 skipped |
| Backend unit | 53 tests: 49 passed, 0 failed, 4 skipped (the integration and browser suites skip without their environment) |
| Disposable PostgreSQL 16 HTTP integration (migrations 001–024, a seeded pre-existing vehicle and event, preflight failing as expected, then 025–027 applied, preflight passing and the seeded records preserved) | 12 passed, 0 failed, 0 skipped. Covers Decisions 2, 3, 5 and 9, icons and tenant isolation |
| ESLint and Vite production build | Clean |
| Chrome default scenario | Passed |
| Chrome Batch C scenario | Passed. Light and Dark at 1440, 768 and 390 px; screenshots in the evidence folder |
| Chrome scenario sweep, 22 environment-gated scenarios | 19 passed, 3 failed |

The three failures are `STEP435_CUSTOMER_VISUAL`, `STEP435_MAP_VISUAL` and `STEP435_TRACKING_VISUAL`. All three fail identically against a build of the committed HEAD `d7c7ba1`, so they predate Batch C: the fixtures drifted and need repair in Batch G. Evidence is in `D:/Excluded/CRM/sna-fleet/web-batch-c-20261219` (outside the repository). There is no hardware, provider, production or real-delivery verification.

A browser defect was found and fixed during verification. A wrong password during reauthentication signed the user out, because the global handler treats a 401 as session expiry. The command requests now use the existing `handleSessionError` opt-out.

### Database

Migrations 025, 026 and 027 were verified on disposable PostgreSQL. Under the Product Owner's separate authorization they were then applied once each to the office development database, after a verified backup. Counts were preserved, the preflight passed, the backend was restarted and the new endpoints answered. See [Local database upgrade](LOCAL_DATABASE_UPGRADE.md#office-application-of-025027-on-19-december-2026). No other environment was changed.

## Batch C continuation (20 December 2026)

Local and uncommitted, on top of the published checkpoint `abd36ad`. Migrations 028–034 are verified on disposable PostgreSQL only. They are **not** applied to the office database, which stays at 027 until separately authorized. See [Local database upgrade](LOCAL_DATABASE_UPGRADE.md).

### Delivered since abd36ad

- **Decision 1, billing on active tracking subscriptions (UVW-10, UVW-05, Step 43.5.4.11).**
  - Migration 029 and the `tracking-subscriptions` service.
  - Explicit activate, suspend, resume, cancel, device replacement and move to another vehicle, each with immutable history and audit.
  - Invoices bill only subscriptions active in the period. Installation never starts billing and archival never stops it.
  - Screens: a Platform Billing tab; read-only customer and reseller views.
  - **Open Product Owner decision:** existing installed trackers are not backfilled into subscriptions. How to transition them is a decision for the Product Owner.
- **Decision 2, reseller GPS registration.**
  - Migration 031 and `POST /api/reseller/inventory`.
  - The provisioning worker revalidates the reseller administrator before and after the provider call. It never claims an existing provider device, and a suspended reseller fails closed.
- **Decision 3, SIM write.**
  - Migration 030.
  - Business Tenant Admins edit only the customer label and notes; Managers have read-only access.
  - Resellers read and edit SIMs of assigned customers and their own stock.
  - Identifiers, lifecycle, plan and billing fields cannot be edited on these paths, and every edit is attributed.
- **Decision 4, reseller authority (VEH-ON-BEHALF-01).** Everything below runs under the reseller's own identity and is audited in `reseller_audit`:
  - Vehicle create and edit, with the customer's field rules and tracking-capacity limit.
  - Audited current-location view.
  - Tracker install, replace, transfer between the customer's vehicles, and removal.
  - Customer user invitation and administration. Passwords are never seen or set, and the last active administrator is protected.
  - Alerts and geofences.
  - Read-only tracking subscriptions.
  - Location sharing and simulated commands (migration 028).
  - Drivers, vehicle groups, vehicle fleet details (group, fleet number, driver) and vehicle archival for Business customers (continuation, 20 December 2026). These run through the customer's own fleet and archival code; the reseller session is revalidated in the same transaction, and every change is audited.
- **Decision 5 completion.**
  - Operator sharing.
  - Trip-bound expiry (FLT-32): only a live fix stopped for 5 minutes ends a link, and the absolute expiry always applies.
  - Live Tracking entry point (FLT-24).
- **Decision 9.**
  - Platform and Reseller simulated commands, only after the customer administrator's consent.
  - Simulated customer notification outbox; nothing is delivered.
  - Manual resolution of failed or unknown commands, with evidence.
  - Real transmission remains disabled by directive.
- **Decision 7, global search for customer and reseller workspaces (FLT-11).**
  - `POST /api/search` (tenant) and `POST /api/reseller/search`.
  - The tenant and reseller scope always comes from the session. Every category query is parameterized and filtered by that scope, returns at most 5 rows, and runs with a 1.5 s statement timeout.
  - Categories are role-aware:
    - Vehicles, archived vehicles, geofences and GPS devices: all roles.
    - Drivers and groups: Business only.
    - SIMs: Business Tenant Admin and Manager, with masked ICCIDs.
    - Users: Business Tenant Admin.
    - Tracking subscriptions: Tenant Admin.
    - Reseller workspace: customers, customer vehicles (archived marked), subscriptions, GPS devices and SIMs, limited to the reseller's own customers and stock.
  - Ctrl+K opens the shared search dialog, extracted from Platform search into `GlobalSearch`. The dialog is labelled "Workspace Search" or "Reseller Search", so neither can be mistaken for Platform search.

- **UVW-14, connectivity in the vehicle workspace.**
  - A new Connectivity section shows GPS connectivity to every role.
  - For Business administrators and managers it also shows the installed tracker's SIM, through `GET /api/connectivity/vehicles/:vehicleId`. The server resolves the device in the caller's tenant, values stay masked, and only administrators edit the descriptive fields.
  - The SIM panel is one shared component (`SimConnectivityPanel`) used on Fleet GPS Devices and in the workspace.
- **VEH-ICON-01 completion (except the vehicle-type list).**
  - Playback: the vehicle's icon is drawn inside the playback marker. It rotates only with a valid recorded course on a moving fix outside known GPS gaps, and is hidden where the marker overlaps the start or end marker. Report route points now carry `course`.
  - Lists: the icon appears in the Fleet Vehicles table, the Personal vehicle cards and the Live Tracking roster.
  - Operators: Platform and Reseller administrators read and override it from the vehicle page (`GET /:id/map-icon`).
- **GPS-TRACE-01, diagnostics foundations with a mock provider (migration 032).**
  - Bounded, audited captures for Platform and Reseller administrators on the vehicle page.
  - HEX, ASCII, decoded, event and error views, plus stop and JSON/CSV export.
  - Masking happens before storage, traces are purged after 7 days, and the audit trail is append-only.
  - Unrecognized identifiers are a Platform-only view on GPS Device Inventory.
  - All traces are synthetic. A real provider integration and physical tracker verification remain outstanding dependencies.
- **GPS-MOTION-01, assessment and a bounded change.**
  - Live Tracking already glided the selected marker between two consecutive fresh, plausible fixes. The glide never crosses stale, degraded, gap or installation boundaries, and reduced motion disables it.
  - Every marker now glides on fleets of up to 100 located vehicles; larger fleets glide only the selected marker, to bound rendering cost.
  - Dead reckoning between fixes is deliberately not used, because it would show positions that were never reported. Real reporting cadence still needs physical trackers.
- **Step 43.5.4.11, billing mutation verification.** A disposable PostgreSQL matrix exercises every Platform billing write route:
  - Forbidden callers: no token, customer, reseller and tenant-audience tokens are refused with 401, and a disabled administrator with 403. Customer billing routes accept no writes. Refused requests leave no audit rows.
  - Permitted mutations with their resulting states: manual invoice creation with idempotent replay and fingerprint conflict, line edits, finalization (no future dates; numbering stable on replay; no line edits afterwards), payments (overpayment, wrong currency and zero refused; idempotent replay; conflicting keys refused), reversal, void (refused while paid; repeatable), and correction invoices (currency must match).
  - Customer visibility of void invoices and invisibility of unissued corrections, and the billing event trail in order with the acting administrator.
- **Geocoding and caching review (AWS-DEP-15).** The SNA backend and frontend make no geocoding requests and show no geocoded addresses. The reported HTTP 429 therefore comes from outside this codebase, most likely the Traccar server's own geocoder on AWS. Confirming it needs AWS or Traccar access, which is not authorized; no geocoding feature was added, and no defect was reproduced or invented.
- **UVW-13, guided vehicle setup.**
  - After a vehicle is created, and from the overview while no tracker is installed, the vehicle workspace offers a setup checklist: vehicle details, GPS tracker (install an allocated tracker or register one; pending registrations are shown), SIM details for Business administrators and managers, and the optional map icon.
  - Each step opens the existing section, so no permission changes and every record stays separate.
  - A single-submission flow, customer SIM capture and reseller-assisted onboarding remain open.
- **IMG-CATALOG-01, image provenance catalog (Decision 8, migration 033).**
  - ehicle_image_catalog records source, author, licence, licence link, references and acquisition date. The database requires a cost of PKR 0, a source for licensed material, generic category illustrations and one active illustration per category. Every change is kept in an append-only audit with the record before and after.
  - The ten original SNA category illustrations are seeded.
  - Platform administrators manage the records under Vehicle Directory → Vehicle Image Catalog. Resellers and customers have no access.
  - Vehicle images now resolve as authorized upload, then the vehicle's category illustration where its map icon is known, then the generic symbol.
  - No licensed or make/model photographs exist; adding them needs an approved asset store at PKR 0. Customer upload security remains Step 33.9.8, deferred and untouched.
- **Decision 6, vehicle import (MIG-01, MIG-02, MIG-04; migration 034).**
  - Who can import: Platform administrators from Customer Details, and Resellers for their own customers under their own identity (audited). Customers cannot import.
  - Template and checks: a CSV template with name, registration, make, model and an optional GPS identifier, at most 500 rows. Preview writes nothing and reports row-level errors: duplicates in the file, existing registrations, trackers not allocated, unverified or already installed, and tracking capacity.
  - Execution: every check runs again inside one transaction, and either every row is saved or none is. Trackers install through the shared installation path with its history. An idempotency key makes retries return the original report, and a fingerprint refuses a file changed after preview.
  - Status view: each import shows imported, awaiting first connection, valid fix, tracker removed or replaced, or archived. Connection is reported as unknown while the provider is unavailable.
  - Outstanding: Excel input and the other Decision 6 entities (customers, GPS/SIM inventory, associations, subscriptions, drivers, geofences, alert configurations, users with invitations), staged rollout and retry (MIG-04), and provider redirection (MIG-03). No actual customer migration was performed.

### Defects found and fixed during verification

- **Live Tracking playback link resized the map.** The UVW "Open Vehicle Playback" link (Batch B) sat below the map grid and appeared only on selection, which shrank the map by 40 px. The link now sits inside the selected vehicle's card. This was the real cause of the `STEP435_TRACKING_VISUAL` failure.
- **Empty popup shell after filtering.** Filtering out a vehicle whose popup was open left an empty popup on the map. react-leaflet unbinds the popup without closing it; the marker now closes its own popup when it unmounts. A regression assertion was added.
- **Location map painted over the sticky header.** On the reseller and platform vehicle pages, the location map scrolled over the sticky header. The map container is now isolated, and an assertion checks it.

### Browser fixture repairs (assertions unchanged or stricter)

- `STEP435_CUSTOMER_VISUAL` and `STEP435_MAP_VISUAL`: Refresh is disabled until the debounced vehicle list has loaded. The fixtures clicked it too early, so they now wait until it is enabled.
- The empty-state copy expectation was updated to the type-specific wording introduced in `2b3ae85`.
- `STEP435_TRACKING_VISUAL`:
  - Leaflet toggles an already-open popup closed when its marker is clicked again. The fixture now starts from a map without popups.
  - The fixture waits for a closed popup's fade-out to finish.
  - Popup bounds are measured only after auto-pan settles; the 1 px tolerance is unchanged.
- The reseller customer-vehicle step had a race: the fixture waited for text instead of the loaded list. It now waits for the list itself.
- Decision 7 requires search in the customer and reseller workspaces. The shell assertions that expected no search trigger there were therefore out of date. They now require the trigger and the correctly scoped dialog label ("Workspace Search" or "Reseller Search").

### Defects found and fixed in the continuation

- Migration 033 used a PostgreSQL regular-expression repetition count above the 255 limit. The licence link check now uses an open repetition plus a length check.
- A screen-reader-only table header in the image catalog was absolutely positioned. It escaped its scroll container and widened the 390 px Platform page. The table scrollers are now positioned containers.
- CSV row numbers skipped blank lines, so they no longer matched the spreadsheet. They now keep the original row number.
- Two new components had their non-ASCII characters double-encoded by a script edit. They were repaired, and a scan of the source and documents found no other occurrences.

### Continuation verification

| Suite | Result |
|---|---|
| Disposable PostgreSQL 16, Batch C HTTP integration (001–024 with seeded records, preflight failing, then 025–034 applied, preflight passing, records preserved) | 16 passed, 0 failed |
| Disposable PostgreSQL 16, Platform operations including the Step 43.5.4.11 billing matrix (all migrations) | 18 passed, 0 failed |
| Backend unit (including the CSV parser) | 52 passed, 0 failed |
| Frontend unit | 43 passed, 0 failed |
| ESLint and Vite production build | Clean |
| Chrome default scenario and Batch C scenario (Light/Dark; 1440, 768 and 390 px) | Passed |
| Chrome scenario sweep, 21 environment-gated scenarios | Default and all 21 passed on the final build. Two load-related timeouts in an earlier sweep passed on rerun. |

All data is synthetic. There is no hardware, provider, production, AWS or real-delivery verification, and no actual customer migration. Migrations 028–034 are not applied to the office database.

## Autonomous directive, Batch C completion (20 December 2026)

### C1 subscription lifecycle and owner-controlled transition (migration 035)

- **Rules kept from Decision 1:** registration, installation and spare stock never bill; archival never cancels; replacement keeps the same subscription; vehicle transfer never duplicates; one current subscription per device (unique index); every change is an immutable event with a reason and exactly one actor.
- **Lifecycle:** activate, suspend, resume, cancel, replace device and move to vehicle, as before. New: an optional fixed service term (`term_ends_on`). The derived `service_status` is `scheduled` before the start date and `expired` after the term. Expired subscriptions are not billed for periods starting after the term and can only be cancelled. Renewal extends an unexpired term and is Platform-only (event `renewed`, effective the day after the old term). Cross-customer moves are explicit: cancel at the source and activate at the destination.
- **Bulk transition (Platform only):** `POST /api/platform/billing/tracking-subscriptions/transitions/preview` and `POST .../transitions`, plus a history list.
  - The owner chooses the customer, optionally the devices, a start date (today up to 366 days ahead, never earlier), an optional term and a reason.
  - The preview writes nothing (read-only transaction). It returns eligible and rejected devices (duplicate, not installed, not this customer's), configured plan pricing, active and excess counts before and after, the change per billing period, the first uninvoiced period affected, a warning when no plan exists, and a SHA-256 fingerprint.
  - Execution locks the customer, recomputes the preview, requires the same fingerprint and an idempotency key, and creates all subscriptions in one transaction or none. A retry returns the original result (HTTP 200). Reusing a key for different content is refused (409). The transition row and its events are immutable.
  - UI: Billing → Tracking Subscriptions → Transition Installed Trackers. Deselecting devices requires a fresh preview before confirmation.
- Nothing was activated, backfilled or invoiced on any real or office dataset.

### C2 reseller subscription management

- Routes under `/api/reseller/customers/:id/tracking-subscriptions`: list, detail, eligible devices, vehicles, activate, status (suspend, resume, cancel), replacement and transfer; rate limited at 30 writes per minute per reseller administrator.
- Assigned customers only. Activation and cancellation are effective today. No terms, prices, discounts, renewals, backdating or bulk transitions. The customer comes from the URL, never the body.
- The service revalidates the reseller session (`lockReseller`) and the assignment inside each transaction. Events record `reseller_id` and `reseller_admin_id` (no Platform actor), and `reseller_audit` records `tracking.<action>`; no `billing_events` row is written by a reseller.
- UI: reseller customer page → GPS Tracking Subscriptions, with Start Tracking Service and per-row actions in a dialog.

### Verification

| Suite | Result |
|---|---|
| Disposable PostgreSQL 16, Batch C HTTP integration (upgrade 024 → 035, reseller subscription lifecycle, scope and attribution) | 16 passed, 0 failed |
| Disposable PostgreSQL 16, Platform operations (C1 term, renewal, expiry, transition preview, idempotency, no backdating; 43.5.4.11 matrix extended to 24 write routes) | 19 passed, 0 failed |
| Frontend unit, ESLint, Vite build | 43 passed; clean; built |
| Chrome default and Batch C scenarios (reseller suspend dialog, transition panel) | Passed |

## Autonomous directive, C4–C6 (20 December 2026)

### C4 single-window onboarding and one workspace per vehicle (migration 036)

- `POST /api/vehicles/onboarding` (customer: tenant administrators and managers) and `POST /api/reseller/customers/:id/onboarding` (reseller-assisted) create a vehicle with no tracker, an existing tracker, or a new tracker registration, plus the map icon and SIM descriptive details, in one transaction. `GET …/onboarding/options` lists capacity, eligible trackers and the icon catalog.
- A new tracker is installed only after Traccar verification: the registration stores an install intent (`gps_provisioning_attempts.install_vehicle_id`), and the provisioning worker installs it on success or records why it could not (`vehicle_unavailable`, `vehicle_has_tracker`, `scope_changed`) without failing the registration.
- No subscription is created (`subscription.status: "not_active"`, Decision 1). The image upload stays a separate step (Step 33.9.8 dependency).
- One workspace per role: Platform Vehicle Directory names and registrations open `/platform/vehicles/:id/actions`; customer Fleet Vehicles names open `/vehicles?vehicle=:id`. The operator workspace shows Vehicle Details read-only to the Platform with customer and tracking-subscription links. Raw diagnostic records stay in Platform and Reseller views.

### C5 sharing verification

Expiry, revocation, PIN lockout, history and the minimal public projection were re-verified against the code and tests with no discrepancy. One test was added: a suspended customer's link returns 410 and works again after reactivation.

### C6 comprehensive imports (migration 037)

- Service `import-jobs.service.js`, routes `import-jobs.routes.js` (`/api/platform/imports/jobs`, `/api/reseller/imports/jobs`), tabular reader `import-formats.js`, page `DataImport.jsx` (Platform and Reseller navigation: Data Import).
- Nine entity types beside the existing vehicle import: customers, SIM cards, GPS devices, SIM-to-GPS associations, drivers, geofences, alert rules, users (invitations) and GPS tracking subscriptions.
- CSV and Excel `.xlsx`; templates, column mapping, dependency order, preview without writes, duplicate detection, idempotent execution per operator key and fingerprint, per-row transactions through the manual action's rules, stored outcomes, retry of failed rows, run history and audit.
- Safety: no invitation email or token from imports; macro-enabled, encrypted, malformed and over-expanding workbooks refused; 500 rows; import routes authenticate before reading a body of up to 1 MB.
- Defect found and fixed: the application-wide 32 KB JSON limit made the documented 256 KB vehicle CSV limit unreachable. Import routes now authenticate first and then accept up to 1 MB; every other route keeps 32 KB.
- Interpretation needing PO confirmation: vehicles stay all-or-nothing; the other types commit per row with retry (MIG-02), because each row reuses the manual action's own transaction.

### Verification

| Suite | Result |
|---|---|
| Disposable PostgreSQL 16, Batch C HTTP integration (upgrade 024 → 037; onboarding, worker install outcomes, sharing suspension) | 16 passed, 0 failed |
| Disposable PostgreSQL 16, Platform operations (C6 imports: CSV and Excel, mapping, dependencies, retry, idempotency, reseller isolation, limits) | 20 passed, 0 failed |
| Backend unit (including CSV, Excel and typing) | 57 passed |
| Frontend unit, ESLint, Vite build | 43 passed; clean; built |
| Chrome default and 21 scenarios (Batch C adds Platform vehicle details and Data Import report and retry) | Passed. Two failures under concurrent load (logout timing, branded activation) passed on rerun and do not involve changed code |

Synthetic data only. No email sent, no AWS access, no customer data imported.
## Autonomous directive, C7–C11 and Batch C engineering closure (20 December 2026)

| Item | Outcome |
|---|---|
| C7 search (Decision 7) | Verified with no discrepancy. Each search category mirrors the read permission of the page it links to: GPS devices `vehicles:read`; subscriptions `billing:read`; SIMs for Business administrators and managers; users for Business administrators. Fixed projections, bound values, 5 results per category, 1.5 s statement limit. |
| C8 icon catalog (migration 038) | 20 category keys: the 19 directive categories plus the general truck. Ten new original top-down icons (PKR 0), legible in Light and Dark. One shared server list (`vehicle-categories.js`) with keyword suggestions. Ten new category illustrations in the image catalog. The preflight detects the widened constraint. |
| C9 diagnostics providers | `gps-diagnostics-providers.js` defines and validates the provider contract and resolves the configured provider. Captures keep their provider, and records come only from that provider. Only the simulated provider exists. |
| C10 simulated commands | Additional HTTP tests: provider refusal, stale replay without resend, late device result, simultaneous requests (exactly one is accepted), and every manual-resolution negative (401, 400, 403, 404, 409). |
| C11 | GPS-MOTION-01 irregular-reporting unit tests (late, duplicate, burst, silence, jitter, teleport, clock skew, invalid and antimeridian) passed without code changes. The geocoder finding was re-confirmed from local evidence only. Register rows reconciled: MIG-02 and VEH-ICON-01 implemented, acceptance pending; MIG-04, GPS-TRACE-01, VEH-IMMOB-01 and IMG-CATALOG-01 partial, with their external dependencies stated. |

Batch C engineering is complete. Product Owner acceptance has not been given and is not claimed. Items that depend on physical trackers, a real diagnostics or command provider, licensed imagery or AWS access remain open, with the reason recorded in the register.

### Verification

| Suite | Result |
|---|---|
| Disposable PostgreSQL 16, Batch C HTTP integration (upgrade 024 → 038; C10 command cases; 20 seeded illustrations) | 16 passed, 0 failed |
| Disposable PostgreSQL 16, Platform operations | 20 passed, 0 failed |
| Backend unit (adds the diagnostics provider registry) | 60 passed |
| Frontend unit (adds the icon catalog check and the irregular-motion cases) | 48 passed |
| ESLint (`src`, `test`) and Vite build | Clean; built |
| Chrome default flow against the new build | Passed |
| Chrome scenarios (21, including SNA_BATCH_C with the renamed truck label) | All passed |

## Autonomous directive, Batch D: Enterprise UI (21 December 2026)

Batch D's scope comes from the register. Most open UI rows (UI-IMP-01–04, UI-IMP-08–09, UX01–UX11, UX16–UX19, AUTH-R12, FLT-17) depend on original acceptance criteria or owner decisions this initiative does not hold. Their status is unchanged, and the dependency is restated in Batch G. The independently achievable work:

| Item | Outcome |
|---|---|
| BUG-03, UX15 count language | The shared `formatCount` helper (Intl plural rules) now formats the remaining count labels: Data Import, Vehicle Import, diagnostics retention, location-sharing freshness ("1 minute ago"), billing interval (was "month(s)"), SIM validity and upcoming billing. The GPS attempt label already read "1 Run". Unit tests cover the singular freshness labels. |
| BUG-01, BUG-02 GPS detail separators | The Platform GPS provisioning section has the same top separator as the neighbouring cadence and immobilizer sections. Attempt-history rows are divided and padded, in a named list. |
| UI-IMP-06 responsive and accessibility coverage | SNA_RESPONSIVE_A11Y now covers Data Import at 320, 390, 768 and 1366 px in Light and Dark, and asserts that every visible control has an accessible name. It found a real defect: at 320 px the page was 376 px wide because implicit grid tracks grew to the file input's intrinsic width. Explicit `minmax(0,1fr)` tracks and shrinkable controls fix it; Vehicle Import's file input got the same guard. The import fixtures moved out of the Batch C-only block so both scenarios use them. |
| UI-IMP-07 active navigation | The Batch C routes resolve to their sidebar module (screenshot `platform-data-import-dark-1366.png`). |
| UX12, UI-IMP-05 System Health | Verified in code with no change: every probe shows its own check time and duration, and current provisioning states and outstanding work are separate from historical attempts. |

No dependency was added, and the design system and accepted artwork are unchanged.

### Verification

| Suite | Result |
|---|---|
| Frontend unit, ESLint (`src`, `test`), Vite build | 48 passed; clean; built |
| Chrome default, SNA_BATCH_C, SNA_RESPONSIVE_A11Y (with the Data Import matrix) | Passed |
| All 21 Chrome scenarios | Passed (STEP435_AUTH_VISUAL and STEP435_MAP_VISUAL timed out under concurrent load and passed when rerun alone) |

## Autonomous directive, Batch E: security, connectivity and performance (21 December 2026)

| Area | Outcome |
|---|---|
| Dependency review | `npm audit`. Frontend: `cross-spawn` (critical, Windows command injection) and `minimatch` (low), both dev-only through ESLint, fixed by in-range lockfile updates (`cross-spawn` 7.1.2, `minimatch` 11.0.19, `balanced-match` 1.1.9); now 0 vulnerabilities. Backend: two moderate findings in the dev-only `nodemon`/`minimatch` chain, whose suggested fix is a semver-major change; recorded, not applied. No production dependency is affected. |
| Secrets | Tracked files scanned for cloud keys, private keys, provider tokens and assigned secrets: none (one false positive in a test that restores a variable). `.env`, `.env.*`, backups and dumps are ignored; `backend/.env.example` holds placeholders only. |
| Error handling | The central handler returns generic 400, 413 and 500 bodies and logs only an error code or name; helmet is on and `X-Powered-By` is disabled. The smoke check confirms the JSON 404 carries no internals. |
| Trusted proxy (AWS-PUB-03) | New opt-in `TRUST_PROXY` (`backend/src/config/trust-proxy.js`), off by default. Only explicit addresses, bounded subnets or Express's named ranges are accepted; `true`, hop counts and catch-all subnets stop startup. Four unit tests, including X-Forwarded-For honoured only when the peer is trusted. Authenticated rate limits already key on identity, not IP. |
| Batch C paths | Authorization and tenant isolation of onboarding, imports, diagnostics, commands, search and icons are covered by the disposable-database HTTP suites (16/16 and 20/20), including cross-tenant, suspended-tenant, wrong-role and direct-URL negatives. Import bodies are parsed only after authentication (1 MB cap); XLSX parsing refuses encryption, macros, path traversal and ZIP64, and bounds inflation. |
| Connectivity | Traccar client: 10 s default timeout; health probes 1.2 s with abort signals. Provisioning retries are bounded through the existing worker. The new readiness endpoint excludes Traccar and email on purpose: their outage degrades features, not the API. Irregular and missing reports are covered by the C11 unit tests, which keep missing evidence distinct from confirmed inactivity. |
| Performance | See the measurement below. |

### Performance measurement (synthetic, local)

The disposable PostgreSQL 16 cluster used every migration through 038. The synthetic dataset had 22 tenants (11 under one reseller), 45,257 vehicles (largest tenant 5,000) and 4,400 drivers. The actual service functions were timed in 30 runs each on an Intel i5-1135G7 laptop with 8 logical CPUs.

| Operation | p50 | p95 | Notes |
|---|---|---|---|
| Tenant search, 5,000-vehicle tenant (common term / registration fragment / no match) | 16 / 10 / 9 ms | 17 / 12 / 10 ms | 5 results per category |
| Reseller search, 11 tenants (same terms) | 60 / 31 / 29 ms | 62 / 35 / 31 ms | |
| Platform search, all 45,257 vehicles (same terms) | 137 / 92 / 90 ms | 143 / 100 / 95 ms | Linear scan; about 10% of the 1.5 s statement limit |
| Import preview, 500 drivers | 9 ms | n/a | Single run |
| Import execute, 500 drivers (one transaction per row, with audit) | 1,122 ms | n/a | About 446 rows/s; 500 succeeded |
| Node process after the run | n/a | n/a | RSS 68 MB, heap 14 MB |

No index change is needed at this scale. If platform search approaches the statement limit at larger scale, a `pg_trgm` index on the searched columns is the next step; it needs the extension on the host.

These figures come from one local machine, loopback connections and default PostgreSQL settings, with synthetic data. They do not establish Traccar provider capacity or production hosting capacity. Provider-load measurement and capacity tests on the target host remain external requirements.

## Autonomous directive, Batch F: deployment readiness (21 December 2026)

Preparation only: no AWS, DNS, Cloudflare, Brevo or tracker action was taken, and the original AWS artifacts are unchanged.

| Deliverable | Content |
|---|---|
| `deployment/DEPLOYMENT_READINESS.md` | Components, environment separation, configuration, secret management, build verification, migrations (own-transaction files, never `psql -1`), backup and recovery, deployment and rollback, service start and stop, health and readiness, logging and monitoring, troubleshooting, reverse proxy, trusted proxy and TLS (aligned with the reviewed tunnel template), checklist, readiness gates, white-label, email (separate Brevo account, PKR 0, corporate email unchanged), disaster recovery |
| `backend/.env.example` | Every variable the backend reads, with placeholders |
| `backend/src/scripts/check-production-config.js` | Validates a production environment file without printing values: errors stop deployment, warnings flag demonstration modes. Four unit tests, including a check that no message contains a configured value |
| `GET /api/health/ready` | Database readiness within 2 s; 503 without detail; no-store. Liveness `GET /api/health` unchanged. Three unit tests |
| `deployment/scripts/smoke-check.cjs` | Read-only post-deployment check: liveness, readiness, security headers, 401 on protected routes, JSON 404, SPA fallback, HTTPS redirect. 8/8 against the office backend (`--api-only`) |

External deployment, provider and email verification remain pending (readiness gates in §15 of the readiness document).

## Autonomous directive, Batch G: consolidated verification (21 December 2026)

All suites were run against commit `6b53d8a`. The browser bundle verified by the 21 scenarios is unchanged since Batch D; only the ESLint lockfile changed afterwards, and lint was rerun.

| Suite | Result |
|---|---|
| Backend unit (71) and frontend unit (48) | All passed |
| ESLint (`src`, `test`) and Vite production build | Clean; built |
| Disposable PostgreSQL 16, Batch C HTTP integration (upgrade 024 → 038, preflight before and after, records preserved) | 16/16 |
| Disposable PostgreSQL 16, Platform operations | 20/20 |
| Chrome default plus 21 scenarios | All passed (two load-related timeouts passed when rerun alone) |
| Synthetic performance (Batch E) and smoke check against the office backend (Batch F) | Within limits; 8/8 |

### Six-role coverage

| Role | Automated evidence (direct URL and API negatives included) |
|---|---|
| Platform Administrator | Platform operations suite (customers, resellers, GPS and SIM inventory, subscriptions and billing, imports, audit); SNA_BATCH_C (vehicle workspace, Data Import, retry); SNA_RESPONSIVE_A11Y (320–1920 px, Light and Dark, contrast, keyboard) |
| Reseller Administrator | Batch C HTTP suite (on-behalf operations, onboarding, imports limited to own customers, suspended-customer refusal); branded sign-in in STEP435_AUTH_VISUAL and SNA_AUTH_BRANDING |
| Business Tenant Administrator | Batch C HTTP suite (onboarding, GPS registration, sharing, simulated commands, diagnostics refusal, search); SNA_UVW, SNA_BATCH_C, SNA_INCIDENTS, SNA_FUEL, SNA_UTILIZATION, SNA_DRIVER_ACTIVITY, SNA_TRIP_CLASSIFICATION |
| Business Tenant Manager | Role-limited search and command tests (HTTP); branded manager shell and notifications (SNA_RESPONSIVE_A11Y) |
| Business Tenant Viewer | 403 on writes, command resolution and sharing (HTTP); no edit actions (SNA_RESPONSIVE_A11Y) |
| Personal Customer | 404 for business-only routes (HTTP); My Vehicles and tracking at 320 px in Dark (SNA_RESPONSIVE_A11Y); playback and sharing (SNA_UVW, SNA_BATCH_C) |

Cross-tenant access is tested in both suites: another tenant's vehicle, device, share, command, import job and search results return 404 or are absent.

### Register classification (144 rows)

**Correction (WEB-CLOSURE-01 WC-13, 21 December 2026):** this Batch G table classified 144 rows, but the register then held 169 (170 after PERF-AWS-01). The table is kept as the historical record. The complete status recount of all 170 rows is the totals table in MASTER_PENDING_ITEMS_REGISTER.md.

| Classification | Rows | References |
|---|---|---|
| Implemented, awaiting owner acceptance | 46 | BUG-01, BUG-02, BUG-03, UI-IMP-05, UX12, UX13, FLT-02, FLT-04, FLT-05, FLT-07, FLT-10, FLT-11, FLT-14, FLT-15, FLT-16, FLT-23, FLT-24, FLT-26, FLT-27, FLT-28, FLT-29, FLT-30, FLT-31, FLT-32, FLT-33, FLT-34, UVW-01, UVW-02, UVW-03, UVW-04, UVW-05, UVW-06, UVW-07, UVW-08, UVW-09, UVW-10, MIG-01, MIG-02, UI-IMP-11, GPS-MOTION-01, VEH-ON-BEHALF-01, TZ-01, LOCAL-MIG-01, UVW-13, VEH-ICON-01, UVW-14 |
| Partially implemented | 34 | UI-IMP-01, UI-IMP-02, UI-IMP-03, UI-IMP-06, UI-IMP-07, UI-IMP-08, UX01, UX02, UX03, UX04, UX05, UX06, UX07, UX08, UX09, UX10, UX11, UX15, UX16, UX19, AUTH-R12, AUTH-V02-12, IMG-CATALOG-01, FLT-01, FLT-03, FLT-06, FLT-13, FLT-17, FLT-20, FLT-22, AWS-DEP-14, MIG-04, GPS-TRACE-01, VEH-IMMOB-01 |
| Implemented and automatically verified (accepted or closed) | 21 | BUG-05, UI-IMP-10, UX14, GS01, GS02, GS03, GS04, GS05, GS06, GS07, GS08, GS09, GS10, GS11, GS12, CV06, AU-F01, AU-F02, AU-F03, UI-REG-01, AU-F04 |
| Externally blocked / open dependency | 16 | ORACLE-DEMO-01, AWS-DEP-05, AWS-DEP-06, AWS-DEP-12, AWS-DEP-15, AWS-DEP-16, AWS-PUB-04, AWS-PUB-05, AWS-PUB-06, AWS-ACCEPT-01, AWS-ACCEPT-02, AWS-ACCEPT-03, MIG-03, MIG-05, MIG-06, MIG-07 |
| Not reproducible with available evidence (requires reconciliation) | 10 | UI-IMP-04, UI-IMP-09, FLT-08, FLT-09, FLT-25, AWS-DEP-07, AWS-DEP-08, AWS-DEP-09, AWS-DEP-10, AWS-DEP-11 |
| Explicitly deferred | 8 | UX17, UX18, ENH-AUTH-01, ADM-09, AWS-PUB-03, UVW-11, UVW-12, MOB-01 |
| Not implemented (missing; no approved scope) | 5 | FLT-12, FLT-18, FLT-19, FLT-21, FLT-35 |
| Not applicable / closed without change | 2 | BUG-04, AWS-DEP-13 |
| Approved, pending external implementation | 2 | SMTP-DEMO-01, DEMO-READY-01 |

No open defect remains. Every defect found during C–F (the Data Import overflow at 320 px, singular and plural labels, the GPS detail separators, the icon label assertion) was fixed and verified. Rows "requiring reconciliation" need original reproductions or criteria from the owner. "Missing" rows (multilingual UI, GSM signal, battery, altitude, terrain layers) have no approved scope and depend on telemetry. Product Owner acceptance is not claimed for any row.

### DEMO-READY-01

Engineering for Batches C–G is complete locally. DEMO-READY-01 (product familiarization and client demo readiness) can begin as the next owner-led milestone on the local environment. A demo on AWS, with real email or with physical trackers depends on the pending gates in `deployment/DEPLOYMENT_READINESS.md` §15.

<a id="web-closure-01"></a>
## WEB-CLOSURE-01: final web engineering reconciliation and closure (21 December 2026)

The Product Owner approved this assignment on 21 December 2026, with decisions WC-D01 to WC-D10 recorded in the register. The checkpoint is `AUTONOMOUS_EXECUTION_CHECKPOINT.md`. Evidence is kept outside the repository in `D:\Excluded\CRM\sna-fleet\web-closure-20261221\`. Product Owner acceptance is not claimed for any item.

### WC-01 Live tracking map (WC-D04)

- **Orientation.** North Up and Heading Up sit in a compact Map Options menu, so the toolbar stays on one line.
  - Heading Up turns the map frame to the followed vehicle's course.
  - The heading is smoothed with 8° hysteresis. An invalid course holds the last bearing, and turns take the shortest path.
  - A compass shows the bearing and resets the map to north.
  - Moving the map returns it to North Up and pauses follow. **Resume Follow** restores both.
- **Rotation without a plugin.** No paid or GPL plugin is used; `leaflet-rotate` was rejected because it is GPL-3.0. Map gestures are disabled while the map is rotated, and the overlay zoom buttons and the attribution stay readable.
- **Marker motion.** Every visible marker glides between recorded fixes over 80% of the fix interval, between 0.4 and 4 s. Markers stop on the latest fix and never extrapolate. Reduced motion disables the glide. When following, the camera pans linearly with the marker.
- **Clustering.** Nearby vehicles are grouped with `leaflet.markercluster` 2.0.0 (MIT).
  - Each cluster has a status ring and an accessible label: "N vehicles: x moving …".
  - Clustering stops at zoom 16, and each user can turn it off.
  - The selected vehicle is never clustered.
- **Dark map.** The OpenStreetMap layer is inverted with a CSS filter. No CARTO, Stadia or Mapbox dark style is used, because those need paid or separately approved terms.

### WC-02 Trip playback

- **Interpolation.** Between recorded fixes the marker moves smoothly for viewing only. It is labelled "Interpolated between recorded fixes" and is never presented as recorded telemetry. Gaps are not bridged when they last longer than 5 minutes, cross a segment change, or imply more than 65 m/s.
- **Speeds.** 1, 2, 4, 8, 16, 32 and 64×.
- **Stops.** Stops of at least 2 minutes within 40 m are detected. They appear as numbered markers with durations and are listed for seeking.
- **Direction arrows.** Arrows adapt to the zoom level: between 12 and 60 arrows, 72–140 px apart. A defect that hid all arrows on dense routes was fixed.
- **Navigation.** Recenter and follow work during playback, and times are shown in Karachi time across midnight.

### WC-03 Unified operational workspace (WC-D05)

- **Operator capabilities.** `/api/platform/vehicles/:id/...` and `/api/reseller/vehicles/:id/...` now share the following, under the operator's own identity:
  - Photo upload and removal, through the customer's content-checked path. No URL is ever accepted, and Step 33.9.8 stays deferred.
  - Installation history, the installed tracker's SIM, and alerts.
  - An activity trail combining Platform audit, Reseller audit, tracker events and security events. A reseller never sees Platform entries.
  - Trips, stops and route playback within the installation windows.
- **Platform write actions.** SNA Platform can now edit and archive vehicles, and install, replace, transfer or remove trackers.
  - Each write revalidates the Platform session inside its transaction and follows the customer's rules.
  - Writes are recorded in `platform_audit_logs`, and so are history views and exports.
- **Workspace tabs.** The workspace has six keyboard-navigable tabs: Overview, Tracking and Playback, GPS and SIM, Alerts and Activity, Sharing and Security, and Diagnostics.
- **Entry points.**
  - Device Inventory customer and vehicle names link to the customer record and the vehicle workspace.
  - Customer GPS devices link to their vehicle.
  - Customer registration numbers link to the vehicle workspace.
  - The Platform customer record links to the customer's vehicles, using a new customer filter in the Vehicle Directory.
- **Customer roles** are unchanged.

### WC-04 GPS diagnostics history (WC-D03)

- **Default view.** The diagnostics tab opens on the retained communication history; no capture is needed.
  - Filters: period, record type and direction.
  - Views: Summary, HEX, ASCII and decoded.
  - Paging to older records, and CSV and JSON export.
  - Availability indicators: raw packets for 72 hours, connection and error events for 30 days, and automatic deletion off.
- **Live capture.** Start Capture remains available below the history.
- **Provider contract.** Providers gain an optional `history` capability. A provider without it reports history as unsupported.
- **Retention policy.** `gps-diagnostics-retention.js` holds 72-hour, 30-day and 7-day windows.
  - Overrides are bounded. Invalid values fall back to the defaults and are reported.
  - Enforcement is disabled.
  - Raw logging is reported as disabled and is never switched on.
- **Privacy.** History covers only the current installation, so a tracker's earlier owner stays private. Identifiers are masked and scrubbed. The first page of each view and every export are audited.
- **Synthetic data only.** The mock provider generates deterministic history with silent periods and CRC errors. No real raw logging was enabled and Traccar was not changed.

### WC-05 Timezone (WC-D01)

- `application-time.js` defines Asia/Karachi as the application time zone. "Today" for billing, SIM and tracking subscriptions is the Karachi calendar day (`SQL_TODAY`).
- Storage and API timestamps stay UTC. Existing financial records are not reinterpreted.
- Billing and SIM screens label dates PKT and default to the Karachi day. Emails show PKT times.
- The audit date-only filter stays UTC by its API contract.

### WC-06 Vehicle illustrations and type selector (WC-D07)

- 20 original side-view SVG illustrations: no licensed assets, and no brand names in search keywords.
- The illustration is the photo fallback and is used in the image catalogue.
- The image-based vehicle type selector has search, keyboard navigation (arrows, Home, End, Escape), automatic suggestion with override, and live map-icon previews.

### WC-07 Email (WC-D08)

- `EMAIL_DELIVERY_MODE` is disabled, simulated or smtp, with validation, a rate limit and a redacted in-memory simulated outbox.
- Responsive branded HTML and plain-text templates for alerts, company invitations and reseller invitations.
- The Platform Email Delivery page shows status, workflows, the outbox and previews.
- No real email was delivered.

### WC-08 White-labelling (WC-D08)

- The reseller brand preview checks colour contrast: white button text at 4.5:1, and the light and dark themes at 3:1.
- `WHITE_LABEL_AND_EMAIL_READINESS.md` documents the custom-domain verification flow, mobile brand endpoints and the SMTP-DEMO-01 checklist.
- No DNS change was made.

### WC-09 Trip and stop summaries and retention (WC-D02)

- Migration 039 adds `vehicle_history_summaries` and `history_retention_runs`.
- Summaries are captured idempotently, scoped to the customer, from verified reports.
- The 12-month summary API and report panel use Karachi months.
- The retention runner is a dry run unless `HISTORY_RETENTION_ENFORCEMENT=enabled`. It takes an advisory lock, works in batches and audits every run. The Platform Health panel offers a preview only.
- No deletion was enabled.

### WC-10 Billing conversion and migration completeness (WC-D09, WC-D10)

- **Prepaid entitlements.** Migration 040 adds `prepaid_until` and `prepaid_reference`.
  - A prepaid subscription is billed only for invoice periods that start after the paid-through date, so nothing paid is charged twice and nothing is backdated.
  - The transition preview shows the coverage, the next eligible billing date, the first billed period, the first-period impact and the steady-state change.
  - The fingerprint and idempotency key cover the entitlement. Entitlements are audited.
  - Only SNA can record one. Customers see the date, not the reference.
  - Policy gaps are recorded for an owner decision: proration, refunds, correction, and carry-over between customers.
- **Imports.**
  - Vehicle imports accept Excel; CSV and Excel produce the same rows and fingerprint.
  - Geofence imports accept polygons, validated with the editor's geometry rules.
  - Subscription imports accept prepaid columns (Platform only).
- **MIG-04 Migration Rollout.** One view across import types in dependency order: states, failed and pending rows, retry eligibility, errors linked to reports, dependency warnings, provisioning of imported trackers, history and a summary.
- Synthetic data only; no real conversion or invoice.

### WC-11 UI standardisation

`UI_STANDARDIZATION_INVENTORY.md` covers all 109 screen and component files:
- dropdowns, pagination, empty states, validation, notifications and confirmations;
- buttons, terminology, plurals, focus, navigation, loading states and themes.

Fixes:
- Title Case action buttons;
- an action-specific GPS submit label;
- customer-facing wording instead of "tenant", and consistent "Company Administrator";
- a singular vehicle count;
- an image catalogue empty state.

UI-IMP-04 and UI-IMP-09 were investigated. Moving the 8 native confirmations to the themed dialog is recorded as follow-up UI-IMP-09a.

### WC-12 Telemetry

- Telemetry facts: connectivity, last valid position, speed, heading, ignition, GSM signal (CSQ or dBm), battery, external power, altitude and satellites.
- Values show Unknown, Unavailable or Last known as appropriate. The operator telemetry is whitelisted on the server.
- Synthetic provider data only.

### WC-13 Register, PERF-AWS-01 and DEMO-READY-01

- The register status totals were recounted for all 170 rows. The 144-row classification above was corrected.
- Stale statuses were updated (FLT-18, FLT-19, FLT-21, UVW-14, subscription conversion, UI-IMP-04, UI-IMP-09, UX01, UX04, MIG-04).
- PERF-AWS-01 local components: `backend/src/scripts/load-test.js` with `api`, `ingest` and `db-stats` modes, a loopback-only default, and an office storage baseline.
- `DEMO_READY_01_ACCEPTANCE_MATRIX.md` covers six-role coverage and the rows awaiting acceptance. It contains no passwords and records no acceptance.

### Database (WEB-CLOSURE-01)

Migrations 039 and 040 are additive. Each was applied to the office database after:
- a verified backup;
- a restore check;
- a rehearsal on a scratch cluster.

The evidence is in `LOCAL_DATABASE_UPGRADE.md`. No subscription, invoice or financial record was created or changed.

## WC-14 Consolidated verification (21 December 2026)

Results, evidence paths and the section 24 report are in `WEB_CLOSURE_01_FINAL_REPORT.md`. Evidence review found two defects, both fixed in `ca0a10e`:

- Email previews ignored the selected reseller brand in the subject and wording. Branded delivery already used it. The preview builders now take the brand name.
- Billing statuses and lifecycle values displayed in lowercase, and three tracking actions were in sentence case. They now display in Title Case.

A new browser scenario, WC04_PREVIEWS, captures the Email Delivery page with the real template renderer.
