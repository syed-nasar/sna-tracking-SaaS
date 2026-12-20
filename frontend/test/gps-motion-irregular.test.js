import assert from "node:assert/strict";
import test from "node:test";
import { appendTrail, canBridge, freshPosition, FRESH_FIX } from "../src/pages/live-tracking-data.js";

// C11 / GPS-MOTION-01: the marker glides (and the trail extends) only between two real, valid, fresh and
// physically plausible fixes. These cases model irregular reporting from real trackers: bursts, long
// silences, duplicates, late (out-of-order) packets, GPS jitter, teleports, clock skew and invalid fixes.
const now = Date.parse("2026-12-20T10:00:00Z");
const at = (seconds, latitude = 24.86, longitude = 67.01, extra = {}) =>
  ({ valid: true, latitude, longitude, fixTime: new Date(now + seconds * 1000).toISOString(), ...extra });
const north = meters => 24.86 + meters / 111_195; // metres to degrees of latitude near Karachi

test("late (out-of-order) and duplicate packets never move the marker backwards", () => {
  const earlier = at(-20), later = at(-10, north(50));
  assert.equal(canBridge(later, earlier), false);
  assert.equal(canBridge(later, { ...later }), false);
  const trail = appendTrail([earlier], later, now);
  assert.deepEqual(appendTrail(trail, earlier, now), trail);
  assert.deepEqual(appendTrail(trail, { ...later }, now), trail);
});

test("bursty and sparse cadences bridge only while the movement is plausible", () => {
  // One-second bursts at 40 km/h.
  let trail = [];
  for (let second = -10; second <= 0; second++) trail = appendTrail(trail, at(second, north((second + 10) * 11.1)), now);
  assert.equal(trail.length, 11);
  // A 60-second silence at 60 km/h (1 km) still bridges; the same distance in 5 seconds does not.
  assert.equal(canBridge(at(-60), at(0, north(1000))), true);
  assert.equal(canBridge(at(-5), at(0, north(1000))), false);
  // Highway speed over a normal 15 s cadence bridges; an implausible 2 km in 15 s restarts the trail.
  assert.equal(canBridge(at(-15), at(0, north(500))), true);
  assert.equal(canBridge(at(-15), at(0, north(2000))), false);
  assert.deepEqual(appendTrail([at(-15)], at(0, north(2000)), now), [at(0, north(2000))]);
});

test("stationary GPS jitter is tolerated without being treated as a jump", () => {
  assert.equal(canBridge(at(-1), at(0, north(8))), true);
  assert.equal(canBridge(at(-1), at(0, north(30))), true);
  assert.equal(canBridge(at(-1), at(0, north(120))), false);
});

test("silences beyond the freshness window and clock skew never bridge", () => {
  assert.equal(canBridge(at(-(FRESH_FIX / 1000) - 1), at(0)), false);
  assert.equal(canBridge(at(-(FRESH_FIX / 1000)), at(0, north(50))), true);
  // A fix stamped in the future (device clock ahead) is not fresh, so it neither glides nor joins a trail.
  const future = at(30, north(10));
  assert.equal(freshPosition(future, now), false);
  assert.deepEqual(appendTrail([at(-5)], future, now), []);
  // A fix older than the window is dropped from the trail even if the newest one is fresh.
  assert.deepEqual(appendTrail([at(-700)], at(0), now), [at(0)]);
});

test("invalid, incomplete and wrapped coordinates never bridge", () => {
  const good = at(-10);
  for (const bad of [at(0, Number.NaN), at(0, 24.86, Number.POSITIVE_INFINITY), at(0, 91), { ...at(0), valid: false },
    { latitude: 24.86, longitude: 67.01, fixTime: at(0).fixTime }, { ...at(0), fixTime: "not a time" }, null, undefined]) {
    assert.equal(canBridge(good, bad), false, JSON.stringify(bad));
    assert.equal(canBridge(bad, good), false, JSON.stringify(bad));
  }
  // Crossing the antimeridian is never interpolated (the straight line would cross the whole map).
  assert.equal(canBridge(at(-10, 0, 179.9999), at(0, 0, -179.9999)), false);
  assert.deepEqual(appendTrail([good], { ...at(0), valid: false }, now), []);
});
