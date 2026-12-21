import { useEffect, useState } from "react";
import { Button, StateNotice, StatusBadge } from "./WorkspaceUi";
import { formatCount, formatTimestamp } from "./design-system-format";

// MIG-04 (WC-10): combined migration rollout view across all import types, in dependency order. Read-only:
// retries stay on each import's report, and tracker connection states stay with the GPS provider.
const STATE = {
  not_started: ["Not started", "neutral"], in_progress: ["In progress", "neutral"], complete: ["Complete", "positive"],
  partial: ["Partly imported", "caution"], failed: ["Failed", "negative"], outside_customer_scope: ["Platform-wide", "neutral"],
};
const PROVISIONING = { pending: "awaiting verification", processing: "verifying", retry: "verification retry", provisioned: "verified",
  failed: "verification failed", conflict: "conflict", legacy: "legacy" };
const validRollout = data => data && Array.isArray(data.stages) && data.summary && Array.isArray(data.history);

export default function MigrationRollout({ client, base, customers = [], version = 0, onOpenJob }) {
  const [customerId, setCustomerId] = useState("");
  const [state, setState] = useState({ loading: true });

  useEffect(() => {
    let current = true;
    client.get(`${base}/rollout`, { params: customerId ? { tenantId: customerId } : {} })
      .then(({ data }) => { if (current) setState(validRollout(data) ? { data } : { error: "The rollout view is unavailable." }); })
      .catch(error => { if (current) setState({ error: error.response?.data?.message || "The rollout view is unavailable." }); });
    return () => { current = false; };
  }, [client, base, customerId, version]);

  const data = state.data;
  return <section className="grid min-w-0 grid-cols-1 gap-3 rounded-panel border border-line bg-panel p-4" aria-labelledby="migration-rollout-title">
    <div className="flex flex-wrap items-end justify-between gap-2">
      <div className="min-w-0">
        <h2 id="migration-rollout-title" className="text-lg font-semibold">Migration Rollout</h2>
        <p className="text-sm text-muted">Every import type in dependency order: import records that others depend on first. Rows whose dependency was missing stay failed so you can retry them after importing it.</p>
      </div>
      <label className="grid min-w-0 gap-1 text-sm font-medium">Customer
        <select className="w-full min-w-0 rounded-control border border-line bg-raised p-2" value={customerId}
          onChange={event => { setCustomerId(event.target.value); setState({ loading: true }); }}>
          <option value="">All customers</option>
          {customers.map(row => <option key={row.id} value={String(row.id)}>{row.name}</option>)}
        </select>
      </label>
    </div>
    {state.loading && <StateNotice loading>Loading rollout</StateNotice>}
    {state.error && <StateNotice error>{state.error}</StateNotice>}
    {data && <>
      <p className="text-sm" role="status" aria-label="Rollout summary">
        <strong>{data.summary.percentComplete}%</strong> of {formatCount(data.summary.rows, "row")} imported: {data.summary.succeeded} imported,
        {" "}{data.summary.failed} failed, {data.summary.pending} pending. {data.summary.complete} of {formatCount(data.summary.stages, "stage")} complete
        {data.summary.partial ? `, ${data.summary.partial} partly imported` : ""}{data.summary.retryableJobs ? `; ${formatCount(data.summary.retryableJobs, "import")} can be retried` : ""}.
      </p>
      <ol className="grid gap-2" aria-label="Rollout stages">{data.stages.map(stage => {
        const [label, tone] = STATE[stage.state] ?? [stage.state, "neutral"];
        return <li key={stage.entity} className="grid min-w-0 gap-1 border-t border-line pt-2 text-sm" data-rollout-stage={stage.entity} data-rollout-state={stage.state}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{stage.order}. {stage.label}</span>
            <StatusBadge tone={tone}>{label}</StatusBadge>
            {stage.state !== "outside_customer_scope" && <span className="text-muted">
              {formatCount(stage.jobs ?? 0, "import")} · {stage.succeeded}/{stage.total} imported{stage.failed ? ` · ${stage.failed} failed` : ""}{stage.pending ? ` · ${stage.pending} pending` : ""}
              {stage.retryable ? ` · ${stage.retryable} retryable` : ""}{stage.lastActivity ? ` · last ${formatTimestamp(stage.lastActivity)}` : ""}</span>}
          </div>
          {stage.state === "outside_customer_scope" && <p className="text-muted">Platform-wide records; not filtered by customer.</p>}
          {stage.dependsOn?.length > 0 && <p className="text-xs text-muted">Depends on: {stage.dependsOn.map(key => data.stages.find(item => item.entity === key)?.label ?? key).join(", ")}</p>}
          {stage.dependencyWarning && <p className="text-caution">{stage.dependencyWarning}</p>}
          {stage.trackersInstalled != null && <p className="text-muted">{formatCount(stage.trackersInstalled, "tracker")} installed by vehicle imports. {stage.connectivity}</p>}
          {stage.provisioning && <p className="text-muted">Imported trackers: {Object.entries(stage.provisioning).map(([key, count]) => `${count} ${PROVISIONING[key] ?? key}`).join(", ")}.</p>}
          {stage.recentErrors?.length > 0 && <ul className="grid gap-1" aria-label={`${stage.label} failed rows`}>{stage.recentErrors.map(item =>
            <li key={`${item.jobId}-${item.rowNumber}`} className="flex flex-wrap items-center gap-2 text-negative">
              <span className="min-w-0 break-words">Import {item.jobId}, row {item.rowNumber}{item.customer ? ` (${item.customer.name})` : ""}: {item.error}</span>
              {onOpenJob && <Button variant="secondary" onClick={() => onOpenJob(item.jobId)} aria-label={`Open import report ${item.jobId} for row ${item.rowNumber}`}>Open Report</Button>}
            </li>)}</ul>}
        </li>;
      })}</ol>
      <details className="text-sm">
        <summary className="cursor-pointer font-medium">Rollout history ({data.history.length})</summary>
        {!data.history.length ? <p className="text-muted">No imports yet.</p> : <ul className="mt-2 grid gap-1">{data.history.map(item =>
          <li key={`${item.kind}-${item.id}-${item.createdAt}`}>{formatTimestamp(item.createdAt)}: {item.label} {item.action === "retried" ? "retried" : "imported"}
            {item.customer ? ` for ${item.customer.name}` : ""}: {item.succeeded} imported{item.failed ? `, ${item.failed} failed` : ""} ({item.by === "platform" ? "SNA Platform" : "Reseller"})</li>)}</ul>}
      </details>
    </>}
  </section>;
}
