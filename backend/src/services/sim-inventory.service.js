const pool = require("../config/db");
const { fail, transaction } = require("./gps-inventory.service");
const v = require("./connectivity-validation");

const lifecycles = ["available", "reserved", "active", "suspended", "faulty", "retired"];
const transitions = {
  available: ["reserved", "active", "faulty", "retired"],
  reserved: ["available", "active", "suspended", "faulty", "retired"],
  active: ["reserved", "suspended", "faulty", "retired"],
  suspended: ["reserved", "active", "faulty", "retired"],
  faulty: ["available", "reserved", "active", "retired"],
  retired: [],
};
const simFields = {
  operatorId: ["operator_id", v.optionalId], label: ["label", v.text(150, true)],
  iccid: ["iccid", v.pattern(/^\d{18,22}$/, (value) => value.replace(/[\s-]/g, ""))],
  imsi: ["imsi", v.pattern(/^\d{5,15}$/)],
  msisdn: ["msisdn", v.pattern(/^\+?\d{5,15}$/, (value) => value.replace(/[\s-]/g, ""))],
  formFactor: ["form_factor", v.choice(["physical", "esim"], true)],
  purchasedAt: ["purchased_at", v.date], activatedAt: ["activated_at", v.date],
  supplierReference: ["supplier_reference", v.text(150)], purchaseCost: ["purchase_cost", v.money],
  currency: ["currency", v.pattern(/^[A-Z]{3}$/, (s) => s.toUpperCase())], notes: ["notes", v.text(2000)],
};
// WC-D01: SIM days follow the Asia/Karachi calendar. Period boundaries entered as dates are stored at
// 00:00 UTC (05:00 PKT the same day), so their Karachi calendar date is unchanged.
const today = "(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Karachi')::date";
const effectiveEnd = "COALESCE(p.superseded_at, p.expires_at)";
const daysLeft = `((${effectiveEnd} AT TIME ZONE 'Asia/Karachi')::date - ${today})`;
const masked = (sql) => `CASE WHEN ${sql} IS NOT NULL THEN '••••' || right(${sql}, 4) END`;
const currentPlan = `LEFT JOIN LATERAL (
    SELECT * FROM sim_plan_periods
    WHERE sim_id = s.id AND starts_at <= CURRENT_TIMESTAMP ORDER BY starts_at DESC LIMIT 1
  ) p ON TRUE`;
const latestPlan = `LEFT JOIN LATERAL (
    SELECT id FROM sim_plan_periods WHERE sim_id = s.id ORDER BY starts_at DESC LIMIT 1
  ) planned ON TRUE`;
const inventoryFrom = `FROM sim_cards s
  LEFT JOIN mobile_operators o ON o.id = s.operator_id
  LEFT JOIN sim_device_assignments a ON a.sim_id = s.id AND a.ended_at IS NULL
  LEFT JOIN gps_devices d ON d.id = a.device_id
  ${currentPlan} ${latestPlan}`;
const inventoryFields = `s.id, s.label, s.lifecycle, s.operator_id AS "operatorId", o.name AS "operatorName",
  ${masked("s.iccid")} AS "maskedIccid", ${masked("s.imsi")} AS "maskedImsi", ${masked("s.msisdn")} AS "maskedMsisdn",
  s.form_factor AS "formFactor", s.customer_label AS "customerLabel", s.customer_notes AS "customerNotes",
  (s.purchased_at AT TIME ZONE 'Asia/Karachi')::date::text AS "purchasedAt",
  (s.activated_at AT TIME ZONE 'Asia/Karachi')::date::text AS "activatedAt",
  s.created_at AS "createdAt", s.updated_at AS "updatedAt",
  a.id AS "assignmentId", a.device_id AS "deviceId", COALESCE(d.device_name, d.unique_identifier) AS "deviceName",
  planned.id AS "latestPeriodId", p.terms->>'name' AS "planName", p.starts_at AS "planStartsAt",
  ${effectiveEnd} AS "expiresAt", ${daysLeft} AS "daysRemaining"`;

async function audit(client, simId, adminId, action, details, reason = null) {
  await client.query(
    `INSERT INTO sim_audit_events (sim_id, platform_admin_id, action, details, reason)
     VALUES ($1,$2,$3,$4,$5)`, [simId, adminId, action, details, reason]
  );
}

async function lockedSim(client, id) {
  const { rows: [sim] } = await client.query(
    "SELECT id, operator_id, lifecycle, purchase_cost, currency FROM sim_cards WHERE id = $1 FOR UPDATE", [id]
  );
  if (!sim) fail(404, "SIM not found.");
  return sim;
}

