import { useCallback, useEffect, useState } from "react";
import { Button, StateNotice, StatusBadge } from "./WorkspaceUi";
import { formatCount, formatTimestamp } from "./design-system-format";

// MIG-01 / MIG-02 / MIG-04 (PO Decision 6): vehicle import for one customer, used by Platform and Reseller
// administrators. Preview writes nothing; Import runs the previewed file as one all-or-nothing transaction.
// The idempotency key is kept until the next preview, so a retried Import returns the original report.
const STATES = {
  imported: ["Imported, no tracker", "neutral"], valid_fix: ["Valid fix received", "positive"],
  awaiting_connection: ["Awaiting first connection", "caution"], connection_unknown: ["Connection unknown", "neutral"],
  tracker_removed: ["Tracker removed", "neutral"], tracker_replaced: ["Tracker replaced", "neutral"], archived: ["Vehicle archived", "neutral"],
};
const newKey = () => `import-${crypto.randomUUID().replaceAll("-", "")}`;
const message = (error, fallback) => error.response?.data?.message || fallback;
const validPreview = data => data && Array.isArray(data.rows) && data.summary && typeof data.fingerprint === "string";
const XLSX_LIMIT = 512 * 1024;
function toBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export default function VehicleImport({ client, base, customerId, active = true, className = "" }) {
  const [csv, setCsv] = useState("");
  // WC-10: an Excel workbook (.xlsx) is sent as base64 instead of CSV text; one file at a time.
  const [xlsx, setXlsx] = useState(null);
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState(null);
  const [key, setKey] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [history, setHistory] = useState(null);
  const [status, setStatus] = useState(null);

  const [historyVersion, setHistoryVersion] = useState(0);
  const loadHistory = useCallback(() => setHistoryVersion(value => value + 1), []);
  useEffect(() => {
    let current = true;
    client.get(`${base}/vehicles`, { params: { tenantId: customerId } })
      .then(({ data }) => { if (current) setHistory(Array.isArray(data?.imports) ? data.imports : []); })
      .catch(() => { if (current) setHistory([]); });
    return () => { current = false; };
  }, [client, base, customerId, historyVersion]);

  async function template() {
    try {
      const { data } = await client.get(`${base}/vehicles/template`, { responseType: "blob" });
      const url = URL.createObjectURL(data);
      const link = Object.assign(document.createElement("a"), { href: url, download: "vehicle-import-template.csv" });
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { setNotice({ error: true, text: message(error, "The template could not be downloaded.") }); }
  }
  async function chooseFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    const excel = /\.xlsx$/i.test(file.name);
    if (!excel && !/\.csv$/i.test(file.name)) { setNotice({ error: true, text: "Choose a CSV file or an Excel workbook (.xlsx)." }); return; }
    if (file.size > (excel ? XLSX_LIMIT : 256 * 1024)) {
      setNotice({ error: true, text: `The file is larger than ${excel ? "512" : "256"} KB. Split it into smaller imports.` }); return;
    }
    setNotice(null);
    if (excel) { setXlsx(toBase64(await file.arrayBuffer())); setCsv(""); }
    else { setCsv(await file.text()); setXlsx(null); }
    setFileName(file.name); setPreview(null); setResult(null);
  }
  async function runPreview() {
    setBusy(true); setNotice(null); setResult(null);
    try {
      const { data } = await client.post(`${base}/vehicles/preview`, { tenantId: customerId, ...(xlsx ? { xlsx } : { csv }) });
      if (!validPreview(data)) throw new Error("shape");
      setPreview(data); setKey(newKey());
    } catch (error) { setPreview(null); setNotice({ error: true, text: message(error, "The file could not be checked.") }); }
    finally { setBusy(false); }
  }
  async function runImport() {
    setBusy(true); setNotice(null);
    try {
      const { data } = await client.post(`${base}/vehicles`, { tenantId: customerId, ...(xlsx ? { xlsx } : { csv }), idempotencyKey: key, fingerprint: preview.fingerprint });
      setResult(data); setPreview(null); setCsv(""); setXlsx(null); setFileName("");
      setNotice({ text: `${formatCount(data.summary.created, "vehicle")} imported${data.summary.trackersInstalled ? `, ${data.summary.trackersInstalled} with trackers installed` : ""}.` });
      loadHistory();
    } catch (error) {
      const again = error.response?.data?.preview;
      if (validPreview(again)) setPreview(again);
      setNotice({ error: true, text: message(error, "The import could not be completed. Nothing was imported; you can try again safely.") });
    } finally { setBusy(false); }
  }
  async function showStatus(id) {
    setStatus({ loading: true, id });
    try { const { data } = await client.get(`${base}/vehicles/${id}`); setStatus({ id, data }); }
    catch (error) { setStatus({ id, error: message(error, "The import status is unavailable.") }); }
  }

  return <section className={`ds-panel grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 p-4 ${className}`} aria-label="Vehicle import">
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="text-lg font-semibold">Vehicle Import</h2>
      <span className="grow" />
      <Button type="button" onClick={() => void template()}>Download Template</Button>
    </div>
    <p className="text-sm text-muted">Import up to 500 vehicles from a CSV file or an Excel workbook (.xlsx, first worksheet). An optional GPS identifier installs a verified tracker already allocated to this customer. Preview first: nothing is saved until you import, and the import saves every row or none.</p>
    {!active && <StateNotice>Imports need an active customer.</StateNotice>}
    {active && <div className="grid min-w-0 grid-cols-1 gap-2">
      <label className="grid gap-1 text-sm">File (CSV or Excel .xlsx)
        <input className="control w-full min-w-0" type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          onChange={event => void chooseFile(event)} />
      </label>
      <label className="grid gap-1 text-sm">Or paste CSV
        <textarea className="control min-h-24 font-mono text-xs" value={csv} spellCheck={false}
          disabled={Boolean(xlsx)} aria-describedby={xlsx ? "vehicle-import-xlsx-note" : undefined}
          onChange={event => { setCsv(event.target.value); setFileName(""); setPreview(null); }} />
      </label>
      {fileName && <p className="text-xs text-muted" id={xlsx ? "vehicle-import-xlsx-note" : undefined}>Loaded {fileName}{xlsx ? " (Excel workbook; pasting is disabled until you clear it)" : ""}</p>}
      {xlsx && <div><Button type="button" onClick={() => { setXlsx(null); setFileName(""); setPreview(null); }}>Clear Workbook</Button></div>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="primary" disabled={busy || (!xlsx && !csv.trim())} onClick={() => void runPreview()}>Preview Import</Button>
        {preview && <Button type="button" variant="primary" disabled={busy || !preview.canImport} onClick={() => void runImport()}>
          Import {preview.summary.total} {preview.summary.total === 1 ? "Vehicle" : "Vehicles"}</Button>}
      </div>
    </div>}
    {notice && <p role={notice.error ? "alert" : "status"} className={`text-sm ${notice.error ? "text-negative" : "text-positive"}`}>{notice.text}</p>}
    {preview && <div className="grid gap-2" aria-label="Import preview" role="region">
      <p className="text-sm" role="status">{formatCount(preview.summary.total, "row")}: {preview.summary.ready} ready, {preview.summary.errors} with errors{preview.summary.trackers ? `, ${preview.summary.trackers} with trackers` : ""}.</p>
      {preview.problems?.map(problem => <p key={problem} className="text-sm text-negative">{problem}</p>)}
      <div className="relative max-h-96 overflow-auto"><table className="w-full min-w-[42rem] text-left text-sm">
        <caption className="sr-only">Import preview rows</caption>
        <thead><tr className="text-muted"><th className="p-2">Row</th><th className="p-2">Vehicle</th><th className="p-2">Registration</th><th className="p-2">Make and model</th><th className="p-2">GPS identifier</th><th className="p-2">Check</th></tr></thead>
        <tbody>{preview.rows.map(row => <tr key={row.rowNumber} className="border-t border-line align-top" data-import-row={row.status}>
          <td className="p-2">{row.rowNumber}</td><td className="p-2">{row.name ?? "—"}</td><td className="p-2">{row.registrationNumber ?? "—"}</td>
          <td className="p-2">{[row.make, row.model].filter(Boolean).join(" ") || "—"}</td><td className="p-2">{row.gpsIdentifier ?? "—"}</td>
          <td className="p-2">{row.errors.length ? <ul className="grid gap-1 text-negative">{row.errors.map(error => <li key={error}>{error}</li>)}</ul>
            : <StatusBadge tone="positive">Ready</StatusBadge>}</td>
        </tr>)}</tbody>
      </table></div>
    </div>}
    {result && <div className="grid gap-1 text-sm" role="region" aria-label="Import report">
      <p>Import {result.id}: {result.summary.created} of {formatCount(result.summary.total, "vehicle")} created, {formatCount(result.summary.trackersInstalled, "tracker")} installed.</p>
      <div><Button type="button" onClick={() => void showStatus(result.id)}>View Status</Button></div>
    </div>}
    <div className="grid gap-2">
      <h3 className="font-semibold">Recent Imports</h3>
      {history === null ? <StateNotice loading>Loading imports</StateNotice> : !history.length ? <p className="text-sm text-muted">No imports for this customer.</p>
        : <ul className="grid gap-1 text-sm" aria-label="Recent imports">{history.map(item => <li key={item.id} className="flex flex-wrap items-center gap-2">
          <span>{formatTimestamp(item.createdAt)}: {formatCount(item.created, "vehicle")}, {formatCount(item.trackersInstalled, "tracker")} ({item.importedBy === "platform" ? "SNA Platform" : "Reseller"})</span>
          <Button type="button" onClick={() => void showStatus(item.id)} aria-label={`View status of import ${item.id}`}>View Status</Button></li>)}</ul>}
    </div>
    {status && <div className="grid gap-2" role="region" aria-label="Import status">
      {status.loading && <StateNotice loading>Loading import status</StateNotice>}
      {status.error && <StateNotice error>{status.error}</StateNotice>}
      {status.data && <>
        <p className="text-sm">Import {status.data.id}{status.data.provider === "unavailable" ? ". Tracker connection states are unknown while the GPS provider is unavailable." : "."}</p>
        <ul className="grid gap-1 text-sm">{status.data.rows.map(row => <li key={row.rowNumber} className="flex flex-wrap items-center gap-2">
          <span>Row {row.rowNumber}: {row.name}{row.registrationNumber ? ` (${row.registrationNumber})` : ""}</span>
          <StatusBadge tone={STATES[row.state]?.[1] ?? "neutral"}>{STATES[row.state]?.[0] ?? row.state}</StatusBadge></li>)}</ul>
      </>}
    </div>}
  </section>;
}
