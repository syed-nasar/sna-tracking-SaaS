import assert from "node:assert/strict";
import { test } from "node:test";
import { knownGapAt, normalizeRecordedSamples, recordedHeading, recordedPointAt, routeSegments } from "../src/pages/trip-playback.js";

const sample = (time, latitude, longitude, segment = 0) => ({
  time: new Date(time).toISOString(), latitude, longitude, segment,
});

test("playback normalization rejects invalid positions and sorts authorized timestamps", () => {
  const result = normalizeRecordedSamples({ points: [
    sample(3000, 24.3, 67.3), sample(1000, 24.1, 67.1),
    sample(2000, 91, 67.2), { ...sample(2500, 24.2, 67.2), time: "invalid" },
  ] });
  assert.deepEqual(result.points.map(point => point.at), [1000, 3000]);
  assert.equal(result.invalidCount, 2);
  assert.equal(recordedPointAt(result.points, 500), -1);
  assert.equal(recordedPointAt(result.points, 2500), 0);
  assert.equal(recordedPointAt(result.points, 4000), 1);
});

test("playback handles duplicate timestamps without fabricating positions", () => {
  const result = normalizeRecordedSamples({ points: [
    sample(1000, 24.1, 67.1), sample(1000, 24.2, 67.2), sample(2000, 24.3, 67.3),
  ] });
  assert.equal(result.points.length, 3);
  assert.equal(result.duplicateTimestamps, 1);
  assert.equal(recordedPointAt(result.points, 1000), 1);
});

test("route segmentation keeps known GPS gaps separate and handles empty or single-point history", () => {
  assert.deepEqual(normalizeRecordedSamples({ points: [] }).points, []);
  const single = normalizeRecordedSamples({ points: [sample(1000, 24.1, 67.1)] }).points;
  assert.equal(single.length, 1);
  const points = normalizeRecordedSamples({ points: [
    sample(1000, 24.1, 67.1, 0), sample(2000, 24.2, 67.2, 0), sample(50000, 24.5, 67.5, 1),
  ] }).points;
  assert.deepEqual(routeSegments(points).map(segment => segment.length), [2, 1]);
  const repeatedSegmentIds = normalizeRecordedSamples({ points: [
    sample(1000, 24.1, 67.1, 0), sample(50000, 24.5, 67.5, 1), sample(90000, 24.9, 67.9, 0),
  ] }).points;
  assert.deepEqual(routeSegments(repeatedSegmentIds).map(segment => segment.length), [1, 1, 1]);
});

test("known GPS gaps are indicated only between recorded fixes on separate segments", () => {
  const points = normalizeRecordedSamples({ points: [
    sample(1000, 24.1, 67.1, 0), sample(2000, 24.2, 67.2, 0), sample(50000, 24.5, 67.5, 1),
  ] }).points;
  assert.equal(knownGapAt(points, 1000), null);
  assert.equal(knownGapAt(points, 2000), null);
  assert.deepEqual(knownGapAt(points, 25000), { from: points[1], to: points[2] });
  assert.equal(knownGapAt(points, 50000), null);
  assert.equal(knownGapAt(points, 60000), null);
  assert.equal(knownGapAt([points[0]], 1500), null);
});

test("playback icon heading uses only a reliable recorded course", () => {
  assert.equal(recordedHeading({ speed: 42, course: 90 }), 90);
  assert.equal(recordedHeading({ speed: 42, course: 0 }), 0);
  assert.equal(recordedHeading({ speed: 0, course: 90 }), null, "a stopped fix has no reliable heading");
  assert.equal(recordedHeading({ speed: null, course: 90 }), null);
  assert.equal(recordedHeading({ speed: 42, course: null }), null);
  assert.equal(recordedHeading({ speed: 42, course: 360 }), null);
  assert.equal(recordedHeading({ speed: 42, course: -1 }), null);
  assert.equal(recordedHeading({ speed: 42, course: 90 }, { from: {}, to: {} }), null, "never rotate inside a known GPS gap");
  assert.equal(recordedHeading(null), null);
});