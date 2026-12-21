// WC-09: command-line history retention for operators. Dry run by default.
//   node src/scripts/run-history-retention.js                 -> dry run of history summaries
//   node src/scripts/run-history-retention.js --enforce       -> deletes only with HISTORY_RETENTION_ENFORCEMENT=enabled
// Options: --batch-size=500 --max-batches=20. Raw GPS positions stay with the tracking provider and are not touched.
require("dotenv").config({ quiet: true });
const pool = require("../config/db");
const { runRetention } = require("../services/history-summaries");

async function main() {
  const args = process.argv.slice(2);
  const option = (name, fallback) => { const found = args.find(a => a.startsWith(`--${name}=`)); return found ? Number(found.split("=")[1]) : fallback; };
  const result = await runRetention({ job: "history_summaries", mode: args.includes("--enforce") ? "enforce" : "dry_run",
    batchSize: option("batch-size", 500), maxBatches: option("max-batches", 20) });
  console.log(JSON.stringify({ run: result.id, mode: result.mode, status: result.status, cutoff: result.cutoff,
    examined: result.examined, deleted: result.deleted, batches: result.batches }, null, 2));
}
main().catch(error => { console.error("Retention run failed:", error.message); process.exitCode = 1; }).finally(() => pool.end());
