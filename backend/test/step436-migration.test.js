// Step 43.6 MIG-03, MIG-05, MIG-06 and MIG-07: pure logic (synthetic fixtures only; no hardware is implied).
const test = require("node:test");
const assert = require("node:assert/strict");
const redirection = require("../src/services/gps-redirection.service");
const outbound = require("../src/services/outbound-transfer.service");
const decommission = require("../src/services/gps-decommission.service");
const historyExport = require("../src/services/history-export");

const device = { id: 7, unique_identifier: "356938035643809", device_name: "Van tracker", manufacturer: "Concox", model: "GT06N",
  lifecycle_status: "installed", provisioning_status: "provisioned", traccar_device_id: 70, tenant_name: "Fixture Co" };

test("MIG-03 destination configuration never guesses hosts or ports", () => {
  const config = redirection.destinationConfig({ GPS_DEVICE_SERVER_HOST: "gps.example.test", GPS_DEVICE_SERVER_PORTS: "gt06=5023, teltonika=5027, bad=99999, =1, x y=3" });
  assert.equal(config.host, "gps.example.test");
  assert.deepEqual([...config.ports], [["gt06", 5023], ["teltonika", 5027]]);
  assert.equal(redirection.destinationConfig({ GPS_DEVICE_SERVER_HOST: "bad host!" }).host, null);
  assert.equal(redirection.destinationConfig({}).ports.size, 0);
});

test("MIG-03 invalid profiles fail closed and valid ones match by manufacturer and model", () => {
  const valid = { manufacturer: "Concox", model: "GT06N", protocol: "gt06", verifiedOn: "2026-12-01", evidence: "Manufacturer manual and bench test", manualSteps: ["Send SERVER to {host}:{port}"] };
  const profiles = redirection.validateProfiles({ profiles: [valid, { ...valid, protocol: "GT 06" }, { ...valid, evidence: "short" }, { ...valid, manualSteps: [] }, null] });
  assert.equal(profiles.length, 1);
  assert.equal(redirection.profileFor({ manufacturer: " concox ", model: "gt06n" }, profiles).protocol, "gt06");
  assert.equal(redirection.profileFor({ manufacturer: "Concox", model: "GT06E" }, profiles), null);
  assert.deepEqual(redirection.validateProfiles(require("../src/config/tracker-redirection-profiles.json")), []);
});

test("MIG-03 plans are manual, never remote, and report unknown ports honestly", () => {
  const config = redirection.destinationConfig({ GPS_DEVICE_SERVER_HOST: "gps.example.test", GPS_DEVICE_SERVER_PORTS: "gt06=5023" });
  const unknown = redirection.buildPlan({ device, destination: { kind: "sna", host: config.host, port: null, supplied: false }, config, profile: null, observed: { protocol: null } });
  assert.equal(unknown.method, "manual");
  assert.equal(unknown.remote.available, false);
  assert.equal(unknown.destination.port, null);
  assert.equal(unknown.protocol.value, null);
  assert.ok(unknown.warnings.some(text => /does not infer it from the model name/.test(text)));
  assert.ok(unknown.steps.some(text => text.includes("(port not known)")));
  assert.equal(unknown.hardwareVerification, "pending");
  const observed = redirection.buildPlan({ device, destination: { kind: "sna", host: config.host, port: null, supplied: false }, config, profile: null, observed: { protocol: "gt06" } });
  assert.deepEqual([observed.destination.port, observed.destination.portSource, observed.protocol.source], [5023, "sna_configuration", "observed_by_sna"]);
  assert.ok(observed.steps.some(text => text.includes("gps.example.test") && text.includes("5023")));
  const other = redirection.buildPlan({ device, destination: { kind: "other", host: "203.0.113.5", port: 6000, supplied: true }, config, profile: null, observed: { protocol: "gt06" } });
  assert.equal(other.direction, "outbound");
  assert.equal(other.destination.portSource, "supplied_by_operator");
  assert.ok(other.warnings.some(text => /has not verified it/.test(text)));
  const unprovisioned = redirection.buildPlan({ device: { ...device, provisioning_status: "pending", traccar_device_id: null },
    destination: { kind: "sna", host: null, port: null, supplied: false }, config: redirection.destinationConfig({}), profile: null, observed: { protocol: null } });
  assert.ok(unprovisioned.warnings.some(text => /not configured/.test(text)));
  assert.ok(unprovisioned.warnings.some(text => /Provision this device/.test(text)));
});

