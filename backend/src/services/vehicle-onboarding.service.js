// Batch C C4 / UVW-13: single-window vehicle onboarding.
//
// One submission adds a vehicle and, in the same transaction:
// * no tracker (mode "none");
// * an existing verified tracker (mode "existing"): one already allocated to the customer or, for a reseller,
//   one from the reseller's own verified stock, which is allocated to the customer and installed;
// * a new tracker (mode "register"): the tracker is registered for provider verification with an intent to
//   install it on this vehicle. The provisioning worker installs it after verification only if the vehicle is
//   still eligible; otherwise it stays reserved for an explicit installation (migration 036).
// Optionally the map icon and, for an existing tracker with a SIM, the SIM's descriptive details are saved.
//
// Vehicle, tracker, SIM and installation remain separate records with their own history. Everything is
// all-or-nothing: a duplicate registration number or tracker identifier, a full tracking capacity or a lost
// permission leaves nothing behind. Subscriptions are never activated here (PO Decision 1).
//
// Scopes: { kind: "tenant", auth } for a customer session, { kind: "reseller", auth, tenantId } for a reseller
// administrator acting for an assigned, active customer under its own identity.
const { randomUUID } = require("node:crypto");
const pool = require("../config/db");
const inventory = require("./gps-inventory.service");
const vehicleRepository = require("../repositories/vehicle.repository");
const icons = require("../routes/vehicle-map-icons.routes");
const sims = require("./sim-inventory.service");
const R = require("./resellers");

const { fail } = inventory;
const MODES = ["none", "existing", "register"];
const IDENTIFIER = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/;
const ID = /^[1-9]\d{0,18}$/;

const isObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const text = (value, max, required = false) => value === undefined || value === null ? !required
  : typeof value === "string" && value.trim().length <= max && (!required || value.trim().length > 0);
const clean = (value) => typeof value === "string" ? value.trim() || null : null;
const only = (value, keys) => isObject(value) && Object.keys(value).every((key) => keys.includes(key));

function parse(body) {
  if (!only(body, ["vehicle", "gps", "mapIcon", "sim"]) || !isObject(body.vehicle) || !isObject(body.gps)) {
    fail(400, "Enter the vehicle and GPS tracker details.");
  }
  const { vehicle, gps } = body;
  if (!only(vehicle, ["name", "registrationNumber", "make", "model"]) || !text(vehicle.name, 150, true) ||
      !text(vehicle.registrationNumber, 50) || !text(vehicle.make, 100) || !text(vehicle.model, 100)) {
    fail(400, "Enter valid vehicle details.");
  }
  if (!MODES.includes(gps.mode)) fail(400, "Choose how the GPS tracker is set up.");
  if (gps.mode === "none" && !only(gps, ["mode"])) fail(400, "Enter valid GPS tracker details.");
  if (gps.mode === "existing" && (!only(gps, ["mode", "traccarDeviceId"]) || !ID.test(String(gps.traccarDeviceId ?? "")))) {
    fail(400, "Choose a verified GPS tracker.");
  }
  if (gps.mode === "register" && (!only(gps, ["mode", "uniqueId", "name", "manufacturer", "model"]) ||
      typeof gps.uniqueId !== "string" || !IDENTIFIER.test(gps.uniqueId.trim()) || !text(gps.name, 150, true) ||
      !text(gps.manufacturer, 100) || !text(gps.model, 100))) {
    fail(400, "Enter valid GPS tracker details.");
  }
  if (body.mapIcon !== undefined && (!only(body.mapIcon, ["category", "icon"]) ||
      [body.mapIcon.category, body.mapIcon.icon].some((value) => value != null && !icons.ICONS.includes(value)))) {
    fail(400, "Choose a vehicle category and icon from the catalog.");
  }
  if (body.sim !== undefined) {
    if (gps.mode !== "existing") fail(400, "SIM details apply to an existing tracker. A new tracker's SIM is assigned by SNA.");
    if (!only(body.sim, ["customerLabel", "customerNotes"]) || !Object.keys(body.sim).length) fail(400, "Enter the SIM label or notes.");
  }
  return {
    vehicle: { name: vehicle.name.trim(), registrationNumber: clean(vehicle.registrationNumber), make: clean(vehicle.make), model: clean(vehicle.model) },
    gps: gps.mode === "existing" ? { mode: "existing", traccarDeviceId: String(gps.traccarDeviceId) }
      : gps.mode === "register" ? { mode: "register", uniqueId: gps.uniqueId.trim(), name: gps.name.trim(),
        manufacturer: clean(gps.manufacturer), model: clean(gps.model) } : { mode: "none" },
    mapIcon: body.mapIcon && (body.mapIcon.category != null || body.mapIcon.icon != null) ? body.mapIcon : null,
    sim: body.sim ?? null,
  };
}

