// Step 43.6 MIG-03 and MIG-05: redirection assistance and outbound export for SNA Platform and Reseller administrators.
// Mounted at /api/platform/migration and /api/reseller/migration. Customers have no route here.
const express = require("express");
const rateLimit = require("express-rate-limit");
const { requirePlatformAuth } = require("../middleware/platform-auth.middleware");
const R = require("../services/resellers");
const redirection = require("../services/gps-redirection.service");
const outbound = require("../services/outbound-transfer.service");
const operations = require("../services/gps-redirection-operations.service");
const pool = require("../config/db");

function build(kind) {
  const router = express.Router();
  const scope = req => kind === "platform" ? { adminId: req.platformAuth.adminId }
    : { adminId: req.resellerAuth.id, resellerId: req.resellerAuth.resellerId };
  const run = handler => async (req, res, next) => {
    try { await handler(req, res); }
    catch (error) {
      if (error instanceof redirection.RedirectionError || error instanceof outbound.OutboundError) {
        return res.status(error.status).json({ message: error.message });
      }
      next(error);
    }
  };
  router.use(kind === "platform" ? requirePlatformAuth : R.requireReseller, (req, res, next) => {
    res.set("Cache-Control", "private, no-store"); next();
  });
  router.use(rateLimit({ windowMs: 60000, limit: 60, standardHeaders: "draft-7", legacyHeaders: false,
    keyGenerator: req => kind === "platform" ? `p:${req.platformAuth.adminId}` : `r:${req.resellerAuth.id}`,
    message: { message: "Too many migration requests. Wait a minute and try again." } }));

  // MIG-03: a manual redirection plan for one tracker, and stage-by-stage evidence after the change.
  router.get("/devices/:id/redirection", run(async (req, res) => res.json(await redirection.plan(scope(req), req.params.id, req.query))));
  router.get("/devices/:id/redirection/evidence", run(async (req, res) => {
    const result = await redirection.evidence(scope(req), req.params.id, req.query);
    const details = { deviceId: result.deviceId, direction: result.direction, since: result.since, outcome: result.outcome };
    if (kind === "reseller") {
      await pool.query(`INSERT INTO reseller_audit(reseller_id,reseller_admin_id,action,target_id,lifecycle_details) VALUES($1,$2,'gps_device.redirection_checked',$3,$4::jsonb)`,
        [req.resellerAuth.resellerId, req.resellerAuth.id, req.params.id, JSON.stringify(details)]);
    } else {
      await pool.query(`INSERT INTO platform_audit_logs(platform_admin_id,action,resource_type,resource_id,details) VALUES($1,'gps_device.redirection_checked','gps_device',$2,$3::jsonb)`,
        [req.platformAuth.adminId, req.params.id, JSON.stringify(details)]);
    }
    res.json(result);
  }));

  // MIG-03 / D-22: tracked redirection operations (migration 041). Manual only; each action needs the current revision.
  router.get("/devices/:id/redirection/operations", run(async (req, res) => res.json(await operations.list(scope(req), req.params.id))));
  router.post("/devices/:id/redirection/operations", run(async (req, res) => {
    const result = await operations.start(scope(req), req.params.id, req.body);
    res.status(result.replayed ? 200 : 201).json(result);
  }));
  for (const [path, action] of [["attempted", "attempted"], ["check", "check"], ["cancel", "cancel"], ["fail", "fail"]]) {
    router.post(`/redirection/operations/:operationId/${path}`, run(async (req, res) => res.json(await operations[action](scope(req), req.params.operationId, req.body))));
  }

  // MIG-05: preview, then download each file with the preview's fingerprint.
  router.get("/outbound/preview", run(async (req, res) => res.json(await outbound.preview(scope(req), req.query))));
  router.get("/outbound/export/:file", run(async (req, res) => {
    const file = await outbound.exportFile(scope(req), req.params.file, req.query);
    res.attachment(file.name).type(file.type).send(file.body);
  }));
  return router;
}

module.exports = { platform: build("platform"), reseller: build("reseller") };
