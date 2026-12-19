const pool = require("../config/db");
const { vehicleDayUtilization, MINIMUM_FLEET_COVERAGE } = require("./operational-metrics");

// Approved FLT-07 rule: eligible Asia/Karachi vehicle-days. Karachi has a fixed +05:00 offset.
const DAY = 86400000;
const KARACHI_OFFSET = 5 * 3600000;
const TIMEZONE = "Asia/Karachi";
const REASONS = ["telemetry_unavailable", "unverified_cadence", "observation_gap", "unverified_trip"];

class UtilizationError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function checkFilters(filters) {
  const aligned = value => (value + KARACHI_OFFSET) % DAY === 0;
  if (filters.timezone !== TIMEZONE || !aligned(filters.from) || !aligned(filters.to) || filters.category !== "all") {
    throw new UtilizationError(400, "Operational utilization uses whole Asia/Karachi calendar days without a trip category.");
  }
}

function karachiDays(from, to) {
  const days = [];
  for (let start = from; start < to; start += DAY) {
    days.push({ day: new Date(start + KARACHI_OFFSET).toISOString().slice(0, 10), start, end: Math.min(start + DAY, to) });
  }
  return days;
}

function lowerBound(values, target) {
  let low = 0, high = values.length;
  while (low < high) { const mid = (low + high) >> 1; if (values[mid] < target) low = mid + 1; else high = mid; }
  return low;
}

// Continuous observation: every gap between validated fixes, including both segment edges,
// must be within the verified maximum reporting interval. Isolated fixes never suffice.
function observed(segment, fixTimes, maxGap) {
  const first = lowerBound(fixTimes, segment.start);
  const last = lowerBound(fixTimes, segment.end + 1);
  let previous = segment.start;
  for (let i = first; i < last; i++) {
    if (fixTimes[i] - previous > maxGap) return false;
    previous = fixTimes[i];
  }
  return segment.end - previous <= maxGap;
}

/**
 * Pure vehicle-day evaluation.
 * windows: [{vehicleId, inventoryId, from, to, archivedAt, fixTimes (sorted ms), unverifiedTrips, requested}]
 * trips: verified trips [{vehicleId, start, end}] (ISO strings)
 * cadence: Map inventoryId -> {maxIntervalMs, effectiveFrom (ms)}
 */
function evaluate({ vehicleIds, windows, trips, cadence, from, to, now }) {
  const days = karachiDays(from, to);
  const rows = [];
  for (const vehicleId of vehicleIds) {
    const own = windows.filter(window => window.vehicleId === vehicleId);
    const moves = trips.filter(trip => trip.vehicleId === vehicleId)
      .map(trip => ({ start: Date.parse(trip.start), end: Date.parse(trip.end) }));
    for (const day of days) {
      const segments = own.map(window => ({
        window,
        start: Math.max(day.start, window.from),
        end: Math.min(day.end, window.to, window.archivedAt ?? Infinity, now),
      })).filter(segment => segment.end > segment.start);
      if (!segments.length) continue;
      let reason = null;
      for (const segment of segments) {
        const evidence = cadence.get(segment.window.inventoryId);
        const problem = !segment.window.requested ? "telemetry_unavailable"
          : !evidence || evidence.effectiveFrom > segment.start ? "unverified_cadence"
            : !observed(segment, segment.window.fixTimes, evidence.maxIntervalMs) ? "observation_gap" : null;
        if (problem && (!reason || REASONS.indexOf(problem) < REASONS.indexOf(reason))) reason = problem;
      }
      const movement = moves.some(move => segments.some(s => move.start < s.end && move.end > s.start));
      const uncertain = segments.some(s => s.window.unverifiedTrips.some(u => u.start <= s.end && u.end >= s.start));
      if (!reason && !movement && uncertain) reason = "unverified_trip";
      const eligibleSeconds = segments.reduce((total, s) => total + (s.end - s.start), 0) / 1000;
      rows.push({
        vehicleId, day: day.day, eligibleSeconds, inProgress: day.start + DAY > now,
        partialEligibility: eligibleSeconds < DAY / 1000 && day.start + DAY <= now,
        status: reason ? "insufficient" : movement ? "utilized" : "not_utilized",
        reason, verifiedMovement: movement,
      });
    }
  }
  return rows;
}

function summarize(rows) {
  const result = vehicleDayUtilization(rows.map(row => ({
    sufficientlyObserved: row.status !== "insufficient", verifiedMovement: row.status === "utilized",
  })));
  return {
    ...result,
    insufficientWithMovement: rows.filter(row => row.status === "insufficient" && row.verifiedMovement).length,
    reasons: Object.fromEntries(REASONS.map(reason => [reason, rows.filter(row => row.reason === reason).length])),
  };
}

async function cadenceFor(inventoryIds) {
  if (!inventoryIds.length) return new Map();
  const { rows } = await pool.query(`SELECT id::text,verified_max_report_interval_seconds AS seconds,
      extract(epoch FROM cadence_effective_from)*1000 AS effective_ms
    FROM gps_devices WHERE id=ANY($1::bigint[]) AND verified_max_report_interval_seconds IS NOT NULL`, [inventoryIds]);
  return new Map(rows.map(row => [row.id, { maxIntervalMs: row.seconds * 1000, effectiveFrom: Number(row.effective_ms) }]));
}

async function report(dataset, filters, now = Date.now()) {
  checkFilters(filters);
  const windows = dataset.windows ?? [];
  const cadence = await cadenceFor([...new Set(windows.flatMap(window => window.inventoryId ? [window.inventoryId] : []))]);
  const rows = evaluate({ vehicleIds: dataset.vehicles.map(vehicle => vehicle.id), windows, trips: dataset.trips,
    cadence, from: filters.from, to: filters.to, now });
  const names = new Map(dataset.vehicles.map(vehicle => [vehicle.id, vehicle]));
  return {
    type: "utilization",
    range: { from: new Date(filters.from).toISOString(), to: new Date(filters.to).toISOString(), timezone: TIMEZONE },
    thresholdPercent: MINIMUM_FLEET_COVERAGE * 100,
    scope: { vehicles: dataset.vehicles.length, selected: filters.vehicles.length > 0 },
    fleet: summarize(rows),
    vehicles: dataset.vehicles.map(vehicle => ({ vehicleId: vehicle.id, vehicle: vehicle.name, registration: vehicle.registration,
      ...summarize(rows.filter(row => row.vehicleId === vehicle.id)) })),
    rows: rows.map(row => ({ ...row, vehicle: names.get(row.vehicleId)?.name, registration: names.get(row.vehicleId)?.registration })),
    omitted: dataset.omitted,
  };
}

module.exports = { UtilizationError, checkFilters, karachiDays, evaluate, summarize, report, REASONS };
