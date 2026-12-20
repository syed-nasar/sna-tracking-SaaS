import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { tenantApi } from "../services/api";
import { useAuth } from "../context/auth-context";
import { StatusBadge } from "../components/WorkspaceUi";
import { formatTimestamp } from "../components/design-system-format";
import SimConnectivityPanel from "../components/SimConnectivityPanel";

// UVW-14: GPS and SIM connectivity in the vehicle workspace. It reuses the Decision 3 SIM API;
// SIM details are shown only to Business administrators and managers, and edited only by administrators.
export default function WorkspaceConnectivity({ vehicle }) {
  const { session } = useAuth();
  const business = session?.profile?.customerType === "business";
  const simVisible = business && ["tenant_admin", "manager"].includes(session?.profile?.role);
  const simEditable = simVisible && session?.profile?.role === "tenant_admin";
  const installed = Boolean(vehicle.traccarDeviceId);
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!simVisible || !installed) return undefined;
    const controller = new AbortController();
    tenantApi.get(`/connectivity/vehicles/${vehicle.id}`, { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setResult({ data, key: vehicle.id }); })
      .catch(() => { if (!controller.signal.aborted) setResult({ error: true, key: vehicle.id }); });
    return () => controller.abort();
  }, [simVisible, installed, vehicle.id, vehicle.traccarDeviceId]);

  const current = result?.key === vehicle.id ? result : null;
  const sim = current?.data ? (current.data.sim?.simId ? current.data.sim : null) : undefined;

  return <section className="grid gap-4 rounded-panel border border-line bg-panel p-4 sm:p-5" aria-labelledby="workspace-connectivity-title">
    <div>
      <h2 id="workspace-connectivity-title" className="text-lg font-semibold">GPS and SIM Connectivity</h2>
      <p className="text-sm text-muted">Connection state of the installed tracker{simVisible ? " and the SIM recorded for it" : ""}.</p>
    </div>
    <dl className="grid gap-3 break-words text-sm sm:grid-cols-2 lg:grid-cols-3">
      <div><dt className="text-muted">GPS Connectivity</dt><dd>
        <StatusBadge domain="connectivity" status={installed ? vehicle.gpsStatus : "uninstalled"} /></dd></div>
      <div><dt className="text-muted">Tracker</dt><dd>{installed ? (current?.data?.device?.name || `Device #${vehicle.traccarDeviceId}`) : "No device installed"}</dd></div>
      <div><dt className="text-muted">Last Updated</dt><dd>{formatTimestamp(vehicle.lastUpdate)}</dd></div>
    </dl>
    {simVisible && installed && <section className="grid gap-2 border-t border-line pt-3 text-sm" aria-label="SIM connectivity">
      <h3 className="font-semibold">SIM Connectivity</h3>
      <SimConnectivityPanel sim={sim} error={Boolean(current?.error)} canEdit={simEditable} save={async body => {
        const { data } = await tenantApi.patch(`/connectivity/sims/${sim.simId}`, body);
        setResult(value => ({ ...value, data: { ...value.data, sim: { ...sim, customerLabel: data.customerLabel, customerNotes: data.customerNotes } } }));
      }} />
      <p><Link className="text-accent" to="/devices">Open GPS Devices</Link></p>
    </section>}
    {!installed && <p className="text-sm text-muted">Install a GPS device to see its connectivity.</p>}
  </section>;
}
