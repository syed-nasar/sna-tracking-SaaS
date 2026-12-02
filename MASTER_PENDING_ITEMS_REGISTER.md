# SNA Fleet Management Master Pending Items Register

## Development checkpoint

**Step 43.5.9.4 · Cycle 2 delivered and retained by product owner decision.** Further authentication visual refinement is halted. Full visual fidelity was not accepted and is deferred under ENH-AUTH-01. The latest reported combined browser regression passed under the lower-resource Chrome configuration. UI-REG-01 is closed and accepted. Step 43.5.9.5 is completed and accepted. Step 43.5.10 is authorized and has not started.

Formal closure remains for explicit owner approval. Record the disposition of 43.5.9.4 as delivered with fidelity deferred, confirm whether AUTH-R12 and AUTH-V02-12 can carry forward without holding formal closure, and authorize the next work separately. Retention is neither visual acceptance nor a Git checkpoint commit. Preserve the approved mockups, Cycle 2 evidence and this handoff.

### Approved strategy and roadmap

On 2 December 2026 the owner approved **Option B** and **Step 43.6 ? Comprehensive Operational Feature Expansion**, between Step 43.5 and Step 43.7. See the [approved roadmap](ROADMAP.md) for the sequence, preliminary workstreams, release priority framework and pilot gates. UI-REG-01 is complete. The next development checkpoint is Step 43.5.10, followed by the remaining approved Step 43.5 activities. The register retains **77 historical references, 35 Fleetile references, and one newly identified UI defect**; roadmap approval does not alter item status or assign individual launch priorities.

### Register totals

The register has **113 rows**. Overlapping historical IDs, verification trackers and the unrecovered CV-series placeholder retain their own rows. The historical authentication requirement traceability table is outside this count.

| Group | Rows |
|---|---:|
| Step 42.5 defects | 5 |
| UI improvements | 10 |
| Consolidated UX | 19 |
| Global standardization, CV and Finance | 15 |
| Authentication and next gate | 7 |
| Historical deferred work and roadmap | 17 |
| Verification | 5 |
| Fleetile assessment | 35 |

| Status | Rows |
|---|---:|
| Open | 10 |
| Deferred | 12 |
| Partially implemented | 38 |
| Implemented — verification pending | 2 |
| Implemented — acceptance pending | 0 |
| Blocked | 1 |
| Closed — accepted | 5 |
| Closed — not a defect | 1 |
| Requires reconciliation | 20 |
| Implemented | 4 |
| Missing | 17 |
| Requires investigation | 3 |

### Register maintenance

Update this register at each checkpoint. Keep original IDs, cross-link duplicates, record the scope of verification and the acceptance decision, and leave closed rows visible. Use one delivery item for overlapping work while maintaining each historical reference. A passing fixture or existing component establishes only the scope observed. Record closure with dated acceptance and supporting evidence. Unassigned milestones and priorities remain unstated until established. The mandatory UI-REG-01 gate was satisfied by product-owner acceptance. In the tables, “Unconfirmed” means the original origin or assignment was not recovered. Acceptance checks are working criteria derived from the supplied description where original wording is unavailable.

### Evidence key and recovery scope

- **Owner brief** is the current product-owner instructions and supplied historical decisions. **Cycle reports** are the earlier office, Cycle 1 and Cycle 2 reports in the development conversation.
- **Source** refers to the working tree at baseline HEAD `2b3ae85`, including uncommitted Cycle 1 and 2 edits. Relevant history includes `2736007` (provisioning), `bcdf895` (reseller branding), `b5ce339` (platform operations) and `2b3ae85` (enterprise UI checkpoint). The historical search included tracked Markdown paths and commit messages across local refs.
- **Chrome fixture** is [step42-navigation.browser.test.js](backend/test/step42-navigation.browser.test.js). **Cycle 2 evidence** is stored locally outside Git at `D:/Excluded/CRM/sna-fleet/auth-43.5.9.4-cycle2/` (including `combined-final.txt`, `screenshots/metrics.json`, `zoom/metrics.json`, `zoom/touch-metrics.json`, both rotation WebMs, performance JSON and `react-profile.json`). The preceding resource failure is in `D:/Excluded/CRM/sna-fleet/auth-43.5.9.4-final/browser-run.txt`. These machine-local artifacts are not prerequisites to reading the register.
- Documentation inspected includes [AGENTS.md](AGENTS.md), [frontend README](frontend/README.md), [fleet lifecycle 011](backend/database/011_gps_inventory_lifecycle.md), [connectivity 012](backend/database/012_sim_connectivity_management.md), [billing 013](backend/database/013_subscriptions_billing_licensing.md), [alerts 014](backend/database/014_alerts_notifications_geofencing.md), [invitation delivery 015](backend/database/015_company_invitation_email.md), [branding 016](backend/database/016_reseller_branding.md), [provisioning 017](backend/database/017_gps_device_provisioning.md), [platform operations 018](backend/database/018_reseller_audit_lifecycle_details.md), and [Step 41 reports](backend/database/step-41-vehicle-reports.md).
- No standalone roadmap, master defect or UX/CV/GS register, or historical checkpoint narrative was located in tracked paths, reachable Git history, or the inspected local evidence folders. Roadmap placement below relies on the owner brief and surviving module notes. Exact descriptions, historical criteria and additional CV IDs cannot be reconstructed from feature names alone.

## Step 42.5 defects

