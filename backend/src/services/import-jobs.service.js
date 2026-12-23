// C6: comprehensive import tools. Vehicles keep their all-or-nothing batches (vehicle-import.service, PO
// Decision 6); every other entity is imported through a staged job:
//   1. preview: the file (CSV or Excel) is parsed, columns are mapped, every row is validated against the
//      same rules as the manual action and against existing records; nothing is written;
//   2. execute: allowed only when the preview has no errors; the job and its rows are stored, then each row is
//      applied through the same service or rules as the manual action, in its own transaction;
//   3. retry: rows that failed (for example because a dependency was imported later) are applied again;
//      succeeded rows are final and never re-run.
// Imports run under the operator's identity (Platform administrator, or a Reseller administrator for an
// assigned customer). Invitations created by an import are never delivered by email from the import; the
// operator reissues each invitation when it should be sent. Synthetic data only in development.
const { createHash } = require("node:crypto");
const crypto = require("node:crypto");
const bcrypt = require("bcryptjs");
const pool = require("../config/db");
const R = require("./resellers");
const formats = require("./import-formats");
const { geometry } = require("./alert-geometry");
const sims = require("./sim-inventory.service");
const simAssignment = require("./sim-assignment.service");
const subscriptions = require("./tracking-subscriptions.service");

class ImportJobError extends Error { constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; } }
const fail = (status, message, extra) => { throw new ImportJobError(status, message, extra); };
const MAX_ROWS = 500;
const id = value => /^[1-9]\d{0,18}$/.test(String(value ?? "")) && BigInt(value) <= 9223372036854775807n ? String(value) : null;
const fold = value => String(value).trim().toLowerCase();

// Column types. Each returns [value, error].
const T = {
  text: (max, required = false) => ({ max, required, parse: value => [value] }),
  email: (required = true) => ({ max: 255, required, parse: value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? [value.toLowerCase()] : [null, "is not a valid email address"] }),
  pattern: (regex, max, required = false, clean = value => value) => ({ max, required,
    parse: value => regex.test(clean(value)) ? [clean(value)] : [null, "has an invalid format"] }),
  choice: (values, required = false) => ({ max: 40, required, parse: value => {
    const match = values.find(item => item === value.toLowerCase());
    return match ? [match] : [null, `must be one of: ${values.join(", ")}`];
  } }),
  integer: (min, max, required = false) => ({ max: 12, required, parse: value => {
    const number = Number(value);
    return /^-?\d+$/.test(value) && number >= min && number <= max ? [number] : [null, `must be a whole number from ${min} to ${max}`];
  } }),
  decimal: (min, max, required = false) => ({ max: 30, required, parse: value => {
    const number = Number(value);
    return /^-?\d+(\.\d+)?$/.test(value) && number >= min && number <= max ? [number] : [null, `must be a number from ${min} to ${max}`];
  } }),
  boolean: (required = false) => ({ max: 5, required, parse: value => {
    const text = value.toLowerCase();
    if (["true", "yes", "1", "y"].includes(text)) return [true];
    if (["false", "no", "0", "n"].includes(text)) return [false];
    return [null, "must be yes or no"];
  } }),
  date: (required = false) => ({ max: 10, required, parse: value => {
    const text = formats.excelSerialDate(value) ?? value;
    const date = new Date(`${text}T00:00:00Z`);
    return /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === text
      ? [text] : [null, "must be a date (YYYY-MM-DD)"];
  } }),
  // WC-10: polygon vertices as "latitude,longitude" pairs separated by semicolons (or "|"). A closing vertex
  // equal to the first is accepted and dropped. Geometry (3 to 100 distinct points, not collinear, not
  // self-intersecting, less than 180 degrees of longitude) is checked by the same rules as the geofence editor.
  polygon: (max = 4000) => ({ max, required: false, parse: value => {
    const parts = value.split(/[;|]/).map(part => part.trim()).filter(Boolean);
    const vertices = [];
    for (const part of parts) {
      const match = part.match(/^(-?\d{1,2}(?:\.\d{1,10})?)\s*[,\s]\s*(-?\d{1,3}(?:\.\d{1,10})?)$/);
      if (!match) return [null, `has an invalid coordinate "${part.slice(0, 40)}" (use latitude,longitude pairs separated by semicolons)`];
      const point = [Number(match[1]), Number(match[2])];
      if (Math.abs(point[0]) > 90 || Math.abs(point[1]) > 180) return [null, `has a coordinate out of range "${part.slice(0, 40)}"`];
      vertices.push(point);
    }
    if (vertices.length > 1 && vertices[0].join(",") === vertices.at(-1).join(",")) vertices.pop();
    if (vertices.length < 3) return [null, "needs at least 3 distinct points"];
    if (vertices.length > 100) return [null, "has more than 100 points"];
    return geometry({ type: "polygon", vertices }) ? [vertices]
      : [null, "is not a valid area (repeated points, a straight line, crossing edges or wider than 180 degrees)"];
  } }),
  list: (max, item = 50) => ({ max, required: false, parse: value => {
    const items = [...new Set(value.split(/[;|]/).map(part => part.trim()).filter(Boolean))];
    return items.every(part => part.length <= item) && items.length <= 200 ? [items] : [null, "has an invalid list"];
  } }),
};