// Who may do what: customers follow their existing rules; resellers act for assigned customers.
function permit(scope, request) {
  if (scope.kind === "tenant") {
    const { role, customerType } = scope.auth;
    if (!["tenant_admin", "manager"].includes(role)) fail(403, "You do not have permission to add vehicles.");
    if (request.gps.mode === "register" && (role !== "tenant_admin" || customerType !== "business")) {
      fail(403, "Only a company administrator can register new GPS devices.");
    }
    // PO Decision 3: only Business company administrators edit SIM details.
    if (request.sim && (role !== "tenant_admin" || customerType !== "business")) fail(403, "Only a company administrator can edit SIM details.");
  }
}

async function onboard(scope, body) {
  const request = parse(body);
  permit(scope, request);
  const reseller = scope.kind === "reseller" ? scope.auth : null;
  const tenantId = String(reseller ? scope.tenantId : scope.auth.tenantId);
  if (!ID.test(tenantId)) fail(400, "Invalid customer ID.");
  if (reseller) {
    // Scope first, so another reseller's customer is indistinguishable from a missing one.
    const { rowCount } = await pool.query("SELECT 1 FROM tenants WHERE id=$1 AND reseller_id=$2", [tenantId, reseller.resellerId]);
    if (!rowCount) fail(404, "Customer not found.");
  }
  // Attribution for inventory events, icons and SIM audit.
  const deviceActor = reseller ? { resellerAdminId: reseller.id } : scope.auth;
  const iconActor = reseller ? { actor: "reseller", adminId: reseller.id, resellerId: reseller.resellerId, tenantId } : scope.auth;
  // GPS-IMEI-UNIQUE-01: a new tracker identifier must not be registered anywhere on the platform (checked before
  // any lock is taken; the global unique index remains the final authority).
  if (request.gps.mode === "register") await inventory.requireIdentifierAvailable(request.gps.uniqueId);
  try {
    return await inventory.transaction(async (client) => {
      if (reseller) {
        await R.lockReseller(client, reseller);
        const { rowCount } = await client.query("SELECT 1 FROM tenants WHERE id=$1 AND reseller_id=$2 FOR SHARE", [tenantId, reseller.resellerId]);
        if (!rowCount) fail(404, "Customer not found.");
      }
      await inventory.lockTrackingCapacity(client, tenantId);
      await inventory.lockTenant(client, tenantId);
      await inventory.revalidateActor(client, tenantId, deviceActor);
      await inventory.requireAvailableSlot(client, tenantId);

      let device = null;
      if (request.gps.mode === "existing") {
        const { rows: [candidate] } = await client.query("SELECT * FROM gps_devices WHERE traccar_device_id=$1 FOR UPDATE", [request.gps.traccarDeviceId]);
        // A reseller may take a verified tracker from its own unallocated stock: allocate it to the customer first.
        if (reseller && candidate && candidate.tenant_id === null && String(candidate.reseller_id) === String(reseller.resellerId) &&
            candidate.lifecycle_status === "available") {
          inventory.requireProvisioned(candidate);
          await inventory.changeState(client, candidate, "reserved", tenantId);
          await inventory.event(client, candidate.id, "allocated", deviceActor,
            { fromTenantId: null, toTenantId: tenantId, fromLifecycle: "available", toLifecycle: "reserved", onboarding: true });
        }
        device = await inventory.reservedDevice(client, tenantId, request.gps.traccarDeviceId);
      }

      const vehicle = await vehicleRepository.createVehicle(tenantId, { ...request.vehicle, traccarDeviceId: device ? device.traccar_device_id : null }, client);
      if (device) {
        await inventory.changeState(client, device, "installed", tenantId);
        await inventory.event(client, device.id, "installed", deviceActor,
          { tenantId, vehicleId: vehicle.id, fromLifecycle: "reserved", toLifecycle: "installed", onboarding: true });
      }

      let registration = null;
      if (request.gps.mode === "register") {
        const { gps } = request;
        const { rows: [created] } = await client.query(reseller
          ? `INSERT INTO gps_devices(reseller_id,device_name,unique_identifier,manufacturer,model,status,lifecycle_status,provisioning_status)
               VALUES ($1,$2,$3,$4,$5,'available','available','pending') RETURNING id`
          : `INSERT INTO gps_devices(tenant_id,reseller_id,device_name,unique_identifier,manufacturer,model,status,
               lifecycle_status,provisioning_status,customer_managed)
             SELECT id,reseller_id,$2,$3,$4,$5,'assigned','reserved','pending',true FROM tenants WHERE id=$1 RETURNING id`,
        [reseller ? reseller.resellerId : tenantId, gps.name, gps.uniqueId, gps.manufacturer, gps.model]);
        if (reseller) {
          await inventory.event(client, created.id, "registered", deviceActor, { toLifecycle: "available", resellerId: String(reseller.resellerId), onboarding: true });
        }
        const { rows: [attempt] } = await client.query(reseller
          ? `INSERT INTO gps_provisioning_attempts(device_id,reseller_admin_id,reseller_actor_version,customer_nonce,mode,status,install_vehicle_id)
               VALUES ($1,$2,$3,$4,'provision','pending',$5) RETURNING id`
          : `INSERT INTO gps_provisioning_attempts(device_id,tenant_user_id,tenant_actor_version,customer_nonce,mode,status,install_vehicle_id)
               VALUES ($1,$2,$3,$4,'provision','pending',$5) RETURNING id`,
        [created.id, reseller ? reseller.id : scope.auth.userId, reseller ? reseller.version : scope.auth.tokenVersion, randomUUID(), vehicle.id]);
        await client.query("INSERT INTO gps_provisioning_events (attempt_id,action) VALUES ($1,$2)",
          [attempt.id, reseller ? "reseller_provisioning_requested" : "customer_provisioning_requested"]);
        await client.query("INSERT INTO gps_provisioning_events (attempt_id,action) VALUES ($1,'onboarding_install_requested')", [attempt.id]);
        registration = { deviceId: String(created.id), provisioningStatus: "pending" };
      }

      const mapIcon = request.mapIcon ? await icons.saveIcon(iconActor, vehicle.id, request.mapIcon, client) : null;

      let sim = null;
      if (request.sim) {
        const { rows: [assignment] } = await client.query("SELECT sim_id FROM sim_device_assignments WHERE device_id=$1 AND ended_at IS NULL", [device.id]);
        if (!assignment) fail(409, "This tracker has no SIM assigned. SNA assigns SIMs to trackers.");
        const simScope = reseller ? { kind: "reseller", resellerId: reseller.resellerId, adminId: reseller.id }
          : { kind: "tenant", tenantId, userId: scope.auth.userId };
        sim = await sims.updateCustomerDetails(simScope, assignment.sim_id, request.sim, client);
      }

      const summary = { vehicleId: String(vehicle.id), gpsMode: request.gps.mode,
        trackerId: device ? String(device.id) : registration?.deviceId ?? null, mapIcon: Boolean(mapIcon), sim: Boolean(sim) };
      if (reseller) {
        await client.query(`INSERT INTO reseller_audit(reseller_id,reseller_admin_id,action,target_id,lifecycle_details)
          VALUES($1,$2,'vehicle.onboarded',$3,$4::jsonb)`, [reseller.resellerId, reseller.id, vehicle.id, JSON.stringify({ tenantId, ...summary })]);
      }
      return {
        vehicle: { id: String(vehicle.id), name: vehicle.name, registrationNumber: vehicle.registration_number ?? vehicle.registrationNumber ?? null },
        gps: request.gps.mode === "existing" ? { mode: "existing", status: "installed", traccarDeviceId: String(device.traccar_device_id) }
          : request.gps.mode === "register" ? { mode: "register", status: "pending_verification", ...registration } : { mode: "none", status: "none" },
        mapIcon, sim: sim ? { simId: String(sim.simId ?? sim.id ?? ""), customerLabel: sim.customerLabel ?? null } : null,
        // PO Decision 1: installation never starts billing; SNA billing activates tracking service explicitly.
        subscription: { status: "not_active", note: "Tracking service is activated separately by SNA billing or your service provider." },
      };
    });
  } catch (error) {
    if (error.code === "23505") {
      const constraint = String(error.constraint ?? "");
      fail(409, inventory.isDuplicateIdentifier(error) ? inventory.DUPLICATE_IDENTIFIER
        : constraint.includes("install") ? "This vehicle already has a pending tracker installation."
          : "This registration number is already used by an active vehicle.");
    }
    if (error.code === "23503") fail(409, "The GPS tracker allocation is no longer valid.");
    throw error;
  }
}

