// PO Decision 4 (19 December 2026): Platform and Reseller administrators act on customer vehicles under
// their own identity. An actor object is passed to the sharing, command and icon services in place of a
// tenant session. It is never a tenant user, carries no tenant password and cannot change one.
//
// Tenant sessions keep the shape produced by requireAuth: { tenantId, userId, role, customerType, tokenVersion }.
// Operator actors add { actor: "platform" | "reseller", adminId, resellerId? }.
const pool = require("../config/db");

class OperatorError extends Error {
  constructor(status, message) { super(message); this.status = status; this.extra = {}; }
}

const kindOf = auth => auth.actor === "platform" || auth.actor === "reseller" ? auth.actor : "tenant";

// Values for the (tenant user, platform admin, reseller admin) attribution column triple.
function actorIds(auth) {
  const kind = kindOf(auth);
  return [kind === "tenant" ? auth.userId : null, kind === "platform" ? auth.adminId : null, kind === "reseller" ? auth.adminId : null];
}

// SQL joins and a display-name expression for an attribution column triple.
function actorName(alias, table, prefix) {
  const [u, p, r] = [`${alias}_u`, `${alias}_p`, `${alias}_r`];
  return {
    joins: `LEFT JOIN users ${u} ON ${u}.id=${table}.${prefix} LEFT JOIN platform_admins ${p} ON ${p}.id=${table}.${prefix}_platform
      LEFT JOIN reseller_admins ${r} ON ${r}.id=${table}.${prefix}_reseller`,
    name: `COALESCE(${u}.full_name, ${p}.full_name || ' (SNA Platform)', ${r}.full_name || ' (Service provider)')`,
  };
}

// Resolves an operator's access to one vehicle and returns the actor for its tenant.
// Resellers reach only vehicles of customers assigned to them; neither reaches an inactive customer.
async function operatorForVehicle(kind, operator, vehicleId, db = pool) {
  if (!/^[1-9]\d{0,18}$/.test(String(vehicleId))) throw new OperatorError(400, "Invalid vehicle ID.");
  const { rows: [vehicle] } = await db.query(`SELECT v.id,v.tenant_id,t.customer_type,t.status,t.reseller_id
    FROM vehicles v JOIN tenants t ON t.id=v.tenant_id WHERE v.id=$1`, [vehicleId]);
  const inScope = vehicle && (kind === "platform" || (vehicle.reseller_id != null && String(vehicle.reseller_id) === String(operator.resellerId)));
  // Out-of-scope and missing vehicles are indistinguishable to the caller.
  if (!inScope) throw new OperatorError(404, "Vehicle not found.");
  if (vehicle.status !== "active") throw new OperatorError(409, "This customer account is not active.");
  return kind === "platform"
    ? { actor: "platform", adminId: operator.adminId, tenantId: vehicle.tenant_id, role: "platform_admin", customerType: vehicle.customer_type }
    : { actor: "reseller", adminId: operator.id, resellerId: operator.resellerId, tokenVersion: operator.version,
      tenantId: vehicle.tenant_id, role: "reseller_admin", customerType: vehicle.customer_type };
}

module.exports = { OperatorError, kindOf, actorIds, actorName, operatorForVehicle };
