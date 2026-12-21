// MIG-01 / MIG-02 / MIG-04 under PO Decision 6 (Option B): vehicle import for one customer, with an optional
// tracker already allocated to that customer. Template, validation, duplicate and conflict detection, a
// preview that writes nothing, and an all-or-nothing execution with an idempotency key and a completion
// report. The rules are the customer's own: the same field limits, the tracking-capacity limit, and only
// verified trackers allocated to the customer, installed through the shared installation path with its
// history. Imports run under the operator's own identity (Platform administrator or the customer's
// Reseller). Development uses synthetic data only; no actual customer migration is performed.
const { createHash } = require("node:crypto");
const pool = require("../config/db");
const inventory = require("./gps-inventory.service");
const R = require("./resellers");
const traccar = require("./traccar.service");
const vehicleRepository = require("../repositories/vehicle.repository");
const { scopedLatestPositions } = require("./vehicle-telemetry");
const formats = require("./import-formats");

class ImportError extends Error { constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; } }
const fail = (status, message, extra) => { throw new ImportError(status, message, extra); };

const COLUMNS = [
  { key: "name", header: "name", max: 150, required: true, label: "Name" },
  { key: "registrationNumber", header: "registration_number", max: 50, label: "Registration number" },
  { key: "make", header: "make", max: 100, label: "Make" },
  { key: "model", header: "model", max: 100, label: "Model" },
  { key: "gpsIdentifier", header: "gps_identifier", max: 100, label: "GPS identifier" },
];
const LIMITS = Object.freeze({ maxRows: 500, maxBytes: 256 * 1024, maxXlsxBytes: formats.LIMITS.xlsxBytes });
const TEMPLATE = `${COLUMNS.map(column => column.header).join(",")}\r\n`;
const id = value => /^[1-9]\d{0,18}$/.test(String(value ?? "")) && BigInt(value) <= 9223372036854775807n ? String(value) : null;
const fold = value => value.toLowerCase();

// RFC 4180 CSV: quoted fields, doubled quotes, CRLF or LF. No formulas are evaluated; values are text.
function csvRecords(text) {
  if (typeof text !== "string" || !text.trim()) fail(400, "Provide the CSV content.");
  if (Buffer.byteLength(text, "utf8") > LIMITS.maxBytes) fail(413, "The file is larger than 256 KB. Split it into smaller imports.");
  const source = text.replace(/^\uFEFF/, "");
  const records = [];
  let record = [], field = "", quoted = false, index = 0;
  while (index < source.length) {
    const char = source[index];
    if (quoted) {
      if (char === "\"" && source[index + 1] === "\"") { field += "\""; index += 2; continue; }
      if (char === "\"") { quoted = false; index++; continue; }
      field += char; index++; continue;
    }
    if (char === "\"" && field === "") { quoted = true; index++; continue; }
    if (char === "\"") fail(400, `Line ${records.length + 1} has a quote inside an unquoted value.`);
    if (char === ",") { record.push(field); field = ""; index++; continue; }
    if (char === "\r" || char === "\n") {
      record.push(field); records.push(record); record = []; field = "";
      index += char === "\r" && source[index + 1] === "\n" ? 2 : 1;
      if (records.length > 10 * (LIMITS.maxRows + 1)) fail(413, `Import at most ${LIMITS.maxRows} vehicles at a time.`);
      continue;
    }
    field += char; index++;
  }
  if (quoted) fail(400, "A quoted value is not closed.");
  if (field !== "" || record.length) { record.push(field); records.push(record); }
  return records;
}

// WC-10: an Excel workbook (.xlsx, first worksheet, base64) read by the shared bounded C6 reader. Formulas
// contribute only their cached value; macro-enabled, encrypted and oversized workbooks are refused.
function xlsxRecords(base64) {
  try {
    return formats.parseXlsxRecords(base64, 10 * (LIMITS.maxRows + 1)).map(fields => fields.map(value => String(value ?? "")));
  } catch (error) {
    if (error instanceof formats.FormatError) fail(error.status, error.message);
    throw error;
  }
}

