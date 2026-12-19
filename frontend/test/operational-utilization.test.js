import assert from "node:assert/strict";
import test from "node:test";
import { floorPercent, reasonSummary, utilizationHeadline } from "../src/components/operational-utilization.js";

const base = { eligible: 10, utilized: 6, nonUtilized: 2, insufficient: 2 };

test("withheld utilization never shows a percentage and coverage never rounds up to the threshold", () => {
  const withheld = utilizationHeadline({ ...base, coveragePercent: 79.96, utilizationPercent: null, status: "insufficient_coverage" });
  assert.equal(withheld.value, null);
  assert.equal(withheld.label, "Utilization withheld");
  assert.match(withheld.detail, /79\.9%.*below the 80% minimum/);
  assert.equal(floorPercent(79.96), "79.9%");
});

test("observed and complete coverage label the KPI differently", () => {
  const observed = utilizationHeadline({ ...base, coveragePercent: 80, utilizationPercent: 75, status: "observed" });
  assert.deepEqual([observed.label, observed.value], ["Observed utilization", "75%"]);
  assert.match(observed.detail, /80%/);
  const complete = utilizationHeadline({ ...base, coveragePercent: 100, utilizationPercent: 100 / 3, status: "complete" });
  assert.deepEqual([complete.label, complete.value], ["Verified utilization", "33.3%"]);
  assert.equal(utilizationHeadline({ eligible: 0, status: "no_eligible_days" }).value, null);
  assert.match(utilizationHeadline({ eligible: 4, status: "no_observed_days" }).detail, /None of the 4/);
});

test("insufficient observation reasons are disclosed with counts", () => {
  assert.deepEqual(reasonSummary({ unverified_cadence: 3, observation_gap: 0, telemetry_unavailable: 1 }),
    ["Telemetry unavailable: 1", "Reporting cadence not verified: 3"]);
});
