// WC-09 / WC-D02: persistent trip and stop summaries (12 months) and the history retention job.
// Raw GPS points and route playback stay with the tracking provider for 30 days; summaries outlive them.
// Retention enforcement is disabled by default: without HISTORY_RETENTION_ENFORCEMENT=enabled every run is a
// dry run that only counts and previews. Raw position retention never runs against the production provider
// from this code (§22); it accepts a provider object and is exercised with synthetic data only.
const pool = require("../config/db");
const { applicationDay } = require("./application-time");

const DAY = 86_400_000;
const SOURCE_VERSION = 1;
let captureWarning = false;

function policy(env = process.env) {
  const bounded = (value, fallback, min, max) => {
    if (value == null || value === "") return { value: fallback, valid: true };
    const number = Number(value);
    return Number.isInteger(number) && number >= min && number <= max ? { value: number, valid: true } : { value: fallback, valid: false };
  };
  const months = bounded(env.HISTORY_SUMMARY_RETENTION_MONTHS, 12, 12, 60);
  const days = bounded(env.RAW_POSITION_RETENTION_DAYS, 30, 30, 365);
  return {
    summaryMonths: months.value, rawDays: days.value,
    enforcement: env.HISTORY_RETENTION_ENFORCEMENT === "enabled" ? "enabled" : "disabled",
    capture: env.HISTORY_SUMMARY_CAPTURE === "disabled" ? "disabled" : "enabled",
    issues: [...(months.valid ? [] : ["HISTORY_SUMMARY_RETENTION_MONTHS must be a whole number from 12 to 60."]),
      ...(days.valid ? [] : ["RAW_POSITION_RETENTION_DAYS must be a whole number from 30 to 365."])],
  };
}

function cutoffs(now = Date.now(), current = policy()) {
  const summary = new Date(now);
  summary.setUTCMonth(summary.getUTCMonth() - current.summaryMonths);
  return { summaries: summary.toISOString(), rawPositions: new Date(now - current.rawDays * DAY).toISOString() };
}

const rounded = (value, places) => value == null || !Number.isFinite(value) ? null : Number(value.toFixed(places));

// Maps verified report records (vehicle-reports normalize()) of one installation window to summary rows.
function summaryRows(tenantId, window, records) {
  return records.map(record => {
    const trip = record.distance !== undefined || record.maxSpeed !== undefined;
    const duration = Math.round(record.duration);
    return {
      tenant_id: String(tenantId), vehicle_id: String(record.vehicleId), report_id: record.id, kind: trip ? "trip" : "stop",
      gps_device_id: window.inventory_id == null ? null : String(window.inventory_id),
      traccar_device_id: window.device_id == null ? null : String(window.device_id),
      installed_at: window.installation ? new Date(Number(window.installed_ms)).toISOString() : null,
      started_at: record.start, ended_at: record.end, business_day: applicationDay(new Date(record.start)),
      duration_seconds: duration,
      distance_km: trip ? rounded(record.distance, 3) : null,
      max_speed_kmh: trip ? rounded(record.maxSpeed, 1) : null,
      average_speed_kmh: trip ? rounded(record.averageSpeed, 1) : null,
      idle_seconds: trip || record.idle == null ? null : Math.round(record.idle),
      ignition_off_seconds: trip || record.ignitionOff == null ? null : Math.round(record.ignitionOff),
      gaps: record.gaps ?? 0,
      completeness: trip && record.distance == null ? "distance_unknown" : record.gaps > 0 ? "gaps" : "complete",
      start_latitude: record.startLocation?.[0] ?? null, start_longitude: record.startLocation?.[1] ?? null,
      end_latitude: record.endLocation?.[0] ?? null, end_longitude: record.endLocation?.[1] ?? null,
    };
  }).filter(row => row.duration_seconds > 0 && /^[a-f0-9]{64}$/.test(row.report_id));
}

const COLUMNS = ["tenant_id", "vehicle_id", "report_id", "kind", "gps_device_id", "traccar_device_id", "installed_at", "started_at",
  "ended_at", "business_day", "duration_seconds", "distance_km", "max_speed_kmh", "average_speed_kmh", "idle_seconds",
  "ignition_off_seconds", "gaps", "completeness", "start_latitude", "start_longitude", "end_latitude", "end_longitude"];
