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

1. **Brand direction.** Choose A (recommended), B or C, or ask for a revision. Also confirm the wordmark "SNA Fleet" and the descriptor ("Fleet Intelligence" in A).
2. **Approved artwork.** For the KPI card illustrations, the page-title globe and the sidebar truck photograph, choose one:
   - retain as is;
   - restyle to match the new identity (recommended: one consistent original illustration style, used sparingly);
   - retire from authenticated screens.
   The authentication-page globe (AUTH-V02) is unaffected unless you say otherwise.
3. **Time label.** Use "PKT" everywhere in the interface, with "PKT (GMT+5)" only in emails and exports read outside Pakistan (recommended), or keep "GMT+5" on timestamps as TZ-01 does now.
4. **Disk space.** Free at least 5 GB on C: (section 2) so that Phases 1 to 5 can run.
