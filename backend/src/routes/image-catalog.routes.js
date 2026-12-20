// IMG-CATALOG-01 / PO Decision 8: Platform administrators maintain provenance and licensing records for
// vehicle imagery. Records only: no asset is fetched or scraped, and the approved budget is PKR 0
// (enforced by the database). Every change is audited with the record before and after.
const express = require("express");
const pool = require("../config/db");
const { requirePlatformAuth } = require("../middleware/platform-auth.middleware");

const CATEGORIES = ["car", "suv", "pickup", "van", "truck", "bus", "motorcycle", "rickshaw", "tractor", "trailer"];
const KINDS = ["category_illustration", "original_illustration", "licensed_photo"];
const SOURCES = ["original_sna", "licensed"];
class CatalogError extends Error { constructor(status, message) { super(message); this.status = status; } }
const fail = (status, message) => { throw new CatalogError(status, message); };

const text = (max, required = false) => value => {
  if (value === undefined || value === null || value === "") { if (required) fail(400, "Complete the required fields."); return null; }
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) fail(400, "Check the field lengths.");
  return value.trim();
};
const choice = list => value => { if (!list.includes(value)) fail(400, "Choose a valid option."); return value; };
const FIELDS = {
  kind: ["kind", choice(KINDS)], category: ["category", choice(CATEGORIES)], make: ["make", text(100)], model: ["model", text(100)],
  title: ["title", text(150, true)], sourceType: ["source_type", choice(SOURCES)], author: ["author", text(150, true)],
  licence: ["licence", text(150, true)],
  licenceUrl: ["licence_url", value => { const url = text(480)(value); if (url && !/^https:\/\/\S{3,}$/.test(url)) fail(400, "Use an https licence link."); return url; }],
  sourceReference: ["source_reference", text(500)], assetReference: ["asset_reference", text(200)],
  acquiredOn: ["acquired_on", value => { if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) fail(400, "Use a valid acquisition date."); return value; }],
  costPkr: ["cost_pkr", value => { if (value !== 0 && value !== "0" && value !== "0.00") fail(400, "The approved imagery budget is PKR 0; paid assets cannot be recorded."); return 0; }],
  active: ["active", value => { if (typeof value !== "boolean") fail(400, "Choose active or inactive."); return value; }],
};
const REQUIRED = ["kind", "category", "title", "sourceType", "author", "licence", "acquiredOn"];
const shape = row => row && ({ id: String(row.id), kind: row.kind, category: row.category, make: row.make, model: row.model, title: row.title,
  sourceType: row.source_type, author: row.author, licence: row.licence, licenceUrl: row.licence_url, sourceReference: row.source_reference,
  assetReference: row.asset_reference, acquiredOn: row.acquired_on, costPkr: Number(row.cost_pkr), active: row.active, updatedAt: row.updated_at });
const select = "SELECT *,acquired_on::text AS acquired_on FROM vehicle_image_catalog";

function parse(body, partial) {
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some(key => !FIELDS[key])) fail(400, "Invalid catalog record.");
  if (!partial && REQUIRED.some(key => body[key] === undefined)) fail(400, "Complete the required fields.");
  return Object.fromEntries(Object.entries(body).map(([key, value]) => [FIELDS[key][0], FIELDS[key][1](value)]));
}
function check(row) {
  if (row.kind === "category_illustration" && (row.make || row.model)) fail(400, "Category illustrations cannot name a make or model.");
  if (row.source_type === "licensed" && !row.source_reference) fail(400, "Licensed material must record where it came from.");
  if (row.kind === "licensed_photo" && row.source_type !== "licensed") fail(400, "A licensed photo must have a licensed source.");
}

async function audit(client, id, action, adminId, before, after) {
  await client.query("INSERT INTO vehicle_image_catalog_audit(entry_id,action,platform_admin_id,before,after) VALUES($1,$2,$3,$4::jsonb,$5::jsonb)",
    [id, action, adminId, before && JSON.stringify(shape(before)), JSON.stringify(shape(after))]);
}

async function transaction(work) {
  const client = await pool.connect();
  try { await client.query("BEGIN"); const result = await work(client); await client.query("COMMIT"); return result; }
  catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (error.code === "23505") throw new CatalogError(409, "An active illustration already exists for this category.");
    if (error.code === "23514") throw new CatalogError(400, "The record does not meet the provenance rules.");
    throw error;
  } finally { client.release(); }
}

const router = express.Router();
router.use(requirePlatformAuth, (req, res, next) => { res.set("Cache-Control", "private, no-store"); next(); });
const handle = fn => async (req, res, next) => {
  try { await fn(req, res); } catch (error) { if (error instanceof CatalogError) return res.status(error.status).json({ message: error.message }); next(error); }
};

router.get("/", handle(async (req, res) => {
  const kind = req.query.kind ? choice(KINDS)(req.query.kind) : null;
  const { rows } = await pool.query(`${select} WHERE ($1::text IS NULL OR kind=$1) ORDER BY kind,category,id LIMIT 500`, [kind]);
  res.json({ data: rows.map(shape), categories: CATEGORIES, budgetPkr: 0 });
}));

router.post("/", handle(async (req, res) => {
  const values = parse(req.body, false);
  check(values);
  const columns = Object.keys(values);
  const row = await transaction(async client => {
    const { rows: [created] } = await client.query(`INSERT INTO vehicle_image_catalog(${columns.join(",")},created_by_platform)
      VALUES(${columns.map((_, index) => `$${index + 1}`).join(",")},$${columns.length + 1}) RETURNING *,acquired_on::text AS acquired_on`,
    [...Object.values(values), req.platformAuth.adminId]);
    await audit(client, created.id, "created", req.platformAuth.adminId, null, created);
    return created;
  });
  res.status(201).json(shape(row));
}));

router.patch("/:id", handle(async (req, res) => {
  if (!/^[1-9]\d{0,18}$/.test(req.params.id)) fail(400, "Invalid catalog record.");
  const values = parse(req.body, true);
  if (!Object.keys(values).length) fail(400, "Nothing to change.");
  const row = await transaction(async client => {
    const { rows: [before] } = await client.query(`${select} WHERE id=$1 FOR UPDATE`, [req.params.id]);
    if (!before) fail(404, "Catalog record not found.");
    check({ ...before, ...values });
    const columns = Object.keys(values);
    const { rows: [after] } = await client.query(`UPDATE vehicle_image_catalog SET ${columns.map((column, index) => `${column}=$${index + 2}`).join(",")},
      updated_at=clock_timestamp() WHERE id=$1 RETURNING *,acquired_on::text AS acquired_on`, [req.params.id, ...Object.values(values)]);
    const action = values.active === false && before.active ? "deactivated" : values.active === true && !before.active ? "reactivated" : "updated";
    await audit(client, after.id, action, req.platformAuth.adminId, before, after);
    return after;
  });
  res.json(shape(row));
}));

module.exports = router;
