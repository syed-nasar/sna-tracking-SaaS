# DEMO-READY-01 Acceptance Coverage Matrix

**Status:** Approved — Pending Implementation (owner-led milestone). Prepared in WEB-CLOSURE-01 (WC-13), 21 December 2026.

This matrix prepares the Product Familiarization and Client Demo Readiness exercise. It records nothing as accepted: every item stays **Awaiting owner review** until the owner says otherwise. It contains no passwords or secrets. Give demo credentials to presenters separately, and never commit them.

## 1. Environment and sign-in

| Account type | Sign-in URL (local office) | Login identifier | Lands on |
|---|---|---|---|
| Platform Administrator | `http://127.0.0.1:3001/platform/login` | Platform admin email | `/platform/dashboard` |
| Reseller Administrator | `http://127.0.0.1:3001/reseller/login`, or the branded `/r/<brand-slug>/reseller/login` | Reseller admin email (+ reseller slug) | Reseller workspace |
| Business Tenant Administrator | `http://127.0.0.1:3001/login`, or the branded `/r/<brand-slug>/login` | Email + **company slug** | `/dashboard` (Fleet Dashboard) |
| Business Tenant Manager | Same as above | Email + company slug | `/dashboard` |
| Business Tenant Viewer | Same as above | Email + company slug | `/dashboard` |
| Personal Customer | `http://127.0.0.1:3001/login` (no slug) | Email | `/dashboard` (My Dashboard) |

**Demo roster (fill in when preparing the walkthrough; emails only):**

| Role | Login email | Company or reseller slug | Demo data notes |
|---|---|---|---|
| Platform Administrator | | — | |
| Reseller Administrator | | | |
| Business Tenant Administrator | | | |
| Business Tenant Manager | | | |
| Business Tenant Viewer | | | |
| Personal Customer | | — | |

Capabilities are labelled **Functional**, **Simulated** (synthetic or simulated provider, for example immobilization, email outbox and diagnostics capture), **Deferred**, or **External** (needs AWS, DNS, SMTP, real trackers or licensed assets).

## 2. Module and workflow coverage by role

Legend: **F** full use · **R** read-only · **S** scoped (own customers or own vehicles) · — no access (the direct URL is refused).

| Module or workflow | Navigation path | Platform | Reseller | Business admin | Manager | Viewer | Personal | Label |
|---|---|---|---|---|---|---|---|---|
| Dashboards and KPIs | `/platform/dashboard` · reseller home · `/dashboard` | F | S | F | F | R | F | Functional |
| Live tracking (heading-up/north-up, clustering, follow, dark map, telemetry) | `/tracking` · vehicle workspaces | F (operator) | S | F | F | R | F | Functional; motion is simulated without trackers |
| Journey playback (1–64×, stops, arrows) | Vehicle workspace → Trips and Playback · `/reports` | F | S | F | F | R | F | Functional |
| Unified vehicle workspace (photo, GPS, SIM, installation history, alerts, activity, telemetry) | `/platform/vehicles` · `/reseller/vehicles` · `/vehicles` | F (write) | S (write) | F | F | R | F | Functional |
| Vehicle onboarding and GPS registration or correction | `/vehicles?setup=1` · Workspace GPS | F | S | F | — | — | F | Functional |
| Vehicle type selector and illustrations | Vehicle workspace → Change Vehicle Type | F | S | F | F | — | F | Functional (original artwork) |
| GPS inventory, provisioning and diagnostics history and capture | `/platform/devices` | F | S (stock) | — | — | — | — | Simulated provider |
| SIM and connectivity | `/platform/connectivity` · `/reseller/sims` · Devices | F | S | F (edit) | R | — | — | Functional |
| Alerts, incidents, geofences (circle and polygon) | `/alerts` · `/platform/alerts` · `/reseller/customers/:id/alerts` | F | S | F | F | R | F | Functional; email delivery simulated |
| Reports and exports (CSV, Excel, PDF), 12-month summaries | `/reports` · `/reports/fuel` | — | — | F | F | R | F | Functional |
| Fleet operations and drivers | `/fleet` | — | — | F | F | R | — | Functional (Business) |
| Location sharing (expiry, PIN, privacy) | Tracking → Share · `/share` | — | — | F | F | — | F | Functional |
| Global search (Ctrl+K) | Header | F | S | F | F | F | F | Functional |
| Customers and onboarding | `/platform/customers` · `/platform/tenants/new` · reseller customers | F | S | — | — | — | — | Functional; invitation email simulated |
| User management and invitations | `/users` · reseller customer users | F | S | F | — | — | — | Functional |
| Resellers and white-label branding (contrast check, domains) | `/platform/resellers` · reseller branding | F | S (own brand) | — | — | — | — | Functional; DNS is external |
| Billing: plans, subscriptions, invoices, payments (PKT) | `/platform/billing` | F | S (tracking actions) | R (`/billing`) | — | — | — | Functional; no real invoice issued |
| Tracking subscription transition with prepaid protection | `/platform/billing?tab=tracking` | F | — | — | — | — | — | Functional (preview only in demo) |
| Data import and migration rollout | `/platform/imports` · `/reseller/imports` | F | S | — | — | — | — | Functional (synthetic files only) |
| Email delivery status and branded previews | `/platform/email` | F | — | — | — | — | — | Simulated |
| System health and history retention (dry run) | `/platform/health` | F | — | — | — | — | — | Functional; deletion disabled |
| Operations centre and audit logs | `/platform/operations` · `/platform/audit` | F | — | — | — | — | — | Functional |
| Vehicle security and immobilization | Vehicle workspace → Security | F (policy) | S | F (with consent) | Sensitive permission | — | F | Simulated; no real command |
| Account, password and sessions | `/account` | F | F | F | F | F | F | Functional |

