# WC-15 Design Audit and Implementation Plan

Comprehensive Product Design, UI/UX, Brand Identity and Content Modernization. Phase 0 record, 22 December 2026.

This document records:
- the checkpoint confirmation;
- the disk-space blocker;
- the initial design audit;
- the brand concepts;
- the phased plan.

No application code, database or production identity was changed in Phase 0. Owner acceptance is not recorded for anything here.

## 1. Checkpoint confirmation

| Check | Result |
|---|---|
| Repository | `D:\Excluded\CRM\sna-fleet\snafleet`, branch `main` |
| HEAD | `2ab3e1b` (WEB-CLOSURE-01 final report); tested code commit `ca0a10e` present |
| Remote | In sync with `origin/main` (0 ahead, 0 behind after fetch) |
| Working tree | Clean apart from the five protected untracked files: `AWS_03_1_DEPENDENCY_ASSESSMENT.md`, `AWS_03_1_INSTALL_DEPENDENCIES.sh`, `AWS_04_1/`, `AWS_04_1_DEPLOYMENT_ASSESSMENT.md`, `AWS_04_2_TRANSFER_HANDOFF.md` |
| AWS artifacts | 21 of 21 hashes unchanged |
| Office database (read-only) | `sna_fleet` on 127.0.0.1:5433; 82 tables; migrations 039 and 040 present (latest file is `040_prepaid_entitlements.sql`); 0 tracking subscriptions; 0 billing invoices; not modified |
| Documents read | `WEB_CLOSURE_01_FINAL_REPORT.md`, `MASTER_PENDING_ITEMS_REGISTER.md`, `COMPREHENSIVE_WEB_PLATFORM_IMPLEMENTATION.md`, `AUTONOMOUS_EXECUTION_CHECKPOINT.md`, `DEMO_READY_01_ACCEPTANCE_MATRIX.md`, `UI_STANDARDIZATION_INVENTORY.md`, `STEP_43_5_10_EVIDENCE.md`, `TZ_01_TIMEZONE_EVIDENCE.md`, the stylesheet `frontend/src/index.css` and the shell and brand components |

No separate design-system, UX content or brand document existed before WC-15. The design rules lived in:
- `index.css` tokens;
- the `ds-*` component classes;
- the Batch E global standardization evidence (`STEP_43_5_10_EVIDENCE.md`);
- the WC-11 inventory.

## 2. Disk-space blocker