function parseCsv(text) {
  return rowsFrom(csvRecords(text));
}

// One request carries exactly one file: csv (text) or xlsx (base64). Both produce the same rows, so the
// preview fingerprint does not depend on the format.
function parseInput(body) {
  const given = ["csv", "xlsx"].filter(key => body[key] !== undefined);
  if (given.length !== 1) fail(400, "Provide one CSV or Excel (.xlsx) file.");
  return given[0] === "csv" ? parseCsv(body.csv) : rowsFrom(xlsxRecords(body.xlsx));
}

function rowsFrom(records) {
  // Row numbers are record positions with the header as row 1, as a spreadsheet shows them; blank rows are
  // skipped but keep their numbers.
  const lines = records.map((fields, index) => ({ fields, rowNumber: index + 1 })).filter(({ fields }) => fields.some(value => value.trim() !== ""));
  if (lines.length > LIMITS.maxRows + 1) fail(413, `Import at most ${LIMITS.maxRows} vehicles at a time.`);
  const header = (lines.shift()?.fields ?? []).map(value => value.trim().toLowerCase());
  const unknown = header.filter(name => !COLUMNS.some(column => column.header === name));
  if (unknown.length || new Set(header).size !== header.length || !header.includes("name")) {
    fail(400, `Use the template columns: ${COLUMNS.map(column => column.header).join(", ")}.`);
  }
  if (!lines.length) fail(400, "The file has no vehicles.");
  return lines.map(({ fields, rowNumber }) => {
    const row = { rowNumber, errors: [] };
    if (fields.length !== header.length) row.errors.push(`Expected ${header.length} values, found ${fields.length}.`);
    for (const column of COLUMNS) {
      const position = header.indexOf(column.header);
      const value = position < 0 ? "" : (fields[position] ?? "").trim();
      row[column.key] = value || null;
      if (column.required && !value) row.errors.push(`${column.label} is required.`);
      if (value.length > column.max) row.errors.push(`${column.label} is longer than ${column.max} characters.`);
      if (/[\u0000-\u001f\u007f]/.test(value)) row.errors.push(`${column.label} contains control characters.`);
    }
    return row;
  });
}

const fingerprint = (tenantId, rows) => createHash("sha256").update(JSON.stringify([String(tenantId),
  rows.map(row => COLUMNS.map(column => row[column.key]))])).digest("hex");

async function scope(db, actor, tenantId) {
  const { rows: [tenant] } = await db.query("SELECT id,name,status,reseller_id FROM tenants WHERE id=$1", [tenantId]);
  // Another reseller's customer is indistinguishable from a missing one.
  if (!tenant || (actor.actor === "reseller" && String(tenant.reseller_id) !== String(actor.resellerId))) fail(404, "Customer not found.");
  if (tenant.status !== "active") fail(409, "Imports need an active customer.");
  return tenant;
}

