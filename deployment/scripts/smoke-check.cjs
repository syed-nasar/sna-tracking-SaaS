#!/usr/bin/env node
// Batch F: read-only post-deployment smoke check. Sends only unauthenticated GET requests; it never signs in,
// writes data or contacts a tracker. Usage:
//   node deployment/scripts/smoke-check.cjs https://fleet.example.invalid          (web application and API)
//   node deployment/scripts/smoke-check.cjs http://127.0.0.1:3000 --api-only        (API process only)
// Exit 0 when every check passes, 1 otherwise.
"use strict";

const base = (process.argv[2] || "").replace(/\/+$/, "");
const apiOnly = process.argv.includes("--api-only");
if (!/^https?:\/\/[^/]+$/.test(base)) {
  console.error("Usage: smoke-check.cjs <https://host> [--api-only]");
  process.exit(1);
}
const https = base.startsWith("https://");
const results = [];

async function request(path) {
  const response = await fetch(base + path, { redirect: "manual", signal: AbortSignal.timeout(10000) });
  const text = await response.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: response.status, headers: response.headers, text, json };
}

async function check(name, fn) {
  try {
    const problem = await fn();
    results.push([!problem, name, problem || ""]);
  } catch (error) {
    results.push([false, name, error.name === "TimeoutError" ? "timed out" : "request failed"]);
  }
}

(async () => {
  await check("liveness GET /api/health is 200", async () => {
    const r = await request("/api/health");
    return r.status === 200 && r.json?.status === "running" ? null : `status ${r.status}`;
  });
  await check("readiness GET /api/health/ready is 200 (database reachable)", async () => {
    const r = await request("/api/health/ready");
    return r.status === 200 && r.json?.status === "ready" ? null : `status ${r.status}`;
  });
  await check("security headers present and X-Powered-By absent", async () => {
    const { headers } = await request("/api/health");
    const missing = ["x-content-type-options", "content-security-policy", "referrer-policy"].filter(name => !headers.get(name));
    if (https && !headers.get("strict-transport-security")) missing.push("strict-transport-security");
    if (headers.get("x-powered-by")) return "X-Powered-By is exposed";
    return missing.length ? `missing ${missing.join(", ")}` : null;
  });
  for (const path of ["/api/vehicles", "/api/platform/imports/jobs", "/api/reseller/imports/jobs", "/api/auth/me"]) {
    await check(`GET ${path} without a session is 401`, async () => {
      const r = await request(path);
      return r.status === 401 ? null : `status ${r.status}`;
    });
  }
  await check("unknown API route is a JSON 404 without internals", async () => {
    const r = await request("/api/smoke-check-unknown-route");
    if (r.status !== 404 || !r.json) return `status ${r.status}`;
    return /stack|at \w+ \(|node_modules/i.test(r.text) ? "response exposes internals" : null;
  });
  if (!apiOnly) {
    await check("web application GET / serves HTML", async () => {
      const r = await request("/");
      return r.status === 200 && /<div id="root">/.test(r.text) ? null : `status ${r.status}`;
    });
    await check("client-side route GET /login falls back to the application", async () => {
      const r = await request("/login");
      return r.status === 200 && /<div id="root">/.test(r.text) ? null : `status ${r.status}`;
    });
  }
  if (https) {
    await check("plain HTTP redirects to HTTPS", async () => {
      const response = await fetch(base.replace(/^https:/, "http:") + "/", { redirect: "manual", signal: AbortSignal.timeout(10000) });
      const location = response.headers.get("location") || "";
      return [301, 308].includes(response.status) && location.startsWith("https://") ? null : `status ${response.status}`;
    });
  }
  for (const [ok, name, detail] of results) console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` (${detail})` : ""}`);
  const failed = results.filter(([ok]) => !ok).length;
  console.log(failed ? `${failed} of ${results.length} checks failed.` : `All ${results.length} checks passed.`);
  process.exitCode = failed ? 1 : 0;
})();