// Reseller-only and Platform-only rules are enforced per entity; tenant entities need a customer in scope.
const ENTITIES = {
  customers: {
    label: "Customers", scope: "platform", actors: ["platform", "reseller"], order: 1,
    columns: { name: T.text(150, true), slug: T.pattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 100, true, value => value.toLowerCase()),
      customer_type: T.choice(["business", "personal"], true), email: T.email(false), phone: T.text(30),
      admin_full_name: T.text(150, true), admin_email: T.email(true) },
    unique: ["slug"],
  },
  sims: {
    label: "SIM cards", scope: "platform", actors: ["platform"], order: 2,
    columns: { label: T.text(150, true), iccid: T.pattern(/^\d{18,22}$/, 30, false, value => value.replace(/[\s-]/g, "")),
      imsi: T.pattern(/^\d{5,15}$/, 15), msisdn: T.pattern(/^\+?\d{5,15}$/, 20, false, value => value.replace(/[\s-]/g, "")),
      operator: T.text(150), form_factor: T.choice(["physical", "esim"]), notes: T.text(2000) },
    unique: ["iccid", "msisdn"],
  },
  gps_devices: {
    label: "GPS devices", scope: "platform", actors: ["platform"], order: 3,
    columns: { unique_identifier: T.text(100, true), device_name: T.text(150), manufacturer: T.text(100), model: T.text(100),
      serial_number: T.text(100), device_type: T.text(100), purchase_date: T.date(), purchase_reference: T.text(150), notes: T.text(2000) },
    unique: ["unique_identifier"],
  },
  sim_assignments: {
    label: "SIM to GPS associations", scope: "platform", actors: ["platform"], order: 4, dependsOn: ["sims", "gps_devices"],
    columns: { iccid: T.pattern(/^\d{18,22}$/, 30, true, value => value.replace(/[\s-]/g, "")), gps_identifier: T.text(100, true),
      reason: T.text(500) },
    unique: ["iccid", "gps_identifier"],
  },
  drivers: {
    label: "Drivers", scope: "tenant", actors: ["platform", "reseller"], order: 6, business: true,
    columns: { full_name: T.text(150, true), phone: T.text(30), license_number: T.text(50) },
    unique: ["license_number"],
  },
  geofences: {
    label: "Geofences", scope: "tenant", actors: ["platform", "reseller"], order: 7, dependsOn: ["vehicles"],
    // A circle (latitude, longitude, radius_m) or a polygon (polygon); shape may name which one is meant.
    columns: { name: T.text(100, true), description: T.text(500), shape: T.choice(["circle", "polygon"]),
      latitude: T.decimal(-90, 90), longitude: T.decimal(-180, 180), radius_m: T.integer(10, 100000), polygon: T.polygon(),
      enabled: T.boolean(), vehicle_registrations: T.list(4000) },
    unique: ["name"],
  },
  alert_rules: {
    label: "Alert rules", scope: "tenant", actors: ["platform", "reseller"], order: 8, dependsOn: ["vehicles"],
    columns: { name: T.text(100, true), type: T.choice(["overspeed", "offline", "online", "ignition_on", "ignition_off", "low_battery", "power_disconnected"], true),
      severity: T.choice(["info", "warning", "critical"], true), threshold: T.integer(1, 10080, true), cooldown_seconds: T.integer(0, 86400),
      in_app: T.boolean(), email: T.boolean(), enabled: T.boolean(), vehicle_registration: T.text(50), group_name: T.text(100), description: T.text(500) },
    unique: ["name"],
  },
  users: {
    label: "Users (invitations)", scope: "tenant", actors: ["platform", "reseller"], order: 9, business: true,
    columns: { full_name: T.text(150, true), email: T.email(true), role: T.choice(["tenant_admin", "manager", "viewer"], true) },
    unique: ["email"],
  },
  tracking_subscriptions: {
    label: "GPS tracking subscriptions", scope: "tenant", actors: ["platform", "reseller"], order: 10, dependsOn: ["vehicles"],
    // prepaid_until and prepaid_reference record service the customer already paid for (WC-D09, Platform only).
    columns: { gps_identifier: T.text(100, true), starts_on: T.date(true), term_ends_on: T.date(), reason: T.text(500),
      prepaid_until: T.date(), prepaid_reference: T.text(200) },
    unique: ["gps_identifier"],
  },
};
// Recommended dependency order across all import types (vehicles use their own import, MIG-01).
const ORDER = ["customers", "sims", "gps_devices", "sim_assignments", "vehicles", "drivers", "geofences", "alert_rules", "users", "tracking_subscriptions"];

function definition(entity, actor) {
  const def = Object.hasOwn(ENTITIES, entity) ? ENTITIES[entity] : null;
  if (!def) fail(400, "Choose what to import.");
  if (!def.actors.includes(actor.actor)) fail(403, "This import is available to SNA Platform administrators only.");
  return def;
}

const template = entity => `${Object.keys(ENTITIES[entity].columns).join(",")}\r\n`;

function catalog(actor) {
  return { order: ORDER, limits: { rows: MAX_ROWS, csvBytes: formats.LIMITS.csvBytes, xlsxBytes: formats.LIMITS.xlsxBytes },
    entities: Object.entries(ENTITIES).filter(([, def]) => def.actors.includes(actor.actor)).map(([key, def]) => ({
      key, label: def.label, scope: def.scope, dependsOn: def.dependsOn ?? [], businessOnly: Boolean(def.business),
      columns: Object.entries(def.columns).map(([name, type]) => ({ name, required: type.required })) })) };
}

