// MIG-06: controlled GPS device decommissioning (Step 43.6).
//
// Decommissioning retires a tracker from service. It is not deletion. The device row, its event history,
// installation intervals, provisioning attempts, SIM assignment history, subscription history, trips and alerts
// are all kept. Retired stays terminal (migration 011). The existing state rules apply unchanged: only an
// unallocated, uninstalled device can retire. Blockers name the existing action that clears them; nothing here
// ends a SIM assignment, cancels a subscription, releases an allocation or removes an installation as a side
// effect.
//
// The preview returns a fingerprint of the state it showed. Execution repeats every check under a row lock and
// refuses a different fingerprint, so a decision made on stale information is never applied. A repeated
// request for a device already decommissioned returns the original record (idempotent). No schema change: the
// record is a gps_device_events "lifecycle_changed" row with decommission details, plus a platform audit row.
const { createHash } = require("node:crypto");
const pool = require("../config/db");
const traccar = require("./traccar.service");
const { providerTime } = require("./vehicle-telemetry");
const { transaction, changeState, event } = require("./gps-inventory.service");
const { lockReseller } = require("./resellers");

class DecommissionError extends Error {
  constructor(status, message, extra = {}) { super(message); this.status = status; this.extra = extra; }
}
const fail = (status, message, extra) => { throw new DecommissionError(status, message, extra); };
const RECENT_CONTACT_MS = 24 * 3600000;
const masked = value => value ? `••••${String(value).slice(-4)}` : null;

// D-21: a Reseller reaches only its own stock (scope.resellerId); Platform reaches every device.
async function gather(db, deviceId, lock, scope = {}) {
  if (!/^[1-9]\d{0,18}$/.test(String(deviceId ?? ""))) fail(400, "Invalid device ID.");
  const { rows: [device] } = await db.query(`SELECT d.*,d.updated_at::text AS revision,t.name AS tenant_name FROM gps_devices d
    LEFT JOIN tenants t ON t.id=d.tenant_id WHERE d.id=$1 AND ($2::bigint IS NULL OR d.reseller_id=$2)${lock ? " FOR UPDATE OF d" : ""}`,
  [deviceId, scope.resellerId ?? null]);
  if (!device) fail(404, "GPS device not found.");
  const [vehicle, history, sim, subscription, provisioning, events, decommission] = await Promise.all([
    db.query(`SELECT v.id,v.name,v.registration_number FROM vehicles v
      WHERE (v.traccar_device_id,v.tenant_id)=($1,$2) AND $3='installed'`, [device.traccar_device_id, device.tenant_id, device.lifecycle_status]),
    db.query("SELECT count(*)::int AS count FROM vehicle_completed_installations WHERE inventory_id=$1", [device.id]),
    db.query(`SELECT a.id,s.label,s.iccid FROM sim_device_assignments a JOIN sim_cards s ON s.id=a.sim_id
      WHERE a.device_id=$1 AND a.ended_at IS NULL`, [device.id]),
    db.query("SELECT id,status FROM tracking_subscriptions WHERE device_id=$1 AND status<>'cancelled'", [device.id]),
    db.query("SELECT count(*)::int AS count FROM gps_provisioning_attempts WHERE device_id=$1 AND status IN ('pending','processing','retry')", [device.id]),
    db.query("SELECT count(*)::int AS count FROM gps_device_events WHERE device_id=$1", [device.id]),
    db.query(`SELECT e.id,e.created_at,e.details,COALESCE(p.full_name,r.full_name) AS full_name,e.reseller_admin_id FROM gps_device_events e
      LEFT JOIN platform_admins p ON p.id=e.platform_admin_id LEFT JOIN reseller_admins r ON r.id=e.reseller_admin_id
      WHERE e.device_id=$1 AND e.action='lifecycle_changed' AND e.details->>'decommissioned'='true' ORDER BY e.id DESC LIMIT 1`, [device.id]),
  ]);
  // D-22: an open tracked redirection blocks retirement. Migration 041 may not be applied yet.
  const { rows: [schema] } = await db.query("SELECT to_regclass('public.gps_redirection_operations') IS NOT NULL AS present");
  const redirectionOpen = schema.present && (await db.query("SELECT 1 FROM gps_redirection_operations WHERE device_id=$1 AND status IN ('pending','attempted')", [device.id])).rowCount > 0;
  return { device, redirectionOpen, vehicle: vehicle.rows[0] ?? null, completedInstallations: history.rows[0].count, sim: sim.rows[0] ?? null,
    subscription: subscription.rows[0] ?? null, provisioningActive: provisioning.rows[0].count > 0, events: events.rows[0].count,
    decommission: decommission.rows[0] ?? null };
}