## 3. Requirements awaiting owner acceptance

The reconciliation before WEB-CLOSURE-01 identified **48 rows** awaiting owner acceptance or more evidence. WEB-CLOSURE-01 implemented further rows. After the WC-13 recount, the register classifies **44 rows** as implemented with owner acceptance pending, **6** as implemented with verification pending (physical or real trackers), and **7** as implemented under other wording (see the register totals). These are listed below by role and path. *Awaiting owner review* means the item is shown and the owner decides; it is never recorded on the owner's behalf.

| Reference | Requirement | Roles to demonstrate | Where | Scenario | Owner decision |
|---|---|---|---|---|---|
| BUG-01, BUG-02 | GPS detail separators (UI defects) | Platform | `/platform/devices` → device | Open a provisioned device and its history | Awaiting owner review |
| BUG-03 | Singular and plural count labels | All | Dashboards, imports, reports | Counts of 1 and of many | Awaiting owner review |
| UI-IMP-04 | Dismissible transient notices; persistent warnings stay | Business admin, Platform | `/alerts` · billing | Save a rule, dismiss the notice; a failure stays visible | Awaiting owner review |
| UI-IMP-05, UX12 | Current health separated from history | Platform | `/platform/health` | Read probe times, then historical attempts | Awaiting owner review |
| UI-IMP-11 | Single GPS device edit form | Platform | `/platform/devices` | Edit device details | Awaiting owner review |
| UX01 | Consistent pagination and ranges | Platform | `/platform/customers` · `/platform/audit` | Page, resize, filter, reset | Awaiting owner review |
| UX04 | Audit filters, search and clear | Platform | `/platform/audit` | Filter by domain, customer and actor; Clear All | Awaiting owner review |
| UX13, UX14 | Active navigation; favicon and footer | All | Sidebar on nested routes | Open nested pages; check the active module | Awaiting owner review |
| Step 43.5.4.10, 43.5.4.11 | Audit action labels; billing mutation matrix | Platform | `/platform/audit` · `/platform/billing` | Read audit labels after billing actions | Awaiting owner review |
| Subscription conversion, UVW-10 | Explicit tracking subscriptions, transition preview, prepaid protection | Platform, Reseller | `/platform/billing?tab=tracking` | Preview a transition with a paid-through date; read the next eligible billing date; do not confirm on real data | Awaiting owner review (policy gaps listed in the register) |
| FLT-02 | Driver management and analytics | Business admin, Manager | `/fleet` | Assign a driver; view activity | Awaiting owner review |
| FLT-04, FLT-05, FLT-07 | Trip metrics, business trip categories, utilization | Business admin, Manager | `/reports` | Classify a trip; open Utilization | Awaiting owner review |
| FLT-10, FLT-31–FLT-34, FLT-24 | Secure location sharing: expiry, trip end, PIN, privacy, shortcut | Business admin, Manager, Personal | Tracking → Share | Create a PIN link that ends with the trip; open `/share` | Awaiting owner review |
| FLT-11 | Global search with Ctrl+K | All | Header | Search a registration and an identifier | Awaiting owner review |
| FLT-14–FLT-16, FLT-23, FLT-26–FLT-30 | Roster search, expandable cards, marker styling, history shortcut, overspeed colour, speed filter, attention and fastest sorting, trails with arrows | Business roles, Personal | `/tracking` | Filter by speed; sort by attention; open history from a card | Awaiting owner review |
| FLT-18, FLT-19, FLT-21 | GSM signal, battery and power, altitude | All tracking roles, Platform | Tracking details · operator workspace | Read telemetry with Unknown, Unavailable and Last known | Awaiting owner review; physical trackers external |
| UVW-01–UVW-09 | Unified customer vehicle workspace, GPS registration, correction, history continuity, capacity, transfers, intervals | Business admin, Personal (Manager and Viewer for limits) | `/vehicles` | Register and correct a GPS; move a tracker; view the capacity used | Awaiting owner review |
| UVW-13 | Guided vehicle and GPS onboarding | Business admin, Personal | `/vehicles?setup=1` | Add a vehicle and follow the checklist | Awaiting owner review |
| UVW-14 | Single-window vehicle and GPS management (Platform and Reseller) | Platform, Reseller | `/platform/vehicles` · `/reseller/vehicles` | Open the tabs; replace a tracker; view playback | Awaiting owner review |
| VEH-ON-BEHALF-01 | Reseller acting for assigned customers | Reseller | Reseller customers and vehicles | Act for an assigned customer; another customer is refused | Awaiting owner review |
| VEH-ICON-01 | Vehicle map icons and type selector | Business admin, Personal | Vehicle workspace | Change the vehicle type; read the previews | Awaiting owner review |
| GPS-MOTION-01 | Smooth motion with irregular reporting | All tracking roles | `/tracking` | Watch simulated late and duplicate packets | Awaiting owner review |
| MIG-01, MIG-02, MIG-04 | Templated imports (CSV and Excel, polygons), recoverable failures, rollout view | Platform, Reseller | `/platform/imports` | Preview a synthetic file; read Migration Rollout | Awaiting owner review; real-tracker verification external |
| TZ-01 | Karachi (PKT) presentation and filters | All | Reports, billing, SIM | Read PKT dates on billing and SIM screens | Awaiting owner review |
| LOCAL-MIG-01 | Local database upgrade procedure | Platform (operator) | `LOCAL_DATABASE_UPGRADE.md` | Review 039 and 040 evidence | Awaiting owner review |

WEB-CLOSURE-01 workstreams to show alongside these rows (implemented, awaiting owner review): WC-01 map, WC-02 playback, WC-03 unified workspace, WC-04 diagnostics history, WC-05 PKT calendar days, WC-06 illustrations, WC-07 email, WC-08 brand contrast, WC-09 12-month summaries and retention dry run, WC-10 prepaid protection and imports, WC-11 UI consistency, WC-12 telemetry.

## 4. Negative checks to include in the walkthrough

- Viewer: editing controls are absent, and direct URLs such as `/users` and `/billing` are refused.
- Manager: user management and billing are refused; immobilization needs the explicit sensitive permission.
- Reseller: another reseller's customer returns Not Found; Platform-only imports (SIM, GPS, associations) are refused.
- Business user: another company's vehicle ID in the URL returns Not Found.
- Personal: Business-only modules (Fleet operations, Users) are absent.

## 5. Scripts to prepare (owner-led)

Five-minute, twenty-minute and sixty-minute demonstration scripts; business benefits; differentiators; client questions and objection handling; a mobile extension after Step 43.7. These are part of the milestone itself and are not drafted here.
