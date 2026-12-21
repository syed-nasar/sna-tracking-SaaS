// Current and completed GPS installation windows of one vehicle (UVW-09), shared by the customer workspace and the
// Platform and Reseller operator workspace (WC-03). The caller has already scoped `tenantId`.
const pool = require("../config/db");

async function installationHistory(tenantId, vehicleId) {
  const result = await pool.query(
    `WITH vehicle AS (SELECT id,tenant_id,traccar_device_id,gps_installed_at,archived_at,name FROM vehicles WHERE id=$1 AND tenant_id=$2)
     SELECT vehicle.id,vehicle.name,vehicle.archived_at AS "archivedAt",COALESCE(
       (SELECT json_agg(history ORDER BY "installedAt" DESC) FROM (
         SELECT d.unique_identifier AS identifier,v.gps_installed_at AS "installedAt",NULL::timestamptz AS "endedAt",
           'current' AS status,NULL::text AS reason
         FROM vehicle v JOIN gps_devices d ON (d.traccar_device_id,d.tenant_id)=(v.traccar_device_id,v.tenant_id)
         WHERE d.lifecycle_status='installed' AND v.gps_installed_at IS NOT NULL
         UNION ALL
         SELECT COALESCE(h.device_identifier,d.unique_identifier),h.started_at,h.ended_at,'completed',h.completion_reason
         FROM vehicle_completed_installations h JOIN vehicle v ON (v.id,v.tenant_id)=(h.vehicle_id,h.tenant_id)
         LEFT JOIN gps_devices d ON (d.id,d.traccar_device_id)=(h.inventory_id,h.device_id)
         ORDER BY "installedAt" DESC LIMIT 100
        ) history),'[]') AS installations
     FROM vehicle`, [vehicleId, tenantId]);
  return result.rows[0] ?? null;
}

module.exports = { installationHistory };
