// GPS-TRACE-01: authorized, bounded GPS diagnostic captures for Platform and Reseller administrators.
// Scope comes from the operator actor (operator-actor.js): a capture is always for the tracker currently
// installed on one vehicle of the actor's tenant. Providers come from gps-diagnostics-providers.js (C9); only the
// mock provider exists. It is used outside production, or explicitly with GPS_DIAGNOSTICS_PROVIDER=mock; "none"
// disables diagnostics. No real packet capture is performed.
const pool = require("../config/db");
// C9: providers are resolved through the registry; this service never depends on a specific provider.
const { registry } = require("./gps-diagnostics-providers");

const LIMITS = Object.freeze({ maxDurationMinutes: 30, minRecords: 10, maxRecords: 500, retentionDays: 7,
  recordIntervalSeconds: 5, maxActivePerOperator: 3, maxActiveTotal: 20, pageSize: 200 });
const DEPENDENCIES = Object.freeze([
  "A real provider integration (Traccar server logs, stored original messages or a forwarding extension) is not implemented.",
  "Raw packet availability depends on the provider configuration and each protocol; Traccar REST does not expose raw packet streams.",
  "Decoding and identifier handling must be verified against physical trackers before any real capture is enabled.",
]);

class DiagnosticsError extends Error { constructor(status, message) { super(message); this.status = status; } }
const fail = (status, message) => { throw new DiagnosticsError(status, message); };

function provider() {
  const active = registry.resolve();
  return active ? { name: active.name, simulated: active.simulated, available: true, label: active.label }
    : { name: null, simulated: false, available: false, label: "No diagnostic provider is configured" };
}

const actorColumns = actor => actor.actor === "platform" ? [actor.adminId, null] : [null, actor.adminId];
const masked = value => value ? `••••${String(value).slice(-4)}` : null;

async function audit(db, actor, action, captureId, details = {}) {
  await db.query(`INSERT INTO gps_diagnostic_audit(capture_id,tenant_id,action,actor_platform,actor_reseller,details)
    VALUES($1,$2,$3,$4,$5,$6::jsonb)`, [captureId, actor.tenantId ?? null, action, ...actorColumns(actor), JSON.stringify(details)]);
}

// Retention: captures (and their records) older than the retention period are removed. Audit rows are kept.
async function purge(db = pool) {
  await db.query(`DELETE FROM gps_diagnostic_captures WHERE id IN (SELECT id FROM gps_diagnostic_captures
    WHERE started_at < clock_timestamp() - make_interval(days => $1) ORDER BY started_at LIMIT 200)`, [LIMITS.retentionDays]);
}

async function installedDevice(db, actor, vehicleId) {
  const { rows: [row] } = await db.query(`SELECT v.id AS vehicle_id,v.archived_at,d.id AS device_id,d.unique_identifier,
      COALESCE(d.device_name,'GPS device') AS device_name
    FROM vehicles v LEFT JOIN gps_devices d ON v.gps_installed_at IS NOT NULL AND d.tenant_id=v.tenant_id AND d.traccar_device_id=v.traccar_device_id
    WHERE v.id=$1 AND v.tenant_id=$2`, [vehicleId, actor.tenantId]);
  if (!row) fail(404, "Vehicle not found.");
  return row;
}

const captureFields = `c.id,c.vehicle_id,c.device_id,c.provider,c.protocol,c.reason,c.status,c.started_at,c.ends_at,c.max_records,
  c.record_count,c.finished_at,COALESCE(sp.full_name || ' (SNA Platform)', sr.full_name || ' (Service provider)') AS started_by`;
const captureJoins = `LEFT JOIN platform_admins sp ON sp.id=c.started_by_platform LEFT JOIN reseller_admins sr ON sr.id=c.started_by_reseller`;
const shape = row => ({ id: String(row.id), provider: row.provider, simulated: registry.get(row.provider)?.simulated ?? false, protocol: row.protocol,
  reason: row.reason, status: row.status, startedAt: row.started_at, endsAt: row.ends_at, finishedAt: row.finished_at,
  maxRecords: row.max_records, recordCount: row.record_count, startedBy: row.started_by });

async function overview(actor, vehicleId) {
  await purge();
  const vehicle = await installedDevice(pool, actor, vehicleId);
  const { rows } = await pool.query(`SELECT ${captureFields} FROM gps_diagnostic_captures c ${captureJoins}
    WHERE c.vehicle_id=$1 AND c.tenant_id=$2 ORDER BY c.started_at DESC LIMIT 20`, [vehicleId, actor.tenantId]);
  return { provider: provider(), dependencies: DEPENDENCIES, limits: LIMITS,
    device: vehicle.device_id && !vehicle.archived_at ? { id: String(vehicle.device_id), name: vehicle.device_name,
      identifier: masked(vehicle.unique_identifier), protocol: registry.resolve()?.protocol ?? null } : null,
    captures: rows.map(shape) };
}

