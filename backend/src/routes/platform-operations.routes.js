const express = require("express");
const { requirePlatformAuth } = require("../middleware/platform-auth.middleware");
const { respondError } = require("../services/gps-inventory.service");
const operations = require("../services/platform-operations.service");
const { audit } = require("../services/platform-audit.service");
const { vehicleDirectory } = require("../services/platform-vehicles.service");
const { search } = require("../services/platform-search.service");
const { rateLimit } = require("express-rate-limit");

const router=express.Router();
router.use(requirePlatformAuth);
// A read-only POST keeps identifier searches out of URL-based access logs.
router.post("/search", rateLimit({
  windowMs: 60_000, limit: 90, standardHeaders: "draft-7", legacyHeaders: false,
  keyGenerator: req => String(req.platformAuth.adminId),
  message: { message: "Too many searches. Try again shortly." },
}), async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  try { res.json({ data: await search(req.body?.query) }); }
  catch (error) {
    if (error.status === 400) return res.status(400).json({ message: error.message });
    res.status(503).json({ message: "Search is temporarily unavailable." });
  }
});
for (const [path,operation] of Object.entries({
  "/summary":operations.summary,"/health":operations.health,"/signals":operations.signals,
  "/provisioning":operations.provisioning,"/invitations":operations.invitations,"/audit":audit,"/vehicles":vehicleDirectory,
})) {
  router.get(path,async(req,res)=>{
    res.set("Cache-Control","private, no-store");
    try { res.json(await operation(req.query)); } catch (error) { respondError(res,error); }
  });
}
module.exports=router;
