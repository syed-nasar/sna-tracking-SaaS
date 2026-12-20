// PO Decision 4 / VEH-ON-BEHALF-01: SNA Platform and Reseller administrators operate customer vehicles
// under their own identity. Every vehicle request is scoped by operatorForVehicle (resellers reach only
// customers assigned to them) and attributed to the operator, never to a customer user.
//
// Mounted at /api/platform/vehicles (platform) and /api/reseller/vehicles (reseller).
const express = require("express");
const rateLimit = require("express-rate-limit");
const pool = require("../config/db");
const { requirePlatformAuth } = require("../middleware/platform-auth.middleware");
const R = require("../services/resellers");
const { OperatorError, operatorForVehicle } = require("../services/operator-actor");
const sharing = require("../services/location-sharing");
const commands = require("../services/vehicle-commands");
const icons = require("./vehicle-map-icons.routes");
const diagnostics = require("../services/gps-diagnostics.service");
const traccar = require("../services/traccar.service");
const inventory = require("../services/gps-inventory.service");
const vehicleRepository = require("../repositories/vehicle.repository");
const { scopedLatestPositions } = require("../services/vehicle-telemetry");

const id = value => /^[1-9]\d{0,18}$/.test(value ?? "") && BigInt(value) <= 9223372036854775807n ? value : null;
const KNOWN = [OperatorError, sharing.SharingError, commands.CommandError, icons.IconError, diagnostics.DiagnosticsError];
const run = handler => async (req, res, next) => {
  try { await handler(req, res); }
  catch (error) {
    if (KNOWN.some(type => error instanceof type)) return res.status(error.status).json({ message: error.message, ...(error.extra ?? {}) });
    next(error);
  }
};

