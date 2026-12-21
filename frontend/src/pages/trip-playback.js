import { isCoordinate } from "./geofence-geometry.js";

export function normalizeRecordedSamples(route) {
  const points = [];
  let invalidCount = 0;
  let duplicateTimestamps = 0;
  const timestamps = new Set();
  for (const [sourceIndex, point] of (Array.isArray(route?.points) ? route.points : []).entries()) {
    const at = typeof point?.time === "string" ? Date.parse(point.time) : NaN;
    if (!isCoordinate([point?.latitude, point?.longitude]) || !Number.isFinite(at)) {
      invalidCount++;
      continue;
    }
    if (timestamps.has(at)) duplicateTimestamps++;
    timestamps.add(at);
    points.push({ ...point, at, segment: String(point.segment ?? "0"), sourceIndex });
  }
  points.sort((left, right) => left.at - right.at || left.sourceIndex - right.sourceIndex);
  return { points, invalidCount, duplicateTimestamps };
}

export function recordedPointAt(points, at) {
  if (!points.length || !Number.isFinite(at)) return -1;
  let start = 0;
  let end = points.length;
  while (start < end) {
    const middle = (start + end) >> 1;
    if (points[middle].at <= at) start = middle + 1;
    else end = middle;
  }
  return start - 1;
}

export function knownGapAt(points, at) {
  const index = recordedPointAt(points, at);
  if (index < 0) return null;
  const from = points[index];
  const to = points[index + 1];
  return to && to.at > from.at && from.segment !== to.segment && at > from.at && at < to.at
    ? { from, to } : null;
}

export function routeSegments(points) {
  const segments = [];
  for (const point of points) {
    const current = segments.at(-1);
    if (!current || current[0].segment !== point.segment) segments.push([point]);
    else current.push(point);
  }
  return segments;
}

// VEH-ICON-01: the playback icon rotates only with a reliable recorded heading. That means a valid course on a fix
// that was moving, and never inside a known GPS gap. Otherwise the icon points north. Nothing is interpolated.
export function recordedHeading(point, gap = null) {
  const course = point?.course;
  return !gap && Number.isFinite(point?.speed) && point.speed > 0 && Number.isFinite(course) && course >= 0 && course < 360 ? course : null;
}
// WC-02: stops derived from the recorded fixes of this route. A stop is a run of consecutive fixes in one segment that
// stay within `radius` metres of the run's first fix and report no movement (speed 0 or absent), lasting at least
// `minimumMs`. Gaps (segment changes) always end a stop, so silence is never presented as a stop.
const STOP_RADIUS_M = 40;
const STOP_MINIMUM_MS = 120_000;
function metres(from, to) {
  const radians = Math.PI / 180;
  const a = Math.sin((to.latitude - from.latitude) * radians / 2) ** 2 +
    Math.cos(from.latitude * radians) * Math.cos(to.latitude * radians) * Math.sin((to.longitude - from.longitude) * radians / 2) ** 2;
  return 12_742_000 * Math.asin(Math.sqrt(Math.min(1, a)));
}
const stationary = point => !(Number.isFinite(point.speed) && point.speed > 0.5);
export function detectStops(points, { radius = STOP_RADIUS_M, minimumMs = STOP_MINIMUM_MS } = {}) {
  const stops = [];
  let start = null;
  const close = (endIndex) => {
    if (start === null) return;
    const first = points[start], last = points[endIndex];
    if (last.at - first.at >= minimumMs && endIndex > start) {
      stops.push({ index: stops.length + 1, latitude: first.latitude, longitude: first.longitude,
        from: first.at, to: last.at, fromTime: first.time, toTime: last.time, durationMs: last.at - first.at,
        startIndex: start, endIndex });
    }
    start = null;
  };
  for (let i = 0; i < points.length; i++) {
    const point = points[i];
    if (start !== null && (point.segment !== points[start].segment || !stationary(point) || metres(points[start], point) > radius)) close(i - 1);
    if (start === null && stationary(point)) start = i;
  }
  close(points.length - 1);
  return stops;
}

export const PLAYBACK_SPEEDS = Object.freeze([1, 2, 4, 8, 16, 32, 64]);
