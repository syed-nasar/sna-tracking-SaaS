# SNA Fleet Product Design System

Status: version 1.0 (WC-15 Phase 2, 22 December 2026). No section is pending. Owner acceptance is not recorded: the foundation is applied first to the seven representative screens and presented for approval (WC-15 Phase 4) before rollout.

This document records:
- the current tokens, as implemented in `frontend/src/index.css`;
- the proposed foundation for WC-15 Phases 2 to 4.

Companion document: `PRODUCT_UX_CONTENT_GUIDELINES.md`.

## 1. Brand identity and logo usage

**Owner direction (22 December 2026).** The identity is the approved SNA Technologies logo. No invented, recreated or substitute mark is used.

| Level | Name |
|---|---|
| Corporate identity | SNA Technologies |
| Product name | SNA Fleet |
| Tagline | Fleet Intelligence |
| Formal name | SNA Fleet Management (legal text, email footers, documents) |

### 1.1 Approved source files

| Asset | File | Use |
|---|---|---|
| Full logo, light backgrounds | `frontend/src/components/auth/sna-logo-light.png` (800 × 291, transparent; navy mark and wordmark, blue accent) | Sign-in pages (already), expanded sidebar header on light surfaces, documents |
| Full logo, dark backgrounds | `frontend/src/components/auth/sna-logo-dark.png` (800 × 291, transparent; white mark and wordmark, blue accent) | Expanded sidebar (navy), Dark theme, dark sign-in panel |
| Compact mark, light backgrounds | `frontend/src/assets/brand/sna-mark-light.png` (128 × 128) | Collapsed sidebar and mobile header on light surfaces |
| Compact mark, dark backgrounds | `frontend/src/assets/brand/sna-mark-dark.png` (128 × 128) | Collapsed sidebar on navy, Dark theme |
| Favicon and app icons | `frontend/public/brand/sna-icon-16`, `-32`, `-48`, `-180` (Apple touch), `-192`, `-512`, `-maskable-512.png` | Browser tab, bookmarks, home screen, PWA manifest |

How the derived assets are made:
- The compact mark and icons are **cropped pixel-for-pixel** from the approved logo by `design/brand/generate-brand-assets.cjs`. Nothing is redrawn, recoloured or reproportioned.
- The icons place the white-and-blue mark on the logo's own navy (#111D2C) in a rounded tile. This keeps the mark legible on both light and dark browser tabs, which fixes the current favicon (audit D-24).
- The existing `frontend/public/sna-favicon-*.png` and `apple-touch-icon.png` stay in place until the owner approves the switch.

**Vector source.** The repository holds only PNG originals. They are sharp at every in-application size, up to the 240 px sidebar logo. At 512 px the icon is upscaled about 1.75× and is slightly soft. If the owner has the SVG, AI or PDF original, it replaces the PNGs through the same generator. It must not be recreated from memory.

### 1.2 Usage rules

- **Proportions and typography.** Never stretch, condense, rotate, re-letter or re-space the logo. The height follows the width (aspect 2.75 : 1).
- **Colour.** Use the light version on light surfaces and the dark version on navy or dark surfaces. Never recolour the blue accent. Never place the light version on a dark surface or the reverse.
- **Clear space.** Keep space around the logo at least equal to the height of the blue triangle in the "A". Inside the product this is at least 8 px at sidebar size.
- **Minimum sizes.** Full logo 120 px wide (below that "TECHNOLOGIES" becomes illegible). Compact mark 20 px; favicon tile 16 px.
- **Where each form appears:**
  - full logo where width allows: expanded sidebar, sign-in, emails, documents and exports;
  - compact mark in the collapsed sidebar, the mobile header, the favicon and the app icon.
- **Product name with the logo.** In the expanded sidebar, the logo is followed by the product line "SNA Fleet" with the tagline "Fleet Intelligence" as a caption. The product name is set as live text in Inter, never baked into an image.
- **Prohibited:**
  - placing the logo on photographs or busy artwork without a solid backing;
  - shadows, glows, outlines or gradients on the logo;
  - placing the mark inside another shape (apart from the approved icon tile);
  - using the stock Truck icon as an identity.
