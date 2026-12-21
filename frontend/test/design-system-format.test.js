import assert from "node:assert/strict";
import { auditActionLabel } from "../src/pages/platform/audit-action-label.js";
import { test } from "node:test";
import { formatCount, formatElapsedMinutes, formatTimestamp, kpiLabel, paginationDetails, statusPresentation } from "../src/components/design-system-format.js";

test("maps operational labels without leaking unknown enum keys", () => {
  assert.deepEqual(statusPresentation("provisioning", "legacy"), { label: "Unverified Legacy Mapping", tone: "neutral" });
  assert.deepEqual(statusPresentation("connectivity", "offline"), { label: "Offline", tone: "negative" });
  assert.equal(statusPresentation("lifecycle", "offline").label, "Unknown");
  assert.equal(statusPresentation("__proto__", "constructor").label, "Unknown");
  assert.equal(kpiLabel("gps", "ready_available"), "Ready and Available GPS Devices");
  assert.equal(kpiLabel("vehicles", "total"), "Total Vehicles");
});

test("distinguishes invoice, subscription, and connectivity states", () => {
  assert.deepEqual(statusPresentation("invoice", "void"), { label: "Voided", tone: "neutral" });
  assert.deepEqual(statusPresentation("invoice", "paid"), { label: "Paid", tone: "positive" });
  assert.deepEqual(statusPresentation("subscription", "past_due"), { label: "Past Due", tone: "caution" });
  assert.deepEqual(statusPresentation("connectivity", "unavailable"), { label: "Unavailable", tone: "neutral" });
  assert.equal(statusPresentation("subscription", "void").label, "Unknown");
});

test("keeps rule state and alert severity distinct from connectivity and lifecycle", () => {
  assert.deepEqual(statusPresentation("alertSeverity", "critical"), { label: "Critical", tone: "negative" });
  assert.deepEqual(statusPresentation("alertSeverity", "warning"), { label: "Warning", tone: "caution" });
  assert.deepEqual(statusPresentation("rule", "disabled"), { label: "Disabled", tone: "neutral" });
  assert.equal(statusPresentation("connectivity", "critical").label, "Unknown");
});

test("formats counts including irregular plurals", () => {
  assert.deepEqual([0, 1, 2, 5].map(count => formatCount(count, "Run", "Runs", "en-US")),
    ["0 Runs", "1 Run", "2 Runs", "5 Runs"]);
  assert.equal(formatCount(2, "Company", "Companies", "en-US"), "2 Companies");
});

test("formats elapsed minutes in compact readable duration units", () => {
  assert.equal(formatElapsedMinutes(0), "0 min");
  assert.equal(formatElapsedMinutes(5), "5 min");
  assert.equal(formatElapsedMinutes(65), "1h 5m");
  assert.equal(formatElapsedMinutes(180), "3h");
  assert.equal(formatElapsedMinutes(1440), "1d");
  assert.equal(formatElapsedMinutes(24937), "17d 7h 37m");
  assert.equal(formatElapsedMinutes(-1), "Unavailable");
  assert.equal(formatElapsedMinutes(1.5), "Unavailable");
});

test("formats instants in explicit timezones across daylight-saving transitions", () => {
  const options = { locale: "en-US", timeZone: "America/New_York" };
  assert.match(formatTimestamp("2026-11-01T05:30:00Z", options), /1:30.*EDT/);
  assert.match(formatTimestamp("2026-11-01T06:30:00Z", options), /1:30.*EST/);
  assert.match(formatTimestamp("2026-11-01T06:30:00Z", { locale: "en-US" }), /11:30.*PKT$/);
  assert.equal(formatTimestamp("2026-11-01"), "Unavailable");
  assert.equal(formatTimestamp(null), "Unavailable");
});

test("handles counted, empty and bounded offset pages without inventing totals", () => {
  assert.deepEqual(paginationDetails({ offset: 30, limit: 10, total: 31 }), {
    counted: true, page: 4, pages: 4, start: 31, end: 31, canPrevious: true, canNext: false,
  });
  assert.equal(paginationDetails({ limit: 25, total: 0 }).start, null);
  assert.deepEqual(paginationDetails({ offset: 10, limit: 10, hasMore: true }), {
    counted: false, page: 2, pages: null, start: null, end: null, canPrevious: true, canNext: true,
  });
});
test("audit labels preserve context, known acronyms and readable unknown actions",()=>{
  assert.equal(auditActionLabel("tenant.suspended"),"Customer Suspended");
  assert.equal(auditActionLabel("created","connectivity_operator"),"Mobile Operator Created");
  assert.equal(auditActionLabel("replaced","sim"),"SIM Replaced");
  assert.equal(auditActionLabel("replaced","gps_device"),"GPS Installation Replaced");
  assert.equal(auditActionLabel("price_published","plan"),"Plan Version Published");
  assert.equal(auditActionLabel("provider_mapping_linked","gps_device"),"Provider Mapping Linked");
  assert.equal(auditActionLabel("network.api_resumed"),"Network API Resumed");
  assert.equal(auditActionLabel("<script>"),"Unrecognized Action");
});

test("WC-15 uptime reads as a duration and a missing value is Not reported", async () => {
  const { formatUptime } = await import("../src/components/design-system-format.js");
  assert.equal(formatUptime(30), "Up less than a minute");
  assert.equal(formatUptime(25 * 60), "Up 25 min");
  assert.equal(formatUptime(4 * 3600 + 10 * 60), "Up 4 h 10 min");
  assert.equal(formatUptime(3 * 86400 + 4 * 3600 + 59), "Up 3 days 4 h");
  assert.equal(formatUptime(86400), "Up 1 day");
  for (const value of [undefined, null, -1, NaN, "12"]) assert.equal(formatUptime(value), "Not reported");
});
