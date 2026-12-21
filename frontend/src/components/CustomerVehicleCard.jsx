import { Link } from "react-router-dom";
import { MapPinned } from "lucide-react";
import VehicleImage from "./VehicleImage";
import VehicleIconBadge from "./VehicleIconBadge";
import { StatusBadge } from "./WorkspaceUi";
import { hasInstalledGps } from "./customer-vehicle-metrics";

export function VehicleGpsBadges({ vehicle }) {
  const installed = hasInstalledGps(vehicle);
  return <>
    <StatusBadge tone={installed ? "info" : "neutral"}>{installed ? "GPS Installed" : "No GPS Installed"}</StatusBadge>
    {installed && <StatusBadge domain="connectivity" status={vehicle.gpsStatus} />}
  </>;
}

export default function CustomerVehicleCard({ vehicle, children, showVehicleId = false, iconKey = null }) {
  const name = vehicle.name || `Vehicle ${vehicle.id}`;
  const model = [vehicle.make, vehicle.model, vehicle.year].filter(Boolean).join(" ");
  return <li className="customer-vehicle-card overflow-hidden rounded-panel border border-line bg-panel">
    <VehicleImage vehicleId={vehicle.id} imageUrl={vehicle.imageUrl} iconKey={iconKey} className="aspect-[5/2] w-full" />
    <div className="grid gap-3 p-3 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-2 break-words font-semibold"><VehicleIconBadge iconKey={iconKey} />
            <Link className="hover:text-accent hover:underline" to={`/vehicles?vehicle=${encodeURIComponent(vehicle.id)}`}>{name}</Link></h3>
          <p className="break-words text-sm text-muted">{vehicle.registrationNumber || "Registration unavailable"}</p>
          {model && <p className="break-words text-xs text-muted">{model}</p>}
          {showVehicleId && <p className="break-words text-xs text-muted">Vehicle ID #{vehicle.id}</p>}
        </div>
        <StatusBadge domain="lifecycle" status={vehicle.status} />
      </div>
      <div className="flex flex-wrap items-center gap-2"><VehicleGpsBadges vehicle={vehicle} /></div>
      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
        <Link className="control" to="/tracking"><MapPinned size={15} aria-hidden="true" />Live Tracking</Link>
        {children}
      </div>
    </div>
  </li>;
}
