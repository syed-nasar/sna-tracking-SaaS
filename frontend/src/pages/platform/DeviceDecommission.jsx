import { useEffect, useState } from "react";
import { platformApi } from "../../services/api";
import { Button, StateNotice } from "../../components/WorkspaceUi";
import { useConfirm } from "../../components/use-confirm";
import { formatTimestamp } from "../../components/design-system-format";

// Step 43.6 MIG-06: controlled decommissioning. The preview shows what depends on the tracker and what blocks it.
// Execution needs a reason, an explicit confirmation and the preview's fingerprint. History is never deleted.
const message = (error, fallback) => error.response?.data?.message || fallback;
// An unexpected response (an older backend, a proxy page) must not break the whole inventory page.
const validPreview = data => Boolean(data && typeof data === "object" && !Array.isArray(data) && data.dependencies && typeof data.dependencies === "object"
  && Array.isArray(data.blockers) && Array.isArray(data.warnings) && Array.isArray(data.retained) && data.device && typeof data.device === "object");

// client: platformApi by default; the Reseller workspace passes resellerApi for its own stock (D-21).
export default function DeviceDecommission({ url, revision, onDone, client = platformApi }) {
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const [ask, confirmation] = useConfirm();

  useEffect(() => {
    const controller = new AbortController();
    client.get(`${url}/decommission`, { signal: controller.signal }).then(({ data }) => {
      if (validPreview(data)) { setPreview(data); setError(""); }
      else { setPreview(null); setError("The decommissioning preview is unavailable."); }
    })
      .catch(failure => { if (!controller.signal.aborted) setError(message(failure, "The decommissioning preview is unavailable.")); });
    return () => controller.abort();
  }, [client, url, revision, version]);

  async function submit(event) {
    event.preventDefault();
    if (busy || !preview?.canDecommission) return;
    const confirmed = await ask({ title: "Decommission GPS Device", destructive: true, confirmLabel: "Decommission",
      description: `Retire ${preview.device.identifier ?? "this tracker"} permanently? Its history is kept, and it cannot be allocated or installed again.` });
    if (!confirmed) return;
    setBusy(true); setError("");
    try {
      await client.post(`${url}/decommission`, { reason: reason.trim(), fingerprint: preview.fingerprint, confirm: true });
      setReason("");
      onDone("GPS device decommissioned. Its history is retained.");
    } catch (failure) {
      const blockers = failure.response?.data?.blockers;
      setError(blockers?.length ? blockers.map(row => row.message).join(" ") : message(failure, "The device could not be decommissioned."));
      setVersion(value => value + 1);
    } finally { setBusy(false); }
  }

  if (!preview) return error ? <StateNotice error>{error}</StateNotice> : null;
  const { dependencies } = preview;
  return <section className="grid min-w-0 gap-3 border-t border-line pt-4" aria-label="Decommissioning">
    <h3 className="font-semibold">Decommissioning</h3>
    {preview.decommissioned ? <p className="text-sm">{preview.decommission
      ? `Decommissioned ${formatTimestamp(preview.decommission.at)} by ${preview.decommission.by}. Reason: ${preview.decommission.reason}`
      : "This device is retired."} Its history is retained.</p> : <>
      <dl className="grid gap-2 text-sm sm:grid-cols-3">
        <div><dt className="text-muted">Installed vehicle</dt><dd>{dependencies.vehicle?.registration ?? dependencies.vehicle?.name ?? "None"}</dd></div>
        <div><dt className="text-muted">SIM assignment</dt><dd>{dependencies.sim ? `${dependencies.sim.label} ${dependencies.sim.iccid ?? ""}` : "None"}</dd></div>
        <div><dt className="text-muted">Tracking subscription</dt><dd>{dependencies.subscription?.status ?? "None"}</dd></div>
        <div><dt className="text-muted">Completed installations</dt><dd>{dependencies.completedInstallations}</dd></div>
        <div><dt className="text-muted">History events</dt><dd>{dependencies.events}</dd></div>
        <div><dt className="text-muted">Last provider contact</dt><dd>{dependencies.lastProviderContact ? formatTimestamp(dependencies.lastProviderContact) : "Unknown"}</dd></div>
      </dl>
      <p className="text-sm text-muted">Kept: {preview.retained.join(", ")}. {preview.providerRecord}</p>
      {preview.blockers.length > 0 && <ul className="space-y-1 text-sm text-negative" aria-label="Decommissioning blockers">
        {preview.blockers.map(row => <li key={row.code}>{row.message}</li>)}</ul>}
      {preview.warnings.length > 0 && <ul className="space-y-1 text-sm text-caution">{preview.warnings.map(text => <li key={text}>{text}</li>)}</ul>}
      {preview.canDecommission && <form className="grid gap-2" onSubmit={event => void submit(event)}>
        <label className="ds-field">Decommissioning reason
          <textarea className="field-control" rows={2} minLength={10} maxLength={500} required value={reason} onChange={event => setReason(event.target.value)} />
        </label>
        <div><Button variant="danger" type="submit" disabled={busy || reason.trim().length < 10}>Decommission Device</Button></div>
      </form>}
    </>}
    {error && <StateNotice error>{error}</StateNotice>}
    {confirmation}
  </section>;
}
