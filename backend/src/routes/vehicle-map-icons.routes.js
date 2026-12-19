// VEH-ICON-01: vehicle category, automatic icon suggestion and authorized manual override.
// The icon artwork itself is original SNA work in the frontend catalog (no third-party assets).
const express = require("express");
const pool = require("../config/db");
const { requireAuth } = require("../middleware/auth.middleware");
const { authorize } = require("../middleware/authorize.middleware");

const ICONS = ["car", "suv", "pickup", "van", "truck", "bus", "motorcycle", "rickshaw", "tractor", "trailer"];
// Keyword suggestions from make and model. A suggestion is labelled as such and never stored.
const KEYWORDS = [
  ["motorcycle", /\b(cd ?70|cg ?125|ybr|gs ?150|motorcycle|motorbike|bike|scooter)\b/],
  ["rickshaw", /\b(rickshaw|qingqi|tuk)\b/],
  ["bus", /\b(coaster|bus|rosa|civilian)\b/],
  ["truck", /\b(truck|lorry|hino|isuzu (?:npr|fvr|frr)|actros|canter|dumper|tanker)\b/],
  ["tractor", /\b(tractor|massey|fiat 480|belarus)\b/],
  ["trailer", /\b(trailer|semi)\b/],
  ["van", /\b(hiace|bolan|every|van|carry|shehzore)\b/],
  ["pickup", /\b(hilux|revo|vigo|d-?max|pick ?up|ravi|navara|ranger|bt-?50)\b/],
  ["suv", /\b(fortuner|land cruiser|prado|sportage|tucson|sorento|h6|jolion|suv|rav4|crv|cr-v|pajero|kicks|haval)\b/],
];
function suggest(make, model) {
  const text = `${make ?? ""} ${model ?? ""}`.toLowerCase();
  return KEYWORDS.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}
const effective = row => row.icon ?? row.category ?? suggest(row.make, row.model) ?? "car";

const router = express.Router();
const auth = [requireAuth, authorize("vehicles:read"), (req, res, next) => { res.set("Cache-Control", "private, no-store"); next(); }];

router.get("/map-icons", ...auth, async (req, res, next) => {
  try {
    const { rows } = await pool.query(`SELECT v.id,v.make,v.model,i.category,i.icon FROM vehicles v
      LEFT JOIN vehicle_map_icons i ON (i.vehicle_id,i.tenant_id)=(v.id,v.tenant_id)
      WHERE v.tenant_id=$1 ORDER BY v.id LIMIT 5001`, [req.auth.tenantId]);
    res.json({ catalog: ICONS, limited: rows.length > 5000, vehicles: rows.slice(0, 5000).map(row => ({
      vehicleId: String(row.id), category: row.category, override: row.icon, suggested: suggest(row.make, row.model), icon: effective(row) })) });
  } catch (error) { next(error); }
});

router.put("/:id/map-icon", ...auth, authorize("vehicles:write"), async (req, res, next) => {
  const body = req.body;
  if (!/^[1-9]\d{0,18}$/.test(req.params.id) || !body || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).some(key => !["category", "icon"].includes(key)) ||
      [body.category, body.icon].some(value => value != null && !ICONS.includes(value))) {
    return res.status(400).json({ message: "Choose a vehicle category and icon from the catalog." });
  }
  try {
    const { rows: [vehicle] } = await pool.query("SELECT id,make,model FROM vehicles WHERE id=$1 AND tenant_id=$2 AND archived_at IS NULL",
      [req.params.id, req.auth.tenantId]);
    if (!vehicle) return res.status(404).json({ message: "Vehicle not found." });
    if (body.category == null && body.icon == null) {
      await pool.query("DELETE FROM vehicle_map_icons WHERE vehicle_id=$1 AND tenant_id=$2", [vehicle.id, req.auth.tenantId]);
    } else {
      await pool.query(`INSERT INTO vehicle_map_icons(vehicle_id,tenant_id,category,icon,updated_by) VALUES($1,$2,$3,$4,$5)
        ON CONFLICT (vehicle_id) DO UPDATE SET category=excluded.category,icon=excluded.icon,updated_by=excluded.updated_by,
          updated_at=clock_timestamp()`, [vehicle.id, req.auth.tenantId, body.category ?? null, body.icon ?? null, req.auth.userId]);
    }
    const row = { ...vehicle, category: body.category ?? null, icon: body.icon ?? null };
    res.json({ vehicleId: String(vehicle.id), category: row.category, override: row.icon, suggested: suggest(vehicle.make, vehicle.model), icon: effective(row) });
  } catch (error) { next(error); }
});

module.exports = { router, suggest, ICONS };
