// Step 43.6 D-04 (owner decision, 23 December 2026): overlapping overspeed rules.
// For one vehicle, exactly one enabled overspeed rule is effective:
//   1. a vehicle-specific rule, else 2. a rule for the vehicle's group, else 3. a tenant-wide rule;
//   within the same scope the stricter (lower) speed threshold wins; an exact tie goes to the older rule.
// The other applicable rules are superseded for that vehicle. They stay configured, visible and editable,
// and apply again as soon as they become the effective rule. Nothing is discarded.
const SCOPES = ["vehicle", "group", "tenant"];
const scopeOf = rule => rule.vehicle_id != null ? "vehicle" : rule.group_id != null ? "group" : "tenant";
const rank = rule => SCOPES.indexOf(scopeOf(rule));
const id = rule => BigInt(String(rule.id));

// The vehicle's applicable rules: enabled overspeed rules of its tenant aimed at it, its group or the whole tenant.
function applicable(rules, vehicle) {
  return rules.filter(rule => rule.type === "overspeed" && rule.enabled !== false
    && String(rule.tenant_id ?? vehicle.tenant_id) === String(vehicle.tenant_id)
    && (rule.vehicle_id == null || String(rule.vehicle_id) === String(vehicle.id))
    && (rule.group_id == null || (vehicle.group_id != null && String(rule.group_id) === String(vehicle.group_id))));
}

function compare(a, b) {
  return rank(a) - rank(b) || Number(a.threshold) - Number(b.threshold) || (id(a) < id(b) ? -1 : id(a) > id(b) ? 1 : 0);
}

// Pure: { effective, superseded: [{ rule, reason }] } for rules already known to apply to one vehicle.
function resolve(rules) {
  const list = rules.filter(rule => rule.type === "overspeed").sort(compare);
  if (!list.length) return { effective: null, superseded: [] };
  const [effective, ...rest] = list;
  return { effective, superseded: rest.map(rule => ({ rule,
    reason: rank(rule) > rank(effective) ? "more_specific_rule" : Number(rule.threshold) > Number(effective.threshold) ? "stricter_threshold" : "older_rule" })) };
}

const REASONS = {
  more_specific_rule: "A more specific rule applies to this vehicle.",
  stricter_threshold: "A rule with the same scope and a lower speed limit applies.",
  older_rule: "An older rule with the same scope and limit applies.",
};

module.exports = { SCOPES, scopeOf, applicable, resolve, compare, REASONS };