const TYPES = ["bigint", "bigint", "text", "text", "bigint", "bigint", "timestamptz", "timestamptz", "timestamptz", "date", "integer",
  "numeric", "numeric", "numeric", "integer", "integer", "integer", "text", "float8", "float8", "float8", "float8"];

// Idempotent: the same verified record (same report id) updates in place and only when a value changed.
async function storeSummaries(rows, { db = pool, source = "traccar_reports" } = {}) {
  if (!rows.length) return 0;
  let stored = 0;
  for (let index = 0; index < rows.length; index += 200) {
    const chunk = rows.slice(index, index + 200);
    const values = [];
    const tuples = chunk.map(row => {
      const base = values.length;
      values.push(...COLUMNS.map(column => row[column]), source, SOURCE_VERSION);
      return `(${COLUMNS.map((_, i) => `$${base + i + 1}::${TYPES[i]}`).join(",")},$${base + COLUMNS.length + 1}::text,$${base + COLUMNS.length + 2}::integer)`;
    });
    const updates = COLUMNS.filter(c => !["tenant_id", "report_id", "vehicle_id"].includes(c)).map(c => `${c}=excluded.${c}`).join(",");
    const result = await db.query(`INSERT INTO vehicle_history_summaries(${COLUMNS.join(",")},source,source_version)
      SELECT v.* FROM (VALUES ${tuples.join(",")}) AS v(${COLUMNS.join(",")},source,source_version)
      JOIN vehicles ve ON ve.id=v.vehicle_id AND ve.tenant_id=v.tenant_id
      ON CONFLICT (tenant_id,report_id) DO UPDATE SET ${updates},source=excluded.source,source_version=excluded.source_version,
        updated_at=clock_timestamp()
      WHERE vehicle_history_summaries.source_version<=excluded.source_version
        AND (vehicle_history_summaries.ended_at,vehicle_history_summaries.distance_km,vehicle_history_summaries.gaps,
          vehicle_history_summaries.completeness,vehicle_history_summaries.max_speed_kmh)
        IS DISTINCT FROM (excluded.ended_at,excluded.distance_km,excluded.gaps,excluded.completeness,excluded.max_speed_kmh)`,
    values);
    stored += result.rowCount;
  }
  return stored;
}

// Called after a verified report: failures never affect the report itself.
async function captureFromReport(tenantId, captured) {
  if (policy().capture === "disabled" || !captured.length) return 0;
  try {
    return await storeSummaries(captured.flatMap(({ window, records }) => summaryRows(tenantId, window, records)));
  } catch (error) {
    if (!captureWarning) {
      captureWarning = true;
      console.error("History summaries were not stored:", error.code || error.name);
    }
    return 0;
  }
}

class SummaryError extends Error { constructor(status, message) { super(message); this.status = status; } }
const fail = (status, message) => { throw new SummaryError(status, message); };
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// Monthly totals per vehicle from stored summaries, for up to the retained 12 months (Karachi months).
async function monthlySummary(tenantId, vehicleIds, query, now = Date.now()) {
  const allowed = ["from", "to", "vehicleId"];
  if (Object.keys(query).some(key => !allowed.includes(key))) fail(400, "Unsupported summary filter.");
  const { from, to } = query;
  if (typeof from !== "string" || typeof to !== "string" || !DAY_PATTERN.test(from) || !DAY_PATTERN.test(to) || from > to) {
    fail(400, "Choose a valid period.");
  }
  const earliest = applicationDay(new Date(cutoffs(now).summaries));
  const today = applicationDay(new Date(now));
  if (to > today) fail(400, "The period cannot end in the future.");
  if (from < earliest) fail(400, `Summaries are kept for ${policy().summaryMonths} months. Choose a start on or after ${earliest}.`);
  const { rows } = await pool.query(`SELECT s.vehicle_id::text AS "vehicleId",v.name AS vehicle,v.registration_number AS registration,
      to_char(s.business_day,'YYYY-MM') AS month,
      count(*) FILTER (WHERE s.kind='trip')::int AS trips,
      sum(s.distance_km) FILTER (WHERE s.kind='trip')::float AS distance,
      bool_or(s.kind='trip' AND s.completeness<>'complete') AS partial,
      sum(s.duration_seconds) FILTER (WHERE s.kind='trip')::int AS moving,
      sum(s.duration_seconds) FILTER (WHERE s.kind='stop')::int AS stopped,
      max(s.max_speed_kmh)::float AS "maxSpeed",
      min(s.business_day)::text AS "firstDay",max(s.business_day)::text AS "lastDay"
    FROM vehicle_history_summaries s JOIN vehicles v ON v.id=s.vehicle_id AND v.tenant_id=s.tenant_id
    WHERE s.tenant_id=$1 AND s.vehicle_id=ANY($2::bigint[]) AND s.business_day BETWEEN $3::date AND $4::date
    GROUP BY s.vehicle_id,v.name,v.registration_number,month ORDER BY month DESC,v.name`, [tenantId, vehicleIds, from, to]);
  return { rows, range: { from, to, timezone: "Asia/Karachi" },
    retention: { detailDays: policy().rawDays, summaryMonths: policy().summaryMonths, earliestSummaryDay: earliest } };
}

