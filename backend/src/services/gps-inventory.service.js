const pool = require("../config/db");
const traccar = require("./traccar.service");

class InventoryError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function fail(status, message) {
  throw new InventoryError(status, message);
}

// GPS-IMEI-UNIQUE-01: a tracker identifier (IMEI) is unique across the whole platform, whatever tenant or reseller
// holds the device. PostgreSQL enforces it with gps_devices_unique_identifier_idx (migration 011, one global index
// on lower(btrim(unique_identifier))), which also settles concurrent registrations. The message never says who
// holds the identifier.
const IDENTIFIER_INDEX = "gps_devices_unique_identifier_idx";
const DUPLICATE_IDENTIFIER = "This GPS identifier (IMEI) is already registered on the platform.";
const foldIdentifier = (value) => value.trim().toLowerCase();
const isDuplicateIdentifier = (error) => error?.code === "23505" && error.constraint === IDENTIFIER_INDEX;

// Identifiers (folded) among `identifiers` that are already registered. Devices linked before migration 011 may have
// no local identifier; theirs exists only in Traccar. While any such device exists, Traccar is consulted, and an
// unavailable Traccar refuses the registration (fail closed) instead of risking a duplicate. A Traccar device not
// linked to any local record is not a registration and does not block (provisioning may adopt it).
async function registeredIdentifiers(identifiers, { exceptDeviceId = null, db = pool } = {}) {
  const keys = [...new Set(identifiers.filter((value) => typeof value === "string" && value.trim()).map(foldIdentifier))];
  if (!keys.length) return new Set();
  const { rows: [found] } = await db.query(
    `SELECT ARRAY(SELECT lower(btrim(unique_identifier)) FROM gps_devices
                   WHERE lower(btrim(unique_identifier)) = ANY($1::text[]) AND ($2::bigint IS NULL OR id <> $2)) AS taken,
            ARRAY(SELECT traccar_device_id::text FROM gps_devices
                   WHERE unique_identifier IS NULL AND traccar_device_id IS NOT NULL AND ($2::bigint IS NULL OR id <> $2)) AS unlabelled`,
    [keys, exceptDeviceId]
  );
  const taken = new Set(found.taken);
  if (!found.unlabelled.length) return taken;
  const unlabelled = new Set(found.unlabelled);
  let devices;
  try {
    devices = await traccar.provisioningDevices();
  } catch {
    devices = null;
  }
  if (!Array.isArray(devices)) {
    fail(502, "Traccar is unavailable, so the identifier cannot be checked against existing trackers. Try again later.");
  }
  for (const device of devices) {
    if (unlabelled.has(String(device?.id)) && typeof device.uniqueId === "string" && keys.includes(foldIdentifier(device.uniqueId))) {
      taken.add(foldIdentifier(device.uniqueId));
    }
  }
  return taken;
}

async function requireIdentifierAvailable(identifier, options) {
  if ((await registeredIdentifiers([identifier], options)).size) fail(409, DUPLICATE_IDENTIFIER);
}

function respondError(res, error) {
  if (error instanceof InventoryError) return res.status(error.status).json({ message: error.message });
  if (isDuplicateIdentifier(error)) return res.status(409).json({ message: DUPLICATE_IDENTIFIER });
  if (error.code === "23505") return res.status(409).json({ message: "The identifier, registration, or device is already in use." });
  if (error.code === "23503" || error.code === "23514" || error.code === "40P01") {
    return res.status(409).json({ message: "A related record changed. Refresh and try again." });
  }
  console.error("GPS inventory operation failed:", error.code || error.name);
  return res.status(500).json({ message: "GPS inventory operation failed." });
}

function parseId(value) {
  if (typeof value !== "string" && (typeof value !== "number" || !Number.isSafeInteger(value))) return null;
  const id = String(value);
  return /^[1-9][0-9]{0,18}$/.test(id) && BigInt(id) <= 9223372036854775807n ? id : null;
}

