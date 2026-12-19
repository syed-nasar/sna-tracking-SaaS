import { useEffect, useState } from "react";
import { tenantApi } from "../services/api";
import { StateNotice } from "./WorkspaceUi";

// Company administrator controls for PO Decision 5 (manager location sharing policy)
// and Decision 9A (explicit per-manager grant for vehicle security commands).
export default function VehicleSafetySettings({ usersKey, panelClass }) {
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      tenantApi.get("/vehicles/sharing-policy", { signal: controller.signal }),
      tenantApi.get("/vehicle-security/manager-permissions", { signal: controller.signal }),
    ]).then(([policy, permissions]) => {
      if (controller.signal.aborted) return;
      const valid = typeof policy.data?.managersMayShare === "boolean" && Array.isArray(permissions.data?.managers);
      setState(valid ? { policy: policy.data, managers: permissions.data.managers } : { error: "Vehicle safety settings are unavailable." });
    }).catch(failure => {
      if (!controller.signal.aborted) setState({ error: failure.response?.data?.message || "Vehicle safety settings are unavailable." });
    });
    return () => controller.abort();
  }, [usersKey, revision]);

  async function save(request) {
    setBusy(true); setError("");
    try { await request(); setRevision(value => value + 1); }
    catch (failure) { setError(failure.response?.data?.message || "The setting could not be saved."); }
    finally { setBusy(false); }
  }

  return <section className={panelClass} aria-labelledby="vehicle-safety-settings">
    <h2 id="vehicle-safety-settings" className="mb-1 text-lg font-semibold">Vehicle Safety Permissions</h2>
    <p className="mb-4 text-sm text-muted">Company administrators can always share locations and send vehicle security commands. Viewers never can.</p>
    {!state && <p role="status">Loading permissions…</p>}
    {state?.error && <StateNotice error onRetry={() => { setState(null); setRevision(value => value + 1); }}>{state.error}</StateNotice>}
    {state?.policy && <div className="grid gap-4">
      <label className="flex items-start gap-2">
        <input type="checkbox" className="mt-1" checked={state.policy.managersMayShare} disabled={busy || !state.policy.canChange}
          onChange={event => void save(() => tenantApi.put("/vehicles/sharing-policy", { managersMayShare: event.target.checked }))} />
        <span><span className="font-medium">Managers may create and revoke location links</span>
          <span className="block text-sm text-muted">Location links let people without an account see a vehicle's position until the link expires.</span></span>
      </label>
      <div>
        <h3 className="font-medium">Managers allowed to immobilize or mobilize vehicles</h3>
        {state.managers.length === 0 ? <p className="text-sm text-muted">There are no active managers.</p> :
          <ul className="mt-2 divide-y divide-line">{state.managers.map(manager => <li key={manager.userId} className="py-2">
            <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={manager.allowed} disabled={busy}
              onChange={event => void save(() => tenantApi.put(`/vehicle-security/manager-permissions/${manager.userId}`, { allowed: event.target.checked }))} />
              <span className="min-w-0"><span className="break-words">{manager.name}</span><span className="block break-all text-sm text-muted">{manager.email}</span></span></label>
          </li>)}</ul>}
      </div>
    </div>}
    {error && <p role="alert" className="mt-3 text-negative">{error}</p>}
  </section>;
}
