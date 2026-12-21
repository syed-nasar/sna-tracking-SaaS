// WC-01 / WC-02 (WC-D04): pure motion, heading and interpolation helpers shared by Live Tracking and Journey Playback.
// Interpolation is presentation only. It never creates a GPS fix, always ends on a recorded fix, and never bridges a
// known gap, an implausible jump or a stale interval.

export const normalizeBearing = value => ((value % 360) + 360) % 360;

// Signed shortest rotation from `from` to `to`, in (-180, 180]. 350° → 10° is +20°, not -340°.
export function shortestDelta(from, to) {
  const delta = normalizeBearing(to) - normalizeBearing(from);
  if (delta > 180) return delta - 360;
  if (delta <= -180) return delta + 360;
  return delta;
}

// Keeps an unwrapped (continuous) bearing so a CSS rotation transition always takes the short way across north.
export function unwrapBearing(previousUnwrapped, target) {
  if (!Number.isFinite(target)) return previousUnwrapped;
  if (!Number.isFinite(previousUnwrapped)) return normalizeBearing(target);
  return previousUnwrapped + shortestDelta(previousUnwrapped, target);
}

// Heading-up map bearing. The map turns only for a reliable heading (moving, fresh, valid course) and only when the
// change exceeds a small hysteresis, so GPS course noise and stationary vehicles never make it spin. When the heading
// becomes unreliable the last bearing is held.
export const HEADING_HYSTERESIS = 8;
export function nextMapBearing(currentUnwrapped, reliableCourse, hysteresis = HEADING_HYSTERESIS) {
  if (!Number.isFinite(reliableCourse) || reliableCourse < 0 || reliableCourse >= 360) {
    return Number.isFinite(currentUnwrapped) ? currentUnwrapped : 0;
  }
  if (!Number.isFinite(currentUnwrapped)) return reliableCourse;
  return Math.abs(shortestDelta(currentUnwrapped, reliableCourse)) < hysteresis
    ? currentUnwrapped : unwrapBearing(currentUnwrapped, reliableCourse);
}

// Live glide duration: about 80% of the observed interval between consecutive fixes, bounded so the marker never lags
// the latest recorded fix by more than four seconds and never animates for less than a perceptible moment.
export const GLIDE_MIN_MS = 400;
export const GLIDE_MAX_MS = 4000;
export function glideDuration(previousFixMs, nextFixMs, reducedMotion = false) {
  if (reducedMotion) return 0;
  const interval = nextFixMs - previousFixMs;
  if (!Number.isFinite(interval) || interval <= 0) return 0;
  return Math.round(Math.min(GLIDE_MAX_MS, Math.max(GLIDE_MIN_MS, interval * 0.8)));
}

const toRadians = Math.PI / 180;
export function distanceMeters(from, to) {
  const a = Math.sin((to.latitude - from.latitude) * toRadians / 2) ** 2 +
    Math.cos(from.latitude * toRadians) * Math.cos(to.latitude * toRadians) *
    Math.sin((to.longitude - from.longitude) * toRadians / 2) ** 2;
  return 12_742_000 * Math.asin(Math.sqrt(Math.min(1, a)));
}

export function bearingBetween(from, to) {
  const lat1 = from.latitude * toRadians, lat2 = to.latitude * toRadians;
  const dLng = (to.longitude - from.longitude) * toRadians;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return normalizeBearing(Math.atan2(y, x) / toRadians);
}

// Playback: the largest interval and implied speed that may be drawn as continuous movement between two recorded
// fixes. Longer silences or faster implied movement (about 234 km/h, the GPS-MOTION-01 plausibility bound) are shown
// as a jump at the next recorded fix, never as invented travel.
export const PLAYBACK_MAX_BRIDGE_MS = 5 * 60_000;
export const PLAYBACK_MAX_SPEED_MPS = 65;
export function canInterpolate(from, to) {
  if (!from || !to || from.segment !== to.segment) return false;
  const elapsed = to.at - from.at;
  if (!(elapsed > 0 && elapsed <= PLAYBACK_MAX_BRIDGE_MS)) return false;
  return distanceMeters(from, to) <= 35 + (elapsed / 1000) * PLAYBACK_MAX_SPEED_MPS;
}

// Presentation position at `at` between recorded fixes points[index] and points[index + 1].
// Returns {latitude, longitude, interpolated, heading}. `interpolated` is false only exactly on a recorded fix or when
// the interval may not be bridged (then the marker stays on the last recorded fix).
export function interpolatedPoint(points, index, at) {
  const from = points[index];
  if (!from) return null;
  const to = points[index + 1];
  if (!to || at <= from.at || !canInterpolate(from, to)) {
    return { latitude: from.latitude, longitude: from.longitude, interpolated: false, from, to: null };
  }
  const ratio = Math.min(1, (at - from.at) / (to.at - from.at));
  return {
    latitude: from.latitude + (to.latitude - from.latitude) * ratio,
    longitude: from.longitude + (to.longitude - from.longitude) * ratio,
    interpolated: ratio > 0 && ratio < 1, from, to, ratio,
  };
}

// Heading while moving between two fixes: the recorded course when reliable, otherwise the bearing of travel between
// two distinct fixes that may be bridged. Null when stationary or not bridgeable (icon then points north).
export function travelHeading(from, to) {
  const recorded = Number.isFinite(from?.speed) && from.speed > 0 && Number.isFinite(from?.course) &&
    from.course >= 0 && from.course < 360 ? from.course : null;
  if (recorded !== null) return recorded;
  if (to && canInterpolate(from, to) && distanceMeters(from, to) >= 5) return bearingBetween(from, to);
  return null;
}

// FLT-30 / WC-02 route arrow density, used by RouteArrows.
export function arrowPlan(lengths, { minSpacing = 72, targetSpacing = 140, maxArrows = 60, minArrows = 12 } = {}) {
  const total = lengths.reduce((sum, value) => sum + value, 0);
  const cap = Math.max(minArrows, Math.min(maxArrows, Math.round(total / targetSpacing)));
  return { cap, spacing: Math.max(minSpacing, total / Math.max(1, cap)) };
}

