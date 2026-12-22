// MIG-05: authorized outbound vehicle and GPS export with redirection assistance (Step 43.6).
//
// Outbound means that a customer's vehicles and trackers leave their current SNA allocation for another
// system. This service previews and exports. It never changes, deactivates, releases, transfers or retires
// any record. Ownership transfer and redirection are separate operations: redirection is MIG-03, and a bulk
// ownership change between SNA customers is owner decision D-18.
//
// Files use the MIG-01 import templates (vehicles, gps_devices, sims, sim_assignments), so they re-import here
// and stay readable elsewhere (plain RFC 4180 CSV). They never contain passwords, provider credentials,
// internal provider IDs, notes, commercial or billing data, or customer users.
//
// Scope: Platform reaches every customer. A Reseller reaches only customers assigned to it, and never SIM
// numbers (Decision 3 keeps them masked for resellers). A preview returns a fingerprint. An export with a
// different fingerprint is refused, so a file never silently differs from what the operator reviewed.
const { createHash } = require("node:crypto");
const pool = require("../config/db");

class OutboundError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new OutboundError(status, message); };
const MAX_VEHICLES = 500;
const FILES = ["vehicles", "gps_devices", "sims", "sim_assignments", "manifest"];
const EXCLUDED_FIELDS = [
  "Passwords, invitation tokens and sessions",
  "Provider credentials, provider device IDs and server configuration",
  "Inventory notes, purchase and supplier references, costs and prices",
  "Billing, subscriptions, invoices and prepaid periods",
  "Customer users and contact details",
  "Position history, trips and alerts (history export is per vehicle, MIG-07)",
];
const id = value => /^[1-9]\d{0,18}$/.test(String(value ?? "")) && BigInt(value) <= 9223372036854775807n;

function parseQuery(query) {
  if (!id(query.tenantId)) fail(400, "Choose a customer.");
  let vehicleIds = null;
  if (query.vehicleIds != null && query.vehicleIds !== "") {
    const list = typeof query.vehicleIds === "string" ? query.vehicleIds.split(",").map(part => part.trim()) : [];
    if (!list.length || list.length > MAX_VEHICLES || list.some(value => !id(value))) fail(400, `Select up to ${MAX_VEHICLES} valid vehicles.`);
    vehicleIds = [...new Set(list)];
  }
  return { tenantId: String(query.tenantId), vehicleIds };
}

async function customer(scope, tenantId, db) {
  const { rows: [row] } = await db.query(`SELECT id,name,slug,customer_type,status FROM tenants
    WHERE id=$1 AND ($2::bigint IS NULL OR reseller_id=$2)`, [tenantId, scope.resellerId ?? null]);
  if (!row) fail(404, "Customer not found.");
  return row;
}

// Collects everything an export would contain (read-only).
async function collect(scope, query, db = pool) {
  const { tenantId, vehicleIds } = parseQuery(query);
  const account = await customer(scope, tenantId, db);
  const { rows: vehicles } = await db.query(`SELECT v.id,v.name,v.registration_number,v.make,v.model,v.archived_at IS NOT NULL AS archived,
      d.id AS device_id,d.unique_identifier
    FROM vehicles v LEFT JOIN gps_devices d ON (d.traccar_device_id,d.tenant_id)=(v.traccar_device_id,v.tenant_id) AND d.lifecycle_status='installed'
    WHERE v.tenant_id=$1 AND ($2::bigint[] IS NULL OR v.id=ANY($2)) ORDER BY v.id`, [tenantId, vehicleIds]);
  if (vehicleIds && vehicles.length !== vehicleIds.length) fail(404, "A selected vehicle was not found for this customer.");
  const installed = vehicles.filter(row => !row.archived && row.device_id).map(row => row.device_id);
  // Whole-customer exports also include allocated trackers that are not installed on a vehicle.
  const { rows: devices } = await db.query(`SELECT d.id,d.unique_identifier,d.device_name,d.manufacturer,d.model,d.serial_number,d.device_type,
      d.lifecycle_status,d.provisioning_status,v.registration_number
    FROM gps_devices d LEFT JOIN vehicles v ON (v.traccar_device_id,v.tenant_id)=(d.traccar_device_id,d.tenant_id) AND d.lifecycle_status='installed'
    WHERE d.tenant_id=$1 AND (d.id=ANY($2::bigint[]) OR ($3 AND d.lifecycle_status IN ('reserved','faulty'))) ORDER BY d.id`,
  [tenantId, installed, vehicleIds == null]);
  const { rows: sims } = await db.query(`SELECT s.id,s.label,s.iccid,s.imsi,s.msisdn,s.form_factor,o.name AS operator,a.device_id,d.unique_identifier
    FROM sim_device_assignments a JOIN sim_cards s ON s.id=a.sim_id JOIN gps_devices d ON d.id=a.device_id
    LEFT JOIN mobile_operators o ON o.id=s.operator_id
    WHERE a.ended_at IS NULL AND a.device_id=ANY($1::bigint[]) ORDER BY s.id`, [devices.map(row => row.id)]);
  return { account, vehicles, devices, sims, selection: vehicleIds ? "selected" : "all" };
}

