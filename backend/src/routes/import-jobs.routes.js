// C6: staged imports (CSV or Excel) for Platform administrators and, for their own customers, Reseller
// administrators. Customers have no import route. Mounted under /imports/jobs beside the vehicle import.
const express = require("express");
const rateLimit = require("express-rate-limit");
const { requirePlatformAuth } = require("../middleware/platform-auth.middleware");
const R = require("../services/resellers");
const jobs = require("../services/import-jobs.service");

// The import routes accept larger bodies than the application default (32 KB) so that files up to the
// documented limits (CSV 256 KB, Excel 512 KB as base64) can be submitted. The operator is authenticated
// before the body is read, so unauthenticated requests never get the larger limit.
const IMPORT_BODY_LIMIT = "1mb";

function build(kind) {
  const router = express.Router();
  const actor = req => kind === "platform" ? { actor: "platform", adminId: req.platformAuth.adminId }
    : { actor: "reseller", adminId: req.resellerAuth.id, resellerId: req.resellerAuth.resellerId, tokenVersion: req.resellerAuth.version };
  const key = req => kind === "platform" ? `p:${req.platformAuth.adminId}` : `r:${req.resellerAuth.id}`;
  const limit = max => rateLimit({ windowMs: 60000, limit: max, standardHeaders: "draft-7", legacyHeaders: false, keyGenerator: key,
    message: { message: "Too many import requests. Wait a minute and try again." } });
  const run = handler => async (req, res, next) => {
    try { await handler(req, res); } catch (error) {
      if (Number.isInteger(error.status) && error.status < 500) {
        return res.status(error.status).json({ message: error.message, ...(error.extra ?? {}) });
      }
      next(error);
    }
  };
  router.use(kind === "platform" ? requirePlatformAuth : R.requireReseller, (req, res, next) => { res.set("Cache-Control", "private, no-store"); next(); });
  router.get("/", run(async (req, res) => res.json({ catalog: jobs.catalog(actor(req)), jobs: await jobs.list(actor(req), req.query) })));
  router.get("/templates/:entity", run(async (req, res) => {
    const entity = req.params.entity;
    if (!Object.hasOwn(jobs.ENTITIES, entity) || !jobs.ENTITIES[entity].actors.includes(actor(req).actor)) return res.status(404).json({ message: "Template not found." });
    res.set("Content-Type", "text/csv; charset=utf-8").set("Content-Disposition", `attachment; filename="${entity}-import-template.csv"`);
    res.send(jobs.template(entity));
  }));
  // MIG-04 (WC-10): combined rollout and status view across import types, in dependency order.
  router.get("/rollout", run(async (req, res) => res.json(await jobs.rollout(actor(req), req.query))));
  router.post("/preview", limit(30), run(async (req, res) => res.json(await jobs.preview(actor(req), req.body))));
  // Dependency-ordered imports run several types in a row; executions are bounded at 20 per minute per operator.
  router.post("/", limit(20), run(async (req, res) => {
    const result = await jobs.execute(actor(req), req.body);
    res.status(result.replayed ? 200 : 201).json(result);
  }));
  router.post("/:jobId/retry", limit(10), run(async (req, res) => res.json(await jobs.retry(actor(req), req.params.jobId))));
  router.get("/:jobId", run(async (req, res) => res.json(await jobs.status(actor(req), req.params.jobId))));
  return router;
}

// Mount before the application's default JSON parser: authenticate, then parse with the import limit.
function mount(app) {
  const parser = express.json({ limit: IMPORT_BODY_LIMIT });
  const tooLarge = (error, req, res, next) => error?.type === "entity.too.large"
    ? res.status(413).json({ message: "The file is too large to import. Split it into smaller files." }) : next(error);
  app.use(["/api/platform/imports"], requirePlatformAuth, parser, tooLarge);
  app.use(["/api/reseller/imports"], R.requireReseller, parser, tooLarge);
}

module.exports = { platform: build("platform"), reseller: build("reseller"), mount };