// Turns raw records into typed rows using the header (after the operator's column mapping).
function rowsFrom(def, records, mapping) {
  if (mapping !== undefined && (mapping === null || typeof mapping !== "object" || Array.isArray(mapping) || Object.keys(mapping).length > 50 ||
      Object.entries(mapping).some(([from, to]) => typeof from !== "string" || from.length > 100 || (to !== null && !Object.hasOwn(def.columns, to))))) {
    fail(400, "Invalid column mapping.");
  }
  const normal = value => String(value ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  const lines = records.map((fields, index) => ({ fields, rowNumber: index + 1 })).filter(({ fields }) => fields.some(value => String(value).trim() !== ""));
  const headerLine = lines.shift();
  if (!headerLine) fail(400, "The file is empty.");
  const map = Object.fromEntries(Object.entries(mapping ?? {}).map(([from, to]) => [normal(from), to]));
  const header = headerLine.fields.map(value => Object.hasOwn(map, normal(value)) ? map[normal(value)] : normal(value));
  const detected = headerLine.fields.map(value => String(value).trim());
  const unknown = header.filter(name => name !== null && !Object.hasOwn(def.columns, name));
  const used = header.filter(name => name !== null);
  const missing = Object.entries(def.columns).filter(([name, type]) => type.required && !used.includes(name)).map(([name]) => name);
  if (unknown.length || missing.length || new Set(used).size !== used.length) {
    fail(400, `Map the file's columns to the template: ${Object.keys(def.columns).join(", ")}.`, { detectedColumns: detected, unknown, missing });
  }
  if (!lines.length) fail(400, "The file has no data rows.");
  if (lines.length > MAX_ROWS) fail(413, `Import at most ${MAX_ROWS} rows at a time.`);
  return lines.map(({ fields, rowNumber }) => {
    const row = { rowNumber, values: {}, errors: [] };
    Object.defineProperty(row, "raw", { value: {}, enumerable: false });
    if (fields.length > header.length && fields.slice(header.length).some(value => String(value).trim())) row.errors.push("The row has more values than columns.");
    for (const [name, type] of Object.entries(def.columns)) {
      const position = header.indexOf(name);
      const raw = position < 0 ? "" : String(fields[position] ?? "").trim();
      row.raw[name] = Boolean(raw);
      if (!raw) { row.values[name] = null; if (type.required) row.errors.push(`${name} is required.`); continue; }
      if (raw.length > type.max) { row.values[name] = null; row.errors.push(`${name} is longer than ${type.max} characters.`); continue; }
      if (/[\u0000-\u001f\u007f]/.test(raw)) { row.values[name] = null; row.errors.push(`${name} contains control characters.`); continue; }
      const [value, error] = type.parse(raw);
      row.values[name] = value ?? null;
      if (error) row.errors.push(`${name} ${error}.`);
    }
    return row;
  });
}

async function customerScope(db, actor, tenantIdValue, def, lock = false) {
  const tenantId = id(tenantIdValue);
  if (!tenantId) fail(400, "Choose a customer.");
  const { rows: [tenant] } = await db.query(`SELECT id,name,status,customer_type,reseller_id FROM tenants WHERE id=$1 ${lock ? "FOR SHARE" : ""}`, [tenantId]);
  if (!tenant || (actor.actor === "reseller" && String(tenant.reseller_id) !== String(actor.resellerId))) fail(404, "Customer not found.");
  if (tenant.status !== "active") fail(409, "Imports need an active customer.");
  if (def.business && tenant.customer_type !== "business") fail(409, "This import is available for Business customers only.");
  return tenant;
}

// Duplicate detection inside the file.
function duplicates(def, rows) {
  for (const key of def.unique ?? []) {
    const seen = new Map();
    for (const row of rows) {
      const value = row.values[key];
      if (value == null) continue;
      const first = seen.get(fold(value));
      if (first) row.errors.push(`${key} repeats row ${first}.`);
      else seen.set(fold(value), row.rowNumber);
    }
  }
}

const any = (values) => values.filter(value => value != null).map(fold);

// Which geometry a geofence row describes; records an error when it is missing, mixed or incomplete.
// Values that failed to parse are null and already carry their own error.
function fenceShape(row) {
  const v = row.values;
  const raw = row.raw ?? {};
  const hasCircle = ["latitude", "longitude", "radius_m"].some(key => v[key] != null || raw[key]);
  const hasPolygon = v.polygon != null || Boolean(raw.polygon);
  const shape = v.shape ?? (hasPolygon && !hasCircle ? "polygon" : hasCircle && !hasPolygon ? "circle" : null);
  if (!shape) {
    row.errors.push(hasPolygon ? "Give either a circle (latitude, longitude, radius_m) or a polygon, not both."
      : "Give a circle (latitude, longitude, radius_m) or a polygon.");
    return null;
  }
  if (shape === "circle") {
    if (hasPolygon) row.errors.push("A circle geofence must not include a polygon.");
    for (const key of ["latitude", "longitude", "radius_m"]) if (!raw[key]) row.errors.push(`${key} is required for a circle.`);
  } else {
    if (hasCircle) row.errors.push("A polygon geofence must not include latitude, longitude or radius_m.");
    if (!raw.polygon) row.errors.push("polygon is required for a polygon geofence.");
  }
  return shape;
}

// Checks against existing records. The same checks run again when each row is applied.
const CHECKS = {
  async customers(db, rows) {
    const { rows: taken } = await db.query("SELECT lower(slug) AS slug FROM tenants WHERE lower(slug)=ANY($1::text[])", [any(rows.map(row => row.values.slug))]);
    const slugs = new Set(taken.map(row => row.slug));
    for (const row of rows) if (row.values.slug && slugs.has(fold(row.values.slug))) row.errors.push("A customer with this slug already exists.");
  },
  async sims(db, rows) {
    const { rows: taken } = await db.query("SELECT iccid,msisdn FROM sim_cards WHERE iccid=ANY($1::text[]) OR msisdn=ANY($2::text[])",
      [any(rows.map(row => row.values.iccid)), any(rows.map(row => row.values.msisdn))]);
    const operators = any(rows.map(row => row.values.operator));
    const { rows: found } = operators.length ? await db.query("SELECT id,lower(name) AS name,is_active FROM mobile_operators WHERE lower(name)=ANY($1::text[])", [operators]) : { rows: [] };
    for (const row of rows) {
      if (row.values.iccid && taken.some(item => item.iccid === row.values.iccid)) row.errors.push("A SIM with this ICCID already exists.");
      if (row.values.msisdn && taken.some(item => item.msisdn === row.values.msisdn)) row.errors.push("A SIM with this MSISDN already exists.");
      if (row.values.operator) {
        const matches = found.filter(item => item.name === fold(row.values.operator) && item.is_active);
        if (matches.length !== 1) row.errors.push(matches.length ? "The operator name is ambiguous." : "No active operator has this name.");
        else row.values.operator_id = String(matches[0].id);
      }
    }
  },
  async gps_devices(db, rows) {
    // GPS-IMEI-UNIQUE-01: the same platform-wide check as single registrations, including devices whose identifier
    // exists only in Traccar (one Traccar lookup per file; an unavailable Traccar stops the preview).
    const inventory = require("./gps-inventory.service");
    let set;
    try {
      set = await inventory.registeredIdentifiers(rows.map(row => row.values.unique_identifier), { db });
    } catch (error) {
      if (error instanceof inventory.InventoryError) fail(error.status, error.message);
      throw error;
    }
    for (const row of rows) if (row.values.unique_identifier && set.has(fold(row.values.unique_identifier))) row.errors.push(inventory.DUPLICATE_IDENTIFIER);
  },
  async sim_assignments(db, rows) {
    const { rows: simRows } = await db.query(`SELECT s.id,s.iccid,EXISTS(SELECT 1 FROM sim_device_assignments a WHERE a.sim_id=s.id AND a.ended_at IS NULL) AS assigned
      FROM sim_cards s WHERE s.iccid=ANY($1::text[])`, [any(rows.map(row => row.values.iccid))]);
    const { rows: devices } = await db.query(`SELECT d.id,lower(btrim(d.unique_identifier)) AS identifier,
      EXISTS(SELECT 1 FROM sim_device_assignments a WHERE a.device_id=d.id AND a.ended_at IS NULL) AS has_sim
      FROM gps_devices d WHERE lower(btrim(d.unique_identifier))=ANY($1::text[])`, [any(rows.map(row => row.values.gps_identifier))]);
    for (const row of rows) {
      const sim = simRows.find(item => item.iccid === row.values.iccid);
      const device = devices.find(item => item.identifier === fold(row.values.gps_identifier ?? ""));
      if (row.values.iccid && !sim) row.errors.push("No SIM has this ICCID. Import the SIM cards first.");
      else if (sim?.assigned) row.errors.push("The SIM is already assigned to a GPS device.");
      if (row.values.gps_identifier && !device) row.errors.push("No GPS device has this identifier. Import the GPS devices first.");
      else if (device?.has_sim) row.errors.push("The GPS device already has a SIM.");
    }
  },
  async drivers(db, rows, tenant) {
    const { rows: taken } = await db.query("SELECT lower(btrim(license_number)) AS licence FROM drivers WHERE tenant_id=$1 AND lower(btrim(license_number))=ANY($2::text[])",
      [tenant.id, any(rows.map(row => row.values.license_number))]);
    const set = new Set(taken.map(row => row.licence));
    for (const row of rows) if (row.values.license_number && set.has(fold(row.values.license_number))) row.errors.push("A driver with this licence number already exists.");
  },
  async geofences(db, rows, tenant) {
    const { rows: taken } = await db.query("SELECT lower(name) AS name FROM alert_geofences WHERE tenant_id=$1 AND lower(name)=ANY($2::text[])",
      [tenant.id, any(rows.map(row => row.values.name))]);
    const registrations = rows.flatMap(row => row.values.vehicle_registrations ?? []);
    const { rows: vehicles } = registrations.length ? await db.query(`SELECT id,lower(registration_number) AS registration FROM vehicles
      WHERE tenant_id=$1 AND archived_at IS NULL AND lower(registration_number)=ANY($2::text[])`, [tenant.id, any(registrations)]) : { rows: [] };
    for (const row of rows) {
      if (row.values.name && taken.some(item => item.name === fold(row.values.name))) row.errors.push("A geofence with this name already exists.");
      const missing = (row.values.vehicle_registrations ?? []).filter(reg => !vehicles.some(item => item.registration === fold(reg)));
      if (missing.length) row.errors.push(`No active vehicle has registration ${missing.slice(0, 3).join(", ")}. Import the vehicles first.`);
      const shape = fenceShape(row);
      if (shape === "circle" && row.values.latitude != null && row.values.longitude != null && row.values.radius_m != null &&
          !geometry({ type: "circle", center: [row.values.latitude, row.values.longitude], radius: row.values.radius_m })) row.errors.push("The geofence area is not valid.");
    }
  },
  async alert_rules(db, rows, tenant) {
    const { rows: taken } = await db.query("SELECT lower(name) AS name FROM alert_rules WHERE tenant_id=$1 AND lower(name)=ANY($2::text[])",
      [tenant.id, any(rows.map(row => row.values.name))]);
    const { rows: vehicles } = await db.query("SELECT lower(registration_number) AS registration FROM vehicles WHERE tenant_id=$1 AND archived_at IS NULL AND lower(registration_number)=ANY($2::text[])",
      [tenant.id, any(rows.map(row => row.values.vehicle_registration))]);
    const { rows: groups } = await db.query("SELECT lower(name) AS name FROM vehicle_groups WHERE tenant_id=$1 AND lower(name)=ANY($2::text[])",
      [tenant.id, any(rows.map(row => row.values.group_name))]);
    for (const row of rows) {
      const v = row.values;
      if (v.name && taken.some(item => item.name === fold(v.name))) row.errors.push("An alert rule with this name already exists.");
      if (v.vehicle_registration && v.group_name) row.errors.push("Use either vehicle_registration or group_name, not both.");
      if (v.vehicle_registration && !vehicles.some(item => item.registration === fold(v.vehicle_registration))) row.errors.push("No active vehicle has this registration. Import the vehicles first.");
      if (v.group_name && !groups.some(item => item.name === fold(v.group_name))) row.errors.push("No vehicle group has this name.");
      const limit = v.type === "overspeed" ? 500 : v.type === "offline" ? 10080 : 100;
      if (v.threshold != null && v.threshold > limit) row.errors.push(`threshold must be at most ${limit} for ${v.type}.`);
    }
  },
  async users(db, rows, tenant) {
    const { rows: taken } = await db.query("SELECT lower(email) AS email FROM users WHERE tenant_id=$1 AND lower(email)=ANY($2::text[])",
      [tenant.id, any(rows.map(row => row.values.email))]);
    for (const row of rows) if (row.values.email && taken.some(item => item.email === row.values.email)) row.errors.push("A user with this email already exists for this customer.");
  },
  async tracking_subscriptions(db, rows, tenant, actor) {
    const { rows: devices } = await db.query(`SELECT d.id,lower(btrim(d.unique_identifier)) AS identifier,
      EXISTS(SELECT 1 FROM tracking_subscriptions s WHERE s.device_id=d.id AND s.status<>'cancelled') AS subscribed
      FROM gps_devices d WHERE d.tenant_id=$1 AND lower(btrim(d.unique_identifier))=ANY($2::text[])`, [tenant.id, any(rows.map(row => row.values.gps_identifier))]);
    for (const row of rows) {
      const device = devices.find(item => item.identifier === fold(row.values.gps_identifier ?? ""));
      if (row.values.gps_identifier && !device) row.errors.push("No GPS device with this identifier belongs to this customer.");
      else if (device?.subscribed) row.errors.push("The GPS device already has a tracking subscription.");
      else if (device) row.values.device_id = String(device.id);
      if (row.values.term_ends_on && row.values.starts_on && row.values.term_ends_on < row.values.starts_on) row.errors.push("term_ends_on must not be before starts_on.");
      const { prepaid_until: until, prepaid_reference: reference } = row.values;
      if (until || reference) {
        if (actor?.actor !== "platform") row.errors.push("Only SNA can record a prepaid entitlement.");
        else if (!until || !reference || reference.length < 3) row.errors.push("prepaid_until and prepaid_reference (at least 3 characters) must be given together.");
        else if (row.values.starts_on && until < row.values.starts_on) row.errors.push("prepaid_until must not be before starts_on.");
        else if (row.values.term_ends_on && until > row.values.term_ends_on) row.errors.push("prepaid_until must not be after term_ends_on.");
      }
    }
  },
};

const fingerprint = (entity, tenantId, rows) => createHash("sha256").update(JSON.stringify([entity, tenantId ?? null,
  rows.map(row => [row.rowNumber, row.values])])).digest("hex");

async function analyse(actor, body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) fail(400, "Invalid import request.");
  const def = definition(body.entity, actor);
  const tenant = def.scope === "tenant" ? await customerScope(pool, actor, body.tenantId, def) : null;
  if (def.scope === "platform" && body.tenantId != null) fail(400, "This import does not belong to a customer.");
  let records;
  try { records = formats.readRecords(body.format, body.content, MAX_ROWS * 4); } catch (error) {
    if (error instanceof formats.FormatError) fail(error.status, error.message);
    throw error;
  }
  const rows = rowsFrom(def, records, body.mapping);
  duplicates(def, rows);
  await CHECKS[body.entity](pool, rows, tenant, actor);
  return { def, tenant, rows };
}