// Blockers, each naming the existing action that clears it (pure).
function blockersFor(state) {
  const { device } = state;
  if (device.lifecycle_status === "retired") return [];
  const blockers = [];
  if (device.lifecycle_status === "installed") {
    blockers.push({ code: "installed", message: `Remove the tracker from ${state.vehicle?.registration_number ?? "its vehicle"} first.` });
  } else if (device.tenant_id) {
    blockers.push({ code: "allocated", message: `Release the allocation to ${device.tenant_name ?? "the customer"} first.` });
  }
  if (state.sim) blockers.push({ code: "sim_assigned", message: "End the SIM assignment in SIM Connectivity first. The SIM keeps its own lifecycle." });
  if (state.subscription) blockers.push({ code: "subscription", message: `Cancel or move the ${state.subscription.status} tracking subscription first.` });
  if (state.provisioningActive) blockers.push({ code: "provisioning", message: "Wait for the provisioning request to finish." });
  if (state.redirectionOpen) blockers.push({ code: "redirection", message: "Finish, fail or cancel the open redirection operation first." });
  return blockers;
}

// The whole device row is fingerprinted, so any change after the preview is detected.
const fingerprintOf = state => createHash("sha256").update(JSON.stringify([Object.entries(state.device).sort(([a], [b]) => a.localeCompare(b)), state.sim?.id ?? null,
  state.subscription ? [String(state.subscription.id), state.subscription.status] : null, state.provisioningActive, Boolean(state.redirectionOpen)])).digest("hex");

function record(row) {
  return row ? { at: row.created_at, by: row.full_name ?? (row.reseller_admin_id ? "Service provider" : "SNA Platform"), reason: row.details?.reason ?? null,
    fromLifecycle: row.details?.fromLifecycle ?? null } : null;
}

function view(state, contact) {
  const { device } = state;
  const blockers = blockersFor(state);
  const warnings = [];
  if (contact.available && contact.at != null && Date.now() - contact.at < RECENT_CONTACT_MS) {
    warnings.push("The tracker reported to SNA within the last 24 hours. If it is being migrated, confirm that the new provider receives it first (Redirection Assistance).");
  }
  if (!contact.available) warnings.push("The provider is unavailable, so the tracker's last contact is unknown.");
  return {
    device: { id: String(device.id), identifier: device.unique_identifier, name: device.device_name, manufacturer: device.manufacturer,
      model: device.model, lifecycleStatus: device.lifecycle_status, provisioningStatus: device.provisioning_status,
      customer: device.tenant_name ?? null, providerLinked: device.traccar_device_id != null },
    dependencies: {
      vehicle: state.vehicle && { id: String(state.vehicle.id), name: state.vehicle.name, registration: state.vehicle.registration_number },
      completedInstallations: state.completedInstallations, events: state.events,
      sim: state.sim && { label: state.sim.label, iccid: masked(state.sim.iccid) },
      subscription: state.subscription && { id: String(state.subscription.id), status: state.subscription.status },
      provisioningActive: state.provisioningActive,
      lastProviderContact: contact.at == null ? null : new Date(contact.at).toISOString(),
    },
    retained: ["Device record and identifier", "Device event history", "Completed installation intervals", "Provisioning attempts",
      "SIM assignment history", "Tracking subscription history", "Trips, alerts and reports for past installations"],
    providerRecord: "The provider's device record is kept. SNA does not delete or change it.",
    decommissioned: device.lifecycle_status === "retired",
    decommission: record(state.decommission),
    canDecommission: device.lifecycle_status !== "retired" && blockers.length === 0,
    blockers, warnings, fingerprint: fingerprintOf(state),
  };
}

