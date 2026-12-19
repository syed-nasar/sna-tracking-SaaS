const express = require("express");
const rateLimit = require("express-rate-limit");
const { requireAuth } = require("../middleware/auth.middleware");
const { authorize } = require("../middleware/authorize.middleware");
const sharing = require("../services/location-sharing");

const id = value => /^[1-9]\d{0,18}$/.test(value ?? "") && BigInt(value) <= 9223372036854775807n ? value : null;
const run = handler => async (req, res, next) => {
  try { await handler(req, res); }
  catch (error) {
    if (error instanceof sharing.SharingError) return res.status(error.status).json({ message: error.message, ...error.extra });
    next(error);
  }
};
const noStore = (req, res, next) => { res.set("Cache-Control", "private, no-store"); next(); };

// Tenant management, mounted under /api/vehicles before the general vehicle routes.
const tenant = express.Router();
const auth = [requireAuth, authorize("vehicles:read"), noStore];
const writes = rateLimit({ windowMs: 60000, limit: 30, standardHeaders: "draft-7", legacyHeaders: false,
  keyGenerator: req => `${req.auth.tenantId}:${req.auth.userId}`, message: { message: "Too many sharing changes. Wait a minute and try again." } });
tenant.get("/sharing-policy", ...auth, run(async (req, res) => res.json(await sharing.policy(req.auth))));
tenant.put("/sharing-policy", ...auth, writes, run(async (req, res) => res.json(await sharing.setPolicy(req.auth, req.body))));
tenant.get("/:id/shares", ...auth, run(async (req, res) => {
  if (!id(req.params.id)) return res.status(400).json({ message: "Invalid vehicle ID." });
  res.json(await sharing.list(req.auth, req.params.id));
}));
tenant.post("/:id/shares", ...auth, writes, run(async (req, res) => {
  if (!id(req.params.id)) return res.status(400).json({ message: "Invalid vehicle ID." });
  res.status(201).json(await sharing.create(req.auth, req.params.id, req.body));
}));
tenant.post("/:id/shares/:shareId/revoke", ...auth, writes, run(async (req, res) => {
  if (!id(req.params.id) || !id(req.params.shareId)) return res.status(400).json({ message: "Invalid location link." });
  res.json(await sharing.revoke(req.auth, req.params.id, req.params.shareId));
}));

// Public recipient access. No SNA account. Tokens travel in request bodies, never in URLs.
// Per-client limits use req.ip; behind a proxy this depends on the AWS-PUB-03 trusted-proxy work.
const publicApi = express.Router();
publicApi.use(noStore, (req, res, next) => { res.set("Referrer-Policy", "no-referrer"); next(); });
const viewLimit = rateLimit({ windowMs: 60000, limit: 30, standardHeaders: "draft-7", legacyHeaders: false,
  message: { message: "Too many requests. Wait a moment and try again." } });
const unlockLimit = rateLimit({ windowMs: 60000, limit: 10, standardHeaders: "draft-7", legacyHeaders: false,
  message: { message: "Too many PIN attempts. Wait a minute and try again." } });
publicApi.post("/view", viewLimit, run(async (req, res) => res.json(await sharing.view(req.body))));
publicApi.post("/unlock", unlockLimit, run(async (req, res) => res.json(await sharing.unlock(req.body))));

module.exports = { tenant, publicApi };
