import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import AppShell from "../components/AppShell";
import { resellerGroups } from "../components/workspace-navigation";
import { Button, PageHeader, StateNotice, StatusBadge } from "../components/WorkspaceUi";
import { formatCount, formatTimestamp } from "../components/design-system-format";
import { useAuth } from "../context/auth-context";
import { platformApi, resellerApi } from "../services/api";

// C6: staged imports (CSV or Excel) for Platform and Reseller administrators. Preview writes nothing; Import
// applies each row through the same rules as the manual action and keeps its outcome, so failed rows can be
// retried after fixing their cause. Vehicles keep their all-or-nothing import on the customer page.
const JOB_STATUS = { completed: ["Completed", "positive"], completed_with_errors: ["Completed with errors", "caution"], processing: ["Processing", "neutral"] };
const ROW_STATUS = { succeeded: ["Imported", "positive"], failed: ["Failed", "negative"], pending: ["Pending", "neutral"], ready: ["Ready", "positive"], error: ["Error", "negative"] };
const STEP_LABELS = { vehicles: "Vehicles (customer page)" };
const newKey = () => `import-${crypto.randomUUID().replaceAll("-", "")}`;
const message = (error, fallback) => error.response?.data?.message || fallback;

function toBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function Rows({ rows, columns, report = false }) {
  return <div className="overflow-x-auto">
    <table className="min-w-full text-left text-sm">
      <thead className="bg-raised text-muted"><tr>
        <th className="p-2 font-medium" scope="col">Row</th>
        <th className="p-2 font-medium" scope="col">Status</th>
        {columns.map(column => <th key={column} className="p-2 font-medium" scope="col">{column}</th>)}
        <th className="p-2 font-medium" scope="col">{report ? "Outcome" : "Problems"}</th>
      </tr></thead>
      <tbody>{rows.map(row => {
        const [label, tone] = ROW_STATUS[row.status] ?? [row.status, "neutral"];
        return <tr key={row.rowNumber} className="border-t border-line align-top">
          <td className="p-2">{row.rowNumber}</td>
          <td className="p-2"><StatusBadge tone={tone}>{label}</StatusBadge></td>
          {columns.map(column => <td key={column} className="max-w-48 break-words p-2">{Array.isArray(row.values?.[column]) ? row.values[column].join("; ") : String(row.values?.[column] ?? "")}</td>)}
          <td className="p-2">{report ? (row.error ?? (row.resultId ? `Record ${row.resultId}${row.attempts > 1 ? ` after ${row.attempts} attempts` : ""}` : "")) : row.errors?.join(" ")}</td>
        </tr>;
      })}</tbody>
    </table>
  </div>;
}

