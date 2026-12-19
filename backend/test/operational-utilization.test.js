const { test } = require("node:test");
const assert = require("node:assert/strict");
const { checkFilters, karachiDays, evaluate, summarize } = require("../src/services/operational-utilization");

const H = 3600000, M = 60000, DAY = 24 * H;
const day1 = Date.parse("2026-12-14T19:00:00Z"); // 2026-12-15 00:00 Asia/Karachi
const fixes = (from, to, step = M) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
const cadence = new Map([["10", { maxIntervalMs: 2 * M, effectiveFrom: day1 - DAY }]]);
const window = (extra = {}) => ({ vehicleId: "1", inventoryId: "10", from: day1, to: day1 + 3 * DAY, archivedAt: null,
  fixTimes: fixes(day1, day1 + 3 * DAY), unverifiedTrips: [], requested: true, ...extra });
const trip = (start, minutes = 30) => ({ vehicleId: "1", start: new Date(start).toISOString(), end: new Date(start + minutes * M).toISOString() });
const run = (input = {}) => evaluate({ vehicleIds: ["1"], windows: [window()], trips: [], cadence,
  from: day1, to: day1 + 3 * DAY, now: day1 + 10 * DAY, ...input });

test("whole-day Karachi filters only", () => {
  assert.deepEqual(karachiDays(day1, day1 + 2 * DAY).map(d => d.day), ["2026-12-15", "2026-12-16"]);
  const ok = { timezone: "Asia/Karachi", from: day1, to: day1 + DAY, category: "all" };
  checkFilters(ok);
  for (const bad of [{ timezone: "UTC" }, { from: day1 + H }, { to: day1 + DAY - M }, { category: "business" }]) {
    assert.throws(() => checkFilters({ ...ok, ...bad }), { status: 400 });
  }
});

test("verified trips mark utilized days and continuous observation without trips marks non-use", () => {
  const rows = run({ trips: [trip(day1 + 10 * H)] });
  assert.deepEqual(rows.map(r => [r.day, r.status, r.reason]), [
    ["2026-12-15", "utilized", null], ["2026-12-16", "not_utilized", null], ["2026-12-17", "not_utilized", null]]);
  // A trip crossing midnight is movement on both days.
  assert.deepEqual(run({ trips: [trip(day1 + DAY - 10 * M, 20)] }).map(r => r.status), ["utilized", "utilized", "not_utilized"]);
});

test("missing or unverified cadence, gaps and isolated fixes never prove observation", () => {
  assert.ok(run({ cadence: new Map() }).every(r => r.status === "insufficient" && r.reason === "unverified_cadence"));
  const late = new Map([["10", { maxIntervalMs: 2 * M, effectiveFrom: day1 + DAY + 1 }]]);
  assert.deepEqual(run({ cadence: late }).map(r => r.reason), ["unverified_cadence", "unverified_cadence", null]);
  const gap = fixes(day1, day1 + 3 * DAY).filter(t => t < day1 + DAY + 5 * H || t > day1 + DAY + 5 * H + 3 * M);
  assert.deepEqual(run({ windows: [window({ fixTimes: gap })] }).map(r => r.reason), [null, "observation_gap", null]);
  assert.ok(run({ windows: [window({ fixTimes: [day1 + 12 * H] })] }).every(r => r.reason === "observation_gap"));
  // Requested telemetry with no fixes is unobserved, not non-use.
  assert.ok(run({ windows: [window({ fixTimes: [] })] }).every(r => r.status === "insufficient"));
  assert.ok(run({ windows: [window({ requested: false })] }).every(r => r.reason === "telemetry_unavailable"));
});

test("an unverified provider trip keeps a day without verified movement insufficient", () => {
  const unverifiedTrips = [{ start: day1 + 2 * H, end: day1 + 3 * H }];
  assert.deepEqual(run({ windows: [window({ unverifiedTrips })] }).map(r => r.reason), ["unverified_trip", null, null]);
  const withTrip = run({ windows: [window({ unverifiedTrips })], trips: [trip(day1 + 5 * H)] });
  assert.equal(withTrip[0].status, "utilized");
  const unknown = run({ windows: [window({ unverifiedTrips: [{ start: -Infinity, end: Infinity }] })] });
  assert.ok(unknown.every(r => r.reason === "unverified_trip"));
});

test("eligibility follows installation, archival and elapsed time", () => {
  const installedLate = run({ windows: [window({ from: day1 + DAY + 12 * H, fixTimes: fixes(day1 + DAY + 12 * H, day1 + 3 * DAY) })] });
  assert.deepEqual(installedLate.map(r => [r.day, r.eligibleSeconds, r.partialEligibility]),
    [["2026-12-16", 12 * 3600, true], ["2026-12-17", 24 * 3600, false]]);
  const archived = run({ windows: [window({ archivedAt: day1 + DAY + 6 * H })] });
  assert.deepEqual(archived.map(r => [r.day, r.eligibleSeconds]), [["2026-12-15", 86400], ["2026-12-16", 6 * 3600]]);
  // In-progress day: only elapsed time is eligible and observation must reach the current time.
  const now = day1 + 2 * DAY + 8 * H;
  const live = run({ now, windows: [window({ fixTimes: fixes(day1, now) })] });
  assert.deepEqual(live.at(-1), { vehicleId: "1", day: "2026-12-17", eligibleSeconds: 8 * 3600, inProgress: true,
    partialEligibility: false, status: "not_utilized", reason: null, verifiedMovement: false });
  const stale = run({ now, windows: [window({ fixTimes: fixes(day1, now - 30 * M) })] });
  assert.equal(stale.at(-1).reason, "observation_gap");
  // Days without any eligible interval are not vehicle-days.
  assert.equal(run({ windows: [] }).length, 0);
});

test("a replaced device needs its own cadence evidence for its part of the day", () => {
  const split = day1 + 12 * H;
  const windows = [window({ to: split, fixTimes: fixes(day1, split) }),
    window({ inventoryId: "11", from: split + 1, fixTimes: fixes(split + 1, day1 + 3 * DAY) })];
  assert.deepEqual(run({ windows }).map(r => r.reason), ["unverified_cadence", "unverified_cadence", "unverified_cadence"]);
  const both = new Map([...cadence, ["11", { maxIntervalMs: 2 * M, effectiveFrom: day1 - DAY }]]);
  assert.deepEqual(run({ windows, cadence: both }).map(r => r.status), ["not_utilized", "not_utilized", "not_utilized"]);
});

test("fleet summary applies the approved 80% coverage gate and keeps counts", () => {
  const rows = status => status.map(s => ({ status: s, reason: s === "insufficient" ? "observation_gap" : null, verifiedMovement: s === "utilized" }));
  const observed = summarize(rows(["utilized", "utilized", "utilized", "not_utilized", "insufficient"]));
  assert.deepEqual([observed.coveragePercent, observed.utilizationPercent, observed.status], [80, 75, "observed"]);
  const withheld = summarize(rows(["utilized", "utilized", "not_utilized", "insufficient", "insufficient"]));
  assert.deepEqual([withheld.utilizationPercent, withheld.status, withheld.utilized, withheld.insufficient],
    [null, "insufficient_coverage", 2, 2]);
  assert.equal(withheld.reasons.observation_gap, 2);
  const moved = summarize([{ status: "insufficient", reason: "observation_gap", verifiedMovement: true }]);
  assert.deepEqual([moved.insufficientWithMovement, moved.utilized, moved.utilizationPercent], [1, 0, null]);
});
