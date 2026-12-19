require("dotenv").config({ quiet: true });
const pool = require("../config/db");

const schemaCheck = `
  WITH required_columns(table_name, column_name) AS (
    VALUES ('vehicles','archived_at'),
           ('vehicle_completed_installations','device_identifier'),
           ('vehicle_completed_installations','completion_reason'),
           ('gps_devices','customer_managed'),
           ('gps_provisioning_attempts','customer_nonce'),
           ('gps_provisioning_attempts','correction_started_at'),
           ('fuel_purchases','revision'),('fuel_purchases','filled_on'),
           ('fuel_purchase_audit','previous'),
           ('trip_classifications','category'),('trip_classifications','revision'),
           ('trip_classification_audit','previous'),
           ('gps_devices','verified_max_report_interval_seconds'),('gps_devices','cadence_effective_from'),
           ('alert_incidents','condition_key'),('alert_incidents','evidence_at'),('alert_incident_audit','action'),
           ('tenants','location_sharing_managers'),('location_shares','token_hash'),('location_share_audit','action'),
           ('users','vehicle_command_permission'),('vehicle_commands','status'),('vehicle_command_events','event'),
           ('gps_device_immobilizer_compatibility','evidence'),('vehicle_map_icons','icon')
  )
  SELECT table_name || '.' || column_name AS missing FROM required_columns r
  WHERE NOT EXISTS (
    SELECT 1 FROM pg_attribute
    WHERE attrelid=to_regclass('public.' || r.table_name)
      AND attname=r.column_name AND attnum>0 AND NOT attisdropped
  )
  UNION ALL
  SELECT name FROM (VALUES ('vehicles_active_registration_idx'),('gps_one_active_correction_idx'),('fuel_purchases_tenant_date_idx'),('fuel_purchases_vehicle_idx'),('trip_classifications_vehicle_idx'),('alert_incidents_open_idx'),('vehicle_commands_in_progress_idx')) required(name)
  WHERE NOT EXISTS (
    SELECT 1 FROM pg_index
    WHERE indexrelid=to_regclass('public.' || required.name) AND indisvalid
  )
  UNION ALL
  SELECT 'record_completed_vehicle_installation trigger' WHERE NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgrelid=to_regclass('public.vehicles')
      AND tgname='record_completed_vehicle_installation' AND tgenabled IN ('O','A')
  )
  ORDER BY 1
`;

async function run() {
  try {
    const { rows } = await pool.query(schemaCheck);
    if (rows.length) {
      console.error("Database schema is missing application prerequisites:");
      for (const { missing } of rows) console.error(`  - ${missing}`);
      console.error("Verify the database target and follow LOCAL_DATABASE_UPGRADE.md for migrations 019 through 027.");
      process.exitCode = 1;
    } else {
      console.log("Application database prerequisites verified.");
    }
  } catch (error) {
    const code = /^[0-9A-Z_]+$/.test(error.code ?? "") ? ` (${error.code})` : "";
    console.error(`Database schema preflight could not connect or query the configured database${code}. Check the local database and configuration.`);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

void run();