const reportRows = rows => rows.map(row => ({ rowNumber: row.rowNumber, values: Object.fromEntries(Object.entries(row.values).filter(([key]) => !["operator_id", "device_id"].includes(key))),
  status: row.errors.length ? "error" : "ready", errors: row.errors }));

async function preview(actor, body) {
  const allowed = ["entity", "tenantId", "format", "content", "mapping", "fileName"];
  if (body && Object.keys(body).some(key => !allowed.includes(key))) fail(400, "Invalid import request.");
  const { def, tenant, rows } = await analyse(actor, body);
  const errors = rows.filter(row => row.errors.length).length;
  return { entity: body.entity, label: def.label, customer: tenant ? { id: String(tenant.id), name: tenant.name } : null,
    fingerprint: fingerprint(body.entity, tenant?.id, rows), canImport: errors === 0,
    summary: { total: rows.length, ready: rows.length - errors, errors }, dependsOn: def.dependsOn ?? [], rows: reportRows(rows) };
}

// Operator contexts for the services that are reused row by row.
const ctxFor = actor => actor.actor === "platform"
  ? { platform: true, adminId: actor.adminId }
  : { platform: false, session: { id: actor.adminId, resellerId: actor.resellerId, version: actor.tokenVersion } };

async function tx(work) {
  const client = await pool.connect();
  try { await client.query("BEGIN"); const result = await work(client); await client.query("COMMIT"); return result; }
  catch (error) { await client.query("ROLLBACK").catch(() => {}); throw error; }
  finally { client.release(); }
}

// Every tenant-scoped row revalidates the operator and the customer inside its own transaction.
async function tenantTx(job, actor, work) {
  return tx(async client => {
    if (actor.actor === "reseller") await R.lockReseller(client, ctxFor(actor).session);
    await customerScope(client, actor, job.tenant_id, ENTITIES[job.entity], true);
    return work(client);
  });
}
async function resellerAudit(client, actor, action, target, details) {
  if (actor.actor !== "reseller") return;
  await client.query(`INSERT INTO reseller_audit(reseller_id,reseller_admin_id,action,target_id,lifecycle_details) VALUES($1,$2,$3,$4,$5::jsonb)`,
    [actor.resellerId, actor.adminId, action, target, JSON.stringify(details)]);
}

// Invokes an Express handler in process and returns its status and body (reuses route-level logic as is).
async function invoke(handler, req) {
  return new Promise((resolve, reject) => {
    const res = { statusCode: 200, set() { return this; }, status(code) { this.statusCode = code; return this; },
      json(body) { resolve({ status: this.statusCode, body }); return this; }, sendStatus(code) { resolve({ status: code, body: null }); return this; } };
    Promise.resolve(handler(req, res)).catch(reject);
  });
}

