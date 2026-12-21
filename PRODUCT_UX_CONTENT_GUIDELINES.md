# SNA Fleet Product UX Content Guidelines

Status: version 0.1 (WC-15 Phase 0, 22 December 2026). Rules marked **(owner decision)** wait for the owner's choice; everything else applies to all new and changed screens now. Companion document: `PRODUCT_DESIGN_SYSTEM.md`.

These rules build on the earlier standards and keep them:
- Batch E global standardization (`STEP_43_5_10_EVIDENCE.md`);
- the WC-11 inventory (`UI_STANDARDIZATION_INVENTORY.md`);
- the timezone decision WC-D01.

## 1. Voice

- Plain, specific and calm. Write for an operations person who is busy, not for a developer.
- Say what something is or what will happen. Avoid marketing claims inside the product.
- Never invent telemetry, statistics, status values or business claims. If a value is not known, say so (section 8).
- Use "you" for the signed-in user. Name the organization ("Fixture Logistics"), not "the tenant".

## 2. Page titles and subtitles

| Element | Rule | Example |
|---|---|---|
| Page title (H1) | A noun phrase naming the place, 1–3 words, Title Case. A record page uses the record's own name. | "Resellers", "System Health", "Courier Van 07" (not "Vehicle Workspace") |
| Subtitle | Optional. One sentence of at most 12 words that adds something the title does not say. No subtitle is better than a restatement. | "Service probes for the platform and its workers." |
| Record context | Key identifiers under the title as metadata, not prose | "KHI-0707 · Toyota Hiace · Fixture Logistics" |
| Top bar | A breadcrumb trail; on desktop the last crumb does not repeat the H1 | "Platform › Vehicles" |

## 3. Headings and sections

- Hierarchy: H1 page, H2 section or card, H3 sub-group. Never skip a level for visual size; use the type tokens instead.
- Section headings are 1–4 words, Title Case, nouns: "Vehicle Details", "Installation History".
- A card does not need a description when its heading and content are clear. When a description is needed, keep it to one sentence.
- Do not use a heading for a single value; use a key and value pair.

## 4. Labels, values and help text

- Field labels are Sentence case nouns without a colon ("Contact email", "Administrator name").
- Required fields are marked consistently by the form component, not in the label text.
- Help text explains a constraint or consequence in one sentence ("Used in your sign-in address. Letters, numbers and hyphens."). Do not repeat the label.
- Units go with the value, separated by a space: "24 km/h", "13.1 V", "-97 dBm", "9 m". Percentages have no space: "85.7%".
- Identifiers (IMEI, SIM ICCID, registration) are shown in a tabular or monospaced style and can be copied. Sensitive identifiers stay masked where they are masked today ("••••4821").

## 5. Buttons and actions

- Title Case verbs with an object: "Add Vehicle", "Register Device", "Replace Device", "Save Identifier". Avoid bare "Submit", "OK", "Yes".
- One primary action per view, the thing most users came to do. Refresh, Export and Filters are secondary or icon actions, never primary.
- Destructive actions use the danger style and name the object: "Archive Vehicle", "Remove Photo", "Revoke Domain".
- A link to a place uses the place's name: "Open Workspace", "View Invoice". Use one term per destination across the product (not "Vehicle Details" and "Open Workspace" for the same page).
- Show/hide toggles are Title Case: "Show Details", "Hide Details".

## 6. Status terminology

Use these terms exactly, in Title Case, with the semantic tone shown.

| Domain | Terms (tone) |
|---|---|
| Connectivity | Online (positive), Offline (negative), Unknown (neutral) |
| Motion | Moving (positive), Idle (caution), Stopped (info), No Recent Position (neutral) |
| Account and service | Active (positive), Suspended (caution), Cancelled (neutral), Expired (negative), Pending (info), Past Due (negative), Trialing (info) |
| Device lifecycle | Available, Reserved, Installed, Faulty, Retired |
| Health | Healthy (positive), Degraded (caution), Unavailable (negative), Not Configured (neutral), Disabled (neutral) |
| Simulation | Simulated (special tone, always visible on simulated providers, commands and email) |

