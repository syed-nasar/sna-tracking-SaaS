// PO Decision 9 / VEH-IMMOB-01 (P0): remote immobilization and mobilization.
//
// SAFETY BOUNDARY. This module never transmits a real command. VEHICLE_COMMANDS_MODE accepts only
// "disabled" (default) and "simulated". There is deliberately no Traccar transmission path: adding one
// requires a separately authorized hardware and safety validation milestone (VEH-IMMOB-01, Batch G).
//
// Lifecycle: requested -> rejected | sent -> acknowledged -> confirmed | failed | unknown.
// Submission or provider acknowledgement is never reported as confirmed physical execution.
// A manual resolution records a physical state verified outside the system; it never rewrites the status.
//
// Actors: tenant users, and (Decision 4) SNA Platform or assigned Reseller administrators acting under
// their own identity, only while the customer has given provider consent.
const { createHmac, timingSafeEqual } = require("node:crypto");
const bcrypt = require("bcryptjs");
const pool = require("../config/db");
const traccarService = require("./traccar.service");
const { scopedLatestPositions, providerTime } = require("./vehicle-telemetry");
const { kindOf, actorIds, actorName } = require("./operator-actor");

const FRESH_MS = 120000;
const STATIONARY_KMH = 1;
const REAUTH_MS = 5 * 60000;
// An unconfirmed command becomes "unknown" after this period; it is never retried automatically.
const OUTCOME_TIMEOUT_MS = 120000;
const COMMANDS = ["immobilize", "mobilize"];
const IN_PROGRESS = ["requested", "sent", "acknowledged"];
const RESOLUTIONS = ["verified_immobilized", "verified_mobile"];
// Customer administrators are told about every command outcome. Delivery is simulated only.
const NOTIFY = ["requested", "rejected", "acknowledged", "confirmed", "failed", "unknown", "manually_resolved"];
const CHANNELS = ["in_app", "email"];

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

// The reauthentication subject distinguishes tenant users (u), platform admins (p) and reseller admins (r).
const subject = auth => ({ tenant: `u${auth.userId}`, platform: `p${auth.adminId}`, reseller: `r${auth.adminId}` })[kindOf(auth)];
const version = auth => Number.isSafeInteger(auth.tokenVersion) ? auth.tokenVersion : 0;

async function credentials(auth) {
  const kind = kindOf(auth);
  if (kind === "platform") {
    const { rows: [admin] } = await pool.query("SELECT password_hash,is_active AS active FROM platform_admins WHERE id=$1", [auth.adminId]);
    return admin;
  }
  if (kind === "reseller") {
    const { rows: [admin] } = await pool.query(`SELECT a.password_hash,a.token_version,a.enabled AND r.status='active' AS active
      FROM reseller_admins a JOIN resellers r ON r.id=a.reseller_id WHERE a.id=$1 AND a.reseller_id=$2`, [auth.adminId, auth.resellerId]);
    return admin && { ...admin, active: admin.active && admin.token_version === auth.tokenVersion };
  }
  const { rows: [user] } = await pool.query("SELECT password_hash,token_version,is_active FROM users WHERE id=$1 AND tenant_id=$2",
    [auth.userId, auth.tenantId]);
  return user && { ...user, active: user.is_active && user.token_version === auth.tokenVersion };
}

