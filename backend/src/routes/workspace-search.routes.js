// PO Decision 7: global search for customer (/api/search) and reseller (/api/reseller/search) workspaces.
// A read-only POST keeps identifier searches out of URL-based access logs, as on the Platform. The JSON
// shape matches the Platform search so web and future mobile clients share one contract.
const express = require("express");
const { rateLimit } = require("express-rate-limit");
const { requireAuth } = require("../middleware/auth.middleware");
const { authorize } = require("../middleware/authorize.middleware");
const R = require("../services/resellers");
const { searchTenant, searchReseller } = require("../services/workspace-search.service");

const limit = keyGenerator => rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: "draft-7", legacyHeaders: false,
  keyGenerator, message: { message: "Too many searches. Try again shortly." } });
const respond = search => async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  try { res.json({ data: await search(req) }); }
  catch (error) {
    if (error.status === 400) return res.status(400).json({ message: error.message });
    console.error("Workspace search failed:", error.code || error.name);
    res.status(503).json({ message: "Search is temporarily unavailable." });
  }
};

const tenant = express.Router();
tenant.post("/", requireAuth, authorize("vehicles:read"), limit(req => `u:${req.auth.userId}`),
  respond(req => searchTenant(req.auth, req.body?.query)));

const reseller = express.Router();
reseller.post("/", R.requireReseller, limit(req => `r:${req.resellerAuth.id}`),
  respond(req => searchReseller(req.resellerAuth, req.body?.query)));

module.exports = { tenant, reseller };