| Reference | Category | Origin → assignment | Status | Evidence, dependency and remaining acceptance |
|---|---|---|---|---|
| BUG-01 | UI defect | 42.5 → Unconfirmed | Requires reconciliation | Owner brief identifies the lifecycle/provisioning information separator. Compare the current Platform GPS detail against the original separator expectation. Confirm spacing and legibility across both themes before accepting closure. Related BUG-02, UX11. |
| BUG-02 | UI defect | 42.5 → Unconfirmed | Requires reconciliation | Owner brief identifies provisioning history separators. Platform DeviceInventoryPage renders attempt history. Recover the original repro and verify multi-attempt rows remain clearly separated. Related BUG-01, UX11. |
| BUG-03 | Copy defect | 42.5 → Unconfirmed | Requires reconciliation | Original example is `1 runs`. Recover the originating screen and check singular, plural and zero labels in inventory and history. Related UX15, UX16. |
| BUG-04 | Historical disposition | 42.5 → None | Closed — not a defect | Owner brief confirms historical disposition. Recover exact behavior and rationale for traceability if the original report becomes available. |
| BUG-05 | Historical disposition | 42.5 → None | Closed — accepted | Owner brief records a fix and manual acceptance. Original symptom, fix reference and manual acceptance artifact still need attachment. |

## UI improvements

| Reference | Category | Origin → assignment | Status | Evidence, dependency and remaining acceptance |
|---|---|---|---|---|
| UI-IMP-01 | Selector | Unconfirmed → Unconfirmed | Partially implemented | Chrome fixture covers searchable customer allocation and exact historical lookup in specific contexts. Reconcile the original workflow and verify action scope, empty states and keyboard use. Overlaps UX02, GS05. |
| UI-IMP-02 | Global usability | Unconfirmed → Unconfirmed (related global work in 43.5.10) | Partially implemented | Isolated searchable selectors exist. Establish the complete dropdown inventory and standardize keyboard, search, results and empty behavior. Overlaps UX02–UX04, GS05, GS07. |
| UI-IMP-03 | Validation | Unconfirmed → Unconfirmed | Partially implemented | Authentication and several operational forms have contextual messages. Audit remaining workflows for actionable feedback at the affected field or action. Overlaps UX06, UX16, GS11. |
| UI-IMP-04 | Notifications | Unconfirmed → Unconfirmed | Requires reconciliation | 014 documents notifications. Recover intended dismissal rules and confirm transient notices can be dismissed while persistent warnings remain available for active conditions. Overlaps UX06, UX12. |
| UI-IMP-05 | System health | Unconfirmed → Unconfirmed | Partially implemented | 018 defines current checks and operational signals. Verify that each relevant screen labels historical incidents separately from current health, with meaningful timestamps. Overlaps UX12. |
| UI-IMP-06 | Usability | Unconfirmed → Unconfirmed | Partially implemented | Chrome fixture exercises selected focus and responsive flows. Audit affected actions for visible focus, reachable feedback, scrolling and restoration. Overlaps UX06, GS07, GS09, GS11. |
| UI-IMP-07 | Navigation | Unconfirmed → Unconfirmed | Partially implemented | AppShell and Chrome navigation coverage provide a starting point. Verify active state for nested routes, workspace changes, both themes and collapsed sidebar. Overlaps UX13. |
| UI-IMP-08 | Inventory design | Unconfirmed → Unconfirmed | Partially implemented | Reseller inventory and history exist. 017 documents reseller scope and Platform-only provisioning actions. Recover the redesign scope and review lifecycle and history readability with both ready and unready stock. Overlaps UX10, UX11. |
| UI-IMP-09 | Confirmation copy | Unconfirmed → Unconfirmed | Requires reconciliation | Recover the affected action and repro. Confirm messages identify the current action, target and outcome after retries, cancellation and navigation. Overlaps UX06, UX16, GS11. |
| UI-IMP-10 | UI/UX defect | UI-REG-01 manual verification; proposed Step 43.5.10 Global Standardization | Open | Medium. In Business Tenant User Management, the signed-in Tenant Administrator's immutable role uses a disabled select with a dropdown arrow. Present it as a read-only role label with an explanation. Preserve interactive controls for authorized changes to other users. Verify Light and Dark presentation and backend self-role and last-active-administrator protections. Related UX16 and provisional GS07 (forms) and GS04 (role label presentation). Those references cover broader consistency work; this distinct self-row defect retains its own acceptance criteria. Evidence: [User Management](frontend/src/pages/UserManagementPage.jsx#L143) and [user routes](backend/src/routes/user.routes.js#L360). |

## Consolidated UX register

