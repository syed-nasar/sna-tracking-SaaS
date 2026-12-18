const pool = require("../config/db");
const { transaction } = require("./gps-inventory.service");

// Approved FLT-05 rule: manual Unclassified, Business and Personal labels on verified trips.
// Classification is metadata. It never alters GPS evidence, trip boundaries or installations.
const CATEGORIES = ["unclassified", "business", "personal"];
const TRIP_ID = /^[a-f0-9]{64}$/;

class ClassificationError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new ClassificationError(status, message); };

function parseClassification(body) {
  const { category, reason = "", notes = "", revision } = body ?? {};
  if (!CATEGORIES.includes(category) || typeof reason !== "string" || typeof notes !== "string" ||
      reason.length > 200 || notes.length > 500 || (reason + notes).includes("\0") ||
      !Number.isInteger(revision) || revision < 0 || revision >= 2147483647) {
    fail(400, "Choose Unclassified, Business or Personal, with up to 200 characters of reason and 500 characters of notes.");
  }
  return { category, reason: reason.trim(), notes: notes.trim(), revision };
}

// Attach stored classifications to verified trips. A stored row only applies to the same
// tenant-scoped vehicle encoded in the verified trip identity.
function merge(trips, rows) {
  const byId = new Map(rows.map(row => [row.tripId, row]));
  return trips.map(trip => {
    const row = byId.get(trip.id);
    const match = row && row.vehicleId === String(trip.vehicleId);
    return {
      ...trip,
      category: match ? row.category : "unclassified",
      categoryReason: match ? row.reason : "",
      categoryNotes: match ? row.notes : "",
      categoryRevision: match ? row.revision : 0,
      categoryUpdatedAt: match ? row.updatedAt : null,
    };
  });
}

function summarize(trips) {
  return CATEGORIES.map(category => {
    const rows = trips.filter(trip => trip.category === category);
    const known = rows.filter(trip => trip.distance != null);
    return {
      category,
      trips: rows.length,
      distance: known.length ? known.reduce((total, trip) => total + trip.distance, 0) : null,
      duration: rows.reduce((total, trip) => total + trip.duration, 0),
      partialDistance: rows.some(trip => trip.distance == null || trip.gaps > 0),
    };
  });
}

// Apply classifications before category filtering, summaries, pagination and exports.
async function apply(auth, dataset, filters, type) {
  const filter = filters.category ?? "all";
  if (type === "stops" && filter !== "all") fail(400, "Trip categories do not apply to stops.");
  const ids = dataset.trips.map(trip => trip.id);
  const vehicleIds = dataset.vehicles.map(vehicle => vehicle.id);
  let rows = [], unmatched = 0;
  if (ids.length) {
    ({ rows } = await pool.query(`SELECT trip_id AS "tripId",vehicle_id::text AS "vehicleId",category,reason,notes,
      revision,updated_at AS "updatedAt" FROM trip_classifications WHERE tenant_id=$1 AND trip_id=ANY($2::text[])`,
    [auth.tenantId, ids]));
  }
  if (vehicleIds.length) {
    // Disclose classified trips in this period that no longer match a verified provider trip.
    const { rows: [count] } = await pool.query(`SELECT count(*)::integer AS n FROM trip_classifications
      WHERE tenant_id=$1 AND vehicle_id=ANY($2::bigint[]) AND trip_start>=$3::timestamptz AND trip_end<$4::timestamptz
        AND category<>'unclassified' AND NOT (trip_id=ANY($5::text[]))`,
    [auth.tenantId, vehicleIds, new Date(filters.from).toISOString(), new Date(filters.to).toISOString(), ids]);
    unmatched = count.n;
  }
  const merged = merge(dataset.trips, rows);
  return {
    ...dataset,
    trips: filter === "all" ? merged : merged.filter(trip => trip.category === filter),
    classification: { filter, summary: summarize(merged), unmatched },
  };
}

const same = (a, b) => a.category === b.category && a.reason === b.reason && a.notes === b.notes;

// The caller must pass a trip re-verified from the authorized provider dataset.
async function save(auth, trip, input) {
  return transaction(async db => {
    const { rows: [vehicle] } = await db.query("SELECT 1 FROM vehicles WHERE id=$1 AND tenant_id=$2 FOR SHARE",
      [trip.vehicleId, auth.tenantId]);
    if (!vehicle) fail(404, "Vehicle not found.");
    const { rows: [previous] } = await db.query(`SELECT category,reason,notes,revision,updated_at AS "updatedAt"
      FROM trip_classifications WHERE tenant_id=$1 AND trip_id=$2 AND vehicle_id=$3 FOR UPDATE`,
    [auth.tenantId, trip.id, trip.vehicleId]);
    if ((previous?.revision ?? 0) !== input.revision) fail(409, "This trip classification changed. Reload before saving.");
    const unchanged = previous ? same(previous, input) : same({ category: "unclassified", reason: "", notes: "" }, input);
    if (unchanged) {
      return { category: input.category, reason: input.reason, notes: input.notes,
        revision: previous?.revision ?? 0, updatedAt: previous?.updatedAt ?? null, changed: false };
    }
    const values = [auth.tenantId, trip.id, input.category, input.reason, input.notes, auth.userId];
    const { rows: [saved] } = previous
      ? await db.query(`UPDATE trip_classifications SET category=$3,reason=$4,notes=$5,updated_by=$6,
          revision=revision+1,updated_at=clock_timestamp() WHERE tenant_id=$1 AND trip_id=$2
          RETURNING revision,updated_at AS "updatedAt"`, values)
      : await db.query(`INSERT INTO trip_classifications(tenant_id,trip_id,category,reason,notes,updated_by,vehicle_id,trip_start,trip_end)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING RETURNING revision,updated_at AS "updatedAt"`,
        [...values, trip.vehicleId, trip.start, trip.end]);
    if (!saved) fail(409, "This trip classification changed. Reload before saving.");
    await db.query(`INSERT INTO trip_classification_audit(tenant_id,trip_id,revision,actor_id,category,reason,notes,previous)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8)`, [auth.tenantId, trip.id, saved.revision, auth.userId, input.category,
      input.reason, input.notes, previous ? { category: previous.category, reason: previous.reason, notes: previous.notes } : null]);
    return { category: input.category, reason: input.reason, notes: input.notes, ...saved, changed: true };
  });
}

async function history(auth, tripId) {
  if (!TRIP_ID.test(tripId)) fail(404, "Trip not found.");
  const { rows } = await pool.query(`SELECT a.revision,a.actor_id::text AS "actorId",u.full_name AS actor,
      a.recorded_at AS "recordedAt",a.category,a.reason,a.notes,a.previous
    FROM trip_classification_audit a LEFT JOIN users u ON u.id=a.actor_id AND u.tenant_id=a.tenant_id
    WHERE a.tenant_id=$1 AND a.trip_id=$2 ORDER BY a.revision DESC LIMIT 100`, [auth.tenantId, tripId]);
  return { rows };
}

module.exports = {
  CATEGORIES, TRIP_ID, ClassificationError, parseClassification, merge, summarize, apply, save, history,
};
