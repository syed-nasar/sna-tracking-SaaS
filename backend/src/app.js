
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");

const healthRoutes = require("./routes/health.routes");
const authRoutes = require("./routes/auth.routes");

const platformAuthRoutes = require("./routes/platform-auth.routes");
const platformTenantRoutes = require("./routes/platform-tenant.routes");
const platformDeviceRoutes = require("./routes/platform-device.routes");
const platformOperationsRoutes = require("./routes/platform-operations.routes");

const vehicleRoutes = require("./routes/vehicle.routes");
const vehicleReports = require("./routes/vehicle-reports.routes");
const resellerRoutes = require("./routes/resellers.routes");
const vehicleImageRoutes = require("./routes/vehicle-image.routes");
const locationSharingRoutes = require("./routes/location-sharing.routes");
const vehicleCommandRoutes = require("./routes/vehicle-commands.routes");

const userRoutes = require("./routes/user.routes");
const fleetRoutes = require("./routes/fleet.routes");
const connectivityRoutes = require("./routes/connectivity.routes");
const billingRoutes = require("./routes/billing.routes");
const alertRoutes = require("./routes/alerts.routes");

const invitationAcceptanceRouter = require("./routes/invitation-acceptance.routes");

const app = express();

app.disable("x-powered-by");

// AWS-PUB-03: trust X-Forwarded-For only from the configured reverse proxies (off by default).
const trustProxy = require("./config/trust-proxy").parseTrustProxy(process.env.TRUST_PROXY);
if (trustProxy) app.set("trust proxy", trustProxy);

// Security headers.
app.use(helmet());

// Allow the localhost alias only in development.
const frontendOrigins = ["http://127.0.0.1:3001"];
if (process.env.NODE_ENV === "development") {
  frontendOrigins.push("http://localhost:3001");
}

app.use(
  cors({
    origin: frontendOrigins,
  })
);

// C6: import routes authenticate first and then accept files up to their documented limits.
require("./routes/import-jobs.routes").mount(app);

// Limit JSON request size.
app.use(express.json({ limit: "32kb" }));

// API routes.
app.use("/api/health", healthRoutes);

app.use(
  "/api/auth/invitations",
  invitationAcceptanceRouter
);

app.use("/api/auth", authRoutes);

app.use("/api/platform/auth", platformAuthRoutes);

app.use("/api/platform/tenants", platformTenantRoutes);

app.use("/api/platform/devices", platformDeviceRoutes);
app.use("/api/platform/ops", platformOperationsRoutes);
app.use("/api/platform/connectivity", connectivityRoutes.platform);
app.use("/api/platform/diagnostics", require("./routes/gps-diagnostics.routes"));
app.use("/api/platform/image-catalog", require("./routes/image-catalog.routes"));
app.use("/api/platform/imports/jobs", require("./routes/import-jobs.routes").platform);
app.use("/api/platform/imports", require("./routes/vehicle-import.routes").platform);
app.use("/api/platform/billing", billingRoutes.platform);
// Step 43.6 MIG-03/MIG-05: redirection assistance and outbound export.
app.use("/api/platform/migration", require("./routes/migration.routes").platform);

// Vehicle image routes are mounted before
// the existing vehicle routes.
app.use("/api/vehicles", vehicleImageRoutes);
app.use("/api/vehicles", locationSharingRoutes.tenant);
app.use("/api/public/location-shares", locationSharingRoutes.publicApi);
app.use("/api/vehicles", vehicleCommandRoutes.vehicles);
app.use("/api/vehicles", require("./routes/vehicle-map-icons.routes").router);
app.use("/api/vehicle-security", vehicleCommandRoutes.security);

app.use("/api/vehicles", vehicleRoutes);
app.use("/api/reports", vehicleReports);
app.use("/api/platform/resellers", resellerRoutes.platform);
// Decision 4: operator vehicle actions under the operator's own identity (before the general reseller router).
const operatorVehicleRoutes = require("./routes/operator-vehicles.routes");
app.use("/api/platform/vehicles", operatorVehicleRoutes.platform);
app.use("/api/reseller/vehicles", operatorVehicleRoutes.reseller);
app.use("/api/reseller/sims", connectivityRoutes.reseller);
// Decision 7: role-based global search for reseller and customer workspaces.
const workspaceSearchRoutes = require("./routes/workspace-search.routes");
app.use("/api/reseller/search", workspaceSearchRoutes.reseller);
// Decision 4: drivers, groups and vehicle fleet details for the reseller's Business customers.
app.use("/api/reseller/customers/:tenantId/fleet", require("./routes/fleet.routes").reseller);
// Decision 6: vehicle import for the reseller's own customers.
app.use("/api/reseller/imports/jobs", require("./routes/import-jobs.routes").reseller);
app.use("/api/reseller/imports", require("./routes/vehicle-import.routes").reseller);
app.use("/api/reseller/migration", require("./routes/migration.routes").reseller);
app.use("/api/search", workspaceSearchRoutes.tenant);
app.use("/api/reseller", resellerRoutes.reseller);
app.use("/api/brands", resellerRoutes.publicApi);
app.use("/api/tenant-brand", resellerRoutes.tenant);

app.use("/api/users", userRoutes);
app.use("/api/fleet", fleetRoutes);
app.use("/api/fuel", require("./routes/fuel.routes"));
app.use("/api/connectivity", connectivityRoutes.tenant);
app.use("/api/billing", billingRoutes.tenant);
app.use("/api/alerts", alertRoutes.tenant);
app.use("/api/platform/alerts", alertRoutes.platform);
app.use("/api/telemetry/traccar", alertRoutes.source);

// Unknown API endpoint.
app.use((req, res) => {
  return res.status(404).json({
    message: "Endpoint not found",
  });
});

// Centralized error handler.
app.use((error, req, res, next) => {
  if (error.type === "entity.too.large") {
    return res.status(413).json({
      message: "Request body too large",
    });
  }

  if (
    error instanceof SyntaxError &&
    error.status === 400
  ) {
    return res.status(400).json({
      message: "Invalid JSON request body",
    });
  }

  console.error("Unhandled API error:", error.code || error.name);
  return res.status(500).json({
    message: "Internal server error",
  });
});

module.exports = app;
