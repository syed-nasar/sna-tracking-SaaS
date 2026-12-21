# SNA Fleet Product Design System

Status: version 0.1 (WC-15 Phase 0, 22 December 2026). Sections marked **(pending brand direction)** are filled in after the owner chooses a direction in `WC_15_DESIGN_AUDIT_AND_PLAN.md` section 7.

This document records:
- the current tokens, as implemented in `frontend/src/index.css`;
- the proposed foundation for WC-15 Phases 2 to 4.

Companion document: `PRODUCT_UX_CONTENT_GUIDELINES.md`.

## 1. Brand identity and logo usage (pending brand direction)

- **Current production mark.** The stock `Truck` icon (`components/BrandMark.jsx`). It is not a designed identity and is replaced once a direction is approved.
- **Concepts.** Three directions are in `design/brand-concepts/brand-concepts.html`; Direction A, Route Monogram, is recommended.
- **Required set for the approved direction:**
  - primary horizontal logo, in Light and Dark versions;
  - compact lock-up;
  - standalone symbol;
  - favicon (16, 32, 48 px and SVG);
  - Apple touch icon (180 px);
  - Android and PWA icons (192 and 512 px, maskable);
  - monochrome versions.
- **Usage rules for the approved logo:**
  - clear space equal to the symbol's stroke width times three;
  - minimum symbol size 16 px, minimum horizontal logo width 96 px;
  - never recolour outside the approved palette;
  - never place on busy imagery without a solid backing;
  - no added effects or shadows.
- **Wordmark.** Inter, the bundled typeface (SIL Open Font License), outlined to paths for the final assets.
- **Reseller white label.** A reseller's logo and colours replace the SNA mark in branded contexts exactly as today (`brand-contrast.js` keeps the contrast checks). "Powered by SNA Fleet" placement is to be confirmed with the owner.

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

### 2.2 Brand palette (pending brand direction)

The concepts use:
- Navy 950 #071426 and Navy 900 #0B1F3A (shell, dark surfaces);
- SNA Blue 600 #1F5FD1 (action);
- Blue 400 #4F8CF0;
- Signal Teal 500 #12A39A and Teal 300 #5FD4C8 (brand accent, not used for status);
- Live Amber 400 #F4B740 (live position and highlights).

Rules for Phase 2:
- **Actions.** One action colour (blue) for all primary buttons in both themes. Teal stays a brand accent only.
- **Shell.** The sidebar uses the navy family, and the active navigation item uses the action blue.
- **Charts.** Charts take the categorical palette defined in Phase 2. Status charts use the semantic tones.
- **Contrast.** Every text and background pair meets WCAG 2.2 AA: 4.5:1 for body text, 3:1 for large text and UI components.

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
| PageHeader | H1 title, optional subtitle (at most 12 words), optional record metadata line, one primary action, secondary actions in a group, Refresh as an icon button with an accessible label and the last-updated time |
| MetricTile | Label, value, unit, optional delta or context line; whole tile is a link when it leads to a filtered list. No decorative photograph inside a metric (see the artwork decision) |
| StatusIndicator | Single line: tone dot or icon, then text, then optional detail ("Online · Moving · 24 km/h") |
| KeyValue | Label above value on mobile, beside it at 1024 px and up; missing values follow the content guidelines section 8 |
| FilterBar | Search and up to three primary filters visible; the rest under "More Filters" with an active-filter count and Clear Filters |
| DataTable | Column priority (low-priority columns hide below 1024 px rather than scrolling), sticky header, row click opens a detail drawer, numeric columns right-aligned with tabular figures, timestamps never wrap |
| Forms | One column under 640 px, two at 1024 px and up; labels above fields; inline validation on blur and on submit; create forms open in a drawer or a dedicated page, never permanently above a directory |
| Dialogs and drawers | `Modal`, `Drawer`, `ConfirmDialog` with focus trap and focus return (implemented); native `confirm` is retired (UI-IMP-09a) |
| Empty, loading, error | `StateNotice`, `Skeleton`, `ActionFeedback` (implemented), plus content rules |
| Pagination | Shared `Pagination` (implemented): page, range, total, first, previous, next, last, page size |
| Selectors | Native select for short fixed lists; searchable lookup for open-ended records (WC-11 standard) |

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
- **Decorative artwork.** Retain, restyle or retire, depending on the owner decision (audit section 7). Whatever stays uses one consistent original style.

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