- Show one combined status line, not a stack of chips. For example, "Online · Moving · 24 km/h" with one leading indicator.
- A status chip is never the only way a state is conveyed. Text always accompanies colour.

## 7. Dates, times and numbers

- Storage and APIs stay UTC (WC-D01). Display uses Asia/Karachi.
- **(Owner decision; recommended)** Interface label "PKT" for both timestamps and dates; "PKT (GMT+5)" only in emails and exports that may be read outside Pakistan. Today TZ-01 shows "GMT+5" on timestamps and WC-05 shows "PKT" on dates.
- Timestamp: "21 Dec 2026, 17:10 PKT". Date: "21 Dec 2026". Never let the zone label wrap onto its own line.
- Recent events may use relative time with the absolute time on hover or in a title: "5 min ago".
- Durations: "1 h 25 min", "3 days". Distances: "6.9 km". Speeds: "24 km/h".
- Counts use the shared `formatCount` singular and plural rules: "1 vehicle", "16 vehicles".
- Money uses the currency code and grouped digits: "PKR 12,500".

## 8. Missing, unavailable and not applicable values

| Situation | Show | Do not show |
|---|---|---|
| The value does not apply to this record | "—" (with an accessible label "Not applicable") | "Unavailable", "Unknown" |
| The value exists but has not been reported yet | "Not reported" | A blank cell or "0" |
| Loading it failed | "Couldn't load" plus Retry at section level | "Unavailable" in every cell |
| The provider does not support it | "Not supported by this tracker" | "Unknown" |
| A truly unknown state reported as unknown | "Unknown" | A guess |

Never show raw internal identifiers or codes as primary text ("platform:1", "payment_overdue"). Translate them into a label, and keep the raw value in a details view for support use.

## 9. Messages

| Type | Pattern | Example |
|---|---|---|
| Error (field) | What is wrong and how to fix it | "Enter a registration number of 3 to 15 characters." |
| Error (action) | What failed, why if known, what to do | "The tracker was not moved. It is already installed on KHI-0707. Remove it there first." |
| Empty | What would be here and the next step | "No resellers yet. Add Reseller to invite your first partner." |
| Empty (filtered) | Say the filter caused it | "No vehicles match these filters. Clear Filters" |
| Success | Past tense, specific, brief | "Reseller added. An invitation was prepared for Ayesha Khan." |
| Loading | Name what is loading, only when it takes over 1 s | "Loading vehicles…" |

## 10. Confirmations and warnings

- Confirm only irreversible, destructive or costly actions. Use the themed `ConfirmDialog` (UI-IMP-09a), never the browser's native dialog.
- The title asks the specific question: "Archive Courier Van 07?"
- The body states the consequence in one or two sentences: "It will stop appearing in tracking and reports. Billing continues until the subscription is cancelled."
- Buttons name the action: "Archive Vehicle" and "Cancel", not "Yes" and "No".
- Simulated actions say so in the dialog: "This is a simulated command. No signal is sent to the vehicle."

## 11. Technical information

- Lead with the meaning, then the detail. A health card shows "Healthy · checked 2 min ago". Response times, versions and uptime go in an expandable details area.
- Diagnostics (HEX, ASCII, decoded packets) stay available behind tabs or "Show Technical Details". Do not remove information to make a screen calmer.
- Explanations of how the system works ("Markers glide between recorded fixes") belong in help or a tooltip, not in permanent page text.

## 12. Role-specific content and navigation

- Personal customers see "My" language ("My Vehicles", "My Trips") and no fleet or operator vocabulary ("fleet", "roster", "provisioning").
- Business navigation uses "Fleet" and "Company". Platform and Reseller navigation uses "Customers", "Inventory" and "Resellers".
- Viewers see a visible "View Only" indicator in the header. Actions they cannot perform are not shown, rather than shown and refused.
- Operators acting for a customer always see who they are acting for and that the action is recorded under their own name.
- "Tenant" is an internal term and never appears in the interface.