function integer(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max ? value : null;
}

async function start(actor, vehicleId, body) {
  const active = registry.resolve();
  if (!active) fail(503, "No diagnostic provider is configured.");
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).some(key => !["durationMinutes", "maxRecords", "reason"].includes(key))) fail(400, "Invalid capture request.");
  const duration = integer(body.durationMinutes, 1, LIMITS.maxDurationMinutes);
  const maxRecords = integer(body.maxRecords, LIMITS.minRecords, LIMITS.maxRecords);
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  if (!duration || !maxRecords || reason.length < 5 || reason.length > 500) {
    fail(400, `Choose 1–${LIMITS.maxDurationMinutes} minutes, ${LIMITS.minRecords}–${LIMITS.maxRecords} records and a reason of at least 5 characters.`);
  }
  await purge();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Serializes capture starts so the operator and total limits cannot be exceeded concurrently.
    await client.query("SELECT pg_advisory_xact_lock(hashtext('gps_diagnostic_captures'))");
    await finalizeExpired(client);
    const vehicle = await installedDevice(client, actor, vehicleId);
    if (vehicle.archived_at || !vehicle.device_id) fail(409, "This vehicle has no installed GPS device to diagnose.");
    const [platformId, resellerId] = actorColumns(actor);
    const { rows: [counts] } = await client.query(`SELECT count(*)::integer AS total,
        count(*) FILTER (WHERE started_by_platform IS NOT DISTINCT FROM $1 AND started_by_reseller IS NOT DISTINCT FROM $2)::integer AS mine,
        count(*) FILTER (WHERE device_id=$3)::integer AS device
      FROM gps_diagnostic_captures WHERE status='active'`, [platformId, resellerId, vehicle.device_id]);
    if (counts.device) fail(409, "A diagnostic capture is already running for this GPS device.");
    if (counts.mine >= LIMITS.maxActivePerOperator) fail(429, `You can run at most ${LIMITS.maxActivePerOperator} diagnostic captures at a time.`);
    if (counts.total >= LIMITS.maxActiveTotal) fail(429, "The diagnostic capture limit has been reached. Try again later.");
    const { rows: [row] } = await client.query(`INSERT INTO gps_diagnostic_captures(tenant_id,vehicle_id,device_id,provider,protocol,reason,
        ends_at,max_records,started_by_platform,started_by_reseller)
      VALUES($1,$2,$3,$10,$4,$5,clock_timestamp()+make_interval(mins => $6),$7,$8,$9) RETURNING id`,
    [actor.tenantId, vehicleId, vehicle.device_id, active.protocol, reason, duration, maxRecords, platformId, resellerId, active.name]);
    await audit(client, actor, "capture_started", row.id, { vehicleId: String(vehicleId), durationMinutes: duration, maxRecords, reason });
    await client.query("COMMIT");
    return await getCapture(actor, vehicleId, row.id);
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally { client.release(); }
}

async function finalizeExpired(db) {
  await db.query(`UPDATE gps_diagnostic_captures SET status='completed',finished_at=LEAST(ends_at,clock_timestamp())
    WHERE status='active' AND ends_at<=clock_timestamp()`);
}

async function getCapture(actor, vehicleId, captureId, db = pool) {
  if (!/^[1-9]\d{0,18}$/.test(String(captureId))) fail(400, "Invalid capture ID.");
  const { rows: [row] } = await db.query(`SELECT ${captureFields} FROM gps_diagnostic_captures c ${captureJoins}
    WHERE c.id=$1 AND c.vehicle_id=$2 AND c.tenant_id=$3`, [captureId, vehicleId, actor.tenantId]);
  if (!row) fail(404, "Diagnostic capture not found.");
  return shape(row);
}

// Never let an identifier through, even if a provider were to emit one in clear.
function scrub(text, identifier) {
  if (text == null || !identifier) return text;
  return String(text).split(String(identifier)).join(masked(identifier));
}

