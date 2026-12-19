// PO Decision 9 / VEH-IMMOB-01 (P0): remote immobilization and mobilization.
//
// SAFETY BOUNDARY. This module never transmits a real command. VEHICLE_COMMANDS_MODE accepts only
// "disabled" (default) and "simulated". There is deliberately no Traccar transmission path: adding one
// requires a separately authorized hardware and safety validation milestone (VEH-IMMOB-01, Batch G).
//
// Lifecycle: requested -> rejected | sent -> acknowledged -> confirmed | failed | unknown.
// Submission or provider acknowledgement is never reported as confirmed physical execution.
const { createHmac, timingSafeEqual } = require("node:crypto");
const bcrypt = require("bcryptjs");
const pool = require("../config/db");
const traccarService = require("./traccar.service");
const { scopedLatestPositions, providerTime } = require("./vehicle-telemetry");

const FRESH_MS = 120000;
const STATIONARY_KMH = 1;
const REAUTH_MS = 5 * 60000;
// An unconfirmed command becomes "unknown" after this period; it is never retried automatically.
const OUTCOME_TIMEOUT_MS = 120000;
const COMMANDS = ["immobilize", "mobilize"];
const IN_PROGRESS = ["requested", "sent", "acknowledged"];

class CommandError extends Error {
  constructor(status, message, extra = {}) { super(message); this.status = status; this.extra = extra; }
}
const fail = (status, message, extra) => { throw new CommandError(status, message, extra); };
const mode = () => {
  const value = process.env.VEHICLE_COMMANDS_MODE ?? "disabled";
  // Any unknown value, including an attempt to name a real provider, fails closed.
  return value === "simulated" ? "simulated" : "disabled";
};

function key(label) {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) fail(503, "Vehicle commands are not configured.");
  return createHmac("sha256", secret).update(label).digest();
}

