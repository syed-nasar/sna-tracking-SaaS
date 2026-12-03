# SNA Fleet Management Product Roadmap

## Approved product strategy

On 2 December 2026 the product owner approved **Option B: comprehensive operational parity before commercial launch**. SNA Fleet will consolidate confirmed AutoTel and Fleetile findings with independent SNA requirements. Parity applies to relevant, confirmed and approved capabilities. Product design remains independent and preserves SNA Fleet architecture, branding, premium Light and Dark interfaces, multi-tenant security and reseller capabilities.

## Approved sequence

| Step | Milestone |
|---|---|
| 43.5 | Enterprise UI/UX Modernization |
| Oracle Cloud demo checkpoint | Internal demo and testing deployment; no commercial customer migration |
| 43.6 | Comprehensive Operational Feature Expansion |
| 43.7 | Mobile Applications |
| 44 | Security, Connectivity and Performance |
| 45 | Comprehensive User Acceptance Testing |
| 46 | Production Deployment |

The revised deployment sequence is:

1. Complete Step 43.5 Enterprise UI/UX Modernization.
2. Oracle Cloud demo deployment checkpoint for internal testing and demonstrations.
3. Step 43.6 Comprehensive Operational Feature Expansion.
4. Step 43.7 Mobile Applications.
5. Step 44 Security, Connectivity and Performance.
6. Step 45 Comprehensive UAT.
7. Step 46 Production Deployment.

## Step 43.5.11 scope recovery

No exact Step 43.5.11 title or approved implementation scope is recoverable from tracked roadmap or register documentation. It is not a recorded active milestone, and no implementation scope is assigned in this closure. Step 43.5.12 retains the consolidated product-owner visual and usability acceptance checkpoint. Step 43.5.13 remains subject to separate approval.

Oracle Cloud infrastructure preparation may continue only when separately authorized. The networking configuration remains pending, and no compute instance or demo environment is considered provisioned by roadmap approval. The demo target is zero recurring PKR infrastructure cost, subject to Always Free capacity and applicable allowances. No paid infrastructure is authorized.

UI-REG-01 and Step 43.5.9.5 are closed and accepted. Step 43.5.10 (Global Standardization) was formally closed and accepted, but its acceptance was reopened following product-owner visual inspection of the actual running application. Batches A through F, CV-06, GS-01 through GS-12 and UI-IMP-10 remain historically accepted; Batch G — Cross-Module Visual Consistency and Layout Optimization — is now authorized. The 70-test corrected baseline passed, 0 failed and 0 skipped. Residual UX requirements remain documented in the [Master Pending Items Register](MASTER_PENDING_ITEMS_REGISTER.md).

## Step 43.5.10 reopened checkpoint

Step 43.5.10 is active again as a reopened milestone. The forthcoming Batch G instructions will define the corrective visual implementation scope. No Batch G implementation scope is inferred by this reopen notice. Step 43.5.11 and later milestones remain not started.

Batch G corrective implementation now includes:

- Module-oriented sidebar entries for Customers and Reseller Customers.
- Canonical Platform customer directory `/platform/customers` and detail `/platform/customers/:id` browser routes.
- A prominent Create Customer action within customer directories.
- Structured GPS inventory tables and adaptive master-detail presentation.
- Human-readable provisioning durations.
- Optimized Audit Logs table presentation.
- Standardized creation form hierarchy.
- SNA Fleet default favicon and reseller/custom-customer favicon fallback behavior.

## Step 43.5 verification and acceptance policy

The product owner approved this policy on 28 November 2026 and reaffirmed it at Step 43.5.9.5 closure.

- Complete implementation and automated verification for each individual Step 43.5 phase. Protect previously accepted functionality with automated regression coverage.
- Routine product-owner manual testing is not a per-phase gate. Consolidated product-owner visual and usability acceptance takes place in Step 43.5.12.
- Require targeted manual testing only when genuinely necessary. Document the reason and specific scope before treating it as a gate.
- Deployment-dependent checks retain their roadmap placement. Step 44 covers security and connectivity readiness, and Step 46 retains production DNS, reverse proxy, TLS and verified hostname checks through the existing deployment item in the register.

## Release priorities

| Priority | Release rule |
|---|---|
| P0 — Critical | Mandatory before commercial launch. |
| P1 — Core operational | Mandatory before commercial launch. |
| P2 — Advanced operational | Target before commercial launch. Deferral requires explicit product-owner approval. |
| P3 — Enhancement | Eligible for post-launch releases. |

The framework is approved. Per-reference release classifications still require reconciliation and owner review. Historical statuses and Fleetile triage recommendations do not establish launch blockers.

## Step 43.6 preliminary workstreams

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
