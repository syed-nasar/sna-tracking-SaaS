// PO Decision 1: explicit per-device GPS tracking subscriptions (UVW-10, Step 43.5.4.11).
// Only these explicit actions change what is billable. Installation, removal, inventory moves and vehicle
// archival never do. Every change is recorded in tracking_subscription_events with a reason and one actor.
//
// Actors (migration 035): a Platform administrator id, or a Reseller session object {id, resellerId, version}
// acting for one of its assigned customers (PO Decision 4). Reseller changes take effect today only, never
// set a service term or price, and are revalidated against the reseller session inside the transaction.
//
// Lifecycle: active -> suspended -> active (resumed); active|suspended -> cancelled (final). An optional service
// term (term_ends_on) ends billing after its last day: the subscription is then "expired" (derived, not stored).
// Renewal extends an unexpired term (Platform only). An expired subscription can only be cancelled; a new
// subscription is then activated explicitly. A start date in the future is "scheduled" (derived).
//
// Prepaid entitlement (WC-10, decision WC-D09, migration 040): SNA may record that the customer already paid for
// service up to prepaid_until (with a receipt or approval reference). Such a subscription is billed only for
// invoice periods that start after prepaid_until. Proration is not an approved policy, so a period that straddles
// the end of the prepaid coverage is not charged at all: the protective reading, never a duplicate charge.
const crypto = require("crypto");
const b = require("./billing-common");
const { pool, v, fail, transaction, audit } = b;
const { lockReseller } = require("./resellers");

const STATUSES = ["active", "suspended", "cancelled"];
const reasonField = v.text(500, true);
const MAX_TRANSITION = 500;
const transitionKey = v.pattern(/^[A-Za-z0-9_-]{16,100}$/, undefined, false);
const fingerprintField = v.pattern(/^[0-9a-f]{64}$/, undefined, false);
const prepaidReference = v.text(200);
const MAX_PREPAID_DAYS = 1830;

function reason(value) {
  const text = reasonField(value);
  if (!text || text.trim().length < 3) fail(400, "Give a reason of at least 3 characters.");
  return text.trim();
}

const isReseller = (actor) => Boolean(actor && typeof actor === "object");

