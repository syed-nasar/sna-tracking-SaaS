import { useEffect, useState } from "react";
import { tenantApi } from "../services/api";
import { Button, Modal, StateNotice, StatusBadge } from "../components/WorkspaceUi";
import { formatTimestamp } from "../components/design-system-format";
import { REJECTION_REASONS, RESOLUTIONS, commandStatus, requestId } from "../components/vehicle-safety-format";

// PO Decision 9 / VEH-IMMOB-01. The interface never reports a submitted or acknowledged command as executed.
// Tenant sessions use the defaults; Platform and Reseller operators pass their own client, base and reauthentication path.
const LABELS = { immobilize: "Immobilize", mobilize: "Mobilize" };
const message = error => error.response?.data?.message || "The command could not be requested.";

function CommandDialog({ vehicle, command, api, onClose, onDone }) {
  // One identifier per confirmation dialog: a retried submission replays the original command and never resends.
  const [idempotencyKey] = useState(requestId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (String(data.get("confirmation")).trim() !== vehicle.name.trim()) { setError("Type the vehicle name exactly to confirm."); return; }
    setBusy(true); setError("");
    try {
      const { data: proof } = await api.client.post(api.reauthPath, { password: String(data.get("password")) }, { handleSessionError: true });
      const { data: result } = await api.client.post(`${api.base}/${vehicle.id}/commands`, { command, confirmed: true },
        { headers: { "Idempotency-Key": idempotencyKey, "X-Reauthentication": proof.proof }, handleSessionError: true });
      onDone(result.command);
    } catch (failure) { setError(message(failure)); } finally { setBusy(false); }
  }
  return <Modal labelId="command-title" descriptionId="command-description" onClose={onClose} busy={busy}>
    <form onSubmit={submit} className="grid gap-3 p-5">
      <h2 id="command-title" className="text-lg font-semibold">{LABELS[command]} {vehicle.name}?</h2>
      <div id="command-description" className="grid gap-2 text-sm">
        {command === "immobilize" ? <p>The request is rejected unless current telemetry shows the vehicle stationary and the tracker online. It is never queued for later.</p>
          : <p>Mobilizing restores the vehicle's ability to start.</p>}
        <p>A provider acceptance is not proof that the vehicle changed state. The status stays unconfirmed until the device reports the result.</p>
      </div>
      <label>Type the vehicle name to confirm<input className="field-control" name="confirmation" required autoComplete="off" /></label>
      <label>Your password<input className="field-control" name="password" type="password" required autoComplete="current-password" /></label>
      {error && <p role="alert" className="text-negative">{error}</p>}
      <div className="flex flex-wrap gap-2"><Button type="submit" variant={command === "immobilize" ? "danger" : "primary"} disabled={busy}>{LABELS[command]}</Button>
        <Button type="button" disabled={busy} onClick={onClose}>Cancel</Button></div>
    </form>
  </Modal>;
}

// Recovery: records the physical state verified outside the system. It never changes the command status.
function ResolutionDialog({ vehicle, item, api, onClose, onDone }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const evidence = String(data.get("evidence") || "").trim();
    if (evidence.length < 10) { setError("Describe how the state was verified in at least 10 characters."); return; }
    setBusy(true); setError("");
    try {
      const { data: proof } = await api.client.post(api.reauthPath, { password: String(data.get("password")) }, { handleSessionError: true });
      await api.client.post(`${api.base}/${vehicle.id}/commands/${item.id}/resolution`, { resolution: String(data.get("resolution")), evidence },
        { headers: { "X-Reauthentication": proof.proof }, handleSessionError: true });
      onDone();
    } catch (failure) { setError(failure.response?.data?.message || "The resolution could not be recorded."); } finally { setBusy(false); }
  }
  return <Modal labelId="resolution-title" descriptionId="resolution-description" onClose={onClose} busy={busy}>
    <form onSubmit={submit} className="grid gap-3 p-5">
      <h2 id="resolution-title" className="text-lg font-semibold">Record Verified Vehicle State</h2>
      <p id="resolution-description" className="text-sm">Use this only after checking {vehicle.name} directly, for example on site or with the driver. The command result stays as recorded; this adds your verified finding.</p>
      <label>Verified state<select className="field-control" name="resolution" defaultValue="verified_mobile">
        {Object.entries(RESOLUTIONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>How it was verified<textarea className="field-control" name="evidence" required minLength={10} maxLength={500} rows={3} /></label>
      <label>Your password<input className="field-control" name="password" type="password" required autoComplete="current-password" /></label>
      {error && <p role="alert" className="text-negative">{error}</p>}
      <div className="flex flex-wrap gap-2"><Button type="submit" variant="primary" disabled={busy}>Record State</Button>
        <Button type="button" disabled={busy} onClick={onClose}>Cancel</Button></div>
    </form>
  </Modal>;
}

const PERMISSION_TEXT = {
  permission_not_granted: "Your administrator has not granted you permission to send vehicle security commands.",
  customer_consent_required: "This customer has not allowed its service provider to send vehicle security commands.",
};

export default function WorkspaceSecurity({ vehicle, client = tenantApi, base = "/vehicles", reauthPath = "/vehicle-security/reauthenticate" }) {
  const [state, setState] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [resolving, setResolving] = useState(null);
  const [result, setResult] = useState(null);
  const [revision, setRevision] = useState(0);
  const reload = () => setRevision(value => value + 1);
  const api = { client, base, reauthPath };
  useEffect(() => {
    const controller = new AbortController();
    client.get(`${base}/${vehicle.id}/commands`, { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setState(Array.isArray(data?.items) && data.permission && data.compatibility ? data : { error: "Vehicle security status is unavailable." }); })
      .catch(failure => { if (!controller.signal.aborted) setState({ error: failure.response?.data?.message || "Vehicle security status is unavailable." }); });
    return () => controller.abort();
  }, [client, base, vehicle.id, revision]);
  if (!state) return <StateNotice loading>Loading vehicle security</StateNotice>;
  if (state.error) return <StateNotice error onRetry={() => { setState(null); reload(); }}>{state.error}</StateNotice>;
  const enabled = state.mode === "simulated";
  const unavailable = !enabled ? "Remote commands are disabled. Real immobilization stays off until controlled hardware and safety verification is completed."
    : !state.permission.allowed ? PERMISSION_TEXT[state.permission.reason] ?? "Your role cannot send vehicle security commands."
      : !state.compatibility.verified ? REJECTION_REASONS.compatibility_unverified : null;
  return <section className="grid gap-4 rounded-panel border border-line bg-panel p-4" aria-labelledby="security-title">
    <div><h2 id="security-title" className="text-lg font-semibold">Vehicle Security</h2>
      <p className="text-sm text-muted">Remote immobilization and mobilization with explicit confirmation, password reauthentication and safety checks.</p></div>
    {enabled && <p className="rounded-lg border border-caution-line bg-caution-soft p-3 text-sm" role="note"><strong>Simulation.</strong> No command is sent to any vehicle in this environment. Results come from a simulated provider.</p>}
    {unavailable && <p className="text-sm text-muted">{unavailable}</p>}
    <div className="flex flex-wrap gap-2">{["immobilize", "mobilize"].map(command =>
      <Button key={command} variant={command === "immobilize" ? "danger" : "secondary"} disabled={Boolean(unavailable)} onClick={() => { setResult(null); setDialog(command); }}>{LABELS[command]}</Button>)}</div>
    {result && <p role="status" className="text-sm">{LABELS[result.command]}: {commandStatus(result.status)[0]}{result.rejectionReason ? `. ${REJECTION_REASONS[result.rejectionReason] ?? ""}` : ""}</p>}
    <h3 className="font-semibold">Command History</h3>
    {state.items.length === 0 ? <p className="text-sm">No commands have been requested for this vehicle.</p> :
      <ul className="grid gap-2" aria-label="Command history">{state.items.map(item => <li key={item.id} className="grid gap-1 rounded-lg border border-line p-3 text-sm">
        <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">{LABELS[item.command]}</span>
          <StatusBadge tone={commandStatus(item.status)[1]}>{commandStatus(item.status)[0]}</StatusBadge>
          {item.simulated && <StatusBadge tone="neutral" dot={false}>Simulated</StatusBadge>}
          {item.requestedByProvider && <StatusBadge tone="neutral" dot={false}>Service provider</StatusBadge>}</div>
        <p className="text-muted">{formatTimestamp(item.requestedAt)}{item.requestedBy ? ` · ${item.requestedBy}` : ""}</p>
        {item.rejectionReason && <p>{REJECTION_REASONS[item.rejectionReason] ?? item.rejectionReason}</p>}
        {item.detail && !item.rejectionReason && <p className="text-muted">{item.detail}</p>}
        {item.resolution && <p className="break-words">Verified state: <strong>{RESOLUTIONS[item.resolution.state] ?? item.resolution.state}</strong>
          {item.resolution.resolvedBy ? ` by ${item.resolution.resolvedBy}` : ""} · {formatTimestamp(item.resolution.resolvedAt)}
          <span className="block text-muted">{item.resolution.evidence}</span></p>}
        {item.resolvable && state.permission.allowed && <div><Button onClick={() => setResolving(item)}>Record Verified State</Button></div>}
      </li>)}</ul>}
    {dialog && <CommandDialog vehicle={vehicle} command={dialog} api={api} onClose={() => setDialog(null)}
      onDone={command => { setDialog(null); setResult(command); reload(); }} />}
    {resolving && <ResolutionDialog vehicle={vehicle} item={resolving} api={api} onClose={() => setResolving(null)}
      onDone={() => { setResolving(null); reload(); }} />}
  </section>;
}
