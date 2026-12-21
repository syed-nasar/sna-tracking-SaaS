const { test } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const load = require("../src/scripts/load-test");

test("PERF-AWS-01 load tool refuses non-loopback targets unless explicitly authorised", () => {
  assert.equal(load.guardTarget("http://127.0.0.1:3000/api", {}).hostname, "127.0.0.1");
  assert.equal(load.guardTarget("http://localhost:5055", {}).hostname, "localhost");
  assert.throws(() => load.guardTarget("http://example.test/api", {}, {}), /non-loopback/);
  assert.throws(() => load.guardTarget("http://example.test/api", { "allow-remote": true }, {}), /non-loopback/);
  assert.equal(load.guardTarget("https://example.test/api", { "allow-remote": true }, { LOAD_TEST_ALLOW_REMOTE: "yes" }).hostname, "example.test");
  assert.throws(() => load.guardTarget("ftp://127.0.0.1", {}), /http or https/);
  assert.throws(() => load.parseArgs(["api", "--concurrency"]), /needs a value/);
});

test("PERF-AWS-01 statistics, stages and synthetic positions are deterministic", () => {
  const summary = load.summarize([{ status: 200, ms: 10 }, { status: 200, ms: 20 }, { status: 500, ms: 30 }, { status: "timeout", ms: 40 }], 2000);
  assert.deepEqual([summary.requests, summary.errors, summary.errorRate, summary.throughputPerSecond], [4, 2, 50, 2]);
  assert.deepEqual(summary.latencyMs, { p50: 20, p95: 40, p99: 40, max: 40 });
  assert.deepEqual(load.parseStages("10:5:30,100:1:60"), [{ devices: 10, interval: 5, duration: 30 }, { devices: 100, interval: 1, duration: 60 }]);
  assert.throws(() => load.parseStages("10:5"), /devices:intervalSeconds/);
  assert.throws(() => load.parseStages("50000:1:10"), /devices up to 20000/);
  const p = load.position(3, 7);
  assert.ok(Math.abs(p.lat - 24.86) < 0.05 && Math.abs(p.lon - 67.0) < 0.05 && p.bearing >= 0 && p.bearing < 360);
});

test("PERF-AWS-01 api and ingest modes run against a local stub without printing the token", async () => {
  const seen = [];
  const server = http.createServer((req, res) => { seen.push({ url: req.url, auth: req.headers.authorization }); res.end("ok"); });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  try {
    const api = await load.runApi({ base: `http://127.0.0.1:${port}/api`, paths: "/health,/vehicles", concurrency: "2", duration: "1" },
      { LOAD_TEST_TOKEN: "synthetic-token" });
    assert.equal(api.authenticated, true);
    assert.ok(api.overall.requests > 0 && api.overall.errors === 0);
    assert.deepEqual(Object.keys(api.byPath), ["/health", "/vehicles"]);
    assert.equal(JSON.stringify(api).includes("synthetic-token"), false);
    assert.ok(seen.some(item => item.url === "/api/vehicles" && item.auth === "Bearer synthetic-token"));
    const ingest = await load.runIngest({ base: `http://127.0.0.1:${port}/`, stages: "3:1:1" }, {});
    assert.equal(ingest.stages[0].devices, 3);
    assert.ok(ingest.stages[0].requests >= 3);
    assert.ok(seen.some(item => /id=LOADTEST-00001&lat=/.test(item.url)));
  } finally { server.close(); }
});
