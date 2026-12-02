# SNA Fleet Management Product Roadmap

## Approved product strategy

On 2 December 2026 the product owner approved **Option B: comprehensive operational parity before commercial launch**. SNA Fleet will consolidate confirmed AutoTel and Fleetile findings with independent SNA requirements. Parity applies to relevant, confirmed and approved capabilities. Product design remains independent and preserves SNA Fleet architecture, branding, premium Light and Dark interfaces, multi-tenant security and reseller capabilities.

## Approved sequence

| Step | Milestone |
|---|---|
| 43.5 | Enterprise UI/UX Modernization |
| 43.6 | Comprehensive Operational Feature Expansion |
| 43.7 | Mobile Applications |
| 44 | Security, Connectivity and Performance |
| 45 | Comprehensive User Acceptance Testing |
| 46 | Production Deployment |

UI-REG-01 and Step 43.5.9.5 are closed and accepted. Step 43.5.10 (Global Standardization) is the next authorized checkpoint and has not started. Complete the approved Step 43.6 operational expansion before beginning Step 43.7. Existing checkpoints and acceptance decisions are maintained in the [Master Pending Items Register](MASTER_PENDING_ITEMS_REGISTER.md).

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
| Secure live location sharing | Scope one service and management flow covering authorization, minimum public disclosure, audit, revocation, expiry and PIN abuse controls. Keep the vehicle shortcut dependent on the core flow. FLT-10, FLT-24, FLT-31–FLT-34. |
| Driver management and analytics | Preserve existing driver management and scoped assignments. Define historical attribution before driver analytics. FLT-02. |
| Fuel management and analytics | Verify device capability and distinguish measured from estimated consumption before defining efficiency and cost. FLT-03. |
| Trip and journey management | Reuse existing trusted Reports & Analytics. Reconcile trip taxonomy and contextual vehicle history. FLT-05, FLT-23. |
| Alert intelligence and notification management | Start from existing cooldown, deduplication and channel handling. Reconcile the wider alert fatigue policy. FLT-13. |
| Additional operational capabilities from AutoTel | Recover and verify AutoTel workflows before mapping them to existing requirements. Track Fleetile Pre-Notices and Security Codes separately as investigation only. FLT-08, FLT-09. |
| Global search and multilingual support | Preserve Platform Ctrl/Cmd+K search. Define authorized Tenant and Reseller search scope and localization requirements. FLT-11, FLT-12. |
| Consolidated operational verification | Add workflow, protocol, hardware, privacy, performance and cross-role coverage to existing evidence. Feed Step 45 acceptance without duplicating its gate. |

## Discovery and launch gates

- Fleetile assessment is incomplete because the provider changed the demo credentials. Validate outstanding observations when access or reliable evidence is available. Pre-Notices, Security Codes and provider evaluation stay in discovery. No Google Maps migration is approved.
- Recover AutoTel assessment materials and compare confirmed workflows against SNA source, tests, documentation and the register. Deduplicate AutoTel, Fleetile and SNA work before seeking approval for the detailed Step 43.6 scope.
- Reconcile historical descriptions and milestone placements with the owner. Earlier project discussion used Step 43.6 for trial and subscription conversion. Preserve conversion requirements and track their exact scope and placement as unresolved. Earlier references to Step 44 security and freshness describe narrower historical work within the newly approved title. UX17 and UX18 still lack recoverable original definitions.
- Begin internal testing early and use controlled pilots before commercial customer migration. Preserve comprehensive Step 45 UAT and Step 46 production deployment gates.
- Commercial launch requires approved operational coverage, verified hardware and protocol compatibility, complete web and appropriate mobile workflows, tenant isolation, role-based authorization, reseller enforcement, operational reliability and performance, customer onboarding and commercial workflows, production monitoring, backups and recovery, real-world UAT and controlled migration.