async function transaction(operation) {
  const client = await pool.connect();
  let releaseError;
  try {
    await client.query("BEGIN");
    const result = await operation(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      releaseError = rollbackError;
    }
    throw error;
  } finally {
    client.release(releaseError);
  }
}

async function lockTenant(client, tenantId, allowInactive = false) {
  const { rows } = await client.query("SELECT id, status FROM tenants WHERE id = $1 FOR SHARE", [tenantId]);
  if (!rows.length) fail(404, "Tenant not found.");
  if (!allowInactive && rows[0].status !== "active") fail(409, "This operation requires an active tenant.");
}

async function event(client, deviceId, action, actor, details) {
  await client.query(
    `INSERT INTO gps_device_events (device_id, action, platform_admin_id, tenant_user_id, details,reseller_admin_id)
     VALUES ($1, $2, $3, $4, $5,$6)`,
    [deviceId, action, actor.adminId ?? null, actor.userId ?? null, details,actor.resellerAdminId??null]
  );
}

function legacyStatus(lifecycle) {
  if (lifecycle === "available") return "available";
  if (lifecycle === "faulty" || lifecycle === "retired") return "inactive";
  return "assigned";
}

async function changeState(client, device, lifecycle, tenantId) {
  await client.query(
    `UPDATE gps_devices SET lifecycle_status = $2, status = $3, tenant_id = $4, updated_at = NOW()
     WHERE id = $1`,
    [device.id, lifecycle, legacyStatus(lifecycle), tenantId]
  );
}

function requireProvisioned(device) {
  if (device.provisioning_status !== "provisioned" || !device.traccar_device_id) {
    fail(409, "Verify GPS provisioning before assigning, allocating, or installing this device.");
  }
}

async function changeAllocation({ deviceId, byTraccarId = false, targetTenantId, action, actor, authorizeAllocation }) {
  return transaction(async (client) => {
    if (targetTenantId) await lockTenant(client, targetTenantId);
    const { rows: [device] } = await client.query(
      `SELECT * FROM gps_devices WHERE ${byTraccarId ? "traccar_device_id" : "id"} = $1 FOR UPDATE`,
      [deviceId]
    );
    if (!device) fail(404, "GPS device not found.");
    if (authorizeAllocation) await authorizeAllocation(client,device);
    if (targetTenantId) requireProvisioned(device);
    const previous = device.tenant_id;
    const lifecycle = device.lifecycle_status;
    if (lifecycle === "installed") fail(409, "Remove the device from its vehicle before changing allocation.");
    if (action === "allocated" && (lifecycle !== "available" || previous)) {
      fail(409, "Only available devices can be allocated.");
    }
    if (action === "released" && (!previous || !["reserved", "faulty"].includes(lifecycle))) {
      fail(409, "This device has no releasable allocation.");
    }
    if (action === "transferred" && (lifecycle !== "reserved" || previous === targetTenantId)) {
      fail(409, "Only a reserved device can be transferred to a different tenant.");
    }
    const next = targetTenantId ? "reserved" : lifecycle === "faulty" ? "faulty" : "available";
    await changeState(client, device, next, targetTenantId);
    await event(client, device.id, action, actor, {
      fromTenantId: previous, toTenantId: targetTenantId, fromLifecycle: lifecycle, toLifecycle: next,
    });
    return { id: device.id, traccarDeviceId: device.traccar_device_id, tenantId: targetTenantId,
      lifecycleStatus: next, status: legacyStatus(next) };
  });
}

async function revalidateActor(client, tenantId, actor) {
  if (!actor.userId) return;
  const { rowCount } = await client.query(
    `SELECT id FROM users WHERE tenant_id = $1 AND id = $2 AND is_active
       AND token_version = $3 AND role IN ('tenant_admin', 'manager') FOR SHARE`,
    [tenantId, actor.userId, actor.tokenVersion]
  );
  if (!rowCount) fail(403, "Vehicle management permission is no longer valid.");
}

