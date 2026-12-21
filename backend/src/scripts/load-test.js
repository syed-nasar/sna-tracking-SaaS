// PERF-AWS-01 (WEB-CLOSURE-01 WC-13): local load-testing framework components.
//
// Modes:
//   api       Concurrent authenticated GET requests against the SNA API (live tracking, search, reports, alerts...).
//   ingest    Progressive simulated GPS ingestion using the OsmAnd HTTP protocol accepted by Traccar (port 5055).
//   db-stats  Read-only database size, table and index growth snapshot (run before and after a test).
//
// Safety: targets must be loopback addresses unless --allow-remote is given AND LOAD_TEST_ALLOW_REMOTE=yes is set,
// which is reserved for an authorised hosted test after deployment. Bearer tokens come only from LOAD_TEST_TOKEN and
// are never printed. Ingest uses synthetic identifiers (default prefix LOADTEST-) and must only target a disposable
// Traccar. Results from a laptop or a synthetic database do not establish production GPS ingestion capacity.
//
// Examples:
//   node src/scripts/load-test.js api --base http://127.0.0.1:3000/api --paths /tracking/live,/vehicles --concurrency 10 --duration 30
//   node src/scripts/load-test.js ingest --base http://127.0.0.1:5055 --stages 10:1:30,50:1:30,100:1:60
//   node src/scripts/load-test.js db-stats
const http = require("node:http");
const https = require("node:https");
const os = require("node:os");

class LoadTestError extends Error {}
const LOOPBACK = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

function parseArgs(argv) {
  const [mode, ...rest] = argv;
  const options = { mode };
  for (let i = 0; i < rest.length; i += 1) {
    const key = rest[i];
    if (!key.startsWith("--")) throw new LoadTestError(`Unexpected argument ${key}.`);
    const name = key.slice(2);
    if (["allow-remote", "json"].includes(name)) { options[name] = true; continue; }
    const value = rest[i + 1];
    if (value === undefined || value.startsWith("--")) throw new LoadTestError(`--${name} needs a value.`);
    options[name] = value; i += 1;
  }
  return options;
}

function guardTarget(base, options, env = process.env) {
  let url;
  try { url = new URL(base); } catch { throw new LoadTestError("--base must be an absolute http(s) URL."); }
  if (!["http:", "https:"].includes(url.protocol)) throw new LoadTestError("--base must use http or https.");
  if (LOOPBACK.has(url.hostname)) return url;
  if (options["allow-remote"] && env.LOAD_TEST_ALLOW_REMOTE === "yes") return url;
  throw new LoadTestError("Refusing a non-loopback target. Remote load tests need --allow-remote and LOAD_TEST_ALLOW_REMOTE=yes, and an authorised hosted test.");
}

const number = (value, fallback, min, max, name) => {
  if (value === undefined) return fallback;
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) throw new LoadTestError(`--${name} must be between ${min} and ${max}.`);
  return n;
};

function percentile(sorted, p) {
  if (!sorted.length) return null;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index];
}

function summarize(samples, elapsedMs) {
  const latencies = samples.map(s => s.ms).sort((a, b) => a - b);
  const statuses = {};
  for (const s of samples) statuses[s.status] = (statuses[s.status] ?? 0) + 1;
  const errors = samples.filter(s => !(s.status >= 200 && s.status < 400)).length;
  const round = v => v == null ? null : Math.round(v * 10) / 10;
  return {
    requests: samples.length, errors, errorRate: samples.length ? round((errors / samples.length) * 100) : 0,
    throughputPerSecond: elapsedMs ? round(samples.length / (elapsedMs / 1000)) : 0,
    latencyMs: { p50: round(percentile(latencies, 50)), p95: round(percentile(latencies, 95)), p99: round(percentile(latencies, 99)), max: round(latencies.at(-1) ?? null) },
    statuses,
  };
}

function request(url, headers, timeoutMs) {
  const client = url.protocol === "https:" ? https : http;
  const started = process.hrtime.bigint();
  return new Promise(resolve => {
    const req = client.get(url, { headers, timeout: timeoutMs }, res => {
      res.resume();
      res.on("end", () => resolve({ status: res.statusCode, ms: Number(process.hrtime.bigint() - started) / 1e6 }));
    });
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", error => resolve({ status: error.message === "timeout" ? "timeout" : "network_error", ms: Number(process.hrtime.bigint() - started) / 1e6 }));
  });
}

function hostSample() {
  const memory = process.memoryUsage();
  return { loadAverage: os.loadavg().map(v => Math.round(v * 100) / 100), freeMemoryMb: Math.round(os.freemem() / 1048576),
    generatorRssMb: Math.round(memory.rss / 1048576) };
}

