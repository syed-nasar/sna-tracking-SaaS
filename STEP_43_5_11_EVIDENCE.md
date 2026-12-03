# Step 43.5.11 Responsive Layouts and Accessibility

## Baseline and scope

The product owner authorized focused remediation on 3 December 2026. The office checkout started clean on main at caeb308 (Complete Step 43.5.10 Global Standardization and Batch G acceptance). Step 43.5.10 and Batches A–G remain accepted. WCAG 2.2 AA is the engineering target for applicable checks. Representative browser verification does not establish conformance or certification.

Existing coverage credited includes UI-REG-01 artwork and sidebar zoom, accepted shared headers and controls, six-role navigation, native drawer focus and Escape restoration, keyboard table scrolling, map controls and marker names, auth branding, and Cycle 2 motion/zoom evidence. See [Step 43.5.10 evidence](STEP_43_5_10_EVIDENCE.md) and the [browser fixture](backend/test/step42-navigation.browser.test.js).

## Findings and corrections

| Severity | Finding | Correction |
|---|---|---|
| Major | At a 320 CSS px viewport a classic vertical scrollbar left 305 px for content, while the root forced 320 px and caused document overflow. | Removed the global width floor. Existing component boundaries continue to contain horizontally scrollable tables and maps. |
| Major | At narrow widths, the combined appearance, notification and account controls reduced the page title to a sliver. | Give the current page a full-width second row from 384 CSS px down and align the short-view sticky-header scroll offset with it. |
| Minor | Escape closed async lookup results from the input or retry action but left the lookup open from pager buttons. Required lookup fields used ARIA and custom validity without the native required attribute. | Published native required semantics and centralized Escape handling at the shared lookup boundary. Re-focus the lookup input after dismissal. |
| Minor | Invitation validation was announced but did not identify the invalid field programmatically or return focus to it. | Mark the affected input invalid, associate the live error and focus that field. Preserve token guidance, fragment handling, and submission and password rules. |
| Minor | Workspace header disclosures were individually anchored on narrow viewports, and long content could strain containment. Shared loading pulses ran under reduced motion. | Anchor narrow disclosures within the header, wrap long content, preserve focus spacing when scrolling and apply motion-safe loading pulses. |
| Minor | The asynchronous drawer close handler could move focus back to the trigger after the user had already focused the skip link. | Keep valid focus outside the drawer. Use the visible mobile or desktop navigation control when a fallback is required. |

No critical issue was confirmed within the reviewed scope. The optional cosmetic backlog stays outside this milestone.

## Historical UX reconciliation

| Reference | Recovered scope and credited evidence | Step 43.5.11 disposition |
|---|---|---|
| UX02 | Searchable customer selection. Existing allocation and audit fixtures credit option selection and exact lookup. | Applicable shared lookup Escape and required semantics corrected. Full workflow inventory and original criteria remain open. |
| UX03 | Searchable reseller selection. Existing browser audit selector and exact historical lookup credited. | Same shared correction. Historical/disallowed-result and broader workflow criteria remain open. |
| UX07 | Platform Customer Details. Existing administrative detail, lifecycle and navigation evidence credited. | Preserve existing detail/actions; no redesign assigned. Original complete lifecycle/history acceptance criteria remain unrecovered. |
| UX08 | Platform Reseller Details. Existing detail and branding evidence credited. | Preserve purpose-specific detail and branding. Original full view acceptance and history scope remain unrecovered. |
| UX09 | Reseller Customer Details. Existing same-reseller detail and lifecycle fixtures credited. | Preserve current organization-scoped flow. Full detail/activity acceptance criteria remain unrecovered. |
| UX11 | GPS history layout. Existing Platform attempts and Reseller history and paging credited. | Scroll and keyboard review applies. Original history redesign and BUG-01/02 criteria remain open. |
| UX19 | Unknown-route recovery. App wildcard uses a role-safe HomeRedirect. | Preserve route recovery. Exact message and additional intended behavior remain unrecovered. No routing change was required. |

UX10, UX17 and UX18 remain deferred in their recorded scope. No register IDs or dispositions were added or removed.

## Verification and acceptance disposition

