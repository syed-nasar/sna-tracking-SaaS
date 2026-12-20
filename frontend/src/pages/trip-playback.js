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