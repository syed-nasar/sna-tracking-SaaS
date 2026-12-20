// GPS-TRACE-01: Platform-only diagnostics that are not tied to one customer, such as connections from
// identifiers the provider could not match to a registered device. Vehicle-scoped captures live under
// the operator vehicle routes so Platform and Reseller scope rules are shared.
const express = require("express");
const { requirePlatformAuth } = require("../middleware/platform-auth.middleware");
const diagnostics = require("../services/gps-diagnostics.service");

const router = express.Router();
router.use(requirePlatformAuth, (req, res, next) => { res.set("Cache-Control", "private, no-store"); next(); });
router.get("/unknown-devices", async (req, res, next) => {
  try { res.json(await diagnostics.unknownDevices(req.platformAuth)); } catch (error) { next(error); }
});

module.exports = router;