> **Superseded by owner direction (22 December 2026, Consolidated Owner Instructions §2).** Free space on C: cannot be increased, and 5 GB is no longer a prerequisite. None of the cleanup candidates below may be actioned: no Recycle Bin emptying, Windows Update cleanup, VS Code extension removal, hibernation change or other system change. WC-15 now works from the D: workspace `D:\Excluded\CRM\sna-fleet\Development-Workspace\wc15\`, with TEMP, TMP, the npm cache and the Vite build output also on D:, and C: is checked before and after each heavy operation. See section 8.1. The original Phase 0 analysis is kept below as a record.

| Drive | Free (22 December 2026) |
|---|---|
| C: | 0.40 GB |
| D: | 25.83 GB |

C: is below the 5 GB needed for substantial development and browser testing. Chrome, Node and the operating system still write some data to C: even when TEMP and the browser profile point to D:.

As the handover directs, Phase 0 is limited to:
- documentation review;
- the design audit;
- brand concepts;
- the plan.

Implementation and browser sweeps (Phases 1 to 5) are held until C: has at least 5 GB free. I deleted nothing.

### Safe cleanup candidates (measured; not deleted)

| Candidate | Path | Size | How to remove safely |
|---|---|---:|---|
| Recycle Bin | `C:\$Recycle.Bin` | 2.46 GB | Empty the Recycle Bin after checking that nothing in it is needed |
| Windows Update download cache | `C:\Windows\SoftwareDistribution\Download` | 3.13 GB | Settings → System → Storage → Temporary files → Windows Update Cleanup (or Disk Cleanup → Clean up system files) |
| Obsolete VS Code extension versions (already marked obsolete by VS Code in `.vscode\extensions\.obsolete`) | `C:\Users\Nasar Ahmed.SIBISOFTNS.000\.vscode\extensions\` | about 4.67 GB | Quit VS Code completely and reopen it; VS Code removes folders listed as obsolete. Or delete only those folders. Details are in the table below |
| Crash dumps | `C:\Users\Nasar Ahmed.SIBISOFTNS.000\AppData\Local\CrashDumps` | 0.06 GB | Delete if no crash is under investigation |
| Edge browser cache | `...\AppData\Local\Microsoft\Edge\User Data\Default\Cache` | 0.09 GB | Edge → Settings → Clear browsing data → Cached images and files |
| npm cache | `...\AppData\Local\npm-cache` | 0.05 GB | `npm cache clean --force` (the project already uses a D: cache) |
| Hibernation file (system setting; owner decision) | `C:\hiberfil.sys` | 12.66 GB | Only if hibernation and Fast Startup are not needed: `powercfg /hibernate off` in an elevated prompt. This changes a system-wide setting, so I have not done it |

Obsolete extension folders (VS Code keeps these until a full restart; the active versions are `openai.chatgpt-26.1209.41427` and `anthropic.claude-code-2.1.352`):

| Folder | Size |
|---|---:|
| `openai.chatgpt-26.1120.50957-win32-x64` | 1.10 GB |
| `openai.chatgpt-26.1204.51411-win32-x64` | 1.08 GB |
| `openai.chatgpt-26.1209.21055-win32-x64` | 1.21 GB |
| `anthropic.claude-code-2.1.339`, `.341`, `.345`, `.346` (`-win32-x64`) | 1.24 GB together |
| `eamodio.gitlens-19.7.0`, `ms-vscode-remote.remote-containers-0.486.0`, `0.489.0` | 0.03 GB together |

Without changing system settings, the first three rows would free about 10.3 GB, well above the 5 GB target.

Not candidates: PostgreSQL data, the `SNA-Database-Backups` folder, project evidence folders, Docker data and the page file. None of these are on the list.

## 3. Audit method and coverage

### Evidence used in Phase 0

- **Fresh screenshots of the current code.** Captured 21 December 2026 by the WC-14 regression on `ca0a10e`, in `D:\Excluded\CRM\sna-fleet\web-closure-20261221\`:
  - `legacy-final\STEP435_SHELL_SCREENSHOTS\`: 117 shell captures across Platform, Reseller, Business and Personal, both themes, 390 to 1920 px;
  - `legacy-final\SNA_BATCH_C\`: 52 operational screens;
  - `legacy-final\SNA_RESPONSIVE_A11Y\`: 18 role captures at 320 to 1366 px;
  - `SNA_UVW\`, `WC01` to `WC04`: workspace, tracking, playback, diagnostics, email.
- **Source inspection.** Design tokens, shell and navigation, `BrandMark`, page headers, dashboards, role handling in `TenantLayout`, and static assets.

### Areas covered by that evidence

| Area | Roles covered | Themes |
|---|---|---|
| Authentication and activation | All six, branded and unbranded | Light and Dark |
| Platform dashboard, customers, resellers, devices, connectivity, operations, billing, health, audit, alerts, onboarding | Platform | Light and Dark |
| Reseller dashboard, customers, inventory, onboarding, settings and branding, search | Reseller | Light and Dark |
| Unified vehicle workspace (all six tabs), diagnostics history, telemetry | Platform, Reseller, Business | Light and Dark |
| Live tracking, clustering, follow, playback, history summary | Business, Personal | Light and Dark |
| Vehicles, GPS devices, SIM, alerts and geofences, sharing, security, imports, migration rollout, billing, email previews | Business admin, Reseller, Platform | Light and Dark |
| Business manager and viewer, Personal | Shell, dashboard, vehicles, tracking | Light and Dark |
| Tablet and mobile | All six | 320, 390, 768, 820 px |

### Limitation

Phase 0 did not run a new live sweep of every route for all six roles in both themes; that needs the browser and disk space. Phase 1 runs it as the formal "before" baseline (section 6). The findings below are therefore cross-cutting. Phase 1 will add per-screen findings for screens not in the existing evidence, such as driver and fuel management, reports, exports, notifications and account settings for each role.

## 4. Initial audit findings

Severity:
- **High:** undermines commercial credibility or comprehension across many screens.
- **Medium:** a recurring quality problem.
- **Low:** local polish.

### Brand and identity

| ID | Severity | Finding | Evidence |
|---|---|---|---|
| D-01 | High | There is no designed product identity. The application mark is the stock `lucide-react` `Truck` icon in a blue tile (`components/BrandMark.jsx`). The favicon PNGs repeat a truck glyph. The handover says a generic truck silhouette is not acceptable as the central identity. | Every shell screenshot; `BrandMark.jsx` |
| D-02 | Low | Starter-template files are still in the repository, unreferenced: `frontend/public/favicon.svg` (the Vite logo, not referenced by `index.html` but publicly served at `/favicon.svg`), `public/icons.svg`, `src/assets/react.svg`, `src/assets/vite.svg`, `src/assets/hero.png`. | `grep` found 0 references |

### Visual language

| ID | Severity | Finding | Evidence |
|---|---|---|---|
| D-03 | High | Decorative imagery competes with content and mixes styles: photographic people, car, tracker and building images inside KPI cards; a globe behind page titles; a truck photograph behind the lower sidebar links (it sits behind "Audit Logs" and "My Billing"). This artwork has approval history (UI-REG-01 sidebar artwork, Batch E "purpose-specific dashboard artwork", AUTH-V02 globe retained by owner direction), so it is **not** removed. Whether to retain, restyle or replace it is an owner decision (section 7). | `platform-dashboard-*`, `personal-light-1366`, `shell-*` |
| D-04 | High | The colour system is inconsistent. The sidebar uses a dark teal with a teal active state, some primary buttons are teal ("Create reseller" in Dark), others are blue, and Refresh is a blue gradient. KPI cards use five different tints, so colour carries no meaning. | `platform-resellers-dark-1280`, `platform-dashboard-light-1280` |
| D-05 | Medium | The type scale is too flat. There are only four text tokens (`--ui-text-label/body/section/heading`), and page heading sizes are overridden in three places. Card headings, labels and body copy are close in size and weight. KPI labels on Live Tracking are about 11 px. Metric numbers use several unrelated sizes. | `index.css` lines 99–102, 460–462; `wc01-follow-north-up-light-1440` |

### Actions and hierarchy

| ID | Severity | Finding | Evidence |
|---|---|---|---|
| D-06 | High | Button hierarchy is wrong on most pages. Refresh is styled as the primary action, so on My Vehicles two filled primary buttons (Refresh and Add Vehicle) sit side by side. The real primary action is not visually distinguished. | `personal-light-1366`, `platform-health-light-1280`, `platform-audit-light-1280` |
| D-07 | Medium | Some labels are still in sentence case ("Create reseller", "Hide tracking details", "Show tracking details"), and terms vary ("Vehicle Details" next to "Open Workspace" for the same destination). | `platform-resellers-dark-1280`, tracking roster |

### Layout and density

| ID | Severity | Finding | Evidence |
|---|---|---|---|
| D-08 | High | Create forms are always expanded above directories. On Resellers, nine empty fields push the directory below the fold. Creation is occasional and browsing is constant. | `platform-resellers-dark-1280` |
| D-09 | High | System Health has low information density and no summary. Seven large cards each hold one badge and one timestamp, and there is no overall status line. One card shows a bare "Uptime seconds" label with no value. "Unavailable" uses a neutral grey, not a warning tone. | `platform-health-light-1280` |
| D-10 | High | Audit Logs shows nine filter fields at all times above a table that scrolls horizontally. Raw values are shown as-is: event "platform:1", action "Fixture Updated", and repeated "Unavailable" and "Unknown". Event times wrap onto two lines. There is no row detail view. | `platform-audit-light-1280` |
| D-11 | Medium | The vehicle workspace title is the generic "Vehicle Workspace". The vehicle's own identity (name, registration, customer) is a small grey line above the tabs. The photo panel takes about half the overview. The description is a 28-word sentence. | `wc03-platform-overview-light-1440` |
| D-12 | Medium | Live Tracking is noisy:<br>- seven KPI tiles with tiny labels;<br>- a coverage sentence above the map;<br>- a technical footer ("Markers glide between recorded fixes and stop on the latest one");<br>- roster cards carry up to four status chips and five buttons;<br>- timestamps wrap at "GMT+5". | `wc01-follow-north-up-light-1440` |
| D-13 | Medium | Platform dashboard cards have uneven heights and wrapping headings ("Customer Composition"). KPI sub-labels wrap ("Installed: 6"), and "Total: 2" repeats the headline figure. | `platform-dashboard-light-1280` |

### Content

| ID | Severity | Finding | Evidence |
|---|---|---|---|
| D-14 | Medium | Time labels are inconsistent. Timestamps say "GMT+5" (TZ-01), calendar dates on billing and SIM say "PKT" (WC-05), and emails say "PKT (GMT+5)". Each was deliberate, but together they read as three conventions. A single display standard is proposed in `PRODUCT_UX_CONTENT_GUIDELINES.md`; the owner confirms the label (section 7). | Health, audit, tracking, billing, SIM screenshots |
| D-15 | Medium | Missing or failed values are not distinguished from values that don't apply. "Unavailable", "Unknown" and "—" are used interchangeably. The Reseller directory shows "Unavailable" for customer and device counts where the count was simply not loaded. | `platform-resellers-dark-1280`, `platform-audit-light-1280` |

### Role experiences

| ID | Severity | Finding | Evidence |
|---|---|---|---|
| D-16 | High | The Personal dashboard is the Fleet dashboard re-titled (`DashboardPage.jsx` line 26). It shows fleet KPIs ("Active Vehicles", "GPS-Equipped Vehicles", "GPS Online") rather than one person's car: where it is, the last trip, whether it is secure, recent alerts. The Personal shell reuses the enterprise sidebar, including the truck photograph and "Reports & Analytics". | `DashboardPage.jsx`, `personal-light-1366` |
| D-17 | Medium | Personal vehicle cards fall back to a generic car glyph, not the WC-06 side-view illustrations, when the vehicle has no confirmed category. | `personal-light-1366` |
| D-18 | Medium | Business Manager and Viewer see the Administrator dashboard with Billing and Users hidden. Nothing tells a Viewer that the workspace is read-only, and no dashboard is designed for day-to-day operations (Manager) or monitoring (Viewer). | `TenantLayout.jsx` lines 14–37; `business-manager-*`, `business-viewer-*` |

### Components and shell

| ID | Severity | Finding | Evidence |
|---|---|---|---|
| D-19 | Low | Eight destructive actions still use the browser's native `confirm`, which ignores the theme. This is already registered as UI-IMP-09a. | `UI_STANDARDIZATION_INVENTORY.md` |
| D-20 | Low | The theme selector is a full-width select in the top bar on every page, taking space from search and identity. | All shell screenshots |
| D-21 | Low | The page title appears twice: in the top-bar breadcrumb and as the H1 directly below. | `platform-dashboard-light-1280` |

### Working well (keep)

- Semantic status tones with soft and line variants.
- Dark theme contrast.
- Focus-visible outlines.
- Reduced-motion support.
- Tabular numbers in finance tables.
- The shared Pagination, StateNotice and ActionFeedback patterns.
- Keyboard-accessible workspace tabs.
- The WC-06 illustration and map-icon system.
- The bundled Inter typeface (SIL Open Font License, already licensed for use).

## 5. Brand concepts

> **Superseded (22 December 2026, Consolidated Owner Instructions §3).** The owner has directed that the actual, approved SNA Technologies logo is the primary identity of SNA Fleet. Directions A, B and C are **not approved**, Route Monogram (A) is withdrawn, and none of them will be implemented. The concept sheet is kept only as a record of Phase 0. The approved logo is already in the repository: `frontend/src/components/auth/sna-logo-light.png` and `sna-logo-dark.png` (800×291, used on the sign-in pages since commit `2b3ae85`), plus the hexagon-mark favicons in `frontend/public/`. See section 8.4.

The concept sheet is `design/brand-concepts/brand-concepts.html`, rendered to `D:\Excluded\CRM\sna-fleet\wc15-20261222\brand-concepts-sheet.png`.

All three directions are original SVG drawn for WC-15. No stock asset, purchased font or licence is used; wordmarks are set in the bundled Inter.

| Direction | Idea | Strengths | Risks |
|---|---|---|---|
| **A: Route Monogram (recommended)** | The S of SNA drawn as a travelled route, from an origin ring through two turns to an amber live-position dot with a signal halo | A true monogram; distinctive; reads as navigation and live location without a vehicle; holds up at 16 px; works in mono | Abstract; needs the wordmark at first introduction |
| B: Heading Shield | A shield carrying a navigation heading arrow | Strong security message for Personal customers; very legible small | Shields are common in security software, so it is less distinctive and less "fleet intelligence" |
| C: Connected Pin | A location pin holding a three-node fleet network | Instantly says location and connected vehicles | Pins are generic in mapping products; weakest at favicon size |

Each direction is shown as:
- primary horizontal logo on light and on dark;
- compact lock-up;
- standalone symbol;
- favicon at 16, 32 and 48 px;
- iOS and Android app icons;
- monochrome version.

Direction A is also shown in the product header.

**The production identity is unchanged.** Rollout waits for the owner to choose a direction.

## 6. Implementation plan

| Phase | Content | Gate |
|---|---|---|
| 0 (done) | Checkpoint; disk analysis; audit from current evidence; three brand directions; draft design system and content guidelines; register and checkpoint entries | None |
| 1. Baseline sweep | A new browser scenario, `WC15_SWEEP`, captures every route for all six roles in both themes at 1440 px and 390 px (plus 820 px for key screens) into `D:\...\wc15-20261222\before\`. It writes an indexed contact sheet and per-screen audit additions for areas not yet in evidence (drivers, fuel, reports and exports, notifications, account settings, sharing). | C: at 5 GB or more |
| 2. Foundation | Design tokens: type scale, spacing, elevation, a palette tied to the chosen direction, semantic colours unchanged in meaning. Shared components:<br>- `PageHeader` (title, short subtitle, metadata, one primary action, Refresh as a secondary icon action);<br>- `MetricTile`;<br>- `StatusIndicator` (single status line instead of stacked chips);<br>- `KeyValue`;<br>- `FilterBar` with collapsible advanced filters;<br>- `DataTable` with column priority and row detail drawer;<br>- `EmptyState`;<br>- `ConfirmDialog` migration (UI-IMP-09a);<br>- `Value` formatting for missing, not applicable and failed values.<br>Brand assets: logo SVG components, favicon and app icon set. Starter files removed. | Brand direction approved, at least provisionally |
| 3. Representative screens | Platform dashboard, Platform reseller directory, unified vehicle workspace, System Health, Audit Logs, Live Tracking, Personal dashboard, implemented on the real application in Light and Dark at 1440, 820 and 390 px, with before and after screenshots. **Owner approval checkpoint.** | Phase 2 |
| 4. Rollout | All remaining screens by area (authentication; Platform; Reseller; Business; Personal; billing, imports, email, branding, audit, health); role-specific experiences (section 6.1); content rewrite per the guidelines | Owner approval of Phase 3 |
| 5. Verification and report | Unit, lint and build; targeted browser scenarios per affected role; both themes; keyboard and accessibility; desktop, tablet and mobile; fresh evidence reviewed visually; `WC_15_FINAL_REPORT.md` | Phase 4 |

### 6.1 Role-specific experiences (no new roles, no new permissions)

| Role | Planned experience |
|---|---|
| Platform Administrator | Oversight dashboard: platform health summary first, commercial position (active subscriptions, resellers, customers), provisioning and SIM exceptions as action lists, recent audit highlights |
| Reseller Administrator | Portfolio dashboard: customers by status, vehicles needing installation or attention, inventory readiness, recent customer activity; customer-centred navigation |
| Business Tenant Administrator | Fleet command overview: fleet status, attention list, utilization, quick links to users, billing and configuration |
| Business Tenant Manager | Operations dashboard: live status, today's trips and alerts, vehicles needing attention; no administration emphasis |
| Business Tenant Viewer | Clean monitoring: the same live and report information with a visible read-only indicator and no action buttons that would only be refused |
| Personal Customer | Premium car-owner experience: a vehicle hero (illustration or photo, live status, last known location on a small map), last trip, security status (consent and simulated or real immobilization clearly labelled), recent alerts, and a lighter personal navigation without fleet terminology |

All role differences are presentation only. Authorization stays on the server exactly as now.

### 6.2 Preservation rules for WC-15

- No API contract, permission or database change is planned. If one turns out to be necessary, it is justified separately before it is made.
- No billing, retention or GPS safety behaviour changes. Simulated capabilities stay labelled as simulated.
- Approved artwork (sidebar, dashboard KPI art, authentication globe) is preserved unless the owner decides otherwise.
- Step 33.9.8 stays deferred.
- No purchased fonts, images or map providers. No AWS, SMTP, vehicle commands or mobile application work.

## 7. Owner decisions needed now

> **Resolved by the owner on 22 December 2026 (Consolidated Owner Instructions).**
> 1. Brand: the actual SNA Technologies logo; product name SNA Fleet; tagline Fleet Intelligence; formal name SNA Fleet Management.
> 2. Artwork: keep the sign-in globe. Redraw the dashboard illustrations and the sidebar truck imagery in one consistent style aligned with the SNA Technologies identity. Use the page-title globe only where it improves the design. Present alternatives before removing anything previously approved.
> 3. Time: "PKT" in the application; "PKT (GMT+5)" in emails and exports. This is a presentation-only change; UTC storage and APIs are unchanged.
> 4. Disk: there is no cleanup and no 5 GB prerequisite; the work runs from the D: workspace (section 2 note).
>
> The original questions are kept below as a record.

1. **Brand direction.** Choose A (recommended), B or C, or ask for a revision. Also confirm the wordmark "SNA Fleet" and the descriptor ("Fleet Intelligence" in A).
2. **Approved artwork.** For the KPI card illustrations, the page-title globe and the sidebar truck photograph, choose one:
   - retain as is;
   - restyle to match the new identity (recommended: one consistent original illustration style, used sparingly);
   - retire from authenticated screens.
   The authentication-page globe (AUTH-V02) is unaffected unless you say otherwise.
3. **Time label.** Use "PKT" everywhere in the interface, with "PKT (GMT+5)" only in emails and exports read outside Pakistan (recommended), or keep "GMT+5" on timestamps as TZ-01 does now.
4. **Disk space.** Free at least 5 GB on C: (section 2) so that Phases 1 to 5 can run.

## 8. Phase 1: before-state record (22 December 2026)

Phase 1 was a capture-only phase, and no application code was changed. Its only repository changes are:
- a capture block in the existing browser suite (`backend/test/step42-navigation.browser.test.js`), which runs only when `WC15_SWEEP` is set and returns before any regression scenario;
- this document;
- the record notes in sections 2, 5 and 7.

### 8.1 Workspace and disk

| Item | Value |
|---|---|
| Evidence folder | `D:\Excluded\CRM\sna-fleet\Development-Workspace\wc15\before\` (screenshots, `index.json`, `summary.json`, contact sheet `index.html`) |
| Link inventory | `D:\Excluded\CRM\sna-fleet\Development-Workspace\wc15\links\` (`index.json`, `links-summary.json`) |
| Build output, TEMP, TMP, npm cache | All under `Development-Workspace` on D: |
| Size | 351 before-state captures, 73.8 MB; 85 link-inventory captures, 27.4 MB |
| C: free | 2,984 MB before the before-state run, 2,979 MB after; 2,977 MB before the link run, 2,958 MB after |
| D: free | About 25.7 GB |

Each run overwrites its own folder in place, so no duplicates build up. No cleanup of any kind was done.

### 8.2 Coverage

Seven sign-in states were swept: signed out, plus the six roles. Every screen was captured in:
- Light and Dark at 1440 × 900;
- Light and Dark at 390 × 844;
- Light at 820 × 1180 for the key screens (dashboards, tracking, resellers).

Captures are full page, up to 5,200 px.

| Role | Screens |
|---|---:|
| Signed out (sign-in, reseller and branded sign-in, invitation) | 6 |
| Platform Administrator | 20 (including an unknown route) |
| Reseller Administrator | 10 |
| Business Tenant Administrator | 15 (including an unknown route) |
| Business Tenant Manager | 12 |
| Business Tenant Viewer | 12 |
| Personal Customer | 10 |
| **Total** | **85 screens, 351 captures; suite result pass 1, fail 0** |

The captures come from the suite's synthetic fixtures, not from the office database, so no real customer data appears. Each capture records measured facts:
- final path, H1 and theme;
- horizontal overflow;
- filled primary buttons;
- counts of "GMT+5", "PKT", "Unavailable" and "Unknown";
- alerts;
- controls without an accessible name;
- text smaller than 12 px;
- images;
- browser errors.

### 8.3 Measured results

| Measure | Result |
|---|---|
| Screens where Refresh is a filled primary button | 58 of 85 (D-06) |
| Screens with more than one filled primary | 24, for example: Fleet Operations (Refresh Groups, Create Group, Refresh Drivers, Add Driver); Platform customer details (Refresh, Save Changes, Resend / Reissue Invitation, Preview Import); Reseller customer details (4); My Vehicles (Refresh, Add Vehicle) |
| Screens showing "GMT+5" | 33 |
| Screens showing "PKT" | 5. The Platform dashboard shows both "GMT+5" and "PKT"; daily activity uses a third form, "2026-12-22 · Asia/Karachi" (D-14) |
| Screens showing "Unavailable" | 16, with up to 7 on Operations Center (D-15) |
| Screens with text below 12 px | 22 (Platform dashboard 41 elements, Live Tracking 18 per role, Reseller dashboard 12, sign-in pages 5) |
| Horizontal overflow at 390 px | 0 screens |
| Controls without an accessible name (heuristic) | 0 |
| Silent redirects | 4 (see D-22) |
| Screens not ready | 1: `/reports/fuel` needs the separate fuel fixture (`SNA_FUEL`); it was captured in WC-14 |

### 8.4 Brand assets in the repository, and a correction to D-01

- **The approved SNA Technologies logo is present.** It is `frontend/src/components/auth/sna-logo-light.png` and `sna-logo-dark.png`:
  - 800 × 291 transparent PNGs;
  - a navy hexagon "S" with a blue arrow, the "SNA" wordmark with the blue triangle in the A, and "TECHNOLOGIES" below;
  - the dark version is white with the same blue accent;
  - used only on the sign-in pages (`AuthLayout.jsx`).

  There is no vector source (SVG, AI or PDF) in the repository. The PNGs are large enough for every in-application size. A vector original from the owner would be preferable for print and very large uses, but its absence does not block Phase 2.
- **Correction to D-01 (Phase 0 text kept unchanged above).** D-01 said "The favicon PNGs repeat a truck glyph." That is wrong. `frontend/public/sna-favicon-16.png`, `-32`, `-512` and `apple-touch-icon.png` are already the SNA hexagon mark. The rest of D-01 stands: the application shell (`components/BrandMark.jsx`) uses the stock `lucide-react` Truck in a blue tile instead of the SNA logo. A new issue is recorded as D-24.

### 8.5 Phase 0 findings confirmed against the sweep

| ID | Phase 1 status |
|---|---|
| D-01 | Confirmed for the application shell, which shows the Truck tile on all 79 signed-in screens. Corrected for the favicons (8.4) |
| D-02 | Confirmed (static check) |
| D-03 | Confirmed: photographic people, cars and trackers on KPI cards (Platform, Reseller, Business and Personal dashboards) and a photographic truck in the sidebar on every signed-in screen |
| D-04, D-05 | Confirmed in both themes |
| D-06 | Confirmed and measured (8.3) |
| D-07 | Confirmed: "Create reseller" and "Save profile" (Company Account, My Account) |
| D-08 | Confirmed on Platform Resellers |
| D-09 | Confirmed. The "Uptime seconds" card shows the label with no value, because the browser fixture does not send `uptimeSeconds`. Against the real backend, the page prints the raw number of seconds: `platform-operations.service.js` returns `Math.floor(process.uptime())`, and `PlatformHealth.jsx` line 22 prints it unformatted. Traccar "Unavailable" has the same neutral tone and weight as healthy services. There is no overall summary |
| D-10 | Confirmed. At 390 px the nine filters fill about 2.5 screens before any result, the table is clipped to three columns, and the event shows as "platform:1" |
| D-11 | Confirmed: Platform Vehicle Workspace title; vehicle identity appears only as a small context line |
| D-12 | Confirmed: 18 text elements below 12 px on Live Tracking for every tenant role |
| D-13 | Confirmed |
| D-14 | Confirmed and extended (8.3) |
| D-15 | Confirmed (8.3) |
| D-16 | Confirmed. The Personal dashboard repeats four fleet KPI cards (about 500 px on mobile before the first vehicle) and shows business capacity wording: "Authorized vehicles", "Used vehicle slots", "Vehicle capacity utilization" |
| D-17 | Confirmed: generic car glyph on personal vehicle cards |
| D-18 | Confirmed. Manager and Viewer get the Administrator dashboard layout, including the capacity panel. No read-only indicator appears anywhere for the Viewer |
| D-19, D-20, D-21 | Confirmed |

### 8.6 New findings

| ID | Severity | Finding | Evidence |
|---|---|---|---|
| D-22 | Medium | Routes the user cannot open, and unknown routes, redirect silently to the dashboard. Manager and Viewer `/users` go to `/dashboard`; `/no-such-page` goes to `/dashboard`; `/platform/not-a-page` goes to `/platform/dashboard`. No "not found" or "no access" message is shown, so a shared or stale link appears to open the wrong page. Company Billing already uses the right pattern for Manager and Viewer: it keeps the page and says "Only your account administrator can view billing records." | `index.json` final paths |
| D-23 | High (functional defect) | **Reseller Data Import opens the Reseller Dashboard.** The H1 is "Reseller Dashboard" while the breadcrumb says Data Import.<br>Root cause: the `/reseller/imports` item in `workspace-navigation.js` (line 30) is not flagged `operator: true`. So `App.jsx` line 105 also generates a `ResellerWorkspace` route for that path, and it shadows the dedicated `DataImport` route on line 109. `ResellerWorkspace` does not recognise the path and renders the dashboard.<br>Fix: add `operator: true` to that item (a one-line change). It is held because no application code may change before the approval checkpoint; it is proposed for the Phase 3 change set unless the owner wants it separately. The Platform equivalent is not affected. | `reseller-reseller-imports-*.png`; static check |
| D-24 | Medium | The favicon and app icon are the white SNA mark with a blue arrow on a transparent background. On a light browser tab or a light home screen only the arrow is visible. | `frontend/public/sna-favicon-512.png` |
| D-25 | Low | Adjacent text links have no separator or spacing. They read as one phrase: "Manage Subscription Customer Invoices" and "Customer Audit Events Customer Vehicles". | `platform-platform-customers-9-*.png` |
| D-26 | High | Entity navigation is incomplete (owner requirement §8). See 8.7. | `wc15\links\links-summary.json` |
| D-27 | Medium | The Viewer and the Personal Customer see administrative capacity figures ("Authorized vehicles", "Used vehicle slots") that they cannot act on. | Dashboard captures |

### 8.7 Entity navigation inventory

A second pass (`WC15_LINKS`, Light 1440 only) recorded every visible link on each screen with its text and target. It also counted how often each fixture entity (vehicles "Courier Van" and "SNA-101", customers, and the reseller) appears as plain text versus inside a link.

**Works today:**
- The Platform vehicle workspace links "Customer: Fixture Logistics" to the customer's detail page `/platform/customers/:id`. This was verified at runtime, so the owner's example is not a broken link on the Platform side.
- Business vehicle lists link names and plates to the vehicle workspace.
- The Platform reseller directory links to reseller detail.
- Operations Center links a blocked tracker to its device.
- KPI tiles link to filtered directories, which is appropriate for aggregate figures.

**Gaps (to be fixed under §8 in the rollout; the vehicle workspace is part of Phase 3):**

| Context | Gap |
|---|---|
| Platform customer detail → anything | "Back to Customer Directory" is fixed. Arriving from a vehicle loses the way back to that vehicle. The vehicle-to-customer link also offers no route back, which matches the owner's report that the link "goes to the Customers Directory" |
| Platform vehicle workspace | The context line (customer, type, plate) is plain text. "Tracking subscriptions" opens the unfiltered billing tab, not this vehicle's subscription |
| Platform customer detail | "Customer Vehicles" and "Customer Audit Events" open filtered directories, which is acceptable. The reseller (owner) is not linked |
| Reseller customer detail | Vehicle names are plain text, although the reseller vehicle workspace route exists |
| Reseller customer vehicles | The customer name and plate are plain text; only one link per row |
| Reseller SIM cards | The customer name is plain text, and the screen has no links at all |
| Reseller customer alerts | Vehicle names are plain text (3 mentions) |
| Business and Personal dashboards (all roles) | Vehicle rows in the dashboard list and vehicles in Recorded Alerts are plain text |
| Fleet GPS Devices (all tenant roles) | The installed vehicle is plain text |
| Live Tracking (all tenant roles) | The selected vehicle's name does not link to its workspace |
| Personal My Vehicles | Vehicle cards have no link on the name (the business table has one) |

**Not covered by the inventory:**
- content inside non-default workspace tabs (Tracking and Playback, GPS and SIM, Alerts and Activity);
- drawers and dialogs;
- Platform devices, connectivity, billing and audit rows, because the fixture rows there do not carry the tracked entity names.

These are checked by hand during Phase 3 and the rollout.

Unauthorized, archived and deleted targets must keep their current server behaviour (404 or 403 inside the tenant scope). The link design adds a graceful "not available" state, not a new data path.

### 8.8 Fixture limitations (stated, not hidden)

- `/platform/email` shows "Email status is unavailable." and `/platform/devices?deviceId=10` shows "Could not load device.", because the step42 fixture does not serve those endpoints. Their real rendering must be captured against the office backend in Phase 3 or the rollout; WC-14 covered only the email previews (`WC04_PREVIEWS`).
- `/reports/fuel` was not ready without `SNA_FUEL`.
- The mock server logged `provisioningStatus` TypeErrors on some fixture routes. These are fixture gaps, not application errors.
- The sweep is not a substitute for checking the office database by hand. Real data volumes (long names, many rows) are reviewed in Phase 3.

### 8.9 Next step

Phase 2: the design foundation around the actual SNA Technologies logo.
- Use the logo PNGs as supplied, without redrawing.
- Crop a compact mark from the existing hexagon symbol for the collapsed sidebar, favicon and app icon, with a variant visible on light tabs (D-24).
- Define tokens and shared components.
- Specify one consistent redrawn artwork style.
- Set the PKT presentation standard.
- Complete `PRODUCT_DESIGN_SYSTEM.md` and `PRODUCT_UX_CONTENT_GUIDELINES.md` with no pending brand sections.

No screen redesign starts before then.

## 9. Phase 2: design foundation (22 December 2026)

Status: **Implemented; Awaiting owner review** as part of the Phase 4 checkpoint. No screen was changed: the new assets are added to the repository but are not yet wired into the application.

| Deliverable | Location |
|---|---|
| Design system v1.0 (no pending sections) | `PRODUCT_DESIGN_SYSTEM.md`:<br>- section 1: actual logo, assets and usage rules;<br>- 2.2: logo-derived palette with measured contrast;<br>- 5: EntityLink, BackLink, AccessNotice and NotFound, ReadOnlyBadge, BrandLogo;<br>- 9: artwork decision and illustration style;<br>- 13: entity navigation;<br>- 14: PKT;<br>- revision history |
| Content guidelines v1.0 (no pending decisions) | `PRODUCT_UX_CONTENT_GUIDELINES.md`:<br>- 7: PKT and uptime wording;<br>- 13: product and brand names;<br>- 14: entity link, access and not-found messages |
| Compact mark (cropped from the approved logo) | `frontend/src/assets/brand/sna-mark-light.png`, `sna-mark-dark.png` |
| Favicon and app icons (fixes D-24 once wired) | `frontend/public/brand/sna-icon-{16,32,48,180,192,512}.png`, `sna-icon-maskable-512.png`. The existing favicons remain in use until approval |
| Reproducible generator | `design/brand/generate-brand-assets.cjs` (crop and resample only; uses the existing `pngjs`) |
| Foundation preview | `design/brand/foundation-preview.html`; render `D:\Excluded\CRM\sna-fleet\Development-Workspace\wc15\phase2\foundation-preview.png` |

Decisions made within the owner's direction:
- **Navy shell in both themes**, using the logo navy #111D2C with the dark logo. This replaces the dark teal.
- **One action colour, #0067C5, in both themes** (white text 5.61:1). The logo blue #0198FB fails body-text contrast on white (3.05:1), so it is used only as an accent.
- **Illustration style:** faceted, hexagon-derived, navy planes with one brand-blue accent per subject.
- **Page-title globe:** kept on the Platform and Reseller dashboards only. Its removal elsewhere will be shown in the Phase 4 comparison before it is applied.

Limitation: there is no vector original of the logo in the repository. The 512 px icons are upscaled about 1.75× from the PNG and are slightly soft. An owner-supplied SVG, AI or PDF would replace the PNGs through the same generator.

Next: Phase 3, the seven representative screens:
1. Platform dashboard.
2. Platform reseller directory.
3. Unified vehicle workspace.
4. System Health.
5. Audit Logs.
6. GPS tracking.
7. Personal Customer dashboard.

Each will be delivered with the shared shell (logo, navy sidebar, PKT, Refresh hierarchy, entity links) and with before/after captures in Light and Dark at 1440 and 390 px. The phase then **stops for owner approval**.

## 10. Phase 3: seven representative screens (22 December 2026)

Status: **Implemented and Tested; Awaiting owner review.** This is not owner acceptance. Per the owner's instruction, the design is **not** rolled out beyond these screens until the owner approves them.

### 10.1 Scope boundary

- **Page-level redesign** is limited to the seven screens below and the D-23 fix.
- **App-wide by nature:** a few shared foundation pieces show on every screen. Redesigning only seven pages cannot avoid this:
  - the shell brand lock-up (approved logo, "SNA Fleet · Fleet Intelligence") and the navy sidebar. White-label reseller workspaces are excluded by the selector and keep their own branding;
  - the action colour #0067C5 and accent tokens (`frontend/src/components/wc15-foundation.css`);
  - the favicon and app icons (`/brand/sna-icon-*.png`, fixing D-24). The old files are kept, not deleted;
  - the PKT label from the shared formatter. Storage, APIs and the backend email label "PKT (GMT+5)" are unchanged.
- **Opt-in components:** the compact Refresh (`RefreshButton compact`) and SVG tile artwork are used only on the redesigned screens. Other screens keep their current primary Refresh until the rollout.

### 10.2 Screens

| # | Screen | Changes |
|---|---|---|
| 1 | Platform dashboard | Faceted tile illustrations replace the photographic art; calm brand tiles; compact Refresh beside the freshness stamp; new **Needs Attention** panel (failed or conflicting provisioning, faulty GPS, expired or expiring SIMs, suspended customers or resellers), each linking to the filtered list. The page-title globe is kept, as approved |
| 2 | Platform reseller directory | **Add Reseller** is the single primary action and opens a dialog with two fieldsets (Organization, First Administrator), replacing the inline form. The request payload is unchanged. Refresh is compact |
| 3 | Unified vehicle workspace | Entity header: eyebrow, vehicle name, plate, make and model, and status. Linked **Customer** (with origin state, so the customer page offers "Back to Courier Van"). **Tracking Subscriptions** is now scoped to the customer (`/platform/billing?tab=tracking&tenantId=…`). Edit Vehicle is primary; Archive Vehicle is the danger action. The back link honours the origin |
| 4 | System Health | Summary banner (all healthy, or which services need attention) with counts and last-checked time. Per-service cards with plain status lines, human uptime ("Up 3 h 12 min", or "Uptime not reported"), and technical facts under **Technical Details**. Compact Refresh Probes |
| 5 | Audit Logs | Four primary filters (From, Through, Domain, Action). The rest sit under **More Filters**, which opens automatically when one of them is active. Clear All Filters and Apply Filters (primary). Columns: Event Time (PKT) first, Action with domain, Resource, linked Customer (with origin), Initiator, Outcome badge, and expandable Details. Below 48 rem the table becomes labelled cards, so there is no horizontal page scroll |
| 6 | GPS tracking (Business and Personal) | Compact Refresh; scope line shortened; map caption explanation moved to a tooltip; small status text raised to at least 12 px (D-12). The roster links are unchanged because tests assert the exact link set; the vehicle-name link (D-26) stays in the rollout |
| 7 | Personal Customer dashboard | **My Vehicle** card leads the page: the vehicle illustration (via the map-icon category), plate, model, status and GPS badges, primary **Track My Vehicle**, then Trip History, Alerts and Vehicle Details. Each opens the vehicle workspace section directly. The tiles use personal wording with the illustration set, and form a 2×2 grid on phones. Each dashboard vehicle card links to Vehicle Details. The plan-capacity panel is removed for Personal (D-27); it remains on Billing. The Business dashboard is unchanged |
| D-23 | Reseller Data Import | `operator: true` on the `/reseller/imports` navigation item, so the dedicated Data Import route is no longer shadowed. The page now renders Data Import |

Defects found and fixed during Phase 3:
- the customer back link read the global `window.origin` instead of the router state;
- the Audit card mode kept the table's 900 px minimum width and overflowed at 390 px.

### 10.3 Evidence

On `D:\Excluded\CRM\sna-fleet\Development-Workspace\wc15\`:
- `after\`: 41 captures, Light and Dark at 1440 and 390 px, plus 820 px on key screens.
- `phase3-comparison.html`: side-by-side before and after for each screen and variant.
- `phase3-tests\`: browser suite outputs.

The before captures are the Phase 1 set in `before\`.

### 10.4 Tests

| Check | Result |
|---|---|
| Frontend unit | 61/61 (includes the new `formatUptime` test; the PKT expectation is updated) |
| Backend unit | 86/86 |
| ESLint, Vite build | Clean |
| Browser: DEFAULT, SNA_BATCH_C, SNA_UVW, SNA_RESPONSIVE_A11Y, STEP435_CUSTOMER_VISUAL, STEP435_TRACKING_VISUAL, WC01_MAP, WC02_PLAYBACK, WC03_WORKSPACE, WC04_PREVIEWS | All pass |

Test expectations were changed only where the design intentionally changed, and are kept equally strict:
- "GMT+5" becomes "PKT" in application UI assertions;
- "Create reseller" becomes "Add Reseller" (still asserted primary);
- the audit lookup test opens More Filters first;
- the vehicle-details link check now looks in the entity header and additionally asserts the customer-scoped subscriptions URL;
- the KPI overlap check measures the artwork element (image or SVG).

### 10.5 Limitations

- Captures use the browser-test fixtures, not production data. Some values show "Unavailable" because a fixture omits them, for example reseller counts and audit resources. Reseller Data Import shows its loading state because the fixture does not serve that endpoint.
- The customer "Back to …" label needs in-app navigation state, so the sweep cannot capture it. It is covered by code review and the origin fallback.
- The logo is still the approved PNG; no vector original is available.

### 10.6 Remaining WC-15 scope (not dropped)

These follow owner approval of the representative screens:
- D-22: graceful access-denied and not-found pages instead of silent redirects.
- D-26: the remaining entity-navigation gaps in section 8.7 (tracking roster names, devices, reseller screens, alerts, My Vehicles cards, Business dashboard rows).
- D-18: role-appropriate Manager and Viewer dashboards and the ReadOnlyBadge.
- D-25: link separators.
- D-27 for Viewer.
- Roll-out of the compact Refresh, the illustration set and the page patterns to every other screen; redrawing the remaining dashboard and sidebar artwork in one style.
- Consolidated verification and `WC_15_FINAL_REPORT.md`.

## 11. Phase 3 rectification and application-wide UI/UX quality review (22 December 2026)

Status: **Implemented and Tested; Awaiting owner review.** This is not owner acceptance. Phase 5 (the rollout) has **not** started.

The owner reviewed Phase 3 and asked for a consolidated rectification stage before any rollout ("WC-15 — Phase 3 Rectification and Comprehensive UI/UX Quality Review"). The full defect register, with evidence for each item, is `WC_15_RECTIFICATION_REGISTER.md` (RX-01 to RX-25).

### 11.1 Owner direction recorded

- **Artwork:** the owner prefers the original dashboard tile artwork (Total Customers, Total Vehicles, Total GPS Devices, Active Resellers) and the original sidebar background. This supersedes "redraw the dashboard and sidebar artwork in one style" (section 8 owner direction and section 10.6).
- **What was restored:**
  - the original `assets/enterprise/*.webp` tiles;
  - the original `fleet-highway.webp` sidebar art.
- **What was removed:** the Phase 3 replacements, `BrandIllustration.jsx` and `assets/brand/sidebar-route.svg`. Both were new in `2df1902`, so no original asset was deleted or duplicated.
- **Globe:** the page-title globe (`fleet-network.webp`) was never changed.
- The new layout, spacing, typography and interactions are kept.

### 11.2 What changed

| Area | Summary | Register |
|---|---|---|
| Artwork | Original artwork restored | RX-01 |
| Robustness | Application-wide `PageErrorBoundary`. Two whole-application blank screens fixed (Platform billing tabs, Fuel). Pager no longer prints NaN | RX-02 to RX-05 |
| Billing | Customer billing rebuilt as Subscription and GPS Tracking Subscriptions side by side, then a full-width invoice table, with details beside the selected invoice. Platform billing report filters on one row | RX-06, RX-07, RX-20 |
| File uploads | `FileInput`: a labelled drop zone with the file name and size, Replace and Clear, type and size validation, and keyboard and theme support | RX-08 |
| Dates | `DateInput` calendar on every date field:<br>- month and year navigation;<br>- Monday-first grid with clear selected, today (PKT), outside-month and unavailable states;<br>- linked ranges;<br>- keyboard support;<br>- a bottom sheet on phones | RX-09, RX-10 |
| D-22 | "Page not found" and access notices in the tenant, platform and reseller workspaces. Permissions unchanged | RX-11, RX-12 |
| D-25 | Customer details facts list and link separators | RX-13 |
| D-26 | Vehicle and customer links on alerts, dashboard rows, My Vehicles cards, the tracking card, operator lists, reseller SIMs and reseller tracking subscriptions | RX-14 |
| D-18, D-27 | Role-specific Manager and Viewer dashboards, a "View Only" badge for viewers, and the capacity panel hidden for viewers | RX-15, RX-16, RX-21 |
| Responsive | Phone touch targets (64 screens to 0); shared empty state; Reports Refresh made secondary; the calendar opens above a field near the bottom of the window | RX-17 to RX-19, RX-25 |

### 11.3 Audit method and results

The `WC15_SWEEP` block now records the following for every capture:
- leaked values;
- WCAG contrast;
- clipped and off-screen content;
- small touch targets;
- native file and date controls;
- broken images;
- the `h1` count;
- page exceptions and console errors.

It also opens every calendar and checks that it is visible, within the viewport and focused.

| Check | Before (`rect-audit-1`) | After (`rect-final`) |
|---|---:|---:|
| Captures | 371 | 371 |
| Pages that never became ready (blank application) | 19 | 0 |
| Pages without exactly one `h1` | 20 | 0 |
| Leaked values (NaN) | 8 | 0 |
| Native file controls | 16 | 0 |
| Native date controls | 16 screens | 0 |
| Small phone touch targets | 64 | 0 |
| Page exceptions and console errors | 0 | 0 |
| Broken images, page-level horizontal overflow | 0 | 0 |
| Calendars open, within the viewport and focused | not measured | 66 of 68 in `rect-final`; the 2 failures (RX-25) fixed and re-checked: 24 of 24 in `rect-final-calendar` |

Two of the checks were refined during the stage, so their counts are not comparable between the runs:
- **Contrast** now resolves gradient backgrounds.
- **Clipping** now ignores screen-reader-only text, maps, table headers and captions.

The remaining contrast and clipping flags were reviewed by eye. They are white-label brand gradients and the decorative sign-in globe, and none is a defect (RX-24).

### 11.4 Tests

| Check | Result |
|---|---|
| Frontend unit | 61/61 |
| Backend unit | 86/86 |
| ESLint, Vite build | Clean |
| Browser, all 24 scenarios:<br>- WC01_MAP, WC02_PLAYBACK, WC03_WORKSPACE, WC04_PREVIEWS;<br>- DEFAULT, SNA_AUTH_BRANDING, SNA_BATCH_B, SNA_BATCH_C, SNA_BATCH_G_CONTINUATION;<br>- SNA_DRIVER_ACTIVITY, SNA_FUEL, SNA_INCIDENTS, SNA_RESPONSIVE_A11Y, SNA_SIDEBAR_REGRESSION;<br>- SNA_TRIP_CLASSIFICATION, SNA_TZ01, SNA_UTILIZATION, SNA_UVW;<br>- STEP435_AUTH_VISUAL, STEP435_CUSTOMER_VISUAL, STEP435_MAP_VISUAL, STEP435_SCREENSHOTS, STEP435_SHELL_SCREENSHOTS, STEP435_TRACKING_VISUAL | All pass on the final code. Full run `wc15\rect-tests-final\`: 23 of 24. SNA_AUTH_BRANDING failed once at the timing-sensitive "new search wins" step (a 390 ms stale-search race), then passed when re-run alone (`wc15\rect-tests-final-rerun\`); it had also passed in the previous full run (`wc15\rect-tests-2\`). The search code was not changed in this stage |
| PostgreSQL integration (disposable clusters, migrations 001 to 040) | Step 42: 16/16. WC-09: 5/5. Step 43: see 11.5 |

The first full run failed 9 scenarios. The causes were:
1. The error boundary remounted the page on every navigation, which lost keyboard focus and search state. This was fixed by resetting without remounting.
2. Intended D-22 behaviour: the access notice replaces the redirect. The assertion was rewritten, and it still proves that no user data or controls render.
3. Phase 3 changes that Phase 3 never regression-tested (RX-22):
   - the four-icon favicon set;
   - the "PKT" label in place of the Intl zone name.

Each test change is listed in the register, section 4, and none weakens a check.

### 11.5 Found outside the design scope (not changed)

RX-23 is a pre-existing billing defect:
- Migration 013's payment trigger caps the payment date at the UTC date, and the invoice overdue view also uses the UTC date. The application uses PKT.
- As a result, between 00:00 and 05:00 PKT a payment dated today is refused, and invoices turn overdue at 05:00 PKT instead of midnight.
- The Step 43 integration suite exposed it by running at 03:15 PKT: 18/21, with 2 billing subtests failing on this trigger plus the parent test.

A fix needs a new migration, which this stage excludes. Status: **Blocked: owner decision**.

### 11.6 Limitations

- Captures use the browser-test fixtures, not production data.
- The daily-summary API returns no vehicle ID, so those rows reach the vehicle through the alert details (D-26 limitation; adding the field would change an API contract).
- Refresh stays primary on pages outside this stage; the full hierarchy change is part of the rollout.
- In the platform sidebar on short screens, the restored original truck art sits behind the last menu items. The text stays legible, and this is the original behaviour the owner asked to keep.

### 11.7 Next step

Stop for the owner's review and explicit acceptance of Phase 3 as rectified. Phase 5 (rollout to the remaining screens), consolidated verification and `WC_15_FINAL_REPORT.md` follow only after that acceptance.

## 12. Phase 3 application-wide UI consistency correction (22 December 2026)

Owner instruction: "WC-15 Phase 3 — Application-Wide UI Consistency Correction". Phase 3 stays open and is not accepted. Phase 5 has not started. Defects are rows RX-26 to RX-33 in `WC_15_RECTIFICATION_REGISTER.md`. Patterns are recorded in `PRODUCT_DESIGN_SYSTEM.md` section 15.

### 12.1 What was wrong (root causes, not symptoms)

- **Platform Billing alignment.** Three field patterns were mixed, and billing rows aligned fields to the bottom. The Customer lookup's hint therefore lifted it 32 px above the date fields beside it, and Apply sat on a third line (RX-26).
- **Forms in general.** There were seven label styles and five control heights. About 125 hand-built label wrappers and 22 inputs used the button class or ad-hoc borders. Lookups with a Clear button were nested in a second row. Long labels wrapped and pushed their controls down (RX-27). Billing directories left half the page empty (RX-28).
- **Refresh.** There were 42 visual signatures. Page CSS restyled Refresh on the dashboards and in tracking. 25 Refresh buttons sat outside a header action group, and three were hand-built (RX-29).

### 12.2 What changed

- `frontend/src/components/ui-patterns.css` (new) defines the shared patterns once: field anatomy, field row, field grid, lookup row, inline field, panel header, toolbar and Refresh. Pages no longer restyle them.
- `WorkspaceUi.jsx`:
  - One `RefreshButton`; its `compact` and `variant` options are removed.
  - A new `PanelHeader` (title, description, actions).
- The shared form components (`FormField`, `FilterBar`, `SearchField`, connectivity and billing `Input`, `Select`, `Notes`, `Lookup`) and every hand-built wrapper now use the shared anatomy.
- All Refresh call sites are in a header action group. Page-specific Refresh CSS is removed (index, analytics, customer workspace, live tracking, WC-15 foundation).
- No API, schema, permission, tenant-isolation, business-rule or branding-asset change.

### 12.3 Audit method and results

The sweep covers every screen of the six roles (Platform, Reseller, Business administrator, Manager, Viewer, Personal) and the signed-out pages, in Light and Dark, at 1440, 820 and 390 px. It now also records:
- misaligned side-by-side fields;
- label styles;
- control heights;
- a signature and placement for every Refresh.

| Measure | Before (`consistency-before`) | After (`consistency-gate2`) |
|---|---|---|
| Misaligned field pairs | 10 (Platform Billing, Device Inventory) | 0 |
| Label styles in the workspaces | 7 | 1 (13 px, weight 600) |
| Control heights in the workspaces | 40, 37, 45, 46, 48 px | 40 px (44 px on coarse pointers) |
| Refresh signatures | 42 | One per workspace, theme and width |
| Refresh outside a header group | 25 | 0 |
| Consistency gate problems | 92 (first gate run, `consistency-gate`) | 0 (270 captures) |

The first gate run also found gaps beyond the reported pages, all fixed:
- the nested lookup row on Customers, Vehicles and Audit Logs;
- wrapped labels on Vehicles and Device Inventory;
- the blue Platform dashboard Refresh;
- the Page Size label;
- the tracking roster labels;
- Customer Details and New Customer inputs.

Comparison sheet: `wc15\consistency-comparison.html`.

### 12.4 Exceptions (justified, recorded)

- **Not the Refresh pattern:**
  - "Refresh Provisioning Status": a per-device provider operation.
  - "Reload Page": crash recovery.
  - "Try Again": a retry.
  - "Show Connections": the first audited view.
  - Auto Refresh: a setting.
- **Field styling:**
  - The sign-in pages keep the approved sign-in design (RX-33).
  - The header theme selector is a button-styled control.
  - The live tracking roster filters keep their compact map-panel size.
  - The polygon point editor in geofences keeps its compact labels.
- **Platform typeface:** the Platform workspace uses its own typeface, so Refresh is a few pixels wider there. The gate compares Refresh per workspace.

### 12.5 Tests

frontend unit 61/61, backend unit 86/86, lint and production build clean. Browser: all 24 scenarios pass (WC01 to WC04 and the 20 legacy scenarios; SNA_RESPONSIVE_A11Y passed on a solo re-run after its activation-heading race was fixed), plus the new WC15_CONSISTENCY gate (0 problems, 270 captures). After-sweep: 371 screens, 439 captures, 0 errors, 0 horizontal overflow, 0 misaligned fields. No backend, API, schema or migration change, so the PostgreSQL integration suites were not re-run (last results in audit section 11.4). AWS artifacts 21/21 unchanged.

### 12.6 Next step

Stop for the owner's review and explicit acceptance of Phase 3 as rectified and made consistent. Phase 5 follows only after that acceptance.

### 12.7 Phase 3 closure handover (22 December 2026)

Status: **Engineering Complete – Pending Owner Acceptance.** Under the revised roadmap, formal product acceptance is in Phase 5. Phase 4 is rollout and deployment readiness. Its assessment and the owner decisions it needs are in `D:\Excluded\CRM\sna-fleet\Development-Workspace\wc15\WC15_PHASE3_CLOSURE_PHASE4_READINESS_REPORT.md`.

**Evidence correction.**
- The comparison-sheet generator for this stage wrote to `rectification-comparison.html`, overwriting the Phase 3 rectification sheet. `consistency-comparison.html` (referenced in 12.3) was not created.
- Corrected in the handover:
  - the consistency sheet is now at its correct name (76 rows, 152 images, all resolve);
  - the rectification sheet was regenerated with its original script from the unchanged source folders (118 rows, 238 images, all resolve);
  - the generator was fixed.
- No screenshot was affected. The regenerated sheet cannot be proven byte-identical to the lost original; only its "Generated" timestamp is expected to differ.

**Browser record, stated precisely.**
- In the combined run, 23 of 24 scenarios passed.
- SNA_RESPONSIVE_A11Y failed once on a test-timing race. Its wait was fixed and the assertion is unchanged. It then passed on a solo re-run.
