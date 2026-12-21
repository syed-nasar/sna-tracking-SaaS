# UI Standardization Inventory (WEB-CLOSURE-01, WC-11)

**21 December 2026.** This inventory covers all 109 React screen and component files in `frontend/src`. A static scan found the candidates, and each was then checked by hand. Original acceptance criteria for these items were not recoverable from the repository. Where a criterion was missing, this document records the current behaviour and does not invent a requirement. Product Owner acceptance is not recorded here.

## Summary

| Area | Register items | Finding | Action in WC-11 |
|---|---|---|---|
| Dropdowns and searchable selectors | UI-IMP-02, UX02, UX03 | 69 native `<select>` controls in 30 files, used for short fixed lists (status, role, type, page size). 12 files use the shared searchable lookup (`Lookup`, `TenantLookup`, combobox) for open-ended records (customers, resellers, devices, vehicles). Both share keyboard behaviour: native selects use the browser's own, and lookups have Escape and focus handling (Step 43.5.11). | Recorded as the standard: native selects for short fixed lists, searchable lookups for open-ended records. Accessible names are asserted for every visible control on the screens covered by the responsive accessibility scenario. A per-select label audit of the remaining screens was not automated. |
| Pagination, ranges, boundaries | UX01 | Every paged list uses the shared `Pagination` (`EnterpriseUi`), directly or through the thin `Paging` and connectivity wrappers. It shows the page, the record range and the total, with First, Previous, Next, Last and a page size. Filters reset the offset to 0 in the directory screens. Two cursor lists use "Load More" or "Load Older" by design: communication history and assignments. | Verified consistent; no change. |
| Empty states | UX06, UX16 | Lists show an explicit empty message through `ReadState`/`StateNotice`. One gap: the Vehicle Image Catalog showed an empty table. | Fixed: an empty catalog now shows an explanatory notice. |
| Field validation and error messages | UI-IMP-03 | Forms use native constraints (`required`, `min`, `max`, `maxLength`) at the field. Server messages are shown next to the action in `role="alert"` (67 places). WC-10 forms follow the same pattern. | Verified; no change. |
| Success and transient notifications | UI-IMP-04, UX06 | Transient action results use `ActionFeedback`, which can be dismissed and returns focus. Persistent conditions use `StateNotice` (errors, with Retry where possible) and stay visible while the condition lasts. That is the intended split: transient notices can be dismissed, active conditions stay. | Investigation complete; behaviour matches. Not every screen uses `ActionFeedback`: some confirm inline with `role="status"`, which is equally accessible. |
| Confirmation dialogs | UI-IMP-09 | 8 destructive or irreversible actions use the browser's native confirm: geofence shape switch, discard and delete; tracker removal and move; alert rule deletion; invitation reissue; reseller branding actions. In every case the copy names the action, the target and the outcome (for example "Move tracker X from Y to this vehicle? Y will no longer be tracked."). The shared `ConfirmDialog` is used elsewhere. | Investigation complete. Remaining gap: the native dialog does not follow the Light or Dark theme. Migrating these 8 to `ConfirmDialog` is recorded as follow-up UI-IMP-09a, because four browser scenarios stub `window.confirm` and must move with them. |
| Action button wording | UX16, UI-IMP-09 | Buttons use Title Case action labels ("Preview Import"). Eleven billing and operations buttons used sentence case, and one form button said only "Submit". | Fixed: Title Case, and the GPS form button now says "Register Device" or "Save Identifier". |
| Terminology | UX15 | User-visible text should say customer or company; "tenant" is the internal term. Four strings leaked it: geofence editor (two), company onboarding (two). The `tenant_admin` role had three labels: "Administrator", "Tenant Administrator" and "Company Administrator". | Fixed: the strings now say account, company or customer. Business User Management now uses "Company Administrator", matching the reseller view. The short "Administrator" in the account menu is kept, because Personal accounts also hold that role. |
| Singular and plural | UX15, BUG-03 | Counts use `formatCount` (Batch D audit). One remaining hand-built label read "of 1 vehicles". Cluster labels always count 2 or more. | Fixed. |
| Focus, scroll and restoration | UI-IMP-06 | Modals (`Modal`, `ConfirmDialog`, `Drawer`) trap focus and restore it. `ActionFeedback` returns focus to the triggering control. The responsive accessibility scenario covers 320 to 1366 px in both themes. | Verified by the existing `SNA_RESPONSIVE_A11Y` scenario, rerun for WC-11. |
| Sidebar active state, nested routes, collapsed sidebar | UI-IMP-07, UX13 | Nested routes (customer and vehicle workspaces, imports, billing tabs, email, retention) resolve to their module. | Verified by existing browser coverage of nested routes. A collapsed-sidebar sweep of every route was not repeated in WC-11. The new routes (Email Delivery, Migration Rollout in Data Import) resolve to their modules. |
| Loading and disabled states | UX06 | Buttons are disabled while a request is running. Loading uses `StateNotice loading` or `Skeleton`. | Verified; no change. |
| Responsive layouts and themes | UX16 | WC screens were captured at 1440 and 390 px in Light and Dark. | Evidence under `web-closure-20261221`. |

## Changes made in WC-11

- `pages/billing/BillingInvoices.jsx`, `BillingOverview.jsx`, `BillingPlans.jsx`, `BillingSubscriptions.jsx`, `pages/FleetOperationsPage.jsx`: Title Case action buttons.
- `pages/WorkspaceGps.jsx`: an action-specific submit label.
- `components/GeofenceWorkspace.jsx`, `pages/platform/CompanyOnboarding.jsx`, `pages/UserManagementPage.jsx`: customer-facing terminology.
- `components/AnalyticsCharts.jsx`: singular vehicle count.
- `pages/platform/VehicleImageCatalog.jsx`: empty state.

## Remaining (recorded, not invented)

- **UI-IMP-09a:** move the 8 native confirmations to `ConfirmDialog` so they follow the theme, and update the four browser scenarios that stub `window.confirm`.
- **UI-IMP-01, UX02, UX03:** the original selector acceptance criteria (historical or disallowed selections) are not recoverable. Current behaviour is documented above.
- **UX07–UX09, UX11:** the original redesign acceptance criteria for the detail screens need recovery from the owner.
- **UX19:** unknown-route message wording needs owner criteria.

WC-14 addition: billing statuses and lifecycle values (`billing-data.js` `title`) now display in Title Case, and the tracking subscription actions read Replace Device, Move to Vehicle and Renew Term.