// Recent secure reauthentication: a five-minute proof bound to the person and session version.
async function reauthenticate(auth, body) {
  if (!body || typeof body !== "object" || Object.keys(body).length !== 1 || typeof body.password !== "string" ||
      body.password.length < 1 || body.password.length > 200) fail(400, "Enter your password.");
  const person = await credentials(auth);
  const valid = person?.active && typeof person.password_hash === "string" && await bcrypt.compare(body.password, person.password_hash);
  if (!valid) fail(401, "The password is incorrect.");
  const expires = Date.now() + REAUTH_MS;
  const payload = `${subject(auth)}.${version(auth)}.${expires}`;
  return { proof: `${Buffer.from(payload).toString("base64url")}.${createHmac("sha256", key("sna-reauth-v2")).update(payload).digest("base64url")}`,
    expiresAt: new Date(expires).toISOString() };
}
function reauthenticated(auth, proof, now = Date.now()) {
  if (typeof proof !== "string" || proof.length > 300 || !/^[\w-]+\.[\w-]+$/.test(proof)) return false;
  const [encoded, signature] = proof.split(".");
  const payload = Buffer.from(encoded, "base64url").toString("utf8");
  const expected = createHmac("sha256", key("sna-reauth-v2")).update(payload).digest();
  const given = Buffer.from(signature, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false;
  const [who, issued, expires] = payload.split(".");
  return who === subject(auth) && Number(issued) === version(auth) && Number(expires) > now;
}

// 9A permissions. Viewers never; managers only with an explicit grant; administrators of their own tenant.
// Operators only while the customer has consented to provider commands.
async function permission(db, auth) {
  if (kindOf(auth) !== "tenant") {
    const { rows: [tenant] } = await db.query("SELECT provider_vehicle_commands FROM tenants WHERE id=$1", [auth.tenantId]);
    return tenant?.provider_vehicle_commands ? { allowed: true, reason: null } : { allowed: false, reason: "customer_consent_required" };
  }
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

const requester = actorName("q", "c", "requested_by");
const resolver = actorName("z", "c", "resolved_by");
const COMMAND_SELECT = `SELECT c.*,${requester.name} AS requested_by_name,${resolver.name} AS resolved_by_name
  FROM vehicle_commands c ${requester.joins} ${resolver.joins}`;

const present = (row, now = Date.now()) => {
  // Explicit uncertainty: an unconfirmed command past its window is shown as unknown, not as in progress.
  const expired = IN_PROGRESS.includes(row.status) && now - new Date(row.requested_at).getTime() > OUTCOME_TIMEOUT_MS;
  const status = expired ? "unknown" : row.status;
  return { id: String(row.id), vehicleId: String(row.vehicle_id), command: row.command, status,
    rejectionReason: row.rejection_reason, provider: row.provider, requestedBy: row.requested_by_name ?? null,
    requestedByProvider: row.requested_by == null,
    requestedAt: row.requested_at, sentAt: row.sent_at, acknowledgedAt: row.acknowledged_at, completedAt: row.completed_at,
    detail: row.detail, physicalExecutionConfirmed: row.status === "confirmed", simulated: row.provider === "simulated",
    resolution: row.resolution ? { state: row.resolution, evidence: row.resolution_evidence, resolvedAt: row.resolved_at,
      resolvedBy: row.resolved_by_name ?? null } : null,
    resolvable: !row.resolution && ["failed", "unknown"].includes(status) };
};

async function event(db, row, name, auth, detail = null) {
  await db.query(`INSERT INTO vehicle_command_events(tenant_id,command_id,event,actor_id,actor_platform,actor_reseller,detail)
    VALUES($1,$2,$3,$4,$5,$6,$7)`, [row.tenant_id, row.id, name, ...(auth ? actorIds(auth) : [null, null, null]), detail]);
  if (NOTIFY.includes(name)) await notify(db, row, name);
}

// Simulated notification outbox: one in-app and one email record per active customer administrator.
// Nothing is sent; a real channel requires separate authorization.
async function notify(db, row, name) {
  const { rowCount } = await db.query(`INSERT INTO vehicle_command_notifications(tenant_id,command_id,recipient_user_id,event,channel)
    SELECT $1,$2,u.id,$3,ch FROM users u CROSS JOIN unnest($4::text[]) ch
    WHERE u.tenant_id=$1 AND u.role='tenant_admin' AND u.is_active
    ON CONFLICT DO NOTHING`, [row.tenant_id, row.id, name, CHANNELS]);
  if (rowCount) {
    await db.query(`INSERT INTO vehicle_command_events(tenant_id,command_id,event,detail) VALUES($1,$2,'notification_recorded',$3)`,
      [row.tenant_id, row.id, `${name}: ${rowCount} simulated notification(s)`]);
  }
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
  const { rows } = await pool.query(`${COMMAND_SELECT} WHERE c.tenant_id=$1 AND c.vehicle_id=$2
    ORDER BY c.requested_at DESC,c.id DESC LIMIT 30`, [auth.tenantId, vehicleId]);
  const now = Date.now();
  return { mode: mode(), permission: await permission(pool, auth), actor: kindOf(auth),
    compatibility: { verified: Boolean(vehicle.traccar_device_id && vehicle.gps_installed_at && vehicle.immobilizer_verified_at) },
    items: rows.map(row => present(row, now)) };
}

// Simulated provider. It never contacts Traccar. Tests may set the next outcome.
const simulator = { nextOutcome: "acknowledged" };
async function simulatedSend() {
  if (simulator.nextOutcome === "error") throw new Error("simulated provider failure");
  return { accepted: simulator.nextOutcome !== "rejected", reference: `sim-${Date.now().toString(36)}` };
}

const sameActor = (row, auth) => {
  const [user, platform, reseller] = actorIds(auth);
  return String(row.requested_by ?? "") === String(user ?? "") && String(row.requested_by_platform ?? "") === String(platform ?? "") &&
    String(row.requested_by_reseller ?? "") === String(reseller ?? "");
};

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
  const existing = await pool.query(`${COMMAND_SELECT} WHERE c.tenant_id=$1 AND c.idempotency_key=$2`, [auth.tenantId, idempotency]);
  if (existing.rows[0]) {
    if (String(existing.rows[0].vehicle_id) !== String(vehicleId) || existing.rows[0].command !== body.command ||
        !sameActor(existing.rows[0], auth)) fail(409, "This request identifier was already used.");
    return { command: present(existing.rows[0]), replayed: true };
  }
  const access = await permission(pool, auth);
  if (!access.allowed) {
    fail(403, access.reason === "customer_consent_required"
      ? "The customer has not allowed its service provider to send vehicle security commands."
      : "You do not have permission to send vehicle security commands.");
  }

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
    // Consent or a manager grant may have been withdrawn while telemetry was read.
    if (!(await permission(client, auth)).allowed) fail(403, "You do not have permission to send vehicle security commands.");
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
        rejection_reason,provider,idempotency_key,requested_by,requested_by_platform,requested_by_reseller,safety_evidence,completed_at,detail)
      VALUES($1,$2,$3,$4,$5,$6::varchar,$7,'simulated',$8,$9,$10,$11,$12,CASE WHEN $6::varchar='rejected' THEN clock_timestamp() END,$13)
      RETURNING *`,
    [auth.tenantId, vehicleId, vehicle.gps_installed_at, vehicle.traccar_device_id, body.command, reason ? "rejected" : "requested",
      reason, idempotency, ...actorIds(auth), evidence, reason ? "Rejected before submission by the safety checks." : null]));
    await event(client, row, "requested", auth);
    if (reason) await event(client, row, "rejected", auth, reason);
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
  const { rows: [full] } = await pool.query(`${COMMAND_SELECT} WHERE c.id=$1`, [row.id]);
  return { command: present(full), replayed: false };
}

// Recovery foundation: after a failed or unknown outcome, an authorized person records the physical state
// they verified outside the system (for example on site), with evidence. Requires recent reauthentication.
async function resolve(auth, vehicleId, commandId, body, headers) {
  if (!body || typeof body !== "object" || Object.keys(body).some(k => !["resolution", "evidence"].includes(k)) ||
      !RESOLUTIONS.includes(body.resolution) || typeof body.evidence !== "string") fail(400, "Choose the verified state and describe the evidence.");
  const evidence = body.evidence.trim();
  if (evidence.length < 10 || evidence.length > 500) fail(400, "Describe the evidence in 10 to 500 characters.");
  if (!reauthenticated(auth, headers.reauth)) fail(401, "Confirm your password again to record this resolution.", { reauthenticationRequired: true });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    if (!(await permission(client, auth)).allowed) fail(403, "You do not have permission to resolve vehicle security commands.");
    await expireUnconfirmed(client, auth.tenantId, vehicleId);
    const { rows: [row] } = await client.query(`UPDATE vehicle_commands SET resolution=$4,resolution_evidence=$5,resolved_at=clock_timestamp(),
        resolved_by=$6,resolved_by_platform=$7,resolved_by_reseller=$8,revision=revision+1
      WHERE id=$1 AND tenant_id=$2 AND vehicle_id=$3 AND resolution IS NULL AND status IN ('failed','unknown') RETURNING *`,
    [commandId, auth.tenantId, vehicleId, body.resolution, evidence, ...actorIds(auth)]);
    if (!row) {
      const { rowCount } = await client.query("SELECT 1 FROM vehicle_commands WHERE id=$1 AND tenant_id=$2 AND vehicle_id=$3",
        [commandId, auth.tenantId, vehicleId]);
      fail(rowCount ? 409 : 404, rowCount ? "Only a failed or unknown command without a resolution can be resolved." : "Command not found.");
    }
    await event(client, row, "manually_resolved", auth, body.resolution);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally { client.release(); }
  const { rows: [full] } = await pool.query(`${COMMAND_SELECT} WHERE c.id=$1`, [commandId]);
  return { command: present(full) };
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

const requireCustomerAdmin = (auth, message) => {
  if (kindOf(auth) !== "tenant" || auth.role !== "tenant_admin") fail(403, message);
};

async function setPermission(auth, userId, body) {
  if (kindOf(auth) !== "tenant" || auth.role !== "tenant_admin" || auth.customerType !== "business") fail(403, "Only a company administrator can grant this permission.");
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
  if (kindOf(auth) !== "tenant" || auth.role !== "tenant_admin" || auth.customerType !== "business") fail(403, "Only a company administrator can view this permission.");
  const { rows } = await pool.query(`SELECT id,full_name,email,vehicle_command_permission FROM users
    WHERE tenant_id=$1 AND role='manager' AND is_active ORDER BY full_name,id LIMIT 200`, [auth.tenantId]);
  return { managers: rows.map(row => ({ userId: String(row.id), name: row.full_name, email: row.email, allowed: row.vehicle_command_permission })) };
}

// Customer consent (Business administrators and Personal customers) for provider-initiated commands.
async function consent(auth) {
  requireCustomerAdmin(auth, "Only the account administrator can view this setting.");
  const { rows: [tenant] } = await pool.query("SELECT provider_vehicle_commands FROM tenants WHERE id=$1", [auth.tenantId]);
  return { providerMaySendCommands: tenant?.provider_vehicle_commands === true };
}
async function setConsent(auth, body) {
  requireCustomerAdmin(auth, "Only the account administrator can change this setting.");
  if (!body || typeof body !== "object" || Object.keys(body).length !== 1 || typeof body.providerMaySendCommands !== "boolean") fail(400, "Invalid setting.");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("UPDATE tenants SET provider_vehicle_commands=$2 WHERE id=$1", [auth.tenantId, body.providerMaySendCommands]);
    await client.query(`INSERT INTO vehicle_command_events(tenant_id,command_id,event,actor_id,detail)
      VALUES($1,NULL,'consent_changed',$2,$3)`, [auth.tenantId, auth.userId, `providerMaySendCommands=${body.providerMaySendCommands}`]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally { client.release(); }
  return consent(auth);
}

// The customer administrator's simulated notification inbox (nothing was delivered externally).
async function notifications(auth) {
  requireCustomerAdmin(auth, "Only the account administrator can view these notifications.");
  const { rows } = await pool.query(`SELECT n.id,n.event,n.channel,n.delivery,n.created_at,c.id AS command_id,c.command,c.vehicle_id,v.name AS vehicle_name
    FROM vehicle_command_notifications n JOIN vehicle_commands c ON (c.id,c.tenant_id)=(n.command_id,n.tenant_id)
    JOIN vehicles v ON (v.id,v.tenant_id)=(c.vehicle_id,c.tenant_id)
    WHERE n.tenant_id=$1 AND n.recipient_user_id=$2 AND n.channel='in_app' ORDER BY n.created_at DESC,n.id DESC LIMIT 50`,
  [auth.tenantId, auth.userId]);
  return { items: rows.map(row => ({ id: String(row.id), event: row.event, channel: row.channel, delivery: row.delivery, createdAt: row.created_at,
    commandId: String(row.command_id), command: row.command, vehicleId: String(row.vehicle_id), vehicleName: row.vehicle_name })) };
}

module.exports = { CommandError, mode, reauthenticate, reauthenticated, permission, safetyCheck, list, request, resolve,
  simulateDeviceResult, setPermission, managerPermissions, consent, setConsent, notifications, simulator, OUTCOME_TIMEOUT_MS };