test("MIG-03 evidence separates stages and never infers a later stage", () => {
  const since = Date.parse("2026-12-20T10:00:00Z"), now = Date.parse("2026-12-20T12:00:00Z");
  const fix = (serverTime, valid = true) => ({ valid, latitude: 24.8, longitude: 67, serverTime, fixTime: serverTime });
  const awaiting = redirection.evaluate({ direction: "inbound", since, now, providerDevice: { lastUpdate: "2026-12-20T09:00:00Z" }, positions: [] });
  assert.equal(awaiting.outcome, "awaiting_connection");
  assert.equal(awaiting.stages.commandAccepted.state, "not_applicable");
  assert.equal(awaiting.stages.deviceAcknowledged.state, "not_applicable");
  const connected = redirection.evaluate({ direction: "inbound", since, now, providerDevice: { lastUpdate: "2026-12-20T11:00:00Z" }, positions: [fix("2026-12-20T11:00:00Z", false)] });
  assert.equal(connected.outcome, "connected_without_valid_fix");
  const stale = redirection.evaluate({ direction: "inbound", since, now, providerDevice: { lastUpdate: "2026-12-20T11:00:00Z" }, positions: [fix("2026-12-20T09:59:00Z")] });
  assert.equal(stale.outcome, "connected_without_valid_fix");
  const confirmed = redirection.evaluate({ direction: "inbound", since, now, providerDevice: { lastUpdate: "2026-12-20T11:00:00Z" }, positions: [fix("2026-12-20T11:00:00Z")] });
  assert.equal(confirmed.outcome, "confirmed_by_telemetry");
  assert.equal(redirection.evaluate({ direction: "inbound", since, now, providerDevice: undefined, positions: undefined }).outcome, "unknown");
  assert.equal(redirection.evaluate({ direction: "inbound", since, now, providerDevice: null, positions: [] }).stages.serverConnection.state, "not_observed");
  const gone = redirection.evaluate({ direction: "outbound", since, now, providerDevice: { lastUpdate: "2026-12-20T09:00:00Z" }, positions: [] });
  assert.equal(gone.outcome, "stopped_reporting_to_sna");
  assert.match(gone.note, /Only the new provider/);
  assert.equal(redirection.evaluate({ direction: "outbound", since, now, providerDevice: { lastUpdate: "2026-12-20T11:00:00Z" }, positions: [] }).outcome, "still_reporting_to_sna");
  assert.throws(() => redirection.parseSince("2026-12-20"), /time of the change/);
  assert.throws(() => redirection.parseSince(new Date(Date.now() + 3600000).toISOString()), /time of the change/);
});