| Reference | Category | Origin → assignment | Status | Evidence, dependency and remaining acceptance |
|---|---|---|---|---|
| UX01 | Pagination | Unconfirmed → Unconfirmed (related global work in 43.5.10) | Partially implemented | 018 documents cursor and offset surfaces and the Chrome fixture exercises paging. Verify consistent controls, result ranges, boundaries and filter resets. GS06. |
| UX02 | Customer selection | Unconfirmed → Unconfirmed | Partially implemented | Chrome fixture covers selected customer contexts. Verify all in-scope selectors, permission scope and empty states. UI-IMP-01, UI-IMP-02. |
| UX03 | Reseller selection | Unconfirmed → Unconfirmed | Partially implemented | Chrome fixture covers a searchable reseller selector and exact lookup. Verify all approved contexts and historical/disallowed selections. UI-IMP-02, UX04. |
| UX04 | Audit filters | Unconfirmed → Unconfirmed | Partially implemented | PlatformAudit and 018 document scoped audit queries. Verify search, clear, exact historical lookup and filtering across audit domains. UX02, UX03, GS05. |
| UX05 | Timezone | Unconfirmed → Unconfirmed | Partially implemented | Step 41 documents selected report timezone and 018 documents UTC audit filters. Confirm presentation expectations by workflow, including boundaries and exports. |
| UX06 | Action feedback | Unconfirmed → Unconfirmed | Partially implemented | Tested examples exist in browser fixtures. Review message accuracy, focus, scroll and persistence across affected workflows. UI-IMP-03, UI-IMP-04, UI-IMP-06, UI-IMP-09. |
| UX07 | Platform Customer Details | Unconfirmed → Unconfirmed | Partially implemented | 018 describes customer detail and lifecycle endpoints and the fixture exercises selected actions. Recover original screen criteria and verify states, history and authorized actions. |
| UX08 | Platform Reseller Details | Unconfirmed → Unconfirmed | Partially implemented | 016 and the browser fixture cover reseller details and branding. Review original scope for access, lifecycle, brand and empty states. |
| UX09 | Reseller Customer Details | Unconfirmed → Unconfirmed | Partially implemented | ResellerWorkspace and migration 018 cover scoped detail and lifecycle information. Recover original criteria and review navigation, activity and recovery behavior. |
| UX10 | GPS filters | Unconfirmed → Unconfirmed | Partially implemented | Platform inventory offers filters and 017 describes readiness. Verify intended filters, combinations and pagination on the whole inventory. Related inventory-wide connectivity projection. |
| UX11 | GPS history | Unconfirmed → Unconfirmed | Partially implemented | Platform attempt history and reseller history exist. Recover original layout requirements and verify empty, multiple-attempt and paginated cases. BUG-01, BUG-02, UI-IMP-08. |
| UX12 | System Health | Unconfirmed → Unconfirmed | Partially implemented | PlatformHealth and 018 describe independent probes. Confirm current status and historical failures are clearly separate and timestamps are understandable. UI-IMP-05. |
| UX13 | Active navigation | Unconfirmed → Unconfirmed | Partially implemented | AppShell and browser navigation fixture cover selected routes. Verify all workspace states, nested routes and collapsed navigation. UI-IMP-07. |
| UX14 | Footer and favicon | Unconfirmed → Unconfirmed (related global work in 43.5.10) | Partially implemented | AuthLayout and BrandProvider contain footer and favicon behavior. Confirm consistency across workspaces and branded/default contexts. |
| UX15 | Dashboard language | Unconfirmed → Unconfirmed (related global work in 43.5.10) | Partially implemented | Customer dashboards and design-system formatters provide local examples. Verify terminology and singular/plural language across workspaces. BUG-03, UX16. |
| UX16 | Global visual/copy consistency | Unconfirmed → 43.5.10 | Partially implemented | Known templates and primitives cover selected screens. Verify a workspace-wide review against all GS categories. |
| UX17 | Map enhancement | Unconfirmed → Unconfirmed | Deferred | Owner brief identifies a deferred map item only. Recover original text, milestone, dependencies and acceptance criteria before planning. Related advanced maps. |
| UX18 | Map enhancement | Unconfirmed → Unconfirmed | Deferred | Owner brief identifies a separate deferred map item only. Keep its identity separate from UX17 until the source records are recovered. |
| UX19 | Route recovery | Unconfirmed → Unconfirmed | Partially implemented | App.jsx wildcard uses HomeRedirect. Confirm original expectations for an unknown URL, role-safe destination and explanatory feedback. AU-F01 covers auth-specific routing. |

## Step 43.5.10 global usability and consistency

The following is a **provisional identifier mapping** based on the supplied requirement order. No original mapping was located. All rows retain the confirmed global milestone 43.5.10. Confirm the mapping before quoting the IDs as historical fact or scheduling work by ID. Existing components provide examples only.

| Reference | Category | Origin → assignment | Status | Evidence and remaining acceptance |
|---|---|---|---|---|
| GS01 | Refresh | Unconfirmed → 43.5.10 | Requires reconciliation | Verify original mapping. Define one refresh contract, including retained filters, independent loading, failure and recovery. |
| GS02 | Page headers | Unconfirmed → 43.5.10 | Requires reconciliation | CustomerPageHeader exists. Verify mapping and reconcile against CV06. |
| GS03 | Action buttons | Unconfirmed → 43.5.10 | Requires reconciliation | Verify mapping and standardize hierarchy, placement, responsive labels and action states. |
| GS04 | Status badges | Unconfirmed → 43.5.10 | Requires reconciliation | Verify mapping and audit equivalent status terminology and styling across workspaces. |
| GS05 | Filters | Unconfirmed → 43.5.10 | Requires reconciliation | Verify mapping and compare search, clear, result counts and filter state across inventory and audit. UX02–UX04, UX10. |
| GS06 | Tables and pagination | Unconfirmed → 43.5.10 | Requires reconciliation | Verify mapping and standardize table density, responsive behavior and pagination. UX01. |
| GS07 | Forms and dialogs | Unconfirmed → 43.5.10 | Requires reconciliation | Verify mapping and standardize validation, keyboard and focus return, and destructive confirmation behavior. UI-IMP-03, UI-IMP-06. |
| GS08 | Imagery | Unconfirmed → 43.5.10 | Requires reconciliation | Verify mapping and establish asset, fallback, sizing and brand rules. Vehicle imagery catalog is separate. |
| GS09 | Scrollbars | Unconfirmed → 43.5.10 | Requires reconciliation | Verify mapping and audit nested scrolling, zoom and focus visibility. UI-IMP-06, UI-REG-01. |
| GS10 | Typography | Unconfirmed → 43.5.10 | Requires reconciliation | Verify mapping and standardize heading and content scales across workspaces. CV06, UX16. |
| GS11 | Loading, error and success | Unconfirmed → 43.5.10 | Requires reconciliation | Verify mapping and standardize availability, retry and outcome feedback. UI-IMP-03, UI-IMP-09, UX06. |
| GS12 | Spacing | Unconfirmed → 43.5.10 | Requires reconciliation | Verify mapping and check spacing, alignment and responsive rhythm. CV06, UX16. |
| CV06 | Global headers | Unconfirmed → 43.5.10 | Deferred | Owner brief confirms deferral. Review consistent premium headers, accent lines, typography and hierarchy, contextual subtitles, premium action buttons, responsive spacing/alignment, brand-aware Light and Dark, and contextual artwork where appropriate. Keep shared sidebar branding and workspace identity intact. GS02, GS10, GS12. |
| CV series, other IDs unrecovered | Historical gap | Unconfirmed → Unconfirmed | Requires reconciliation | No other CV identifier or exact wording located. Recover the source register. Preserve workspace-specific identity and shared sidebar branding while distinguishing CV06 from UI-REG-01. |
| Finance navigation separation, original ID unrecovered | Navigation enhancement | Unconfirmed → Unconfirmed | Partially implemented | BillingPage and billing modules provide overview, plans, subscriptions and invoices. Recover assigned step and verify five deliberate navigation destinations and permission scope, including Payments. Related billing mutation verification and UX13. |

