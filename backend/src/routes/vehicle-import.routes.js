// MIG-01 / MIG-02 / MIG-04 (PO Decision 6): vehicle import for Platform administrators and, for their own
// customers, Reseller administrators. Customers have no import route.
const express = require("express");
const rateLimit = require("express-rate-limit");
const { requirePlatformAuth } = require("../middleware/platform-auth.middleware");
const R = require("../services/resellers");
const imports = require("../services/vehicle-import.service");

function build(kind) {
  const router = express.Router();
  const actor = req => kind === "platform" ? { actor: "platform", adminId: req.platformAuth.adminId }
    : { actor: "reseller", adminId: req.resellerAuth.id, resellerId: req.resellerAuth.resellerId, tokenVersion: req.resellerAuth.version };
  const key = req => kind === "platform" ? `p:${req.platformAuth.adminId}` : `r:${req.resellerAuth.id}`;
  const limit = max => rateLimit({ windowMs: 60000, limit: max, standardHeaders: "draft-7", legacyHeaders: false, keyGenerator: key,
    message: { message: "Too many import requests. Wait a minute and try again." } });
  const run = handler => async (req, res, next) => {
    try { await handler(req, res); } catch (error) {
      if (error instanceof imports.ImportError) {
        return res.status(error.status).json({ message: error.message, ...(error.extra ?? {}) });
      }
      next(error);
    }
  };
  router.use(kind === "platform" ? requirePlatformAuth : R.requireReseller, (req, res, next) => { res.set("Cache-Control", "private, no-store"); next(); });

  router.get("/vehicles/template", (req, res) => {
    res.set("Content-Type", "text/csv; charset=utf-8").set("Content-Disposition", "attachment; filename=\"vehicle-import-template.csv\"");
    res.send(imports.TEMPLATE);
  });
  router.get("/vehicles", run(async (req, res) => res.json({ imports: await imports.list(actor(req), req.query.tenantId), limits: imports.LIMITS })));
  router.post("/vehicles/preview", limit(30), run(async (req, res) => {
    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some(name => !["tenantId", "csv", "xlsx"].includes(name))) {
      return res.status(400).json({ message: "Invalid import request." });
    }
    // WC-10: CSV text or an Excel workbook (base64), exactly one.
    res.json(await imports.preview(actor(req), body.tenantId, { csv: body.csv, xlsx: body.xlsx }));
  }));
  router.post("/vehicles", limit(10), run(async (req, res) => {
    const result = await imports.execute(actor(req), req.body);
    res.status(result.replayed ? 200 : 201).json(result);
  }));
  router.get("/vehicles/:batchId", run(async (req, res) => res.json(await imports.status(actor(req), req.params.batchId))));
  return router;
}

module.exports = { platform: build("platform"), reseller: build("reseller") };
