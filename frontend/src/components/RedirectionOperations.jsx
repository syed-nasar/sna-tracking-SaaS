import { useEffect, useState } from "react";
import { Button, StateNotice, StatusBadge } from "./WorkspaceUi";
import { useConfirm } from "./use-confirm";
import { formatTimestamp } from "./design-system-format";

// Step 43.6 MIG-03 / D-22: the tracked redirection lifecycle for one tracker (migration 041).
// Manual only: SNA records the change and its evidence; it sends nothing to the tracker.
const STATUS = { pending: ["Awaiting the change", "neutral"], attempted: ["Change applied, awaiting evidence", "caution"],
  confirmed: ["Confirmed", "positive"], failed: ["Failed", "negative"], cancelled: ["Cancelled", "neutral"] };
const OUTCOME = { confirmed_by_telemetry: "Valid GPS telemetry received", connected_without_valid_fix: "Connected, no valid fix yet",
  awaiting_connection: "No connection since the change", unknown: "Provider unavailable", stopped_reporting_to_sna: "Stopped reporting to SNA",
  still_reporting_to_sna: "Still reporting to SNA" };
const ACTION = { started: "Started", attempted: "Change applied", checked: "Checked", confirmed: "Confirmed", failed: "Failed", cancelled: "Cancelled" };
const message = (error, fallback) => error.response?.data?.message || fallback;
const newKey = () => globalThis.crypto?.randomUUID?.() ?? "";
const localInput = value => { const date = new Date(value); date.setMinutes(date.getMinutes() - date.getTimezoneOffset()); return date.toISOString().slice(0, 16); };
const validList = data => Boolean(data && typeof data === "object" && Array.isArray(data.operations));