function build(kind) {
  const router = express.Router();
  const operator = req => kind === "platform" ? req.platformAuth : req.resellerAuth;
  const operatorKey = req => kind === "platform" ? `p:${req.platformAuth.adminId}` : `r:${req.resellerAuth.id}`;
  // An actor without a tenant, used only for reauthentication.
  const self = req => kind === "platform" ? { actor: "platform", adminId: req.platformAuth.adminId }
    : { actor: "reseller", adminId: req.resellerAuth.id, resellerId: req.resellerAuth.resellerId, tokenVersion: req.resellerAuth.version };
  const limit = (max, windowMs, message) => rateLimit({ windowMs, limit: max, standardHeaders: "draft-7", legacyHeaders: false,
    keyGenerator: operatorKey, message: { message } });
  const writes = limit(30, 60000, "Too many changes. Wait a minute and try again.");
  const commandLimit = Number.parseInt(process.env.VEHICLE_COMMAND_RATE_LIMIT ?? "", 10) || 5;
  const vehicle = handler => run(async (req, res) => {
    if (!id(req.params.id)) return res.status(400).json({ message: "Invalid vehicle ID." });
    const actor = await operatorForVehicle(kind, operator(req), req.params.id);
    await handler(req, res, actor);
  });

  router.use(kind === "platform" ? requirePlatformAuth : R.requireReseller, (req, res, next) => {
    res.set("Cache-Control", "private, no-store"); next();
  });

  // Vehicles in the operator's scope, for choosing a vehicle to act on.
  router.get("/", run(async (req, res) => {
    const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 100) : "";
    const tenantId = req.query.tenantId == null ? null : id(String(req.query.tenantId));
    if (req.query.tenantId != null && !tenantId) return res.status(400).json({ message: "Invalid customer ID." });
    const pageSize = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 50, 1), 100);
    const offset = Math.min(Math.max(Number.parseInt(req.query.offset, 10) || 0, 0), 100000);
    const { rows } = await pool.query(`SELECT v.id,v.name,v.registration_number,v.make,v.model,v.archived_at,v.gps_installed_at,
        t.id AS tenant_id,t.name AS tenant_name,t.customer_type,t.status AS tenant_status
      FROM vehicles v JOIN tenants t ON t.id=v.tenant_id
      WHERE ($1::bigint IS NULL OR t.reseller_id=$1) AND ($2::bigint IS NULL OR t.id=$2)
        AND ($3='' OR v.name ILIKE '%'||$3||'%' OR v.registration_number ILIKE '%'||$3||'%' OR t.name ILIKE '%'||$3||'%')
      ORDER BY t.name,v.name,v.id LIMIT $4 OFFSET $5`,
    [kind === "reseller" ? req.resellerAuth.resellerId : null, tenantId, search.replace(/[%_\\]/g, "\\$&"), pageSize + 1, offset]);
    res.json({ items: rows.slice(0, pageSize).map(row => ({ id: String(row.id), name: row.name, registrationNumber: row.registration_number,
      make: row.make, model: row.model, archived: row.archived_at != null, gpsInstalled: row.gps_installed_at != null,
      customer: { id: String(row.tenant_id), name: row.tenant_name, customerType: row.customer_type, status: row.tenant_status } })),
    pagination: { limit: pageSize, offset, hasMore: rows.length > pageSize } });
  }));

  router.post("/reauthenticate", limit(5, 60000, "Too many attempts. Wait a minute and try again."),
    run(async (req, res) => res.json(await commands.reauthenticate(self(req), req.body))));

  router.get("/:id", vehicle(async (req, res, actor) => {
    const { rows: [row] } = await pool.query(`SELECT v.id,v.name,v.registration_number,v.make,v.model,v.status,v.archived_at,v.gps_installed_at,
        v.group_id,v.fleet_number,(SELECT driver_id FROM driver_assignments a WHERE a.tenant_id=v.tenant_id AND a.vehicle_id=v.id AND a.ended_at IS NULL) AS driver_id,
        t.id AS tenant_id,t.name AS tenant_name,t.customer_type
      FROM vehicles v JOIN tenants t ON t.id=v.tenant_id WHERE v.id=$1 AND v.tenant_id=$2`, [req.params.id, actor.tenantId]);
    res.json({ id: String(row.id), name: row.name, registrationNumber: row.registration_number, make: row.make, model: row.model, status: row.status,
      archived: row.archived_at != null, gpsInstalled: row.gps_installed_at != null,
      // Fleet details apply to Business customers only.
      fleet: row.customer_type === "business" ? { groupId: row.group_id == null ? null : String(row.group_id), fleetNumber: row.fleet_number ?? null,
        driverId: row.driver_id == null ? null : String(row.driver_id) } : null,
      customer: { id: String(row.tenant_id), name: row.tenant_name, customerType: row.customer_type } });
  }));

  // Decision 4 tracking access: the latest valid fix since the current installation, read-only. Each view is
  // attributed to the operator because location is personal data of the customer.
  router.get("/:id/position", vehicle(async (req, res, actor) => {
    const { rows: [row] } = await pool.query(`SELECT id,traccar_device_id,gps_installed_at FROM vehicles
      WHERE id=$1 AND tenant_id=$2 AND archived_at IS NULL`, [req.params.id, actor.tenantId]);
    if (actor.actor === "reseller") await pool.query(`INSERT INTO reseller_audit(reseller_id,reseller_admin_id,action,target_id,lifecycle_details)
      VALUES($1,$2,'vehicle.position_viewed',$3,$4::jsonb)`, [actor.resellerId, actor.adminId, req.params.id, JSON.stringify({ tenantId: String(actor.tenantId) })]);
    else await pool.query(`INSERT INTO platform_audit_logs(platform_admin_id,action,resource_type,resource_id,details)
      VALUES($1,'vehicle.position_viewed','vehicle',$2,$3::jsonb)`, [actor.adminId, req.params.id, JSON.stringify({ tenantId: String(actor.tenantId) })]);
    if (!row?.traccar_device_id || !row.gps_installed_at) return res.json({ position: null, reason: "no_gps" });
    let positions;
    try { positions = await traccar.getPositions(); } catch { return res.json({ position: null, reason: "provider_unavailable" }); }
    let latest = null;
    try { latest = scopedLatestPositions(positions, [row]).get(String(row.id))?.position ?? null; } catch { latest = null; }
    if (!latest) return res.json({ position: null, reason: "no_fix" });
    res.json({ reason: null, position: { latitude: latest.latitude, longitude: latest.longitude,
      speedKmh: Number.isFinite(latest.speed) ? Math.round(latest.speed * 1.852) : null,
      course: Number.isFinite(latest.course) ? latest.course : null, fixTime: latest.fixTime, serverTime: latest.serverTime } });
  }));

  // Decision 4 GPS install, replace, transfer and removal by the reseller, using the customer's own
  // installation rules (verified, allocated stock only; optimistic expected-device check; full history).
  if (kind === "reseller") {
    // VEH-ON-BEHALF-01: create and edit vehicles for an assigned, active customer under the reseller's identity.
    // The same field rules and tracking-capacity limit as the customer's own form apply; trackers are installed
    // separately through /:id/gps-device so allocation and history rules stay in one place.
    const text = (value, max, required) => value === undefined || value === null ? !required
      : typeof value === "string" && value.trim().length <= max && (!required || value.trim().length > 0);
    const clean = value => typeof value === "string" ? value.trim() || null : null;
    const shape = row => ({ id: String(row.id), name: row.name, registrationNumber: row.registration_number, make: row.make,
      model: row.model, status: row.status });
    router.post("/", writes, run(async (req, res) => {
      const body = req.body;
      if (!body || typeof body !== "object" || Array.isArray(body) ||
          Object.keys(body).some(key => !["tenantId", "name", "registrationNumber", "make", "model"].includes(key)) ||
          !id(String(body.tenantId ?? "")) || !text(body.name, 150, true) || !text(body.registrationNumber, 50) ||
          !text(body.make, 100) || !text(body.model, 100)) return res.status(400).json({ message: "Invalid vehicle details." });
      const tenantId = String(body.tenantId);
      // Scope first, so another reseller's customer is indistinguishable from a missing one (never 409).
      const scoped = await pool.query("SELECT 1 FROM tenants WHERE id=$1 AND reseller_id=$2", [tenantId, req.resellerAuth.resellerId]);
      if (!scoped.rowCount) return res.status(404).json({ message: "Customer not found." });
      let created;
      try {
        created = await inventory.recordVehicleCreation(tenantId, null, { resellerAdminId: req.resellerAuth.id }, async client => {
          await R.lockReseller(client, req.resellerAuth);
          const { rowCount } = await client.query("SELECT 1 FROM tenants WHERE id=$1 AND reseller_id=$2", [tenantId, req.resellerAuth.resellerId]);
          if (!rowCount) inventory.fail(404, "Customer not found.");
          const row = await vehicleRepository.createVehicle(tenantId, { name: body.name.trim(), registrationNumber: clean(body.registrationNumber),
            make: clean(body.make), model: clean(body.model), traccarDeviceId: null }, client);
          await client.query(`INSERT INTO reseller_audit(reseller_id,reseller_admin_id,action,target_id,lifecycle_details)
            VALUES($1,$2,'vehicle.created',$3,$4::jsonb)`, [req.resellerAuth.resellerId, req.resellerAuth.id, row.id,
            JSON.stringify({ tenantId, after: shape(row) })]);
          return row;
        });
      } catch (error) {
        if (error.code === "23505") return res.status(409).json({ message: "Registration number already exists for this customer." });
        return inventory.respondError(res, error);
      }
      res.status(201).json(shape(created));
    }));
    router.patch("/:id", writes, vehicle(async (req, res, actor) => {
      const body = req.body;
      const keys = body && typeof body === "object" && !Array.isArray(body) ? Object.keys(body) : [];
      if (!keys.length || keys.some(key => !["name", "registrationNumber", "make", "model", "status"].includes(key)) ||
          (body.name !== undefined && !text(body.name, 150, true)) || !text(body.registrationNumber, 50) ||
          !text(body.make, 100) || !text(body.model, 100) ||
          (body.status !== undefined && !["active", "inactive"].includes(body.status))) {
        return res.status(400).json({ message: "Invalid vehicle update fields." });
      }
      let updated;
      try {
        updated = await inventory.transaction(async client => {
          await R.lockReseller(client, req.resellerAuth);
          await inventory.lockTenant(client, actor.tenantId);
          const { rows: [before] } = await client.query(`SELECT id,name,registration_number,make,model,status FROM vehicles
            WHERE id=$1 AND tenant_id=$2 AND archived_at IS NULL FOR UPDATE`, [req.params.id, actor.tenantId]);
          if (!before) inventory.fail(404, "Vehicle not found.");
          const { rows: [after] } = await client.query(`UPDATE vehicles SET name=$3,registration_number=$4,make=$5,model=$6,status=$7,updated_at=NOW()
            WHERE id=$1 AND tenant_id=$2 RETURNING id,name,registration_number,make,model,status`, [req.params.id, actor.tenantId,
            body.name !== undefined ? body.name.trim() : before.name,
            body.registrationNumber !== undefined ? clean(body.registrationNumber) : before.registration_number,
            body.make !== undefined ? clean(body.make) : before.make, body.model !== undefined ? clean(body.model) : before.model,
            body.status ?? before.status]);
          await client.query(`INSERT INTO reseller_audit(reseller_id,reseller_admin_id,action,target_id,lifecycle_details)
            VALUES($1,$2,'vehicle.updated',$3,$4::jsonb)`, [actor.resellerId, actor.adminId, req.params.id,
            JSON.stringify({ tenantId: String(actor.tenantId), before: shape(before), after: shape(after) })]);
          return after;
        });
      } catch (error) {
        if (error.code === "23505") return res.status(409).json({ message: "Registration number already exists for this customer." });
        return inventory.respondError(res, error);
      }
      res.json(shape(updated));
    }));
    router.get("/:id/gps-device", vehicle(async (req, res, actor) => {
      const { rows: [current] } = await pool.query(`SELECT v.traccar_device_id,v.gps_installed_at,d.id AS inventory_id,d.device_name,d.unique_identifier
        FROM vehicles v LEFT JOIN gps_devices d ON (d.traccar_device_id,d.tenant_id)=(v.traccar_device_id,v.tenant_id)
        WHERE v.id=$1 AND v.tenant_id=$2 AND v.archived_at IS NULL`, [req.params.id, actor.tenantId]);
      if (!current) return res.status(404).json({ message: "Vehicle not found." });
      const { rows: available } = await pool.query(`SELECT traccar_device_id,device_name,unique_identifier FROM gps_devices
        WHERE tenant_id=$1 AND lifecycle_status='reserved' AND provisioning_status='provisioned' AND traccar_device_id IS NOT NULL
        ORDER BY device_name NULLS LAST,id LIMIT 200`, [actor.tenantId]);
      // Trackers installed on the customer's other active vehicles can be transferred (reassigned) here.
      const { rows: elsewhere } = await pool.query(`SELECT v.id AS vehicle_id,v.name AS vehicle_name,v.registration_number,
          v.traccar_device_id,d.device_name,d.unique_identifier
        FROM vehicles v JOIN gps_devices d ON (d.traccar_device_id,d.tenant_id)=(v.traccar_device_id,v.tenant_id)
        WHERE v.tenant_id=$1 AND v.id<>$2 AND v.archived_at IS NULL AND v.gps_installed_at IS NOT NULL
        ORDER BY v.name,v.id LIMIT 200`, [actor.tenantId, req.params.id]);
      const device = row => ({ traccarDeviceId: String(row.traccar_device_id), name: row.device_name || row.unique_identifier, identifier: row.unique_identifier });
      res.json({ installed: current.traccar_device_id ? { ...device(current), installedAt: current.gps_installed_at } : null, available: available.map(device),
        installedElsewhere: elsewhere.map(row => ({ ...device(row), vehicleId: String(row.vehicle_id), vehicleName: row.vehicle_name,
          registrationNumber: row.registration_number })) });
    }));
    router.put("/:id/gps-device", writes, vehicle(async (req, res, actor) => {
      const body = req.body;
      const parse = value => value === null ? null : id(typeof value === "string" ? value : String(value ?? ""));
      if (!body || typeof body !== "object" || Array.isArray(body) || !Object.hasOwn(body, "traccarDeviceId") ||
          Object.keys(body).some(key => !["traccarDeviceId", "fromVehicleId", "expectedDeviceId"].includes(key))) {
        return res.status(400).json({ message: "Invalid installation details." });
      }
      const deviceId = parse(body.traccarDeviceId);
      const source = body.fromVehicleId === undefined ? undefined : parse(body.fromVehicleId);
      const expected = body.expectedDeviceId == null ? body.expectedDeviceId : parse(body.expectedDeviceId);
      if ((body.traccarDeviceId !== null && !deviceId) || (body.fromVehicleId !== undefined && (!source || !deviceId || source === req.params.id)) ||
          (body.expectedDeviceId != null && !expected)) return res.status(400).json({ message: "Invalid installation details." });
      try {
        await inventory.transaction(async client => {
          await R.lockReseller(client, req.resellerAuth);
          await inventory.setInstallationInTransaction(client, { tenantId: String(actor.tenantId), vehicleId: req.params.id,
            traccarDeviceId: deviceId, fromVehicleId: source, expected, actor: { resellerAdminId: actor.adminId } });
          await client.query(`INSERT INTO reseller_audit(reseller_id,reseller_admin_id,action,target_id,lifecycle_details)
            VALUES($1,$2,'vehicle.gps_installation_changed',$3,$4::jsonb)`, [actor.resellerId, actor.adminId, req.params.id,
            JSON.stringify({ tenantId: String(actor.tenantId), traccarDeviceId: deviceId, fromVehicleId: source ?? null })]);
        });
      } catch (error) { return inventory.respondError(res, error); }
      res.sendStatus(204);
    }));
    // VEH-ON-BEHALF-01: archive a customer's vehicle through the customer's own archival path (the tracker is
    // removed with its history and driver assignments end); the reseller's session is revalidated first.
    router.delete("/:id", writes, vehicle(async (req, res, actor) => {
      try {
        await inventory.archiveVehicle(String(actor.tenantId), req.params.id, { resellerAdminId: actor.adminId }, async client => {
          await R.lockReseller(client, req.resellerAuth);
          await client.query(`INSERT INTO reseller_audit(reseller_id,reseller_admin_id,action,target_id,lifecycle_details)
            VALUES($1,$2,'vehicle.archived',$3,$4::jsonb)`, [actor.resellerId, actor.adminId, req.params.id,
            JSON.stringify({ tenantId: String(actor.tenantId) })]);
        });
      } catch (error) { return inventory.respondError(res, error); }
      res.sendStatus(204);
    }));
  }

  router.get("/:id/shares", vehicle(async (req, res, actor) => res.json(await sharing.list(actor, req.params.id))));
  router.post("/:id/shares", writes, vehicle(async (req, res, actor) => res.status(201).json(await sharing.create(actor, req.params.id, req.body))));
  router.post("/:id/shares/:shareId/revoke", writes, vehicle(async (req, res, actor) => {
    if (!id(req.params.shareId)) return res.status(400).json({ message: "Invalid location link." });
    res.json(await sharing.revoke(actor, req.params.id, req.params.shareId));
  }));

  router.get("/:id/commands", vehicle(async (req, res, actor) => res.json(await commands.list(actor, req.params.id))));
  router.post("/:id/commands", limit(commandLimit, 10 * 60000, "Too many vehicle commands. Wait before trying again."),
    vehicle(async (req, res, actor) => {
      const result = await commands.request(actor, req.params.id, req.body,
        { idempotency: req.get("Idempotency-Key"), reauth: req.get("X-Reauthentication") });
      res.status(result.replayed ? 200 : 201).json(result);
    }));
  router.post("/:id/commands/:commandId/resolution", writes, vehicle(async (req, res, actor) => {
    if (!id(req.params.commandId)) return res.status(400).json({ message: "Invalid command ID." });
    res.json(await commands.resolve(actor, req.params.id, req.params.commandId, req.body, { reauth: req.get("X-Reauthentication") }));
  }));

  // GPS-TRACE-01: bounded, audited diagnostic captures of the installed tracker (mock provider, synthetic data).
  router.get("/:id/diagnostics", vehicle(async (req, res, actor) => res.json(await diagnostics.overview(actor, req.params.id))));
  router.post("/:id/diagnostics/captures", writes, vehicle(async (req, res, actor) =>
    res.status(201).json(await diagnostics.start(actor, req.params.id, req.body))));
  router.get("/:id/diagnostics/captures/:captureId/records", vehicle(async (req, res, actor) =>
    res.json(await diagnostics.records(actor, req.params.id, req.params.captureId, req.query.after))));
  router.post("/:id/diagnostics/captures/:captureId/stop", writes, vehicle(async (req, res, actor) =>
    res.json(await diagnostics.stop(actor, req.params.id, req.params.captureId))));
  router.get("/:id/diagnostics/captures/:captureId/export", vehicle(async (req, res, actor) => {
    const file = await diagnostics.exportCapture(actor, req.params.id, req.params.captureId, req.query.format);
    res.set("Content-Disposition", `attachment; filename="gps-diagnostics-${req.params.captureId}.${req.query.format}"`);
    res.type(file.type).send(file.body);
  }));
  router.get("/:id/map-icon", vehicle(async (req, res, actor) => res.json(await icons.getIcon(actor, req.params.id))));
  router.put("/:id/map-icon", writes, vehicle(async (req, res, actor) => res.json(await icons.saveIcon(actor, req.params.id, req.body))));
  return router;
}

module.exports = { platform: build("platform"), reseller: build("reseller") };