const APPLY = {
  async customers(job, actor, v) {
    const { onboard } = require("../routes/platform-onboarding.routes");
    const ctx = ctxFor(actor);
    const req = { body: { name: v.name, slug: v.slug, email: v.email, phone: v.phone, adminFullName: v.admin_full_name, adminEmail: v.admin_email,
      customer_type: v.customer_type }, importJob: job.id, ...(ctx.platform ? { platformAuth: { adminId: ctx.adminId } } : { resellerAuth: ctx.session }) };
    const { status, body } = await invoke(onboard, req);
    if (status !== 201) fail(status, body?.message ?? "The customer could not be created.");
    return body.tenant.id;
  },
  async sims(job, actor, v) {
    const sim = await sims.saveSim(null, { label: v.label, ...(v.iccid && { iccid: v.iccid }), ...(v.imsi && { imsi: v.imsi }),
      ...(v.msisdn && { msisdn: v.msisdn }), ...(v.operator_id && { operatorId: v.operator_id }), formFactor: v.form_factor ?? "physical",
      ...(v.notes && { notes: v.notes }) }, actor.adminId);
    return sim.id;
  },
  async gps_devices(job, actor, v) {
    const { inventory } = require("../routes/platform-device.routes");
    const fields = inventory.details(Object.fromEntries(Object.entries({ uniqueId: v.unique_identifier, deviceName: v.device_name, manufacturer: v.manufacturer,
      model: v.model, serialNumber: v.serial_number, deviceType: v.device_type, purchaseDate: v.purchase_date, purchaseReference: v.purchase_reference,
      notes: v.notes }).filter(([, value]) => value != null)));
    const device = await inventory.register(fields, { adminId: actor.adminId });
    return device.id;
  },
  async sim_assignments(job, actor, v) {
    const { rows: [sim] } = await pool.query("SELECT id FROM sim_cards WHERE iccid=$1", [v.iccid]);
    const { rows: [device] } = await pool.query("SELECT id FROM gps_devices WHERE lower(btrim(unique_identifier))=lower(btrim($1))", [v.gps_identifier]);
    if (!sim) fail(404, "No SIM has this ICCID.");
    if (!device) fail(404, "No GPS device has this identifier.");
    await simAssignment.changeAssignment(String(sim.id), { action: "assign", deviceId: String(device.id), expectedAssignmentId: null, reason: v.reason ?? `Import job ${job.id}` }, actor.adminId);
    const { rows: [assignment] } = await pool.query("SELECT id FROM sim_device_assignments WHERE sim_id=$1 AND ended_at IS NULL", [sim.id]);
    return assignment.id;
  },
  async drivers(job, actor, v) {
    return tenantTx(job, actor, async client => {
      if (v.license_number && (await client.query("SELECT 1 FROM drivers WHERE tenant_id=$1 AND lower(btrim(license_number))=lower(btrim($2))", [job.tenant_id, v.license_number])).rowCount) {
        fail(409, "A driver with this licence number already exists.");
      }
      const { rows: [driver] } = await client.query("INSERT INTO drivers(tenant_id,full_name,phone,license_number) VALUES($1,$2,$3,$4) RETURNING id",
        [job.tenant_id, v.full_name, v.phone, v.license_number]);
      await resellerAudit(client, actor, "driver.created", driver.id, { tenantId: String(job.tenant_id), importJobId: String(job.id) });
      return driver.id;
    });
  },
  async geofences(job, actor, v) {
    return tenantTx(job, actor, async client => {
      if ((await client.query("SELECT 1 FROM alert_geofences WHERE tenant_id=$1 AND lower(name)=lower($2)", [job.tenant_id, v.name])).rowCount) fail(409, "A geofence with this name already exists.");
      const shape = v.polygon ? geometry({ type: "polygon", vertices: v.polygon })
        : geometry({ type: "circle", center: [v.latitude, v.longitude], radius: v.radius_m });
      if (!shape) fail(400, "The geofence area is not valid.");
      const registrations = (v.vehicle_registrations ?? []).map(fold);
      const { rows: vehicles } = registrations.length ? await client.query(`SELECT id FROM vehicles WHERE tenant_id=$1 AND archived_at IS NULL
        AND lower(registration_number)=ANY($2::text[]) FOR SHARE`, [job.tenant_id, registrations]) : { rows: [] };
      if (vehicles.length !== registrations.length) fail(409, "One or more vehicles are unavailable.");
      const { rows: [fence] } = await client.query("INSERT INTO alert_geofences(tenant_id,name,description,geometry,enabled) VALUES($1,$2,$3,$4,$5) RETURNING id",
        [job.tenant_id, v.name, v.description ?? "", shape, v.enabled ?? true]);
      if (vehicles.length) await client.query("INSERT INTO alert_geofence_vehicles(tenant_id,geofence_id,vehicle_id) SELECT $1,$2,unnest($3::bigint[])",
        [job.tenant_id, fence.id, vehicles.map(vehicle => vehicle.id)]);
      await client.query("INSERT INTO alert_config_audit(tenant_id,actor_id,action,target_id) VALUES($1,NULL,'geofence_created',$2)", [job.tenant_id, fence.id]);
      await resellerAudit(client, actor, "customer_alerts.geofence_created", fence.id, { tenantId: String(job.tenant_id), importJobId: String(job.id) });
      return fence.id;
    });
  },
  async alert_rules(job, actor, v) {
    return tenantTx(job, actor, async client => {
      if ((await client.query("SELECT 1 FROM alert_rules WHERE tenant_id=$1 AND lower(name)=lower($2)", [job.tenant_id, v.name])).rowCount) fail(409, "An alert rule with this name already exists.");
      const vehicle = v.vehicle_registration ? (await client.query(`SELECT id FROM vehicles WHERE tenant_id=$1 AND archived_at IS NULL
        AND lower(registration_number)=lower($2) FOR KEY SHARE`, [job.tenant_id, v.vehicle_registration])).rows[0] : null;
      const group = v.group_name ? (await client.query("SELECT id FROM vehicle_groups WHERE tenant_id=$1 AND lower(name)=lower($2) FOR KEY SHARE", [job.tenant_id, v.group_name])).rows[0] : null;
      if ((v.vehicle_registration && !vehicle) || (v.group_name && !group)) fail(409, "Vehicle or group is unavailable.");
      const { rows: [rule] } = await client.query(`INSERT INTO alert_rules(tenant_id,name,type,severity,enabled,in_app,cooldown,threshold,vehicle_id,group_id,email,description)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`, [job.tenant_id, v.name, v.type, v.severity, v.enabled ?? true, v.in_app ?? true,
        v.cooldown_seconds ?? 300, v.threshold, vehicle?.id ?? null, group?.id ?? null, v.email ?? false, v.description ?? ""]);
      await client.query("INSERT INTO alert_config_audit(tenant_id,actor_id,action,target_id) VALUES($1,NULL,'rule_created',$2)", [job.tenant_id, rule.id]);
      await resellerAudit(client, actor, "customer_alerts.rule_created", rule.id, { tenantId: String(job.tenant_id), importJobId: String(job.id) });
      return rule.id;
    });
  },
  async users(job, actor, v) {
    // Same records as a manual invitation; the invitation is created but not delivered (see the header).
    const token = crypto.randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const disabled = await bcrypt.hash(crypto.randomBytes(48).toString("hex"), 12);
    return tenantTx(job, actor, async client => {
      if ((await client.query("SELECT 1 FROM users WHERE tenant_id=$1 AND lower(email)=$2", [job.tenant_id, v.email])).rowCount) fail(409, "A user with this email already exists for this customer.");
      const { rows: [user] } = await client.query(`INSERT INTO users(tenant_id,full_name,email,password_hash,role,is_active) VALUES($1,$2,$3,$4,$5,false) RETURNING id`,
        [job.tenant_id, v.full_name, v.email, disabled, v.role]);
      const { rows: [invitation] } = await client.query(`INSERT INTO user_invitations(tenant_id,user_id,token_hash,expires_at,created_by_platform_admin_id,created_by_reseller_admin_id)
        VALUES($1,$2,$3,NOW()+INTERVAL '24 hours',$4,$5) RETURNING id`, [job.tenant_id, user.id, tokenHash,
        actor.actor === "platform" ? actor.adminId : null, actor.actor === "reseller" ? actor.adminId : null]);
      await resellerAudit(client, actor, "customer_user.invited", user.id, { tenantId: String(job.tenant_id), role: v.role,
        invitationId: String(invitation.id), importJobId: String(job.id), delivery: "deferred" });
      return user.id;
    });
  },
  async tracking_subscriptions(job, actor, v) {
    const { rows: [device] } = await pool.query("SELECT id FROM gps_devices WHERE tenant_id=$1 AND lower(btrim(unique_identifier))=lower(btrim($2))", [job.tenant_id, v.gps_identifier]);
    if (!device) fail(404, "No GPS device with this identifier belongs to this customer.");
    const ctx = ctxFor(actor);
    const result = await subscriptions.activate({ tenantId: String(job.tenant_id), deviceId: String(device.id), startsOn: v.starts_on,
      ...(v.term_ends_on && { termEndsOn: v.term_ends_on }), ...(v.prepaid_until && { prepaidUntil: v.prepaid_until, prepaidReference: v.prepaid_reference }),
      reason: v.reason ?? `Import job ${job.id}` }, ctx.platform ? ctx.adminId : ctx.session);
    return result.id;
  },
};

