// PO Decision 1: explicit per-device GPS tracking subscriptions (UVW-10, Step 43.5.4.11).
// Only these Platform actions change what is billable. Installation, removal, inventory moves and vehicle
// archival never do. Every change is recorded in tracking_subscription_events with a reason.
const b = require("./billing-common");
const { pool, v, fail, transaction, audit } = b;

const STATUSES = ["active", "suspended", "cancelled"];
const reasonField = v.text(500, true);

function reason(value) {
  const text = reasonField(value);
  if (!text || text.trim().length < 3) fail(400, "Give a reason of at least 3 characters.");
  return text.trim();
}

const projection = `s.id,s.tenant_id,t.name AS tenant_name,t.customer_type,s.device_id,d.unique_identifier AS device_identifier,
  d.device_name,d.lifecycle_status AS device_lifecycle,s.vehicle_id,veh.name AS vehicle_name,veh.archived_at IS NOT NULL AS vehicle_archived,
  s.status,s.starts_on::text,s.ends_on::text,s.created_at`;
const joins = `FROM tracking_subscriptions s JOIN tenants t ON t.id=s.tenant_id JOIN gps_devices d ON d.id=s.device_id
  LEFT JOIN vehicles veh ON (veh.id,veh.tenant_id)=(s.vehicle_id,s.tenant_id)`;

async function list(query, tenantId) {
  const paging = v.queryPage(query, tenantId ? ["status"] : ["tenantId", "status"]);
  const status = v.choice(STATUSES, true)(query.status);
  const { rows } = await pool.query(`SELECT ${projection} ${joins}
    WHERE ($1::bigint IS NULL OR s.tenant_id=$1) AND ($2::text IS NULL OR s.status=$2)
    ORDER BY CASE s.status WHEN 'active' THEN 0 WHEN 'suspended' THEN 1 ELSE 2 END,s.id DESC LIMIT $3 OFFSET $4`,
  [tenantId || v.optionalId(query.tenantId), status, paging.limit + 1, paging.offset]);
  // Customers see the service, not inventory internals.
  const shaped = tenantId ? rows.map(({ device_lifecycle: _lifecycle, ...row }) => row) : rows;
  return v.page(shaped, paging);
}

async function detail(id, tenantId) {
  const { rows: [row] } = await pool.query(`SELECT ${projection} ${joins} WHERE s.id=$1 AND ($2::bigint IS NULL OR s.tenant_id=$2)`,
    [id, tenantId ?? null]);
  if (!row) fail(404, "Tracking subscription not found.");
  const { rows: events } = await pool.query(`SELECT e.id,e.action,e.effective_on::text,e.from_device_id,e.to_device_id,
      e.from_vehicle_id,e.to_vehicle_id,e.reason,e.created_at${tenantId ? "" : ",e.platform_admin_id"}
    FROM tracking_subscription_events e WHERE e.subscription_id=$1 ORDER BY e.id DESC LIMIT 100`, [id]);
  return { ...row, events };
}

async function locked(client, id) {
  const { rows: [row] } = await client.query(`SELECT s.*,s.starts_on::text,s.ends_on::text FROM tracking_subscriptions s WHERE id=$1 FOR UPDATE`, [id]);
  if (!row) fail(404, "Tracking subscription not found.");
  return row;
}

// A device is eligible for service when it belongs to the customer and is installed on one of its vehicles.
async function eligibleDevice(client, tenantId, deviceId) {
  const { rows: [device] } = await client.query(`SELECT d.id,d.tenant_id,d.lifecycle_status,veh.id AS vehicle_id
    FROM gps_devices d LEFT JOIN vehicles veh ON (veh.traccar_device_id,veh.tenant_id)=(d.traccar_device_id,d.tenant_id)
    WHERE d.id=$1 FOR UPDATE OF d`, [deviceId]);
  if (!device || String(device.tenant_id) !== String(tenantId)) fail(404, "GPS device not found for this customer.");
  if (device.lifecycle_status !== "installed" || !device.vehicle_id) fail(409, "Only a device installed on one of the customer's vehicles can carry a tracking subscription.");
  const current = await client.query("SELECT id FROM tracking_subscriptions WHERE device_id=$1 AND status<>'cancelled'", [deviceId]);
  if (current.rowCount) fail(409, "This device already has a current tracking subscription.");
  return device;
}

