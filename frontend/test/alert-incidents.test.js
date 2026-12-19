import assert from "node:assert/strict";
import test from "node:test";
import { incidentState, incidentTypes } from "../src/components/alert-incidents.js";
import { orderByNeedsAttention } from "../src/pages/vehicle-attention.js";

test("confirmed incidents lead in server order; recorded alerts order the rest and act as the fallback", () => {
  const install = "2026-12-19T08:00:00Z";
  const vehicles = [1, 2, 3, 4, 5].map(id => ({ id, traccarDeviceId: id, gpsInstalledAt: install }));
  const now = Date.parse("2026-12-19T11:00:00Z");
  const events = [
    { vehicle_id: 1, severity: "critical", occurred_at: "2026-12-19T09:00:00Z" },
    { vehicle_id: 2, severity: "warning", occurred_at: "2026-12-19T10:00:00Z" },
  ];
  const incidents = [{ vehicleId: "4", severity: "critical" }, { vehicleId: "2", severity: "warning" }];
  assert.deepEqual(orderByNeedsAttention(vehicles, incidents, events, now).map(({ id }) => id), [4, 2, 1, 3, 5]);
  // Incidents unavailable: recorded-alert ordering alone.
  assert.deepEqual(orderByNeedsAttention(vehicles, null, events, now).map(({ id }) => id), [1, 2, 3, 4, 5]);
  // Recorded alerts too numerous to order: incidents first, the rest keep their order.
  assert.deepEqual(orderByNeedsAttention(vehicles, incidents, null, now).map(({ id }) => id), [4, 2, 1, 3, 5]);
  assert.deepEqual(vehicles.map(({ id }) => id), [1, 2, 3, 4, 5]);
});

test("incident state text distinguishes confirmed, acknowledged, uncertain and resolved conditions", () => {
  assert.equal(incidentState({ status: "active", condition: "confirmed" }), "Confirmed active");
  assert.equal(incidentState({ status: "acknowledged", condition: "confirmed" }), "Confirmed active · acknowledged");
  assert.equal(incidentState({ status: "acknowledged", condition: "uncertain", uncertainReason: "stale_evidence" }),
    "Current condition uncertain: No fresh GPS fix confirms this condition");
  assert.equal(incidentState({ status: "resolved", resolution: "cleared", condition: null }), "Cleared by later telemetry");
  assert.equal(incidentTypes({ types: ["overspeed", "entry"] }), "Overspeed, Inside prohibited geofence");
});