// Duplicates inside the file, conflicts with the customer's active vehicles, and tracker checks.
async function validate(db, tenantId, rows, lock = false) {
  const seen = { registrationNumber: new Map(), gpsIdentifier: new Map() };
  for (const row of rows) for (const key of ["registrationNumber", "gpsIdentifier"]) {
    if (!row[key]) continue;
    const first = seen[key].get(fold(row[key]));
    if (first) row.errors.push(`${key === "gpsIdentifier" ? "GPS identifier" : "Registration number"} repeats row ${first}.`);
    else seen[key].set(fold(row[key]), row.rowNumber);
  }
  const registrations = [...seen.registrationNumber.keys()];
  const { rows: existing } = registrations.length ? await db.query(`SELECT lower(registration_number) AS registration FROM vehicles
    WHERE tenant_id=$1 AND archived_at IS NULL AND lower(registration_number)=ANY($2::text[])`, [tenantId, registrations]) : { rows: [] };
  const taken = new Set(existing.map(row => row.registration));
  const identifiers = [...seen.gpsIdentifier.keys()];
  const { rows: devices } = identifiers.length ? await db.query(`SELECT id,traccar_device_id,lifecycle_status,provisioning_status,
      lower(btrim(unique_identifier)) AS identifier FROM gps_devices
    WHERE tenant_id=$1 AND lower(btrim(unique_identifier))=ANY($2::text[]) ORDER BY id ${lock ? "FOR UPDATE" : ""}`, [tenantId, identifiers]) : { rows: [] };
  const byIdentifier = new Map(devices.map(device => [device.identifier, device]));
  for (const row of rows) {
    if (row.registrationNumber && taken.has(fold(row.registrationNumber))) row.errors.push("An active vehicle already has this registration number.");
    if (!row.gpsIdentifier) continue;
    const device = byIdentifier.get(fold(row.gpsIdentifier));
    // A tracker outside the customer's allocation is reported the same way whether it exists or not.
    if (!device) row.errors.push("No tracker with this identifier is allocated to this customer.");
    else if (device.provisioning_status !== "provisioned" || !device.traccar_device_id) row.errors.push("The tracker's provisioning is not verified.");
    else if (device.lifecycle_status !== "reserved") row.errors.push("The tracker is already installed or unavailable.");
    else row.device = device;
  }
  const capacity = await inventory.trackingCapacity(db, tenantId);
  const problems = [];
  if (capacity.available !== null && rows.length > capacity.available) {
    problems.push(`The customer has ${capacity.available} vehicle ${capacity.available === 1 ? "slot" : "slots"} available; the file has ${rows.length} vehicles.`);
  }
  return { rows, problems, capacity };
}

const report = ({ rows, problems, capacity }) => ({
  rows: rows.map(row => ({ rowNumber: row.rowNumber, name: row.name, registrationNumber: row.registrationNumber, make: row.make,
    model: row.model, gpsIdentifier: row.gpsIdentifier, status: row.errors.length ? "error" : "ready", errors: row.errors })),
  problems,
  summary: { total: rows.length, ready: rows.filter(row => !row.errors.length).length, errors: rows.filter(row => row.errors.length).length,
    trackers: rows.filter(row => row.gpsIdentifier).length },
  capacity: { authorized: capacity.authorized, utilized: capacity.utilized, available: capacity.available },
});

async function preview(actor, tenantIdValue, input) {
  const tenantId = id(tenantIdValue);
  if (!tenantId) fail(400, "Choose a customer.");
  const tenant = await scope(pool, actor, tenantId);
  const rows = typeof input === "object" && input !== null ? parseInput(input) : parseCsv(input);
  const result = report(await validate(pool, tenantId, rows));
  return { customer: { id: String(tenant.id), name: tenant.name }, fingerprint: fingerprint(tenantId, rows),
    canImport: !result.problems.length && result.summary.errors === 0, ...result };
}

const keyColumn = actor => actor.actor === "platform" ? "platform_admin_id" : "reseller_admin_id";
async function storedReport(db, batch, replayed) {
  const { rows } = await db.query(`SELECT r.row_number,v.id AS vehicle_id,v.name,v.registration_number,d.unique_identifier
    FROM import_batch_rows r JOIN vehicles v ON v.id=r.vehicle_id LEFT JOIN gps_devices d ON d.id=r.gps_device_id
    WHERE r.batch_id=$1 ORDER BY r.row_number`, [batch.id]);
  return { id: String(batch.id), tenantId: String(batch.tenant_id), replayed, createdAt: batch.created_at, fingerprint: batch.fingerprint,
    summary: { total: batch.row_count, created: batch.created_count, trackersInstalled: batch.installed_count },
    rows: rows.map(row => ({ rowNumber: row.row_number, vehicleId: String(row.vehicle_id), name: row.name,
      registrationNumber: row.registration_number, gpsIdentifier: row.unique_identifier ?? null })) };
}

