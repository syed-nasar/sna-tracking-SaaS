// Presentation rules for the approved vehicle-day operational utilization model (FLT-07).
// Coverage is rounded down so a withheld value below the threshold never displays as the threshold.
const oneDecimal = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
export const floorPercent = value => value == null ? "Unavailable" : `${oneDecimal.format(Math.floor(value * 10) / 10)}%`;
export const roundPercent = value => value == null ? "Unavailable" : `${oneDecimal.format(Math.round(value * 10) / 10)}%`;

export const REASON_LABELS = {
  telemetry_unavailable: "Telemetry unavailable",
  unverified_cadence: "Reporting cadence not verified",
  observation_gap: "Observation gaps",
  unverified_trip: "Unverified provider trips",
};

export const DAY_STATUS = { utilized: "Utilized", not_utilized: "Not utilized", insufficient: "Insufficient observation" };

export function utilizationHeadline(summary, threshold = 80) {
  const coverage = floorPercent(summary.coveragePercent);
  switch (summary.status) {
    case "no_eligible_days":
      return { label: "No eligible vehicle-days", value: null, detail: "No vehicle had a verified GPS installation during this period." };
    case "no_observed_days":
      return { label: "Utilization unavailable", value: null,
        detail: `None of the ${summary.eligible} eligible vehicle-days was sufficiently observed.` };
    case "insufficient_coverage":
      return { label: "Utilization withheld", value: null,
        detail: `Observation coverage of ${coverage} is below the ${threshold}% minimum.` };
    case "observed":
      return { label: "Observed utilization", value: roundPercent(summary.utilizationPercent),
        detail: `${coverage} of eligible vehicle-days were sufficiently observed.` };
    case "complete":
      return { label: "Verified utilization", value: roundPercent(summary.utilizationPercent),
        detail: "All eligible vehicle-days were sufficiently observed." };
    default:
      return { label: "Utilization unavailable", value: null, detail: "The utilization result could not be interpreted." };
  }
}

export function reasonSummary(reasons = {}) {
  return Object.entries(REASON_LABELS).filter(([key]) => reasons[key] > 0).map(([key, label]) => `${label}: ${reasons[key]}`);
}