async function lastContact(device) {
  if (!device.traccar_device_id) return { available: true, at: null };
  try {
    const provider = await traccar.getDevice(String(device.traccar_device_id));
    const at = providerTime(provider?.lastUpdate);
    return { available: true, at: Number.isFinite(at) ? at : null };
  } catch { return { available: false, at: null }; }
}

async function preview(deviceId, scope = {}) {
  const state = await gather(pool, deviceId, false, scope);
  return view(state, await lastContact(state.device));
}

function parseRequest(body) {
  const keys = ["reason", "fingerprint", "confirm"];
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some(key => !keys.includes(key))) {
    fail(400, "Invalid decommission request.");
  }
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  if (reason.length < 10 || reason.length > 500 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(reason)) {
    fail(400, "Give a reason of 10 to 500 characters.");
  }
  if (body.confirm !== true) fail(400, "Confirm the decommissioning.");
  if (typeof body.fingerprint !== "string" || !/^[a-f0-9]{64}$/.test(body.fingerprint)) fail(400, "Preview the decommissioning first.");
  return { reason, fingerprint: body.fingerprint };
}

// actor: a platform admin id (or { adminId }), or { reseller: resellerAuth } for a Reseller's own stock (D-21).
async function execute(actor, deviceId, body) {
  const { reason, fingerprint } = parseRequest(body);
  const reseller = typeof actor === "object" && actor?.reseller ? actor.reseller : null;
  const adminId = reseller ? null : typeof actor === "object" ? actor.adminId : actor;
  return transaction(async client => {
    if (reseller) await lockReseller(client, reseller);
    else {
      const { rowCount } = await client.query("SELECT id FROM platform_admins WHERE id=$1 AND is_active FOR SHARE", [adminId]);
      if (!rowCount) fail(401, "Platform session is unavailable.");
    }
    const state = await gather(client, deviceId, true, reseller ? { resellerId: reseller.resellerId } : {});
    // Idempotent: a repeated request returns the original outcome and changes nothing.
    if (state.device.lifecycle_status === "retired") {
      return { replayed: true, deviceId: String(state.device.id), lifecycleStatus: "retired", decommission: record(state.decommission) };
    }
    if (fingerprintOf(state) !== fingerprint) fail(409, "The device changed after the preview. Review it again.");
    const blockers = blockersFor(state);
    if (blockers.length) fail(409, "This device cannot be decommissioned yet.", { blockers });
    const from = state.device.lifecycle_status;
    await changeState(client, state.device, "retired", null);
    const details = { decommissioned: true, reason, fromLifecycle: from, toLifecycle: "retired", tenantId: null,
      retained: { completedInstallations: state.completedInstallations, events: state.events } };
    await event(client, state.device.id, "lifecycle_changed", reseller ? { resellerAdminId: reseller.id } : { adminId }, details);
    if (reseller) {
      await client.query(`INSERT INTO reseller_audit(reseller_id,reseller_admin_id,action,target_id,lifecycle_details)
        VALUES($1,$2,'gps_device.decommissioned',$3,$4::jsonb)`, [reseller.resellerId, reseller.id, state.device.id, JSON.stringify({ reason, fromLifecycle: from })]);
    } else {
      await client.query(`INSERT INTO platform_audit_logs(platform_admin_id,action,resource_type,resource_id,details)
        VALUES($1,'gps_device.decommissioned','gps_device',$2,$3::jsonb)`, [adminId, state.device.id, JSON.stringify({ reason, fromLifecycle: from })]);
    }
    const { rows: [saved] } = await client.query(`SELECT e.id,e.created_at,e.details,COALESCE(p.full_name,r.full_name) AS full_name,e.reseller_admin_id
      FROM gps_device_events e LEFT JOIN platform_admins p ON p.id=e.platform_admin_id LEFT JOIN reseller_admins r ON r.id=e.reseller_admin_id
      WHERE e.device_id=$1 ORDER BY e.id DESC LIMIT 1`, [state.device.id]);
    return { replayed: false, deviceId: String(state.device.id), lifecycleStatus: "retired", decommission: record(saved) };
  });
}

module.exports = { DecommissionError, blockersFor, fingerprintOf, parseRequest, preview, execute };