async function execute(actor, body) {
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some(key => !["tenantId", "csv", "xlsx", "idempotencyKey", "fingerprint"].includes(key))) {
    fail(400, "Invalid import request.");
  }
  const tenantId = id(body.tenantId);
  if (!tenantId) fail(400, "Choose a customer.");
  if (typeof body.idempotencyKey !== "string" || !/^[A-Za-z0-9_-]{16,100}$/.test(body.idempotencyKey)) fail(400, "Invalid idempotency key.");
  const rows = parseInput(body);
  const print = fingerprint(tenantId, rows);
  // The operator confirms the content they previewed; anything else is refused before any write.
  if (body.fingerprint !== undefined && body.fingerprint !== print) fail(409, "The file changed after the preview. Preview it again.");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const owner = actor.actor === "platform" ? actor.adminId : actor.adminId;
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`import:${keyColumn(actor)}:${owner}:${body.idempotencyKey}`]);
    if (actor.actor === "reseller") await R.lockReseller(client, { id: actor.adminId, resellerId: actor.resellerId, version: actor.tokenVersion });
    const { rows: [previous] } = await client.query(`SELECT * FROM import_batches WHERE ${keyColumn(actor)}=$1 AND idempotency_key=$2`, [owner, body.idempotencyKey]);
    if (previous) {
      if (previous.fingerprint !== print || String(previous.tenant_id) !== tenantId) fail(409, "This import key was already used for a different file.");
      const replay = await storedReport(client, previous, true);
      await client.query("COMMIT");
      return replay;
    }
    await client.query("SELECT id FROM tenants WHERE id=$1 FOR NO KEY UPDATE", [tenantId]);
    await scope(client, actor, tenantId);
    await inventory.lockTenant(client, tenantId);
    const checked = await validate(client, tenantId, rows, true);
    const result = report(checked);
    if (checked.problems.length || result.summary.errors) fail(422, "The import has errors. Nothing was imported.", { preview: { fingerprint: print, canImport: false, ...result } });
    const installer = actor.actor === "platform" ? { adminId: actor.adminId } : { resellerAdminId: actor.adminId };
    const created = [];
    for (const row of rows) {
      const vehicle = await vehicleRepository.createVehicle(tenantId, { name: row.name, registrationNumber: row.registrationNumber,
        make: row.make, model: row.model, traccarDeviceId: null }, client);
      if (row.device) {
        await inventory.setInstallationInTransaction(client, { tenantId, vehicleId: String(vehicle.id),
          traccarDeviceId: String(row.device.traccar_device_id), actor: installer });
      }
      created.push({ row, vehicle });
    }
    const { rows: [batch] } = await client.query(`INSERT INTO import_batches(tenant_id,entity,idempotency_key,fingerprint,platform_admin_id,
        reseller_id,reseller_admin_id,row_count,created_count,installed_count) VALUES($1,'vehicles',$2,$3,$4,$5,$6,$7,$7,$8) RETURNING *`,
    [tenantId, body.idempotencyKey, print, actor.actor === "platform" ? actor.adminId : null, actor.actor === "reseller" ? actor.resellerId : null,
      actor.actor === "reseller" ? actor.adminId : null, rows.length, created.filter(item => item.row.device).length]);
    for (const { row, vehicle } of created) {
      await client.query("INSERT INTO import_batch_rows(batch_id,row_number,vehicle_id,gps_device_id) VALUES($1,$2,$3,$4)",
        [batch.id, row.rowNumber, vehicle.id, row.device?.id ?? null]);
    }
    if (actor.actor === "reseller") {
      await client.query(`INSERT INTO reseller_audit(reseller_id,reseller_admin_id,action,target_id,lifecycle_details)
        VALUES($1,$2,'vehicles.imported',$3,$4::jsonb)`, [actor.resellerId, actor.adminId, batch.id,
        JSON.stringify({ tenantId, vehicles: rows.length, trackers: batch.installed_count })]);
    }
    const result2 = await storedReport(client, batch, false);
    await client.query("COMMIT");
    return result2;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (error.code === "23505") throw new ImportError(409, "A vehicle or tracker changed while importing. Preview the file again.");
    if (error instanceof inventory.InventoryError) throw new ImportError(error.status, error.message);
    throw error;
  } finally { client.release(); }
}

