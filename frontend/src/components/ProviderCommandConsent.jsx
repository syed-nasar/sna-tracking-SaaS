import { useEffect, useState } from "react";
import { tenantApi } from "../services/api";
import { StateNotice } from "./WorkspaceUi";
import { formatTimestamp } from "./design-system-format";
import { NOTIFICATION_EVENTS } from "./vehicle-safety-format";

// PO Decisions 4 and 9: the customer decides whether its service provider (SNA or its reseller) may send
// vehicle security commands, and sees a record of every command outcome. Notifications are simulated:
// nothing is sent by email or SMS in this environment.
export default function ProviderCommandConsent({ panelClass }) {
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      tenantApi.get("/vehicle-security/provider-consent", { signal: controller.signal }),
      tenantApi.get("/vehicle-security/notifications", { signal: controller.signal }),
    ]).then(([consent, notifications]) => {
      if (controller.signal.aborted) return;
      const valid = typeof consent.data?.providerMaySendCommands === "boolean" && Array.isArray(notifications.data?.items);
      setState(valid ? { consent: consent.data.providerMaySendCommands, items: notifications.data.items } : { error: "Vehicle security settings are unavailable." });
    }).catch(failure => {
      if (!controller.signal.aborted) setState({ error: failure.response?.data?.message || "Vehicle security settings are unavailable." });
    });
    return () => controller.abort();
  }, [revision]);

  async function change(value) {
    setBusy(true); setError("");
    try { await tenantApi.put("/vehicle-security/provider-consent", { providerMaySendCommands: value }); setRevision(current => current + 1); }
    catch (failure) { setError(failure.response?.data?.message || "The setting could not be saved."); }
    finally { setBusy(false); }
  }

  return <section className={panelClass} aria-labelledby="provider-consent-title">
    <h2 id="provider-consent-title" className="text-lg font-semibold">Service Provider Vehicle Security</h2>
    {!state && <p role="status">Loading vehicle security settings…</p>}
    {state?.error && <StateNotice error onRetry={() => { setState(null); setRevision(value => value + 1); }}>{state.error}</StateNotice>}
    {state && !state.error && <>
      <label className="flex items-start gap-2">
        <input type="checkbox" className="mt-1" checked={state.consent} disabled={busy} onChange={event => void change(event.target.checked)} />
        <span><span className="font-medium">Allow my service provider to immobilize or mobilize my vehicles</span>
          <span className="block text-sm text-muted">Your provider acts under its own name, with the same safety checks and password confirmation. You can withdraw this at any time, and it takes effect immediately.</span></span>
      </label>
      <div>
        <h3 className="font-medium">Vehicle Security Notifications</h3>
        <p className="text-sm text-muted">Simulated: these are recorded here only and are not sent by email or SMS.</p>
        {state.items.length === 0 ? <p className="mt-2 text-sm">No vehicle security activity yet.</p> :
          <ul className="mt-2 divide-y divide-line" aria-label="Vehicle security notifications">{state.items.map(item => <li key={item.id} className="py-2 text-sm">
            <span className="font-medium break-words">{item.vehicleName}</span>: {item.command === "immobilize" ? "Immobilize" : "Mobilize"} {NOTIFICATION_EVENTS[item.event] ?? item.event}
            <span className="block text-muted">{formatTimestamp(item.createdAt)}</span></li>)}</ul>}
      </div>
    </>}
    {error && <p role="alert" className="text-negative">{error}</p>}
  </section>;
}