async function getSim(id, client = pool) {
  const { rows: [sim] } = await client.query(
    `SELECT ${inventoryFields}, s.purchase_cost AS "purchaseCost", s.currency,
         s.supplier_reference AS "supplierReference", s.notes
     ${inventoryFrom} WHERE s.id = $1`, [id]
  );
  if (!sim) fail(404, "SIM not found.");
  return sim;
}

async function listSims(query) {
  const paging = v.queryPage(query, ["q", "lifecycle", "operatorId", "assignment", "expiry", "sort"]);
  const search = (v.text(150)(query.q) || "").toLowerCase();
  const identifierSearch = search.replace(/[\s-]/g, "");
  const lifecycle = v.choice(lifecycles, true)(query.lifecycle);
  const operator = v.optionalId(query.operatorId);
  const assignment = v.choice(["assigned", "unassigned"], true)(query.assignment);
  const expiry = v.choice(["expiring", "expired"], true)(query.expiry);
  const sort = v.choice(["newest", "label", "expiry"])(query.sort ?? "newest");
  const ordering = { newest: "s.id DESC", label: "lower(s.label), s.id", expiry: `${effectiveEnd} NULLS LAST, s.id` };
  const { rows } = await pool.query(
    `SELECT ${inventoryFields} ${inventoryFrom} CROSS JOIN sim_connectivity_settings settings
     WHERE ($1::text = '' OR strpos(lower(concat_ws(' ', s.label, o.name)), $1) > 0
          OR ($2::text <> '' AND strpos(COALESCE(s.iccid,''), $2) > 0))
       AND ($3::text IS NULL OR s.lifecycle = $3)
       AND ($4::bigint IS NULL OR s.operator_id = $4)
       AND ($5::text IS NULL OR (a.id IS NOT NULL) = ($5 = 'assigned'))
       AND ($6::text IS NULL OR (s.lifecycle <> 'retired' AND
         CASE WHEN $6 = 'expired' THEN ${daysLeft} <= 0 ELSE ${daysLeft} BETWEEN 1 AND settings.warning_days END))
     ORDER BY ${ordering[sort]} LIMIT $7 OFFSET $8`,
    [search, /^\d+$/.test(identifierSearch) ? identifierSearch : "", lifecycle, operator, assignment, expiry, paging.limit + 1, paging.offset]
  );
  return v.page(rows, paging);
}

async function saveSim(id, body, adminId) {
  const values = v.fields(body, Object.fromEntries(Object.entries(simFields).map(([key, [, validate]]) => [key, validate])),
    id ? [] : ["label"]);
  return transaction(async (client) => {
    const current = id ? await lockedSim(client, id) : null;
    if (values.operatorId && values.operatorId !== current?.operator_id) {
      const { rows: [operator] } = await client.query("SELECT is_active FROM mobile_operators WHERE id = $1 FOR SHARE", [values.operatorId]);
      if (!operator?.is_active) fail(409, "Select an active operator.");
    }
    if (id && Object.hasOwn(values, "operatorId") && current.operator_id !== values.operatorId) {
      const periods = await client.query("SELECT 1 FROM sim_plan_periods WHERE sim_id = $1 LIMIT 1", [id]);
      if (periods.rowCount) fail(409, "The SIM already has plan history and keeps its operator.");
    }
    if ((Object.hasOwn(values, "purchaseCost") ? values.purchaseCost : current?.purchase_cost) != null &&
        !(Object.hasOwn(values, "currency") ? values.currency : current?.currency)) fail(400, "Purchase cost requires a currency.");
    const entries = Object.entries(values).map(([key, value]) => [simFields[key][0], value, ["purchasedAt", "activatedAt"].includes(key)]);
    const placeholder = (index, date) => date ? `($${index}::date::timestamp AT TIME ZONE 'UTC')` : `$${index}`;
    const query = id
      ? `UPDATE sim_cards SET ${entries.map(([column, , date], i) => `${column} = ${placeholder(i + 1, date)}`).join(", ")},
         updated_at = NOW() WHERE id = $${entries.length + 1}`
      : `INSERT INTO sim_cards (${entries.map(([column]) => column).join(", ")})
         VALUES (${entries.map(([, , date], i) => placeholder(i + 1, date)).join(", ")})`;
    const { rows: [sim] } = await client.query(`${query} RETURNING id`, [...entries.map(([, value]) => value), ...(id ? [id] : [])]);
    await audit(client, sim.id, adminId, id ? "updated" : "created", {
      fields: Object.keys(values),
      ...(Object.hasOwn(values, "operatorId") && { fromOperatorId: current?.operator_id, toOperatorId: values.operatorId }),
    });
    return getSim(sim.id, client);
  });
}

