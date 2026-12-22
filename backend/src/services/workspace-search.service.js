// PO Decision 7 (FLT-11, UX02–UX04, GS05): role-based categorized search for customer and reseller workspaces.
// Each category mirrors the read permission of the page it links to, so search never reveals a record the
// user could not already open. SQL structure comes only from the fixed projections below; the phrase and the
// scope are bound values. Results are capped per category and the statement is time-limited.
const { fail, transaction } = require("./gps-inventory.service");

const masked = column => `CASE WHEN ${column} IS NULL THEN NULL ELSE '••••' || right(${column}, 4) END`;
const match = fields => `(${fields.map(field => `strpos(lower(${field}), $1) > 0`).join(" OR ")})`;
const exact = fields => `(${fields.map(field => `lower(${field}) = $1`).join(" OR ")})`;
// kind, FROM/JOIN clause, scope condition ($2 is always the scope id), title, detail, searchable fields and an
// optional parent id that the client needs to build a link (for example the customer of a subscription), and an
// optional lookup: a value that the destination list page's own filter matches (Step 43.6: GPS and SIM results). A
// lookup is drawn only from a value the same result already shows or the destination page already lists.
const category = ([kind, from, scope, title, detail, fields, parent = "NULL", lookup = "NULL"]) => `(SELECT '${kind}' AS kind, x.id::text AS id,
  ${title} AS title, ${detail} AS detail, ${parent}::text AS parent, ${lookup}::text AS lookup, CASE WHEN ${exact(fields)} THEN 0 ELSE 1 END AS rank
  FROM ${from} WHERE ${scope} AND ${match(fields)}
  ORDER BY rank, lower(${title}), x.id LIMIT 5)`;

const TENANT = {
  vehicle: ["vehicle", "vehicles x", "x.tenant_id = $2 AND x.archived_at IS NULL", "x.name",
    "concat_ws(' · ', x.registration_number, NULLIF(concat_ws(' ', x.make, x.model), ''))",
    ["x.name", "x.registration_number", "x.make", "x.model"]],
  archived: ["archived", "vehicles x", "x.tenant_id = $2 AND x.archived_at IS NOT NULL", "x.name",
    "concat_ws(' · ', x.registration_number, 'Archived')", ["x.name", "x.registration_number", "x.make", "x.model"]],
  subscription: ["subscription", `tracking_subscriptions x JOIN gps_devices d ON d.id = x.device_id
    LEFT JOIN vehicles v ON (v.id, v.tenant_id) = (x.vehicle_id, x.tenant_id)`, "x.tenant_id = $2",
    "COALESCE(v.name, d.device_name, d.unique_identifier)", "concat_ws(' · ', initcap(x.status), d.unique_identifier)",
    ["d.device_name", "btrim(d.unique_identifier)", "v.name"]],
  driver: ["driver", "drivers x", "x.tenant_id = $2", "x.full_name",
    "concat_ws(' · ', x.license_number, CASE WHEN x.is_active THEN NULL ELSE 'Inactive' END)", ["x.full_name", "x.license_number"]],
  group: ["group", "vehicle_groups x", "x.tenant_id = $2", "x.name", "'Vehicle group'", ["x.name"]],
  geofence: ["geofence", "alert_geofences x", "x.tenant_id = $2", "x.name", "'Geofence'", ["x.name"]],
  gps: ["gps", "gps_devices x", "x.tenant_id = $2", "COALESCE(x.device_name, 'GPS Device ' || x.id)", "x.unique_identifier",
    ["x.device_name", "btrim(x.unique_identifier)"]],
  user: ["user", "users x", "x.tenant_id = $2", "x.full_name",
    "concat_ws(' · ', x.email, CASE WHEN x.is_active THEN NULL ELSE 'Inactive' END)", ["x.full_name", "x.email"]],
  sim: ["sim", `sim_cards x JOIN sim_device_assignments a ON a.sim_id = x.id AND a.ended_at IS NULL
    JOIN gps_devices d ON d.id = a.device_id`, "d.tenant_id = $2", "COALESCE(x.customer_label, x.label, 'SIM card')",
    masked("x.iccid"), ["x.label", "x.customer_label"], "d.id"],
};