// MIG-04: the state of each imported vehicle now, from records and, where available, the provider's
// latest valid fix after installation. Without the provider, connection states are reported as unknown.
async function status(actor, batchIdValue) {
  const batchId = id(batchIdValue);
  if (!batchId) fail(400, "Invalid import.");
  const { rows: [batch] } = await pool.query(`SELECT b.*,t.reseller_id AS tenant_reseller FROM import_batches b JOIN tenants t ON t.id=b.tenant_id
    WHERE b.id=$1`, [batchId]);
  if (!batch || (actor.actor === "reseller" && String(batch.tenant_reseller) !== String(actor.resellerId))) fail(404, "Import not found.");
  const base = await storedReport(pool, batch, false);
  const { rows: vehicles } = await pool.query(`SELECT v.id,v.traccar_device_id,v.gps_installed_at,v.archived_at,r.gps_device_id,
      d.traccar_device_id AS imported_device FROM import_batch_rows r JOIN vehicles v ON v.id=r.vehicle_id
      LEFT JOIN gps_devices d ON d.id=r.gps_device_id WHERE r.batch_id=$1`, [batchId]);
  let latest = null;
  if (vehicles.some(vehicle => vehicle.gps_installed_at && !vehicle.archived_at)) {
    try { latest = scopedLatestPositions(await traccar.getPositions(), vehicles.filter(vehicle => !vehicle.archived_at)); } catch { latest = null; }
  }
  const state = new Map(vehicles.map(vehicle => {
    if (vehicle.archived_at) return [String(vehicle.id), "archived"];
    if (!vehicle.gps_installed_at) return [String(vehicle.id), vehicle.gps_device_id ? "tracker_removed" : "imported"];
    if (vehicle.gps_device_id && String(vehicle.traccar_device_id) !== String(vehicle.imported_device)) return [String(vehicle.id), "tracker_replaced"];
    if (!latest) return [String(vehicle.id), "connection_unknown"];
    return [String(vehicle.id), latest.has(String(vehicle.id)) ? "valid_fix" : "awaiting_connection"];
  }));
  const rows = base.rows.map(row => ({ ...row, state: state.get(row.vehicleId) }));
  const counts = rows.reduce((total, row) => ({ ...total, [row.state]: (total[row.state] ?? 0) + 1 }), {});
  return { ...base, provider: latest ? "available" : "unavailable", states: counts, rows };
}

async function list(actor, tenantIdValue) {
  const tenantId = id(tenantIdValue);
  if (!tenantId) fail(400, "Choose a customer.");
  await scope(pool, actor, tenantId).catch(error => { if (error.status === 409) return null; throw error; });
  const { rows } = await pool.query(`SELECT id,row_count,created_count,installed_count,created_at,
      (platform_admin_id IS NOT NULL) AS by_platform FROM import_batches WHERE tenant_id=$1 ORDER BY created_at DESC,id DESC LIMIT 50`, [tenantId]);
  return rows.map(row => ({ id: String(row.id), total: row.row_count, created: row.created_count, trackersInstalled: row.installed_count,
    createdAt: row.created_at, importedBy: row.by_platform ? "platform" : "reseller" }));
}

module.exports = { ImportError, COLUMNS, LIMITS, TEMPLATE, parseCsv, parseInput, preview, execute, status, list };