// Classifies the collected records (pure): included, excluded and blocked, with reasons.
function classify(data, scope) {
  const reseller = scope.resellerId != null;
  const included = { vehicles: [], gps_devices: [], sims: [], sim_assignments: [] };
  const excluded = [];
  const blocked = [];
  for (const row of data.vehicles) {
    if (row.archived) { excluded.push({ type: "vehicle", id: String(row.id), label: row.registration_number, reason: "Archived vehicle" }); continue; }
    included.vehicles.push({ name: row.name, registration_number: row.registration_number, make: row.make ?? "", model: row.model ?? "",
      gps_identifier: row.unique_identifier ?? "" });
  }
  for (const row of data.devices) {
    if (!row.unique_identifier?.trim()) {
      blocked.push({ type: "gps_device", id: String(row.id), label: row.device_name ?? `#${row.id}`, reason: "No tracker identifier is recorded, so it cannot be redirected or re-imported." });
      continue;
    }
    included.gps_devices.push({ unique_identifier: row.unique_identifier, device_name: row.device_name ?? "", manufacturer: row.manufacturer ?? "",
      model: row.model ?? "", serial_number: row.serial_number ?? "", device_type: row.device_type ?? "",
      _id: String(row.id), _vehicle: row.registration_number ?? null, _lifecycle: row.lifecycle_status, _provisioning: row.provisioning_status });
  }
  for (const row of data.sims) {
    if (reseller) {
      excluded.push({ type: "sim", id: String(row.id), label: row.label, reason: "SIM numbers stay masked for service providers (Decision 3). SNA Platform can export them." });
      continue;
    }
    included.sims.push({ label: row.label, iccid: row.iccid ?? "", imsi: row.imsi ?? "", msisdn: row.msisdn ?? "", operator: row.operator ?? "",
      form_factor: row.form_factor ?? "" });
    if (row.iccid && row.unique_identifier) included.sim_assignments.push({ iccid: row.iccid, gps_identifier: row.unique_identifier });
    else blocked.push({ type: "sim_assignment", id: String(row.id), label: row.label, reason: "The SIM has no ICCID, so its association cannot be re-imported." });
  }
  return { included, excluded, blocked };
}

const fingerprintOf = (data, result) => createHash("sha256").update(JSON.stringify([data.account.id, data.selection,
  result.included, result.excluded, result.blocked])).digest("hex");