export default function RedirectionOperations({ client, base, deviceId, plan, planQuery }) {
  const [operations, setOperations] = useState(null);
  const [unavailable, setUnavailable] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const [requestKey, setRequestKey] = useState(newKey);
  const [appliedAt, setAppliedAt] = useState(() => localInput(Date.now()));
  const [confirmation, setConfirmation] = useState("");
  const [reason, setReason] = useState("");
  const [ask, dialog] = useConfirm();
  const deviceUrl = `${base}/devices/${deviceId}/redirection/operations`;
  const opUrl = (id, action) => `${base}/redirection/operations/${id}/${action}`;

  useEffect(() => {
    const controller = new AbortController();
    client.get(deviceUrl, { signal: controller.signal }).then(({ data }) => {
      if (validList(data)) { setOperations(data.operations); setUnavailable(""); } else setError("Redirection operations are unavailable.");
    }).catch(failure => {
      if (controller.signal.aborted) return;
      if (failure.response?.status === 503) setUnavailable(message(failure, "Tracked redirection is not available yet."));
      else setError(message(failure, "Redirection operations are unavailable."));
    });
    return () => controller.abort();
  }, [client, deviceUrl, version]);

  async function act(request, success) {
    setBusy(true); setError("");
    try { await request(); success?.(); }
    catch (failure) { setError(message(failure, failure.message || "The redirection operation could not be updated.")); }
    finally { setBusy(false); setVersion(value => value + 1); }
  }

  if (unavailable) return <StateNotice>{unavailable}</StateNotice>;
  if (!operations) return error ? <StateNotice error>{error}</StateNotice> : null;
  const open = operations.find(row => ["pending", "attempted"].includes(row.status));
  const history = operations.filter(row => row !== open).slice(0, 5);
  const start = () => act(() => client.post(deviceUrl, { ...planQuery, idempotencyKey: requestKey }), () => setRequestKey(newKey()));
  const applied = () => act(async () => {
    const at = new Date(appliedAt);
    if (!Number.isFinite(+at)) throw new Error("Enter when the change was applied.");
    await client.post(opUrl(open.id, "attempted"), { revision: open.revision, attemptedAt: at.toISOString() });
  });
  const check = () => act(() => client.post(opUrl(open.id, "check"), { revision: open.revision,
    ...(open.direction === "outbound" && confirmation.trim() ? { providerConfirmation: confirmation.trim() } : {}) }));
  const close = async action => {
    const cancel = action === "cancel";
    if (!(await ask({ title: cancel ? "Cancel Redirection" : "Mark Redirection Failed", destructive: !cancel, confirmLabel: cancel ? "Cancel Operation" : "Mark Failed",
      description: cancel ? "Cancel this operation? Use this only if the tracker was not changed." : "Record that this redirection failed? The record is kept." }))) return;
    await act(() => client.post(opUrl(open.id, action), { revision: open.revision, reason: reason.trim() }), () => setReason(""));
  };

  return <div className="grid gap-3 text-sm" aria-label="Tracked redirection">
    <h4 className="font-semibold">Tracked Redirection</h4>
    {!open && (plan ? <div className="flex flex-wrap items-center gap-2">
      <Button disabled={busy || !requestKey} onClick={() => void start()}>Start Tracked Redirection</Button>
      <span className="text-muted">Records this {plan.direction} change to {plan.destination.host ?? "an unconfigured host"}:{plan.destination.port ?? "?"} and its evidence.</span>
    </div> : <p className="text-muted">Show a redirection plan to start a tracked operation.</p>)}
    {open && <div className="grid gap-2 rounded-md border border-line p-3" aria-label="Open redirection operation">
      <p className="flex flex-wrap items-center gap-2"><StatusBadge tone={STATUS[open.status]?.[1]}>{STATUS[open.status]?.[0] ?? open.status}</StatusBadge>
        <span>{open.direction === "inbound" ? "To SNA" : "To another provider"}: {open.destination.host}:{open.destination.port}</span></p>
      {open.evidence && <p className="text-muted">Last check: {OUTCOME[open.evidence.outcome] ?? open.evidence.outcome}{open.evidence.checkedAt ? `, ${formatTimestamp(open.evidence.checkedAt)}` : ""}</p>}
      {open.status === "pending" && <div className="flex flex-wrap items-end gap-2">
        <label className="ds-field">Time the change was applied
          <input className="field-control" type="datetime-local" value={appliedAt} onChange={event => setAppliedAt(event.target.value)} />
        </label>
        <Button variant="primary" disabled={busy} onClick={() => void applied()}>Record Change Applied</Button>
      </div>}
      {open.status === "attempted" && <div className="flex flex-wrap items-end gap-2">
        {open.direction === "outbound" && <label className="ds-field">Receiving provider confirmation
          <input className="field-control" value={confirmation} maxLength={200} onChange={event => setConfirmation(event.target.value)} />
        </label>}
        <Button variant="primary" disabled={busy} onClick={() => void check()}>Check and Update</Button>
      </div>}
      {open.direction === "outbound" && open.status === "attempted" && <p className="text-muted">Leaving SNA is confirmed only when SNA stops receiving the tracker and the receiving provider has confirmed it.</p>}
      <div className="flex flex-wrap items-end gap-2">
        <label className="ds-field">Reason
          <input className="field-control" value={reason} maxLength={500} onChange={event => setReason(event.target.value)} />
        </label>
        {open.status === "pending" && <Button disabled={busy || reason.trim().length < 5} onClick={() => void close("cancel")}>Cancel Operation</Button>}
        <Button variant="danger" disabled={busy || reason.trim().length < 5} onClick={() => void close("fail")}>Mark Failed</Button>
      </div>
      <ol className="space-y-1 text-muted" aria-label="Operation history">{open.events.map((row, index) => <li key={index}>
        {formatTimestamp(row.at)}: {ACTION[row.action] ?? row.action}{row.by ? ` by ${row.by}` : ""}{row.detail ? `. ${OUTCOME[row.detail] ?? row.detail}` : ""}</li>)}</ol>
    </div>}
    {history.length > 0 && <ul className="space-y-1" aria-label="Previous redirection operations">{history.map(row => <li key={row.id} className="flex flex-wrap items-center gap-2">
      <StatusBadge tone={STATUS[row.status]?.[1]}>{STATUS[row.status]?.[0] ?? row.status}</StatusBadge>
      <span>{row.direction === "inbound" ? "To SNA" : "To another provider"} {row.destination.host}:{row.destination.port}</span>
      <span className="text-muted">{formatTimestamp(row.completedAt ?? row.createdAt)}{row.requestedBy ? `, ${row.requestedBy}` : ""}</span>
    </li>)}</ul>}
    <p className="text-muted">Physical verification on this tracker model is pending. Confirmation here is based on provider telemetry only.</p>
    {error && <StateNotice error>{error}</StateNotice>}
    {dialog}
  </div>;
}
