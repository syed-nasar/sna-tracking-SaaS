
const pool = require("../config/db");

const VEHICLE_FIELDS = `
  id,
  tenant_id,
  traccar_device_id,
  gps_installed_at,
  name,
  registration_number,
  make,
  model,
  status,
  archived_at,
  image_url,
  image_type
`;

async function getVehiclesByTenant(tenantId, includeOperations = false, archived = false) {
  if (includeOperations) {
    const result = await pool.query(
      `SELECT v.*, g.name AS group_name, d.id AS driver_id, d.full_name AS driver_name
       FROM vehicles v
       LEFT JOIN vehicle_groups g ON (g.id, g.tenant_id) = (v.group_id, v.tenant_id)
       LEFT JOIN driver_assignments a ON (a.vehicle_id, a.tenant_id) = (v.id, v.tenant_id)
         AND a.ended_at IS NULL
       LEFT JOIN drivers d ON (d.id, d.tenant_id) = (a.driver_id, a.tenant_id)
       WHERE v.tenant_id = $1 AND (v.archived_at IS NOT NULL)=$2 ORDER BY v.id`,
      [tenantId,archived]
    );
    return result.rows;
  }
  const result = await pool.query(
    `SELECT ${VEHICLE_FIELDS}
     FROM vehicles
     WHERE tenant_id = $1 AND (archived_at IS NOT NULL)=$2
     ORDER BY id`,
    [tenantId,archived]
  );

  return result.rows;
}

async function getVehicleById(tenantId, vehicleId) {
  const result = await pool.query(
    `SELECT ${VEHICLE_FIELDS}
     FROM vehicles
     WHERE tenant_id = $1 AND archived_at IS NULL
       AND id = $2`,
    [tenantId, vehicleId]
  );

  return result.rows[0] || null;
}

async function createVehicle(tenantId, details, client = pool) {
  const result = await client.query(
    `INSERT INTO vehicles (
       tenant_id,
       traccar_device_id,
       name,
       registration_number,
       make,
       model,
       gps_installed_at
     )
     VALUES ($1, $2, $3, $4, $5, $6,
       CASE WHEN $2::bigint IS NULL THEN NULL ELSE clock_timestamp() END)
     RETURNING ${VEHICLE_FIELDS}`,
    [
      tenantId,
      details.traccarDeviceId,
      details.name,
      details.registrationNumber,
      details.make,
      details.model,
    ]
  );

  return result.rows[0];
}

async function updateVehicle(tenantId, vehicleId, details) {
  const result = await pool.query(
    `UPDATE vehicles
     SET
       name = $3,
       registration_number = $4,
       make = $5,
       model = $6,
       status = $7,
       updated_at = NOW()
     WHERE tenant_id = $1 AND archived_at IS NULL
       AND id = $2
     RETURNING ${VEHICLE_FIELDS}`,
    [
      tenantId,
      vehicleId,
      details.name,
      details.registrationNumber,
      details.make,
      details.model,
      details.status,
    ]
  );

  return result.rows[0] || null;
}

async function updateVehicleImage(tenantId,vehicleId,{imageUrl,imageType,previousUrl}) {
  const {rows:[vehicle]}=await pool.query(
    `UPDATE vehicles SET image_url=$3,image_type=$4,updated_at=NOW()
     WHERE tenant_id=$1 AND id=$2 AND archived_at IS NULL AND image_url IS NOT DISTINCT FROM $5
     RETURNING ${VEHICLE_FIELDS}`,[tenantId,vehicleId,imageUrl,imageType,previousUrl]
  );
  return vehicle ?? null;
}

async function imageReferenceExists(imageUrl, otherThanTenant = null) {
  const {rows:[row]}=await pool.query(
    `SELECT EXISTS(SELECT 1 FROM vehicles
      WHERE image_url=$1 AND ($2::bigint IS NULL OR tenant_id<>$2)) AS referenced`,
    [imageUrl,otherThanTenant]
  );
  return row.referenced;
}

module.exports = {
  getVehiclesByTenant,
  getVehicleById,
  createVehicle,
  updateVehicle,
  updateVehicleImage,
  imageReferenceExists,
};
