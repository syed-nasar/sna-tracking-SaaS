const express = require("express");
const rateLimit = require("express-rate-limit");
const { requireAuth } = require("../middleware/auth.middleware");
const { authorize } = require("../middleware/authorize.middleware");
const commands = require("../services/vehicle-commands");

const id = value => /^[1-9]\d{0,18}$/.test(value ?? "") && BigInt(value) <= 9223372036854775807n ? value : null;
const run = handler => async (req, res, next) => {
  try { await handler(req, res); }
  catch (error) {
    if (error instanceof commands.CommandError) return res.status(error.status).json({ message: error.message, ...error.extra });
    next(error);
  }
};
const auth = [requireAuth, authorize("vehicles:read"), (req, res, next) => { res.set("Cache-Control", "private, no-store"); next(); }];
const perUser = (limit, windowMs, message) => rateLimit({ windowMs, limit, standardHeaders: "draft-7", legacyHeaders: false,
  keyGenerator: req => `${req.auth.tenantId}:${req.auth.userId}`, message: { message } });

// Mounted under /api/vehicles before the general vehicle routes.
const vehicles = express.Router();
vehicles.get("/:id/commands", ...auth, run(async (req, res) => {
  if (!id(req.params.id)) return res.status(400).json({ message: "Invalid vehicle ID." });
  res.json(await commands.list(req.auth, req.params.id));
}));
// Five command requests per user per ten minutes; the override exists only for disposable test runs.
const commandLimit = Number.parseInt(process.env.VEHICLE_COMMAND_RATE_LIMIT ?? "", 10) || 5;
vehicles.post("/:id/commands", ...auth, perUser(commandLimit, 10 * 60000, "Too many vehicle commands. Wait before trying again."),
  run(async (req, res) => {
    if (!id(req.params.id)) return res.status(400).json({ message: "Invalid vehicle ID." });
    const result = await commands.request(req.auth, req.params.id, req.body,
      { idempotency: req.get("Idempotency-Key"), reauth: req.get("X-Reauthentication") });
    res.status(result.replayed ? 200 : 201).json(result);
  }));
vehicles.post("/:id/commands/:commandId/resolution", ...auth, perUser(20, 60000, "Too many changes. Wait a minute and try again."),
  run(async (req, res) => {
    if (!id(req.params.id) || !id(req.params.commandId)) return res.status(400).json({ message: "Invalid command." });
    res.json(await commands.resolve(req.auth, req.params.id, req.params.commandId, req.body, { reauth: req.get("X-Reauthentication") }));
  }));

// Mounted at /api/vehicle-security.
const security = express.Router();
security.post("/reauthenticate", ...auth, perUser(5, 60000, "Too many attempts. Wait a minute and try again."),
  run(async (req, res) => res.json(await commands.reauthenticate(req.auth, req.body))));
security.get("/manager-permissions", ...auth, run(async (req, res) => res.json(await commands.managerPermissions(req.auth))));
security.put("/manager-permissions/:userId", ...auth, perUser(20, 60000, "Too many permission changes."),
  run(async (req, res) => {
    if (!id(req.params.userId)) return res.status(400).json({ message: "Invalid user ID." });
    res.json(await commands.setPermission(req.auth, req.params.userId, req.body));
  }));
// Customer consent for provider-initiated commands, and the simulated notification inbox.
security.get("/provider-consent", ...auth, run(async (req, res) => res.json(await commands.consent(req.auth))));
security.put("/provider-consent", ...auth, perUser(20, 60000, "Too many changes."),
  run(async (req, res) => res.json(await commands.setConsent(req.auth, req.body))));
security.get("/notifications", ...auth, run(async (req, res) => res.json(await commands.notifications(req.auth))));

module.exports = { vehicles, security };
