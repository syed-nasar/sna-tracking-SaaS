// Step 43.6 MIG-03 (with the D-22 tracked lifecycle), MIG-05, MIG-06 and MIG-07 over HTTP and disposable PostgreSQL.
// Synthetic fixtures and a mocked provider only: nothing here verifies physical trackers.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("Step 43.6 migration and device lifecycle over HTTP and disposable PostgreSQL", { skip: process.env.STEP436_TEST_DB !== "1" }, async t => {
  assert.equal(process.env.DB_HOST, "127.0.0.1");
  assert.notEqual(process.env.DB_PORT, "5432");
  assert.notEqual(process.env.DB_PORT, "5433");
  assert.match(process.env.DB_NAME ?? "", /^step436_test_[a-z0-9_]+$/);
  process.env.JWT_SECRET = "synthetic-step436-signing-fixture-only";
  process.env.ALERT_SMTP_HOST = "";
  process.env.GPS_DEVICE_SERVER_HOST = "gps.example.test";
  process.env.GPS_DEVICE_SERVER_PORTS = "gt06=5023";
  const pool = require("../src/config/db");
  t.after(() => pool.end());
  const one = async (sql, args) => (await pool.query(sql, args)).rows[0];
  assert.equal((await one("SELECT to_regclass('public.tenants') AS present")).present, null);
  const migrations = path.join(__dirname, "../database");
  for (const name of fs.readdirSync(migrations).filter(name => /^\d{3}.*\.sql$/.test(name) && !name.startsWith("002")).sort()) {
    await pool.query(fs.readFileSync(path.join(migrations, name), "utf8"));
  }
  const jwt = require("jsonwebtoken");
  const traccar = require("../src/services/traccar.service");
  const now = Date.now();
  const installedAt = new Date(now - 2 * 3600000).toISOString();
  const providerDevices = new Map();
  const latest = new Map();
  let providerDown = false;
  t.mock.method(traccar, "getDevice", async id => { if (providerDown) throw Error("fixture provider down"); return providerDevices.get(String(id)) ?? null; });
  t.mock.method(traccar, "getLatestPosition", async id => { if (providerDown) throw Error("fixture provider down"); return latest.get(String(id)) ?? []; });
  t.mock.method(traccar, "getPositions", async () => []);
  const route = [];
  t.mock.method(traccar, "getReport", async (kind, params) => kind === "route" ? route.filter(p => String(p.deviceId) === params.deviceId) : []);
  const app = require("../src/app");
  const server = await new Promise(resolve => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = "http://127.0.0.1:" + server.address().port + "/api";

  const admin = await one("INSERT INTO platform_admins(full_name,email,password_hash) VALUES ('Admin','admin@example.test','unused') RETURNING id");
  const sign = (audience, id, claims = {}) => jwt.sign(claims, process.env.JWT_SECRET, { audience, issuer: "sna-fleet-api", subject: String(id), expiresIn: "1h" });
  const platform = sign("sna-fleet-platform", admin.id);
  const resellers = [];
  for (const slug of ["dealer-a", "dealer-b"]) {
    const reseller = await one(`INSERT INTO resellers(slug,legal_name,display_name,contact_email) VALUES ($1,$2,$3,$4) RETURNING id,slug`, [slug, slug, slug, slug + "@example.test"]);
    const person = await one(`INSERT INTO reseller_admins(reseller_id,full_name,email,password_hash) VALUES ($1,'Dealer',$2,'unused') RETURNING *`, [reseller.id, slug + "-admin@example.test"]);
    resellers.push({ ...reseller, admin: person, token: require("../src/services/resellers").resellerToken({ ...person, slug }) });
  }
  const [dealerA, dealerB] = resellers;
  const tenantA = await one(`INSERT INTO tenants(name,slug,customer_type,reseller_id) VALUES ('Customer A','customer-a','business',$1) RETURNING id`, [dealerA.id]);
  const tenantB = await one(`INSERT INTO tenants(name,slug,customer_type,reseller_id) VALUES ('Customer B','customer-b','business',$1) RETURNING id`, [dealerB.id]);
  const user = async (tenant, role) => {
    const row = await one(`INSERT INTO users(tenant_id,full_name,email,password_hash,role) VALUES ($1,$2,$3,'unused',$2) RETURNING id`,
      [tenant.id, role, `${role}-${tenant.id}@example.test`]);
    return sign("sna-fleet-users", row.id, { role, tenantId: String(tenant.id), tokenVersion: 0 });
  };
  const viewerA = await user(tenantA, "viewer");
  const adminA = await user(tenantA, "tenant_admin");
  const viewerB = await user(tenantB, "viewer");
  const device = async (identifier, tenant, reseller, lifecycle, traccarId, extra = "") => one(`INSERT INTO gps_devices(unique_identifier,manufacturer,model,
      tenant_id,reseller_id,status,lifecycle_status,traccar_device_id,provisioning_status,provider_verified_at${extra ? "," + extra : ""})
    VALUES ($1,'Concox','GT06N',$2,$3,$4,$5,$6,$7,$8) RETURNING *`, [identifier, tenant?.id ?? null, reseller?.id ?? null,
    lifecycle === "available" ? "available" : lifecycle === "retired" || lifecycle === "faulty" ? "inactive" : "assigned", lifecycle, traccarId,
    traccarId ? "provisioned" : "legacy", traccarId ? new Date().toISOString() : null]);
  const vehicle = (tenant, name, registration, traccarId, archived = false) => one(`INSERT INTO vehicles(tenant_id,name,registration_number,make,model,
      traccar_device_id,gps_installed_at,archived_at) VALUES ($1,$2,$3,'Suzuki','Bolan',$4,$5,$6) RETURNING id`,
  [tenant.id, name, registration, traccarId, traccarId ? installedAt : null, archived ? new Date().toISOString() : null]);
  const installedA = await device("356938035640001", tenantA, dealerA, "installed", 9001);
  const vehicleA = await vehicle(tenantA, "Van A", "KHI-001", 9001);
  const reservedA = await device("356938035640002", tenantA, dealerA, "reserved", 9002);
  const archivedVehicle = await vehicle(tenantA, "Old van", "KHI-OLD", null, true);
  const installedB = await device("356938035640003", tenantB, dealerB, "installed", 9003);
  const vehicleB = await vehicle(tenantB, "Van B", "LHE-001", 9003);
  const spare = await device("356938035640004", null, null, "available", 9004);
  const stockA = await device("356938035640005", null, dealerA, "available", 9005);
  const operator = await one("INSERT INTO mobile_operators(name,country_code) VALUES ('Fixture Mobile','PK') RETURNING id");
  const sim = await one(`INSERT INTO sim_cards(operator_id,label,iccid,msisdn,lifecycle) VALUES ($1,'SIM A','8992000000000000011','+923000000011','active') RETURNING id`, [operator.id]);
  await pool.query(`INSERT INTO sim_device_assignments(sim_id,device_id,started_at,started_by,start_reason) VALUES ($1,$2,now(),$3,'fixture')`, [sim.id, installedA.id, admin.id]);

  const call = async (route, token, method = "GET", body) => {
    const response = await fetch(origin + route, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body) });
    const type = response.headers.get("content-type") ?? "";
    return { status: response.status, type, headers: response.headers, body: type.includes("json") ? await response.json() : await response.text() };
  };
  const audits = async action => (await one("SELECT count(*)::int AS n FROM platform_audit_logs WHERE action=$1", [action])).n;
  const resellerAudits = async action => (await one("SELECT count(*)::int AS n FROM reseller_audit WHERE action=$1", [action])).n;

  await t.test("MIG-03 plans: manual only, configured destination, scoped to the operator", async () => {
    latest.set("9001", [{ deviceId: 9001, protocol: "gt06", valid: true, latitude: 24.8, longitude: 67, serverTime: installedAt, fixTime: installedAt }]);
    const plan = await call(`/platform/migration/devices/${installedA.id}/redirection`, platform);
    assert.equal(plan.status, 200);
    assert.equal(plan.body.method, "manual");
    assert.equal(plan.body.remote.available, false);
    assert.deepEqual([plan.body.destination.host, plan.body.destination.port, plan.body.protocol.source], ["gps.example.test", 5023, "observed_by_sna"]);
    assert.equal(plan.body.profile, null);
    assert.equal(plan.body.hardwareVerification, "pending");
    const unknown = await call(`/platform/migration/devices/${spare.id}/redirection`, platform);
    assert.equal(unknown.body.destination.port, null);
    const other = await call(`/platform/migration/devices/${installedA.id}/redirection?destination=other&host=tracking.example.org&port=6100`, platform);
    assert.deepEqual([other.body.direction, other.body.destination.port, other.body.destination.portSource], ["outbound", 6100, "supplied_by_operator"]);
    assert.equal((await call(`/platform/migration/devices/${installedA.id}/redirection?destination=other&host=bad_host&port=1`, platform)).status, 400);
    assert.equal((await call(`/reseller/migration/devices/${installedA.id}/redirection`, dealerA.token)).status, 200);
    assert.equal((await call(`/reseller/migration/devices/${stockA.id}/redirection`, dealerA.token)).status, 200);
    assert.equal((await call(`/reseller/migration/devices/${installedB.id}/redirection`, dealerA.token)).status, 404);
    assert.equal((await call(`/reseller/migration/devices/${spare.id}/redirection`, dealerA.token)).status, 404);
    for (const token of [null, adminA, viewerA, dealerA.token]) assert.equal((await call(`/platform/migration/devices/${installedA.id}/redirection`, token)).status, 401);
    for (const token of [null, adminA, platform]) assert.equal((await call(`/reseller/migration/devices/${installedA.id}/redirection`, token)).status, 401);
  });

  await t.test("MIG-03 evidence separates stages, handles provider failure and is audited", async () => {
    const since = new Date(now - 3600000).toISOString();
    const url = id => `/platform/migration/devices/${id}/redirection/evidence?since=${encodeURIComponent(since)}`;
    providerDevices.set("9001", { id: 9001, lastUpdate: new Date(now - 7200000).toISOString() });
    let result = await call(url(installedA.id), platform);
    assert.equal(result.status, 200);
    assert.equal(result.body.outcome, "awaiting_connection");
    assert.equal(result.body.stages.commandAccepted.state, "not_applicable");
    providerDevices.set("9001", { id: 9001, lastUpdate: new Date(now - 60000).toISOString() });
    assert.equal((await call(url(installedA.id), platform)).body.outcome, "connected_without_valid_fix");
    const fresh = new Date(now - 30000).toISOString();
    latest.set("9001", [{ deviceId: 9001, protocol: "gt06", valid: true, latitude: 24.8, longitude: 67, serverTime: fresh, fixTime: fresh }]);
    result = await call(url(installedA.id), platform);
    assert.equal(result.body.outcome, "confirmed_by_telemetry");
    assert.equal(JSON.stringify(result.body).includes("24.8"), false, "evidence never discloses coordinates");
    providerDown = true;
    assert.equal((await call(url(installedA.id), platform)).body.outcome, "unknown");
    providerDown = false;
    assert.equal((await call(url(installedA.id) + "&direction=outbound", platform)).body.outcome, "still_reporting_to_sna");
    assert.equal((await call(`/platform/migration/devices/${installedA.id}/redirection/evidence?since=2020-01-01T00:00:00Z`, platform)).status, 400);
    const unlinked = await device("356938035640009", null, null, "available", null);
    assert.equal((await call(url(unlinked.id), platform)).status, 409);
    assert.equal((await call(`/reseller/migration/devices/${installedB.id}/redirection/evidence?since=${encodeURIComponent(since)}`, dealerA.token)).status, 404);
    assert.equal((await call(`/reseller/migration/devices/${installedA.id}/redirection/evidence?since=${encodeURIComponent(since)}`, dealerA.token)).status, 200);
    assert.equal(await audits("gps_device.redirection_checked"), 5);
    assert.equal(await resellerAudits("gps_device.redirection_checked"), 1);
  });

  await t.test("MIG-05 outbound preview and export: scope, exclusions, fingerprint, no side effects", async () => {
    const before = (await pool.query("SELECT id,lifecycle_status,tenant_id,updated_at FROM gps_devices ORDER BY id")).rows;
    const preview = await call(`/platform/migration/outbound/preview?tenantId=${tenantA.id}`, platform);
    assert.equal(preview.status, 200);
    assert.deepEqual(preview.body.counts, { vehicles: 1, gps_devices: 2, sims: 1, sim_assignments: 1 });
    assert.ok(preview.body.excluded.some(row => row.label === "KHI-OLD" && row.reason === "Archived vehicle"));
    assert.ok(preview.body.excludedFields.some(text => /Provider credentials/.test(text)));
    const fingerprint = preview.body.fingerprint;
    const vehicles = await call(`/platform/migration/outbound/export/vehicles?tenantId=${tenantA.id}&fingerprint=${fingerprint}`, platform);
    assert.equal(vehicles.status, 200);
    assert.match(vehicles.type, /text\/csv/);
    assert.equal(vehicles.body, "name,registration_number,make,model,gps_identifier\r\nVan A,KHI-001,Suzuki,Bolan,356938035640001\r\n");
    const sims = await call(`/platform/migration/outbound/export/sims?tenantId=${tenantA.id}&fingerprint=${fingerprint}`, platform);
    assert.match(sims.body, /8992000000000000011/);
    const devices = await call(`/platform/migration/outbound/export/gps_devices?tenantId=${tenantA.id}&fingerprint=${fingerprint}`, platform);
    assert.doesNotMatch(devices.body, /9001|9002|unused|provisioned/);
    const manifest = await call(`/platform/migration/outbound/export/manifest?tenantId=${tenantA.id}&fingerprint=${fingerprint}`, platform);
    assert.equal(manifest.body.format, "sna-fleet-outbound-v1");
    assert.equal(JSON.stringify(manifest.body).includes("356938035640001"), false, "the manifest lists counts, not identifiers");
    assert.equal((await call(`/platform/migration/outbound/export/vehicles?tenantId=${tenantA.id}&fingerprint=${"0".repeat(64)}`, platform)).status, 409);
    assert.equal((await call(`/platform/migration/outbound/export/vehicles?tenantId=${tenantA.id}`, platform)).status, 400);
    const selected = await call(`/platform/migration/outbound/preview?tenantId=${tenantA.id}&vehicleIds=${vehicleA.id}`, platform);
    assert.deepEqual([selected.body.selection, selected.body.counts.gps_devices], ["selected", 1]);
    assert.equal((await call(`/platform/migration/outbound/preview?tenantId=${tenantA.id}&vehicleIds=${vehicleB.id}`, platform)).status, 404);
    // Reseller: own customers only, never SIM numbers.
    const own = await call(`/reseller/migration/outbound/preview?tenantId=${tenantA.id}`, dealerA.token);
    assert.equal(own.status, 200);
    assert.equal(own.body.counts.sims, 0);
    assert.ok(own.body.excluded.some(row => row.type === "sim"));
    assert.equal(JSON.stringify(own.body).includes("8992000000000000011"), false);
    assert.equal((await call(`/reseller/migration/outbound/export/sims?tenantId=${tenantA.id}&fingerprint=${own.body.fingerprint}`, dealerA.token)).status, 403);
    assert.equal((await call(`/reseller/migration/outbound/export/vehicles?tenantId=${tenantA.id}&fingerprint=${own.body.fingerprint}`, dealerA.token)).status, 200);
    assert.equal((await call(`/reseller/migration/outbound/preview?tenantId=${tenantB.id}`, dealerA.token)).status, 404);
    assert.equal((await call(`/reseller/migration/outbound/export/vehicles?tenantId=${tenantB.id}&fingerprint=${fingerprint}`, dealerA.token)).status, 404);
    for (const token of [adminA, viewerA, null]) assert.equal((await call(`/platform/migration/outbound/preview?tenantId=${tenantA.id}`, token)).status, 401);
    // A change after the preview invalidates it.
    await pool.query("UPDATE vehicles SET make='Toyota' WHERE id=$1", [vehicleA.id]);
    assert.equal((await call(`/platform/migration/outbound/export/vehicles?tenantId=${tenantA.id}&fingerprint=${fingerprint}`, platform)).status, 409);
    const after = (await pool.query("SELECT id,lifecycle_status,tenant_id,updated_at FROM gps_devices ORDER BY id")).rows;
    assert.deepEqual(after, before, "exports change no device");
    assert.equal((await one("SELECT count(*)::int AS n FROM sim_device_assignments WHERE ended_at IS NULL")).n, 1);
    assert.equal(await audits("migration.outbound_exported"), 4);
    assert.equal(await resellerAudits("migration.outbound_exported"), 1);
    assert.ok(await audits("migration.outbound_previewed") >= 2);
  });

  await t.test("MIG-06 decommissioning: blockers, stale previews, idempotency, concurrency and history", async () => {
    const url = id => `/platform/devices/inventory/${id}/decommission`;
    const blocked = await call(url(installedA.id), platform);
    assert.equal(blocked.status, 200);
    assert.equal(blocked.body.canDecommission, false);
    assert.deepEqual(blocked.body.blockers.map(row => row.code), ["installed", "sim_assigned"]);
    assert.equal(blocked.body.dependencies.sim.iccid, "••••0011");
    assert.ok(blocked.body.warnings.some(text => /last 24 hours/.test(text)));
    const refused = await call(url(installedA.id), platform, "POST", { reason: "Customer is leaving SNA", fingerprint: blocked.body.fingerprint, confirm: true });
    assert.equal(refused.status, 409);
    assert.deepEqual(refused.body.blockers.map(row => row.code), ["installed", "sim_assigned"]);
    assert.equal((await call(url(reservedA.id), platform)).body.blockers[0].code, "allocated");
    // The generic lifecycle path no longer retires anything.
    assert.equal((await call(`/platform/devices/inventory/${spare.id}/lifecycle`, platform, "PATCH", { lifecycleStatus: "retired" })).status, 409);
    const preview = await call(url(spare.id), platform);
    assert.equal(preview.body.canDecommission, true);
    await pool.query("UPDATE gps_devices SET device_name='Renamed' WHERE id=$1", [spare.id]);
    const stale = await call(url(spare.id), platform, "POST", { reason: "Water damaged beyond repair", fingerprint: preview.body.fingerprint, confirm: true });
    assert.equal(stale.status, 409);
    assert.match(stale.body.message, /changed after the preview/);
    const fresh = (await call(url(spare.id), platform)).body.fingerprint;
    for (const body of [{ reason: "short", fingerprint: fresh, confirm: true }, { reason: "Water damaged beyond repair", fingerprint: fresh },
      { reason: "Water damaged beyond repair", fingerprint: fresh, confirm: true, extra: 1 }]) {
      assert.equal((await call(url(spare.id), platform, "POST", body)).status, 400);
    }
    for (const token of [dealerA.token, adminA, null]) {
      assert.equal((await call(url(spare.id), token, "POST", { reason: "Water damaged beyond repair", fingerprint: fresh, confirm: true })).status, 401);
    }
    const eventsBefore = (await one("SELECT count(*)::int AS n FROM gps_device_events WHERE device_id=$1", [spare.id])).n;
    const [first, second] = await Promise.all([1, 2].map(() =>
      call(url(spare.id), platform, "POST", { reason: "Water damaged beyond repair", fingerprint: fresh, confirm: true })));
    assert.deepEqual([first.status, second.status].sort(), [200, 201]);
    assert.deepEqual([first.body.replayed, second.body.replayed].sort(), [false, true]);
    const retired = await one("SELECT lifecycle_status,status,tenant_id FROM gps_devices WHERE id=$1", [spare.id]);
    assert.deepEqual(retired, { lifecycle_status: "retired", status: "inactive", tenant_id: null });
    const events = (await pool.query("SELECT action,details,platform_admin_id FROM gps_device_events WHERE device_id=$1 ORDER BY id", [spare.id])).rows;
    assert.equal(events.length, eventsBefore + 1, "one record, never duplicated");
    assert.deepEqual([events.at(-1).action, events.at(-1).details.decommissioned, events.at(-1).details.reason, events.at(-1).platform_admin_id],
      ["lifecycle_changed", true, "Water damaged beyond repair", admin.id]);
    assert.equal(await audits("gps_device.decommissioned"), 1);
    const replay = await call(url(spare.id), platform, "POST", { reason: "Another reason entirely", fingerprint: fresh, confirm: true });
    assert.deepEqual([replay.status, replay.body.decommission.reason], [200, "Water damaged beyond repair"]);
    const after = await call(url(spare.id), platform);
    assert.deepEqual([after.body.decommissioned, after.body.canDecommission, after.body.decommission.reason], [true, false, "Water damaged beyond repair"]);
    assert.ok(await one("SELECT id FROM gps_devices WHERE id=$1", [spare.id]), "the device record is never deleted");
    // A retired tracker cannot be allocated or receive a SIM.
    assert.equal((await call(`/platform/devices/inventory/${spare.id}/allocation`, platform, "PATCH", { action: "allocate", tenantId: String(tenantA.id) })).status, 409);
  });

  await t.test("D-22 tracked redirection: lifecycle, evidence, idempotency, concurrency, scope and retained history", async () => {
    const key = () => require("node:crypto").randomUUID();
    const base = id => `/platform/migration/devices/${id}/redirection/operations`;
    const op = (id, action) => `/platform/migration/redirection/operations/${id}/${action}`;
    const rbase = id => `/reseller/migration/devices/${id}/redirection/operations`;
    const rop = (id, action) => `/reseller/migration/redirection/operations/${id}/${action}`;
    const ago = ms => new Date(Date.now() - ms).toISOString();
    latest.set("9001", [{ deviceId: 9001, protocol: "gt06", valid: true, latitude: 24.8, longitude: 67, serverTime: installedAt, fixTime: installedAt }]);
    providerDevices.set("9001", { id: 9001, lastUpdate: ago(7200000) });

    // Refusals before anything is recorded.
    assert.equal((await call(base(installedA.id), platform, "POST", { destination: "sna" })).status, 400, "a request key is required");
    assert.equal((await call(base(spare.id), platform, "POST", { destination: "sna", idempotencyKey: key() })).status, 409, "retired");
    const unlinked = await one("SELECT id FROM gps_devices WHERE unique_identifier='356938035640009'");
    assert.equal((await call(base(unlinked.id), platform, "POST", { destination: "sna", idempotencyKey: key() })).status, 409, "not provider-linked");

    // Inbound, with a concurrent retry of the same request: one operation.
    const k1 = key();
    const starts = await Promise.all([1, 2].map(() => call(base(installedA.id), platform, "POST", { destination: "sna", idempotencyKey: k1 })));
    assert.deepEqual(starts.map(r => r.status).sort(), [200, 201]);
    const started = starts.find(r => r.status === 201).body.operation;
    assert.deepEqual([started.status, started.method, started.direction, started.destination.host, started.destination.port, started.revision, started.hardwareVerification],
      ["pending", "manual", "inbound", "gps.example.test", 5023, 1, "pending"]);
    assert.ok(started.baselineContactAt);
    assert.equal((await call(base(installedA.id), platform, "POST", { destination: "other", host: "x.example.org", port: 7000, idempotencyKey: k1 })).status, 409, "key reuse");
    assert.equal((await call(base(installedA.id), platform, "POST", { destination: "sna", idempotencyKey: key() })).status, 409, "one open operation per device");

    assert.equal((await call(op(started.id, "check"), platform, "POST", { revision: 1 })).status, 409, "nothing to check before the change");
    assert.equal((await call(op(started.id, "attempted"), platform, "POST", { revision: 9, attemptedAt: ago(60000) })).status, 409, "stale revision");
    assert.equal((await call(op(started.id, "attempted"), platform, "POST", { revision: 1, attemptedAt: new Date(Date.now() + 3600000).toISOString() })).status, 400);
    let current = (await call(op(started.id, "attempted"), platform, "POST", { revision: 1, attemptedAt: ago(60000) })).body;
    assert.deepEqual([current.status, current.revision], ["attempted", 2]);
    assert.equal((await call(op(started.id, "cancel"), platform, "POST", { revision: 2, reason: "Changed my mind" })).status, 409, "applied changes are failed, not cancelled");

    current = (await call(op(started.id, "check"), platform, "POST", { revision: 2 })).body;
    assert.deepEqual([current.status, current.evidence.outcome, current.revision], ["attempted", "awaiting_connection", 3]);
    providerDown = true;
    current = (await call(op(started.id, "check"), platform, "POST", { revision: 3 })).body;
    providerDown = false;
    assert.deepEqual([current.status, current.evidence.outcome], ["attempted", "unknown"], "an unavailable provider never confirms");
    assert.equal((await call(op(started.id, "check"), platform, "POST", { revision: 4, providerConfirmation: "Ref 12345" })).status, 400);
    const fix = ago(10000);
    providerDevices.set("9001", { id: 9001, lastUpdate: fix });
    latest.set("9001", [{ deviceId: 9001, protocol: "gt06", valid: true, latitude: 24.8, longitude: 67, serverTime: fix, fixTime: fix }]);
    current = (await call(op(started.id, "check"), platform, "POST", { revision: 4 })).body;
    assert.deepEqual([current.status, current.evidence.outcome, current.hardwareVerification], ["confirmed", "confirmed_by_telemetry", "pending"]);
    assert.ok(current.completedAt);
    assert.equal(JSON.stringify(current).includes("24.8"), false, "evidence never discloses coordinates");
    assert.deepEqual(current.events.map(e => e.action), ["started", "attempted", "checked", "checked", "checked", "confirmed"]);

    // A finished operation and every event are retained unchanged.
    assert.equal((await call(op(started.id, "fail"), platform, "POST", { revision: 5, reason: "Too late now" })).status, 409);
    await assert.rejects(pool.query("UPDATE gps_redirection_operations SET status='failed', revision=revision+1 WHERE id=$1", [started.id]), e => e.code === "23514");
    await assert.rejects(pool.query("UPDATE gps_redirection_events SET detail='x' WHERE operation_id=$1", [started.id]), e => e.code === "23514");
    await assert.rejects(pool.query("DELETE FROM gps_redirection_events WHERE operation_id=$1", [started.id]), e => e.code === "23514");
    await assert.rejects(pool.query("DELETE FROM gps_redirection_operations WHERE id=$1", [started.id]), e => e.code === "23514");

    // Reseller outbound on its own stock; other resellers and customers are refused.
    providerDevices.set("9005", { id: 9005, lastUpdate: ago(600000) });
    latest.set("9005", []);
    assert.equal((await call(rbase(installedB.id), dealerA.token, "POST", { destination: "sna", idempotencyKey: key() })).status, 404);
    const outbound = { destination: "other", host: "tracking.example.org", port: 6100 };
    const inboundUnknownPort = await call(rbase(stockA.id), dealerA.token, "POST", { destination: "sna", idempotencyKey: key() });
    assert.equal(inboundUnknownPort.status, 409, "no port without a known protocol");
    const out = await call(rbase(stockA.id), dealerA.token, "POST", { ...outbound, idempotencyKey: key() });
    assert.equal(out.status, 201);
    let o = out.body.operation;
    const blocked = await call(`/platform/devices/inventory/${stockA.id}/decommission`, platform);
    assert.deepEqual(blocked.body.blockers.map(b => b.code), ["redirection"], "an open redirection blocks decommissioning");
    assert.equal((await call(rop(o.id, "cancel"), dealerB.token, "POST", { revision: 1, reason: "Not mine at all" })).status, 404);
    assert.equal((await call(rbase(stockA.id), dealerB.token)).status, 404);
    for (const token of [adminA, viewerA, null]) assert.equal((await call(rbase(stockA.id), token)).status, 401);
    o = (await call(rop(o.id, "attempted"), dealerA.token, "POST", { revision: 1, attemptedAt: ago(120000) })).body;
    o = (await call(rop(o.id, "check"), dealerA.token, "POST", { revision: 2 })).body;
    assert.deepEqual([o.status, o.evidence.outcome], ["attempted", "stopped_reporting_to_sna"], "silence alone does not confirm leaving SNA");
    const checks = await Promise.all([1, 2].map(() => call(rop(o.id, "check"), dealerA.token, "POST", { revision: 3, providerConfirmation: "Ticket TR-2026-881" })));
    assert.deepEqual(checks.map(r => r.status).sort(), [200, 409], "concurrent checks: one applies, the other is stale");
    o = checks.find(r => r.status === 200).body;
    assert.deepEqual([o.status, o.providerConfirmation], ["confirmed", "Ticket TR-2026-881"]);
    assert.equal((await call(`/platform/devices/inventory/${stockA.id}/decommission`, platform)).body.blockers.length, 0);

    const second = (await call(rbase(stockA.id), dealerA.token, "POST", { ...outbound, idempotencyKey: key() })).body.operation;
    assert.equal((await call(rop(second.id, "cancel"), dealerA.token, "POST", { revision: 1, reason: "no" })).status, 400);
    const cancelled = (await call(rop(second.id, "cancel"), dealerA.token, "POST", { revision: 1, reason: "Customer stayed with SNA" })).body;
    assert.deepEqual([cancelled.status, cancelled.events.at(-1).detail], ["cancelled", "Customer stayed with SNA"]);
    const third = (await call(base(stockA.id), platform, "POST", { ...outbound, idempotencyKey: key() })).body.operation;
    assert.equal((await call(op(third.id, "fail"), platform, "POST", { revision: 1, reason: "Tracker unreachable on site" })).body.status, "failed");
    assert.deepEqual((await call(rbase(stockA.id), dealerA.token)).body.operations.map(row => row.status), ["failed", "cancelled", "confirmed"]);

    assert.equal(await audits("gps_device.redirection_started"), 2);
    assert.equal(await resellerAudits("gps_device.redirection_started"), 2);
    assert.equal(await audits("gps_device.redirection_confirmed"), 1);
    assert.equal(await resellerAudits("gps_device.redirection_confirmed"), 1);
    assert.equal(await resellerAudits("gps_device.redirection_cancelled"), 1);
    assert.equal(await audits("gps_device.redirection_failed"), 1);
  });

  await t.test("D-21 reseller decommissioning: own unallocated stock only, blockers, audit and replay", async () => {
    const rurl = id => `/reseller/inventory/${id}/decommission`;
    const own = await device("356938035640021", null, dealerA, "available", 9021);
    const ownAllocated = await device("356938035640022", tenantA, dealerA, "reserved", 9022);
    const sna = await device("356938035640023", null, null, "available", 9023);
    const other = await device("356938035640024", null, dealerB, "available", 9024);
    // Not found outside the reseller's own stock; customers and Platform tokens are refused.
    for (const target of [sna, other]) assert.equal((await call(rurl(target.id), dealerA.token)).status, 404);
    assert.equal((await call(rurl(other.id), dealerA.token, "POST", { reason: "Not my tracker at all", fingerprint: "a".repeat(64), confirm: true })).status, 404);
    for (const token of [adminA, viewerA, platform, null]) assert.equal((await call(rurl(own.id), token)).status, 401);
    // Allocated stock is blocked.
    const allocated = await call(rurl(ownAllocated.id), dealerA.token);
    assert.deepEqual([allocated.status, allocated.body.canDecommission, allocated.body.blockers.map(b => b.code)], [200, false, ["allocated"]]);
    // Own unallocated stock: preview, then a reason, confirmation and the fingerprint.
    const preview = await call(rurl(own.id), dealerA.token);
    assert.deepEqual([preview.status, preview.body.canDecommission], [200, true]);
    assert.equal((await call(rurl(own.id), dealerA.token, "POST", { reason: "Damaged in storage", fingerprint: preview.body.fingerprint })).status, 400, "confirmation required");
    const done = await call(rurl(own.id), dealerA.token, "POST", { reason: "Damaged in storage", fingerprint: preview.body.fingerprint, confirm: true });
    assert.deepEqual([done.status, done.body.lifecycleStatus, done.body.decommission.by], [201, "retired", "Dealer"]);
    const replay = await call(rurl(own.id), dealerA.token, "POST", { reason: "Damaged in storage", fingerprint: preview.body.fingerprint, confirm: true });
    assert.deepEqual([replay.status, replay.body.replayed], [200, true]);
    const last = await one("SELECT action,reseller_admin_id,platform_admin_id,details FROM gps_device_events WHERE device_id=$1 ORDER BY id DESC LIMIT 1", [own.id]);
    assert.deepEqual([last.action, String(last.reseller_admin_id), last.platform_admin_id, last.details.reason], ["lifecycle_changed", String(dealerA.admin.id), null, "Damaged in storage"]);
    assert.equal(await resellerAudits("gps_device.decommissioned"), 1);
    // Platform sees who decommissioned it and keeps its own capability.
    const seen = await call(`/platform/devices/inventory/${own.id}/decommission`, platform);
    assert.deepEqual([seen.body.decommissioned, seen.body.decommission.by, seen.body.decommission.reason], [true, "Dealer", "Damaged in storage"]);
    const snaPreview = await call(`/platform/devices/inventory/${sna.id}/decommission`, platform);
    assert.equal((await call(`/platform/devices/inventory/${sna.id}/decommission`, platform, "POST", { reason: "Platform retires its stock", fingerprint: snaPreview.body.fingerprint, confirm: true })).status, 201);
    // A disabled reseller administrator is refused.
    await pool.query("UPDATE reseller_admins SET enabled=false WHERE id=$1", [dealerB.admin.id]);
    const otherPreview = await call(`/platform/devices/inventory/${other.id}/decommission`, platform);
    assert.equal((await call(`/reseller/inventory/${other.id}/decommission`, dealerB.token, "POST", { reason: "Damaged in storage", fingerprint: otherPreview.body.fingerprint, confirm: true })).status, 401);
    await pool.query("UPDATE reseller_admins SET enabled=true WHERE id=$1", [dealerB.admin.id]);
    assert.equal((await one("SELECT lifecycle_status FROM gps_devices WHERE id=$1", [other.id])).lifecycle_status, "available");
  });

  await t.test("MIG-07 position history exports stay inside installation windows and scopes", async () => {
    const at = offset => new Date(now - offset).toISOString();
    route.push(
      { id: 1, deviceId: 9001, valid: true, latitude: 10, longitude: 10, speed: 10, course: 0, fixTime: at(3 * 3600000), serverTime: at(3 * 3600000) },
      { id: 2, deviceId: 9001, valid: true, latitude: 24.81, longitude: 67.01, speed: 20, course: 45, fixTime: at(3600000), serverTime: at(3600000), attributes: { ignition: true } },
      { id: 3, deviceId: 9001, valid: false, latitude: 24.82, longitude: 67.02, fixTime: at(1800000), serverTime: at(1800000) },
      { id: 4, deviceId: 9001, valid: true, latitude: 24.83, longitude: 67.03, speed: 0, course: 90, fixTime: at(600000), serverTime: at(600000) },
      { id: 5, deviceId: 9003, valid: true, latitude: 31.5, longitude: 74.3, fixTime: at(600000), serverTime: at(600000) });
    const query = id => `from=${encodeURIComponent(at(4 * 3600000))}&to=${encodeURIComponent(at(0))}&vehicleId=${id}`;
    const csv = await call(`/reports/exports/positions/csv?${query(vehicleA.id)}`, viewerA);
    assert.equal(csv.status, 200);
    const lines = csv.body.trim().split("\r\n");
    assert.equal(lines.length, 3, "pre-installation and invalid fixes are excluded");
    assert.match(lines[1], /^Van A,KHI-001,.*,24.81,67.01,/);
    assert.doesNotMatch(csv.body, /31.5|,10,10,/);
    const gpx = await call(`/reports/exports/positions/gpx?${query(vehicleA.id)}`, adminA);
    assert.match(gpx.type, /application\/gpx\+xml/);
    assert.equal((gpx.body.match(/<trkpt /g) ?? []).length, 2);
    assert.equal((await call(`/reports/exports/positions/csv?${query(vehicleB.id)}`, viewerA)).status, 404);
    assert.equal((await call(`/reports/exports/positions/kml?${query(vehicleA.id)}`, viewerA)).status, 400);
    assert.equal((await call(`/reports/exports/positions/csv?${query(vehicleB.id)}`, viewerB)).status, 200);
    assert.equal((await call(`/platform/vehicles/${vehicleA.id}/history/export/csv?${query(vehicleA.id).replace(/&vehicleId=\d+/, "")}`, platform)).status, 200);
    assert.equal((await call(`/reseller/vehicles/${vehicleA.id}/history/export/gpx?${query(vehicleA.id).replace(/&vehicleId=\d+/, "")}`, dealerA.token)).status, 200);
    assert.equal((await call(`/reseller/vehicles/${vehicleB.id}/history/export/gpx?${query(vehicleB.id).replace(/&vehicleId=\d+/, "")}`, dealerA.token)).status, 404);
    assert.equal(await audits("vehicle.history_exported"), 1);
    assert.equal(await resellerAudits("vehicle.history_exported"), 1);
    assert.equal((await call(`/reports/exports/positions/csv?${query(archivedVehicle.id)}`, viewerA)).body.trim(), "vehicle,registration,time_utc,latitude,longitude,speed_kmh,course_deg,ignition");
  });
});