test("MIG-05 classification excludes archived vehicles, masks SIMs for resellers and blocks unidentifiable trackers", () => {
  const data = { account: { id: "5", name: "Fixture", customer_type: "business", status: "active" }, selection: "all",
    vehicles: [{ id: "1", name: "Van", registration_number: "ABC-1", make: "Suzuki", model: "Bolan", archived: false, unique_identifier: "IMEI-1" },
      { id: "2", name: "Old", registration_number: "OLD-1", archived: true, unique_identifier: null }],
    devices: [{ id: "11", unique_identifier: "IMEI-1", manufacturer: "Concox", model: "GT06N", lifecycle_status: "installed", registration_number: "ABC-1" },
      { id: "12", unique_identifier: " ", device_name: "Blank", lifecycle_status: "reserved" }],
    sims: [{ id: "21", label: "SIM 1", iccid: "8992000000000000001", msisdn: "+923000000001", unique_identifier: "IMEI-1" }] };
  const platform = outbound.classify(data, { adminId: "1" });
  assert.deepEqual([platform.included.vehicles.length, platform.included.gps_devices.length, platform.included.sims.length, platform.included.sim_assignments.length], [1, 1, 1, 1]);
  assert.equal(platform.excluded[0].reason, "Archived vehicle");
  assert.equal(platform.blocked[0].type, "gps_device");
  const reseller = outbound.classify(data, { adminId: "2", resellerId: "9" });
  assert.equal(reseller.included.sims.length, 0);
  assert.ok(reseller.excluded.some(row => row.type === "sim" && /masked/.test(row.reason)));
  assert.ok(!outbound.summary(data, reseller, { resellerId: "9" }).files.includes("sims"));
  const first = outbound.summary(data, platform, {}).fingerprint;
  data.devices[0].lifecycle_status = "reserved";
  assert.notEqual(outbound.summary(data, outbound.classify(data, {}), {}).fingerprint, first);
});

test("MIG-05 files use the MIG-01 templates, quote safely and never carry secrets", () => {
  const text = outbound.csv("vehicles", [{ name: "=HYPERLINK(1)", registration_number: "A,1", make: "Make \"X\"", model: "", gps_identifier: "1" }]);
  assert.equal(text.split("\r\n")[0], "name,registration_number,make,model,gps_identifier");
  assert.equal(text.split("\r\n")[1], "'=HYPERLINK(1),\"A,1\",\"Make \"\"X\"\"\",,1");
  assert.equal(outbound.csv("gps_devices", []).trim(), "unique_identifier,device_name,manufacturer,model,serial_number,device_type");
  assert.doesNotMatch(outbound.csv("gps_devices", [{ unique_identifier: "1", _id: "secret-id" }]), /secret-id/);
  assert.throws(() => outbound.parseQuery({}), /Choose a customer/);
  assert.throws(() => outbound.parseQuery({ tenantId: "1", vehicleIds: "1,x" }), /valid vehicles/);
  assert.deepEqual(outbound.parseQuery({ tenantId: "1", vehicleIds: "2,2,3" }).vehicleIds, ["2", "3"]);
});

test("MIG-06 blockers name the existing action and requests need reason, confirmation and fingerprint", () => {
  const base = { device: { id: 1, lifecycle_status: "available", tenant_id: null }, vehicle: null, sim: null, subscription: null, provisioningActive: false };
  assert.deepEqual(decommission.blockersFor(base), []);
  assert.deepEqual(decommission.blockersFor({ ...base, device: { ...base.device, lifecycle_status: "installed", tenant_id: 3 }, vehicle: { registration_number: "ABC-1" } })
    .map(row => row.code), ["installed"]);
  assert.deepEqual(decommission.blockersFor({ ...base, device: { ...base.device, lifecycle_status: "reserved", tenant_id: 3 }, sim: { id: 1 },
    subscription: { id: 2, status: "active" }, provisioningActive: true }).map(row => row.code), ["allocated", "sim_assigned", "subscription", "provisioning"]);
  assert.deepEqual(decommission.blockersFor({ ...base, device: { ...base.device, lifecycle_status: "retired" }, sim: { id: 1 } }), []);
  const fingerprint = "a".repeat(64);
  assert.throws(() => decommission.parseRequest({ reason: "short", fingerprint, confirm: true }), /10 to 500/);
  assert.throws(() => decommission.parseRequest({ reason: "Water damaged beyond repair", fingerprint, confirm: false }), /Confirm/);
  assert.throws(() => decommission.parseRequest({ reason: "Water damaged beyond repair", fingerprint: "x", confirm: true }), /Preview/);
  assert.throws(() => decommission.parseRequest({ reason: "Water damaged beyond repair", fingerprint, confirm: true, force: true }), /Invalid/);
  assert.equal(decommission.parseRequest({ reason: "  Water damaged beyond repair ", fingerprint, confirm: true }).reason, "Water damaged beyond repair");
  const one = decommission.fingerprintOf({ ...base, device: { ...base.device, revision: "r1" } });
  assert.notEqual(one, decommission.fingerprintOf({ ...base, device: { ...base.device, revision: "r2" } }));
});

