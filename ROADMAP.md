# SNA Fleet Management Product Roadmap

## Approved product strategy

On 2 December 2026 the product owner approved **Option B: comprehensive operational parity before commercial launch**. SNA Fleet will consolidate confirmed AutoTel and Fleetile findings with independent SNA requirements. Parity applies to relevant, confirmed and approved capabilities. Product design remains independent and preserves SNA Fleet architecture, branding, premium Light and Dark interfaces, multi-tenant security and reseller capabilities.

## Approved sequence

| Step | Milestone |
|---|---|
| 43.5 | Enterprise UI/UX Modernization |
| AWS demo checkpoint | Deployment and acceptance before Step 43.6; no commercial customer migration |
| 43.6 | Comprehensive Operational Feature Expansion |
| 43.7 | Mobile Applications |
| 44 | Security, Connectivity and Performance |
| 45 | Comprehensive User Acceptance Testing |
| 46 | Production Deployment |

The revised deployment sequence is:

1. Complete Step 43.5 Enterprise UI/UX Modernization.
2. AWS demo deployment and acceptance checkpoint.
3. Step 43.6 Comprehensive Operational Feature Expansion.
4. Step 43.7 Mobile Applications.
5. Step 44 Security, Connectivity and Performance.
6. Step 45 Comprehensive UAT.
7. Step 46 Production Deployment.

## Step 43.5.11 Responsive Layouts and Accessibility

The product owner confirmed the historical title and authorized a focused remediation milestone on 3 December 2026. Review representative mobile, tablet, desktop and short-height layouts, zoom/reflow, keyboard navigation, focus, semantic controls and visual accessibility across Platform, Reseller, Business and Personal workspaces. Target applicable WCAG 2.2 AA criteria. Credit accepted Step 43.5.10 and UI-REG-01 work and preserve authorization, branding and existing operational behavior.

The original detailed criteria for UX02, UX03, UX07–UX09, UX11 and UX19 remain unrecovered. The current authorization covers responsive and accessibility gaps in applicable workflows. Broader redesign and recovery requirements remain in the register. On 3 December 2026 the product owner accepted the implemented and verified scope. **Step 43.5.11 is Closed — Accepted.** Step 43.5.12 subsequently closed with product-owner acceptance. See [Step 43.5.11 evidence](STEP_43_5_11_EVIDENCE.md).

## Step 43.5.12 consolidated visual and usability acceptance

The consolidated office cycle passed targeted and broader browser configurations, the native login zoom check, frontend and backend unit suites, and all three isolated PostgreSQL integration suites. The Audit Logs word-wrap issue was corrected and verified with a targeted follow-up in both themes. The product owner passed all 10 manual checks, including the actual default SNA browser-tab symbol and the TrackNova fallback. Custom reseller favicon coverage remains automated. The final Live Tracking count wording and Reseller Dashboard self-link corrections passed focused Chrome verification. Minor breadcrumb truncation is deferred. Physical devices, screen readers, live GPS and comprehensive accessibility auditing remain outside the verified scope. **Step 43.5.12 is Closed — Accepted.** See [consolidated evidence and manual results](STEP_43_5_12_EVIDENCE.md).

## Step 43.5.13 final Git review and publication

**Step 43.5 — Enterprise UI/UX Modernization is Closed — Accepted** within the implemented and verified scope. Final acceptance included all 10 manual checks and 76 passing TAP results representing 71 de-duplicated registered results, with zero failures or skips in the final runs. Approved deferrals and unresolved requirements remain in the register. The product owner authorized Step 43.5.13 — Final Git Review, Commit and Push. Publication is complete upon verification that local and GitHub main point to the reviewed commit. The active demo checkpoint is AWS.

## Demo deployment checkpoint

