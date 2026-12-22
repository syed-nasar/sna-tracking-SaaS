import CustomerPageHeader from "../components/CustomerPageHeader";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { RefreshButton, StateNotice, StatusBadge } from "../components/WorkspaceUi";
import TenantLayout from "../components/TenantLayout";
import { useAuth } from "../context/auth-context";
import { tenantApi } from "../services/api";
import SimConnectivityPanel from "../components/SimConnectivityPanel";
import { requestedRecordClass, useRequestedRecord } from "../components/use-requested-record";

export default function CustomerDevicesPage() {
  const { session } = useAuth();
  const title = session.profile.customerType === "personal" ? "My GPS Devices" : "Fleet GPS Devices";
  // PO Decision 3: SIM details for business administrators and managers only.
  const simVisible = session.profile.customerType === "business" && ["tenant_admin", "manager"].includes(session.profile.role);
  const simEditable = simVisible && session.profile.role === "tenant_admin";
  const [revision, setRevision] = useState(0);
  const [completed, setCompleted] = useState(-1);
  const busy = revision !== completed;
  const refresh = () => setRevision(value => value + 1);
  const [devices, setDevices] = useState(null);
  const [error, setError] = useState("");
  const [connectivity, setConnectivity] = useState(null);
  const [connectivityError, setConnectivityError] = useState(false);
  // Step 43.6: workspace search opens /devices?device=<id> on that device's card.
  const target = useRequestedRecord("device", devices, "gps-device");

  useEffect(() => {
    const controller = new AbortController();
    const deviceRequest = tenantApi.get("/vehicles/devices", { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) { setDevices(data); setError(""); }
    })
      .catch((error) => {
        if (!controller.signal.aborted) setError(error.response?.data?.message || "Could not load GPS devices.");
      });
    const connectivityRequest = !simVisible ? Promise.resolve() : tenantApi.get("/connectivity", { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) { setConnectivity(new Map(data.map((item) => [item.deviceId, item]))); setConnectivityError(false); } })
      .catch(() => { if (!controller.signal.aborted) setConnectivityError(true); });
    void Promise.all([deviceRequest, connectivityRequest]).then(() => {
      if (!controller.signal.aborted) setCompleted(revision);
    });
    return () => controller.abort();
  }, [revision, simVisible]);

  return (
    <TenantLayout title={title}>
      <main className="mx-auto max-w-screen-2xl space-y-4 p-4 sm:p-6">
        <CustomerPageHeader title={title} description={simVisible ? "Review allocated devices, vehicle installation, and available SIM details." : "Review allocated devices and vehicle installation."}>
          <RefreshButton busy={busy} onRefresh={refresh} />
          <Link className="control" to="/vehicles">View Vehicles</Link>
        </CustomerPageHeader>
        {error && <StateNotice error onRetry={busy ? undefined : refresh}>{error}</StateNotice>}
        {!devices && !error && <StateNotice loading>Loading GPS devices…</StateNotice>}
        {!error && devices?.length === 0 && <StateNotice>There are no GPS devices allocated to this account.</StateNotice>}
        {target.missing && devices?.length > 0 && <p role="status" className="text-sm text-muted">The requested GPS device is no longer allocated to this account.</p>}
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {devices?.map((device) => {
            const sim = connectivity?.get(device.id);
            const requested = String(device.id) === target.requested;
            return (
            <li className={"min-w-0 space-y-3 rounded-xl border border-line bg-panel p-5" + requestedRecordClass(requested)} key={device.id}
              id={`gps-device-${device.id}`} tabIndex={-1} aria-current={requested ? "true" : undefined}>
              <h2 className="break-words font-semibold">
                {device.deviceName || [device.manufacturer, device.model].filter(Boolean).join(" ") || "GPS Device"}
              </h2>
              {device.uniqueId && <p className="break-all text-sm text-muted">{device.uniqueId}</p>}
              <dl className="grid gap-3 text-sm">
                <div><dt className="text-muted">Inventory Status</dt><dd><StatusBadge domain="lifecycle" status={device.lifecycleStatus}/></dd></div>
                <div><dt className="text-muted">GPS Connectivity</dt><dd><StatusBadge domain="connectivity" status={device.gpsStatus}/></dd></div>
                <div><dt className="text-muted">Vehicle</dt><dd className="break-words">{device.vehicleName && /^[1-9]\d{0,18}$/.test(String(device.vehicleId ?? ""))
                  ? <Link className="text-accent hover:underline" to={`/vehicles?vehicle=${device.vehicleId}`}>{device.vehicleName}</Link>
                  : device.vehicleName || "Uninstalled"}</dd></div>
              </dl>
              {simVisible && <section className="space-y-2 border-t border-line pt-3 text-sm">
                <h3 className="font-semibold">SIM Connectivity</h3>
                <SimConnectivityPanel sim={connectivity ? (sim ?? null) : undefined} error={connectivityError} canEdit={simEditable} save={async body => {
                  const { data } = await tenantApi.patch(`/connectivity/sims/${sim.simId}`, body);
                  setConnectivity(current => new Map(current).set(device.id, { ...sim, customerLabel: data.customerLabel, customerNotes: data.customerNotes }));
                }} />
              </section>}
            </li>
            );
          })}
        </ul>
      </main>
    </TenantLayout>
  );
}
