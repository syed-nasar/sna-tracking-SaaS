
const ROLE_PERMISSIONS = Object.freeze({
  tenant_admin: [
    "vehicles:read",
    "vehicles:write",
    "users:read",
    "users:write",
    "billing:read",
  ],
  manager: [
    "vehicles:read",
    "vehicles:write",
  ],
  viewer: [
    "vehicles:read",
  ],
});

function authorize(permission) {
  return (req, res, next) => {
    if (!req.auth) {
      return res.status(401).json({
        message: "Authentication required",
      });
    }

    const permissions = ROLE_PERMISSIONS[req.auth.role] || [];

    if (!permissions.includes(permission)) {
      return res.status(403).json({
        message: "Insufficient permissions",
      });
    }

    next();
  };
}

// PO Decision 2 (19 December 2026): among tenant users, only a Business Tenant Administrator may
// register new GPS identities. Managers, viewers and Personal Customers may not; Personal
// Customers may still install already authorized devices through the installation route.
// Platform and Reseller administrators register through their own authenticated routes.
function requireGpsRegistration(req, res, next) {
  if (!req.auth) return res.status(401).json({ message: "Authentication required" });
  if (req.auth.role !== "tenant_admin" || req.auth.customerType !== "business") {
    return res.status(403).json({ message: "Only a company administrator can register new GPS devices." });
  }
  next();
}

// PO Decision 3 (19 December 2026): tenant SIM details are visible to Business Tenant Administrators
// and Managers of their own tenant only (read-only in this release). Viewers and Personal Customers have none.
function requireSimRead(req, res, next) {
  if (!req.auth) return res.status(401).json({ message: "Authentication required" });
  if (req.auth.customerType !== "business" || !["tenant_admin", "manager"].includes(req.auth.role)) {
    return res.status(403).json({ message: "SIM details are available to company administrators and managers only." });
  }
  next();
}

module.exports = {
  authorize,
  requireGpsRegistration,
  requireSimRead,  ROLE_PERMISSIONS,
};