// Recent secure reauthentication: a five-minute proof bound to the user and token version.
async function reauthenticate(auth, body) {
  if (!body || typeof body !== "object" || Object.keys(body).length !== 1 || typeof body.password !== "string" ||
      body.password.length < 1 || body.password.length > 200) fail(400, "Enter your password.");
  const { rows: [user] } = await pool.query("SELECT password_hash,token_version,is_active FROM users WHERE id=$1 AND tenant_id=$2",
    [auth.userId, auth.tenantId]);
  const valid = user?.is_active && user.token_version === auth.tokenVersion && await bcrypt.compare(body.password, user.password_hash);
  if (!valid) fail(401, "The password is incorrect.");
  const expires = Date.now() + REAUTH_MS;
  const payload = `${auth.userId}.${auth.tokenVersion}.${expires}`;
  return { proof: `${Buffer.from(payload).toString("base64url")}.${createHmac("sha256", key("sna-reauth-v1")).update(payload).digest("base64url")}`,
    expiresAt: new Date(expires).toISOString() };
}
function reauthenticated(auth, proof, now = Date.now()) {
  if (typeof proof !== "string" || proof.length > 300 || !/^[\w-]+\.[\w-]+$/.test(proof)) return false;
  const [encoded, signature] = proof.split(".");
  const payload = Buffer.from(encoded, "base64url").toString("utf8");
  const expected = createHmac("sha256", key("sna-reauth-v1")).update(payload).digest();
  const given = Buffer.from(signature, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false;
  const [user, version, expires] = payload.split(".");
  return user === String(auth.userId) && Number(version) === auth.tokenVersion && Number(expires) > now;
}

// 9A permissions. Viewers never; managers only with an explicit grant; administrators of their own tenant.
async function permission(db, auth) {
  if (auth.role === "tenant_admin") return { allowed: true, reason: null };
  if (auth.role !== "manager") return { allowed: false, reason: "role_prohibited" };
  const { rows: [user] } = await db.query("SELECT vehicle_command_permission FROM users WHERE id=$1 AND tenant_id=$2", [auth.userId, auth.tenantId]);
  return user?.vehicle_command_permission ? { allowed: true, reason: null } : { allowed: false, reason: "permission_not_granted" };
}

// 9C physical safety. Returns a rejection reason, or null when immobilization may be submitted.
function safetyCheck(command, { compatible, device, position, now }) {
  if (!compatible) return "compatibility_unverified";
  if (command === "mobilize") return null;
  if (!device || device.status !== "online") return "device_offline";
  if (!position) return "telemetry_unavailable";
  const fix = providerTime(position.fixTime);
  const received = providerTime(position.serverTime);
  if (!(now - fix <= FRESH_MS && now - received <= FRESH_MS)) return "telemetry_stale";
  if (!Number.isFinite(position.speed)) return "speed_unavailable";
  const kmh = position.speed * 1.852;
  if (kmh > STATIONARY_KMH) return "vehicle_moving";
  // A stationary speed with a provider motion flag is contradictory, so the request fails closed.
  if (position.attributes?.motion === true) return "telemetry_contradictory";
  return null;
}

const present = (row, now = Date.now()) => {
  // Explicit uncertainty: an unconfirmed command past its window is shown as unknown, not as in progress.
  const expired = IN_PROGRESS.includes(row.status) && now - new Date(row.requested_at).getTime() > OUTCOME_TIMEOUT_MS;
  return { id: String(row.id), vehicleId: String(row.vehicle_id), command: row.command, status: expired ? "unknown" : row.status,
    rejectionReason: row.rejection_reason, provider: row.provider, requestedBy: row.requested_by_name ?? null,
    requestedAt: row.requested_at, sentAt: row.sent_at, acknowledgedAt: row.acknowledged_at, completedAt: row.completed_at,
    detail: row.detail, physicalExecutionConfirmed: row.status === "confirmed", simulated: row.provider === "simulated" };
};

async function event(db, row, name, actorId, detail = null) {
  await db.query(`INSERT INTO vehicle_command_events(tenant_id,command_id,event,actor_id,detail) VALUES($1,$2,$3,$4,$5)`,
    [row.tenant_id, row.id, name, actorId, detail]);
}

// Marks unconfirmed commands past their window as unknown, so later requests are not blocked indefinitely.
async function expireUnconfirmed(db, tenantId, vehicleId) {
  const { rows } = await db.query(`UPDATE vehicle_commands SET status='unknown',completed_at=clock_timestamp(),revision=revision+1,
      detail='No confirmation within the outcome window. Physical state is unknown.'
    WHERE tenant_id=$1 AND vehicle_id=$2 AND status=ANY($3::text[]) AND requested_at<clock_timestamp()-make_interval(secs=>$4)
    RETURNING id,tenant_id`, [tenantId, vehicleId, IN_PROGRESS, OUTCOME_TIMEOUT_MS / 1000]);
  for (const row of rows) await event(db, row, "unknown", null, "Outcome window elapsed");
}

async function vehicleContext(db, auth, vehicleId, lock = false) {
  const { rows: [vehicle] } = await db.query(`SELECT v.id,v.name,v.archived_at,v.traccar_device_id,v.gps_installed_at,
      c.verified_at AS immobilizer_verified_at
    FROM vehicles v LEFT JOIN gps_devices d ON (d.traccar_device_id,d.tenant_id)=(v.traccar_device_id,v.tenant_id)
      AND d.lifecycle_status='installed'
    LEFT JOIN gps_device_immobilizer_compatibility c ON c.device_id=d.id
    WHERE v.id=$1 AND v.tenant_id=$2 ${lock ? "FOR UPDATE OF v" : ""}`, [vehicleId, auth.tenantId]);
  if (!vehicle) fail(404, "Vehicle not found.");
  return vehicle;
}

async function list(auth, vehicleId) {
  await expireUnconfirmed(pool, auth.tenantId, vehicleId);
  const vehicle = await vehicleContext(pool, auth, vehicleId);
  const { rows } = await pool.query(`SELECT c.*,u.full_name AS requested_by_name FROM vehicle_commands c
    JOIN users u ON u.id=c.requested_by WHERE c.tenant_id=$1 AND c.vehicle_id=$2 ORDER BY c.requested_at DESC,c.id DESC LIMIT 30`,
  [auth.tenantId, vehicleId]);
  const now = Date.now();
  return { mode: mode(), permission: await permission(pool, auth),
    compatibility: { verified: Boolean(vehicle.traccar_device_id && vehicle.gps_installed_at && vehicle.immobilizer_verified_at) },
    items: rows.map(row => present(row, now)) };
}

// Simulated provider. It never contacts Traccar. Tests may set the next outcome.
const simulator = { nextOutcome: "acknowledged" };
async function simulatedSend() {
  if (simulator.nextOutcome === "error") throw new Error("simulated provider failure");
  return { accepted: simulator.nextOutcome !== "rejected", reference: `sim-${Date.now().toString(36)}` };
}

async function request(auth, vehicleId, body, headers) {
  if (mode() === "disabled") fail(503, "Remote vehicle commands are not enabled.");
  if (!body || typeof body !== "object" || Object.keys(body).some(k => !["command", "confirmed"].includes(k)) ||
      !COMMANDS.includes(body.command) || body.confirmed !== true) fail(400, "Confirm the command explicitly.");
  const idempotency = headers.idempotency;
  if (typeof idempotency !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idempotency)) {
    fail(400, "A request identifier is required.");
  }
  if (!reauthenticated(auth, headers.reauth)) fail(401, "Confirm your password again to send this command.", { reauthenticationRequired: true });
  // A repeated request with the same identifier returns the original command and never resends.
  const existing = await pool.query(`SELECT c.*,u.full_name AS requested_by_name FROM vehicle_commands c JOIN users u ON u.id=c.requested_by
    WHERE c.tenant_id=$1 AND c.idempotency_key=$2`, [auth.tenantId, idempotency]);
  if (existing.rows[0]) {
    if (String(existing.rows[0].vehicle_id) !== String(vehicleId) || existing.rows[0].command !== body.command ||
        String(existing.rows[0].requested_by) !== String(auth.userId)) fail(409, "This request identifier was already used.");
    return { command: present(existing.rows[0]), replayed: true };
  }
  const access = await permission(pool, auth);
  if (!access.allowed) fail(403, "You do not have permission to send vehicle security commands.");

  // Telemetry is read before the transaction; the decision uses only this evidence.
  const now = Date.now();
  const preliminary = await vehicleContext(pool, auth, vehicleId);
  if (preliminary.archived_at) fail(409, "Archived vehicles cannot receive commands.");
  let device = null, position = null;
  if (preliminary.traccar_device_id && preliminary.gps_installed_at) {
    try {
      const [devices, positions] = await Promise.all([traccarService.getDevices(), traccarService.getPositions()]);
      device = devices.find(entry => String(entry.id) === String(preliminary.traccar_device_id)) ?? null;
      position = scopedLatestPositions(positions, [preliminary], now).get(String(preliminary.id))?.position ?? null;
    } catch { device = null; position = null; }
  }

  const client = await pool.connect();
  let row;
  try {
    await client.query("BEGIN");
    await expireUnconfirmed(client, auth.tenantId, vehicleId);
    const vehicle = await vehicleContext(client, auth, vehicleId, true);
    // The installation must not have changed while telemetry was read.
    const sameInstallation = String(vehicle.traccar_device_id) === String(preliminary.traccar_device_id) &&
      String(vehicle.gps_installed_at) === String(preliminary.gps_installed_at);
    const compatible = Boolean(vehicle.traccar_device_id && vehicle.gps_installed_at && vehicle.immobilizer_verified_at) && sameInstallation;
    const reason = safetyCheck(body.command, { compatible, device, position, now });
    const evidence = { deviceStatus: device?.status ?? null, fixTime: position?.fixTime ?? null, receivedAt: position?.serverTime ?? null,
      speedKmh: Number.isFinite(position?.speed) ? Math.round(position.speed * 1.852 * 10) / 10 : null,
      motion: position?.attributes?.motion ?? null, ignition: position?.attributes?.ignition ?? null, evaluatedAt: new Date(now).toISOString() };
    if (!reason) {
      const busy = await client.query("SELECT 1 FROM vehicle_commands WHERE vehicle_id=$1 AND status=ANY($2::text[])", [vehicleId, IN_PROGRESS]);
      if (busy.rowCount) fail(409, "Another command for this vehicle is still in progress.");
    }
    ({ rows: [row] } = await client.query(`INSERT INTO vehicle_commands(tenant_id,vehicle_id,installed_at,device_id,command,status,
        rejection_reason,provider,idempotency_key,requested_by,safety_evidence,completed_at,detail)
      VALUES($1,$2,$3,$4,$5,$6::varchar,$7,'simulated',$8,$9,$10,CASE WHEN $6::varchar='rejected' THEN clock_timestamp() END,$11) RETURNING *`,
    [auth.tenantId, vehicleId, vehicle.gps_installed_at, vehicle.traccar_device_id, body.command, reason ? "rejected" : "requested",
      reason, idempotency, auth.userId, evidence, reason ? "Rejected before submission by the safety checks." : null]));
    await event(client, row, "requested", auth.userId);
    if (reason) await event(client, row, "rejected", auth.userId, reason);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (error.code === "23505") fail(409, "Another command for this vehicle is still in progress.");
    throw error;
  } finally { client.release(); }

  if (row.status === "requested") {
    // Never queued: a provider failure ends the command as failed, and nothing is retried later.
    let outcome;
    try { outcome = await simulatedSend(row); } catch { outcome = null; }
    const next = !outcome ? ["failed", "Simulated provider did not accept the command."]
      : outcome.accepted ? ["acknowledged", "Simulated provider accepted the command. Physical execution is not confirmed."]
        : ["failed", "Simulated provider rejected the command."];
    ({ rows: [row] } = await pool.query(`UPDATE vehicle_commands SET status=$2::varchar,sent_at=clock_timestamp(),
        acknowledged_at=CASE WHEN $2::varchar='acknowledged' THEN clock_timestamp() END,
        completed_at=CASE WHEN $2::varchar='failed' THEN clock_timestamp() END,provider_reference=$3,detail=$4,revision=revision+1
      WHERE id=$1 RETURNING *`, [row.id, next[0], outcome?.reference ?? null, next[1]]));
    await event(pool, row, "sent", null);
    await event(pool, row, next[0], null, next[1]);
  }
  const { rows: [full] } = await pool.query(`SELECT c.*,u.full_name AS requested_by_name FROM vehicle_commands c
    JOIN users u ON u.id=c.requested_by WHERE c.id=$1`, [row.id]);
  return { command: present(full), replayed: false };
}

