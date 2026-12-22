// Step 43.6 MIG-03 / D-22: the tracked redirection lifecycle (migration 041).
// pending (started) -> attempted (operator records when the manual change was applied) -> confirmed by evidence,
// or failed / cancelled with a reason. SNA sends nothing to the tracker. Inbound is confirmed only by a valid fix
// after the change; outbound only when SNA stopped receiving the tracker AND the receiving provider confirmed it.
// Every action needs the operation's current revision, is scoped to the operator and is audited.
// Without migration 041 the feature reports 503 and nothing else changes.
const pool = require("../config/db");
const traccar = require("./traccar.service");
const redirection = require("./gps-redirection.service");
const { providerTime } = require("./vehicle-telemetry");

const { RedirectionError } = redirection;
const fail = (status, message) => { throw new RedirectionError(status, message); };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ID = /^[1-9]\d{0,18}$/;
const OPEN = ["pending", "attempted"];
const TEXT = /^[^\u0000-\u001f\u007f]+$/;

let available = false;
async function requireSchema(db = pool) {
  if (available) return;
  const { rows: [row] } = await db.query("SELECT to_regclass('public.gps_redirection_operations') IS NOT NULL AND to_regclass('public.gps_redirection_events') IS NOT NULL AS ok");
  if (!row.ok) fail(503, "Tracked redirection needs database migration 041, which is not applied yet. Plans and connection checks still work.");
  available = true;
}

const actorColumns = scope => scope.resellerId ? [null, scope.adminId] : [scope.adminId, null];

async function audit(db, scope, action, deviceId, details) {
  if (scope.resellerId) {
    await db.query(`INSERT INTO reseller_audit(reseller_id,reseller_admin_id,action,target_id,lifecycle_details) VALUES($1,$2,$3,$4,$5::jsonb)`,
      [scope.resellerId, scope.adminId, action, String(deviceId), JSON.stringify(details)]);
  } else {
    await db.query(`INSERT INTO platform_audit_logs(platform_admin_id,action,resource_type,resource_id,details) VALUES($1,$2,'gps_device',$3,$4::jsonb)`,
      [scope.adminId, action, String(deviceId), JSON.stringify(details)]);
  }
}

async function event(db, scope, operation, action, detail = null, evidence = null) {
  const [platformId, resellerId] = actorColumns(scope);
  await db.query(`INSERT INTO gps_redirection_events(operation_id,action,status,platform_admin_id,reseller_admin_id,detail,evidence)
    VALUES($1,$2,$3,$4,$5,$6,$7::jsonb)`, [operation.id, action, operation.status, platformId, resellerId, detail, evidence && JSON.stringify(evidence)]);
  await audit(db, scope, `gps_device.redirection_${action}`, operation.device_id,
    { operationId: String(operation.id), direction: operation.direction, status: operation.status, ...(detail ? { detail } : {}) });
}

const iso = value => value ? new Date(value).toISOString() : null;
function present(row, events = []) {
  return {
    id: String(row.id), deviceId: String(row.device_id), direction: row.direction, method: row.method,
    destination: { host: row.destination_host, port: row.destination_port }, status: row.status, revision: row.revision,
    baselineContactAt: iso(row.baseline_contact_at), attemptedAt: iso(row.attempted_at), providerConfirmation: row.provider_confirmation,
    evidence: Object.keys(row.evidence ?? {}).length ? row.evidence : null, createdAt: iso(row.created_at), completedAt: iso(row.completed_at),
    requestedBy: row.requested_by ?? null, hardwareVerification: "pending",
    events: events.map(e => ({ action: e.action, status: e.status, detail: e.detail, at: iso(e.recorded_at), by: e.actor ?? null })),
  };
}

const SELECT = `SELECT o.*, COALESCE(pa.full_name, ra.full_name) AS requested_by FROM gps_redirection_operations o
  LEFT JOIN platform_admins pa ON pa.id=o.requested_platform_admin_id LEFT JOIN reseller_admins ra ON ra.id=o.requested_reseller_admin_id`;
async function eventsFor(db, ids) {
  if (!ids.length) return new Map();
  const { rows } = await db.query(`SELECT e.*, COALESCE(pa.full_name, ra.full_name) AS actor FROM gps_redirection_events e
    LEFT JOIN platform_admins pa ON pa.id=e.platform_admin_id LEFT JOIN reseller_admins ra ON ra.id=e.reseller_admin_id
    WHERE e.operation_id = ANY($1::bigint[]) ORDER BY e.id`, [ids]);
  const map = new Map(ids.map(id => [String(id), []]));
  for (const row of rows) map.get(String(row.operation_id)).push(row);
  return map;
}

