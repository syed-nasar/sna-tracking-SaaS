const express = require("express");
const pool = require("../config/db");

const router = express.Router();

// Liveness: the process is serving requests. It never touches dependencies.
router.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    service: "SNA Fleet Management API",
    status: "running",
    timestamp: new Date().toISOString(),
  });
});

// Readiness (Batch F): the database answers within two seconds. Traccar and email are deliberately not
// part of readiness: their unavailability degrades features without making the API unable to serve.
// The response carries no host, error or version detail.
const READY_TIMEOUT_MS = 2000;
router.get("/ready", async (req, res) => {
  res.set("Cache-Control", "no-store");
  let timer;
  try {
    await Promise.race([
      pool.query("SELECT 1"),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("timeout")), READY_TIMEOUT_MS); }),
    ]);
    res.status(200).json({ status: "ready", checks: { database: "ok" }, timestamp: new Date().toISOString() });
  } catch {
    res.status(503).json({ status: "unavailable", checks: { database: "unavailable" }, timestamp: new Date().toISOString() });
  } finally {
    clearTimeout(timer);
  }
});

module.exports = router;