async function reservedDevice(client, tenantId, traccarDeviceId) {
  const { rows: [device] } = await client.query(
    "SELECT * FROM gps_devices WHERE tenant_id = $1 AND traccar_device_id = $2 FOR UPDATE",
    [tenantId, traccarDeviceId]
  );
  if (!device) fail(404, "Allocated GPS device not found.");
  requireProvisioned(device);
  if (device.lifecycle_status !== "reserved") fail(409, "GPS device is already installed or unavailable.");
  return device;
}

async function trackingCapacity(client, tenantId) {
  const {rows:[capacity]} = await client.query(
    `SELECT (SELECT version.device_limit
        FROM billing_subscriptions subscription
        JOIN LATERAL (SELECT plan_version_id FROM billing_subscription_terms
          WHERE subscription_id=subscription.id AND effective_on<=GREATEST(subscription.starts_on,(NOW() AT TIME ZONE 'Asia/Karachi')::date)
          ORDER BY effective_on DESC,id DESC LIMIT 1) terms ON TRUE
        JOIN billing_plan_versions version ON version.id=terms.plan_version_id
        WHERE subscription.tenant_id=$1 AND subscription.status IN ('trialing','active','past_due','suspended')) AS authorized,
      (SELECT count(*)::integer FROM vehicles WHERE tenant_id=$1 AND archived_at IS NULL) AS utilized`,
    [tenantId]
  );
  return {...capacity,available:capacity.authorized == null ? null : Math.max(0,capacity.authorized-capacity.utilized)};
}

async function lockTrackingCapacity(client,tenantId) {
  await client.query("SELECT id FROM tenants WHERE id=$1 FOR NO KEY UPDATE",[tenantId]);
}

async function requireAvailableSlot(client,tenantId) {
  const {available} = await trackingCapacity(client,tenantId);
  if (available === 0) fail(409,"No vehicle slots are available. Contact your service provider.");
}

async function recordVehicleCreation(tenantId, traccarDeviceId, actor, createVehicle) {
  return transaction(async (client) => {
    await lockTrackingCapacity(client,tenantId);
    await lockTenant(client, tenantId);
    await revalidateActor(client, tenantId, actor);
    await requireAvailableSlot(client,tenantId);
    const device = traccarDeviceId ? await reservedDevice(client, tenantId, traccarDeviceId) : null;
    const vehicle = await createVehicle(client);
    if (!device) return vehicle;
    await changeState(client, device, "installed", tenantId);
    await event(client, device.id, "installed", actor, {
      tenantId, vehicleId: vehicle.id, fromLifecycle: "reserved", toLifecycle: "installed",
    });
    return vehicle;
  });
}

