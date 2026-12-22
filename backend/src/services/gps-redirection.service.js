// MIG-03: GPS provider/server redirection assistance (Step 43.6).
//
// SAFETY BOUNDARY. Nothing here sends a command, an SMS or any configuration to a tracker. Real device
// operations are not authorized, and no tracker model has verified remote redirection support. Every plan is a
// manual configuration plan. A remote method may be reported only by a verified profile, and even then this
// build reports it unavailable.
//
// Evidence never runs ahead of itself. The four stages are reported separately:
//   command accepted -> device acknowledged -> server connection -> valid GPS telemetry.
// Without a command, the first two are "not applicable". A redirection to SNA counts as confirmed by telemetry
// only when the provider holds a valid fix received after the change time. A redirection away from SNA can
// never be confirmed here, because only the new provider sees the tracker. SNA can only report that it stopped
// receiving.
//
// The tracked lifecycle (requested, authorized, pending, attempted, confirmed, failed, cancelled) needs
// migration 041, which is not authorized (STEP_43_6_MIG_SCOPE_RECOVERY.md, D-22).
const fs = require("node:fs");
const path = require("node:path");
const pool = require("../config/db");
const traccar = require("./traccar.service");
const { providerTime, validProviderFix } = require("./vehicle-telemetry");

class RedirectionError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new RedirectionError(status, message); };

