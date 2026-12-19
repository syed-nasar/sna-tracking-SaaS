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

// overspeed: distinct confirmed overspeed incident openings ({vehicleId, openedAt}). Overlapping rules opened by
// the same fix count once. An opening counts for a driver only inside that driver's attributed verified trip.
function summarizeDriverActivity(tenantId, dataset, assignments, overspeed = []) {
  const byVehicle = Map.groupBy(assignments, row => row.vehicleId);
  const openings = Map.groupBy(overspeed, row => String(row.vehicleId));
  let attributedOverspeed = 0;
  const activity = new Map();
  let unattributedTrips = 0;
  let unattributedStops = 0;
  for (const [records, isTrip] of [[dataset.trips,true],[dataset.stops,false]]) {
    for (const row of records) {
      const vehicleAssignments = byVehicle.get(row.vehicleId) ?? [];
      const driverId = historicalTripDriver({...row,tenantId},vehicleAssignments);
      if (driverId === null) {
        if (isTrip) unattributedTrips++;
        else unattributedStops++;
        continue;
      }
      if (!activity.has(driverId)) {
        activity.set(driverId,{
          id:driverId, name:vehicleAssignments.find(assignment=>assignment.driverId===driverId).driverName,
          trips:0, distance:null, distanceTrips:0, duration:0, idle:null, idleObservedSeconds:0, partialDistance:false,
          overspeedIncidents:0, overspeedPer100Km:null,
          first:row.start, last:row.end,
        });
      }
      const entry=activity.get(driverId);
      if (row.start<entry.first) entry.first=row.start;
      if (row.end>entry.last) entry.last=row.end;
      if (isTrip) {
        entry.trips++;
        entry.duration+=row.duration;
        if (row.distance !== null) {
          entry.distance=(entry.distance ?? 0)+row.distance;
          entry.distanceTrips++;
        }
        entry.partialDistance ||= row.distance === null || row.gaps > 0;
        const start = Date.parse(row.start), end = Date.parse(row.end);
        const count = (openings.get(String(row.vehicleId)) ?? []).filter(event => {
          const at = Date.parse(event.openedAt);
          return at >= start && at <= end;
        }).length;
        entry.overspeedIncidents += count;
        attributedOverspeed += count;
      } else if (row.ignitionCoverage > 0) {
        if (row.idle != null) entry.idle=(entry.idle ?? 0)+row.idle;
        entry.idleObservedSeconds+=row.ignitionCoverage;
      }
    }
  }
  // Normalize only against reliable, nonzero exposure: complete GPS distance for every attributed trip.
  for (const entry of activity.values()) {
    if (!entry.partialDistance && entry.distance > 0) entry.overspeedPer100Km = Math.round(entry.overspeedIncidents / entry.distance * 10000) / 100;
  }
  return {rows:[...activity.values()],coverage:{
    verifiedTrips:dataset.trips.length,unattributedTrips,
    verifiedStops:dataset.stops.length,unattributedStops,omitted:dataset.omitted,
    overspeedIncidents:overspeed.length,unattributedOverspeed:overspeed.length-attributedOverspeed,
  }};
}

module.exports = { MINIMUM_FLEET_COVERAGE, vehicleDayUtilization, historicalTripDriver, summarizeDriverActivity };
