import { useEffect, useState } from "react";
import { Button, StateNotice } from "./WorkspaceUi";
import { formatTimestamp } from "./design-system-format";
import { useConfirm } from "./use-confirm";

// PO Decision 4 / WC-D05: a Reseller or SNA Platform administrator installs, replaces or removes the GPS tracker of an assigned customer's vehicle.
// Only verified trackers already allocated to that customer are offered; every change keeps full history.
export default function OperatorVehicleGps({ client, base, vehicleId }) {
  const [ask, confirmation] = useConfirm();
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState(null);
  const [choice, setChoice] = useState("");
  const [transfer, setTransfer] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const path = `${base}/${vehicleId}/gps-device`;
  useEffect(() => {
    const controller = new AbortController();
    client.get(path, { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setState({ revision, data }); })
      .catch(error => { if (!controller.signal.aborted) setState({ revision, error: error.response?.data?.message || "GPS details are unavailable." }); });
    return () => controller.abort();
  }, [client, path, revision]);
  const current = state?.revision === revision ? state : null;
  const installed = current?.data?.installed ?? null;
  const available = current?.data?.available ?? [];
  const elsewhere = current?.data?.installedElsewhere ?? [];
  async function change(traccarDeviceId, success, fromVehicleId) {
    setBusy(true); setFeedback(null);
    try {
      await client.put(path, { traccarDeviceId, expectedDeviceId: installed?.traccarDeviceId ?? null, ...(fromVehicleId ? { fromVehicleId } : {}) });
      setFeedback({ tone: "success", text: success }); setChoice(""); setTransfer(""); setRevision(value => value + 1);
    } catch (error) {
      setFeedback({ tone: "error", text: error.response?.data?.message || "The installation could not be changed." });
    } finally { setBusy(false); }
  }
  return <section className="grid gap-3 rounded-panel border border-line bg-panel p-4" aria-label="GPS tracker installation">
    <h2 className="text-lg font-semibold">GPS Tracker</h2>
    <p className="text-sm text-muted">Install, replace, transfer or remove the tracker under your own identity. Only verified trackers allocated to this customer can be installed.</p>
    {!current && <StateNotice loading>Loading GPS details</StateNotice>}
    {current?.error && <StateNotice error>{current.error}</StateNotice>}
    {current?.data && <>
      <p className="break-words text-sm">{installed ? <>Installed: <strong>{installed.name}</strong> ({installed.identifier}) since {formatTimestamp(installed.installedAt)}</> : "No tracker is installed."}</p>
      {feedback && <p role={feedback.tone === "error" ? "alert" : "status"} className={feedback.tone === "error" ? "text-negative" : "text-positive"}>{feedback.text}</p>}
      <form className="ds-field-row" onSubmit={event => {
        event.preventDefault();
        if (choice) void change(choice, installed ? "Tracker replaced." : "Tracker installed.");
      }}>
        <label className="ds-field grow">{installed ? "Replacement tracker" : "Tracker to install"}
          <select className="field-control" value={choice} disabled={busy || !available.length} onChange={event => setChoice(event.target.value)}>
            <option value="">{available.length ? "Choose a tracker" : "No allocated trackers available"}</option>
            {available.map(row => <option key={row.traccarDeviceId} value={row.traccarDeviceId}>{row.name} ({row.identifier})</option>)}
          </select></label>
        <Button type="submit" variant="primary" disabled={busy || !choice}>{installed ? "Replace Tracker" : "Install Tracker"}</Button>
        {installed && <Button variant="danger" disabled={busy} onClick={async () => {
          if (await ask({ title: "Remove Tracker", confirmLabel: "Remove Tracker", destructive: true,
            description: "Remove the tracker from this vehicle? It returns to the customer's allocated stock." })) void change(null, "Tracker removed.");
        }}>Remove Tracker</Button>}
      </form>
      {elsewhere.length > 0 && <form className="ds-field-row" aria-label="Transfer tracker" onSubmit={async event => {
        event.preventDefault();
        const row = elsewhere.find(item => item.vehicleId === transfer);
        if (row && await ask({ title: "Transfer Tracker", confirmLabel: "Transfer Tracker", destructive: true,
          description: `Move tracker ${row.identifier} from ${row.vehicleName} to this vehicle? ${row.vehicleName} will no longer be tracked.` })) {
          void change(row.traccarDeviceId, "Tracker transferred.", row.vehicleId);
        }
      }}>
        <label className="ds-field grow">Transfer from another vehicle
          <select className="field-control" value={transfer} disabled={busy} onChange={event => setTransfer(event.target.value)}>
            <option value="">Choose a vehicle</option>
            {elsewhere.map(row => <option key={row.vehicleId} value={row.vehicleId}>{row.vehicleName}{row.registrationNumber ? ` · ${row.registrationNumber}` : ""} — {row.name} ({row.identifier})</option>)}
          </select></label>
        <Button type="submit" disabled={busy || !transfer}>Transfer Tracker</Button>
      </form>}
    </>}
    {confirmation}
  </section>;
}