const HOST = /^(?=.{1,253}$)(?:(?!-)[A-Za-z0-9-]{1,63}(?<!-)\.)*(?!-)[A-Za-z0-9-]{1,63}(?<!-)$/;
const IPV4 = /^(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const PROTOCOL = /^[a-z][a-z0-9]{1,30}$/;
const validHost = value => typeof value === "string" && (IPV4.test(value) || (HOST.test(value) && /[A-Za-z]/.test(value)));
const validPort = value => Number.isInteger(value) && value >= 1 && value <= 65535;

// GPS_DEVICE_SERVER_PORTS lists the ports the SNA provider actually listens on, e.g. "gt06=5023,teltonika=5027".
// Ports are never guessed: an unlisted protocol has no port in the plan.
function destinationConfig(env = process.env) {
  const host = env.GPS_DEVICE_SERVER_HOST?.trim() || null;
  const ports = new Map();
  for (const entry of (env.GPS_DEVICE_SERVER_PORTS ?? "").split(",").map(part => part.trim()).filter(Boolean)) {
    const [name, value] = entry.split("=").map(part => part?.trim());
    const port = /^\d{1,5}$/.test(value ?? "") ? Number(value) : NaN;
    if (PROTOCOL.test(name ?? "") && validPort(port)) ports.set(name, port);
  }
  return { host: validHost(host) ? host : null, ports };
}

const key = value => String(value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
function validateProfiles(document) {
  const list = Array.isArray(document?.profiles) ? document.profiles : [];
  return list.flatMap(profile => {
    const steps = profile?.manualSteps;
    const valid = profile && typeof profile === "object" && key(profile.manufacturer) && key(profile.model) &&
      String(profile.manufacturer).length <= 100 && String(profile.model).length <= 100 &&
      PROTOCOL.test(profile.protocol ?? "") && /^\d{4}-\d\d-\d\d$/.test(profile.verifiedOn ?? "") &&
      typeof profile.evidence === "string" && profile.evidence.trim().length >= 10 && profile.evidence.length <= 500 &&
      Array.isArray(steps) && steps.length >= 1 && steps.length <= 20 &&
      steps.every(step => typeof step === "string" && step.trim() && step.length <= 300);
    // An invalid profile is ignored (fails closed to the generic manual plan).
    return valid ? [{ manufacturer: key(profile.manufacturer), model: key(profile.model), protocol: profile.protocol,
      verifiedOn: profile.verifiedOn, evidence: profile.evidence.trim(), manualSteps: steps.map(step => step.trim()) }] : [];
  });
}
let profiles = null;
function loadProfiles() {
  if (profiles) return profiles;
  try {
    profiles = validateProfiles(JSON.parse(fs.readFileSync(path.join(__dirname, "../config/tracker-redirection-profiles.json"), "utf8")));
  } catch { profiles = []; }
  return profiles;
}
const profileFor = (device, list = loadProfiles()) =>
  list.find(profile => profile.manufacturer === key(device.manufacturer) && profile.model === key(device.model)) ?? null;

// Platform: every device. Reseller: devices on its own reseller (its stock and its customers' devices; trigger 016
// keeps a customer's devices on the customer's reseller). Missing and out-of-scope devices are indistinguishable.
async function scopedDevice(scope, deviceId, db = pool) {
  if (!/^[1-9]\d{0,18}$/.test(String(deviceId ?? ""))) fail(400, "Invalid device ID.");
  const { rows: [device] } = await db.query(`SELECT d.id,d.unique_identifier,d.device_name,d.manufacturer,d.model,
      d.lifecycle_status,d.provisioning_status,d.traccar_device_id,d.tenant_id,d.reseller_id,t.name AS tenant_name
    FROM gps_devices d LEFT JOIN tenants t ON t.id=d.tenant_id
    WHERE d.id=$1 AND ($2::bigint IS NULL OR d.reseller_id=$2)`, [deviceId, scope.resellerId ?? null]);
  if (!device) fail(404, "GPS device not found.");
  return device;
}

async function observedProtocol(device) {
  if (!device.traccar_device_id) return { protocol: null, available: true };
  try {
    const positions = await traccar.getLatestPosition(String(device.traccar_device_id));
    const protocol = positions.map(position => position?.protocol).find(value => PROTOCOL.test(value ?? "")) ?? null;
    return { protocol, available: true };
  } catch { return { protocol: null, available: false }; }
}

function parseDestination(query, config) {
  const kind = query.destination ?? "sna";
  if (!["sna", "other"].includes(kind)) fail(400, "Choose SNA Fleet or another provider as the destination.");
  if (kind === "sna") return { kind, host: config.host, port: null, supplied: false };
  const host = typeof query.host === "string" ? query.host.trim() : "";
  const port = /^\d{1,5}$/.test(query.port ?? "") ? Number(query.port) : NaN;
  if (!validHost(host)) fail(400, "Enter the new provider's server host name or IPv4 address.");
  if (!validPort(port)) fail(400, "Enter the new provider's server port (1 to 65535).");
  return { kind, host, port, supplied: true };
}

function fill(step, values) {
  return step.replaceAll("{host}", values.host ?? "(server host not configured)")
    .replaceAll("{port}", values.port == null ? "(port not known)" : String(values.port))
    .replaceAll("{identifier}", values.identifier ?? "(no identifier recorded)");
}

// Builds the plan from the device, destination, configuration, verified profile and observed protocol (pure).
function buildPlan({ device, destination, config, profile, observed }) {
  const protocol = profile?.protocol ?? observed.protocol ?? null;
  const protocolSource = profile ? "verified_profile" : observed.protocol ? "observed_by_sna" : null;
  let port = destination.port;
  let portSource = destination.supplied ? "supplied_by_operator" : null;
  if (destination.kind === "sna" && protocol && config.ports.has(protocol)) { port = config.ports.get(protocol); portSource = "sna_configuration"; }
  const values = { host: destination.host, port, identifier: device.unique_identifier };
  const warnings = [];
  if (destination.kind === "sna" && !config.host) warnings.push("The SNA device server host is not configured (GPS_DEVICE_SERVER_HOST).");
  if (destination.kind === "sna" && protocol && !config.ports.has(protocol)) warnings.push(`No SNA port is configured for the ${protocol} protocol (GPS_DEVICE_SERVER_PORTS).`);
  if (!protocol) warnings.push("The tracker's protocol is not known. SNA does not infer it from the model name.");
  if (!profile) warnings.push("SNA has no verified profile for this model. Use the manufacturer's documentation for the exact setting or SMS syntax.");
  if (destination.kind === "sna" && (device.provisioning_status !== "provisioned" || !device.traccar_device_id)) {
    warnings.push("Provision this device in SNA before redirecting it, or SNA will not recognise its reports.");
  }
  if (destination.supplied) warnings.push("The destination was entered by the operator. SNA has not verified it.");
  if (["retired"].includes(device.lifecycle_status)) warnings.push("This device is retired.");
  const steps = profile ? profile.manualSteps.map(step => fill(step, values)) : [
    "Confirm the tracker's manufacturer, model and identifier on the device label.",
    "Find the server address and port setting in the manufacturer's documentation for this model.",
    fill("Set the server address to {host} and the port to {port}.", values),
    fill("Keep the tracker identifier ({identifier}) unchanged. The server recognises the tracker by it.", values),
    destination.kind === "sna"
      ? "After the change, run Check Connection with the time of the change. Redirection is confirmed only when SNA receives a valid GPS fix after it."
      : "Ask the new provider to confirm that the tracker reports to them. SNA can only show that it stopped receiving the tracker.",
  ];
  return {
    device: { id: String(device.id), identifier: device.unique_identifier, name: device.device_name, manufacturer: device.manufacturer,
      model: device.model, lifecycleStatus: device.lifecycle_status, provisioningStatus: device.provisioning_status,
      providerLinked: device.traccar_device_id != null, customer: device.tenant_name ?? null },
    direction: destination.kind === "sna" ? "inbound" : "outbound",
    destination: { kind: destination.kind, host: destination.host, port, portSource },
    protocol: { value: protocol, source: protocolSource },
    profile: profile ? { verifiedOn: profile.verifiedOn, evidence: profile.evidence } : null,
    method: "manual",
    remote: { available: false, reason: profile
      ? "Remote configuration is not enabled in this build. Real device commands need separate authorization and hardware verification."
      : "No verified remote method exists for this model, and real device commands are not authorized." },
    steps, warnings, hardwareVerification: "pending",
  };
}

async function plan(scope, deviceId, query = {}) {
  const device = await scopedDevice(scope, deviceId);
  const config = destinationConfig();
  const destination = parseDestination(query, config);
  const observed = await observedProtocol(device);
  const result = buildPlan({ device, destination, config, profile: profileFor(device), observed });
  if (!observed.available) result.warnings.push("The provider is unavailable, so the observed protocol could not be read.");
  return result;
}

// Stage evaluation from provider data (pure). since: the operator's change time (ms).
function evaluate({ direction, since, providerDevice, positions, now = Date.now() }) {
  const notApplicable = { state: "not_applicable", detail: "No command was sent. This is a manual configuration." };
  const contact = providerTime(providerDevice?.lastUpdate);
  const connection = providerDevice === undefined ? { state: "unknown", detail: "The provider is unavailable." }
    : providerDevice === null ? { state: "not_observed", detail: "The provider has no record of this device." }
    : contact > since && contact <= now + 60000 ? { state: "observed", at: new Date(contact).toISOString() }
    : { state: "not_observed", lastContactAt: Number.isFinite(contact) ? new Date(contact).toISOString() : null };
  const fix = positions === undefined ? null : positions.find(position => validProviderFix(position) &&
    providerTime(position.serverTime) > since && providerTime(position.fixTime) > since && providerTime(position.serverTime) <= now + 60000);
  const telemetry = positions === undefined ? { state: "unknown", detail: "The provider is unavailable." }
    : fix ? { state: "observed", at: new Date(providerTime(fix.serverTime)).toISOString() } : { state: "not_observed" };
  let outcome;
  if (direction === "inbound") {
    outcome = telemetry.state === "observed" ? "confirmed_by_telemetry"
      : connection.state === "observed" ? "connected_without_valid_fix"
      : [connection.state, telemetry.state].includes("unknown") ? "unknown" : "awaiting_connection";
  } else {
    // Leaving SNA: a contact after the change means the tracker still reports here.
    outcome = connection.state === "unknown" ? "unknown" : connection.state === "observed" || telemetry.state === "observed"
      ? "still_reporting_to_sna" : "stopped_reporting_to_sna";
  }
  return { direction, since: new Date(since).toISOString(), stages: { commandAccepted: notApplicable, deviceAcknowledged: notApplicable,
    serverConnection: connection, validTelemetry: telemetry }, outcome,
    note: direction === "outbound" ? "Only the new provider can confirm that the tracker reports to it." : null };
}

function parseSince(value, now = Date.now()) {
  const since = providerTime(value);
  if (!Number.isFinite(since) || since > now + 60000 || since < now - 30 * 86400000) {
    fail(400, "Enter the time of the change, within the last 30 days.");
  }
  return since;
}

async function evidence(scope, deviceId, query = {}) {
  const direction = query.direction ?? "inbound";
  if (!["inbound", "outbound"].includes(direction)) fail(400, "Invalid redirection direction.");
  const since = parseSince(query.since);
  const device = await scopedDevice(scope, deviceId);
  if (!device.traccar_device_id) fail(409, "This device is not linked to the provider, so its connection cannot be checked.");
  let providerDevice, positions;
  try {
    [providerDevice, positions] = await Promise.all([traccar.getDevice(String(device.traccar_device_id)),
      traccar.getLatestPosition(String(device.traccar_device_id))]);
  } catch { providerDevice = undefined; positions = undefined; }
  return { deviceId: String(device.id), ...evaluate({ direction, since, providerDevice, positions }) };
}

module.exports = { RedirectionError, destinationConfig, validateProfiles, profileFor, buildPlan, evaluate, parseSince,
  scopedDevice, plan, evidence, validHost };