async function setLifecycle(id, body, adminId) {
  const { lifecycle, reason } = v.fields(body, {
    lifecycle: v.choice(lifecycles), reason: v.reason,
  }, ["lifecycle", "reason"]);
  return transaction(async (client) => {
    const sim = await lockedSim(client, id);
    if (sim.lifecycle === lifecycle) return getSim(id, client);
    if (!transitions[sim.lifecycle].includes(lifecycle)) fail(409, "This lifecycle transition is not permitted.");
    if (lifecycle === "retired" || lifecycle === "available") {
      const current = await client.query("SELECT 1 FROM sim_device_assignments WHERE sim_id=$1 AND ended_at IS NULL", [id]);
      if (current.rowCount) fail(409, "Remove the current GPS assignment first.");
    }
    await client.query("UPDATE sim_cards SET lifecycle=$2, updated_at=NOW() WHERE id=$1", [id, lifecycle]);
    await audit(client, id, adminId, "lifecycle_changed", { previous: sim.lifecycle, next: lifecycle }, reason);
    return getSim(id, client);
  });
}

async function summary(client = pool) {
  const { rows: [counts] } = await client.query(
    `SELECT settings.warning_days AS "warningDays",
       count(s.id) FILTER (WHERE lifecycle='active')::int AS active,
       count(s.id) FILTER (WHERE lifecycle='suspended')::int AS suspended,
       count(s.id) FILTER (WHERE lifecycle='faulty')::int AS faulty,
       count(s.id) FILTER (WHERE lifecycle <> 'retired' AND ${daysLeft} <= 0)::int AS expired,
       count(s.id) FILTER (WHERE lifecycle <> 'retired' AND ${daysLeft} BETWEEN 1 AND settings.warning_days)::int AS "expiringSoon"
     FROM sim_connectivity_settings settings LEFT JOIN sim_cards s ON TRUE ${currentPlan}
     GROUP BY settings.warning_days`
  );
  return counts;
}

async function setWarningDays(body, adminId) {
  const { warningDays } = v.fields(body, { warningDays: v.integer(1, 365) }, ["warningDays"]);
  return transaction(async (client) => {
    const { rows: [previous] } = await client.query("SELECT warning_days FROM sim_connectivity_settings FOR UPDATE");
    await client.query("UPDATE sim_connectivity_settings SET warning_days = $1", [warningDays]);
    await client.query(`INSERT INTO platform_audit_logs (platform_admin_id, action, resource_type, details)
      VALUES ($1,'updated','connectivity_settings',$2)`, [adminId, { fromWarningDays: previous.warning_days, toWarningDays: warningDays }]);
    return summary(client);
  });
}

async function tenantConnectivity(tenantId, deviceId = null) {
  const { rows } = await pool.query(
    `SELECT d.id AS "deviceId", s.id AS "simId", s.customer_label AS "customerLabel", s.customer_notes AS "customerNotes", s.lifecycle, o.name AS "operatorName",
       ${masked("s.iccid")} AS "maskedSimReference",
       CASE WHEN cp.customer_visible AND p.terms->>'customerVisible' = 'true' THEN p.terms->>'name' END AS "planName",
       p.starts_at AS "planStartsAt", ${effectiveEnd} AS "expiresAt", ${daysLeft} AS "daysRemaining",
       CASE WHEN s.id IS NULL THEN 'unavailable' ELSE 'not_integrated' END AS "carrierStatus",
       'not_integrated' AS "usageStatus"
     FROM gps_devices d
     LEFT JOIN sim_device_assignments a ON a.device_id=d.id AND a.ended_at IS NULL
     LEFT JOIN sim_cards s ON s.id=a.sim_id LEFT JOIN mobile_operators o ON o.id=s.operator_id
     ${currentPlan} LEFT JOIN connectivity_plans cp ON cp.id = p.plan_id
     WHERE d.tenant_id=$1 AND ($2::bigint IS NULL OR d.id=$2) ORDER BY d.id`, [tenantId, deviceId]
  );
  if (deviceId && !rows.length) fail(404, "GPS device not found.");
  return deviceId ? rows[0] : rows;
}

// PO Decision 3: scoped SIM access for customers and resellers. A scope is either
// { kind: "tenant", tenantId, userId } (Business administrators and, read-only, managers) or
// { kind: "reseller", resellerId, adminId } (assigned customers and the reseller's own stock).
// Only descriptive customer details can be written; nothing that affects telecom service or billing.
const customerDetailFields = { customerLabel: v.text(150), customerNotes: v.text(1000) };
function scopeFilter(scope, first) {
  return scope.kind === "tenant"
    ? { sql: `d.tenant_id = $${first}`, params: [scope.tenantId] }
    : { sql: `(d.reseller_id = $${first} OR d.tenant_id IN (SELECT id FROM tenants WHERE reseller_id = $${first}))`, params: [scope.resellerId] };
}
const scopedFields = `s.id AS "simId", s.label AS "simLabel", s.customer_label AS "customerLabel", s.customer_notes AS "customerNotes",
  s.lifecycle, o.name AS "operatorName", ${masked("s.iccid")} AS "maskedSimReference", ${masked("s.msisdn")} AS "maskedMsisdn",
  d.id AS "deviceId", COALESCE(d.device_name, d.unique_identifier) AS "deviceName", t.id AS "tenantId", t.name AS "customerName",
  CASE WHEN cp.customer_visible AND p.terms->>'customerVisible' = 'true' THEN p.terms->>'name' END AS "planName",
  ${effectiveEnd} AS "expiresAt", ${daysLeft} AS "daysRemaining", s.updated_at AS "updatedAt"`;
