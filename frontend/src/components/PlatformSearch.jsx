import { Archive, Building2, Cpu, MapPinned, Receipt, Smartphone, Truck, UserRound, Users, UsersRound } from "lucide-react";
import GlobalSearch from "./GlobalSearch";
import { platformApi, resellerApi, tenantApi } from "../services/api";

const platformResources = {
  customer: { label: "Customers", icon: Users, path: id => `/platform/customers/${id}` },
  vehicle: { label: "Vehicles", icon: Truck, path: id => `/platform/vehicles?vehicleId=${id}` },
  gps: { label: "GPS Devices", icon: Cpu, path: id => `/platform/devices?deviceId=${id}` },
  reseller: { label: "Resellers", icon: Building2, path: id => `/platform/resellers/${id}` },
  sim: { label: "SIM Cards", icon: Smartphone, path: id => `/platform/connectivity?simId=${id}` },
};

export default function PlatformSearch({ groups }) {
  return <GlobalSearch groups={groups} client={platformApi} endpoint="/platform/ops/search" resources={platformResources}
    dialogLabel="Platform Global Search" inputLabel="Search platform resources" placeholder="Search customers, vehicles, devices and more" />;
}

// PO Decision 7: the server returns only categories the signed-in role may open; these map them to pages.
const tenantResources = {
  vehicle: { label: "Vehicles", icon: Truck, path: id => `/vehicles?vehicle=${id}` },
  archived: { label: "Archived Vehicles", icon: Archive, path: id => `/vehicles?archive=1&vehicle=${id}` },
  subscription: { label: "Tracking Subscriptions", icon: Receipt, path: () => "/billing" },
  driver: { label: "Drivers", icon: UserRound, path: id => `/fleet?driver=${id}` },
  group: { label: "Vehicle Groups", icon: UsersRound, path: id => `/fleet?group=${id}` },
  geofence: { label: "Geofences", icon: MapPinned, path: id => `/alerts?tab=geofences&geofence=${id}` },
  gps: { label: "GPS Devices", icon: Cpu, path: id => `/devices?device=${id}` },
  // Step 43.6: a SIM result carries its tracker's device id as the parent and opens that device's card.
  sim: { label: "SIM Cards", icon: Smartphone, path: (_id, row) => row.parent ? `/devices?device=${row.parent}` : "/devices" },
  user: { label: "Users", icon: Users, path: id => `/users?user=${id}` },
};

export function TenantSearch({ groups }) {
  return <GlobalSearch groups={groups} client={tenantApi} endpoint="/search" resources={tenantResources}
    dialogLabel="Workspace Search" inputLabel="Search your workspace" placeholder="Search vehicles, drivers, geofences and more" />;
}

const resellerResources = {
  customer: { label: "Customers", icon: Users, path: id => `/reseller/customers/${id}` },
  vehicle: { label: "Customer Vehicles", icon: Truck, path: id => `/reseller/vehicles/${id}` },
  subscription: { label: "Tracking Subscriptions", icon: Receipt, path: (_id, row) => `/reseller/customers/${row.parent}` },
  gps: { label: "GPS Devices", icon: Cpu, path: (_id, row) => lookupPath("/reseller/inventory", row.lookup) ?? "/reseller/inventory" },
  sim: { label: "SIM Cards", icon: Smartphone, path: (_id, row) => lookupPath("/reseller/sims", row.lookup) ?? "/reseller/sims" },
};

// Step 43.6: GPS and SIM results open their list page filtered by the tracker identifier the result carries.
function lookupPath(base, lookup) {
  return typeof lookup === "string" && lookup.trim() && lookup.length <= 100 ? `${base}?q=${encodeURIComponent(lookup.trim())}` : null;
}

export function ResellerSearch({ groups }) {
  return <GlobalSearch groups={groups} client={resellerApi} endpoint="/reseller/search" resources={resellerResources}
    dialogLabel="Reseller Search" inputLabel="Search your customers and stock" placeholder="Search customers, vehicles, devices and SIMs" />;
}