test("MIG-07 history exports CSV and GPX 1.1 per installation window", () => {
  const windows = [{ vehicleId: "1", vehicle: "Van <1>", registration: "ABC-1", points: [
    { at: Date.parse("2026-12-20T10:00:00Z"), latitude: 24.8607123, longitude: 67.0011, speed: 40.04, course: 90, ignition: true },
    { at: Date.parse("2026-12-20T10:00:10Z"), latitude: 24.861, longitude: 67.002, speed: null, course: null, ignition: null }] },
  { vehicleId: "1", vehicle: "Van <1>", registration: "ABC-1", points: [{ at: Date.parse("2026-12-21T08:00:00Z"), latitude: 24.9, longitude: 67.1, speed: 0, course: 0, ignition: false }] }];
  const csv = historyExport.csv(windows).split("\r\n");
  assert.equal(csv[0], "vehicle,registration,time_utc,latitude,longitude,speed_kmh,course_deg,ignition");
  assert.equal(csv[1], "Van <1>,ABC-1,2026-12-20T10:00:00.000Z,24.8607123,67.0011,40,90,true");
  assert.equal(csv[2], "Van <1>,ABC-1,2026-12-20T10:00:10.000Z,24.861,67.002,,,");
  const gpx = historyExport.gpx(windows, new Date("2026-12-22T00:00:00Z"));
  assert.match(gpx, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<gpx version="1.1" creator="SNA Fleet" xmlns="http:\/\/www.topografix.com\/GPX\/1\/1">/);
  assert.equal((gpx.match(/<trk>/g) ?? []).length, 1);
  assert.equal((gpx.match(/<trkseg>/g) ?? []).length, 2);
  assert.match(gpx, /<name>Van &lt;1&gt; · ABC-1<\/name>/);
  assert.match(gpx, /<trkpt lat="24.8607123" lon="67.0011"><time>2026-12-20T10:00:00.000Z<\/time>/);
  assert.equal(historyExport.render(windows, "kml"), null);
  assert.equal(historyExport.render([], "gpx").count, 0);
});

test("D-22 tracked redirection reports 503 without migration 041 and never touches other tables", async t => {
  const pool = require("../src/config/db");
  const operations = require("../src/services/gps-redirection-operations.service");
  const seen = [];
  t.mock.method(pool, "query", async sql => { seen.push(sql); return { rows: [{ ok: false }] }; });
  for (const action of [() => operations.list({ adminId: "1" }, "5"), () => operations.start({ adminId: "1" }, "5", {}),
    () => operations.check({ adminId: "1" }, "5", { revision: 1 })]) {
    await assert.rejects(action(), error => error.status === 503 && /migration 041/.test(error.message));
  }
  assert.ok(seen.every(sql => /to_regclass/.test(sql)), "only the schema probe runs");
});

test("D-22 an open redirection blocks decommissioning and changes the fingerprint", () => {
  const state = { device: { id: 5, lifecycle_status: "available", tenant_id: null }, sim: null, subscription: null, provisioningActive: false };
  assert.deepEqual(decommission.blockersFor(state), []);
  assert.deepEqual(decommission.blockersFor({ ...state, redirectionOpen: true }).map(row => row.code), ["redirection"]);
  assert.notEqual(decommission.fingerprintOf(state), decommission.fingerprintOf({ ...state, redirectionOpen: true }));
  assert.deepEqual(decommission.blockersFor({ ...state, redirectionOpen: true, device: { ...state.device, lifecycle_status: "retired" } }), []);
});