async function list(scope, deviceId) {
  await requireSchema();
  const device = await redirection.scopedDevice(scope, deviceId);
  const { rows } = await pool.query(`${SELECT} WHERE o.device_id=$1 ORDER BY o.id DESC LIMIT 20`, [device.id]);
  const events = await eventsFor(pool, rows.map(row => row.id));
  return { deviceId: String(device.id), operations: rows.map(row => present(row, events.get(String(row.id)))) };
}

// The operation's device must still be in the operator's scope; the row is locked for the change.
async function lockOperation(db, scope, operationId) {
  if (!ID.test(String(operationId ?? ""))) fail(400, "Invalid redirection operation ID.");
  const { rows: [row] } = await db.query(`SELECT o.* FROM gps_redirection_operations o JOIN gps_devices d ON d.id=o.device_id
    WHERE o.id=$1 AND ($2::bigint IS NULL OR d.reseller_id=$2) FOR UPDATE OF o`, [operationId, scope.resellerId ?? null]);
  if (!row) fail(404, "Redirection operation not found.");
  return row;
}

function parseRevision(body) {
  if (!Number.isInteger(body?.revision) || body.revision < 1) fail(400, "The operation revision is required.");
  return body.revision;
}
function parseReason(value, label = "reason") {
  const text = typeof value === "string" ? value.trim() : "";
  if (text.length < 5 || text.length > 500 || !TEXT.test(text)) fail(400, `Enter a ${label} of 5 to 500 characters.`);
  return text;
}

async function transaction(work) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (error.code === "23505" && error.constraint === "gps_redirection_open_idx") fail(409, "This device already has an open redirection operation.");
    if (error.code === "23505" && error.constraint === "gps_redirection_operations_idempotency_key_key") fail(409, "This request is already being processed. Reload the operations.");
    throw error;
  } finally { client.release(); }
}

async function finish(client, row, updates) {
  const keys = Object.keys(updates);
  const values = keys.map(key => updates[key]);
  const sets = keys.map((key, index) => `${key}=$${index + 2}${key === "evidence" ? "::jsonb" : ""}`).join(",");
  const { rows: [next] } = await client.query(`UPDATE gps_redirection_operations SET ${sets}, updated_at=clock_timestamp(), revision=revision+1
    ${OPEN.includes(updates.status ?? row.status) ? "" : ", completed_at=clock_timestamp()"} WHERE id=$1 RETURNING *`, [row.id, ...values]);
  return next;
}

async function respond(db, row) {
  const { rows: [full] } = await db.query(`${SELECT} WHERE o.id=$1`, [row.id]);
  return present(full, (await eventsFor(db, [row.id])).get(String(row.id)));
}

async function start(scope, deviceId, body = {}) {
  await requireSchema();
  const key = typeof body.idempotencyKey === "string" ? body.idempotencyKey.toLowerCase() : "";
  if (!UUID.test(key)) fail(400, "A request key (UUID) is required.");
  // The plan applies the same validation and scope, and resolves the destination from configuration.
  const planned = await redirection.plan(scope, deviceId, { destination: body.destination, host: body.host, port: body.port == null ? undefined : String(body.port) });
  const device = await redirection.scopedDevice(scope, deviceId);
  let baseline = null;
  if (device.traccar_device_id) {
    try { baseline = providerTime((await traccar.getDevice(String(device.traccar_device_id)))?.lastUpdate); } catch { baseline = null; }
  }
  return transaction(async client => {
    const [platformId, resellerId] = actorColumns(scope);
    const { rows: [locked] } = await client.query(`SELECT id,lifecycle_status,traccar_device_id,unique_identifier,tenant_id,reseller_id FROM gps_devices
      WHERE id=$1 AND ($2::bigint IS NULL OR reseller_id=$2) FOR UPDATE`, [device.id, scope.resellerId ?? null]);
    if (!locked) fail(404, "GPS device not found.");
    // Checked under the device lock, so a concurrent retry with the same key waits and then replays.
    const { rows: [replay] } = await client.query("SELECT * FROM gps_redirection_operations WHERE idempotency_key=$1", [key]);
    if (replay) {
      const same = String(replay.device_id) === String(device.id) && replay.direction === planned.direction
        && replay.destination_host === planned.destination.host && replay.destination_port === planned.destination.port
        && String(replay.requested_platform_admin_id ?? "") === String(platformId ?? "") && String(replay.requested_reseller_admin_id ?? "") === String(resellerId ?? "");
      if (!same) fail(409, "This request key was already used for a different redirection.");
      return { replayed: true, operation: await respond(client, replay) };
    }
    if (locked.lifecycle_status === "retired") fail(409, "A retired device cannot be redirected.");
    if (!locked.traccar_device_id) fail(409, "Link this device to the provider first, so the change can be checked.");
    if (!planned.destination.host) fail(409, "The SNA device server host is not configured (GPS_DEVICE_SERVER_HOST).");
    if (planned.destination.port == null) fail(409, "The server port for this tracker is not known. Configure the SNA port for its protocol first.");
    const { rows: [row] } = await client.query(`INSERT INTO gps_redirection_operations(device_id,device_identifier,tenant_id,reseller_id,direction,
        destination_host,destination_port,idempotency_key,requested_platform_admin_id,requested_reseller_admin_id,baseline_contact_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`, [locked.id, locked.unique_identifier, locked.tenant_id, locked.reseller_id,
      planned.direction, planned.destination.host, planned.destination.port, key, platformId, resellerId,
      Number.isFinite(baseline) ? new Date(baseline).toISOString() : null]);
    await event(client, scope, row, "started", `${planned.direction === "inbound" ? "Inbound to SNA" : "Outbound"} at ${row.destination_host}:${row.destination_port}`);
    return { replayed: false, operation: await respond(client, row) };
  });
}