// ---- Retention ----
const LOCK_KEYS = { history_summaries: 70_390_001, raw_positions: 70_390_002 };

async function startRun(db, job, mode, cutoff, options, status = "running", details = {}) {
  const { rows: [run] } = await db.query(`INSERT INTO history_retention_runs(job,mode,status,cutoff,batch_size,max_batches,platform_admin_id,details,
      finished_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb,CASE WHEN $3='running' THEN NULL ELSE clock_timestamp() END) RETURNING id::text AS id`,
  [job, mode, status, cutoff, options.batchSize, options.maxBatches, options.adminId ?? null, JSON.stringify(details)]);
  return run.id;
}

// Runs one retention job. `mode` is "dry_run" or "enforce"; enforcement needs HISTORY_RETENTION_ENFORCEMENT=enabled.
// Concurrency: one run per job at a time (advisory lock). Restart: each batch commits on its own, so a stopped
// or interrupted run is resumed simply by running again. `provider` is required for raw_positions.
async function runRetention({ job, mode = "dry_run", now = Date.now(), batchSize = 500, maxBatches = 20, adminId = null, provider = null,
  env = process.env } = {}) {
  if (!Object.hasOwn(LOCK_KEYS, job)) fail(400, "Unknown retention job.");
  if (!["dry_run", "enforce"].includes(mode)) fail(400, "Unknown retention mode.");
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 10000 || !Number.isInteger(maxBatches) || maxBatches < 1 || maxBatches > 1000) {
    fail(400, "Batch size must be 1-10000 and batches 1-1000.");
  }
  if (job === "raw_positions" && !provider) fail(409, "No raw position store is connected. Raw positions stay with the tracking provider.");
  const current = policy(env);
  const cutoff = cutoffs(now, current)[job === "history_summaries" ? "summaries" : "rawPositions"];
  const options = { batchSize, maxBatches, adminId };
  if (mode === "enforce" && current.enforcement !== "enabled") {
    const id = await startRun(pool, job, mode, cutoff, options, "refused", { reason: "enforcement_disabled" });
    return { id, job, mode, status: "refused", cutoff, examined: 0, deleted: 0, keptLatest: 0, batches: 0 };
  }
  const lock = await pool.connect();
  try {
    const { rows: [{ locked }] } = await lock.query("SELECT pg_try_advisory_lock($1) AS locked", [LOCK_KEYS[job]]);
    if (!locked) fail(409, "A retention run for this job is already in progress.");
    try {
      const id = await startRun(pool, job, mode, cutoff, options);
      const totals = { examined: 0, deleted: 0, keptLatest: 0, batches: 0 };
      let status = "completed";
      let preview = [];
      try {
        if (job === "history_summaries") {
          const { rows: [count] } = await pool.query("SELECT count(*)::bigint AS total FROM vehicle_history_summaries WHERE ended_at<$1", [cutoff]);
          totals.examined = Number(count.total);
          preview = (await pool.query(`SELECT tenant_id::text AS "tenantId",count(*)::int AS rows,min(business_day)::text AS "oldestDay"
            FROM vehicle_history_summaries WHERE ended_at<$1 GROUP BY tenant_id ORDER BY rows DESC LIMIT 10`, [cutoff])).rows;
          if (mode === "enforce") {
            while (totals.batches < maxBatches) {
              const { rowCount } = await pool.query(`DELETE FROM vehicle_history_summaries WHERE id IN (
                SELECT id FROM vehicle_history_summaries WHERE ended_at<$1 ORDER BY ended_at,id LIMIT $2 FOR UPDATE SKIP LOCKED)`, [cutoff, batchSize]);
              if (!rowCount) break;
              totals.batches += 1; totals.deleted += rowCount;
              await pool.query("UPDATE history_retention_runs SET batches=$2,deleted=$3 WHERE id=$1", [id, totals.batches, totals.deleted]);
            }
            if (totals.deleted < totals.examined) status = "stopped";
          }
        } else {
          totals.examined = await provider.countOlderThan(cutoff);
          totals.keptLatest = await provider.latestKeptCount(cutoff);
          if (mode === "enforce") {
            while (totals.batches < maxBatches) {
              const removed = await provider.deleteOlderThan(cutoff, batchSize);
              if (!removed) break;
              totals.batches += 1; totals.deleted += removed;
              await pool.query("UPDATE history_retention_runs SET batches=$2,deleted=$3 WHERE id=$1", [id, totals.batches, totals.deleted]);
            }
            if (totals.deleted < totals.examined - totals.keptLatest) status = "stopped";
          }
        }
      } catch (error) {
        await pool.query(`UPDATE history_retention_runs SET status='failed',finished_at=clock_timestamp(),details=details||$2::jsonb WHERE id=$1`,
          [id, JSON.stringify({ error: error.code || error.name })]);
        throw error;
      }
      await pool.query(`UPDATE history_retention_runs SET status=$2,examined=$3,deleted=$4,kept_latest=$5,batches=$6,details=details||$7::jsonb,
        finished_at=clock_timestamp() WHERE id=$1`, [id, status, totals.examined, totals.deleted, totals.keptLatest, totals.batches, JSON.stringify({ preview })]);
      return { id, job, mode, status, cutoff, ...totals, preview };
    } finally {
      await lock.query("SELECT pg_advisory_unlock($1)", [LOCK_KEYS[job]]);
    }
  } finally { lock.release(); }
}

