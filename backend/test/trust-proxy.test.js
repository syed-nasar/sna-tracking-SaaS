const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const { parseTrustProxy } = require("../src/config/trust-proxy");

test("trust proxy is off unless explicitly configured", () => {
  for (const value of [undefined, null, "", "  ", "false", "FALSE", " , "]) assert.equal(parseTrustProxy(value), false);
});

test("accepts named ranges, addresses and bounded subnets", () => {
  assert.deepEqual(parseTrustProxy("loopback"), ["loopback"]);
  assert.deepEqual(parseTrustProxy("loopback, 10.0.0.5, 172.31.0.0/16, ::1, fd00::/64"), ["loopback", "10.0.0.5", "172.31.0.0/16", "::1", "fd00::/64"]);
});

test("refuses settings that would let clients choose their own address", () => {
  for (const value of ["true", "1", "2", "*", "0.0.0.0/0", "10.0.0.0/4", "::/0", "::/8", "example.com", "10.0.0.1/33", "10.0.0.1/8/1", "10.0.0.256"]) {
    assert.throws(() => parseTrustProxy(value), /TRUST_PROXY entry/, value);
  }
});

test("with loopback trusted, X-Forwarded-For sets req.ip only for loopback peers", async () => {
  const app = express();
  app.set("trust proxy", parseTrustProxy("loopback"));
  app.get("/ip", (req, res) => res.json({ ip: req.ip }));
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/ip`, { headers: { "X-Forwarded-For": "203.0.113.7" } });
    assert.equal((await response.json()).ip, "203.0.113.7");
  } finally { server.close(); }
  const untrusted = express();
  untrusted.get("/ip", (req, res) => res.json({ ip: req.ip }));
  const plain = untrusted.listen(0, "127.0.0.1");
  await new Promise(resolve => plain.once("listening", resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${plain.address().port}/ip`, { headers: { "X-Forwarded-For": "203.0.113.7" } });
    assert.notEqual((await response.json()).ip, "203.0.113.7");
  } finally { plain.close(); }
});