export function DataImportPanel({ kind }) {
  const client = kind === "platform" ? platformApi : resellerApi;
  const base = `/${kind}/imports/jobs`;
  const [catalog, setCatalog] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [entity, setEntity] = useState("");
  const [customers, setCustomers] = useState([]);
  const [customerId, setCustomerId] = useState("");
  const [file, setFile] = useState(null);
  const [mapping, setMapping] = useState({});
  const [detected, setDetected] = useState(null);
  const [preview, setPreview] = useState(null);
  const [key, setKey] = useState(null);
  const [report, setReport] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion(value => value + 1), []);

  useEffect(() => {
    let current = true;
    client.get(base).then(({ data }) => {
      if (!current) return;
      setCatalog(data?.catalog ?? null); setJobs(Array.isArray(data?.jobs) ? data.jobs : []);
    }).catch(error => { if (current) setNotice({ error: true, text: message(error, "Imports are unavailable.") }); });
    return () => { current = false; };
  }, [client, base, version]);
  useEffect(() => {
    let current = true;
    const request = kind === "platform" ? client.get("/platform/devices/inventory/tenants", { params: { q: "" } })
      : client.get("/reseller/customers", { params: { status: "active", limit: 100 } });
    request.then(({ data }) => { if (current) setCustomers(kind === "platform" ? (Array.isArray(data) ? data : []) : (data?.items ?? []).map(row => ({ ...row, customerType: row.customer_type }))); })
      .catch(() => { if (current) setCustomers([]); });
    return () => { current = false; };
  }, [client, kind]);

  const definition = useMemo(() => catalog?.entities.find(item => item.key === entity) ?? null, [catalog, entity]);
  const columns = definition?.columns.map(column => column.name) ?? [];
  const eligibleCustomers = definition?.businessOnly ? customers.filter(row => row.customerType === "business") : customers;
  const reset = () => { setPreview(null); setReport(null); setDetected(null); setMapping({}); setNotice(null); };

  async function chooseFile(event) {
    const chosen = event.target.files?.[0];
    reset();
    if (!chosen) { setFile(null); return; }
    const excel = /\.xlsx$/i.test(chosen.name);
    if (!excel && !/\.csv$/i.test(chosen.name)) { setFile(null); setNotice({ error: true, text: "Choose a CSV file or an Excel workbook (.xlsx)." }); return; }
    const limit = excel ? catalog.limits.xlsxBytes : catalog.limits.csvBytes;
    if (chosen.size > limit) { setFile(null); setNotice({ error: true, text: `The file is larger than ${limit / 1024} KB. Split it into smaller imports.` }); return; }
    setFile({ name: chosen.name, format: excel ? "xlsx" : "csv", content: excel ? toBase64(await chosen.arrayBuffer()) : await chosen.text() });
  }
  const body = () => ({ entity, format: file.format, content: file.content, fileName: file.name,
    ...(definition.scope === "tenant" && { tenantId: customerId }),
    ...(Object.keys(mapping).length && { mapping }) });
  async function runPreview() {
    setBusy(true); setNotice(null); setReport(null); setPreview(null);
    try {
      const { data } = await client.post(`${base}/preview`, body());
      setPreview(data); setKey(newKey()); setDetected(null);
    } catch (error) {
      const data = error.response?.data;
      if (Array.isArray(data?.detectedColumns)) {
        setDetected(data.detectedColumns);
        setMapping(current => Object.fromEntries(data.detectedColumns.map(name => [name,
          current[name] !== undefined ? current[name] : columns.includes(name.trim().toLowerCase().replace(/[\s-]+/g, "_")) ? name.trim().toLowerCase().replace(/[\s-]+/g, "_") : null])));
      }
      setNotice({ error: true, text: message(error, "The file could not be checked.") });
    } finally { setBusy(false); }
  }
  async function runImport() {
    setBusy(true); setNotice(null);
    try {
      const { data } = await client.post(base, { ...body(), idempotencyKey: key, fingerprint: preview.fingerprint });
      setReport(data); setPreview(null); refresh();
      setNotice({ text: data.summary.failed ? `${data.summary.succeeded} of ${formatCount(data.summary.total, "row")} imported. Fix the failed rows' cause, then retry them.` : `${formatCount(data.summary.succeeded, "row")} imported.` });
    } catch (error) {
      if (error.response?.data?.preview) setPreview(current => ({ ...current, ...error.response.data.preview }));
      setNotice({ error: true, text: message(error, "The import could not be completed. Retry with the same file to continue safely.") });
    } finally { setBusy(false); }
  }
  async function openJob(id) {
    setBusy(true); setNotice(null);
    try { const { data } = await client.get(`${base}/${id}`); setReport(data); setPreview(null); }
    catch (error) { setNotice({ error: true, text: message(error, "The import report is unavailable.") }); }
    finally { setBusy(false); }
  }
  async function retry(id) {
    setBusy(true); setNotice(null);
    try {
      const { data } = await client.post(`${base}/${id}/retry`, {});
      setReport(data); refresh();
      setNotice({ text: data.summary.failed ? `${formatCount(data.summary.failed, "row")} still failed.` : "All rows are now imported." });
    } catch (error) { setNotice({ error: true, text: message(error, "The failed rows could not be retried.") }); }
    finally { setBusy(false); }
  }
  async function template() {
    try {
      const { data } = await client.get(`${base}/templates/${entity}`, { responseType: "blob" });
      const url = URL.createObjectURL(data);
      Object.assign(document.createElement("a"), { href: url, download: `${entity}-import-template.csv` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { setNotice({ error: true, text: message(error, "The template could not be downloaded.") }); }
  }

  if (!catalog) return notice ? <StateNotice error>{notice.text}</StateNotice> : <StateNotice loading>Loading imports</StateNotice>;
  const ready = entity && file && (definition?.scope !== "tenant" || customerId);
  const reportColumns = report ? Object.keys(report.rows[0]?.values ?? {}) : [];
  return <div className="grid min-w-0 grid-cols-1 gap-4">
    <section className="grid min-w-0 grid-cols-1 gap-3 rounded-panel border border-line bg-panel p-4" aria-label="Import order">
      <h2 className="text-lg font-semibold">Recommended order</h2>
      <p className="text-sm text-muted">Import records that others depend on first. A row whose dependency is missing is reported in the preview, or kept as failed so you can retry it after importing the dependency.</p>
      <ol className="flex flex-wrap gap-2 text-sm">{catalog.order.filter(key => key === "vehicles" || catalog.entities.some(item => item.key === key)).map((key, index) =>
        <li key={key} className="rounded-control border border-line px-2 py-1">{index + 1}. {STEP_LABELS[key] ?? catalog.entities.find(item => item.key === key)?.label}</li>)}</ol>
    </section>
    <section className="grid min-w-0 grid-cols-1 gap-3 rounded-panel border border-line bg-panel p-4" aria-label="New import">
      <h2 className="text-lg font-semibold">New Import</h2>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <label className="grid min-w-0 gap-1 text-sm font-medium">What to import
          <select className="w-full min-w-0 rounded-control border border-line bg-raised p-2" value={entity} onChange={event => { setEntity(event.target.value); setCustomerId(""); reset(); }}>
            <option value="">Choose a record type</option>
            {catalog.entities.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
          </select>
        </label>
        {definition?.scope === "tenant" && <label className="grid min-w-0 gap-1 text-sm font-medium">Customer
          <select className="w-full min-w-0 rounded-control border border-line bg-raised p-2" value={customerId} onChange={event => { setCustomerId(event.target.value); reset(); }}>
            <option value="">Choose an active customer</option>
            {eligibleCustomers.map(row => <option key={row.id} value={String(row.id)}>{row.name}</option>)}
          </select>
        </label>}
        <label className="grid min-w-0 gap-1 text-sm font-medium">File (CSV or Excel .xlsx)
          <input type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={event => void chooseFile(event)}
            className="w-full min-w-0 rounded-control border border-line bg-raised p-2" />
        </label>
      </div>
      {definition && <p className="text-sm text-muted">Columns: {definition.columns.map(column => column.required ? `${column.name} (required)` : column.name).join(", ")}.
        {definition.dependsOn.length > 0 && ` Import ${definition.dependsOn.map(key => STEP_LABELS[key] ?? catalog.entities.find(item => item.key === key)?.label ?? key).join(", ")} first.`}
        {entity === "users" || entity === "customers" ? " Invitations are created but not emailed; reissue each invitation when it should be sent." : ""}</p>}
      {detected && <fieldset className="grid min-w-0 grid-cols-1 gap-2 rounded-control border border-line p-3">
        <legend className="px-1 text-sm font-medium">Map your columns</legend>
        <div className="grid grid-cols-1 gap-2 md:grid-cols-3">{detected.map(name => <label key={name} className="grid min-w-0 gap-1 text-sm">{name || "(blank header)"}
          <select className="w-full min-w-0 rounded-control border border-line bg-raised p-2" value={mapping[name] ?? ""} onChange={event => setMapping(current => ({ ...current, [name]: event.target.value || null }))}>
            <option value="">Ignore this column</option>
            {columns.map(column => <option key={column} value={column}>{column}</option>)}
          </select>
        </label>)}</div>
      </fieldset>}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={!entity} onClick={() => void template()}>Download Template</Button>
        <Button variant="secondary" disabled={!ready || busy} onClick={() => void runPreview()}>Preview</Button>
        <Button variant="primary" disabled={!preview?.canImport || busy} onClick={() => void runImport()}>Import</Button>
      </div>
      {notice && <StateNotice error={notice.error}>{notice.text}</StateNotice>}
      {preview && <div className="grid gap-2">
        <p className="text-sm"><strong>{preview.summary.ready}</strong> of {formatCount(preview.summary.total, "row")} ready{preview.summary.errors ? `, ${preview.summary.errors} with problems. Fix the file and preview again.` : ". Nothing has been imported yet."}</p>
        <Rows rows={preview.rows} columns={columns} />
      </div>}
    </section>
    {report && <section className="grid min-w-0 grid-cols-1 gap-3 rounded-panel border border-line bg-panel p-4" aria-label="Import report">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Import Report: {report.label}{report.customer ? ` for ${report.customer.name}` : ""}</h2>
        <StatusBadge tone={JOB_STATUS[report.status]?.[1] ?? "neutral"}>{JOB_STATUS[report.status]?.[0] ?? report.status}</StatusBadge>
      </div>
      <p className="text-sm text-muted">{report.summary.succeeded} imported, {report.summary.failed} failed, {report.runs} {report.runs === 1 ? "run" : "runs"}{report.replayed ? ". This file was already imported; the original report is shown." : "."}</p>
      {report.status === "completed_with_errors" && <div><Button variant="secondary" disabled={busy} onClick={() => void retry(report.id)}>Retry Failed Rows</Button></div>}
      <Rows rows={report.rows} columns={reportColumns} report />
    </section>}
    <section className="grid min-w-0 grid-cols-1 gap-3 rounded-panel border border-line bg-panel p-4" aria-label="Import history">
      <h2 className="text-lg font-semibold">Import History</h2>
      {!jobs.length ? <p className="text-sm text-muted">No imports yet.</p> : <ul className="grid gap-2">{jobs.map(job => <li key={job.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2 text-sm">
        <span className="min-w-0 break-words">{job.label}{job.customer ? ` for ${job.customer.name}` : ""} · {job.succeeded} of {job.total} imported · {formatTimestamp(job.createdAt)}{job.fileName ? ` · ${job.fileName}` : ""}</span>
        <span className="flex items-center gap-2">
          <StatusBadge tone={JOB_STATUS[job.status]?.[1] ?? "neutral"}>{JOB_STATUS[job.status]?.[0] ?? job.status}</StatusBadge>
          <Button variant="secondary" disabled={busy} onClick={() => void openJob(job.id)} aria-label={`Open import report ${job.id}`}>Report</Button>
        </span>
      </li>)}</ul>}
    </section>
  </div>;
}

export default function DataImport({ kind }) {
  const { session } = useAuth();
  const description = "Import records from CSV or Excel files in dependency order. Vehicles are imported from each customer's page.";
  const content = <main className="mx-auto grid max-w-screen-2xl grid-cols-1 gap-4 p-4 sm:p-6">
    <PageHeader title="Data Import" description={description} />
    <p className="text-sm"><Link className="text-accent" to={kind === "platform" ? "/platform/customers" : "/reseller/customers"}>Vehicle imports are on each customer's page.</Link></p>
    <DataImportPanel kind={kind} />
  </main>;
  if (kind === "platform") return content;
  return <AppShell reseller title="Reseller Workspace" workspaceLabel="Reseller" workspace={session?.profile?.display_name || "Reseller Workspace"} groups={resellerGroups}>
    {content}
  </AppShell>;
}
