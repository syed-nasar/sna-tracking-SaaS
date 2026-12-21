import { useState } from "react";
import { Button, StatusBadge } from "../../components/WorkspaceUi";
import { platformApi } from "../../services/api";
import { date, label, panel, usePlatformRead } from "./platform-operations-data";

// WC-09: history retention policy, stored summaries and runs. Only a dry-run preview can be started here;
// enforcement is disabled by default and runs from the command line only when explicitly enabled.
const valid = data => data && data.policy && data.summaries && Array.isArray(data.runs);
const size = bytes => bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MiB` : `${Math.round(bytes / 1024)} KiB`;

export default function HistoryRetentionPanel() {
  const result = usePlatformRead("/platform/ops/retention");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  async function preview() {
    setBusy(true); setMessage(null);
    try {
      const { data } = await platformApi.post("/platform/ops/retention/preview", { job: "history_summaries" });
      setMessage({ text: `Dry run complete: ${data.examined} summaries are older than the ${date(data.cutoff)} cutoff. Nothing was deleted.` });
      result.refresh();
    } catch (error) { setMessage({ error: true, text: error.response?.data?.message || "The preview could not run." }); }
    finally { setBusy(false); }
  }
  const data = result.data;
  return <section className={panel} aria-labelledby="retention-title">
    <div className="flex flex-wrap items-center gap-2">
      <h2 id="retention-title" className="font-semibold">History Retention</h2>
      {valid(data) && <StatusBadge tone={data.policy.enforcement === "enabled" ? "caution" : "info"}>
        {data.policy.enforcement === "enabled" ? "Enforcement enabled" : "Dry run only"}</StatusBadge>}
    </div>
    {result.error && <p role="alert" className="text-sm text-negative">Retention status is unavailable.</p>}
    {valid(data) && <>
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        <div><dt className="text-muted">Raw GPS and playback</dt><dd>{data.policy.rawDays} days, kept by the tracking provider</dd></div>
        <div><dt className="text-muted">Trip and stop summaries</dt><dd>{data.policy.summaryMonths} months</dd></div>
        <div><dt className="text-muted">Stored summaries</dt><dd>{data.summaries.rows} rows · {size(data.summaries.bytes)}{data.summaries.oldestDay ? ` · oldest ${data.summaries.oldestDay}` : ""}</dd></div>
        <div><dt className="text-muted">Summary capture</dt><dd>{label(data.policy.capture)}</dd></div>
      </dl>
      {data.policy.issues.length > 0 && <ul className="list-disc ps-5 text-sm text-negative">{data.policy.issues.map(issue => <li key={issue}>{issue}</li>)}</ul>}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" disabled={busy} onClick={() => void preview()}>Preview Retention</Button>
        {message && <p role={message.error ? "alert" : "status"} className={`text-sm ${message.error ? "text-negative" : "text-muted"}`}>{message.text}</p>}
      </div>
      {data.runs.length > 0 && <ul className="grid gap-1 text-sm" aria-label="Recent retention runs">{data.runs.map(run => <li key={run.id}>
        {date(run.startedAt)} · {label(run.job)} · {run.mode === "dry_run" ? "Dry run" : "Enforce"} · {label(run.status)} · {run.examined} examined, {run.deleted} deleted</li>)}</ul>}
    </>}
  </section>;
}