const keyColumn = actor => actor.actor === "platform" ? "platform_admin_id" : "reseller_admin_id";

async function loadJob(db, actor, jobIdValue, lock = false) {
  const jobId = id(jobIdValue);
  if (!jobId) fail(400, "Invalid import.");
  const { rows: [job] } = await db.query(`SELECT j.*,t.name AS tenant_name FROM import_jobs j
    LEFT JOIN tenants t ON t.id=j.tenant_id WHERE j.id=$1 ${lock ? "FOR UPDATE OF j" : ""}`, [jobId]);
  // A reseller sees only the jobs its own administrators ran; another reseller's job is indistinguishable from a missing one.
  if (!job || (actor.actor === "reseller" && String(job.reseller_id ?? "") !== String(actor.resellerId))) fail(404, "Import not found.");
  return job;
}

async function report(db, job, replayed = false) {
  const { rows } = await db.query("SELECT row_number,status,attempts,error,result_id,row_values FROM import_job_rows WHERE job_id=$1 ORDER BY row_number", [job.id]);
  return { id: String(job.id), entity: job.entity, label: ENTITIES[job.entity].label, tenantId: job.tenant_id ? String(job.tenant_id) : null,
    customer: job.tenant_id ? { id: String(job.tenant_id), name: job.tenant_name ?? null } : null, format: job.source_format, fileName: job.file_name,
    status: job.status, runs: job.runs, replayed, createdAt: job.created_at, updatedAt: job.updated_at,
    summary: { total: job.row_count, succeeded: job.succeeded_count, failed: job.failed_count, pending: job.row_count - job.succeeded_count - job.failed_count },
    rows: rows.map(row => ({ rowNumber: row.row_number, status: row.status, attempts: row.attempts, error: row.error, resultId: row.result_id,
      values: Object.fromEntries(Object.entries(row.row_values).filter(([key]) => !["operator_id", "device_id"].includes(key))) })) };
}

// Applies the pending or failed rows of a job one by one. Each row commits or fails on its own.
async function run(job, actor, action) {
  const { rows } = await pool.query("SELECT row_number,row_values FROM import_job_rows WHERE job_id=$1 AND status<>'succeeded' ORDER BY row_number", [job.id]);
  for (const row of rows) {
    let outcome;
    try {
      const resultId = await APPLY[job.entity](job, actor, row.row_values);
      outcome = { status: "succeeded", resultId: String(resultId), error: null };
    } catch (error) {
      const known = Number.isInteger(error.status) && error.status < 500;
      if (!known) console.error("Import row failed:", job.entity, error.code ?? error.name);
      const message = known ? error.message : error.code === "23505" ? "A record with the same details already exists." : "The row could not be imported.";
      outcome = { status: "failed", resultId: null, error: String(message).slice(0, 500) };
    }
    await pool.query(`UPDATE import_job_rows SET status=$3,result_id=$4,error=$5,attempts=attempts+1,updated_at=clock_timestamp()
      WHERE job_id=$1 AND row_number=$2`, [job.id, row.row_number, outcome.status, outcome.resultId, outcome.error]);
  }
  return tx(async client => {
    const { rows: [counts] } = await client.query(`SELECT count(*) FILTER (WHERE status='succeeded')::integer AS succeeded,
      count(*) FILTER (WHERE status='failed')::integer AS failed FROM import_job_rows WHERE job_id=$1`, [job.id]);
    const { rows: [updated] } = await client.query(`UPDATE import_jobs SET succeeded_count=$2,failed_count=$3,
      status=CASE WHEN $3=0 THEN 'completed' ELSE 'completed_with_errors' END,updated_at=clock_timestamp() WHERE id=$1 RETURNING *`,
    [job.id, counts.succeeded, counts.failed]);
    await client.query(`INSERT INTO import_job_events(job_id,action,platform_admin_id,reseller_admin_id,succeeded,failed) VALUES($1,$2,$3,$4,$5,$6)`,
      [job.id, action, actor.actor === "platform" ? actor.adminId : null, actor.actor === "reseller" ? actor.adminId : null, counts.succeeded, counts.failed]);
    if (actor.actor === "platform") {
      await client.query(`INSERT INTO platform_audit_logs(platform_admin_id,action,resource_type,resource_id,details) VALUES($1,$2,'import_job',$3,$4::jsonb)`,
        [actor.adminId, `import.${action}`, job.id, JSON.stringify({ entity: job.entity, tenantId: job.tenant_id ? String(job.tenant_id) : null,
          succeeded: counts.succeeded, failed: counts.failed })]);
    } else {
      await resellerAudit(client, actor, `import.${action}`, job.id, { entity: job.entity, tenantId: job.tenant_id ? String(job.tenant_id) : null,
        succeeded: counts.succeeded, failed: counts.failed });
    }
    return { ...updated, tenant_name: job.tenant_name };
  });
}

