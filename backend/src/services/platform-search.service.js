const { fail, transaction } = require("./gps-inventory.service");

// SQL structure comes exclusively from these fixed projections. Search phrases are bound values.
const categories = [
  ["customer", "tenants", "name", "slug", ["name", "slug", "id::text"]],
  ["vehicle", "vehicles", "name", "registration_number", ["name", "registration_number", "make", "model"]],
  ["gps", "gps_devices", "COALESCE(device_name, 'GPS Device ' || id)", "unique_identifier",
    ["device_name", "btrim(unique_identifier)"]],
  ["reseller", "resellers", "display_name", "slug", ["display_name", "legal_name", "slug"]],
  ["sim", "sim_cards", "label", "'••••' || right(iccid,4)", ["label", "iccid"], ["imsi", "msisdn"]],
];

const statement = categories.map(([kind, table, title, detail, fields, exactFields = []]) => {
  const exact = [...fields, ...exactFields].map(field => `${field === "iccid" || exactFields.includes(field) ? field : `lower(${field})`} = $1`).join(" OR ");
  const partial = fields.map(field => `strpos(lower(${field}), $1) > 0`).join(" OR ");
  return `(SELECT '${kind}' AS kind,id::text AS id,${title} AS title,${detail} AS detail,
    CASE WHEN ${exact} THEN 0 ELSE 1 END AS rank
    FROM ${table} WHERE ${exact} OR ${partial}
    ORDER BY rank,lower(${title}),${table}.id LIMIT 5)`;
}).join(" UNION ALL ");

async function search(query) {
  if (typeof query !== "string" || query.length > 120 || /[\u0000-\u001f\u007f]/.test(query) || query.trim().length < 2) {
    fail(400, "Enter a search term between 2 and 120 characters.");
  }
  return transaction(async client => {
    await client.query("SET LOCAL statement_timeout = '1500ms'");
    const { rows } = await client.query(`SELECT kind,id,title,detail FROM (${statement}) matches
      ORDER BY kind,rank,lower(title),id::bigint`, [query.trim().toLowerCase()]);
    return rows;
  });
}

module.exports = { search };
