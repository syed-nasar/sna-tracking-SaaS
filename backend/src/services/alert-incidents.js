// FLT-13/26/28 active incident lifecycle.
// Recorded alert events (alert_events) and their notification cooldowns stay as they are.
// An incident represents a current condition on one vehicle installation for one rule.
// Opening requires trustworthy evidence: overspeed and geofence presence need a fresh fix;
// offline needs a confirmed outage. Only later corresponding evidence clears a condition.

// Same freshness definition as Live Tracking (frontend/src/pages/live-tracking-data.js FRESH_FIX).
const FRESH_FIX_MS = 120000;
const SEVERITY_RANK = { critical: 3, warning: 2, info: 1 };
const POSITION_TYPES = new Set(["overspeed", "entry", "exit"]);
const RESOLUTIONS = ["cleared", "installation_changed", "rule_changed"];

// A fix is fresh when the provider received it within the freshness window. Buffered uploads
// remain recorded alerts but cannot confirm a current condition.
const freshFix = data => Number.isFinite(data?.fix) && Number.isFinite(data?.received) &&
  data.received - data.fix <= FRESH_FIX_MS;

const toMs = value => value instanceof Date ? value.getTime() : Date.parse(value);

async function audit(db, rows, action, evidenceAt, actorId = null) {
  for (const row of rows) {
    await db.query(`INSERT INTO alert_incident_audit(tenant_id,incident_id,action,actor_id,evidence_at,resolution)
      VALUES($1,$2,$3,$4,$5,$6)`, [row.tenant_id, row.id, action, actorId, evidenceAt ?? null, row.resolution ?? null]);
  }
}

// Opens the condition or, when it is already open, records newer confirming evidence.
async function open(db, vehicle, rule, key, at, detail) {
  const { rows } = await db.query(`INSERT INTO alert_incidents(tenant_id,vehicle_id,installed_at,rule_id,condition_key,
      type,severity,detail,opened_at,evidence_at)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$9)
    ON CONFLICT (vehicle_id,installed_at,rule_id,condition_key) WHERE status<>'resolved'
    DO UPDATE SET evidence_at=GREATEST(alert_incidents.evidence_at,excluded.evidence_at)
    RETURNING id,tenant_id,(xmax=0) AS inserted`,
  [vehicle.tenant_id, vehicle.id, vehicle.gps_installed_at, rule.id, key, rule.type, rule.severity, detail.slice(0, 200), at]);
  await audit(db, rows.filter(row => row.inserted), "opened", at);
  return rows[0]?.inserted === true;
}

// Records newer confirming evidence for a condition that is already open; never opens one.
async function refresh(db, vehicle, { ruleId, key }, at) {
  await db.query(`UPDATE alert_incidents SET evidence_at=$5 WHERE vehicle_id=$1 AND installed_at=$2 AND rule_id=$3
    AND condition_key=$4 AND status<>'resolved' AND evidence_at<$5`, [vehicle.id, vehicle.gps_installed_at, ruleId, key, at]);
}

// Clears open conditions on this installation. Evidence must be later than the latest
// confirming evidence, so a reordered or stale clearing observation cannot close an incident.
async function resolve(db, vehicle, { ruleId, key, types }, at) {
  const params = [vehicle.id, vehicle.gps_installed_at, at];
  const clauses = [];
  const add = (sql, value) => { params.push(value); clauses.push(sql.replace("?", `$${params.length}`)); };
  if (ruleId != null) add("rule_id=?", ruleId);
  if (key != null) add("condition_key=?", key);
  if (types) add("type=ANY(?::text[])", types);
  const { rows } = await db.query(`UPDATE alert_incidents SET status='resolved',resolved_at=$3,resolution='cleared',
      revision=revision+1
    WHERE vehicle_id=$1 AND installed_at=$2 AND status<>'resolved' AND evidence_at<$3
      ${clauses.map(clause => "AND " + clause).join(" ")}
    RETURNING id,tenant_id,resolution`, params);
  await audit(db, rows, "resolved", at);
  return rows.length;
}