// Both or neither; the coverage must reach the service start and at most five years beyond it.
function prepaidValues(values, startsOn, actor) {
  const given = values.prepaidUntil != null || values.prepaidReference != null;
  if (!given) return { prepaidUntil: null, prepaidReference: null };
  if (isReseller(actor)) fail(403, "Only SNA can record a prepaid entitlement.");
  if (!values.prepaidUntil) fail(400, "Give the last prepaid day together with the receipt or approval reference.");
  if (!values.prepaidReference || values.prepaidReference.length < 3) {
    fail(400, "Give the receipt or approval reference (at least 3 characters) for the prepaid entitlement.");
  }
  if (values.prepaidUntil < startsOn) fail(400, "The prepaid coverage must end on or after the service start date.");
  if (values.prepaidUntil > addDays(startsOn, MAX_PREPAID_DAYS)) fail(400, "A prepaid entitlement can cover at most five years.");
  return { prepaidUntil: values.prepaidUntil, prepaidReference: values.prepaidReference };
}
function addDays(day, count) {
  const date = new Date(day + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

const serviceStatus = `CASE WHEN s.status<>'active' THEN s.status
  WHEN s.term_ends_on IS NOT NULL AND s.term_ends_on < ${b.TODAY} THEN 'expired'
  WHEN s.starts_on > ${b.TODAY} THEN 'scheduled' ELSE 'active' END`;
const projection = `s.id,s.tenant_id,t.name AS tenant_name,t.customer_type,s.device_id,d.unique_identifier AS device_identifier,
  d.device_name,d.lifecycle_status AS device_lifecycle,s.vehicle_id,veh.name AS vehicle_name,veh.archived_at IS NOT NULL AS vehicle_archived,
  s.status,${serviceStatus} AS service_status,s.starts_on::text,s.ends_on::text,s.term_ends_on::text,s.created_at,
  s.prepaid_until::text,s.prepaid_reference,(s.prepaid_until IS NOT NULL AND s.prepaid_until >= ${b.TODAY}) AS prepaid_active`;
// Customers and resellers see their coverage dates; the internal receipt reference stays with SNA.
const tenantShape = ({ device_lifecycle: _lifecycle, prepaid_reference: _reference, ...row }) => row;
const joins = `FROM tracking_subscriptions s JOIN tenants t ON t.id=s.tenant_id JOIN gps_devices d ON d.id=s.device_id
  LEFT JOIN vehicles veh ON (veh.id,veh.tenant_id)=(s.vehicle_id,s.tenant_id)`;

async function list(query, tenantId) {
  const paging = v.queryPage(query, tenantId ? ["status"] : ["tenantId", "status"]);
  const status = v.choice(STATUSES, true)(query.status);
  const { rows } = await pool.query(`SELECT ${projection} ${joins}
    WHERE ($1::bigint IS NULL OR s.tenant_id=$1) AND ($2::text IS NULL OR s.status=$2)
    ORDER BY CASE s.status WHEN 'active' THEN 0 WHEN 'suspended' THEN 1 ELSE 2 END,s.id DESC LIMIT $3 OFFSET $4`,
  [tenantId || v.optionalId(query.tenantId), status, paging.limit + 1, paging.offset]);
  // Customers and resellers see the service, not inventory internals.
  const shaped = tenantId ? rows.map(tenantShape) : rows;
  return v.page(shaped, paging);
}

async function detail(id, tenantId) {
  const { rows: [found] } = await pool.query(`SELECT ${projection} ${joins} WHERE s.id=$1 AND ($2::bigint IS NULL OR s.tenant_id=$2)`,
    [id, tenantId ?? null]);
  if (!found) fail(404, "Tracking subscription not found.");
  const row = tenantId ? tenantShape(found) : found;
  const { rows: events } = await pool.query(`SELECT e.id,e.action,e.effective_on::text,e.term_ends_on::text,e.from_device_id,e.to_device_id,
      e.from_vehicle_id,e.to_vehicle_id,e.reason,e.created_at,e.prepaid_until::text,
      CASE WHEN e.reseller_id IS NULL THEN 'sna' ELSE 'reseller' END AS actor_kind
      ${tenantId ? "" : ",e.platform_admin_id,e.reseller_id,e.reseller_admin_id,e.transition_id"}
    FROM tracking_subscription_events e WHERE e.subscription_id=$1 ORDER BY e.id DESC LIMIT 100`, [id]);
  return { ...row, events };
}

// Reseller scope: the session must still be valid and the customer must be assigned to this reseller.
async function scope(client, actor, tenantId) {
  if (!isReseller(actor)) return;
  await lockReseller(client, actor);
  const { rowCount } = await client.query("SELECT id FROM tenants WHERE id=$1 AND reseller_id=$2 FOR SHARE", [tenantId, actor.resellerId]);
  if (!rowCount) fail(404, "Customer not found.");
}

async function locked(client, id, actor) {
  const { rows: [row] } = await client.query(`SELECT s.*,s.starts_on::text,s.ends_on::text,s.term_ends_on::text
    FROM tracking_subscriptions s WHERE id=$1 FOR UPDATE`, [id]);
  if (!row) fail(404, "Tracking subscription not found.");
  if (isReseller(actor)) {
    try { await scope(client, actor, row.tenant_id); } catch (error) {
      if (error.status === 404) fail(404, "Tracking subscription not found.");
      throw error;
    }
  }
  return row;
}

function ensureUnexpired(sub, today) {
  if (sub.term_ends_on && sub.term_ends_on < today) {
    fail(409, "This subscription's term has ended. Cancel it and activate a new subscription explicitly.");
  }
}

// Why a device cannot carry a new subscription, or null. A device is eligible when it belongs to the customer,
// is installed on one of its vehicles and has no current (non-cancelled) subscription.
function ineligibility(device, tenantId) {
  if (!device || String(device.tenant_id) !== String(tenantId)) return "not_found";
  if (device.lifecycle_status !== "installed" || !device.vehicle_id) return "not_installed";
  if (device.current_subscription_id) return "already_subscribed";
  return null;
}
const MESSAGES = {
  not_found: [404, "GPS device not found for this customer."],
  not_installed: [409, "Only a device installed on one of the customer's vehicles can carry a tracking subscription."],
  already_subscribed: [409, "This device already has a current tracking subscription."]
};
const deviceQuery = `SELECT d.id,d.tenant_id,d.unique_identifier,d.device_name,d.lifecycle_status,veh.id AS vehicle_id,veh.name AS vehicle_name,
    veh.registration_number,
    (SELECT s.id FROM tracking_subscriptions s WHERE s.device_id=d.id AND s.status<>'cancelled' LIMIT 1) AS current_subscription_id
  FROM gps_devices d LEFT JOIN vehicles veh ON (veh.traccar_device_id,veh.tenant_id)=(d.traccar_device_id,d.tenant_id)`;

async function eligibleDevice(client, tenantId, deviceId) {
  const { rows: [device] } = await client.query(`${deviceQuery} WHERE d.id=$1 FOR UPDATE OF d`, [deviceId]);
  const problem = ineligibility(device, tenantId);
  if (problem) fail(...MESSAGES[problem]);
  return device;
}

async function record(client, sub, action, effectiveOn, why, actor, change = {}) {
  const reseller = isReseller(actor) ? actor : null;
  const { termEndsOn = null, transitionId = null, prepaidUntil = null, prepaidReference = null, ...movement } = change;
  await client.query(`INSERT INTO tracking_subscription_events(subscription_id,tenant_id,action,effective_on,from_device_id,to_device_id,
      from_vehicle_id,to_vehicle_id,reason,platform_admin_id,reseller_id,reseller_admin_id,term_ends_on,transition_id,prepaid_until)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
  [sub.id, sub.tenant_id, action, effectiveOn, movement.fromDevice ?? null, movement.toDevice ?? null, movement.fromVehicle ?? null,
    movement.toVehicle ?? null, why, reseller ? null : actor, reseller?.resellerId ?? null, reseller?.id ?? null, termEndsOn, transitionId,
    prepaidUntil]);
  const details = { effectiveOn, ...movement, ...(termEndsOn ? { termEndsOn } : {}), ...(transitionId ? { transitionId: String(transitionId) } : {}),
    ...(prepaidUntil ? { prepaidUntil, prepaidReference } : {}) };
  if (reseller) {
    // The reseller's actual identity is audited; SNA billing records are not written by resellers.
    await client.query(`INSERT INTO reseller_audit(reseller_id,reseller_admin_id,action,target_id,lifecycle_details)
      VALUES($1,$2,$3,$4,$5::jsonb)`, [reseller.resellerId, reseller.id, `tracking.${action}`, sub.id,
      JSON.stringify({ tenantId: String(sub.tenant_id), ...details })]);
  } else {
    await audit(client, actor, sub.tenant_id, "tracking", sub.id, `tracking_${action}`, details);
  }
}

async function activate(body, actor) {
  const values = v.fields(body, { tenantId: v.id, deviceId: v.id, startsOn: b.date, termEndsOn: b.date, reason,
    prepaidUntil: b.date, prepaidReference }, ["tenantId", "deviceId", "startsOn", "reason"]);
  const prepaid = prepaidValues(values, values.startsOn, actor);
  const id = await transaction(async (client) => {
    await scope(client, actor, values.tenantId);
    const tenant = await b.lockTenant(client, values.tenantId);
    if (tenant.status !== "active") fail(409, "Select an active customer.");
    const today = await b.today(client);
    if (values.startsOn > today) fail(400, "A tracking subscription cannot start in the future. Use a planned transition instead.");
    if (isReseller(actor)) {
      if (values.startsOn !== today) fail(400, "A reseller can start a tracking subscription only from today.");
      if (values.termEndsOn) fail(403, "Only SNA can set a service term.");
    }
    if (values.termEndsOn && values.termEndsOn < today) fail(400, "The service term must end today or later.");
    const device = await eligibleDevice(client, tenant.id, values.deviceId);
    if (prepaid.prepaidUntil && prepaid.prepaidUntil < today) fail(400, "A prepaid entitlement must still cover today or later.");
    const { rows: [sub] } = await client.query(`INSERT INTO tracking_subscriptions(tenant_id,device_id,vehicle_id,status,starts_on,term_ends_on,
        prepaid_until,prepaid_reference)
      VALUES($1,$2,$3,'active',$4,$5,$6,$7) RETURNING id,tenant_id`,
    [tenant.id, device.id, device.vehicle_id, values.startsOn, values.termEndsOn ?? null, prepaid.prepaidUntil, prepaid.prepaidReference]);
    await record(client, sub, "activated", values.startsOn, values.reason, actor,
      { toDevice: device.id, toVehicle: device.vehicle_id, termEndsOn: values.termEndsOn ?? null, ...prepaid });
    return sub.id;
  });
  return detail(id, isReseller(actor) ? values.tenantId : undefined);
}

const TRANSITIONS = { suspend: ["active", "suspended", "suspended"], resume: ["suspended", "active", "resumed"] };
async function changeStatus(id, body, actor) {
  const values = v.fields(body, { action: v.choice(["suspend", "resume", "cancel"]), endsOn: v.date, reason }, ["action", "reason"]);
  const tenantId = await transaction(async (client) => {
    const sub = await locked(client, id, actor);
    const today = await b.today(client);
    if (values.action === "cancel") {
      if (sub.status === "cancelled") fail(409, "This tracking subscription is already cancelled.");
      const endsOn = values.endsOn ?? today;
      if (isReseller(actor) && endsOn !== today) fail(400, "A reseller can cancel a tracking subscription only from today.");
      if (endsOn < sub.starts_on || endsOn > today) fail(400, "The end date must be between the start date and today.");
      // Billed periods stay billed: cancellation never rewrites issued invoices.
      await client.query("UPDATE tracking_subscriptions SET status='cancelled',ends_on=$2 WHERE id=$1", [id, endsOn]);
      await record(client, sub, "cancelled", endsOn, values.reason, actor, { fromDevice: sub.device_id, fromVehicle: sub.vehicle_id });
      return sub.tenant_id;
    }
    if (values.endsOn) fail(400, "An end date applies only to cancellation.");
    const [from, to, action] = TRANSITIONS[values.action];
    if (sub.status !== from) fail(409, "This tracking subscription change is not permitted.");
    ensureUnexpired(sub, today);
    if (values.action === "resume") {
      const { rows: [tenant] } = await client.query("SELECT status FROM tenants WHERE id=$1", [sub.tenant_id]);
      if (tenant.status !== "active") fail(409, "The customer account is not active.");
    }
    await client.query("UPDATE tracking_subscriptions SET status=$2 WHERE id=$1", [id, to]);
    await record(client, sub, action, today, values.reason, actor);
    return sub.tenant_id;
  });
  return detail(id, isReseller(actor) ? tenantId : undefined);
}

// Renewal extends an unexpired fixed term. It is a commercial decision and therefore SNA (Platform) only.
async function renew(id, body, actor) {
  if (isReseller(actor)) fail(403, "Only SNA can renew a service term.");
  const values = v.fields(body, { termEndsOn: b.date, reason }, ["termEndsOn", "reason"]);
  await transaction(async (client) => {
    const sub = await locked(client, id, actor);
    const today = await b.today(client);
    if (sub.status === "cancelled") fail(409, "A cancelled subscription cannot be renewed.");
    if (!sub.term_ends_on) fail(409, "This subscription is open-ended and has no term to renew.");
    ensureUnexpired(sub, today);
    if (values.termEndsOn <= sub.term_ends_on) fail(400, "The renewed term must end after the current term.");
    if (values.termEndsOn > addDays(today, 3660)) fail(400, "A renewed term can extend at most ten years ahead.");
    await client.query("UPDATE tracking_subscriptions SET term_ends_on=$2 WHERE id=$1", [id, values.termEndsOn]);
    await record(client, sub, "renewed", addDays(sub.term_ends_on, 1), values.reason, actor, { termEndsOn: values.termEndsOn });
  });
  return detail(id);
}

// Replacement keeps the same subscription (and therefore the same billable service) on a new device.
async function replaceDevice(id, body, actor) {
  const values = v.fields(body, { deviceId: v.id, reason }, ["deviceId", "reason"]);
  const tenantId = await transaction(async (client) => {
    const sub = await locked(client, id, actor);
    if (sub.status === "cancelled") fail(409, "A cancelled subscription cannot be moved.");
    ensureUnexpired(sub, await b.today(client));
    if (String(values.deviceId) === String(sub.device_id)) fail(409, "Choose a different device.");
    const device = await eligibleDevice(client, sub.tenant_id, values.deviceId);
    await client.query("UPDATE tracking_subscriptions SET device_id=$2,vehicle_id=$3 WHERE id=$1", [id, device.id, device.vehicle_id]);
    await record(client, sub, "device_replaced", await b.today(client), values.reason, actor,
      { fromDevice: sub.device_id, toDevice: device.id, fromVehicle: sub.vehicle_id, toVehicle: device.vehicle_id });
    return sub.tenant_id;
  });
  return detail(id, isReseller(actor) ? tenantId : undefined);
}

// Moving the tracker to another vehicle of the same customer keeps one subscription; it never adds one.
// Moving service to a different customer is not a transfer: cancel here and activate there, explicitly.
async function transferVehicle(id, body, actor) {
  const values = v.fields(body, { vehicleId: v.id, reason }, ["vehicleId", "reason"]);
  const tenantId = await transaction(async (client) => {
    const sub = await locked(client, id, actor);
    if (sub.status === "cancelled") fail(409, "A cancelled subscription cannot be moved.");
    ensureUnexpired(sub, await b.today(client));
    const { rows: [vehicle] } = await client.query("SELECT id,archived_at FROM vehicles WHERE id=$1 AND tenant_id=$2", [values.vehicleId, sub.tenant_id]);
    if (!vehicle) fail(404, "Vehicle not found for this customer.");
    if (vehicle.archived_at) fail(409, "Choose an active vehicle.");
    if (String(vehicle.id) === String(sub.vehicle_id)) fail(409, "The subscription is already on this vehicle.");
    await client.query("UPDATE tracking_subscriptions SET vehicle_id=$2 WHERE id=$1", [id, vehicle.id]);
    await record(client, sub, "vehicle_transferred", await b.today(client), values.reason, actor,
      { fromVehicle: sub.vehicle_id, toVehicle: vehicle.id });
    return sub.tenant_id;
  });
  return detail(id, isReseller(actor) ? tenantId : undefined);
}

// Subscriptions billable for [periodStart, periodEnd): overlapping service that is not suspended, whose fixed
// term (if any) has not ended before the period starts and whose prepaid coverage (if any) ended before it.
const BILLABLE = `status<>'suspended' AND starts_on<$3 AND (ends_on IS NULL OR ends_on>$2)
  AND (term_ends_on IS NULL OR term_ends_on>=$2) AND (prepaid_until IS NULL OR prepaid_until<$2)`;
async function billable(client, tenantId, periodStart, periodEnd) {
  const { rows } = await client.query(`SELECT id,device_id FROM tracking_subscriptions
    WHERE tenant_id=$1 AND ${BILLABLE} ORDER BY id FOR SHARE`, [tenantId, periodStart, periodEnd]);
  return rows;
}

// ---- Bulk transition of existing installed trackers (Platform only) -------------------------------------
// Nothing is activated automatically and nothing is backdated: the owner chooses the customer, the devices and
// an explicit start date (today or later). The preview writes nothing and returns a fingerprint; execution
// requires that fingerprint, so it applies exactly what was previewed, all-or-nothing.

// Exact decimal arithmetic for the preview (amounts have at most four decimal places).
function multiply(amount, quantity) {
  const [whole, fraction = ""] = String(amount).split(".");
  const places = Math.min(4, Math.max(2, fraction.replace(/0+$/, "").length));
  const total = BigInt(whole + fraction.padEnd(4, "0").slice(0, 4)) * BigInt(quantity);
  const negative = total < 0n;
  const digits = (negative ? -total : total).toString().padStart(5, "0");
  return `${negative ? "-" : ""}${digits.slice(0, -4)}.${digits.slice(-4, -4 + places || undefined)}`;
}

function transitionValues(body, execute) {
  const schema = {
    tenantId: v.id, startsOn: b.date, termEndsOn: b.date, reason, prepaidUntil: b.date, prepaidReference,
    deviceIds: (value) => {
      if (value == null) return null;
      if (!Array.isArray(value) || !value.length || value.length > MAX_TRANSITION) fail(400, `Select between 1 and ${MAX_TRANSITION} devices.`);
      return value.map(v.id);
    },
    ...(execute ? { idempotencyKey: transitionKey, fingerprint: fingerprintField } : {})
  };
  return v.fields(body, schema, ["tenantId", "startsOn", "reason", ...(execute ? ["idempotencyKey", "fingerprint"] : [])]);
}

async function billingTerms(client, tenantId, startsOn, prepaidUntil) {
  const { rows: [plan] } = await client.query(`SELECT id,status,next_bill_on::text,anchor_on::text FROM billing_subscriptions
    WHERE tenant_id=$1 AND status IN ('trialing','active','past_due','suspended') ORDER BY id DESC LIMIT 1`, [tenantId]);
  if (!plan) {
    return { warning: "This customer has no current SNA billing plan. No invoice will include these subscriptions until one exists.",
      ...(prepaidUntil ? { nextEligibleBillingDate: addDays(prepaidUntil, 1) } : {}) };
  }
  let terms;
  try {
    terms = await require("./billing-subscriptions.service").termsFor(client, plan.id, startsOn > plan.next_bill_on ? startsOn : plan.next_bill_on);
  } catch (error) {
    if (error.status === 409) return { billingSubscriptionId: plan.id, warning: "No billing terms cover the start date." };
    throw error;
  }
  // The first period still to be invoiced that the new service overlaps. Issued periods are never changed.
  let periodStart = plan.next_bill_on;
  let periodEnd = b.renewalDate(periodStart, plan.anchor_on, terms.interval_months);
  for (let guard = 0; periodEnd <= startsOn && guard < 400; guard += 1) {
    periodStart = periodEnd;
    periodEnd = b.renewalDate(periodStart, plan.anchor_on, terms.interval_months);
  }
  const firstAffectedPeriod = { start: periodStart, end: periodEnd };
  // With prepaid coverage, the first period these subscriptions are charged for is the first that starts after it.
  let billable = firstAffectedPeriod;
  if (prepaidUntil) {
    for (let guard = 0; periodStart <= prepaidUntil && guard < 400; guard += 1) {
      periodStart = periodEnd;
      periodEnd = b.renewalDate(periodStart, plan.anchor_on, terms.interval_months);
    }
    billable = { start: periodStart, end: periodEnd };
  }
  return {
    billingSubscriptionId: plan.id, billingStatus: plan.status, planName: terms.plan_name, currency: terms.currency,
    intervalMonths: terms.interval_months, includedDevices: terms.included_devices,
    basePrice: String(terms.effective_base), excessPrice: String(terms.effective_excess),
    firstAffectedPeriod, firstBillablePeriod: billable, nextEligibleBillingDate: billable.start,
    // Days after the prepaid coverage that fall in a period that is not charged (no proration is approved).
    ...(prepaidUntil ? { uncoveredDaysNotCharged: Math.max(0, Math.round((Date.parse(billable.start) - Date.parse(prepaidUntil)) / 86400000) - 1) } : {})
  };
}

async function plan(client, values, lock) {
  const tenant = lock ? await b.lockTenant(client, values.tenantId)
    : (await client.query("SELECT id,name,customer_type,status FROM tenants WHERE id=$1", [values.tenantId])).rows[0];
  if (!tenant) fail(404, "Tenant not found.");
  if (tenant.status !== "active") fail(409, "Select an active customer.");
  const today = await b.today(client);
  if (values.startsOn < today) fail(400, "A transition cannot start before today. Nothing is billed retrospectively.");
  if (values.startsOn > addDays(today, 366)) fail(400, "A transition can start at most 366 days ahead.");
  if (values.termEndsOn && values.termEndsOn < values.startsOn) fail(400, "The service term must end on or after the start date.");
  const prepaid = prepaidValues(values, values.startsOn, null);
  if (prepaid.prepaidUntil && values.termEndsOn && prepaid.prepaidUntil > values.termEndsOn) {
    fail(400, "The prepaid coverage cannot extend beyond the service term.");
  }
  const requested = values.deviceIds;
  const { rows } = await client.query(`${deviceQuery}
    WHERE ${requested ? "d.id=ANY($1::bigint[])" : "d.tenant_id=$1 AND d.lifecycle_status='installed'"}
    ORDER BY d.id${lock ? " FOR UPDATE OF d" : ""}`, [requested ?? tenant.id]);
  const found = new Map(rows.map((row) => [String(row.id), row]));
  const eligible = [];
  const rejected = [];
  const seen = new Set();
  for (const id of requested ?? rows.map((row) => String(row.id))) {
    if (seen.has(String(id))) { rejected.push({ deviceId: String(id), reason: "duplicate" }); continue; }
    seen.add(String(id));
    const device = found.get(String(id));
    const problem = ineligibility(device, tenant.id);
    if (problem) {
      // Devices of other customers are reported as not found, without details.
      if (requested || problem !== "already_subscribed") rejected.push({ deviceId: String(id), reason: problem });
      continue;
    }
    eligible.push({ deviceId: String(device.id), identifier: device.unique_identifier, deviceName: device.device_name,
      vehicleId: String(device.vehicle_id), vehicleName: device.vehicle_name, registrationNumber: device.registration_number });
  }
  eligible.sort((a, c) => Number(a.deviceId) - Number(c.deviceId));
  if (eligible.length > MAX_TRANSITION) fail(400, `A transition can include at most ${MAX_TRANSITION} devices. Select devices explicitly.`);
  const nextDay = addDays(values.startsOn, 1);
  const { rows: [{ count }] } = await client.query(`SELECT count(*)::int AS count FROM tracking_subscriptions
    WHERE tenant_id=$1 AND ${BILLABLE}`, [tenant.id, values.startsOn, nextDay]);
  const billing = await billingTerms(client, tenant.id, values.startsOn, prepaid.prepaidUntil);
  const impact = { activeBefore: count, activeAfter: count + eligible.length };
  if (billing.includedDevices != null) {
    impact.excessBefore = Math.max(0, count - billing.includedDevices);
    impact.excessAfter = Math.max(0, impact.activeAfter - billing.includedDevices);
    impact.perPeriodDelta = multiply(billing.excessPrice, impact.excessAfter - impact.excessBefore);
    // Prepaid service adds nothing to the first affected period unless that period already starts after it.
    if (prepaid.prepaidUntil) {
      impact.firstPeriodDelta = billing.firstBillablePeriod.start !== billing.firstAffectedPeriod.start
        ? multiply(billing.excessPrice, 0) : impact.perPeriodDelta;
    }
  }
  const fingerprint = crypto.createHash("sha256").update(JSON.stringify({
    tenantId: String(tenant.id), startsOn: values.startsOn, termEndsOn: values.termEndsOn ?? null,
    devices: eligible.map((row) => [row.deviceId, row.vehicleId]), reason: values.reason,
    ...(prepaid.prepaidUntil ? { prepaid: [prepaid.prepaidUntil, prepaid.prepaidReference] } : {})
  })).digest("hex");
  return { tenant: { id: String(tenant.id), name: tenant.name, customerType: tenant.customer_type }, startsOn: values.startsOn,
    termEndsOn: values.termEndsOn ?? null, ...prepaid, today, eligible, rejected, billing, impact, fingerprint };
}

async function transitionPreview(body) {
  const values = transitionValues(body, false);
  const client = await pool.connect();
  try {
    await client.query("BEGIN READ ONLY");
    return await plan(client, values, false);
  } finally {
    await client.query("ROLLBACK").catch(() => {});
    client.release();
  }
}

async function transitionResult(client, transition) {
  const { rows } = await client.query(`SELECT e.subscription_id,e.to_device_id,e.to_vehicle_id FROM tracking_subscription_events e
    WHERE e.transition_id=$1 AND e.action='activated' ORDER BY e.to_device_id`, [transition.id]);
  return { transitionId: String(transition.id), tenantId: String(transition.tenant_id), startsOn: transition.starts_on,
    termEndsOn: transition.term_ends_on, prepaidUntil: transition.prepaid_until, fingerprint: transition.fingerprint, deviceCount: transition.device_count,
    created: rows.map((row) => ({ subscriptionId: String(row.subscription_id), deviceId: String(row.to_device_id), vehicleId: String(row.to_vehicle_id) })) };
}
const transitionColumns = "id,tenant_id,fingerprint,device_count,starts_on::text,term_ends_on::text,reason,prepaid_until::text,prepaid_reference";

async function transitionExecute(body, admin) {
  if (isReseller(admin)) fail(403, "Only SNA can run a subscription transition.");
  const values = transitionValues(body, true);
  try {
    return await transaction(async (client) => {
      await b.lockTenant(client, values.tenantId);
      const { rows: [previous] } = await client.query(`SELECT ${transitionColumns} FROM tracking_subscription_transitions
        WHERE platform_admin_id=$1 AND idempotency_key=$2`, [admin, values.idempotencyKey]);
      if (previous) {
        const same = previous.fingerprint === values.fingerprint && String(previous.tenant_id) === String(values.tenantId) &&
          previous.starts_on === values.startsOn && previous.term_ends_on === (values.termEndsOn ?? null) && previous.reason === values.reason &&
          previous.prepaid_until === (values.prepaidUntil ?? null) && previous.prepaid_reference === (values.prepaidReference ?? null);
        if (!same) {
          fail(409, "This request key was already used for a different transition.");
        }
        return { ...(await transitionResult(client, previous)), replayed: true };
      }
      const preview = await plan(client, values, true);
      if (preview.fingerprint !== values.fingerprint) fail(409, "The devices or terms changed since the preview. Preview the transition again.");
      if (!preview.eligible.length) fail(409, "No eligible devices to transition.");
      if (values.deviceIds && preview.rejected.length) fail(409, "Some selected devices are no longer eligible. Preview the transition again.");
      const { rows: [transition] } = await client.query(`INSERT INTO tracking_subscription_transitions
          (tenant_id,platform_admin_id,idempotency_key,fingerprint,starts_on,term_ends_on,device_count,reason,prepaid_until,prepaid_reference)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING ${transitionColumns}`,
      [values.tenantId, admin, values.idempotencyKey, preview.fingerprint, preview.startsOn, preview.termEndsOn, preview.eligible.length, values.reason,
        preview.prepaidUntil, preview.prepaidReference]);
      const prepaid = { prepaidUntil: preview.prepaidUntil, prepaidReference: preview.prepaidReference };
      for (const device of preview.eligible) {
        const { rows: [sub] } = await client.query(`INSERT INTO tracking_subscriptions(tenant_id,device_id,vehicle_id,status,starts_on,term_ends_on,
            prepaid_until,prepaid_reference)
          VALUES($1,$2,$3,'active',$4,$5,$6,$7) RETURNING id,tenant_id`,
        [values.tenantId, device.deviceId, device.vehicleId, preview.startsOn, preview.termEndsOn, prepaid.prepaidUntil, prepaid.prepaidReference]);
        await record(client, sub, "activated", preview.startsOn, values.reason, admin,
          { toDevice: device.deviceId, toVehicle: device.vehicleId, termEndsOn: preview.termEndsOn, transitionId: transition.id, ...prepaid });
      }
      await audit(client, admin, values.tenantId, "tracking", transition.id, "tracking_transition_executed",
        { startsOn: preview.startsOn, termEndsOn: preview.termEndsOn, deviceCount: preview.eligible.length, impact: preview.impact,
          ...(prepaid.prepaidUntil ? { ...prepaid, nextEligibleBillingDate: preview.billing.nextEligibleBillingDate } : {}) });
      return { ...(await transitionResult(client, transition)), impact: preview.impact, billing: preview.billing, replayed: false };
    });
  } catch (error) {
    if (error.code === "23505") fail(409, "This transition conflicts with another change. Preview it again.");
    throw error;
  }
}

async function transitions(query) {
  const paging = v.queryPage(query, ["tenantId"]);
  const { rows } = await pool.query(`SELECT x.id,x.tenant_id,t.name AS tenant_name,x.platform_admin_id,x.starts_on::text,
      x.term_ends_on::text,x.device_count,x.reason,x.created_at,x.prepaid_until::text,x.prepaid_reference
    FROM tracking_subscription_transitions x JOIN tenants t ON t.id=x.tenant_id
    WHERE ($1::bigint IS NULL OR x.tenant_id=$1) ORDER BY x.id DESC LIMIT $2 OFFSET $3`,
  [v.optionalId(query.tenantId), paging.limit + 1, paging.offset]);
  return v.page(rows, paging);
}

// Lookups for the Platform and Reseller forms: devices installed on the customer's vehicles without a current
// subscription, and the customer's active vehicles.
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

module.exports = {
  eligibleDevices, vehicles, list, detail, activate, changeStatus, renew, replaceDevice, transferVehicle, billable,
  transitionPreview, transitionExecute, transitions, multiply
};