function summary(data, result, scope) {
  const files = FILES.filter(file => file === "manifest" || (scope.resellerId == null || !file.startsWith("sim")));
  return {
    customer: { id: String(data.account.id), name: data.account.name, customerType: data.account.customer_type, status: data.account.status },
    selection: data.selection,
    counts: Object.fromEntries(Object.entries(result.included).map(([file, rows]) => [file, rows.length])),
    devices: result.included.gps_devices.map(row => ({ id: row._id, identifier: row.unique_identifier, manufacturer: row.manufacturer || null,
      model: row.model || null, vehicle: row._vehicle, lifecycleStatus: row._lifecycle, provisioningStatus: row._provisioning })),
    excluded: result.excluded, blocked: result.blocked, excludedFields: EXCLUDED_FIELDS, files,
    sourceUnchanged: "Exporting changes nothing. Vehicles, trackers and SIMs stay allocated and active until a separate, authorized action.",
    redirection: "Redirect each tracker separately (Redirection Assistance). Exporting does not redirect anything.",
    fingerprint: fingerprintOf(data, result),
  };
}

const safe = value => {
  const text = value == null ? "" : String(value);
  // Spreadsheet formula injection guard, as in report exports.
  return /^[\s\u0000-\u001f]*[=+\-@]/u.test(text) || /^[\t\r\n]/.test(text) ? "'" + text : text;
};
const field = value => { const text = safe(value); return /[",\r\n]/.test(text) ? `"${text.replaceAll("\"", "\"\"")}"` : text; };
const COLUMNS = {
  vehicles: ["name", "registration_number", "make", "model", "gps_identifier"],
  gps_devices: ["unique_identifier", "device_name", "manufacturer", "model", "serial_number", "device_type"],
  sims: ["label", "iccid", "imsi", "msisdn", "operator", "form_factor"],
  sim_assignments: ["iccid", "gps_identifier"],
};
function csv(file, rows) {
  return [COLUMNS[file].join(","), ...rows.map(row => COLUMNS[file].map(column => field(row[column])).join(","))].join("\r\n") + "\r\n";
}

async function record(db, scope, action, tenantId, details) {
  if (scope.resellerId != null) {
    await db.query(`INSERT INTO reseller_audit(reseller_id,reseller_admin_id,action,target_id,lifecycle_details) VALUES($1,$2,$3,$4,$5::jsonb)`,
      [scope.resellerId, scope.adminId, action, tenantId, JSON.stringify({ tenantId: String(tenantId), ...details })]);
  } else {
    await db.query(`INSERT INTO platform_audit_logs(platform_admin_id,action,resource_type,resource_id,details) VALUES($1,$2,'tenant',$3,$4::jsonb)`,
      [scope.adminId, action, tenantId, JSON.stringify(details)]);
  }
}

async function preview(scope, query) {
  const data = await collect(scope, query);
  const result = summary(data, classify(data, scope), scope);
  await record(pool, scope, "migration.outbound_previewed", data.account.id, { selection: data.selection, counts: result.counts, fingerprint: result.fingerprint });
  return result;
}

async function exportFile(scope, file, query) {
  if (!FILES.includes(file)) fail(400, "Unsupported export file.");
  if (scope.resellerId != null && file.startsWith("sim")) fail(403, "SIM numbers stay masked for service providers.");
  if (typeof query.fingerprint !== "string" || !/^[a-f0-9]{64}$/.test(query.fingerprint)) fail(400, "Preview the export first.");
  const data = await collect(scope, query);
  const classified = classify(data, scope);
  const result = summary(data, classified, scope);
  if (result.fingerprint !== query.fingerprint) fail(409, "The records changed after the preview. Preview again before exporting.");
  await record(pool, scope, "migration.outbound_exported", data.account.id, { file, selection: data.selection, counts: result.counts, fingerprint: result.fingerprint });
  if (file === "manifest") {
    const { devices, ...manifest } = result;
    return { type: "application/json; charset=utf-8", name: `outbound-${data.account.slug}-manifest.json`,
      body: JSON.stringify({ format: "sna-fleet-outbound-v1", generatedAt: new Date().toISOString(), ...manifest, deviceCount: devices.length }, null, 2) };
  }
  return { type: "text/csv; charset=utf-8", name: `outbound-${data.account.slug}-${file}.csv`, body: csv(file, classified.included[file]) };
}

module.exports = { OutboundError, parseQuery, classify, summary, csv, preview, exportFile, EXCLUDED_FIELDS, FILES };
