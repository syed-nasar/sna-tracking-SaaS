const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// WC-09 on a disposable PostgreSQL database with synthetic data only.
test("WC-09 history summaries and retention", { skip: process.env.WC09_TEST_DB !== "1" }, async t => {
  assert.equal(process.env.DB_HOST, "127.0.0.1");
  assert.notEqual(process.env.DB_PORT, "5432");
  assert.notEqual(process.env.DB_PORT, "5433", "never the office database");
  assert.match(process.env.DB_NAME ?? "", /^wc09_test_[a-z0-9_]+$/);
  const pool = require("../src/config/db");
  t.after(() => pool.end());
  const one = async (sql, args) => (await pool.query(sql, args)).rows[0];
  assert.equal((await one("SELECT to_regclass('public.tenants') AS present")).present, null, "database must be empty");
  const migrations = path.join(__dirname, "../database");
  for (const name of fs.readdirSync(migrations).filter(n => /^\d{3}.*\.sql$/.test(n) && !n.startsWith("002")).sort()) {
    await pool.query(fs.readFileSync(path.join(migrations, name), "utf8"));
  }
  const history = require("../src/services/history-summaries");
  const tenant = await one("INSERT INTO tenants(name,slug,customer_type) VALUES('WC09 Fleet','wc09-fleet','business') RETURNING id");
  const other = await one("INSERT INTO tenants(name,slug,customer_type) VALUES('Other Fleet','wc09-other','business') RETURNING id");
  const vehicle = await one("INSERT INTO vehicles(tenant_id,name,registration_number) VALUES($1,'Summary Van','WC-09') RETURNING id", [tenant.id]);
  const foreign = await one("INSERT INTO vehicles(tenant_id,name) VALUES($1,'Other Van') RETURNING id", [other.id]);
  const hex = n => n.toString(16).padStart(64, "0");
  const now = Date.parse("2026-12-21T07:00:00Z");
  const window = { inventory_id: null, device_id: "501", installation: "2025-01-01", installed_ms: Date.parse("2025-01-01T00:00:00Z") };
  const trip = (n, start, minutes, extra = {}) => ({ id: hex(n), vehicleId: String(vehicle.id), start: new Date(start).toISOString(),
    end: new Date(start + minutes * 60000).toISOString(), duration: minutes * 60, distance: 12.3456, averageSpeed: 30, maxSpeed: 61.24, gaps: 0,
    startLocation: [24.86, 67.01], endLocation: [24.9, 67.05], ...extra });
  const stop = (n, start, minutes) => ({ id: hex(n), vehicleId: String(vehicle.id), start: new Date(start).toISOString(),
    end: new Date(start + minutes * 60000).toISOString(), duration: minutes * 60, idle: 60, ignitionOff: 120, gaps: 0, startLocation: [24.9, 67.05], endLocation: [24.9, 67.05] });

  await t.test("summaries are idempotent, tenant-checked and use Karachi days", async () => {
    // 20:30 UTC on 20 December is 01:30 PKT on 21 December.
    const records = [trip(1, Date.parse("2026-12-20T20:30:00Z"), 25), stop(2, Date.parse("2026-12-20T21:00:00Z"), 15),
      trip(3, Date.parse("2026-11-05T09:00:00Z"), 40, { distance: null, averageSpeed: null, gaps: 2 }),
      trip(4, Date.parse("2025-10-01T09:00:00Z"), 30)];
    const rows = history.summaryRows(tenant.id, window, records);
    assert.equal(rows[0].business_day, "2026-12-21");
    assert.equal(await history.storeSummaries(rows), 4);
    assert.equal(await history.storeSummaries(rows), 0, "repeating the same report changes nothing");
    assert.equal((await one("SELECT count(*)::int AS n FROM vehicle_history_summaries")).n, 4);
    const changed = history.summaryRows(tenant.id, window, [trip(1, Date.parse("2026-12-20T20:30:00Z"), 25, { distance: 13 })]);
    assert.equal(await history.storeSummaries(changed), 1, "a corrected record updates in place");
    const crossTenant = history.summaryRows(other.id, window, [trip(9, Date.parse("2026-12-01T09:00:00Z"), 20)]);
    assert.equal(await history.storeSummaries(crossTenant), 0, "a vehicle of another tenant is never stored under this tenant");
    const row = await one("SELECT kind,completeness,distance_km::float AS d,max_speed_kmh::float AS m FROM vehicle_history_summaries WHERE report_id=$1", [hex(3)]);
    assert.deepEqual(row, { kind: "trip", completeness: "distance_unknown", d: null, m: 61.2 });
    assert.equal((await one("SELECT completeness FROM vehicle_history_summaries WHERE report_id=$1", [hex(2)])).completeness, "complete");
    assert.ok(foreign.id);
  });

  await t.test("monthly summary covers 12 months and refuses older periods", async () => {
    const report = await history.monthlySummary(tenant.id, [String(vehicle.id)], { from: "2026-01-01", to: "2026-12-21" }, now);
    assert.deepEqual(report.rows.map(r => [r.month, r.trips, r.partial]), [["2026-12", 1, false], ["2026-11", 1, true]]);
    assert.equal(report.rows[0].distance, 13);
    assert.equal(report.rows[0].stopped, 900);
    assert.equal(report.retention.summaryMonths, 12);
    await assert.rejects(history.monthlySummary(tenant.id, [String(vehicle.id)], { from: "2025-06-01", to: "2026-12-21" }, now), /kept for 12 months/);
    await assert.rejects(history.monthlySummary(tenant.id, [String(vehicle.id)], { from: "2026-01-01", to: "2026-12-21", tenantId: "2" }, now), /Unsupported/);
    const isolated = await history.monthlySummary(other.id, [String(vehicle.id)], { from: "2026-01-01", to: "2026-12-21" }, now);
    assert.equal(isolated.rows.length, 0, "another tenant cannot read these summaries");
  });

  await t.test("retention: dry run, refused enforcement, batches, concurrency and audit", async () => {
    const dry = await history.runRetention({ job: "history_summaries", now });
    assert.equal(dry.status, "completed");
    assert.equal(dry.examined, 1, "only the October 2025 trip is older than 12 months");
    assert.equal(dry.deleted, 0);
    assert.equal((await one("SELECT count(*)::int AS n FROM vehicle_history_summaries")).n, 4, "a dry run deletes nothing");
    const refused = await history.runRetention({ job: "history_summaries", mode: "enforce", now, env: {} });
    assert.equal(refused.status, "refused");
    assert.equal((await one("SELECT count(*)::int AS n FROM vehicle_history_summaries")).n, 4);
    const holder = await pool.connect();
    await holder.query("SELECT pg_advisory_lock(70390001)");
    await assert.rejects(history.runRetention({ job: "history_summaries", now }), /already in progress/);
    await holder.query("SELECT pg_advisory_unlock(70390001)");
    holder.release();
    const enforced = await history.runRetention({ job: "history_summaries", mode: "enforce", now, batchSize: 1, maxBatches: 5,
      env: { HISTORY_RETENTION_ENFORCEMENT: "enabled" } });
    assert.deepEqual([enforced.status, enforced.deleted, enforced.batches], ["completed", 1, 1]);
    assert.equal((await one("SELECT count(*)::int AS n FROM vehicle_history_summaries WHERE report_id=$1", [hex(4)])).n, 0);
    const runs = (await pool.query("SELECT mode,status FROM history_retention_runs ORDER BY id")).rows.map(r => `${r.mode}:${r.status}`);
    assert.deepEqual(runs, ["dry_run:completed", "enforce:refused", "enforce:completed"]);
    const overview = await history.retentionOverview();
    assert.equal(overview.policy.enforcement, "disabled");
    assert.equal(overview.summaries.rows, 3);
  });

  await t.test("raw positions: synthetic store, keep the latest position, restart in batches", async () => {
    const day = 86_400_000;
    const positions = [];
    for (let i = 0; i < 10; i++) positions.push({ deviceId: "a", fixTime: new Date(now - (40 + i) * day).toISOString() });
    positions.push({ deviceId: "b", fixTime: new Date(now - 45 * day).toISOString() });
    positions.push({ deviceId: "a", fixTime: new Date(now - day).toISOString() });
    const store = history.syntheticPositionStore(positions);
    await assert.rejects(history.runRetention({ job: "raw_positions", now }), /No raw position store/);
    const env = { HISTORY_RETENTION_ENFORCEMENT: "enabled" };
    const first = await history.runRetention({ job: "raw_positions", mode: "enforce", now, provider: store, batchSize: 4, maxBatches: 1, env });
    assert.deepEqual([first.status, first.examined, first.keptLatest, first.deleted], ["stopped", 11, 1, 4]);
    const second = await history.runRetention({ job: "raw_positions", mode: "enforce", now, provider: store, batchSize: 4, maxBatches: 10, env });
    assert.equal(second.status, "completed");
    assert.equal(second.deleted, 6);
    assert.deepEqual(store.data.map(p => p.deviceId).sort(), ["a", "b"], "each device keeps its latest position");
  });
});