// What the onboarding form can offer for this customer: verified trackers allocated to the customer and, for a
// reseller, verified trackers in its own unallocated stock; the map-icon catalog; whether SIM editing applies.
async function options(scope) {
  const reseller = scope.kind === "reseller" ? scope.auth : null;
  const tenantId = String(reseller ? scope.tenantId : scope.auth.tenantId);
  if (!ID.test(tenantId)) fail(400, "Invalid customer ID.");
  const { rows: [tenant] } = await pool.query("SELECT id,name,customer_type,status,reseller_id FROM tenants WHERE id=$1", [tenantId]);
  if (!tenant || (reseller && String(tenant.reseller_id) !== String(reseller.resellerId))) fail(404, "Customer not found.");
  const { rows } = await pool.query(`SELECT d.traccar_device_id,d.device_name,d.unique_identifier,d.tenant_id IS NULL AS stock,
      EXISTS (SELECT 1 FROM sim_device_assignments a WHERE a.device_id=d.id AND a.ended_at IS NULL) AS has_sim
    FROM gps_devices d
    WHERE d.provisioning_status='provisioned' AND d.traccar_device_id IS NOT NULL
      AND ((d.tenant_id=$1 AND d.lifecycle_status='reserved') OR ($2::bigint IS NOT NULL AND d.tenant_id IS NULL
        AND d.reseller_id=$2 AND d.lifecycle_status='available'))
    ORDER BY stock,d.device_name NULLS LAST,d.id LIMIT 200`, [tenantId, reseller ? reseller.resellerId : null]);
  const capacity = await inventory.trackingCapacity(pool, tenantId);
  const tenantRole = scope.kind === "tenant" ? scope.auth.role : null;
  return {
    customer: { id: String(tenant.id), name: tenant.name, customerType: tenant.customer_type, active: tenant.status === "active" },
    capacity,
    trackers: rows.map((row) => ({ traccarDeviceId: String(row.traccar_device_id), name: row.device_name || row.unique_identifier,
      identifier: row.unique_identifier, source: row.stock ? "reseller_stock" : "allocated", hasSim: row.has_sim })),
    canRegister: reseller ? true : tenantRole === "tenant_admin" && tenant.customer_type === "business",
    canEditSim: reseller ? true : tenantRole === "tenant_admin" && tenant.customer_type === "business",
    iconCatalog: icons.ICONS,
  };
}

module.exports = { onboard, options, parse };