const RESELLER = {
  customer: ["customer", "tenants x", "x.reseller_id = $2", "x.name",
    "concat_ws(' · ', CASE x.customer_type WHEN 'personal' THEN 'Personal' ELSE 'Business' END, NULLIF(x.status, 'active'))",
    ["x.name", "x.slug"]],
  vehicle: ["vehicle", "vehicles x JOIN tenants t ON t.id = x.tenant_id", "t.reseller_id = $2", "x.name",
    "concat_ws(' · ', x.registration_number, t.name, CASE WHEN x.archived_at IS NOT NULL THEN 'Archived' END)",
    ["x.name", "x.registration_number", "x.make", "x.model"]],
  subscription: ["subscription", `tracking_subscriptions x JOIN tenants t ON t.id = x.tenant_id JOIN gps_devices d ON d.id = x.device_id
    LEFT JOIN vehicles v ON (v.id, v.tenant_id) = (x.vehicle_id, x.tenant_id)`, "t.reseller_id = $2",
    "COALESCE(v.name, d.device_name, d.unique_identifier)", "concat_ws(' · ', initcap(x.status), d.unique_identifier, t.name)",
    ["d.device_name", "btrim(d.unique_identifier)", "v.name"], "t.id"],
  gps: ["gps", "gps_devices x LEFT JOIN tenants t ON t.id = x.tenant_id",
    "(x.reseller_id = $2 OR t.reseller_id = $2)", "COALESCE(x.device_name, 'GPS Device ' || x.id)",
    "concat_ws(' · ', x.unique_identifier, t.name)", ["x.device_name", "btrim(x.unique_identifier)"],
    // Opens GPS Inventory filtered by the identifier. Migration 016's trigger keeps a customer's device on the
    // customer's reseller, so every device in this scope is listed there.
    "NULL", "btrim(x.unique_identifier)"],
  sim: ["sim", `sim_cards x JOIN sim_device_assignments a ON a.sim_id = x.id AND a.ended_at IS NULL
    JOIN gps_devices d ON d.id = a.device_id LEFT JOIN tenants t ON t.id = d.tenant_id`,
    "(d.reseller_id = $2 OR t.reseller_id = $2)", "COALESCE(x.label, x.customer_label, 'SIM card')",
    `concat_ws(' · ', ${masked("x.iccid")}, t.name)`, ["x.label", "x.customer_label"], "NULL", "btrim(d.unique_identifier)"],
};

// Which categories a tenant user may search, matching the pages' own server-side checks.
function tenantKinds({ role, customerType }) {
  const business = customerType === "business";
  const kinds = ["vehicle", "archived", "geofence", "gps"];
  if (business) kinds.push("driver", "group");
  if (business && ["tenant_admin", "manager"].includes(role)) kinds.push("sim");
  if (business && role === "tenant_admin") kinds.push("user");
  if (role === "tenant_admin") kinds.push("subscription"); // billing:read
  return kinds;
}

const statements = new Map();
function statementFor(projections, kinds) {
  const key = `${projections === TENANT ? "tenant" : "reseller"}:${kinds.join(",")}`;
  if (!statements.has(key)) {
    statements.set(key, `SELECT kind, id, title, detail, parent, lookup FROM (${kinds.map(kind => category(projections[kind])).join(" UNION ALL ")}) matches
      ORDER BY kind, rank, lower(title), id::bigint`);
  }
  return statements.get(key);
}

function phrase(query) {
  if (typeof query !== "string" || query.length > 120 || /[\u0000-\u001f\u007f]/.test(query) || query.trim().length < 2) {
    fail(400, "Enter a search term between 2 and 120 characters.");
  }
  return query.trim().toLowerCase();
}

async function run(sql, term, scopeId) {
  return transaction(async client => {
    await client.query("SET LOCAL statement_timeout = '1500ms'");
    const { rows } = await client.query(sql, [term, scopeId]);
    return rows;
  });
}

async function searchTenant(auth, query) {
  const term = phrase(query);
  return run(statementFor(TENANT, tenantKinds(auth)), term, auth.tenantId);
}

async function searchReseller(auth, query) {
  const term = phrase(query);
  return run(statementFor(RESELLER, Object.keys(RESELLER)), term, auth.resellerId);
}

module.exports = { searchTenant, searchReseller, tenantKinds };