// Test and simulation hook: records an independent device result for an acknowledged command.
// In production this would come only from verified device telemetry; no API exposes it.
async function simulateDeviceResult(commandId, result) {
  if (mode() !== "simulated" || !["confirmed", "failed"].includes(result)) fail(400, "Invalid simulated result.");
  const { rows: [row] } = await pool.query(`UPDATE vehicle_commands SET status=$2::varchar,completed_at=clock_timestamp(),revision=revision+1,
      detail=$3 WHERE id=$1 AND status='acknowledged' RETURNING *`,
  [commandId, result, result === "confirmed" ? "Simulated device result confirmed the state change." : "Simulated device result reported failure."]);
  if (row) await event(pool, row, result, null, "simulated device result");
  return Boolean(row);
}

async function setPermission(auth, userId, body) {
  if (auth.role !== "tenant_admin" || auth.customerType !== "business") fail(403, "Only a company administrator can grant this permission.");
  if (!body || typeof body !== "object" || Object.keys(body).length !== 1 || typeof body.allowed !== "boolean") fail(400, "Invalid permission.");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: [user] } = await client.query(`UPDATE users SET vehicle_command_permission=$3
      WHERE id=$1 AND tenant_id=$2 AND role='manager' RETURNING id`, [userId, auth.tenantId, body.allowed]);
    if (!user) fail(404, "Manager not found.");
    await client.query(`INSERT INTO vehicle_command_events(tenant_id,command_id,event,actor_id,subject_user_id,detail)
      VALUES($1,NULL,'permission_changed',$2,$3,$4)`, [auth.tenantId, auth.userId, userId, `allowed=${body.allowed}`]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally { client.release(); }
  return { userId: String(userId), allowed: body.allowed };
}

async function managerPermissions(auth) {
  if (auth.role !== "tenant_admin" || auth.customerType !== "business") fail(403, "Only a company administrator can view this permission.");
  const { rows } = await pool.query(`SELECT id,full_name,email,vehicle_command_permission FROM users
    WHERE tenant_id=$1 AND role='manager' AND is_active ORDER BY full_name,id LIMIT 200`, [auth.tenantId]);
  return { managers: rows.map(row => ({ userId: String(row.id), name: row.full_name, email: row.email, allowed: row.vehicle_command_permission })) };
}

module.exports = { CommandError, mode, reauthenticate, reauthenticated, permission, safetyCheck, list, request,
  simulateDeviceResult, setPermission, managerPermissions, simulator, OUTCOME_TIMEOUT_MS };