async function runApi(options, env = process.env) {
  const base = guardTarget(options.base ?? "http://127.0.0.1:3000/api", options, env);
  const paths = String(options.paths ?? "/health").split(",").map(p => p.trim()).filter(Boolean);
  if (!paths.length || paths.some(p => !p.startsWith("/"))) throw new LoadTestError("--paths must be a comma-separated list of paths starting with /.");
  const concurrency = number(options.concurrency, 5, 1, 500, "concurrency");
  const duration = number(options.duration, 10, 1, 86400, "duration");
  const timeout = number(options.timeout, 15000, 100, 120000, "timeout");
  const headers = env.LOAD_TEST_TOKEN ? { Authorization: `Bearer ${env.LOAD_TEST_TOKEN}` } : {};
  const prefix = base.pathname.replace(/\/$/, "");
  const perPath = Object.fromEntries(paths.map(p => [p, []]));
  const deadline = Date.now() + duration * 1000;
  const started = Date.now();
  let cursor = 0;
  async function worker() {
    while (Date.now() < deadline) {
      const path = paths[cursor++ % paths.length];
      const url = new URL(prefix + path, base);
      perPath[path].push(await request(url, headers, timeout));
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  const elapsed = Date.now() - started;
  const all = Object.values(perPath).flat();
  return { mode: "api", target: base.origin, authenticated: Boolean(headers.Authorization), concurrency, durationSeconds: duration,
    overall: summarize(all, elapsed), byPath: Object.fromEntries(Object.entries(perPath).map(([p, s]) => [p, summarize(s, elapsed)])),
    generator: hostSample() };
}

// Stages "devices:intervalSeconds:durationSeconds". Each simulated device reports once per interval along a
// synthetic loop around a fixed point, so the ramp shows how ingestion latency changes as reporting load grows.
function parseStages(text) {
  const stages = String(text ?? "10:5:30").split(",").map(part => part.trim().split(":").map(Number));
  if (!stages.length || stages.some(s => s.length !== 3 || s.some(v => !Number.isFinite(v) || v <= 0)
    || s[0] > 20000 || s[1] > 3600 || s[2] > 86400)) {
    throw new LoadTestError("--stages must look like devices:intervalSeconds:durationSeconds[,...] (devices up to 20000).");
  }
  return stages.map(([devices, interval, duration]) => ({ devices, interval, duration }));
}

function position(device, tick, center = [24.8607, 67.0011]) {
  const angle = ((device * 37 + tick * 3) % 360) * Math.PI / 180;
  const radius = 0.01 + (device % 50) * 0.0005;
  return { lat: center[0] + radius * Math.sin(angle), lon: center[1] + radius * Math.cos(angle), speed: 20 + (device % 40), bearing: Math.round((angle * 180 / Math.PI + 90) % 360) };
}

async function runIngest(options, env = process.env) {
  const base = guardTarget(options.base ?? "http://127.0.0.1:5055", options, env);
  const stages = parseStages(options.stages);
  const prefix = String(options.prefix ?? "LOADTEST-");
  if (!/^[A-Za-z0-9_-]{3,20}$/.test(prefix)) throw new LoadTestError("--prefix must be 3 to 20 letters, digits, - or _.");
  const timeout = number(options.timeout, 10000, 100, 120000, "timeout");
  const results = [];
  for (const stage of stages) {
    const samples = [];
    const started = Date.now();
    const deadline = started + stage.duration * 1000;
    let tick = 0;
    while (Date.now() < deadline) {
      const round = Date.now();
      await Promise.all(Array.from({ length: stage.devices }, (_, device) => {
        const p = position(device, tick);
        const url = new URL(base);
        url.search = new URLSearchParams({ id: `${prefix}${String(device + 1).padStart(5, "0")}`, lat: p.lat.toFixed(6), lon: p.lon.toFixed(6),
          speed: String(p.speed), bearing: String(p.bearing), timestamp: String(Math.floor(round / 1000)) }).toString();
        return request(url, {}, timeout).then(sample => samples.push(sample));
      }));
      tick += 1;
      const wait = stage.interval * 1000 - (Date.now() - round);
      if (wait > 0 && Date.now() + wait < deadline) await new Promise(resolve => setTimeout(resolve, wait));
      else if (wait > 0) break;
    }
    results.push({ ...stage, offeredPositionsPerSecond: Math.round((stage.devices / stage.interval) * 10) / 10,
      ...summarize(samples, Date.now() - started), generator: hostSample() });
  }
  return { mode: "ingest", target: base.origin, protocol: "osmand-http", stages: results,
    note: "Acceptance by the GPS server is measured, not end-to-end storage; confirm stored positions and server resources separately." };
}

async function runDbStats() {
  // Same database settings as the application (backend/.env); read-only catalogue queries only.
  require("dotenv").config({ quiet: true });
  const pool = require("../config/db");
  try {
    const { rows: [database] } = await pool.query("SELECT current_database() AS name, pg_database_size(current_database()) AS bytes");
    const { rows: tables } = await pool.query(`SELECT c.relname AS table, pg_total_relation_size(c.oid) AS total_bytes,
        pg_relation_size(c.oid) AS table_bytes, pg_indexes_size(c.oid) AS index_bytes, c.reltuples::bigint AS estimated_rows
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r'
      ORDER BY pg_total_relation_size(c.oid) DESC LIMIT 25`);
    return { mode: "db-stats", database: database.name, databaseBytes: Number(database.bytes), capturedAt: new Date().toISOString(),
      largestTables: tables.map(t => ({ ...t, total_bytes: Number(t.total_bytes), table_bytes: Number(t.table_bytes), index_bytes: Number(t.index_bytes), estimated_rows: Number(t.estimated_rows) })) };
  } finally { await pool.end().catch(() => {}); }
}

async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  if (options.mode === "api") return runApi(options);
  if (options.mode === "ingest") return runIngest(options);
  if (options.mode === "db-stats") return runDbStats();
  throw new LoadTestError("Choose a mode: api, ingest or db-stats.");
}

if (require.main === module) {
  main().then(result => console.log(JSON.stringify(result, null, 2))).catch(error => {
    console.error(error instanceof LoadTestError ? error.message : `Load test failed: ${error.code || error.name}`);
    process.exitCode = 1;
  });
}

module.exports = { LoadTestError, parseArgs, guardTarget, summarize, percentile, parseStages, position, runApi, runIngest };
