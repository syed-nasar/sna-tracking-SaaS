import { useState } from "react";
import { Button, StateNotice, StatusBadge } from "./WorkspaceUi";
import RedirectionAssistant from "./RedirectionAssistant";
import { formatCount } from "./design-system-format";

// Step 43.6 MIG-05: outbound export. The preview lists what leaves, what is excluded and what is blocked.
// Each file is downloaded with the preview's fingerprint, so a file never differs from what was reviewed.
// Exporting changes nothing. Redirection is a separate, per-tracker step.
const FILE_LABELS = { vehicles: "Vehicles CSV", gps_devices: "GPS Devices CSV", sims: "SIM Cards CSV", sim_assignments: "SIM Associations CSV", manifest: "Manifest JSON" };
const message = (error, fallback) => error.response?.data?.message || fallback;
async function errorText(error, fallback) {
  const data = error.response?.data;
  if (data instanceof Blob) { try { return JSON.parse(await data.text()).message || fallback; } catch { return fallback; } }
  return message(error, fallback);
}

export default function OutboundTransfer({ kind, client, customers }) {
  const base = `/${kind}/migration`;
  const [customerId, setCustomerId] = useState("");
  const [preview, setPreview] = useState(null);
  const [deviceId, setDeviceId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  async function runPreview() {
    setBusy(true); setNotice(null); setDeviceId(null);
    try { setPreview((await client.get(`${base}/outbound/preview`, { params: { tenantId: customerId } })).data); }
    catch (error) { setPreview(null); setNotice({ error: true, text: message(error, "The outbound preview is unavailable.") }); }
    finally { setBusy(false); }
  }
  async function download(file) {
    setBusy(true); setNotice(null);
    try {
      const { data, headers } = await client.get(`${base}/outbound/export/${file}`, { params: { tenantId: customerId, fingerprint: preview.fingerprint }, responseType: "blob" });
      const name = /filename="?([^";]+)"?/.exec(headers?.["content-disposition"] ?? "")?.[1] ?? `outbound-${file}`;
      const url = URL.createObjectURL(data);
      Object.assign(document.createElement("a"), { href: url, download: name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice({ text: `${FILE_LABELS[file]} downloaded.` });
    } catch (error) {
      setNotice({ error: true, text: await errorText(error, "The file could not be exported.") });
      if (error.response?.status === 409) setPreview(null);
    } finally { setBusy(false); }
  }

  return <section className="grid min-w-0 grid-cols-1 gap-3 rounded-panel border border-line bg-panel p-4" aria-label="Outbound export">
    <h2 className="text-lg font-semibold">Outbound Export</h2>
    <p className="text-sm text-muted">Export a customer's vehicles and trackers in the import templates, for a move to another system. Nothing is changed, released or deactivated.</p>
    <div className="flex flex-wrap items-end gap-2">
      <label className="ds-field">Customer
        <select className="field-control" value={customerId} onChange={event => { setCustomerId(event.target.value); setPreview(null); setNotice(null); setDeviceId(null); }}>
          <option value="">Choose a customer</option>
          {customers.map(row => <option key={row.id} value={String(row.id)}>{row.name}</option>)}
        </select>
      </label>
      <Button disabled={!customerId || busy} onClick={() => void runPreview()}>Preview Export</Button>
    </div>
    {notice && <StateNotice error={notice.error}>{notice.text}</StateNotice>}
    {preview && <div className="grid gap-3 text-sm" aria-label="Outbound preview">
      <p>{formatCount(preview.counts.vehicles, "vehicle")}, {formatCount(preview.counts.gps_devices, "GPS device")}, {formatCount(preview.counts.sims, "SIM card")} included.</p>
      {preview.excluded.length > 0 && <div><h3 className="font-medium">Excluded</h3><ul className="ps-4">{preview.excluded.map(row =>
        <li key={`${row.type}-${row.id}`}>{row.label}: {row.reason}</li>)}</ul></div>}
      {preview.blocked.length > 0 && <div><h3 className="font-medium text-negative">Blocked</h3><ul className="ps-4">{preview.blocked.map(row =>
        <li key={`${row.type}-${row.id}`}>{row.label}: {row.reason}</li>)}</ul></div>}
      <p className="text-muted">Never exported: {preview.excludedFields.join("; ")}.</p>
      <p className="text-muted">{preview.sourceUnchanged}</p>
      <div className="flex flex-wrap gap-2">{preview.files.map(file =>
        <Button key={file} disabled={busy} onClick={() => void download(file)}>{`Download ${FILE_LABELS[file]}`}</Button>)}</div>
      {preview.devices.length > 0 && <div className="grid gap-2">
        <h3 className="font-medium">Tracker Redirection</h3>
        <p className="text-muted">{preview.redirection}</p>
        <ul className="grid gap-1">{preview.devices.map(row => <li key={row.id} className="flex flex-wrap items-center gap-2">
          <span className="break-words">{row.identifier}{row.vehicle ? ` · ${row.vehicle}` : ""}{row.model ? ` · ${[row.manufacturer, row.model].filter(Boolean).join(" ")}` : ""}</span>
          <StatusBadge domain="lifecycle" status={row.lifecycleStatus} />
          <Button variant="ghost" aria-pressed={deviceId === row.id} onClick={() => setDeviceId(current => current === row.id ? null : row.id)}>
            {deviceId === row.id ? "Hide Plan" : "Redirection Plan"}</Button>
        </li>)}</ul>
        {deviceId && <RedirectionAssistant key={deviceId} client={client} base={base} deviceId={deviceId} />}
      </div>}
    </div>}
  </section>;
}