async function attempted(scope, operationId, body = {}) {
  await requireSchema();
  const revision = parseRevision(body);
  const at = providerTime(body.attemptedAt);
  const now = Date.now();
  return transaction(async client => {
    const row = await lockOperation(client, scope, operationId);
    if (row.revision !== revision) fail(409, "This operation changed. Reload it and try again.");
    if (row.status !== "pending") fail(409, "Only a pending operation can record the applied change.");
    if (!Number.isFinite(at) || at > now + 60000 || at < new Date(row.created_at).getTime() - 86400000) {
      fail(400, "Enter when the change was applied: not in the future, and no earlier than a day before the operation started.");
    }
    const next = await finish(client, row, { status: "attempted", attempted_at: new Date(at).toISOString() });
    await event(client, scope, next, "attempted");
    return respond(client, next);
  });
}

// Reads the provider outside the transaction, then applies the outcome if the operation did not change meanwhile.
async function check(scope, operationId, body = {}) {
  await requireSchema();
  const revision = parseRevision(body);
  const confirmation = body.providerConfirmation == null || body.providerConfirmation === "" ? null
    : parseReason(body.providerConfirmation, "receiving provider confirmation").slice(0, 200);
  const before = await transaction(client => lockOperation(client, scope, operationId));
  if (before.status !== "attempted") fail(409, "Record when the change was applied before checking it.");
  if (confirmation && before.direction !== "outbound") fail(400, "A receiving provider confirmation applies only to outbound redirection.");
  const { rows: [device] } = await pool.query("SELECT traccar_device_id FROM gps_devices WHERE id=$1", [before.device_id]);
  let providerDevice, positions;
  try {
    [providerDevice, positions] = await Promise.all([traccar.getDevice(String(device.traccar_device_id)), traccar.getLatestPosition(String(device.traccar_device_id))]);
  } catch { providerDevice = undefined; positions = undefined; }
  const result = redirection.evaluate({ direction: before.direction, since: new Date(before.attempted_at).getTime(), providerDevice, positions });
  return transaction(async client => {
    const row = await lockOperation(client, scope, operationId);
    if (row.revision !== revision || row.revision !== before.revision) fail(409, "This operation changed. Reload it and try again.");
    const providerConfirmation = confirmation ?? row.provider_confirmation;
    const confirmed = row.direction === "inbound" ? result.outcome === "confirmed_by_telemetry"
      : result.outcome === "stopped_reporting_to_sna" && Boolean(providerConfirmation);
    const evidence = { outcome: result.outcome, stages: result.stages, checkedAt: new Date().toISOString(), note: result.note };
    const next = await finish(client, row, { status: confirmed ? "confirmed" : "attempted", evidence: JSON.stringify(evidence), provider_confirmation: providerConfirmation });
    await event(client, scope, next, "checked", result.outcome, evidence);
    if (confirmed) await event(client, scope, next, "confirmed", row.direction === "inbound" ? "Valid GPS telemetry received after the change."
      : "SNA stopped receiving the tracker and the receiving provider confirmed it.");
    return respond(client, next);
  });
}

async function close(scope, operationId, body, action) {
  await requireSchema();
  const revision = parseRevision(body);
  const reason = parseReason(body.reason);
  return transaction(async client => {
    const row = await lockOperation(client, scope, operationId);
    if (row.revision !== revision) fail(409, "This operation changed. Reload it and try again.");
    if (action === "cancelled" && row.status !== "pending") fail(409, "Only an operation whose change was not applied can be cancelled. Mark it failed instead.");
    if (action === "failed" && !OPEN.includes(row.status)) fail(409, "This operation is already finished.");
    const next = await finish(client, row, { status: action });
    await event(client, scope, next, action, reason);
    return respond(client, next);
  });
}

module.exports = { list, start, attempted, check, cancel: (s, id, b = {}) => close(s, id, b, "cancelled"),
  fail: (s, id, b = {}) => close(s, id, b, "failed"), requireSchema, present };
