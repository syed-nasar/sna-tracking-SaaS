const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const express = require("express");

// Stub the database pool before the health router loads it.
const dbPath = require.resolve(path.join(__dirname, "../src/config/db"));
const stub = { query: async () => ({ rows: [{ "?column?": 1 }] }) };
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: stub };
const health = require("../src/routes/health.routes");

async function get(route) {
  const app = express();
  app.use("/api/health", health);
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${route}`);
    return { status: response.status, cache: response.headers.get("cache-control"), body: await response.json() };
  } finally { server.close(); }
}

test("liveness does not touch the database", async () => {
  stub.query = async () => { throw new Error("must not be called"); };
  const { status, body } = await get("/api/health");
  assert.equal(status, 200);
  assert.equal(body.status, "running");
});

test("readiness is 200 when the database answers", async () => {
  stub.query = async () => ({ rows: [] });
  const { status, cache, body } = await get("/api/health/ready");
  assert.equal(status, 200);
  assert.equal(cache, "no-store");
  assert.deepEqual(body.checks, { database: "ok" });
});

test("readiness is 503 without detail when the database fails or hangs", async () => {
  stub.query = async () => { throw Object.assign(new Error("connect ECONNREFUSED 10.0.0.9:5432"), { code: "ECONNREFUSED" }); };
  let result = await get("/api/health/ready");
  assert.equal(result.status, 503);
  assert.deepEqual(result.body.checks, { database: "unavailable" });
  assert.ok(!JSON.stringify(result.body).includes("10.0.0.9"));
  stub.query = () => new Promise(() => {});
  const started = Date.now();
  result = await get("/api/health/ready");
  assert.equal(result.status, 503);
  assert.ok(Date.now() - started < 4000, "bounded by the readiness timeout");
});