async function setInstallationInTransaction(client,{ tenantId, vehicleId, traccarDeviceId, fromVehicleId, expected, actor, removeDeviceId, completionReason }) {
    // Platform administrators can recover an installed device from a suspended account.
    await lockTenant(client, tenantId, !traccarDeviceId && Boolean(actor.adminId));
    await revalidateActor(client, tenantId, actor);

    const { rows: vehicles } = await client.query(
      `SELECT id, traccar_device_id,gps_installed_at::text AS installation FROM vehicles
       WHERE tenant_id = $1 AND archived_at IS NULL AND id = ANY($2::bigint[]) ORDER BY id FOR UPDATE`,
      [tenantId, fromVehicleId ? [vehicleId, fromVehicleId] : [vehicleId]]
    );
    const target = vehicles.find((vehicle) => vehicle.id === vehicleId);
    const source = vehicles.find((vehicle) => vehicle.id === fromVehicleId);
    if (!target || (fromVehicleId && !source)) fail(404, "Vehicle not found.");
    if (expected !== undefined && target.traccar_device_id !== expected) {
      fail(409, "The vehicle's device changed. Refresh and try again.");
    }
    if (source && source.traccar_device_id !== traccarDeviceId) {
      fail(409, "The source vehicle no longer has this device.");
    }
    if (target.traccar_device_id === traccarDeviceId && !removeDeviceId) return;

    const ids = [target.traccar_device_id, traccarDeviceId].filter(Boolean);
    const { rows: devices } = await client.query(
      `SELECT * FROM gps_devices WHERE tenant_id = $1 AND traccar_device_id = ANY($2::bigint[])
       ORDER BY id FOR UPDATE`,
      [tenantId, ids]
    );
    const previous = devices.find((device) => device.traccar_device_id === target.traccar_device_id);
    const next = devices.find((device) => device.traccar_device_id === traccarDeviceId);
    if (removeDeviceId && previous?.id !== removeDeviceId) fail(409, "This installation has already changed.");
    if (traccarDeviceId && !next) fail(404, "Allocated GPS device not found.");
    if (next) requireProvisioned(next);
    if (next && next.lifecycle_status !== (source ? "installed" : "reserved")) {
      fail(409, "GPS device is already installed or unavailable.");
    }

    if (source) {
      await client.query(
        `UPDATE vehicles SET traccar_device_id = NULL, gps_installed_at = NULL, updated_at = NOW()
         WHERE tenant_id = $1 AND id = $2`, [tenantId, source.id]
      );
    }
    await client.query(
      `UPDATE vehicles SET traccar_device_id = $3::bigint,
         gps_installed_at = CASE WHEN $3::bigint IS NULL THEN NULL ELSE clock_timestamp() END,
         updated_at = NOW() WHERE tenant_id = $1 AND id = $2`,
      [tenantId, target.id, traccarDeviceId]
    );

    for (const vehicle of [source,target].filter(item=>item?.installation)) {
      const reason=vehicle===source ? "transferred" : completionReason ?? (next ? "replaced" : "removed");
      await client.query(
        `UPDATE vehicle_completed_installations h SET completion_reason=$4,device_identifier=d.unique_identifier
         FROM gps_devices d WHERE d.id=h.inventory_id AND h.tenant_id=$1 AND h.vehicle_id=$2 AND h.started_at=$3`,
        [tenantId,vehicle.id,vehicle.installation,reason]
      );
    }
    if (previous) {
      await changeState(client, previous, "reserved", tenantId);
      await event(client, previous.id, next ? "replaced" : "removed", actor, {
        tenantId, vehicleId: target.id, replacementDeviceId: next?.id ?? null,
        fromLifecycle: "installed", toLifecycle: "reserved",
      });
    }
    if (next) {
      if (!source) await changeState(client, next, "installed", tenantId);
      await event(client, next.id, source ? "reassigned" : "installed", actor, {
        tenantId, vehicleId: target.id, fromVehicleId: source?.id ?? null,
        previousDeviceId: previous?.id ?? null, fromLifecycle: next.lifecycle_status, toLifecycle: "installed",
      });
    }
}

async function setInstallation(options) {
  return transaction(client => setInstallationInTransaction(client,options));
}

async function archiveVehicle(tenantId,vehicleId,actor,before) {
  return transaction(async client => {
    // An operator revalidates its own session and scope first, in the same transaction.
    if (before) await before(client);
    await lockTrackingCapacity(client,tenantId);
    await setInstallationInTransaction(client,{tenantId,vehicleId,traccarDeviceId:null,actor,completionReason:"vehicle_archived"});
    await client.query("UPDATE vehicles SET archived_at=clock_timestamp() WHERE tenant_id=$1 AND id=$2",[tenantId,vehicleId]);
    await client.query(
      "UPDATE driver_assignments SET ended_at=GREATEST(clock_timestamp(),started_at) WHERE tenant_id=$1 AND vehicle_id=$2 AND ended_at IS NULL",
      [tenantId,vehicleId]
    );
  });
}

module.exports = {
  InventoryError, fail, respondError, parseId, transaction, event, changeState, changeAllocation,
  recordVehicleCreation, setInstallation, requireProvisioned, trackingCapacity, setInstallationInTransaction, archiveVehicle, revalidateActor, lockTenant,
  lockTrackingCapacity, requireAvailableSlot, reservedDevice,
  DUPLICATE_IDENTIFIER, isDuplicateIdentifier, registeredIdentifiers, requireIdentifierAvailable,
};