The final isolated fixture covered Platform Administrator, branded Reseller Administrator, Business Administrator, branded Business Manager, Business Viewer and Personal Customer. It recorded 108 layout observations including both themes for the six-role matrix at 320×480, 360×640, 390×844, 768×800, 1024×680, 1280×600, 1366×641 and 1920×1080. Supplementary checks covered narrow SIM lookup, Business and Personal tracking routes, invitation recovery and branded activation. Wide tables retain internal scrolling. At 390 px a narrow topbar breadcrumb may still truncate when the badge is wide, while the page heading remains fully visible.

The fixture exercised keyboard drawer open, Tab containment, Escape and return, skip link activation, notification History focus and Escape, lookup Escape from Next Results, missing Viewer Create controls, and invitation error focus and associations. At 320 px, the branded notification panel handled an unread count over 99 and five long unbroken messages with independent vertical scrolling. Twelve shared token samples compared body and muted text, white primary-action text and focus color against their associated backgrounds. Lowest sampled text ratio was 4.71:1 and lowest sampled focus ratio was 6.45:1. These are selected token comparisons, not a full contrast audit of every component and state.

| Newly executed verification | Outcome | Duration |
|---|---|---:|
| Targeted responsive/accessibility Chrome, final build | 1 passed, 0 failed, 0 skipped | 13.91 s |
| Consolidated frontend Chrome, final build | 1 passed, 0 failed, 0 skipped | 68.74 s |
| Frontend unit tests | 23 passed, 0 failed, 0 skipped | 0.25 s |
| Native Chrome Page zoom probe on Business login, Light and Dark | 1 passed, 0 failed, 0 skipped | 13.31 s |
| Production Vite build, final | Passed | 3.33 s |
| Disposable fixture Vite build, final | Passed | 4.75 s |
| Full frontend ESLint | Passed | 25.92 s |
| Browser fixture syntax and Git diff check | Passed | — |

Native Chrome Page zoom used the prior isolated zoom fixture at 80%, 100%, 125%, 150% and 200% on the Business login. Workspace 320 px checks are reduced-CSS-viewport emulation, not native workspace zoom. The unit, lint and zoom runs preceded the final narrow-workspace CSS rule and extra browser assertions; those final changes were exercised by the final build and both Chrome runs. Intermediate target runs surfaced the root overflow and drawer focus timing and exposed fixture setup issues. Reruns were completed without suppressing assertions. Browser launch used bounded resources and a disposable D: profile. The approved impact-based testing policy was applied successfully. Targeted checks covered the changed frontend behavior and a consolidated frontend Chrome run supported milestone closure. Backend and database tests were outside the frontend impact and were not rerun. Formal closure used the existing evidence.

### Artifact locations

- Final screenshots and 108 viewport observations: D:/Excluded/CRM/sna-fleet/step-43.5.11-office-20261203-final/screenshots/
- Exact capture inventory: D:/Excluded/CRM/sna-fleet/step-43.5.11-office-20261203-final/screenshot-inventory.txt
- Final Chrome logs: D:/Excluded/CRM/sna-fleet/step-43.5.11-office-20261203-final/targeted.txt and consolidated.txt
- Native zoom images and metrics: D:/Excluded/CRM/sna-fleet/step-43.5.11-office-20261203/zoom/

I inspected representative desktop and phone captures, including a branded notification disclosure, viewer controls, tracking and activation. The fixture does not represent every route, live GPS data, screen-reader output on physical devices or a complete WCAG audit. Browser-tab favicon appearance and consolidated owner visual and usability acceptance were carried forward to Step 43.5.12. On 3 December 2026 the product owner accepted the implemented and verified scope and authorized formal closure. **Step 43.5.11 is Closed — Accepted.** Physical-device and screen-reader coverage, live GPS behavior, full accessibility auditing and the minor breadcrumb truncation remain documented limitations. The evidence supports scoped acceptance without a comprehensive WCAG 2.2 AA conformance or certification claim. Step 43.5.12 subsequently closed with product-owner acceptance. See [consolidated acceptance evidence](STEP_43_5_12_EVIDENCE.md).
