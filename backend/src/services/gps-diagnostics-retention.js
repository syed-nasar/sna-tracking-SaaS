// WC-04 / WC-D03: retention policy for GPS diagnostic information.
//
//   raw packets (HEX/ASCII payloads)       72 hours
//   connection and error history           30 days
//   bounded diagnostic captures             7 days
//
// The periods are configurable within safe bounds. ENFORCEMENT IS DISABLED BY DEFAULT: nothing here deletes
// provider data. Only the application's own synthetic captures are purged (as before, after the capture period).
// Production raw packet logging is NOT enabled by this module or anywhere else: the owner decided (WC-D03) that
// provider log volume must be measured before raw logging is switched on. `rawLogging` is reported, never set.
const DEFAULTS = Object.freeze({ rawPacketHours: 72, eventDays: 30, captureDays: 7 });
const BOUNDS = Object.freeze({ rawPacketHours: [1, 168], eventDays: [1, 90], captureDays: [1, 30] });
const ENV = Object.freeze({ rawPacketHours: "GPS_DIAGNOSTICS_RAW_RETENTION_HOURS", eventDays: "GPS_DIAGNOSTICS_EVENT_RETENTION_DAYS",
  captureDays: "GPS_DIAGNOSTICS_CAPTURE_RETENTION_DAYS" });

function bounded(raw, [min, max], fallback) {
  if (raw === undefined || raw === "") return { value: fallback, valid: true };
  const value = /^\d{1,4}$/.test(String(raw)) ? Number(raw) : NaN;
  return Number.isInteger(value) && value >= min && value <= max ? { value, valid: true } : { value: fallback, valid: false };
}

// Invalid values fall back to the approved defaults and are reported, so a typo can never shorten or extend retention silently.
function retentionPolicy(env = process.env) {
  const policy = { enforcement: env.GPS_DIAGNOSTICS_RETENTION_ENFORCEMENT === "enabled" ? "enabled" : "disabled",
    rawLogging: "disabled", invalid: [] };
  for (const key of Object.keys(DEFAULTS)) {
    const { value, valid } = bounded(env[ENV[key]], BOUNDS[key], DEFAULTS[key]);
    policy[key] = value;
    if (!valid) policy.invalid.push(ENV[key]);
  }
  return Object.freeze(policy);
}

// Earliest instants still retained at `now`, never before the current installation (a tracker's earlier owner stays private).
function retainedFrom(policy, now, installedAt) {
  const floor = installedAt == null ? -Infinity : new Date(installedAt).getTime();
  return { rawFrom: Math.max(now - policy.rawPacketHours * 3600000, floor), eventFrom: Math.max(now - policy.eventDays * 86400000, floor) };
}

module.exports = { DEFAULTS, BOUNDS, ENV, retentionPolicy, retainedFrom };
