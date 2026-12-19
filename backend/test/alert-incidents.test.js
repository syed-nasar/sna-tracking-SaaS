const assert = require("node:assert/strict");
const { test } = require("node:test");
const { FRESH_FIX_MS, freshFix, evidenceWindowMs, currentCondition, compareIncidents, attention } = require("../src/services/alert-incidents");

const now = Date.parse("2026-12-19T10:00:00Z");
const ago = seconds => new Date(now - seconds * 1000);

test("fresh evidence uses the Live Tracking two-minute receipt window", () => {
  assert.equal(FRESH_FIX_MS, 120000);
  assert.equal(freshFix({ fix: now - 120000, received: now }), true);
  assert.equal(freshFix({ fix: now - 120001, received: now }), false);
  assert.equal(freshFix({ fix: null, received: now }), false);
  assert.equal(freshFix({ fix: now, received: Number.NaN }), false);
});

test("open conditions are confirmed only with a current installation, rule and fresh evidence", () => {
  const row = { type: "overspeed", installation_current: true, rule_current: true, freshness_at: ago(30) };
  assert.deepEqual(currentCondition(row, now, ago(5)), { condition: "confirmed", reason: null });
  assert.deepEqual(currentCondition({ ...row, freshness_at: ago(121) }, now, ago(5)), { condition: "uncertain", reason: "stale_evidence" });
  assert.deepEqual(currentCondition({ ...row, freshness_at: null }, now, ago(5)).reason, "stale_evidence");
  assert.deepEqual(currentCondition({ ...row, rule_current: false }, now, ago(5)).reason, "rule_changed");
  // Installation changes take precedence over every other reason.
  assert.deepEqual(currentCondition({ ...row, installation_current: null, rule_current: false }, now, ago(5)).reason, "installation_changed");
  for (const type of ["entry", "exit"]) assert.equal(currentCondition({ ...row, type, freshness_at: ago(200) }, now, ago(5)).reason, "stale_evidence");
  // Offline needs no fix, but it is only confirmed while the alert worker is processing.
  const offline = { ...row, type: "offline", freshness_at: ago(3600) };
  assert.equal(currentCondition(offline, now, ago(60)).condition, "confirmed");
  assert.equal(currentCondition(offline, now, ago(121)).reason, "monitoring_unavailable");
  assert.equal(currentCondition(offline, now, null).reason, "monitoring_unavailable");
});

test("verified tracker cadence extends position evidence only when effective at the evidence time", () => {
  const row = { type: "overspeed", installation_current: true, rule_current: true, freshness_at: ago(400),
    cadence_seconds: 300, cadence_effective_from: ago(86400) };
  // 300 s verified maximum interval plus the 120 s transport allowance.
  assert.equal(evidenceWindowMs(row, now - 400000), 420000);
  assert.equal(currentCondition(row, now, ago(5)).condition, "confirmed");
  assert.equal(currentCondition({ ...row, freshness_at: ago(421) }, now, ago(5)).reason, "stale_evidence");
  // Unverified cadence, cadence recorded after the evidence, and fast cadences keep the two-minute window.
  assert.equal(currentCondition({ ...row, cadence_seconds: null, cadence_effective_from: null }, now, ago(5)).reason, "stale_evidence");
  assert.equal(currentCondition({ ...row, cadence_effective_from: ago(60) }, now, ago(5)).reason, "stale_evidence");
  assert.equal(evidenceWindowMs({ cadence_seconds: 10, cadence_effective_from: ago(86400) }, now), 130000);
  assert.equal(evidenceWindowMs({ cadence_seconds: "abc", cadence_effective_from: ago(86400) }, now), FRESH_FIX_MS);
  // Offline confirmation is independent of position cadence.
  assert.equal(currentCondition({ ...row, type: "offline" }, now, ago(200)).reason, "monitoring_unavailable");
});

test("incidents order confirmed first, then severity, then longest running, then id", () => {
  const rows = [
    { id: "9", vehicleId: "1", severity: "critical", condition: "uncertain", openedAt: ago(900), type: "overspeed" },
    { id: "4", vehicleId: "2", severity: "warning", condition: "confirmed", openedAt: ago(900), type: "offline" },
    { id: "5", vehicleId: "3", severity: "critical", condition: "confirmed", openedAt: ago(60), type: "overspeed" },
    { id: "3", vehicleId: "4", severity: "critical", condition: "confirmed", openedAt: ago(60), type: "entry" },
    { id: "2", vehicleId: "3", severity: "info", condition: "confirmed", openedAt: ago(3000), type: "exit" },
    { id: "1", vehicleId: "5", severity: "critical", condition: "confirmed", openedAt: ago(300), type: "overspeed" },
  ];
  assert.deepEqual([...rows].sort(compareIncidents).map(row => row.id), ["1", "3", "5", "4", "2", "9"]);
  assert.deepEqual([...rows].reverse().sort(compareIncidents).map(row => row.id), ["1", "3", "5", "4", "2", "9"]);
  // Attention keeps each vehicle's most severe confirmed incident; uncertain conditions are excluded.
  assert.deepEqual(attention(rows).map(row => [row.vehicleId, row.severity, row.count, row.types]), [
    ["5", "critical", 1, ["overspeed"]], ["4", "critical", 1, ["entry"]],
    ["3", "critical", 2, ["overspeed", "exit"]], ["2", "warning", 1, ["offline"]],
  ]);
});