async function execute(actor, body) {
  const allowed = ["entity", "tenantId", "format", "content", "mapping", "fileName", "idempotencyKey", "fingerprint"];
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some(key => !allowed.includes(key))) fail(400, "Invalid import request.");
  if (typeof body.idempotencyKey !== "string" || !/^[A-Za-z0-9_-]{16,100}$/.test(body.idempotencyKey)) fail(400, "Invalid idempotency key.");
  if (body.fileName != null && (typeof body.fileName !== "string" || !body.fileName.trim() || body.fileName.length > 200 || /[\u0000-\u001f]/.test(body.fileName))) fail(400, "Invalid file name.");
  const { tenant, rows } = await analyse(actor, body);
  const print = fingerprint(body.entity, tenant?.id, rows);
  if (body.fingerprint !== undefined && body.fingerprint !== print) fail(409, "The file changed after the preview. Preview it again.");
  const owner = actor.adminId;
  const created = await tx(async client => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`import-job:${keyColumn(actor)}:${owner}:${body.idempotencyKey}`]);
    if (actor.actor === "reseller") await R.lockReseller(client, ctxFor(actor).session);
    const { rows: [previous] } = await client.query(`SELECT j.*,t.name AS tenant_name FROM import_jobs j LEFT JOIN tenants t ON t.id=j.tenant_id
      WHERE j.${keyColumn(actor)}=$1 AND j.idempotency_key=$2`, [owner, body.idempotencyKey]);
    if (previous) {
      if (previous.fingerprint !== print || previous.entity !== body.entity || String(previous.tenant_id ?? "") !== String(tenant?.id ?? "")) {
        fail(409, "This import key was already used for a different file.");
      }
      return { previous };
    }
    const errors = rows.filter(row => row.errors.length).length;
    if (errors) fail(422, "The import has errors. Nothing was imported.", { preview: { fingerprint: print, canImport: false,
      summary: { total: rows.length, ready: rows.length - errors, errors }, rows: reportRows(rows) } });
    const { rows: [job] } = await client.query(`INSERT INTO import_jobs(entity,tenant_id,source_format,file_name,idempotency_key,fingerprint,
        platform_admin_id,reseller_id,reseller_admin_id,row_count) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [body.entity, tenant?.id ?? null, body.format, body.fileName?.trim() ?? null, body.idempotencyKey, print,
      actor.actor === "platform" ? actor.adminId : null, actor.actor === "reseller" ? actor.resellerId : null,
      actor.actor === "reseller" ? actor.adminId : null, rows.length]);
    for (const row of rows) {
      await client.query("INSERT INTO import_job_rows(job_id,row_number,row_values) VALUES($1,$2,$3::jsonb)", [job.id, row.rowNumber, JSON.stringify(row.values)]);
    }
    return { job: { ...job, tenant_name: tenant?.name ?? null } };
  });
  if (created.previous) return report(pool, created.previous, true);
  return report(pool, await run(created.job, actor, "created"));
}

async function retry(actor, jobIdValue) {
  const job = await tx(async client => {
    if (actor.actor === "reseller") await R.lockReseller(client, ctxFor(actor).session);
    const current = await loadJob(client, actor, jobIdValue, true);
    definition(current.entity, actor);
    if (current.status !== "completed_with_errors") fail(409, "Only an import with failed rows can be retried.");
    if (current.runs >= 20) fail(409, "This import was retried too many times. Import the remaining rows as a new file.");
    const { rows: [updated] } = await client.query("UPDATE import_jobs SET status='processing',runs=runs+1,updated_at=clock_timestamp() WHERE id=$1 RETURNING *", [current.id]);
    return { ...updated, tenant_name: current.tenant_name };
  });
  return report(pool, await run(job, actor, "retried"));
}

async function status(actor, jobIdValue) {
  return report(pool, await loadJob(pool, actor, jobIdValue));
}

async function list(actor, query = {}) {
  const entity = query.entity ? (Object.hasOwn(ENTITIES, query.entity) ? query.entity : fail(400, "Invalid import type.")) : null;
  const tenantId = query.tenantId ? id(query.tenantId) ?? fail(400, "Choose a customer.") : null;
  const { rows } = await pool.query(`SELECT j.id,j.entity,j.tenant_id,t.name AS tenant_name,j.source_format,j.file_name,j.status,j.row_count,
      j.succeeded_count,j.failed_count,j.runs,j.created_at,(j.platform_admin_id IS NOT NULL) AS by_platform
    FROM import_jobs j LEFT JOIN tenants t ON t.id=j.tenant_id
    WHERE ($1::text IS NULL OR j.entity=$1) AND ($2::bigint IS NULL OR j.tenant_id=$2) AND ($3::bigint IS NULL OR j.reseller_id=$3)
    ORDER BY j.created_at DESC,j.id DESC LIMIT 50`, [entity, tenantId, actor.actor === "reseller" ? actor.resellerId : null]);
  return rows.map(row => ({ id: String(row.id), entity: row.entity, label: ENTITIES[row.entity].label,
    customer: row.tenant_id ? { id: String(row.tenant_id), name: row.tenant_name } : null, format: row.source_format, fileName: row.file_name,
    status: row.status, total: row.row_count, succeeded: row.succeeded_count, failed: row.failed_count, runs: row.runs, createdAt: row.created_at,
    importedBy: row.by_platform ? "platform" : "reseller" }));
}

// ---- MIG-04 combined rollout view (WC-10) ----------------------------------------------------------------
// One read-only view across every import type, in the published dependency order: jobs, pending, succeeded and
// failed rows, partial completion, retry eligibility, recent errors, imported trackers' provisioning states and
// the audit trail. Scope is the operator's own: a Reseller sees only its own jobs and customer-scoped types; a
// Platform administrator sees everything, optionally for one customer. Tracker connection and valid-fix states
// depend on the GPS provider and are never assumed here; they stay on each vehicle import's status view.
const STAGE_LABELS = { vehicles: "Vehicles (with optional trackers)" };
const DEPENDS = { vehicles: ["customers", "gps_devices"], tracking_subscriptions: ["vehicles"] };

function stageState(stage) {
  if (!stage.jobs) return "not_started";
  if (stage.processing) return "in_progress";
  if (!stage.failed && !stage.pending) return "complete";
  return stage.succeeded ? "partial" : "failed";
}

async function rollout(actor, query = {}) {
  if (Object.keys(query).some(key => key !== "tenantId")) fail(400, "Unsupported filter.");
  const tenantId = query.tenantId ? id(query.tenantId) ?? fail(400, "Choose a customer.") : null;
  const resellerId = actor.actor === "reseller" ? actor.resellerId : null;
  if (tenantId) {
    const { rows: [tenant] } = await pool.query("SELECT id,reseller_id FROM tenants WHERE id=$1", [tenantId]);
    if (!tenant || (resellerId && String(tenant.reseller_id) !== String(resellerId))) fail(404, "Customer not found.");
  }
  const types = ORDER.filter(entity => entity === "vehicles" || ENTITIES[entity].actors.includes(actor.actor));
  // Platform-wide types (customers, SIM, GPS, associations) have no customer; with a customer filter they are
  // reported as outside that scope instead of being silently counted or dropped.
  const inScope = entity => !tenantId || entity === "vehicles" || ENTITIES[entity].scope === "tenant";

  const { rows: jobRows } = await pool.query(`SELECT j.entity,count(*)::int AS jobs,
      count(*) FILTER (WHERE j.status='processing')::int AS processing,
      count(*) FILTER (WHERE j.status='completed_with_errors' AND j.runs<20)::int AS retryable,
      coalesce(sum(j.row_count),0)::int AS total,coalesce(sum(j.succeeded_count),0)::int AS succeeded,coalesce(sum(j.failed_count),0)::int AS failed,
      max(j.updated_at) AS last_activity
    FROM import_jobs j WHERE ($1::bigint IS NULL OR j.tenant_id=$1) AND ($2::bigint IS NULL OR j.reseller_id=$2)
    GROUP BY j.entity`, [tenantId, resellerId]);
  const { rows: [batches] } = await pool.query(`SELECT count(*)::int AS jobs,coalesce(sum(row_count),0)::int AS total,
      coalesce(sum(created_count),0)::int AS succeeded,coalesce(sum(installed_count),0)::int AS trackers,max(created_at) AS last_activity
    FROM import_batches WHERE ($1::bigint IS NULL OR tenant_id=$1) AND ($2::bigint IS NULL OR reseller_id=$2)`, [tenantId, resellerId]);
  const { rows: errors } = await pool.query(`SELECT j.id AS job_id,j.entity,r.row_number,r.error,r.attempts,j.tenant_id,t.name AS tenant_name
    FROM import_job_rows r JOIN import_jobs j ON j.id=r.job_id LEFT JOIN tenants t ON t.id=j.tenant_id
    WHERE r.status='failed' AND ($1::bigint IS NULL OR j.tenant_id=$1) AND ($2::bigint IS NULL OR j.reseller_id=$2)
    ORDER BY r.updated_at DESC,j.id DESC,r.row_number LIMIT 200`, [tenantId, resellerId]);
  // Provisioning of imported GPS devices (Platform only): pending until the provider verifies the tracker.
  const { rows: provisioning } = actor.actor === "platform" && !tenantId ? await pool.query(`SELECT d.provisioning_status AS status,count(*)::int AS count
    FROM import_job_rows r JOIN import_jobs j ON j.id=r.job_id AND j.entity='gps_devices'
    JOIN gps_devices d ON d.id=r.result_id::bigint WHERE r.status='succeeded' GROUP BY d.provisioning_status ORDER BY 1`) : { rows: [] };

  const stages = types.map((entity, index) => {
    const label = STAGE_LABELS[entity] ?? ENTITIES[entity].label;
    const dependsOn = (DEPENDS[entity] ?? ENTITIES[entity]?.dependsOn ?? []).filter(item => types.includes(item));
    if (!inScope(entity)) return { entity, label, order: index + 1, dependsOn, scope: "platform", state: "outside_customer_scope" };
    let stage;
    if (entity === "vehicles") {
      // Vehicle imports are all-or-nothing: an executed import has no pending or failed rows.
      stage = { jobs: batches.jobs, processing: 0, retryable: 0, total: batches.total, succeeded: batches.succeeded, failed: 0, pending: 0,
        trackersInstalled: batches.trackers, lastActivity: batches.last_activity,
        connectivity: "Tracker connection and valid-fix states depend on the GPS provider; see each vehicle import's status." };
    } else {
      const row = jobRows.find(item => item.entity === entity) ?? { jobs: 0, processing: 0, retryable: 0, total: 0, succeeded: 0, failed: 0, last_activity: null };
      stage = { jobs: row.jobs, processing: row.processing, retryable: row.retryable, total: row.total, succeeded: row.succeeded, failed: row.failed,
        pending: row.total - row.succeeded - row.failed, lastActivity: row.last_activity };
    }
    if (entity === "gps_devices" && provisioning.length) {
      stage.provisioning = Object.fromEntries(provisioning.map(item => [item.status, item.count]));
    }
    stage.recentErrors = errors.filter(item => item.entity === entity).slice(0, 5).map(item => ({ jobId: String(item.job_id), rowNumber: item.row_number,
      attempts: item.attempts, error: item.error, customer: item.tenant_id ? { id: String(item.tenant_id), name: item.tenant_name } : null }));
    return { entity, label, order: index + 1, dependsOn, scope: entity === "vehicles" || ENTITIES[entity].scope === "tenant" ? "customer" : "platform",
      ...stage, state: stageState(stage) };
  });
  // A stage whose dependency still has failed rows may be missing records it needs: say so, do not block.
  for (const stage of stages) {
    const unresolved = stage.dependsOn.filter(item => stages.find(other => other.entity === item && other.failed > 0));
    if (unresolved.length) stage.dependencyWarning = `Earlier stages have failed rows: ${unresolved.map(item => stages.find(other => other.entity === item).label).join(", ")}.`;
  }

  const { rows: history } = await pool.query(`SELECT * FROM (
      SELECT 'job' AS kind,e.job_id AS id,j.entity,e.action,e.succeeded,e.failed,e.created_at,(e.platform_admin_id IS NOT NULL) AS by_platform,
        j.tenant_id,t.name AS tenant_name
      FROM import_job_events e JOIN import_jobs j ON j.id=e.job_id LEFT JOIN tenants t ON t.id=j.tenant_id
      WHERE ($1::bigint IS NULL OR j.tenant_id=$1) AND ($2::bigint IS NULL OR j.reseller_id=$2)
      UNION ALL
      SELECT 'vehicle_import',b.id,'vehicles','created',b.created_count,0,b.created_at,(b.platform_admin_id IS NOT NULL),b.tenant_id,t.name
      FROM import_batches b JOIN tenants t ON t.id=b.tenant_id
      WHERE ($1::bigint IS NULL OR b.tenant_id=$1) AND ($2::bigint IS NULL OR b.reseller_id=$2)
    ) x ORDER BY created_at DESC,id DESC LIMIT 25`, [tenantId, resellerId]);

  const counted = stages.filter(stage => stage.state !== "outside_customer_scope");
  const sum = key => counted.reduce((total, stage) => total + (stage[key] ?? 0), 0);
  const summary = { stages: counted.length, started: counted.filter(stage => stage.jobs).length,
    complete: counted.filter(stage => stage.state === "complete").length, partial: counted.filter(stage => stage.state === "partial").length,
    failedStages: counted.filter(stage => stage.state === "failed").length,
    rows: sum("total"), succeeded: sum("succeeded"), failed: sum("failed"), pending: sum("pending"), retryableJobs: sum("retryable") };
  summary.percentComplete = summary.rows ? Math.floor((summary.succeeded / summary.rows) * 100) : 0;
  return { scope: { tenantId, reseller: Boolean(resellerId) }, order: types, stages, summary,
    history: history.map(item => ({ kind: item.kind, id: String(item.id), entity: item.entity, label: STAGE_LABELS[item.entity] ?? ENTITIES[item.entity]?.label ?? item.entity,
      action: item.action, succeeded: item.succeeded, failed: item.failed, createdAt: item.created_at, by: item.by_platform ? "platform" : "reseller",
      customer: item.tenant_id ? { id: String(item.tenant_id), name: item.tenant_name } : null })) };
}

module.exports = { ImportJobError, ENTITIES, ORDER, MAX_ROWS, catalog, template, preview, execute, retry, status, list, rollout, rowsFrom };
