const MINIMUM_FLEET_COVERAGE = 0.8;

// Inputs must come from trusted day eligibility and cadence evaluation, never a live status snapshot.
function vehicleDayUtilization(eligibleDays) {
  let utilized = 0;
  let nonUtilized = 0;
  for (const { sufficientlyObserved, verifiedMovement } of eligibleDays) {
    if (sufficientlyObserved !== true) continue;
    if (verifiedMovement === true) utilized++;
    if (verifiedMovement === false) nonUtilized++;
  }
  const eligible = eligibleDays.length;
  const observed = utilized + nonUtilized;
  const coverage = eligible ? observed / eligible : null;
  return {
    eligible, utilized, nonUtilized, insufficient:eligible-observed,
    coveragePercent:coverage === null ? null : coverage*100,
    utilizationPercent:observed && coverage >= MINIMUM_FLEET_COVERAGE ? utilized/observed*100 : null,
    status:!eligible ? "no_eligible_days" : !observed ? "no_observed_days" :
      coverage < MINIMUM_FLEET_COVERAGE ? "insufficient_coverage" : observed === eligible ? "complete" : "observed",
  };
}

function time(value) {
  if (value instanceof Date) return value.getTime();
  return typeof value === "string" && /(?:Z|[+-]\d{2}:\d{2})$/.test(value) ? Date.parse(value) : NaN;
}

// Query callers must supply all assignments potentially intersecting the trusted vehicle trip.
function historicalTripDriver(trip, assignments) {
  const start = time(trip.start);
  const end = time(trip.end);
  if (trip.tenantId == null || trip.vehicleId == null || !Number.isFinite(start) ||
      !Number.isFinite(end) || end <= start) return null;
  let driverId = null;
  for (const assignment of assignments) {
    if (assignment.tenantId !== trip.tenantId || assignment.vehicleId !== trip.vehicleId) continue;
    const from = time(assignment.startedAt);
    const until = assignment.endedAt === null ? Infinity : time(assignment.endedAt);
    if (!Number.isFinite(from) || !(until > from)) return null;
    if (until <= start || from >= end) continue;
    if (driverId !== null || assignment.driverId == null || from > start || until < end) return null;
    driverId = assignment.driverId;
  }
  return driverId;
}

module.exports = { vehicleDayUtilization, historicalTripDriver };