async function retentionOverview() {
  const current = policy();
  const { rows: runs } = await pool.query(`SELECT id::text AS id,job,mode,status,cutoff,batches,examined::int AS examined,deleted::int AS deleted,
      kept_latest::int AS "keptLatest",started_at AS "startedAt",finished_at AS "finishedAt" FROM history_retention_runs ORDER BY started_at DESC LIMIT 10`);
  const { rows: [stored] } = await pool.query(`SELECT count(*)::int AS rows,min(business_day)::text AS "oldestDay",
      pg_total_relation_size('vehicle_history_summaries')::bigint AS bytes FROM vehicle_history_summaries`);
  return { policy: { summaryMonths: current.summaryMonths, rawDays: current.rawDays, enforcement: current.enforcement, capture: current.capture,
    issues: current.issues }, cutoffs: cutoffs(), summaries: { ...stored, bytes: Number(stored.bytes) }, runs };
}

// Synthetic raw-position store for verification: always keeps each device's latest position.
function syntheticPositionStore(positions) {
  const data = positions.map(p => ({ ...p }));
  const latest = () => new Map(data.reduce((map, p) => map.set(p.deviceId, Math.max(map.get(p.deviceId) ?? -Infinity, Date.parse(p.fixTime))), new Map()));
  const removable = cutoff => { const newest = latest(); return data.filter(p => Date.parse(p.fixTime) < Date.parse(cutoff) && Date.parse(p.fixTime) !== newest.get(p.deviceId)); };
  return {
    data,
    async countOlderThan(cutoff) { return data.filter(p => Date.parse(p.fixTime) < Date.parse(cutoff)).length; },
    async latestKeptCount(cutoff) { const newest = latest(); return [...newest.values()].filter(at => at < Date.parse(cutoff)).length; },
    async deleteOlderThan(cutoff, limit) {
      const batch = removable(cutoff).slice(0, limit);
      for (const p of batch) data.splice(data.indexOf(p), 1);
      return batch.length;
    },
  };
}

module.exports = { policy, cutoffs, summaryRows, storeSummaries, captureFromReport, monthlySummary, runRetention, retentionOverview,
  syntheticPositionStore, SummaryError };