async function record(client, sub, action, effectiveOn, why, admin, change = {}) {
  await client.query(`INSERT INTO tracking_subscription_events(subscription_id,tenant_id,action,effective_on,from_device_id,to_device_id,
      from_vehicle_id,to_vehicle_id,reason,platform_admin_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
  [sub.id, sub.tenant_id, action, effectiveOn, change.fromDevice ?? null, change.toDevice ?? null, change.fromVehicle ?? null,
    change.toVehicle ?? null, why, admin]);
  await audit(client, admin, sub.tenant_id, "tracking", sub.id, `tracking_${action}`, { effectiveOn, ...change });
}

async function activate(body, admin) {
  const values = v.fields(body, { tenantId: v.id, deviceId: v.id, startsOn: b.date, reason }, ["tenantId", "deviceId", "startsOn", "reason"]);
  const id = await transaction(async (client) => {
    const tenant = await b.lockTenant(client, values.tenantId);
    if (tenant.status !== "active") fail(409, "Select an active customer.");
    const today = await b.today(client);
    if (values.startsOn > today) fail(400, "A tracking subscription cannot start in the future.");
    const device = await eligibleDevice(client, tenant.id, values.deviceId);
    const { rows: [sub] } = await client.query(`INSERT INTO tracking_subscriptions(tenant_id,device_id,vehicle_id,status,starts_on)
      VALUES($1,$2,$3,'active',$4) RETURNING id,tenant_id`, [tenant.id, device.id, device.vehicle_id, values.startsOn]);
    await record(client, sub, "activated", values.startsOn, values.reason, admin, { toDevice: device.id, toVehicle: device.vehicle_id });
    return sub.id;
  });
  return detail(id);
}

const TRANSITIONS = { suspend: ["active", "suspended", "suspended"], resume: ["suspended", "active", "resumed"] };
async function changeStatus(id, body, admin) {
  const values = v.fields(body, { action: v.choice(["suspend", "resume", "cancel"]), endsOn: v.date, reason }, ["action", "reason"]);
  await transaction(async (client) => {
    const sub = await locked(client, id);
    const today = await b.today(client);
    if (values.action === "cancel") {
      if (sub.status === "cancelled") fail(409, "This tracking subscription is already cancelled.");
      const endsOn = values.endsOn ?? today;
      if (endsOn < sub.starts_on || endsOn > today) fail(400, "The end date must be between the start date and today.");
      // Billed periods stay billed: cancellation never rewrites issued invoices.
      await client.query("UPDATE tracking_subscriptions SET status='cancelled',ends_on=$2 WHERE id=$1", [id, endsOn]);
      await record(client, sub, "cancelled", endsOn, values.reason, admin, { fromDevice: sub.device_id, fromVehicle: sub.vehicle_id });
      return;
    }
    if (values.endsOn) fail(400, "An end date applies only to cancellation.");
    const [from, to, action] = TRANSITIONS[values.action];
    if (sub.status !== from) fail(409, "This tracking subscription change is not permitted.");
    if (values.action === "resume") {
      const { rows: [tenant] } = await client.query("SELECT status FROM tenants WHERE id=$1", [sub.tenant_id]);
      if (tenant.status !== "active") fail(409, "The customer account is not active.");
    }
    await client.query("UPDATE tracking_subscriptions SET status=$2 WHERE id=$1", [id, to]);
    await record(client, sub, action, today, values.reason, admin);
  });
  return detail(id);
}

// Replacement keeps the same subscription (and therefore the same billable service) on a new device.
async function replaceDevice(id, body, admin) {
  const values = v.fields(body, { deviceId: v.id, reason }, ["deviceId", "reason"]);
  await transaction(async (client) => {
    const sub = await locked(client, id);
    if (sub.status === "cancelled") fail(409, "A cancelled subscription cannot be moved.");
    if (String(values.deviceId) === String(sub.device_id)) fail(409, "Choose a different device.");
    const device = await eligibleDevice(client, sub.tenant_id, values.deviceId);
    await client.query("UPDATE tracking_subscriptions SET device_id=$2,vehicle_id=$3 WHERE id=$1", [id, device.id, device.vehicle_id]);
    await record(client, sub, "device_replaced", await b.today(client), values.reason, admin,
      { fromDevice: sub.device_id, toDevice: device.id, fromVehicle: sub.vehicle_id, toVehicle: device.vehicle_id });
  });
  return detail(id);
}

// Moving the tracker to another vehicle of the same customer keeps one subscription; it never adds one.
async function transferVehicle(id, body, admin) {
  const values = v.fields(body, { vehicleId: v.id, reason }, ["vehicleId", "reason"]);
  await transaction(async (client) => {
    const sub = await locked(client, id);
    if (sub.status === "cancelled") fail(409, "A cancelled subscription cannot be moved.");
    const { rows: [vehicle] } = await client.query("SELECT id,archived_at FROM vehicles WHERE id=$1 AND tenant_id=$2", [values.vehicleId, sub.tenant_id]);
    if (!vehicle) fail(404, "Vehicle not found for this customer.");
    if (vehicle.archived_at) fail(409, "Choose an active vehicle.");
    if (String(vehicle.id) === String(sub.vehicle_id)) fail(409, "The subscription is already on this vehicle.");
    await client.query("UPDATE tracking_subscriptions SET vehicle_id=$2 WHERE id=$1", [id, vehicle.id]);
    await record(client, sub, "vehicle_transferred", await b.today(client), values.reason, admin,
      { fromVehicle: sub.vehicle_id, toVehicle: vehicle.id });
  });
  return detail(id);
}

// Subscriptions billable for [periodStart, periodEnd): overlapping service that is not suspended.
async function billable(client, tenantId, periodStart, periodEnd) {
  const { rows } = await client.query(`SELECT id,device_id FROM tracking_subscriptions
    WHERE tenant_id=$1 AND status<>'suspended' AND starts_on<$3 AND (ends_on IS NULL OR ends_on>$2)
    ORDER BY id FOR SHARE`, [tenantId, periodStart, periodEnd]);
  return rows;
}

// Lookups for the Platform forms: devices installed on the customer's vehicles without a current subscription,
// and the customer's active vehicles.
async function eligibleDevices(query) {
  const paging = v.queryPage(query, ["tenantId", "q"]);
  const tenantId = v.id(query.tenantId);
  const q = typeof query.q === "string" ? query.q.trim().slice(0, 100) : "";
  const { rows } = await pool.query(`SELECT d.id,d.unique_identifier,d.device_name,veh.id AS vehicle_id,veh.name AS vehicle_name
    FROM gps_devices d JOIN vehicles veh ON (veh.traccar_device_id,veh.tenant_id)=(d.traccar_device_id,d.tenant_id)
    WHERE d.tenant_id=$1 AND d.lifecycle_status='installed'
      AND NOT EXISTS (SELECT 1 FROM tracking_subscriptions s WHERE s.device_id=d.id AND s.status<>'cancelled')
      AND ($2='' OR strpos(lower(concat_ws(' ',d.unique_identifier,d.device_name,veh.name)),lower($2))>0)
    ORDER BY veh.name,d.id LIMIT $3 OFFSET $4`, [tenantId, q, paging.limit + 1, paging.offset]);
  return v.page(rows.map(row => ({ ...row, name: `${row.vehicle_name} · ${row.device_name || row.unique_identifier}` })), paging);
}
async function vehicles(query) {
  const paging = v.queryPage(query, ["tenantId", "q"]);
  const tenantId = v.id(query.tenantId);
  const q = typeof query.q === "string" ? query.q.trim().slice(0, 100) : "";
  const { rows } = await pool.query(`SELECT id,name,registration_number FROM vehicles WHERE tenant_id=$1 AND archived_at IS NULL
    AND ($2='' OR strpos(lower(concat_ws(' ',name,registration_number)),lower($2))>0) ORDER BY name,id LIMIT $3 OFFSET $4`,
  [tenantId, q, paging.limit + 1, paging.offset]);
  return v.page(rows.map(row => ({ ...row, name: row.registration_number ? `${row.name} · ${row.registration_number}` : row.name })), paging);
}

module.exports = { eligibleDevices, vehicles, list, detail, activate, changeStatus, replaceDevice, transferVehicle, billable };
