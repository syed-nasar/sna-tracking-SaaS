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
           ('gps_device_immobilizer_compatibility','evidence'),('vehicle_map_icons','icon'),
           ('location_shares','created_by_platform'),('location_shares','trip_ended_at'),('location_share_audit','actor_reseller'),
           ('tenants','provider_vehicle_commands'),('vehicle_commands','requested_by_reseller'),('vehicle_commands','resolution'),
           ('vehicle_command_events','actor_platform'),('vehicle_command_notifications','delivery'),('vehicle_map_icons','updated_by_reseller'),
           ('tracking_subscriptions','status'),('tracking_subscription_events','action'),('billing_device_snapshots','tracking_subscription_id'),('sim_cards','customer_label'),('sim_audit_events','reseller_admin_id'),('gps_provisioning_attempts','reseller_admin_id'),('gps_provisioning_attempts','reseller_actor_version'),('gps_diagnostic_captures','max_records'),('gps_diagnostic_records','payload_hex'),('gps_diagnostic_audit','action'),('vehicle_image_catalog','licence'),('vehicle_image_catalog_audit','after'),('import_batches','fingerprint'),('import_batch_rows','gps_device_id'),
           ('vehicle_history_summaries','report_id'),('vehicle_history_summaries','completeness'),('history_retention_runs','kept_latest'),('tracking_subscriptions','prepaid_until'),('tracking_subscription_transitions','prepaid_reference'),('tracking_subscription_events','prepaid_until'),
           ('tracking_subscriptions','term_ends_on'),('tracking_subscription_events','transition_id'),('tracking_subscription_events','reseller_admin_id'),('tracking_subscription_transitions','fingerprint'),('gps_provisioning_attempts','install_vehicle_id'),('import_jobs','fingerprint'),('import_job_rows','row_values'),('import_job_events','action')
  )
  SELECT table_name || '.' || column_name AS missing FROM required_columns r
  WHERE NOT EXISTS (
    SELECT 1 FROM pg_attribute
    WHERE attrelid=to_regclass('public.' || r.table_name)
      AND attname=r.column_name AND attnum>0 AND NOT attisdropped
  )
  UNION ALL
  SELECT name FROM (VALUES ('vehicles_active_registration_idx'),('gps_one_active_correction_idx'),('fuel_purchases_tenant_date_idx'),('fuel_purchases_vehicle_idx'),('trip_classifications_vehicle_idx'),('alert_incidents_open_idx'),('vehicle_commands_in_progress_idx'),('gps_diagnostic_one_active_idx'),('gps_one_pending_install_idx'),('import_jobs_platform_key_idx'),('import_jobs_reseller_key_idx'),('vehicle_history_summaries_vehicle_idx'),('vehicle_history_summaries_retention_idx')) required(name)
  WHERE NOT EXISTS (
    SELECT 1 FROM pg_index
    WHERE indexrelid=to_regclass('public.' || required.name) AND indisvalid
  )
  UNION ALL
  SELECT 'record_completed_vehicle_installation trigger' WHERE NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgrelid=to_regclass('public.vehicles')
      AND tgname='record_completed_vehicle_installation' AND tgenabled IN ('O','A')
  )
  UNION ALL
  -- C8 (migration 038): the widened vehicle category set.
  SELECT 'vehicle_map_icons_category_check (20 categories)' WHERE NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conrelid=to_regclass('public.vehicle_map_icons')
      AND conname='vehicle_map_icons_category_check' AND pg_get_constraintdef(oid) LIKE '%tractor_trailer%'
  )
  ORDER BY 1
`;

// Advisories name optional corrective migrations. They warn but never block startup, because the
// application works without them; the defect they fix stays until they are applied.
const advisoryCheck = `
  SELECT 'Migration 041 not applied: tracked GPS redirection operations are unavailable (plans and connection checks still work).' AS advisory
  WHERE to_regclass('public.gps_redirection_operations') IS NULL OR to_regclass('public.gps_redirection_events') IS NULL
  UNION ALL
  SELECT 'Migrations 042 and 043 not applied: billing payment dates and overdue status still use the UTC day (DEF-436-01).' AS advisory
  WHERE pg_get_viewdef(to_regclass('public.billing_invoice_balances')) NOT LIKE '%Asia/Karachi%'
  UNION ALL
  SELECT 'Migration 043 not applied: billing still calls billing_business_date() from 042, which fails for an application role without EXECUTE on it (DEF-436-02).' AS advisory
  WHERE to_regprocedure('public.billing_business_date(timestamptz)') IS NOT NULL
`;

async function run() {
  try {
    const { rows } = await pool.query(schemaCheck);
    if (rows.length) {
      console.error("Database schema is missing application prerequisites:");
      for (const { missing } of rows) console.error(`  - ${missing}`);
      console.error("Verify the database target and follow LOCAL_DATABASE_UPGRADE.md for migrations 019 through 040.");
      process.exitCode = 1;
    } else {
      console.log("Application database prerequisites verified.");
      for (const { advisory } of (await pool.query(advisoryCheck)).rows) console.warn(`Advisory: ${advisory}`);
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
