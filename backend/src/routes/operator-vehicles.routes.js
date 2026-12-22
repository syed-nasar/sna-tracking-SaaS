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
const { scopedLatestPositions, telemetryAttributes } = require("../services/vehicle-telemetry");
const images = require("../services/vehicle-image-actions");
const imageUpload = require("./vehicle-image.routes");
const { installationHistory } = require("../services/vehicle-installation-history");
const sims = require("../services/sim-inventory.service");
const reports = require("../services/vehicle-reports");
const historyExport = require("../services/history-export");

const id = value => /^[1-9]\d{0,18}$/.test(value ?? "") && BigInt(value) <= 9223372036854775807n ? value : null;
const KNOWN = [OperatorError, sharing.SharingError, commands.CommandError, icons.IconError, diagnostics.DiagnosticsError,
  inventory.InventoryError, reports.ReportError];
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
      course: Number.isFinite(latest.course) ? latest.course : null, fixTime: latest.fixTime, serverTime: latest.serverTime,
      // WC-12: only whitelisted telemetry leaves the server; raw provider attributes are never passed through.
      altitude: Number.isFinite(latest.altitude) ? latest.altitude : null, attributes: telemetryAttributes(latest.attributes) } });
  }));

  // WC-03 / WC-D05: Platform and Reseller administrators share one vehicle workspace. Every write revalidates the
  // operator's own session inside its transaction, uses the customer's own rules, and is attributed to the operator
  // (platform_audit_logs or reseller_audit), never to a customer user. Reseller scope stays limited to assigned customers.
  const lockOperator = async (client, req) => {
    if (kind === "reseller") return R.lockReseller(client, req.resellerAuth);
    const { rowCount } = await client.query(`SELECT id FROM platform_admins WHERE id=$1 AND is_active AND role='super_admin'
      FOR SHARE`, [req.platformAuth.adminId]);
    if (!rowCount) inventory.fail(401, "Platform session is unavailable.");
  };
  const record = (db, req, tenantId, action, targetId, details = {}) => kind === "reseller"
    ? db.query(`INSERT INTO reseller_audit(reseller_id,reseller_admin_id,action,target_id,lifecycle_details)
      VALUES($1,$2,$3,$4,$5::jsonb)`, [req.resellerAuth.resellerId, req.resellerAuth.id, action, targetId,
      JSON.stringify({ tenantId: String(tenantId), ...details })])
    : db.query(`INSERT INTO platform_audit_logs(platform_admin_id,action,resource_type,resource_id,details)
      VALUES($1,$2,'vehicle',$3,$4::jsonb)`, [req.platformAuth.adminId, action, targetId, JSON.stringify({ tenantId: String(tenantId), ...details })]);
  const inventoryActor = req => kind === "reseller" ? { resellerAdminId: req.resellerAuth.id } : { adminId: req.platformAuth.adminId };
  const customerInScope = (db, req, tenantId) => kind === "reseller"
    ? db.query("SELECT 1 FROM tenants WHERE id=$1 AND reseller_id=$2", [tenantId, req.resellerAuth.resellerId])
    : db.query("SELECT 1 FROM tenants WHERE id=$1", [tenantId]);

  // VEH-ON-BEHALF-01: create and edit vehicles for an in-scope, active customer under the operator's identity.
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
    if (!(await customerInScope(pool, req, tenantId)).rowCount) return res.status(404).json({ message: "Customer not found." });
    let created;
    try {
      created = await inventory.recordVehicleCreation(tenantId, null, inventoryActor(req), async client => {
        await lockOperator(client, req);
        if (!(await customerInScope(client, req, tenantId)).rowCount) inventory.fail(404, "Customer not found.");
        const row = await vehicleRepository.createVehicle(tenantId, { name: body.name.trim(), registrationNumber: clean(body.registrationNumber),
          make: clean(body.make), model: clean(body.model), traccarDeviceId: null }, client);
        await record(client, req, tenantId, "vehicle.created", row.id, { after: shape(row) });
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
        await lockOperator(client, req);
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
        await record(client, req, actor.tenantId, "vehicle.updated", req.params.id, { before: shape(before), after: shape(after) });
        return after;
      });
    } catch (error) {
      if (error.code === "23505") return res.status(409).json({ message: "Registration number already exists for this customer." });
      return inventory.respondError(res, error);
    }
    res.json(shape(updated));
  }));
  // Decision 4 GPS install, replace, transfer and removal, using the customer's own installation rules (verified,
  // allocated stock only; optimistic expected-device check; full history).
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
        await lockOperator(client, req);
        await inventory.setInstallationInTransaction(client, { tenantId: String(actor.tenantId), vehicleId: req.params.id,
          traccarDeviceId: deviceId, fromVehicleId: source, expected, actor: inventoryActor(req) });
        await record(client, req, actor.tenantId, "vehicle.gps_installation_changed", req.params.id,
          { traccarDeviceId: deviceId, fromVehicleId: source ?? null });
      });
    } catch (error) { return inventory.respondError(res, error); }
    res.sendStatus(204);
  }));
  // VEH-ON-BEHALF-01: archive a customer's vehicle through the customer's own archival path (the tracker is
  // removed with its history and driver assignments end); the operator's session is revalidated first.
  router.delete("/:id", writes, vehicle(async (req, res, actor) => {
    try {
      await inventory.archiveVehicle(String(actor.tenantId), req.params.id, inventoryActor(req), async client => {
        await lockOperator(client, req);
        await record(client, req, actor.tenantId, "vehicle.archived", req.params.id);
      });
    } catch (error) { return inventory.respondError(res, error); }
    res.sendStatus(204);
  }));

  // Photographs: the customer's own content-sniffed upload path (no client URL is ever accepted; Step 33.9.8 stays
  // deferred for the general create/update APIs). Writes are attributed to the operator.
  const vehicleRecord = async (actor, vehicleId) => vehicleRepository.getVehicleById(actor.tenantId, vehicleId);
  router.get("/:id/image", vehicle(async (req, res, actor) => {
    const row = await vehicleRecord(actor, req.params.id);
    if (!row) return res.status(404).json({ message: "Vehicle not found" });
    return images.sendImage(res, actor.tenantId, row);
  }));
  router.post("/:id/image", writes, imageUpload.uploadSingle, vehicle(async (req, res, actor) => {
    const row = await vehicleRecord(actor, req.params.id);
    if (!row || row.archived_at) return res.status(404).json({ message: "Vehicle not found" });
    const { status, body } = await images.replaceImage(actor.tenantId, row, req.file, req.body?.imageType);
    if (status < 300) await record(pool, req, actor.tenantId, "vehicle.image_replaced", req.params.id);
    res.status(status).json(body);
  }));
  router.delete("/:id/image", writes, vehicle(async (req, res, actor) => {
    const row = await vehicleRecord(actor, req.params.id);
    if (!row || row.archived_at) return res.status(404).json({ message: "Vehicle not found" });
    const { status, body } = await images.removeImage(actor.tenantId, row);
    if (status < 300) await record(pool, req, actor.tenantId, "vehicle.image_removed", req.params.id);
    res.status(status).json(body);
  }));

  // History: installations, the installed tracker's SIM, alerts and the vehicle's activity trail.
  router.get("/:id/installation-history", vehicle(async (req, res, actor) => {
    const history = await installationHistory(actor.tenantId, req.params.id);
    if (!history) return res.status(404).json({ message: "Vehicle not found." });
    res.json(history);
  }));
  router.get("/:id/connectivity", vehicle(async (req, res, actor) => res.json(await sims.vehicleConnectivity(actor.tenantId, req.params.id))));
  router.get("/:id/alerts", vehicle(async (req, res, actor) => {
    const { rows } = await pool.query(`SELECT id::text,type,severity,message,occurred_at AS "occurredAt" FROM alert_events
      WHERE tenant_id=$1 AND vehicle_id=$2 ORDER BY occurred_at DESC,id DESC LIMIT 100`, [actor.tenantId, req.params.id]);
    res.json({ items: rows });
  }));
  // The vehicle's operational trail. A reseller sees its own organisation's entries and the tracker and command events;
  // Platform entries are visible to Platform only.
  router.get("/:id/audit", vehicle(async (req, res, actor) => {
    const { rows } = await pool.query(`SELECT * FROM (
        SELECT 'platform' AS source,a.action,a.created_at AS at,p.full_name AS actor FROM platform_audit_logs a
          JOIN platform_admins p ON p.id=a.platform_admin_id
          WHERE $3::boolean AND a.resource_type='vehicle' AND a.resource_id=$2::bigint AND a.details->>'tenantId'=$1::text
        UNION ALL
        SELECT 'reseller',r.action,r.created_at,COALESCE(ra.full_name,'Reseller administrator') FROM reseller_audit r
          LEFT JOIN reseller_admins ra ON (ra.id,ra.reseller_id)=(r.reseller_admin_id,r.reseller_id)
          WHERE r.target_id=$2::bigint AND r.lifecycle_details->>'tenantId'=$1::text AND ($4::bigint IS NULL OR r.reseller_id=$4)
        UNION ALL
        SELECT 'gps',e.action,e.created_at,CASE WHEN e.platform_admin_id IS NOT NULL THEN 'SNA Platform'
            WHEN e.reseller_admin_id IS NOT NULL THEN 'Reseller' ELSE 'Customer' END FROM gps_device_events e
          WHERE e.details->>'tenantId'=$1::text AND e.details->>'vehicleId'=$2::text
        UNION ALL
        SELECT 'command',ce.event,ce.recorded_at,CASE WHEN ce.actor_id IS NULL THEN 'System' ELSE 'Customer' END
          FROM vehicle_command_events ce JOIN vehicle_commands c ON (c.id,c.tenant_id)=(ce.command_id,ce.tenant_id)
          WHERE ce.tenant_id=$1::bigint AND c.vehicle_id=$2::bigint
      ) trail ORDER BY at DESC LIMIT 200`,
    [actor.tenantId, req.params.id, kind === "platform", kind === "reseller" ? actor.resellerId : null]);
    res.json({ items: rows });
  }));

  // Trips, stops and route playback from provider history inside the vehicle's installation windows. The operator scope
  // replaces the customer-user check; the vehicle is always the path vehicle. Trip categories stay customer data.
  const reportLimit = limit(30, 60000, "Too many report requests. Wait a minute and try again.");
  const historyFilters = req => {
    const filters = reports.parseFilters({ ...req.query, vehicleId: req.params.id });
    if (filters.category !== "all") reports.reject(400, "Trip categories are not available in the operator workspace.");
    return filters;
  };
  const historyScope = actor => ({ operator: true, tenantId: actor.tenantId });
  const historyViewed = (req, actor, filters, view) => record(pool, req, actor.tenantId, "vehicle.history_viewed", req.params.id,
    { view, from: new Date(filters.from).toISOString(), to: new Date(filters.to).toISOString() });
  router.get("/:id/history/trips/:tripId", reportLimit, vehicle(async (req, res, actor) => {
    if (!/^[a-f0-9]{64}$/.test(req.params.tripId)) reports.reject(404, "Trip not found.");
    const filters = historyFilters(req);
    const dataset = await reports.fetchDataset(historyScope(actor), filters, req.params.tripId);
    const trip = dataset.trips.find(row => row.id === req.params.tripId);
    if (!trip) reports.reject(404, "Trip not found in this vehicle and date range.");
    await historyViewed(req, actor, filters, "playback");
    res.json({ trip, route: dataset.route });
  }));
  // MIG-07: interoperable position history export, audited like every operator history view.
  router.get("/:id/history/export/:format", reportLimit, vehicle(async (req, res, actor) => {
    if (!Object.hasOwn(historyExport.FORMATS, req.params.format)) reports.reject(400, "Unsupported history format.");
    const filters = historyFilters(req);
    const dataset = await reports.fetchDataset(historyScope(actor), filters, undefined, { positions: true });
    const output = historyExport.render(dataset.positions, req.params.format);
    await reports.recheck(historyScope(actor), dataset.access);
    await record(pool, req, actor.tenantId, "vehicle.history_exported", req.params.id,
      { format: req.params.format, points: output.count, from: new Date(filters.from).toISOString(), to: new Date(filters.to).toISOString() });
    res.attachment(`sna-position-history-${req.params.id}.${req.params.format}`).type(output.type).send(output.body);
  }));
  router.get("/:id/history/:type", reportLimit, vehicle(async (req, res, actor) => {
    if (!["trips", "stops"].includes(req.params.type)) reports.reject(400, "Unsupported report type.");
    const filters = historyFilters(req);
    const dataset = await reports.fetchDataset(historyScope(actor), filters);
    await historyViewed(req, actor, filters, req.params.type);
    res.json(reports.assemble(dataset, req.params.type, filters));
  }));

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
  // WC-04: retained communication history (no capture needed); each first page and every export is audited.
  const historyLimit = limit(60, 60000, "Too many diagnostic history requests. Wait a minute and try again.");
  router.get("/:id/diagnostics/history", historyLimit, vehicle(async (req, res, actor) => res.json(await diagnostics.history(actor, req.params.id, req.query))));
  router.get("/:id/diagnostics/history/export", historyLimit, vehicle(async (req, res, actor) => {
    const file = await diagnostics.exportHistory(actor, req.params.id, req.query);
    res.set("Content-Disposition", `attachment; filename="gps-diagnostics-history-${req.params.id}.${req.query.format}"`);
    res.type(file.type).send(file.body);
  }));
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
