import assert from "node:assert/strict";
import { test } from "node:test";
import { arrowPlan, canInterpolate, glideDuration, interpolatedPoint, nextMapBearing, shortestDelta, travelHeading, unwrapBearing } from "../src/components/map-motion.js";
import { detectStops, PLAYBACK_SPEEDS } from "../src/pages/trip-playback.js";

const fix = (at, latitude, longitude, extra = {}) => ({ at, time: new Date(at).toISOString(), latitude, longitude, segment: "0", ...extra });

test("heading maths takes the short way across north", () => {
  assert.equal(shortestDelta(350, 10), 20);
  assert.equal(shortestDelta(10, 350), -20);
  assert.equal(shortestDelta(0, 180), 180);
  assert.equal(unwrapBearing(350, 10), 370);
  assert.equal(unwrapBearing(370, 340), 340);
  assert.equal(unwrapBearing(undefined, 725), 5);
});

test("heading-up bearing ignores unreliable headings and small jitter", () => {
  assert.equal(nextMapBearing(0, null), 0, "no reliable heading holds north");
  assert.equal(nextMapBearing(90, null), 90, "stationary holds the last bearing");
  assert.equal(nextMapBearing(90, 95), 90, "jitter under the hysteresis is ignored");
  assert.equal(nextMapBearing(90, 120), 120);
  assert.equal(nextMapBearing(355, 15), 375, "crossing north continues the rotation");
  assert.equal(nextMapBearing(0, 400), 0, "invalid course is rejected");
  assert.equal(nextMapBearing(0, NaN), 0);
});

test("live glide duration follows the reporting interval within bounds", () => {
  assert.equal(glideDuration(0, 3000), 2400);
  assert.equal(glideDuration(0, 100), 400);
  assert.equal(glideDuration(0, 60_000), 4000);
  assert.equal(glideDuration(0, 3000, true), 0, "reduced motion disables gliding");
  assert.equal(glideDuration(5000, 4000), 0, "out-of-order fixes never animate");
  assert.equal(glideDuration(5000, 5000), 0, "duplicate fixes never animate");
});

test("playback interpolation bridges only plausible, short, same-segment intervals", () => {
  const points = [fix(0, 24.86, 67.0, { speed: 10, course: 90 }), fix(10_000, 24.86, 67.001, { speed: 10, course: 90 }),
    fix(20_000, 24.86, 67.002), fix(30_000, 24.96, 67.002), fix(30_000 + 6 * 60_000, 24.96, 67.003), fix(700_000, 24.97, 67.003, { segment: "1" })];
  const middle = interpolatedPoint(points, 0, 5_000);
  assert.equal(middle.interpolated, true);
  assert.ok(Math.abs(middle.longitude - 67.0005) < 1e-9);
  assert.equal(interpolatedPoint(points, 0, 0).interpolated, false, "exactly on a recorded fix");
  assert.equal(canInterpolate(points[2], points[3]), false, "an 11 km jump in 10 s is never bridged");
  const held = interpolatedPoint(points, 2, 25_000);
  assert.deepEqual([held.latitude, held.longitude, held.interpolated], [24.86, 67.002, false]);
  assert.equal(canInterpolate(points[3], points[4]), false, "silences over five minutes are never bridged");
  assert.equal(canInterpolate(points[4], points[5]), false, "known gaps (segment change) are never bridged");
});

test("travel heading prefers the recorded course and falls back to the bearing of travel", () => {
  assert.equal(travelHeading(fix(0, 24.86, 67, { speed: 5, course: 45 }), null), 45);
  const east = travelHeading(fix(0, 24.86, 67, { speed: 0 }), fix(10_000, 24.86, 67.001));
  assert.ok(Math.abs(east - 90) < 0.5);
  assert.equal(travelHeading(fix(0, 24.86, 67), fix(10_000, 24.86, 67.00001)), null, "sub-5 m movement has no heading");
});

test("stops are runs of stationary fixes of two minutes or more and never span a gap", () => {
  const points = [fix(0, 24.86, 67.0, { speed: 12 }), fix(60_000, 24.861, 67.0, { speed: 0 }), fix(120_000, 24.8611, 67.0001, { speed: 0 }),
    fix(240_000, 24.8610, 67.0, { speed: 0 }), fix(300_000, 24.87, 67.01, { speed: 20 }), fix(360_000, 24.88, 67.02, { speed: 0 }),
    fix(420_000, 24.88, 67.02, { speed: 0 }), fix(900_000, 24.88, 67.02, { speed: 0, segment: "1" }), fix(960_000, 24.88, 67.02, { speed: 0, segment: "1" })];
  const stops = detectStops(points);
  assert.equal(stops.length, 1);
  assert.equal(stops[0].durationMs, 180_000);
  assert.equal(stops[0].index, 1);
  assert.deepEqual(PLAYBACK_SPEEDS, [1, 2, 4, 8, 16, 32, 64]);
});

test("route arrows scale with drawn length within bounds", () => {
  assert.deepEqual(arrowPlan([100, 100]), { cap: 12, spacing: 72 });
  const long = arrowPlan(new Array(100).fill(200));
  assert.equal(long.cap, 60);
  assert.ok(long.spacing >= 72);
  assert.equal(arrowPlan([20000], { maxArrows: 12 }).cap, 12);
});