- **Reseller white label (unchanged behaviour).**
  - A reseller's uploaded logo and colours replace the SNA logo in that reseller's branded workspace and sign-in, exactly as `BrandMark.jsx` and `brand-contrast.js` do today.
  - The SNA logo is the default only when no reseller brand applies.
  - A "Powered by SNA Fleet" attribution is not added without owner approval.
- **Supplementary graphics.** No other mark, monogram or product symbol is used. The Phase 0 Route Monogram concept is withdrawn. Any future product graphic needs owner approval.

## 2. Colour

### 2.1 Semantic tokens (implemented; meaning unchanged)

| Token | Light | Dark | Use |
|---|---|---|---|
| `--ui-canvas` | #f2f5fa | #0b111b | Page background |
| `--ui-panel` | #fff | #131d2a | Cards and surfaces |
| `--ui-ink` | #162439 | #edf3fb | Primary text |
| `--ui-secondary` | #34455d | #d4dfed | Secondary text |
| `--ui-muted` | #4b5e76 | #aab9cd | Metadata, labels |
| `--ui-line` | #dce4ed | #283749 | Borders |
| `--ui-action` | #2459bf | #285ec9 | Primary actions |
| `--ui-accent` | #2057b5 | #9cbdff | Links, selection, focus accents |
| `--ui-positive` | #116342 | #87ddb4 | Healthy, online, moving |
| `--ui-caution` | #805000 | #f3c77d | Idle, suspended, attention |
| `--ui-negative` | #9f2b40 | #ffabb8 | Offline, failed, overdue |
| `--ui-info` | #205589 | #a6d1ff | Stopped, pending, information |
| `--ui-special` | #6640a0 | #cfb2f8 | Simulated |

Each tone has `-soft` (background) and `-line` (border) partners. Text on soft backgrounds uses the tone colour. These meanings are fixed; WC-15 does not reassign them.

### 2.2 Brand palette (derived from the approved logo)

These are the logo's own colours, sampled from the approved PNGs.

| Token (Phase 3) | Value | Source and use |
|---|---|---|
| `--brand-navy-900` | #111D2C | Logo navy. Sidebar and shell in both themes, icon tile, dark hero bands |
| `--brand-navy-950` | #0B1520 | Darker navy for the sidebar footer and pressed states |
| `--brand-navy-800` | #1B2A3D | Raised navy surfaces (sidebar group hover) |
| `--brand-navy-active` | #1B3A5C | Active navigation item background |
| `--brand-blue` | #0198FB | Logo blue accent. Active navigation indicator, brand highlights, chart series 1, focus accent on navy, selected map marker halo. **Never for body text on light surfaces** (3.05:1) |
| `--brand-blue-300` | #6CC4FF | Brand blue for text and links in the Dark theme (8.9:1 on the dark panel) |
| `--ui-action` (Light and Dark) | #0067C5 | One action colour for every primary button in both themes: white text 5.61:1. Hover #005AAD (6.85:1). It replaces both #2459BF and the teal actions (audit D-04) |
| `--ui-accent` (Light) | #0067C5 | Links and selection on light surfaces (5.61:1 on white, 5.13:1 on the canvas) |
| `--ui-accent` (Dark) | #6CC4FF | Links and selection on dark surfaces |
| `--ui-accent-soft` (Light) | #E6F3FE | Selected rows and soft blue backgrounds (action text 4.97:1) |

Contrast was measured with the WCAG 2.2 relative-luminance formula on 22 December 2026, and every pair used for text meets AA:

| Pair | Ratio |
|---|---:|
| Navigation text #FFFFFF on navy 900 | 16.99 |
| Muted navigation text #B8C6D8 on navy 900 | 9.80 |
| Group labels #8A9BB0 on navy 900 | 5.98 |
| White on the active item #1B3A5C | 11.63 |
| Brand blue indicator on navy 900 | 5.57 |
| Brand blue on the active item (UI component, 3:1 required) | 3.81 |

