// Presentation rules for FLT-13/26/28 active incidents.
export const INCIDENT_TYPES = { overspeed: "Overspeed", offline: "Offline", entry: "Inside prohibited geofence", exit: "Outside required geofence" };
export const INCIDENT_STATUS = { active: "Active", acknowledged: "Acknowledged", resolved: "Resolved" };
export const UNCERTAIN_REASONS = {
  stale_evidence: "No fresh GPS fix confirms this condition",
  monitoring_unavailable: "Alert monitoring is not currently processing telemetry",
  rule_changed: "The rule changed or no longer applies",
  installation_changed: "The GPS installation changed",
};
export const RESOLUTIONS = {
  cleared: "Cleared by later telemetry",
  rule_changed: "Closed because the rule changed or no longer applies",
  installation_changed: "Closed because the GPS installation changed",
};

export function incidentState(incident) {
  if (incident.status === "resolved") return RESOLUTIONS[incident.resolution] ?? "Resolved";
  if (incident.condition === "uncertain") return `Current condition uncertain: ${UNCERTAIN_REASONS[incident.uncertainReason] ?? "evidence unavailable"}`;
  return incident.status === "acknowledged" ? "Confirmed active · acknowledged" : "Confirmed active";
}

export const incidentTypes = summary => summary.types.map(type => INCIDENT_TYPES[type] ?? type).join(", ");
