import { useEffect, useState } from "react";
import { tenantApi } from "../services/api";
import { Button, ConfirmDialog, StateNotice, StatusBadge } from "../components/WorkspaceUi";
import { formatTimestamp } from "../components/design-system-format";
import { shareDurationMinutes, shareUrl } from "../components/vehicle-safety-format";

// PO Decision 5 — secure, revocable live location sharing for one vehicle.
const DURATIONS = [[15, "15 minutes"], [60, "1 hour"], [480, "8 hours"], [1440, "24 hours"], [4320, "3 days"], [10080, "7 days"]];
const STATUS_TONE = { active: "positive", expired: "neutral", revoked: "negative", ended: "neutral" };
const STATUS_LABEL = { active: "Active", expired: "Expired", revoked: "Revoked", ended: "Trip ended" };
const message = error => error.response?.data?.message || "The sharing request could not be completed.";

// Tenant sessions use the defaults; Platform and Reseller operators pass their own client and base path.
export default function WorkspaceSharing({ vehicle, client = tenantApi, base = "/vehicles", operator = false }) {
  const [state, setState] = useState(null);
  const [form, setForm] = useState(false);
  const [customDuration, setCustomDuration] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState(null);
  const [copied, setCopied] = useState(false);
  const [revoking, setRevoking] = useState(null);
  const [revision, setRevision] = useState(0);
  const reload = () => setRevision(value => value + 1);
  useEffect(() => {
    const controller = new AbortController();
    client.get(`${base}/${vehicle.id}/shares`, { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setState(Array.isArray(data?.items) ? data : { error: "Location links are unavailable." }); })
      .catch(failure => { if (!controller.signal.aborted) setState({ error: message(failure) }); });
    return () => controller.abort();
  }, [client, base, vehicle.id, revision]);

  async function submit(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const durationMinutes = customDuration ? shareDurationMinutes(data.get("customAmount"), String(data.get("customUnit"))) : Number(data.get("duration"));
    if (!durationMinutes) { setError("Choose a whole-minute duration between 5 minutes and 7 days."); return; }
    setBusy(true); setError(""); setCopied(false);
    try {
      const pin = String(data.get("pin") || "");
      const { data: result } = await client.post(`${base}/${vehicle.id}/shares`, {
        label: String(data.get("label") || ""), durationMinutes,
        ...(pin && { pin }), showSpeed: data.get("showSpeed") === "on", showHeading: data.get("showHeading") === "on",
        endsWithTrip: data.get("endsWithTrip") === "on",
      });
      setCreated({ url: shareUrl(result.token), label: result.share.label, expiresAt: result.share.expiresAt, pin: result.share.pinProtected });
      setForm(false);
      reload();
    } catch (failure) { setError(message(failure)); } finally { setBusy(false); }
  }
  async function revoke() {
    setBusy(true); setError("");
    try { await client.post(`${base}/${vehicle.id}/shares/${revoking.id}/revoke`, {}); reload(); }
    catch (failure) { setError(message(failure)); } finally { setBusy(false); setRevoking(null); }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(created.url); setCopied(true); } catch { setCopied(false); }
  }

  if (!state) return <StateNotice loading>Loading location links</StateNotice>;
  if (state.error) return <StateNotice error onRetry={() => { setState(null); reload(); }}>{state.error}</StateNotice>;
  const active = state.items.filter(item => item.status === "active");
  return <section className="grid gap-4 rounded-panel border border-line bg-panel p-4" aria-labelledby="sharing-title">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 id="sharing-title" className="text-lg font-semibold">Location Sharing</h2>
        <p className="text-sm text-muted">Share this vehicle's live location with someone who has no SNA account. Links always expire and can be revoked at any time. Recipients never see device identifiers, SIM details, driver information, trip history or vehicle controls.</p>
      </div>
      {state.canShare && !form && <Button variant="primary" onClick={() => { setForm(true); setCustomDuration(false); setCreated(null); }}>Create Link</Button>}
    </div>
    {operator && <p className="text-sm text-muted">You are acting for this customer under your own name. Links you create or revoke are recorded against you and visible to the customer.</p>}
    {!state.canShare && <p className="text-sm text-muted">You can view this vehicle's links. Creating or revoking links requires an administrator, or a manager when your company allows it.</p>}
    {created && <div className="grid gap-2 rounded-lg border border-accent-line bg-accent-soft p-3" role="status">
      <p className="font-semibold">Link created for {created.label}</p>
      <p className="text-sm">Copy it now. For security it is shown only once{created.pin ? ", and the recipient also needs the PIN you chose" : ""}. It expires {formatTimestamp(created.expiresAt)}.</p>
      <input className="field-control break-all" readOnly value={created.url} aria-label="Location link" onFocus={event => event.currentTarget.select()} />
      <div className="flex flex-wrap gap-2"><Button onClick={() => void copy()}>{copied ? "Copied" : "Copy Link"}</Button>
        <Button onClick={() => setCreated(null)}>Done</Button></div>
    </div>}
    {form && <form onSubmit={submit} className="grid gap-3 rounded-lg border border-line p-3" aria-label="Create location link">
      <label>Name shown to the recipient<input className="field-control" name="label" maxLength={80} required defaultValue={vehicle.name} /></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>Expires after<select className="field-control" name="duration" defaultValue="60" onChange={event => setCustomDuration(event.target.value === "custom")}>
          {DURATIONS.map(([minutes, label]) => <option key={minutes} value={minutes}>{label}</option>)}<option value="custom">Custom duration</option></select></label>
        {customDuration && <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2 sm:col-span-2">
          <label>Custom duration<input className="field-control" name="customAmount" type="number" min="1" step="1" required inputMode="numeric" /></label>
          <label>Unit<select className="field-control" name="customUnit" defaultValue="hours"><option value="minutes">Minutes</option><option value="hours">Hours</option><option value="days">Days</option></select></label>
          <p className="col-span-2 text-sm text-muted">Between 5 minutes and 7 days. Links are never permanent.</p></div>}
        <label>PIN (optional, 4 to 8 digits)<input className="field-control" name="pin" inputMode="numeric" pattern="\d{4,8}" maxLength={8} autoComplete="off" /></label>
      </div>
      <label className="flex items-center gap-2"><input type="checkbox" name="showSpeed" /> Show speed while the location is live</label>
      <label className="flex items-center gap-2"><input type="checkbox" name="showHeading" /> Show direction of travel while the location is live</label>
      <label className="flex items-start gap-2"><input type="checkbox" name="endsWithTrip" className="mt-1" /><span>End the link when this trip ends
        <span className="block text-sm text-muted">The link stops working once live tracking shows the vehicle stopped for 5 minutes, or at the expiry above, whichever comes first.</span></span></label>
      <div className="flex flex-wrap gap-2"><Button type="submit" variant="primary" disabled={busy}>Create Link</Button>
        <Button type="button" disabled={busy} onClick={() => setForm(false)}>Cancel</Button></div>
    </form>}
    {error && <p role="alert" className="text-negative">{error}</p>}
    <p className="text-sm text-muted">{active.length} active of up to 10 links for this vehicle.</p>
    {state.items.length === 0 ? <p>No location links have been created for this vehicle.</p> :
      <ul className="grid gap-2" aria-label="Location links">{state.items.map(item => <li key={item.id} className="grid gap-2 rounded-lg border border-line p-3 text-sm">
        <div className="flex flex-wrap items-center gap-2"><span className="break-words font-semibold">{item.label}</span>
          <StatusBadge tone={STATUS_TONE[item.status]}>{STATUS_LABEL[item.status] ?? item.status}</StatusBadge>
          {item.pinProtected && <StatusBadge tone="neutral" dot={false}>PIN</StatusBadge>}
          {item.endsWithTrip && <StatusBadge tone="neutral" dot={false}>Ends with trip</StatusBadge>}</div>
        <dl className="grid gap-2 break-words sm:grid-cols-4">
          <div><dt className="text-muted">Expires</dt><dd>{formatTimestamp(item.expiresAt)}</dd></div>
          <div><dt className="text-muted">Created by</dt><dd>{item.createdBy || "Unavailable"}</dd></div>
          <div><dt className="text-muted">Views</dt><dd>{item.viewCount}{item.lastViewedAt ? ` · last ${formatTimestamp(item.lastViewedAt)}` : ""}</dd></div>
          <div><dt className="text-muted">Shows</dt><dd>{["Location", item.showSpeed && "speed", item.showHeading && "direction"].filter(Boolean).join(", ")}</dd></div>
        </dl>
        {item.tripEndedAt && <p className="text-muted">Trip ended {formatTimestamp(item.tripEndedAt)}</p>}
        {item.revokedAt && <p className="text-muted">Revoked {formatTimestamp(item.revokedAt)}{item.revokedBy ? ` by ${item.revokedBy}` : ""}</p>}
        {state.canShare && item.status === "active" && <div><Button disabled={busy} onClick={() => setRevoking(item)}>Revoke</Button></div>}
      </li>)}</ul>}
    {revoking && <ConfirmDialog title="Revoke location link?" description={`"${revoking.label}" will stop working immediately for everyone who has it.`}
      destructive busy={busy} confirmLabel="Revoke Link" onClose={() => setRevoking(null)} onConfirm={() => void revoke()} />}
  </section>;
}
