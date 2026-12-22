import { useState } from "react";
import { tenantApi } from "../services/api";
import { Link } from "react-router-dom";
import { useAuth } from "../context/auth-context";
import { useBrand } from "../context/brand";
import VehicleImage from "../components/VehicleImage";
import { Button, ConfirmDialog, StatusBadge } from "../components/WorkspaceUi";
import { formatTimestamp } from "../components/design-system-format";
import { TrackingWorkspace } from "./LiveTrackingPage";
import { ReportWorkspace } from "./VehicleReportsPage";
import { Timeline } from "./AlertsPage";
import VehicleCapacity from "../components/VehicleCapacity";
import VehicleIconPicker from "../components/VehicleIconPicker";
import WorkspaceGps, {InstallationHistory} from "./WorkspaceGps";
import WorkspaceSharing from "./WorkspaceSharing";
import WorkspaceSecurity from "./WorkspaceSecurity";
import WorkspaceConnectivity from "./WorkspaceConnectivity";
import VehicleSetupGuide from "../components/VehicleSetupGuide";

const sections = {overview:"Overview", tracking:"Live Tracking", playback:"Trips & Playback", gps:"GPS Device", connectivity:"Connectivity", history:"Installation History", alerts:"Alerts", sharing:"Location Sharing", security:"Vehicle Security"};

export default function VehicleWorkspace({ vehicle, location, setLocation, actions, onAdd, onSaved }) {
  const { session } = useAuth();
  const brand = useBrand();
  const archived=Boolean(vehicle.archivedAt);
  const [confirm,setConfirm]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const visibleSections=Object.entries(sections).filter(([key])=>!archived || !["gps","connectivity","tracking","sharing","security"].includes(key));
  const requested = location.get("section");
  const current = visibleSections.some(([key])=>key===requested) ? requested : "overview";
  // UVW-13: the setup guide stays open across sections until it is finished or closed.
  const setup = location.get("setup")==="1" && Boolean(onAdd) && !archived;
  const openSection = (section, keepSetup = setup) => setLocation({vehicle:String(vehicle.id),section,...(archived && {archive:"1"}),...(keepSetup && {setup:"1"})});
  async function archive() {
    setBusy(true);
    setError("");
    try {
      await tenantApi.delete(`/vehicles/${vehicle.id}`);
      setLocation({archive:"1",vehicle:String(vehicle.id),section:"history"});
    } catch(error) {
      setError(error.response?.data?.message || "Could not archive this vehicle.");
    } finally {setBusy(false);setConfirm(false);}
  }
  const personal = session?.profile?.customerType === "personal";

  return <section className="grid min-w-0 gap-4" aria-labelledby="vehicle-workspace-title">
    <header className="grid grid-cols-[4rem_minmax(0,1fr)] gap-3 rounded-panel border border-line bg-panel p-4 sm:grid-cols-[8rem_minmax(0,1fr)] sm:p-5">
      <VehicleImage vehicleId={vehicle.id} imageUrl={vehicle.imageUrl} className="h-16 w-16 rounded-lg object-cover sm:h-24 sm:w-32" />
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Link className="text-sm text-accent" to={archived?"/vehicles?archive=1":"/vehicles"}>Choose another vehicle</Link>
          {onAdd && <Button type="button" onClick={onAdd}>Add Vehicle</Button>}
        </div>
        <h1 id="vehicle-workspace-title" className="break-words text-2xl font-semibold">{vehicle.name}</h1>
        <p className="break-words text-sm text-muted">{[vehicle.registrationNumber,vehicle.make,vehicle.model].filter(Boolean).join(" · ")}</p>
        {archived ? <StatusBadge tone="neutral">Archived</StatusBadge> :
          <StatusBadge domain="connectivity" status={vehicle.traccarDeviceId ? vehicle.gpsStatus : "uninstalled"} />}
      </div>
    </header>
    <nav aria-label="Vehicle workspace sections" className="flex flex-wrap gap-2">
      {visibleSections.map(([section,label]) => <Button key={section} type="button" variant={current === section ? "primary" : "secondary"}
        aria-current={current === section ? "page" : undefined}
        onClick={() => openSection(section)}>{label}</Button>)}
    </nav>
    {setup && <VehicleSetupGuide vehicle={vehicle} open={section => openSection(section, true)} onClose={() => openSection(current, false)} />}
    {error && <p role="alert">{error}</p>}
    {confirm && <ConfirmDialog title="Archive vehicle?" description="The tracker will be removed and the vehicle slot will become available. Authorized history is retained." destructive busy={busy} confirmLabel="Archive Vehicle" onClose={()=>setConfirm(false)} onConfirm={()=>void archive()} />}
    {current === "overview" && <section className="grid gap-4 rounded-panel border border-line bg-panel p-4 sm:p-5">
      <dl className="grid gap-3 break-words text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div><dt className="text-muted">GPS installation</dt><dd>{vehicle.traccarDeviceId ? `Device #${vehicle.traccarDeviceId}` : "No device installed"}</dd></div>
        <div><dt className="text-muted">Last Updated</dt><dd>{formatTimestamp(vehicle.lastUpdate)}</dd></div>
        {!personal && <>
          <div><dt className="text-muted">Group</dt><dd>{vehicle.groupName || "Ungrouped"}</dd></div>
          <div><dt className="text-muted">Driver</dt><dd>{vehicle.driverName || "Unassigned"}</dd></div>
        </>}
      </dl>
      {!archived && <VehicleIconPicker vehicleId={vehicle.id} canEdit={Boolean(onAdd)} />}
      {actions}
      {!archived && <VehicleCapacity />}
      {onAdd && <div className="flex flex-wrap gap-2">
        {!vehicle.traccarDeviceId && !setup && <Button variant="primary" onClick={()=>openSection("overview", true)}>Setup Guide</Button>}
        <Button onClick={()=>setConfirm(true)}>Archive Vehicle</Button></div>}
    </section>}
    {current === "tracking" && <TrackingWorkspace vehicleId={vehicle.id} personal={personal} brand={brand} />}
    {current === "playback" && <ReportWorkspace key={location.get("at") ?? "period"} vehicleId={vehicle.id} focusTime={location.get("at")} />}
    {current === "gps" && <WorkspaceGps key={vehicle.traccarDeviceId ?? "uninstalled"} vehicle={vehicle} actions={actions} canManage={Boolean(onAdd)}
      canRegister={Boolean(onAdd) && session?.profile?.role==="tenant_admin" && !personal} onSaved={onSaved} />}
    {current === "connectivity" && <WorkspaceConnectivity vehicle={vehicle} />}
    {current === "history" && <InstallationHistory vehicleId={vehicle.id} />}
    {current === "alerts" && <Timeline vehicleId={vehicle.id} />}
    {current === "sharing" && <WorkspaceSharing vehicle={vehicle} />}
    {current === "security" && <WorkspaceSecurity vehicle={vehicle} />}
  </section>;
}
