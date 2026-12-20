const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createRegistry, registry, validate, CONTRACT } = require("../src/services/gps-diagnostics-providers");

const fake = (name, extra = {}) => ({ name, protocol: "fixture", simulated: true, label: "Fixture provider", record: () => ({}), unknownDevices: () => [], ...extra });

test("C9: providers must satisfy the contract before they are registered", () => {
  for (const key of Object.keys(CONTRACT)) {
    const broken = fake("broken");
    delete broken[key];
    assert.throws(() => validate(broken), new RegExp(`missing ${key}`));
  }
  assert.throws(() => validate(null), /must be an object/);
  assert.throws(() => validate(fake("Bad Name")), /lowercase identifiers/);
  assert.throws(() => createRegistry([fake("dup"), fake("dup")]), /already registered/);
});

test("C9: resolution follows GPS_DIAGNOSTICS_PROVIDER and never falls back silently", () => {
  const local = createRegistry([fake("mock"), fake("alt", { simulated: false })]);
  assert.equal(local.resolve({ NODE_ENV: "development" }).name, "mock");
  assert.equal(local.resolve({ NODE_ENV: "production" }), null);
  assert.equal(local.resolve({ NODE_ENV: "production", GPS_DIAGNOSTICS_PROVIDER: "mock" }).name, "mock");
  assert.equal(local.resolve({ GPS_DIAGNOSTICS_PROVIDER: "alt" }).name, "alt");
  assert.equal(local.resolve({ GPS_DIAGNOSTICS_PROVIDER: "none" }), null);
  assert.equal(local.resolve({ GPS_DIAGNOSTICS_PROVIDER: "" }), null);
  assert.equal(local.resolve({ GPS_DIAGNOSTICS_PROVIDER: "unknown" }), null);
  assert.equal(local.get("gone"), null);
  // Registered providers are frozen copies: later changes to the source object have no effect.
  const source = fake("frozen");
  local.register(source);
  source.label = "Changed";
  assert.equal(local.get("frozen").label, "Fixture provider");
  assert.throws(() => { "use strict"; local.get("frozen").label = "x"; }, TypeError);
});

test("C9: the shipped registry holds only the simulated provider, with masked output", () => {
  assert.deepEqual(registry.names(), ["mock"]);
  const mock = registry.get("mock");
  assert.equal(mock.simulated, true);
  const capture = { id: "7", started_at: new Date("2026-12-20T00:00:00Z"), unique_identifier: "359339075123456" };
  for (let seq = 1; seq <= 8; seq++) {
    const item = mock.record(capture, seq, new Date().toISOString());
    assert.ok(["inbound", "outbound", "none"].includes(item.direction), item.direction);
    assert.ok(["connection", "packet", "error"].includes(item.kind), item.kind);
    assert.doesNotMatch(JSON.stringify(item), /359339075123456/);
  }
});
