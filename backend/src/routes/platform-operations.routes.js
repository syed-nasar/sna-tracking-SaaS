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
// WC-07: email delivery status, the simulated outbox and synthetic template previews. Read-only; nothing is sent.
const mail = require("../services/mail");
const { PREVIEWS } = require("../services/email-content");
const { emailBrand } = require("../services/brand-mail");
const { renderEmail } = require("../services/email-templates");
const pool = require("../config/db");
const WORKFLOWS = [
  { key: "alert", label: "Alert notification", trigger: "An alert for a vehicle when the user turned email alerts on", outbox: "alert_email_delivery" },
  { key: "company_invitation", label: "Customer user invitation", trigger: "Platform, reseller or company administrator invites a user", outbox: "company_invitation_email" },
  { key: "reseller_invitation", label: "Reseller administrator invitation", trigger: "Platform invites a reseller administrator", outbox: "reseller_invitation_email" },
];
router.get("/email", async (_req, res) => {
  res.set("Cache-Control", "private, no-store");
  try {
    const outbox = {};
    for (const workflow of WORKFLOWS) {
      const { rows } = await pool.query(`SELECT status,count(*)::int AS total FROM ${workflow.outbox} GROUP BY status ORDER BY status`);
      outbox[workflow.key] = Object.fromEntries(rows.map(row => [row.status, row.total]));
    }
    res.json({ status: mail.emailStatus(), workflows: WORKFLOWS.map(({ outbox: _table, ...workflow }) => ({ ...workflow,
      retries: "Up to 5 attempts with exponential back-off for temporary failures", deduplication: "One outbox row and a fixed Message-ID per notification",
      audit: workflow.key === "alert" ? "Delivery status on the outbox row" : "Queued and attempted deliveries are audited" })),
    outbox, simulated: mail.emailMode() === "simulated" ? mail.simulatedMessages() : [] });
  } catch (error) { respondError(res, error); }
});
router.get("/email/previews/:kind", async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  const build = Object.hasOwn(PREVIEWS, req.params.kind) ? PREVIEWS[req.params.kind] : null;
  if (!build) return res.status(404).json({ message: "Unknown email template." });
  const resellerId = req.query.resellerId;
  if (resellerId !== undefined && (typeof resellerId !== "string" || !/^[1-9]\d{0,17}$/.test(resellerId))) {
    return res.status(400).json({ message: "Choose a valid reseller brand." });
  }
  try {
    const { brand, logo } = await emailBrand(resellerId ?? null);
    const message = build(brand.name ?? null);
    const rendered = renderEmail(message.template, brand);
    // The preview inlines the logo; delivered email attaches it by Content-ID instead.
    const html = logo ? rendered.html.replace("cid:sna-brand-logo", "data:image/png;base64," + logo.content.toString("base64")) : rendered.html;
    res.json({ kind: req.params.kind, subject: message.subject, html, text: rendered.text, synthetic: true });
  } catch (error) { respondError(res, error); }
});
// WC-09: history retention policy, recent runs and a dry-run preview. Enforcement is never triggered over HTTP.
const historySummaries = require("../services/history-summaries");
router.get("/retention", async (_req, res) => {
  res.set("Cache-Control", "private, no-store");
  try { res.json(await historySummaries.retentionOverview()); } catch (error) { respondError(res, error); }
});
router.post("/retention/preview", rateLimit({ windowMs: 60_000, limit: 6, standardHeaders: "draft-7", legacyHeaders: false,
  keyGenerator: req => String(req.platformAuth.adminId), message: { message: "Too many retention previews. Try again shortly." } }), async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  try {
    if (req.body?.job !== "history_summaries") return res.status(400).json({ message: "Only history summaries can be previewed here." });
    res.json(await historySummaries.runRetention({ job: "history_summaries", mode: "dry_run", adminId: req.platformAuth.adminId }));
  } catch (error) {
    if (error instanceof historySummaries.SummaryError) return res.status(error.status).json({ message: error.message });
    respondError(res, error);
  }
});
module.exports=router;
