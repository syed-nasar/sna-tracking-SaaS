// Step 43.6 D-04: overspeed rule precedence through the real alert worker on disposable PostgreSQL.
// Synthetic positions only; no tracker or provider is involved.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("D-04 overspeed precedence over the alert worker and disposable PostgreSQL", { skip: process.env.STEP436_ALERTS_DB !== "1" }, async t => {
  assert.equal(process.env.DB_HOST, "127.0.0.1");
  assert.notEqual(process.env.DB_PORT, "5432");
  assert.notEqual(process.env.DB_PORT, "5433");
  assert.match(process.env.DB_NAME ?? "", /^step436_alerts_[a-z0-9_]+$/);
  process.env.JWT_SECRET = "synthetic-step436-alerts-fixture-only";
  process.env.ALERT_SMTP_HOST = "";
  const pool = require("../src/config/db");
  t.after(() => pool.end());
  const one = async (sql, args) => (await pool.query(sql, args)).rows[0];
  assert.equal((await one("SELECT to_regclass('public.tenants') AS present")).present, null);
  const directory = path.join(__dirname, "../database");
  for (const name of fs.readdirSync(directory).filter(n => /^\d{3}.*\.sql$/.test(n) && !n.startsWith("002")).sort()) {
    await pool.query(fs.readFileSync(path.join(directory, name), "utf8"));
  }
  const worker = require("../src/services/alert-worker");
  const app = require("../src/app");
  const server = await new Promise(resolve => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = "http://127.0.0.1:" + server.address().port + "/api";
  const jwt = require("jsonwebtoken");
  const sign = (id, claims) => jwt.sign(claims, process.env.JWT_SECRET, { audience: "sna-fleet-users", issuer: "sna-fleet-api", subject: String(id), expiresIn: "1h" });
  const get = async (route, token) => { const r = await fetch(origin + route, { headers: { Authorization: "Bearer " + token } }); return { status: r.status, body: await r.json() }; };
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

  const tenant = await one("INSERT INTO tenants(name,slug,customer_type) VALUES ('Fleet A','fleet-a','business') RETURNING id");
  const other = await one("INSERT INTO tenants(name,slug,customer_type) VALUES ('Fleet B','fleet-b','business') RETURNING id");
  const user = async (tenantId, role) => {
    const row = await one(`INSERT INTO users(tenant_id,full_name,email,password_hash,role) VALUES ($1,$2,$3,'unused',$2) RETURNING id`, [tenantId, role, `${role}-${tenantId}@example.test`]);
    return sign(row.id, { role, tenantId: String(tenantId), tokenVersion: 0 });
  };
  const adminA = await user(tenant.id, "tenant_admin");
  const viewerA = await user(tenant.id, "viewer");
  const adminB = await user(other.id, "tenant_admin");
  const group = await one("INSERT INTO vehicle_groups(tenant_id,name) VALUES ($1,'Highway') RETURNING id", [tenant.id]);
  const installedAt = new Date(Date.now() - 3600000).toISOString();
  const vehicle = async (tenantId, name, traccarId, groupId) => {
    await pool.query(`INSERT INTO gps_devices(unique_identifier,tenant_id,status,lifecycle_status,traccar_device_id,provisioning_status,provider_verified_at)
      VALUES ($1,$2,'assigned','installed',$3,'provisioned',now())`, ["35693803564" + traccarId, tenantId, traccarId]);
    return one(`INSERT INTO vehicles(tenant_id,name,registration_number,traccar_device_id,gps_installed_at,group_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      [tenantId, name, name.toUpperCase(), traccarId, installedAt, groupId ?? null]);
  };
  const van = await vehicle(tenant.id, "Van", 7001, group.id);
  const car = await vehicle(tenant.id, "Car", 7002, null);
  await vehicle(other.id, "Truck", 7003, null);
  const rule = (tenantId, name, threshold, scope = {}) => one(`INSERT INTO alert_rules(tenant_id,name,type,severity,enabled,in_app,email,cooldown,threshold,vehicle_id,group_id)
    VALUES ($1,$2,'overspeed','warning',true,true,false,0,$3,$4,$5) RETURNING id`, [tenantId, name, threshold, scope.vehicle ?? null, scope.group ?? null]);
  let positionId = 0;
  const drive = async (traccarId, kmh) => {
    await sleep(15);
    const now = new Date().toISOString();
    positionId += 1;
    const item = worker.normalize({ position: { id: positionId, deviceId: traccarId, serverTime: now, fixTime: now, valid: true, latitude: 24.86, longitude: 67.05, speed: kmh / 1.852 }, device: { id: traccarId } });
    await pool.query("INSERT INTO alert_ingestion(source,external_id,device_id,event_time,data) VALUES ($1,$2,$3,$4,$5)", [item.source, item.id, item.device, item.occurred, item.data]);
    while (await worker.runBatch(100)) { /* drain */ }
    const row = await one("SELECT status,outcome FROM alert_ingestion WHERE external_id=$1", [item.id]);
    assert.equal(row.status, "done", JSON.stringify(row));
  };
  const alerts = async ruleId => (await one("SELECT count(*)::int AS n FROM alert_events WHERE rule_id=$1 AND vehicle_id=$2", [ruleId, van.id])).n;
  const incident = ruleId => one("SELECT status,resolution FROM alert_incidents WHERE rule_id=$1 AND vehicle_id=$2 ORDER BY id DESC LIMIT 1", [ruleId, van.id]);

  // 1. Only the tenant rule: it applies.
  const tenantRule = await rule(tenant.id, "Tenant 80", 80);
  await drive(7001, 90);
  assert.equal(await alerts(tenantRule.id), 1);
  assert.deepEqual(await incident(tenantRule.id), { status: "active", resolution: null });
  // 2. A group rule supersedes it for the group's vehicle; the tenant rule's open incident closes as rule_changed.
  const groupRule = await rule(tenant.id, "Group 100", 100, { group: group.id });
  await drive(7001, 95);
  assert.deepEqual(await incident(tenantRule.id), { status: "resolved", resolution: "rule_changed" });
  assert.equal(await alerts(tenantRule.id), 1, "a superseded rule raises nothing");
  assert.equal(await alerts(groupRule.id), 0);
  // 3. Two vehicle rules: the vehicle scope wins, and within it the lower limit.
  const vehicleRule = await rule(tenant.id, "Vehicle 120", 120, { vehicle: van.id });
  const stricterRule = await rule(tenant.id, "Vehicle 110", 110, { vehicle: van.id });
  await drive(7001, 115);
  assert.deepEqual([await alerts(tenantRule.id), await alerts(groupRule.id), await alerts(vehicleRule.id), await alerts(stricterRule.id)], [1, 0, 0, 1]);
  assert.equal((await incident(stricterRule.id)).status, "active");
  await drive(7001, 100);
  assert.deepEqual(await incident(stricterRule.id), { status: "resolved", resolution: "cleared" });
  // The car is outside the group: the tenant rule still applies to it.
  await drive(7002, 85);
  assert.equal((await one("SELECT count(*)::int AS n FROM alert_events WHERE rule_id=$1 AND vehicle_id=$2", [tenantRule.id, car.id])).n, 1);
  // 4. Disabling the stricter rule makes the other vehicle rule effective. Its state was kept current while
  // superseded, so it alerts on its next real edge and not on stale history.
  await pool.query("UPDATE alert_rules SET enabled=false,updated_at=clock_timestamp() WHERE id=$1", [stricterRule.id]);
  await drive(7001, 115);
  assert.equal(await alerts(vehicleRule.id), 0, "115 km/h is below the now-effective 120 km/h limit");
  await drive(7001, 125);
  assert.equal(await alerts(vehicleRule.id), 1);
  assert.equal(await alerts(groupRule.id), 0, "the group rule never alerted for the van");

  // Visibility: administrators see the effective rule per vehicle and the superseded ones; nothing is discarded.
  const view = await get("/alerts/overspeed-precedence", adminA);
  assert.equal(view.status, 200);
  const byName = Object.fromEntries(view.body.rules.map(r => [r.name, r]));
  assert.deepEqual(Object.keys(byName).sort(), ["Group 100", "Tenant 80", "Vehicle 120"], "disabled rules are not evaluated; enabled ones all stay listed");
  assert.deepEqual([byName["Vehicle 120"].effectiveFor, byName["Tenant 80"].effectiveFor, byName["Tenant 80"].supersededFor, byName["Group 100"].supersededFor], [1, 1, 1, 1]);
  const vanRow = view.body.vehicles.find(row => row.vehicle.id === String(van.id));
  assert.equal(vanRow.effective.name, "Vehicle 120");
  assert.deepEqual(vanRow.superseded.map(r => [r.name, r.reason]), [["Group 100", "more_specific_rule"], ["Tenant 80", "more_specific_rule"]]);
  assert.equal((await get("/alerts/overspeed-precedence", viewerA)).status, 200);
  const otherView = await get("/alerts/overspeed-precedence", adminB);
  assert.deepEqual([otherView.body.rules.length, otherView.body.vehicles.length], [0, 0], "tenant isolation");
  assert.equal((await one("SELECT count(*)::int AS n FROM alert_rules WHERE tenant_id=$1", [tenant.id])).n, 4, "no rule was deleted or changed by precedence");
});
