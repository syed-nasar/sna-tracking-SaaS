import { useEffect, useState } from "react";
import { PageHeader, RefreshButton, StatusBadge } from "../../components/WorkspaceUi";
import { platformApi } from "../../services/api";
import { ReadState } from "./PlatformOperationsUi";
import { date, label, panel, usePlatformRead } from "./platform-operations-data";

// WC-07: email delivery mode, outbox state, the simulated outbox and synthetic template previews.
// Nothing on this page sends email.
const MODES = {
  disabled: ["neutral", "Email is turned off. Invitations use manual activation links."],
  simulated: ["info", "Messages are fully built but never leave the server. Activation links are redacted."],
  smtp: ["positive", "Messages are delivered through the configured SMTP relay."],
  invalid: ["negative", "The email configuration is invalid. Nothing is sent until it is corrected."],
};
const validEmail = data => data && data.status && typeof data.status.mode === "string" && Array.isArray(data.workflows);

function Preview({ workflows }) {
  const [kind, setKind] = useState(workflows[0]?.key ?? "alert");
  const [resellerId, setResellerId] = useState("");
  const [resellers, setResellers] = useState([]);
  const [view, setView] = useState("html");
  const [state, setState] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    platformApi.get("/platform/resellers", { signal: controller.signal })
      .then(({ data }) => { const rows = data?.items; if (Array.isArray(rows)) setResellers(rows); })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    platformApi.get(`/platform/ops/email/previews/${kind}`, { params: resellerId ? { resellerId } : {}, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setState(typeof data?.html === "string" ? { kind, resellerId, data } : { kind, resellerId, error: "The preview is unavailable." }); })
      .catch(error => { if (!controller.signal.aborted) setState({ kind, resellerId, error: error.response?.data?.message || "The preview is unavailable." }); });
    return () => controller.abort();
  }, [kind, resellerId]);
  const current = state?.kind === kind && state?.resellerId === resellerId ? state : null;
  return <section className={panel} aria-labelledby="email-preview-title">
    <h2 id="email-preview-title" className="text-lg font-semibold">Template Previews</h2>
    <p className="text-sm text-muted">Synthetic examples with Pakistan times. No real customer, address or activation link is used.</p>
    <div className="flex flex-wrap items-end gap-3">
      <label className="grid gap-1 text-sm">Email<select className="field-control" value={kind} onChange={event => setKind(event.target.value)}>
        {workflows.map(workflow => <option key={workflow.key} value={workflow.key}>{workflow.label}</option>)}</select></label>
      <label className="grid gap-1 text-sm">Brand<select className="field-control" value={resellerId} onChange={event => setResellerId(event.target.value)}>
        <option value="">SNA Fleet Management</option>
        {resellers.filter(row => row && row.id != null).map(row => <option key={row.id} value={String(row.id)}>{row.display_name ?? `Reseller ${row.id}`}</option>)}</select></label>
      <div className="flex gap-1" role="radiogroup" aria-label="Preview format">
        {[["html", "HTML"], ["text", "Plain Text"]].map(([key, text]) => <button key={key} type="button" role="radio" aria-checked={view === key}
          className="ds-button" data-variant={view === key ? "primary" : "secondary"} onClick={() => setView(key)}>{text}</button>)}
      </div>
    </div>
    {!current && <p className="text-sm text-muted" role="status">Loading preview</p>}
    {current?.error && <p role="alert" className="text-sm text-negative">{current.error}</p>}
    {current?.data && <div className="grid gap-2">
      <p className="text-sm"><span className="text-muted">Subject: </span><strong data-email-subject>{current.data.subject}</strong></p>
      {view === "html"
        ? <iframe title={`${current.data.subject} preview`} className="h-[34rem] w-full rounded-lg border border-line bg-white" sandbox="" srcDoc={current.data.html} />
        : <pre className="max-h-[34rem] overflow-auto whitespace-pre-wrap rounded-lg border border-line p-3 text-sm" aria-label="Plain text email">{current.data.text}</pre>}
    </div>}
  </section>;
}

export default function PlatformEmail() {
  const result = usePlatformRead("/platform/ops/email");
  return <main className="mx-auto max-w-6xl space-y-4 p-4 sm:p-6">
    <PageHeader title="Email Delivery" description="Delivery mode, outbox status and template previews. Nothing here sends email.">
      <RefreshButton busy={result.loading} onRefresh={result.refresh} /></PageHeader>
    <ReadState result={result}>{data => !validEmail(data) ? <p role="alert">Email status is unavailable.</p> : <>
      <section className={panel} aria-labelledby="email-mode-title">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="email-mode-title" className="text-lg font-semibold">Delivery Mode</h2>
          <StatusBadge tone={(MODES[data.status.mode] ?? MODES.invalid)[0]}>{label(data.status.mode)}</StatusBadge>
          {!data.status.realDelivery && <StatusBadge tone="info">No real delivery</StatusBadge>}
        </div>
        <p className="text-sm">{(MODES[data.status.mode] ?? MODES.invalid)[1]}</p>
        <dl className="grid gap-2 text-sm sm:grid-cols-3">
          <div><dt className="text-muted">Ready</dt><dd>{data.status.ready ? "Yes" : "No"}</dd></div>
          <div><dt className="text-muted">Rate limit</dt><dd>{data.status.rateLimitPerMinute} messages per minute</dd></div>
          <div><dt className="text-muted">Simulated messages kept</dt><dd>{data.status.simulatedMessages}</dd></div>
        </dl>
        {data.status.issues.length > 0 && <ul className="list-disc ps-5 text-sm text-negative" aria-label="Configuration issues">
          {data.status.issues.map(issue => <li key={issue}>{issue}</li>)}</ul>}
      </section>
      <section className={panel} aria-labelledby="email-workflows-title">
        <h2 id="email-workflows-title" className="text-lg font-semibold">Workflows</h2>
        <div className="relative overflow-x-auto"><table className="w-full min-w-[44rem] text-left text-sm">
          <caption className="sr-only">Email workflows and outbox status</caption>
          <thead><tr className="text-muted"><th className="p-2">Email</th><th className="p-2">Sent when</th><th className="p-2">Retries and duplicates</th><th className="p-2">Outbox</th></tr></thead>
          <tbody>{data.workflows.map(workflow => <tr key={workflow.key} className="border-t border-line" data-workflow={workflow.key}>
            <td className="p-2 font-semibold">{workflow.label}</td><td className="p-2">{workflow.trigger}</td>
            <td className="p-2">{workflow.retries}. {workflow.deduplication}. {workflow.audit}.</td>
            <td className="p-2">{Object.entries(data.outbox?.[workflow.key] ?? {}).map(([status, total]) => `${label(status)}: ${total}`).join(", ") || "Empty"}</td>
          </tr>)}</tbody></table></div>
      </section>
      {data.status.mode === "simulated" && <section className={panel} aria-labelledby="email-simulated-title">
        <h2 id="email-simulated-title" className="text-lg font-semibold">Simulated Outbox</h2>
        {data.simulated.length === 0 ? <p className="text-sm text-muted">No simulated messages since the server started.</p>
          : <ul className="grid gap-2 text-sm">{data.simulated.map(entry => <li key={entry.messageId} className="rounded-lg border border-line p-3">
            <strong>{entry.subject}</strong> · {date(entry.at)} · {entry.to.length} recipient{entry.to.length === 1 ? "" : "s"}</li>)}</ul>}
      </section>}
      <Preview workflows={data.workflows} />
    </>}</ReadState>
  </main>;
}