// Closes conditions whose installation ended or whose rule was disabled, deleted, edited or
// no longer applies to the vehicle. Their current state can no longer be established.
async function retire(db, vehicle, at) {
  const { rows } = await db.query(`UPDATE alert_incidents i SET status='resolved',
      resolved_at=GREATEST(i.evidence_at,$3),
      resolution=CASE WHEN i.installed_at<>$2 THEN 'installation_changed' ELSE 'rule_changed' END,
      revision=i.revision+1
    WHERE i.vehicle_id=$1 AND i.status<>'resolved' AND (i.installed_at<>$2 OR NOT EXISTS (
      SELECT 1 FROM alert_rules r WHERE r.id=i.rule_id AND r.tenant_id=i.tenant_id AND r.enabled
        AND r.updated_at<=i.opened_at AND (r.vehicle_id IS NULL OR r.vehicle_id=i.vehicle_id)
        AND (r.group_id IS NULL OR r.group_id=$4::bigint)))
    RETURNING i.id,i.tenant_id,i.resolution`, [vehicle.id, vehicle.gps_installed_at, at, vehicle.group_id ?? null]);
  await audit(db, rows, "resolved", at);
  return rows.length;
}

// D-04: an overspeed rule superseded for this vehicle no longer applies to it, so its open incident closes
// as rule_changed (like a rule that stopped applying). The rule itself is unchanged.
async function supersede(db, vehicle, ruleIds, at) {
  if (!ruleIds.length) return 0;
  const { rows } = await db.query(`UPDATE alert_incidents SET status='resolved',resolved_at=GREATEST(evidence_at,$3),
      resolution='rule_changed',revision=revision+1
    WHERE vehicle_id=$1 AND status<>'resolved' AND type='overspeed' AND rule_id=ANY($2::bigint[])
    RETURNING id,tenant_id,resolution`, [vehicle.id, ruleIds, at]);
  await audit(db, rows, "resolved", at);
  return rows.length;
}

// How long position evidence keeps confirming a condition. Without verified cadence evidence
// this is the Live Tracking freshness window. A tracker with recorded, audited cadence evidence
// effective at the time of the evidence is expected to report again within its verified maximum
// interval, plus the same transport allowance, so slower verified cadences are not shown as stale
// between ordinary reports. Unverified or later-effective cadence never extends the window.
function evidenceWindowMs(row, freshness) {
  const seconds = Number(row.cadence_seconds);
  const effective = toMs(row.cadence_effective_from);
  if (!(Number.isSafeInteger(seconds) && seconds > 0 && Number.isFinite(effective) && effective <= freshness)) return FRESH_FIX_MS;
  return Math.max(FRESH_FIX_MS, seconds * 1000 + FRESH_FIX_MS);
}

// Read model: whether an open incident's condition is currently confirmed.
function currentCondition(row, now, workerSuccessAt) {
  if (!row.installation_current) return { condition: "uncertain", reason: "installation_changed" };
  if (!row.rule_current) return { condition: "uncertain", reason: "rule_changed" };
  if (POSITION_TYPES.has(row.type)) {
    const freshness = toMs(row.freshness_at);
    if (!(Number.isFinite(freshness) && now - freshness <= evidenceWindowMs(row, freshness))) return { condition: "uncertain", reason: "stale_evidence" };
  } else if (!(Number.isFinite(toMs(workerSuccessAt)) && now - toMs(workerSuccessAt) <= FRESH_FIX_MS)) {
    return { condition: "uncertain", reason: "monitoring_unavailable" };
  }
  return { condition: "confirmed", reason: null };
}

// Confirmed incidents first, then configured severity, then the longest-running, then id.
function compareIncidents(a, b) {
  return Number(b.condition === "confirmed") - Number(a.condition === "confirmed") ||
    SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] ||
    toMs(a.openedAt) - toMs(b.openedAt) || Number(BigInt(a.id) - BigInt(b.id));
}

// Per-vehicle summary of confirmed open incidents, used for needs-attention ordering.
function attention(incidents) {
  const vehicles = new Map();
  for (const incident of [...incidents].sort(compareIncidents)) {
    if (incident.condition !== "confirmed") continue;
    const current = vehicles.get(incident.vehicleId);
    if (current) { current.count++; if (!current.types.includes(incident.type)) current.types.push(incident.type); continue; }
    vehicles.set(incident.vehicleId, { vehicleId: incident.vehicleId, severity: incident.severity,
      openedAt: incident.openedAt, count: 1, types: [incident.type] });
  }
  return [...vehicles.values()];
}

module.exports = { FRESH_FIX_MS, SEVERITY_RANK, RESOLUTIONS, freshFix, open, refresh, resolve, retire, supersede,
  evidenceWindowMs, currentCondition, compareIncidents, attention };