Rules:
- **Actions.** Exactly one action colour (`--ui-action`), the same in both themes. Teal is retired from actions and from the shell.
- **Shell.** The sidebar is navy 900 in both themes and carries the dark full logo. The active item uses the navy-active background, white text and a 3 px brand-blue indicator.
- **Charts.** Categorical series start with brand blue (#0198FB on light surfaces only for marks, never for text), then navy 800, `--ui-muted` and `--ui-line` greys; at most 6 series. Status charts keep the semantic tones of 2.1.
- **Contrast.** Every text and background pair meets WCAG 2.2 AA: 4.5:1 for body text, 3:1 for large text and UI components, in both themes. Reseller colours keep passing through `brand-contrast.js`.
- **Reseller branding.** It keeps overriding `--ui-action` and `--ui-accent` through `--brand-primary` and `--brand-highlight`, as implemented. The SNA brand tokens apply only when no reseller brand is active.

The Phase 0 concept palette (Navy #071426, SNA Blue #1F5FD1, Signal Teal, Live Amber) is withdrawn with the concepts.

## 3. Typography

The typeface is Inter (bundled `InterVariable.woff2`, SIL Open Font License) with the system fallback stack. Numbers use tabular figures in tables, metrics and timestamps.

**Current tokens.** Label 13 px, body 14 px, section 18 px, heading clamp(22–28 px), with page-level overrides.

**Proposed scale (Phase 2).** It replaces the overrides. Rem values assume a 16 px root.

| Token | Size / line height | Weight | Use |
|---|---|---|---|
| `display` | 32/40 | 700, tracking −0.02em | Personal hero numbers, dashboard headline metric |
| `title-1` | 26/32 | 700, −0.02em | Page title (H1) |
| `title-2` | 18/26 | 650 | Section and card heading (H2) |
| `title-3` | 15/22 | 650 | Sub-group heading (H3), table group |
| `body` | 14/22 | 400 | Body text, table cells |
| `body-strong` | 14/22 | 600 | Values in key/value pairs |
| `label` | 12.5/18 | 500, muted | Field and metric labels |
| `caption` | 12/16 | 500, muted | Metadata, timestamps, helper text |
| `overline` | 11/16 | 650, uppercase, +0.06em | Navigation group labels only |
| `metric` | 28/32 | 700, tabular | KPI values |
| `mono` | 13/20 | 500, tabular | Identifiers, HEX and ASCII diagnostics |

Body text is never smaller than 12 px. Never set every heading and paragraph to the same size and weight.

## 4. Spacing and layout

- **Spacing scale (implemented).** 4, 8, 12, 16, 24, 32 px (`--ui-space-1` to `-8`). Phase 2 adds 40 and 48 for page-level rhythm.
- **Page.** Maximum content width 1440 px. Padding is 24 px on desktop and 16 px at 390 px. Sections are 24 px apart, and cards in a grid are 16 px apart.
- **Grid.** 12 columns at 1024 px and above, 6 at 640–1023 px, 4 below 640 px. Dashboards align card heights within a row.
- **Cards.** Use a card only for a group of related content with a heading. Do not nest cards. Key/value lists and tables inside a card do not get another border.
- **Radius.** Controls 8 px, cards 12 px, dialogs 16 px. Elevation has three steps: flat (border only), raised (`--ui-shadow`) and overlay (`--ui-elevation`).

## 5. Components (standards)

| Component | Standard |
|---|---|
| PageHeader | H1 title, optional subtitle (at most 12 words), optional record metadata line, one primary action, secondary actions in a group, Refresh as an icon button with an accessible label and the last-updated time. *Refresh superseded by section 15.2 (WC-15 consistency correction): a labelled secondary button, icon-only on phones* |
| MetricTile | Label, value, unit, optional delta or context line; whole tile is a link when it leads to a filtered list. No decorative photograph inside a metric (see the artwork decision) |
| StatusIndicator | Single line: tone dot or icon, then text, then optional detail ("Online · Moving · 24 km/h") |
| KeyValue | Label above value on mobile, beside it at 1024 px and up; missing values follow the content guidelines section 8 |
| FilterBar | Search and up to three primary filters visible; the rest under "More Filters" with an active-filter count and Clear Filters |
| DataTable | Column priority (low-priority columns hide below 1024 px rather than scrolling), sticky header, row click opens a detail drawer, numeric columns right-aligned with tabular figures, timestamps never wrap |
| Forms | *Field anatomy and alignment: section 15.1.* One column under 640 px, two at 1024 px and up; labels above fields; inline validation on blur and on submit; create forms open in a drawer or a dedicated page, never permanently above a directory |
| Dialogs and drawers | `Modal`, `Drawer`, `ConfirmDialog` with focus trap and focus return (implemented); native `confirm` is retired (UI-IMP-09a) |
| Empty, loading, error | `StateNotice`, `Skeleton`, `ActionFeedback` (implemented), plus content rules |
| Pagination | Shared `Pagination` (implemented): page, range, total, first, previous, next, last, page size |
| Selectors | Native select for short fixed lists; searchable lookup for open-ended records (WC-11 standard) |
| EntityLink | The single way to link an associated entity (section 13): name or identifier as text, role-aware rendering (plain text when the role cannot open the target), origin passed as navigation state |
| BackLink | Reads the origin from navigation state ("Back to Courier Van"), falling back to the directory |
| AccessNotice and NotFound | In-page states for a route the role cannot open ("Only your account administrator can manage users.") and for an unknown route ("This page does not exist." with a link to the dashboard), replacing the silent redirects (audit D-22). The existing Company Billing notice is the model |
| ReadOnlyBadge | A persistent "View Only" badge in the header identity area and on workspace pages for the Viewer role (audit D-18). Text and icon, never colour alone. Viewers see no action buttons that the server would refuse |
| BrandLogo | Renders the reseller logo when a reseller brand applies, otherwise the SNA Technologies logo (full or compact, light or dark per surface) per section 1 |

## 6. Buttons

| Variant | Use | Style |
|---|---|---|
| Primary | The one main action in a view | Filled action blue, white text |
| Secondary | Other actions | Panel background, strong border |
| Ghost or icon | Refresh, Close, inline toggles | Transparent, visible focus ring, accessible label |
| Danger | Destructive actions | Negative soft background and negative text; filled red only inside a confirm dialog |

- **Sizes.** 40 px default height (44 px on coarse pointers, as implemented) and 32 px compact for table rows.
- **Labels.** Title Case verb and object (content guidelines section 5).
- **Placement.** Primary on the right of a group, and only one primary per group.

## 7. Tables and dashboards

**Tables**
- Row height 44 px, or 36 px in compact mode.
- Headers in `label` style.
- Hover row tint; selected row uses `--ui-selected`.
- Horizontal scroll only for data that cannot drop columns (finance and audit exports). There it has a visible scroll shadow.

**Dashboards**
- Use a top row of 3–5 metric tiles, then charts and attention lists.
- Every metric links to the list it counts.
- An attention list shows at most 5 items and a "View All" link.

## 8. Status and metric presentation

- Status always combines text, a tone colour and, where helpful, an icon. It is never conveyed by colour alone.
- Metrics show a unit, the scope ("of 7 vehicles") and freshness ("Updated 2 min ago") when the data is not live.
- Simulated data and providers always carry the Simulated tone and label.
- Charts:
  - start numeric axes at zero for counts;
  - label directly where space allows;
  - avoid more than 6 categories per chart.

## 9. Iconography

- **UI icons.** `lucide-react` (already used), with 1.75 stroke, 16 or 20 px, aligned to text baselines. One icon per concept across the product: vehicle, tracker, SIM, alert, geofence, report and billing each map to a single icon.
- **Vehicle map icons.** The 20-key original catalog (VEH-ICON-01), heading-rotated and status-coloured. Unchanged.
- **Vehicle illustrations.** The 20 original side-view illustrations (WC-06), used for vehicle cards and the Personal hero. Unchanged.
- **Decorative artwork (owner direction, 22 December 2026).** These rules apply to the artwork set:
  - **Kept:** the sign-in globe (AUTH-V02), unchanged.
  - **Redrawn in one style:**
    - the dashboard KPI illustrations (the photographic people, cars, trackers and building);
    - the sidebar truck photograph.
  - **Page-title globe:** used only where it helps orientation (the Platform and Reseller dashboards); removed from other page headers. The removal is shown to the owner before it is applied.
  - **Removing approved artwork:** nothing previously approved is removed without the replacement being presented first (Phase 4 comparison).

  The **SNA Fleet illustration style** for the redrawn set:
  - **Construction.** Original SVG, drawn for SNA Fleet. Flat, geometric, isometric-leaning forms built from the logo's faceted hexagon geometry: angled 30° and 60° planes and clean chamfered corners. No photography, no stock or icon-library artwork, no people.
  - **Palette.** Navy 900, navy 800, brand blue, the brand blue 300 tint and two neutral greys from the UI line and muted tokens. One accent per illustration, in brand blue, marking the subject (the tracker's signal, the vehicle's position or the route).
  - **Line.** No outline strokes on fills. Where a line is needed (route or signal arcs) it is 2 px at 1× in brand blue, with round caps.
  - **Subjects.** Each illustration has one clear subject:
    - vehicles: the WC-06 side-view catalog;
    - GPS tracker: a faceted device with a signal arc;
    - SIM: a chamfered card;
    - customers: a faceted building block or a hexagon cluster;
    - resellers: connected hexagon nodes;
    - health: a pulse line through a hexagon.
  - **Placement.** Illustrations sit in the right third of a metric tile, at most 72 px tall, behind no text and with no text inside them. A tile must still read with the illustration hidden: it is decorative and has an empty `alt`.
  - **Sidebar.** The truck photograph becomes a subtle navy-on-navy line drawing of the WC-06 truck silhouette with a brand-blue route line. It sits at the bottom of the sidebar at 12–16% visual weight and is hidden when the sidebar is collapsed.
  - **Themes.** One SVG per subject, coloured through CSS variables, so Light and Dark need no separate files and never look pasted in.
  - **Licensing.** All artwork is original work for this product. No licence is needed and none is used.

## 10. Light and Dark themes

- **Theme options.** Both themes are first-class; System follows the operating system. The theme moves into the account menu, with a compact toggle on mobile (audit D-20).
- **Dark theme.** Raises surfaces by lightness, not shadow. Status colours use the dark-theme tone values above.
- **Maps.** Light uses the standard OSM tiles. Dark uses the browser-recoloured OSM tiles (WC-D04, free tiles only). Satellite is never filtered.
- **Emails.** Light by default, with the `prefers-color-scheme` dark adaptation as implemented (WC-07).

## 11. Responsive breakpoints

| Name | Width | Layout |
|---|---|---|
| Mobile | under 640 px (verified down to 320 px) | Drawer navigation, single column, sticky primary action where useful, tables become card lists |
| Tablet | 640–1023 px | Drawer navigation, two columns |
| Desktop | 1024–1439 px | Persistent collapsible sidebar (240 px, 68 px collapsed) |
| Wide | 1440 px and up | Content capped at 1440 px; maps and tracking use full width |

Rules at every width:
- No horizontal page scroll at any width from 320 px up.
- Touch targets are at least 44 px on coarse pointers.

## 12. Accessibility requirements

- WCAG 2.2 AA contrast for text and UI components in both themes, including reseller brand colours (checked by `brand-contrast.js`).
- Every control has an accessible name. Every icon-only button has a label.
- Every page has one H1 and a logical heading order.
- Visible focus on every interactive element (`:focus-visible` outline, as implemented). Dialogs and drawers trap and return focus. Escape closes overlays.
- Keyboard operation for tabs (arrow keys), menus, lookups, tables (row open with Enter) and map controls.
- Status changes and action results are announced (`role="status"` or `role="alert"`).
- `prefers-reduced-motion` disables map marker gliding, camera easing and transitions (implemented).
- Text resizes to 200% without loss of content.

## 13. Entity navigation (owner requirement, 22 December 2026)

Every mention of an associated entity that has a detail view the current user may open is a link to that view. This covers vehicles, customers, resellers, drivers, GPS devices, SIM cards, subscriptions, invoices, alerts and imports.

**Targets** (the existing routes; no new data paths):

| Entity | Platform | Reseller | Business and Personal |
|---|---|---|---|
| Vehicle | `/platform/vehicles/:id/actions` | `/reseller/vehicles/:id` (`detailPaths.resellerVehicle`) | `/vehicles?vehicle=:id` |
| Customer | `/platform/customers/:id` | `/reseller/customers/:id` | Not applicable (own account: `/account`) |
| Reseller | `/platform/resellers/:id` | Not applicable | Not applicable |
| GPS device | `/platform/devices?deviceId=:id` | `/reseller/inventory?deviceId=:id` where supported | `/devices` filtered to the device |
| SIM | `/platform/connectivity` SIM detail | `/reseller/sims` SIM detail | Not shown |
| Subscription and invoice | `/platform/billing?tab=…&tenantId=…` (the most specific filter available) | Not applicable | `/billing` (Administrator only) |

**Rules:**
- **Link form.** A link uses the entity's own name or identifier as its text ("Fixture Logistics", "SNA-101"), never "Click here". It looks like a link (accent colour, underline on hover and focus).
- **Context and back navigation.** The link carries the origin as navigation state. The target page's back link then reads "Back to Courier Van" (the origin) when there is one, and falls back to the directory ("Back to Customer Directory") on a direct visit. Browser Back always works, because detail views are real routes.
- **Scope.**
  - Links are rendered only where the current role can open the target.
  - A Viewer sees the vehicle link but no administration links.
  - Tenant users never see Platform or Reseller routes.
  - Hiding a link is presentation only; the server keeps enforcing authorization and tenant isolation exactly as today.
- **Archived, deleted or unauthorized targets.**
  - An archived record opens in its archived state with a clear label.
  - A record that no longer exists, or that the user may not see, shows "This customer is not available. It may have been removed, or you may not have access." plus a back link.
  - The message never says which of the two applies, and never shows a name, ID or preview the server did not return to this user.
- **No leaks.** URLs contain only identifiers the user already received from the server. Search suggestions and hover previews follow the same rule.
- **Separators.** Adjacent links are separated by spacing and a middle dot or are laid out as a list (audit D-25).

## 14. Time presentation (owner direction, 22 December 2026)

Times are stored and exchanged in UTC (the database, APIs, audit records and financial records are unchanged). Presentation is always Pakistan time, Asia/Karachi:

| Surface | Label | Example |
|---|---|---|
| Application (every screen) | PKT | "22 Dec 2026, 2:15 PM PKT"; dates alone: "22 Dec 2026" (no label needed) |
| Column headers and filter captions | PKT | "Event Time (PKT)", "Dates use PKT" |
| Emails and exports (CSV, Excel, PDF) | PKT (GMT+5) | "22 Dec 2026, 2:15 PM PKT (GMT+5)"; export column header "Event Time (PKT, GMT+5)" |

The application currently shows three forms: "GMT+5" on 33 screens, "PKT" on 5, and "2026-12-22 · Asia/Karachi" on dashboards (audit 8.3). The shared formatter is changed once in Phase 3, so the label cannot drift again. This is a presentation change only.

## 15. Forms and Refresh (WC-15 Phase 3 consistency correction, 22 December 2026)

These patterns are defined once, in `frontend/src/components/ui-patterns.css` and `WorkspaceUi.jsx`. Pages use them; they do not restyle them. The browser consistency gate (`WC15_CONSISTENCY`) fails when a page departs from them.

### 15.1 Field anatomy and alignment

| Part | Standard |
|---|---|
| Field (`.ds-field`) | Label, then control, then hint or error, in one grid with a 6 px gap. Used by `FormField`, the connectivity and billing `Input`, `Select` and `Notes`, `SearchField`, and every hand-built label wrapper |
| Label | 13 px, weight 600, a single 20 px line, secondary text colour. One style in Light and one in Dark; no page sets its own |
| Control (`.field-control`) | Inputs, selects and date fields are exactly the control height: 40 px, or 44 px on coarse pointers. Text areas start at 80 px. Multi-selects and list boxes keep their row height. The button class `control` is never used on an input |
| Hint and error | Regular weight, muted (hint) or negative (error), below the control, linked by `aria-describedby` |
| Field row (`.ds-field-row`, used by `FilterBar`) | Fields **top-aligned**. A hint or error under one field never moves its neighbours. Buttons, button groups and checkboxes in the row start one label line down, level with the controls. Fields share the row (minimum 12 rem each) and wrap on narrow screens |
| Field grid (`.ds-field-grid`) | Create and edit forms: one column below 1024 px and two from 1024 px (the Forms rule in section 5), top-aligned. Long labels therefore never wrap beside a neighbour on tablets. Headings, notes, grouped lookups and the action row (`.ds-field-actions`) take the full width. A lone button keeps its own width |
| Lookup group (`.ds-field-group`, `.ds-lookup-row`) | A searchable lookup and its Clear button take part in rows and grids as one field; the Clear button sits level with the control |
| Labels in rows | One line from 640 px: a long label widens its field, and the field wraps as a whole. On phones fields stack and labels wrap |
| Inline field (`.ds-field-inline`) | A label beside a small control (Page Size) uses the same label style |
| Master-detail | A directory uses the full width. It splits into two columns (from 1280 px) only while a record is open |

**Root cause recorded (Platform Billing).** Three field patterns were in use: the billing and connectivity `Input` and `Select` had a regular-weight 14 px label; `FormField`, used by the Customer lookup, had a 13 px weight-500 label with a hint below; about 110 hand-built wrappers used other sizes. Billing rows aligned fields to the **bottom**, so the Customer hint lifted that field 32 px above the date fields beside it, and the different label heights offset the Transition form by 3 px. The fix is the single anatomy and top alignment above, not page margins.

### 15.2 Refresh

| Aspect | Standard |
|---|---|
| Component | `RefreshButton` (WorkspaceUi). There are no variants: the `compact` and `variant` options are removed |
| Look | Secondary button at the control height, 16 px refresh icon, visible label "Refresh". Hover is the secondary hover surface |
| Position | First item of the header action group: page header (`.ds-page-actions`), panel header (`PanelHeader`, `.ds-panel-actions`) or a declared toolbar (`.ds-toolbar`). The primary action is last. Refresh is never placed inside a filter row |
| Naming | A specific name ("Refresh Summary", "Refresh Drivers") keeps "Refresh" visible and gives the rest to assistive technology, so the button looks the same everywhere and is still named precisely |
| Loading | Disabled, `aria-busy`, spinning icon (static when reduced motion is preferred), and full legibility. It does not fade |
| Error | Reported by the page (`StateNotice` with Try Again). Refresh stays available |
| Phones (below 640 px) | Square, icon-only, same height. The label stays available to assistive technology and as the tooltip |

**Justified exceptions** (not the Refresh pattern, by design):
- "Refresh Provisioning Status" on a GPS device. A per-device provider operation, not a page reload.
- "Reload Page" in the page error boundary. Recovery from a crash.
- "Try Again" in `StateNotice`. Retry after a failed read.
- "Show Connections" (Unrecognized Device Connections). The first view of this audited data is an explicit action; once it is shown, the standard Refresh reloads it.
- The live tracking toolbar's Auto Refresh switch. A setting, not an action.

**Recorded differences that are not defects:** the Platform workspace uses its own typeface ("Inter Platform"), so the same Refresh is a few pixels wider there; the consistency gate compares Refresh per workspace. The header theme selector is a button-styled control, not a form field. The live tracking roster filters keep their compact map-panel control size.

## Revision history

| Version | Date | Change |
|---|---|---|
| 0.1 | 22 December 2026 (Phase 0) | Current tokens recorded. Proposed foundation. Brand sections pending, referencing the three concepts (A Route Monogram recommended) and the concept palette |
| 1.0 | 22 December 2026 (Phase 2) | Owner direction applied. Brand identity rewritten around the approved SNA Technologies logo and its derived assets. Brand palette derived from the logo, with measured contrast. Artwork decision and illustration style specified. Entity navigation (13) and time presentation (14) added. The concept content of 0.1 is withdrawn; its record is in `WC_15_DESIGN_AUDIT_AND_PLAN.md` section 5 and Git history |
| 1.1 | 22 December 2026 (Phase 3 consistency correction) | Section 15 added: field anatomy, field rows and grids, master-detail, and the single Refresh pattern with its exceptions. The section 5 PageHeader and Forms rows are kept and point to section 15 |