// Materializes the synthetic records due so far (one per interval, up to the record limit and end time).
async function materialize(captureId) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: [capture] } = await client.query(`SELECT c.*,d.unique_identifier FROM gps_diagnostic_captures c
      JOIN gps_devices d ON d.id=c.device_id WHERE c.id=$1 FOR UPDATE OF c`, [captureId]);
    const until = Math.min(Date.now(), new Date(capture.finished_at ?? capture.ends_at).getTime());
    // Records always come from the provider that started the capture; if it is gone, nothing new is produced
    // and the capture keeps the records it already has.
    const source = registry.get(capture.provider);
    const due = source ? Math.min(capture.max_records,
      Math.max(0, Math.floor((until - new Date(capture.started_at).getTime()) / (LIMITS.recordIntervalSeconds * 1000)) + 1)) : capture.record_count;
    for (let seq = capture.record_count + 1; seq <= due; seq++) {
      const occurredAt = new Date(new Date(capture.started_at).getTime() + (seq - 1) * LIMITS.recordIntervalSeconds * 1000).toISOString();
      const item = source.record(capture, seq, occurredAt);
      const decoded = item.decoded ? JSON.parse(scrub(JSON.stringify(item.decoded), capture.unique_identifier)) : null;
      await client.query(`INSERT INTO gps_diagnostic_records(capture_id,seq,occurred_at,direction,kind,summary,payload_hex,payload_ascii,decoded,error)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10) ON CONFLICT DO NOTHING`,
      [captureId, seq, item.occurredAt, item.direction, item.kind, scrub(item.summary, capture.unique_identifier), item.payloadHex,
        scrub(item.payloadAscii, capture.unique_identifier), decoded && JSON.stringify(decoded), item.error]);
    }
    const complete = capture.status === "active" && (due >= capture.max_records || Date.now() >= new Date(capture.ends_at).getTime() || !source);
    await client.query(`UPDATE gps_diagnostic_captures SET record_count=GREATEST(record_count,$2),
        status=CASE WHEN $3 THEN 'completed' ELSE status END,
        finished_at=CASE WHEN $3 THEN LEAST(ends_at,clock_timestamp()) ELSE finished_at END WHERE id=$1`, [captureId, due, complete]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally { client.release(); }
}

const recordShape = row => ({ seq: row.seq, occurredAt: row.occurred_at, direction: row.direction, kind: row.kind, summary: row.summary,
  payloadHex: row.payload_hex, payloadAscii: row.payload_ascii, decoded: row.decoded, error: row.error });

async function records(actor, vehicleId, captureId, after) {
  const from = after === undefined ? 0 : Number(after);
  if (!Number.isInteger(from) || from < 0 || from > LIMITS.maxRecords) fail(400, "Invalid record position.");
  const capture = await getCapture(actor, vehicleId, captureId);
  await materialize(captureId);
  const current = await getCapture(actor, vehicleId, captureId);
  const { rows } = await pool.query(`SELECT * FROM gps_diagnostic_records WHERE capture_id=$1 AND seq>$2 ORDER BY seq LIMIT $3`,
    [captureId, from, LIMITS.pageSize]);
  // The first read of a capture is audited; incremental live polling is not, to keep the trail meaningful.
  if (from === 0) await audit(pool, actor, "capture_viewed", capture.id);
  return { capture: current, records: rows.map(recordShape) };
}

async function stop(actor, vehicleId, captureId) {
  const capture = await getCapture(actor, vehicleId, captureId);
  await materialize(captureId);
  const [platformId, resellerId] = actorColumns(actor);
  const { rowCount } = await pool.query(`UPDATE gps_diagnostic_captures SET status='stopped',finished_at=clock_timestamp(),
      stopped_by_platform=$2,stopped_by_reseller=$3 WHERE id=$1 AND status='active'`, [captureId, platformId, resellerId]);
  if (!rowCount) fail(409, "This capture has already finished.");
  await audit(pool, actor, "capture_stopped", capture.id);
  return getCapture(actor, vehicleId, captureId);
}

const csvCell = value => {
  const text = value == null ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
  return /[",\n\r]/.test(text) || /^[=+\-@]/.test(text) ? `"${text.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : text;
};

async function exportCapture(actor, vehicleId, captureId, format) {
  if (!["json", "csv"].includes(format)) fail(400, "Choose JSON or CSV.");
  const capture = await getCapture(actor, vehicleId, captureId);
  await materialize(captureId);
  const { rows } = await pool.query("SELECT * FROM gps_diagnostic_records WHERE capture_id=$1 ORDER BY seq", [captureId]);
  await audit(pool, actor, "capture_exported", capture.id, { format, records: rows.length });
  const data = rows.map(recordShape);
  const current = await getCapture(actor, vehicleId, captureId);
  const notice = registry.get(current.provider)?.simulated === false ? "Diagnostic data. Identifiers are masked."
    : `Synthetic diagnostic data from the ${current.provider} provider. Identifiers are masked.`;
  if (format === "json") {
    return { type: "application/json", body: JSON.stringify({ notice,
      capture: current, records: data }, null, 2) };
  }
  const header = ["seq", "occurredAt", "direction", "kind", "summary", "payloadHex", "payloadAscii", "decoded", "error"];
  return { type: "text/csv", body: [`# ${notice} Capture ${current.id}.`,
    header.join(","), ...data.map(row => header.map(key => csvCell(row[key])).join(","))].join("\r\n") };
}

async function unknownDevices(platformAuth) {
  if (!provider().available) return { provider: provider(), devices: [] };
  await audit(pool, { actor: "platform", adminId: platformAuth.adminId, tenantId: null }, "unknown_devices_viewed", null);
  return { provider: provider(), dependencies: DEPENDENCIES, devices: registry.resolve().unknownDevices() };
}

module.exports = { DiagnosticsError, LIMITS, provider, overview, start, records, stop, exportCapture, unknownDevices, purge, scrub };