AWS is the active demo checkpoint. AWS-03 was accepted after independent verification of the installation; its original exit code 1 and AWS-DEP-05/06 remain historical/open respectively. Owner-reported later connectivity observations do not establish physical movement acceptance. AWS-06 Brevo and AWS-07 final acceptance remain outstanding; retain all twelve DEMO-SCOPE-01 capabilities. The earlier Oracle record below remains historical. The Karachi correction TZ-01 is an immediate maintenance item, with separate AWS release approval required. [AWS evidence](AWS_03_1_DEPENDENCY_ASSESSMENT.md) · [Master register](MASTER_PENDING_ITEMS_REGISTER.md#aws-and-operational-requirements-reconciliation)

The Product Owner authorized immediate local development of Unified Vehicle Workspace and associated map refinement. TZ-01 remains locally verified and its AWS rollout is deferred for a combined release and consolidated Product Owner acceptance after the workspace is complete and verified. The existing AWS demo remains in service. Bidirectional GPS migration, remaining Step 43.6 workstreams and AutoTel remain on hold. [Local workspace scope and evidence](UNIFIED_VEHICLE_WORKSPACE_EVIDENCE.md).

The Product Owner approved capacity based on all nonarchived vehicles, including vehicles without GPS. The provider controls the allocation through existing plan terms. Authorized customers may self-register unassigned identifiers and correct identifiers without individual approval. GPS actions use no separate quota. Preserve tenant and reseller isolation, global uniqueness, provider inventory and historical boundaries. Combined TZ-01 and workspace deployment remains on hold pending local verification and separate release approval.

AWS-PUB-03 is an approved P1 commercial launch gate under Step 44, or earlier for larger pilots/mobile verification. The owner-approved demo Option A remains in effect. Permanent trusted-proxy and per-client authentication limits require separate implementation and spoofing regression. Stable ingress, protocol hardening and deployed verification are tracked in the register.

The owner reports that Mumbai VCN networking, Internet Gateway, route table, security list and public subnet were provisioned and an SSH RSA key pair was generated. The planned Ubuntu 24.04 ARM64 compute instance is VM.Standard.A1.Flex with 2 OCPUs, 12 GB RAM and a 50 GB boot volume. Oracle host capacity blocked launch. No successful instance or public IP is confirmed, and SSH connectivity and server installation remain pending. The approved retry strategy is up to 48 attempts at 15-minute intervals using the existing network. Retry execution is unconfirmed. The PKR 0 recurring infrastructure target depends on eligibility, allowances and capacity. No paid infrastructure is authorized.

SMTP-DEMO-01 is approved and pending implementation at this checkpoint. Use a separate Brevo account registered with a different email from the existing SNA Technologies account, dedicated SNA Fleet credentials, and the established Cloudflare DNS, email routing and Brevo outbound approach. Configure SPF, DKIM and DMARC. Select SMTP or HTTPS API based on hosting connectivity. Preserve the existing SNA Technologies mail infrastructure. The sending domain and sender address remain to be finalized. The PKR 0 recurring email target depends on provider eligibility and usage allowances.

UI-REG-01 and Step 43.5.9.5 are closed and accepted. Step 43.5.10 (Global Standardization) was formally closed and accepted, but its acceptance was reopened following product-owner visual inspection of the actual running application. Batches A through F, CV-06, GS-01 through GS-12 and UI-IMP-10 remain historically accepted; Batch G — Cross-Module Visual Consistency and Layout Optimization — was authorized and subsequently accepted within its implemented and verified scope. The 70-test corrected baseline passed, 0 failed and 0 skipped. Residual UX requirements remain documented in the [Master Pending Items Register](MASTER_PENDING_ITEMS_REGISTER.md).

## Step 43.5.10 formal closure

On 3 December 2026, the product owner accepted Batch G within its implemented and verified scope and authorized formal closure. **Batch G and Step 43.5.10 — Global Standardization are Closed — Accepted.** The original acceptance, subsequent reopening and corrective continuation remain part of the historical record. Outstanding and deferred items retain their recorded placement.

Batch G corrective implementation now includes:

- Module-oriented sidebar entries for Customers and Reseller Customers.
- Canonical Platform customer directory `/platform/customers` and detail `/platform/customers/:id` browser routes.
- A prominent Create Customer action within customer directories.
- Structured GPS inventory tables and adaptive master-detail presentation.
- Human-readable provisioning durations.
- Optimized Audit Logs table presentation.
- Standardized creation form hierarchy.
- SNA Fleet default favicon and reseller/custom-customer favicon fallback behavior.
- Shared button hierarchy, reseller directory spacing and locally hosted, approved symbol-only default favicons.

## Step 43.5 verification and acceptance policy

The product owner approved this policy on 28 November 2026 and reaffirmed it at Step 43.5.9.5 closure.

- Complete implementation and automated verification for each individual Step 43.5 phase. Protect previously accepted functionality with automated regression coverage.
- Routine product-owner manual testing is not a per-phase gate. Consolidated product-owner visual and usability acceptance takes place in Step 43.5.12.
- Require targeted manual testing only when genuinely necessary. Document the reason and specific scope before treating it as a gate.
- Deployment-dependent checks retain their roadmap placement. Step 44 covers security and connectivity readiness, and Step 46 retains production DNS, reverse proxy, TLS and verified hostname checks through the existing deployment item in the register.

### Impact-based automated verification

Effective from Step 43.5.11 and applied successfully during that milestone. The frontend changes received targeted browser and unit checks, build, lint and syntax verification, and a consolidated frontend Chrome run for closure. Unaffected backend and PostgreSQL suites were outside the verification impact. The owner also authorized targeted verification for the remaining Batch G corrections.

| Change category | Required verification |
|---|---|
| CSS, spacing and typography | Build, lint and targeted visual/browser verification |
| Frontend functionality | Relevant frontend unit and browser tests |
| Navigation and routing | Targeted navigation and authorization regression |
| Backend functionality | Relevant backend unit and integration tests |
| Database changes | Relevant PostgreSQL integration tests |
| Security and isolation | Comprehensive verification of affected security boundaries |
| Major milestone closure | Consolidated regression |
| Production readiness | Comprehensive regression and UAT |

Reuse isolated disposable infrastructure safely, parallelize independent checks where practical, and record durations to identify bottlenecks. Avoid repeating unrelated full suites after minor corrections. Preserve assertions, required coverage and reported errors. Keep Step 43.5.12 consolidated owner acceptance and request manual checks only with a specific, justified need.

## Release priorities

| Priority | Release rule |
|---|---|
| P0 — Critical | Mandatory before commercial launch. |
| P1 — Core operational | Mandatory before commercial launch. |
| P2 — Advanced operational | Target before commercial launch. Deferral requires explicit product-owner approval. |
| P3 — Enhancement | Eligible for post-launch releases. |

The framework is approved. Per-reference release classifications still require reconciliation and owner review. Historical statuses and Fleetile triage recommendations do not establish launch blockers.

## Step 43.6 approved Phase A planning baseline

The newly discussed unified vehicle workspace (UVW-01–12) and bidirectional GPS migration (MIG-01–07) are proposed scope awaiting approval. The owner confirmed monthly per-vehicle provider-controlled capacity and customer-managed devices, including customer-controlled transfer with the same entitlement (UVW-08 Option A). Advanced pricing and lifecycle automation remain optional/deferred. Assess overlap with existing provisioning, licensing, history and the approved workstreams before revising scope or estimates. [Master register](MASTER_PENDING_ITEMS_REGISTER.md#unified-vehicle-workspace-and-billing)

Phase A is **Closed — Accepted**. The owner approved the technical direction, six-batch structure and Fleetile priorities in the [implementation plan](STEP_43_6_IMPLEMENTATION_PLAN.md). The eleven numbered workstreams remain the traceability structure. The owner authorized local implementation under the Comprehensive Remaining Web Platform master prompt. The [execution record](COMPREHENSIVE_WEB_PLATFORM_IMPLEMENTATION.md) maps all 162 baseline references to the new batches and records their resume points. AWS deployment and native applications remain outside this authorization.

| Batch | Delivery package |
|---|---|
| A | Trusted Operational Data Foundation |
| B | Live Tracking and Alert Intelligence |
| C | Operational Analytics, including P2 fuel management subject to detailed Batch C decisions |
| D | Secure Location Sharing |
| E | Vehicle Catalog, Search and Localization |
| F | Consolidated Operational Acceptance |

AutoTel evidence recovery under 43.6.9 remains on hold. IMG-CATALOG-01 remains independently deliverable at P2 once its prerequisites and implementation are authorized. The AWS demo deployment and acceptance checkpoint is active. Batch A remains unauthorized pending the checkpoint or an explicit owner decision to change the sequence.

The following are planning groupings. Final scope, individual priorities and numbered substeps are pending. Each FLT reference has one primary grouping below. Cross-cutting dependencies remain linked in the register.

| Workstream | Existing capability and reconciliation focus |
|---|---|
| Operational dashboard and analytics | Extend existing customer summaries and report aggregates where approved. Review daily trip and alert KPIs, average trip duration placement, operational activity and historical utilization. FLT-01, FLT-04, FLT-06, FLT-07. |
| Advanced vehicle telemetry | Reconcile current ignition, connectivity, alert and GPS distance evidence with protocol capabilities. Establish supported, unavailable, stale and actual-zero semantics, plus odometer provenance. FLT-18–FLT-22. |
| Advanced Live Tracking and maps | Preserve existing driver search, expandable cards and directional markers. Review telemetry panels, map provider assessment, violation display, filtering, sorting, trail gaps and additional layers. UX17 and UX18 remain unverified historical links. FLT-14–FLT-17, FLT-25–FLT-30, FLT-35. |
| Lightweight vehicle imagery catalog | Add a legally usable central catalog with make/model/generation matching where reliable and category illustrations. Preserve authorized customer-uploaded images ahead of catalog and category fallback assets. P2, with initial Pakistan model focus and no paid image API. |
| Secure live location sharing | Scope one service and management flow covering authorization, minimum public disclosure, audit, revocation, expiry and PIN abuse controls. Keep the vehicle shortcut dependent on the core flow. FLT-10, FLT-24, FLT-31–FLT-34. |
| Driver management and analytics | Preserve existing driver management and scoped assignments. Define historical attribution before driver analytics. FLT-02. |
| Fuel management and analytics | Verify device capability and distinguish measured from estimated consumption before defining efficiency and cost. FLT-03. |
| Trip and journey management | Reuse existing trusted Reports & Analytics. Reconcile trip taxonomy and contextual vehicle history. FLT-05, FLT-23. |
| Alert intelligence and notification management | Start from existing cooldown, deduplication and channel handling. Reconcile the wider alert fatigue policy. FLT-13. |
| Additional operational capabilities from AutoTel | Recover and verify AutoTel workflows before mapping them to existing requirements. Track Fleetile Pre-Notices and Security Codes separately as investigation only. FLT-08, FLT-09. |
| Global search and multilingual support | Preserve Platform Ctrl/Cmd+K search. Define authorized Tenant and Reseller search scope and localization requirements. FLT-11, FLT-12. |
| Consolidated operational verification | Add workflow, protocol, hardware, privacy, performance and cross-role coverage to existing evidence. Feed Step 45 acceptance without duplicating its gate. |

## Discovery and launch gates

### Approved vehicle imagery roadmap

Step 43.6 will assess and implement the shared lightweight intelligent vehicle imagery catalog at P2 priority, targeting before commercial launch unless explicitly deferred. The resolution hierarchy is:

1. Authorized customer-uploaded vehicle image.
2. Matching central catalog image.
3. Vehicle category illustration.
4. Generic vehicle fallback.

The catalog will use PostgreSQL metadata and existing or approved free storage allowances. The recurring target cost is PKR 0, with no guarantee of infrastructure allowance. Paid commercial vehicle image APIs are not authorized. Initial matching will focus on commonly encountered models in Pakistan.

Platform Administrator catalog management and an expandable catalog architecture are planned. Comprehensive global exact variant, model-year and color coverage remains post-launch. Step 43.7 will reuse the shared backend hierarchy in Android and iOS applications instead of creating independent mobile catalogs.

Vehicle image security hardening remains scheduled for Step 44. It will prevent arbitrary `imageUrl`/`imageType` assignment, enforce tenant ownership and authorized association/removal, preserve existing images during ordinary edits, and verify cross-tenant protections. Catalog functionality must remain secure from inception; Step 44 scheduling does not permit insecure catalog implementation.

- Fleetile assessment is incomplete because the provider changed the demo credentials. Validate outstanding observations when access or reliable evidence is available. Pre-Notices, Security Codes and provider evaluation stay in discovery. No Google Maps migration is approved.
- Recover AutoTel assessment materials and compare confirmed workflows against SNA source, tests, documentation and the register. Deduplicate AutoTel, Fleetile and SNA work before seeking approval for the detailed Step 43.6 scope.
- Reconcile historical descriptions and milestone placements with the owner. Earlier project discussion used Step 43.6 for trial and subscription conversion. Preserve conversion requirements and track their exact scope and placement as unresolved. Earlier references to Step 44 security and freshness describe narrower historical work within the newly approved title. UX17 and UX18 still lack recoverable original definitions.
- Begin internal testing early and use controlled pilots before commercial customer migration. Preserve comprehensive Step 45 UAT and Step 46 production deployment gates.
- Commercial launch requires approved operational coverage, verified hardware and protocol compatibility, complete web and appropriate mobile workflows, tenant isolation, role-based authorization, reseller enforcement, operational reliability and performance, customer onboarding and commercial workflows, production monitoring, backups and recovery, real-world UAT and controlled migration.