## Authentication findings and next gate

| Reference | Category | Origin → assignment | Status | Evidence, dependencies and remaining acceptance |
|---|---|---|---|---|
| AU-F01 | Auth routing | 43.5.9.4 → 43.5.9.5 | Closed — accepted | Automatically verified and accepted. Router case/slash matching differed from branding pathname checks. Missing explicit brands could show generic platform navigation. Branding now follows registered routes, retains lowercase slug validation and blocks unknown, invalid or conflicting reseller contexts. Verified-host aliases preserve branding and hide the platform link. See [closure evidence](#step-43595-closure-evidence). |
| AU-F02 | Auth routing | 43.5.9.4 → 43.5.9.5 | Closed — accepted | Automatically verified and accepted. Reseller success copy was already corrected, but activation continued to generic reseller login. The confirmation and sign-in link now use the resolved branded reseller login, with the success destination captured at activation. Reload preserves brand and slug. Disposable HTTP tests covered wrong-reseller, invalid, expired and reused tokens. See [closure evidence](#step-43595-closure-evidence). |
| AU-F03 | Auth submission | 43.5.9.4 → 43.5.9.5 | Closed — accepted | Automatically verified and accepted. Login could submit before context resolved, failures lacked recovery and reserved hosts were rejected by the lookup validator. Required unresolved context now blocks login and activation, failures offer retry and obsolete lookups are ignored. Public lookup returns unbranded results for valid reserved hosts while preserving registration restrictions. Generic local and dedicated Platform login remain available. See [closure evidence](#step-43595-closure-evidence). |
| AUTH-R12 | Support configuration | 43.5.9.4 → Unconfirmed | Partially implemented | Configured reseller support destinations are supported. Owner to provide an approved SNA destination or explicitly retain the footer without one. Keep working reseller links. |
| AUTH-V02-12 | Device and performance verification | 43.5.9.4 → Unconfirmed | Partially implemented | Cycle 2 combined browser, zoom, touch emulation, animation and React profiling passed. Measure GPU utilization with hardware acceleration and verify on physical handsets. Keep office browser data and distinguish emulation. |
| ENH-AUTH-01 | Visual enhancement | 43.5.9.4 → To be decided | Deferred | Owner directs retention of Cycle 2 and deferral of visual fidelity. Compare future work with approved Dashboard-1 (Dark) and Dashboard-2 (Light), including globe realism, point density/coastlines, ocean views, depth, atmosphere, network fidelity, both environments, foreground waves, floor rings/reflections, typography and overall fidelity. Preserve all requirements and obtain explicit visual acceptance. |
| UI-REG-01 | Sidebar regression | 43.5.9.4 verification/owner brief; gate before 43.5.9.5 | Closed — accepted | Corrected, automated verification passed, and native browser zoom accepted by the product owner. See [closure evidence](#ui-reg-01-closure-evidence). Original verbatim criteria and reproduction matrix remain unrecovered. Related CV06, UX13, GS09. |

### UI-REG-01 closure evidence

- **Baseline:** Home PC, branch main, commit `0de2c69`. Expanded sidebar artwork disappeared at 1092 x 512 and 1024 x 480 CSS pixels in both themes for all six role fixtures (24 of 36 combinations). The Platform/Reseller artwork required 34rem of viewport height and the Tenant artwork required 38rem, while the desktop sidebar itself was width-gated.
- **Correction:** [Platform and Reseller CSS](frontend/src/components/analytics.css) and [Tenant CSS](frontend/src/components/customer-workspace.css) align artwork visibility with the desktop sidebar width breakpoint and cap artwork height in short viewports. Existing collapsed/mobile behavior, branding and navigation were preserved.
- **Automated verification:** Focused sidebar Chrome regression 1 passed, existing Chrome navigation/session regression 1 passed, frontend unit tests 18 passed. Production and fixture builds, browser-test syntax and Git diff checks passed. The baseline regression was reproduced before correction. One intermediate browser run timed out in existing sign-out setup; the focused rerun and navigation suite passed. [Chrome tests](backend/test/step42-navigation.browser.test.js).
- **Owner acceptance, 2 December 2026:** 7/7 checklist tests passed including both REG-07 subchecks. REG-01 Platform Administrator, REG-02 Reseller Administrator, REG-03 Business Tenant Administrator, REG-04 Business Tenant Manager, REG-05 Business Tenant Viewer, REG-06 Personal Customer, REG-07.1 branded Reseller logout/session, and REG-07.2 branded Business Tenant logout/session all passed. Native browser zoom was accepted. The Manager was redirected to the dashboard on direct access to `/users`; Viewer authorization passed.
- **Historical limitation:** The original verbatim criteria and original repro matrix remain unrecovered. Closure rests on the recovered artwork, native-zoom, branding, identity, contrast and navigation criteria, supplemented by the automated coverage and owner checklist. The 43.5.9.5 gate is satisfied.

### Step 43.5.9.5 closure evidence

- **Owner decision:** Completed and accepted on automated implementation evidence. The previously requested mandatory manual checklist was withdrawn. See the [Step 43.5 testing policy](ROADMAP.md#step-435-verification-and-acceptance-policy).
- **Executed suites:** 20 frontend unit tests, 7 disposable PostgreSQL HTTP integration tests and 2 Chrome browser runs passed. Total: 29 passed, zero failures and zero skips within these runs. Production and browser fixture builds, targeted ESLint, JavaScript syntax and Git diff checks passed. The focused Chrome run protected UI-REG-01. Earlier deferred and skipped suites outside this execution retain their existing dispositions.
- **Deployment limitation:** Verified-host Chrome coverage used controlled fixtures. Step 44 retains connectivity and security readiness verification. Step 46 and the existing Production hostname routing/proxy/TLS item track live DNS, production reverse-proxy behavior, production TLS and verified custom hostname connectivity. These deployment-dependent checks do not block this closure.

### Authentication requirement traceability

These are the historical design and verification requirements referenced by ENH-AUTH-01. They are not additional pending-item rows or accepted requirements. Cycle reports and the local recordings hold the verification evidence.

| Original requirements | Preserved scope and evidence |
|---|---|
| AUTH-R01, R02, R03 | Premium globe, ocean-facing and cursor behavior, atmospheric background. Cycle 1 Canvas, orientation and responsive evidence. |
| AUTH-R04, R05, R06, R07 | Panel proportions, typography/identity, professional copy, independently designed Light theme. Cycle 1 captures and owner decision retain the compositions. |
| AUTH-R08, R09, R10, R11 | Controls and interaction states, auth-wide consistency, animated regression, approved reference composition. Cycle 1 fixture and review followed by Cycle 2 full-turn evidence. |
| AUTH-R12, R13 | Configured support and feature presentation, mobile branding and logo legibility. R12 remains partial, with mobile emulation and handset limits recorded above. |
| AUTH-V02-01, 02, 03, 04 | Premium globe, density/coastlines, open-water visuals, atmospheric illumination. Cycle 2 theme captures and rotation evidence. |
| AUTH-V02-05, 06, 07, 08, 09 | Routes/pulses, pins, Dark environment, Light environment, Light floor rings. Cycle 2 theme comparisons and recordings. |
| AUTH-V02-10, 11, 12, 13 | Typography, accepted compositions, function/security/performance, direct comparison. Cycle 2 browser metrics, profiler and side-by-sides. V02-12 remains partial. |
| AU-F04 | Preserved security behavior. Fixture coverage checks token fragment consumption and cleanup. Maintain during AU-F01–AU-F03. No open corrective work identified in the supplied evidence. |

## Historical deferred work and roadmap

| Reference | Category | Origin → assignment | Status | Evidence, dependencies and remaining acceptance |
|---|---|---|---|---|
| Step 33.9.8 | Image security | 33.9.8 → Explicitly deferred, milestone unassigned | Deferred | AGENTS.md records all four requirements. General vehicle routes still accept imageUrl/imageType metadata. Dedicated image routes and Step 42 auth integration cover scoped upload, preservation and removal. Verify tenant ownership, rejection of arbitrary metadata, preservation on ordinary edits and authorized removal across every entry point. Related image catalog. |
| Vehicle make/model/variant image catalog | Enhancement | Unconfirmed → Unconfirmed | Deferred | Owner brief identifies the catalog. Confirm source, data model and fallback expectations. Depends on clear ownership/security rules for user-supplied images. |
| ADM-09 | Security architecture | Unconfirmed → Unconfirmed | Deferred | Retain delegated administrator roles and authentication-event storage as a single historical reference pending original scope. Define permission boundaries, audit event retention/access and safe migration before implementation. 018 documents current super_admin scope. |
| Step 43.5.4.10 | Audit action-label mapping | 43.5.4.10 → 43.5.4.10 | Implemented — verification pending | Shared audit-action-label mapping is used by PlatformAudit, DeviceInventoryPage and ResellerWorkspace. Compare the original action inventory with recognized labels and unknown-action fallback before declaring closure. |
| Step 43.5.4.11 | Billing mutation verification | 43.5.4.11 → 43.5.4.11 | Open | Billing implementation exists, but no complete acceptance record surfaced for the specified mutation scope. Recover the checklist and exercise permitted and forbidden mutations in disposable fixtures, including resulting states and audit. |
| Subscription conversion | Billing enhancement | Unconfirmed → Unconfirmed | Requires reconciliation | 013 documents subscription terms and billing conventions. 018 explicitly rejects customer-type conversion in generic tenant edits. Clarify which subscription transitions were intended and recover pricing/history rules. Earlier trial and conversion planning used Step 43.6; confirm placement under the approved operational-expansion roadmap. |
| Advanced map redesign | Enhancement | Unconfirmed → Unconfirmed | Deferred | Existing LiveTracking/Reports changes and browser tests cover some mapping features. Reconcile broader redesign against UX17 and UX18 before assigning work or naming acceptance criteria. |
| Inventory-wide GPS connectivity projection and filtering | Architecture/enhancement | Unconfirmed → Unconfirmed | Deferred | 017 describes provisioning readiness and trusted installation. Confirm freshness semantics and tenant-scoped projection before accepting accurate filters across the complete inventory rather than a loaded page. Related UX10 and Step 44. |
| Step 44 | Security and freshness | 44 → 44 | Open | Recover roadmap detail. Define freshness and unavailable-state rules with trusted telemetry, tenant scope and security validation. Relates to inventory-wide projection. |
| Step 45 | UAT | 45 → 45 | Open | Define role and workspace coverage, entry gates, defect disposition and owner sign-off. Depends on approved preceding readiness. |
| Step 46 | Deployment | 46 → 46 | Open | 016 explicitly defers production hostname routing, reverse proxy and TLS to 46. Confirm infrastructure, rollout, monitoring and recovery criteria and UAT dependencies. |
| Android application | Product development | Unconfirmed → Unconfirmed | Deferred | Confirm original roadmap placement, supported devices, sign-in/branding behavior and release acceptance. Physical handset verification of the web app is separate. |
| iOS application | Product development | Unconfirmed → Unconfirmed | Deferred | Confirm original roadmap placement, supported devices, sign-in/branding behavior and release acceptance. Physical handset verification of the web app is separate. |
| Production infrastructure planning | Architecture | Unconfirmed → Related to Step 46, assignment unconfirmed | Open | Agree topology, operations responsibilities, capacity, backups, observability and recovery. 016 documents deployment routing/TLS dependencies. |
| AutoTel operational feature parity | Product assessment | Unconfirmed → Unconfirmed | Open | Recover comparison scope and reconcile confirmed workflows with Fleetile and independent SNA requirements before finalizing Step 43.6. Detailed placement and release priority remain unassigned. |
| Production hostname routing/proxy/TLS | Deployment dependency | 42 → 46 | Deferred | Additional finding explicitly documented in 016. Verify real hostname routing and TLS, correct tenant presentation and revoked/pending domain behavior. Related AU-F03, Step 46. |
| Step 42.5 owner-approved provider verification | Operational verification | 42.5 → 42.5 verification | Blocked | Additional finding from 017. Verify disposable provisioning/reuse, controlled conflicts and retries, readiness, tenant scope, trusted telemetry cutoffs and polling lifecycle. Depends on owner approval and a disposable provider. Office Traccar was unavailable in prior verification. |

## Verification register

| Reference | Category | Origin → assignment | Status | Evidence, dependencies and remaining acceptance |
|---|---|---|---|---|
| Original office reload timeout | Environment | 43.5.9.4 office verification → Unconfirmed | Requires reconciliation | A reload returned an empty page. Later ordinary reloads passed. Later resource errors resemble the symptom but do not prove the original cause. Capture browser/network diagnostics on recurrence. |
| Chrome resource failure | Environment | 43.5.9.4 office/Cycle 1 → Unconfirmed | Open | Earlier combined run failed with ERR_INSUFFICIENT_RESOURCES. Cycle 2 combined run passed 1/0/0 under a lower-resource configuration. Repeat on representative office capacity if needed and retain both outcomes. |
| Disposable PostgreSQL integration suites | Verification | Steps 42, 42.5 and 43 → Their disposable suites | Implemented — verification pending | Latest repository run reported 36 pass, 0 fail and 3 skipped. Auth, GPS provisioning and platform operations require explicitly enabled disposable databases. Do not use the office database or treat skips as passes. |
| Physical handset verification | Verification | 43.5.9.4 → Unconfirmed | Open | Touch emulation and 390×844/360×800 captures passed as reported. Verify on physical handset hardware and representative browsers. Same work as the handset portion of AUTH-V02-12. |
| Hardware GPU utilization | Performance verification | 43.5.9.4 → Unconfirmed | Open | Software-oriented Chrome performance and React profiling evidence retained. Measure utilization on hardware-accelerated Chrome with a documented device and workload. Same work as the GPU portion of AUTH-V02-12. |

## Fleetile assessment reconciliation

The owner approved registering these references for review. The Fleetile demo is currently inaccessible because provider credentials changed. The assessment notes establish requested scope; SNA source, tests and module documentation establish current coverage. Step 43.6 is now approved as the operational expansion milestone. The table preserves earlier priority and placement recommendations for traceability. Those recommendations are discovery triage, with approved release classifications still pending under the [new framework](ROADMAP.md#release-priorities). The four implemented, eleven partially implemented, seventeen missing and three investigation-only entries retain their reconciliation status.

Evidence shortcuts: [Dashboard](frontend/src/pages/DashboardPage.jsx), [Reports UI](frontend/src/pages/VehicleReportsPage.jsx), [Report engine](backend/src/services/vehicle-reports.js), [Step 41 scope](backend/database/step-41-vehicle-reports.md), [Report unit tests](backend/test/vehicle-reports.test.js), [Fleet Operations](frontend/src/pages/FleetOperationsPage.jsx), [Fleet API](backend/src/routes/fleet.routes.js), [Live Tracking](frontend/src/pages/LiveTrackingPage.jsx), [Tracking data](frontend/src/pages/live-tracking-data.js), [Vehicle API](backend/src/routes/vehicle.routes.js), [Maps](frontend/src/components/EnterpriseMap.jsx), [Alerts UI/API](frontend/src/pages/AlertsPage.jsx) / [routes](backend/src/routes/alerts.routes.js), [Alert worker](backend/src/services/alert-worker.js), [Alert design](backend/database/014_alerts_notifications_geofencing.md), [Alert forwarding tests](backend/test/alert-forwarding.test.js), [Platform search](frontend/src/components/PlatformSearch.jsx), [Search service](backend/src/services/platform-search.service.js), [HTTP tests](backend/test/step42-auth.integration.test.js), [Platform HTTP tests](backend/test/platform-operations.integration.test.js), [Chrome fixture](backend/test/step42-navigation.browser.test.js). Tests cited below are existing checked-in evidence, not new execution results. Absence of direct tests is recorded where evidence is adjacent only.

| Reference | Capability | Status | Evidence and overlap | Remaining work and dependencies | Recommended priority / proposed placement |
|---|---|---|---|---|---|
| FLT-01 | Daily trip and alert KPIs | Partially implemented | Dashboard vehicle/GPS metrics; Reports trip totals and Alerts history exist. Report unit/HTTP tests cover reports, not these dashboard KPIs. UX05, UX15. | Define local-day/timezone, alert counting basis, drilldowns, authorized scope and incomplete data behavior. | P1 / Dashboard analytics after timezone decisions |
| FLT-02 | Driver management and analytics | Partially implemented | Fleet Operations/API support driver CRUD, deactivation and assignments; HTTP tests cover Manager assignment and restrictions. FLT-14. | Define driver-level metrics and historical assignment attribution, including driver changes within a trip. | P2 / Driver analytics |
| FLT-03 | Fuel efficiency and cost | Missing | Reports and billing concern GPS distance and subscription finance; no fuel feature or direct tests found. FLT-22. | Inventory device inputs; distinguish measured from estimated usage, and define fuel price, currency, units and coverage. | P3 / Telemetry and fuel discovery |
| FLT-04 | Average trip duration | Implemented | Reports UI renders Report engine average duration; report unit/HTTP suites cover the report pipeline. UX05, FLT-01. | Retain report semantics; separately approve a dashboard placement and add a direct rendering assertion if requested. | P2 / Dashboard analytics if expanded |
| FLT-05 | Business-oriented trip categories | Missing | Reports offers trip, mileage, stop and activity report types, not Business-use classification. No direct tests found. | Define taxonomy, manual versus rule classification, permissions, corrections and export behavior. | P2 / Business trip reporting |
| FLT-06 | Recent operational activity feed | Partially implemented | Alerts history and admin/reseller audit previews exist; Chrome verifies scoped previews. Tenant dashboard has vehicle records, not a consolidated operational feed. UX06, UX09, UI-IMP-04. | Define event sources, window, ordering, redaction and tenant visibility; keep audit and operational feeds distinct. | P2 / Dashboard analytics |
| FLT-07 | Historical fleet utilization | Partially implemented | Report engine and Fleet Activity expose movement, stops, distance and active vehicle counts; report tests cover interval privacy. FLT-01, UX05. | Define utilization denominator, eligible fleet/time, coverage, and aggregation; instantaneous status is not utilization. | P2 / Historical fleet analytics |
| FLT-08 | Customer Pre-Notices | Requires investigation | Alerts/onboarding are adjacent; no confirmed equivalent or direct tests. | Recover demo evidence or owner use cases before defining workflow, actors or data. | P3 / Product discovery only |
| FLT-09 | Security Codes | Requires investigation | Invitation tokens are unrelated; no confirmed equivalent or direct tests. FLT-33 is a separate request. | Verify purpose and threat model before treating it as PIN, authentication or device control. | P3 / Product discovery only |
| FLT-10 | Secure temporary location sharing | Missing | Live Tracking is authenticated; no scoped public location-sharing workflow or direct tests found. Step 44 security; FLT-24, FLT-31?FLT-34. | Design a single secure sharing service and management flow; see safeguards below. | P1 / Security review alongside Step 44, delivery unassigned |
| FLT-11 | Global search with Ctrl+K | Partially implemented | Platform search and service implement Ctrl/Cmd+K and scoped results; Platform HTTP and Chrome cover results/navigation. GS05, UX02?UX04. | Define Tenant/Reseller search scope and data projections before extending; test shortcut conflicts and isolation. | P2 / Role-scoped search after global usability work |
| FLT-12 | Multilingual support | Missing | UI copy is embedded; locale-aware formatting is not translation. UX15, UX16, GS10; no translation tests found. | Obtain locales, translation ownership, fallback, pluralization and layout requirements. | P3 / Localization foundation |
| FLT-13 | Alert fatigue and deduplication | Partially implemented | Alert worker/014 implement cooldown and bounded ingestion deduplication; forwarding tests cover ingestion, not comprehensive fatigue policy. UI-IMP-04, UX06, UX12. | Review per-rule controls, cross-channel duplicates, grouping and quiet policies against notification safety. | P1 / Alert reliability |
| FLT-14 | Search by assigned driver | Implemented | Live Tracking includes driverName in roster search; Fleet API and HTTP tests cover assignment. Chrome covers roster generally; direct driver-name search assertion not identified. FLT-02, GS05. | Retain existing scope and add a focused search regression if needed. | P2 / Tracking verification |
| FLT-15 | Expandable roster cards | Implemented | TrackingVehicleRow expands selected card with details/actions; Chrome fixture covers roster and selection. FLT-17, UX16. | Preserve keyboard, touch and expanded-state behavior during future tracking work. | P2 / Tracking verification |
| FLT-16 | Status-colored directional markers | Implemented | Live Tracking marker styling and Tracking data direction guard use supported state and fresh course; live-tracking-data unit and Chrome map coverage. FLT-26, Advanced map redesign. | Retain stationary, stale and unknown behavior; agree any further marker treatment separately. | P2 / Tracking verification |
| FLT-17 | Floating collapsible telemetry panel | Partially implemented | Selected-vehicle summary, expanded roster and details dialog exist; Chrome verifies detail/focus interactions. FLT-15, FLT-18?FLT-22. | Decide whether a distinct floating collapsible panel adds value; reuse existing data and preserve map controls. | P2 / Tracking UX |
| FLT-18 | GSM signal strength | Missing | GPS/SIM connectivity and freshness are adjacent, not measured GSM strength. No direct tests. UX10, inventory connectivity projection, Step 44. | Validate protocol attributes, units, calibration, freshness and unsupported-device behavior. | P2 / Telemetry projection |
| FLT-19 | Tracker battery telemetry | Missing | Alert worker supports low-battery events; no continuous numerical battery monitoring or direct test found. FLT-13, Step 44. | Distinguish tracker backup charge, voltage and vehicle power; confirm mappings per protocol. | P2 / Telemetry projection |
| FLT-20 | Ignition ON/OFF | Partially implemented | Ignition alerts exist; Report engine uses observed ignition and Tracking data uses it for supported idle. Reports and tracking unit tests cover those uses. FLT-13, Step 44. | Expose explicit live ON/OFF/unknown, timestamp and supported/stale states; verify false is not absent. | P1 / Telemetry projection |
| FLT-21 | Vehicle altitude | Missing | Position response alone is not a supported presentation. No live altitude field or direct test found. Step 44. | Verify altitude source, units, accuracy, and unavailable/stale display before projecting. | P3 / Telemetry projection |
| FLT-22 | Odometer and distance | Partially implemented | Step 41 Reports provides trusted GPS mileage and partial coverage; report engine/tests support distance, not authoritative odometer monitoring. FLT-03, Step 44. | Distinguish hardware odometer, GPS-derived distance and resets; define reconciliation and precision. | P1 / Trusted distance and telemetry |
| FLT-23 | Contextual history shortcut | Partially implemented | Reports has vehicle/date filters, trip routes and playback; Chrome covers report maps. Live vehicle details lack a direct scoped history shortcut. Advanced map redesign, FLT-30. | Define a safe preselected vehicle/date handoff and preserve report authorization and install boundaries. | P1 / Tracking-to-reports integration |
| FLT-24 | Contextual location-sharing shortcut | Missing | Live vehicle details and role checks are adjacent; no sharing action or direct tests. FLT-10, FLT-31?FLT-34. | Add only after sharing authorization and management are available. | P2 / Secure sharing integration |
| FLT-25 | Google Maps provider evaluation | Requires investigation | Maps currently implements OSM Street and Esri Satellite; Chrome uses controlled tiles. UX17, UX18, Advanced map redesign. | Compare terms, cost, quotas, privacy, attribution, accessibility and integration. No provider migration approved. | P3 / Map architecture assessment only |
| FLT-26 | Configured overspeed visualization | Partially implemented | Alert worker evaluates overspeed rules; Live Tracking styles operational states, not configured violation overlays. Alert/report tests are adjacent only. FLT-13, FLT-16, FLT-27. | Define threshold precedence and freshness; visualize confirmed violations separately from raw speed. | P1 / Tracking and alerts integration |
| FLT-27 | Speed-based filtering | Missing | Existing roster filters are group, connectivity, installation and position; no speed filter or direct test found. GS05, FLT-26. | Define speed ranges, units, zero and stale/unknown treatment. | P2 / Tracking filters |
| FLT-28 | Needs-attention-first sorting | Missing | Tracking roster filters and pages results; no dedicated attention ranking or direct tests. UX12, FLT-26. | Define operational ordering and stable ties; avoid ranking unsupported fields as incidents. | P2 / Tracking filters and sorting |
| FLT-29 | Fastest-first sorting | Missing | Live Tracking displays reported speed without dedicated ranking or direct tests. FLT-27, FLT-28. | Define fresh numeric sort, stable ties and missing placement independently of violations. | P2 / Tracking filters and sorting |
| FLT-30 | Live route trails with arrows | Missing | Historical route playback and live point direction exist; Chrome covers those separately. No live trail feature or direct tests. UX17, UX18, FLT-16, FLT-23. | Define bounded trail window, gaps, scope, rendering and refresh load without interpolation across known gaps. | P2 / Advanced map and telemetry workstream |
| FLT-31 | Time-based sharing expiry | Missing | Existing login/invitation expiry is separate. No share-link expiry or direct tests. FLT-10, FLT-32. | Define bounded TTL, UTC deadlines and server-side expiry enforcement. | P1 / Secure sharing core |
| FLT-32 | Current-trip-based sharing expiry | Missing | Historical trip reconstruction is adjacent, not a real-time trip-end contract. No direct tests. FLT-10, FLT-31. | Validate real-time end detection, stale/unknown behavior and an absolute fallback TTL. | P2 / Secure sharing extension |
| FLT-33 | PIN-protected tracking links | Missing | No share-link PIN workflow or direct tests. FLT-10; separate from FLT-09. | Define optional PIN, secure storage and attempt rate limits with abuse monitoring. | P2 / Secure sharing extension |
| FLT-34 | Configurable tracking-link privacy | Missing | Current workspace authorization is adjacent, not a public share projection. No direct tests. FLT-10, FLT-31?FLT-33. | Define disclosure options for coordinates, identity and recency; default to minimum disclosure. | P1 / Secure sharing core |
| FLT-35 | Hybrid and terrain layers | Missing | Maps offers Street and Satellite only; Chrome covers those layers. UX17, UX18, FLT-25. | Assess lawful tile/overlay sources, attribution, cost and UX; preserve current providers pending approval. | P3 / Advanced map assessment |

### Shared design safeguards and overlap

- Treat FLT-10, FLT-24 and FLT-31?FLT-34 as one sharing initiative with separate acceptance references. Validate tenant and vehicle ownership and role-based sharing authorization. Use unguessable tokens, revocation, automatic expiration, active and expired link management, PIN attempt limits, restricted public projections, audit logging and reseller-aware branding where applicable. These are SNA design considerations, not Fleetile verification claims.
- Treat FLT-18?FLT-22 as a telemetry inventory and projection review aligned with Step 44 freshness work. Distinguish unsupported, unavailable, stale and actual zero values. Keep measured and estimated fuel separate, raw speed separate from a configured violation, and historical utilization separate from a live status snapshot.
- UX17 and UX18 overlap the advanced maps workstream and FLT-25/30/35 at theme level only. Their original scopes remain unrecovered. These links do not assign any specific FLT request to either historical ID.
- With Step 43.5.9.5 accepted, Step 43.5.10 is next. Reconcile Fleetile and AutoTel with independent SNA requirements before submitting the detailed Step 43.6 scope and release classifications for approval. Step 45 remains the comprehensive UAT gate.

## Reconciliation and owner decisions

- Confirm historical registers or supply their original locations. Recovery priorities are BUG-01–BUG-05 original repros and acceptance artifacts, exact UI-IMP and UX wording/criteria, UX17 and UX18 scope, original GS01–GS12 mapping, missing CV-series items, the Finance assignment, and the original UI-REG-01 repro and acceptance matrix for historical traceability.
- Confirm SNA support disposition, future ENH-AUTH-01 timing, and how handset/GPU evidence carries forward. Confirm the outstanding formal disposition of 43.5.9.4 separately from the accepted UI-REG-01 gate.
- Keep shared work linked. Customer selectors are UI-IMP-01/UI-IMP-02/UX02/GS05. Reseller and audit selectors are UI-IMP-02/UX03/UX04/GS05. Feedback is UI-IMP-03/04/06/09, UX06 and GS07/09/11. Current versus historical health is UI-IMP-05/UX12. Active navigation is UI-IMP-07/UX13. GPS history is BUG-01/02, UI-IMP-08 and UX11. Grammar is BUG-03/UX15/UX16. Header standardization is CV06/GS02/GS10/GS12. Map deferrals overlap the advanced maps entry with the mapping pending. Physical handset and GPU rows are evidence trackers for AUTH-V02-12. Deployment hostname routing remains under Step 46 with Step 44 readiness coverage. The related AU-F03 functional correction is accepted under Step 43.5.9.5.