const scopedFrom = `FROM sim_cards s JOIN sim_device_assignments a ON a.sim_id = s.id AND a.ended_at IS NULL
  JOIN gps_devices d ON d.id = a.device_id LEFT JOIN tenants t ON t.id = d.tenant_id
  LEFT JOIN mobile_operators o ON o.id = s.operator_id ${currentPlan} LEFT JOIN connectivity_plans cp ON cp.id = p.plan_id`;

async function scopedSims(scope, query = {}) {
  const paging = v.queryPage(query, ["q"]);
  const search = (v.text(150)(query.q) || "").toLowerCase();
  const filter = scopeFilter(scope, 1);
  const { rows } = await pool.query(`SELECT ${scopedFields} ${scopedFrom}
    WHERE ${filter.sql} AND ($2 = '' OR strpos(lower(concat_ws(' ', s.label, s.customer_label, o.name, d.device_name, d.unique_identifier, t.name)), $2) > 0)
    ORDER BY t.name NULLS FIRST, s.id LIMIT $3 OFFSET $4`, [...filter.params, search, paging.limit + 1, paging.offset]);
  return v.page(rows, paging);
}

async function scopedSim(scope, simId, client = pool) {
  const filter = scopeFilter(scope, 2);
  const { rows: [sim] } = await client.query(`SELECT ${scopedFields} ${scopedFrom} WHERE s.id = $1 AND ${filter.sql}`, [simId, ...filter.params]);
  // Out-of-scope and missing SIMs are indistinguishable.
  if (!sim) fail(404, "SIM not found.");
  return sim;
}

// existingClient: run inside the caller's transaction (UVW-13 onboarding) instead of a new one.
async function updateCustomerDetails(scope, simId, body, existingClient = null) {
  const values = v.fields(body, customerDetailFields);
  if (!Object.keys(values).length) fail(400, "Change the SIM label or notes.");
  const run = existingClient ? (operation) => operation(existingClient) : transaction;
  return run(async (client) => {
    await scopedSim(scope, simId, client);
    await client.query("SELECT 1 FROM sim_cards WHERE id = $1 FOR UPDATE", [simId]);
    const sets = Object.keys(values).map((key, i) => `${key === "customerLabel" ? "customer_label" : "customer_notes"} = $${i + 2}`);
    await client.query(`UPDATE sim_cards SET ${sets.join(", ")}, updated_at = NOW() WHERE id = $1`, [simId, ...Object.values(values).map(value => value || null)]);
    await client.query(`INSERT INTO sim_audit_events (sim_id, tenant_user_id, reseller_admin_id, action, details)
      VALUES ($1, $2, $3, 'customer_details_updated', $4)`,
    [simId, scope.kind === "tenant" ? scope.userId : null, scope.kind === "reseller" ? scope.adminId : null, { fields: Object.keys(values) }]);
    return scopedSim(scope, simId, client);
  });
}

// UVW-14: the SIM of the tracker currently installed on one of the tenant's own active vehicles.
async function vehicleConnectivity(tenantId, vehicleId) {
  const { rows: [vehicle] } = await pool.query(
    `SELECT v.id, d.id AS device_id, COALESCE(d.device_name, d.unique_identifier) AS device_name
     FROM vehicles v LEFT JOIN gps_devices d
       ON v.gps_installed_at IS NOT NULL AND d.tenant_id = v.tenant_id AND d.traccar_device_id = v.traccar_device_id
     WHERE v.id = $1 AND v.tenant_id = $2 AND v.archived_at IS NULL`, [vehicleId, tenantId]);
  if (!vehicle) fail(404, "Vehicle not found.");
  if (!vehicle.device_id) return { vehicleId: String(vehicle.id), device: null, sim: null };
  const sim = await tenantConnectivity(tenantId, vehicle.device_id);
  return { vehicleId: String(vehicle.id), device: { id: String(vehicle.device_id), name: vehicle.device_name }, sim };
}

module.exports = { audit, lockedSim, getSim, listSims, saveSim, setLifecycle, summary, setWarningDays, tenantConnectivity, vehicleConnectivity,
  scopedSims, scopedSim, updateCustomerDetails };
