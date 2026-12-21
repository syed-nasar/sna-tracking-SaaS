import { matchPath } from "react-router-dom";
import { Building2, ChartNoAxesCombined, Cpu, FileUp, Palette, Signal, Truck, UserPlus } from "lucide-react";

export const detailPaths = {
  platformCustomer: "/platform/customers/:id",
  platformReseller: "/platform/resellers/:id",
  resellerCustomer: "/reseller/customers/:id",
  resellerVehicle: "/reseller/vehicles/:id",
  platformVehicle: "/platform/vehicles/:id/actions",
  alert: "/alerts/events/:eventId",
};

export const resellerCreateCustomer = "/reseller/customers/new";

export const resellerGroups = [
  { name: "Reseller", items: [
    { to: "/reseller/dashboard", label: "Dashboard", icon: ChartNoAxesCombined },
    { to: "/reseller/customers", label: "Customers", icon: Building2,
      details: [
        { path: resellerCreateCustomer, title: "Create Customer" },
        { path: detailPaths.resellerCustomer, title: "Customer Details" },
      ] },
    { to: resellerCreateCustomer, label: "Create Customer", icon: UserPlus, parent: "/reseller/customers", hidden: true },
  ] },
  { name: "Operations", items: [
    { to: "/reseller/vehicles", label: "Customer Vehicles", icon: Truck, operator: true,
      details: [{ path: detailPaths.resellerVehicle, title: "Vehicle Workspace" }] },
    { to: "/reseller/inventory", label: "GPS Inventory", icon: Cpu },
    { to: "/reseller/sims", label: "SIM Cards", icon: Signal, operator: true },
    // WC-15 D-23: operator page with its own route in App.jsx (DataImport), not a ResellerWorkspace section.
    { to: "/reseller/imports", label: "Data Import", icon: FileUp, operator: true },
  ] },
  { name: "Account", items: [
    { to: "/reseller/settings", label: "Settings & Branding", icon: Palette },
  ] },
];

export function resolveWorkspacePage(groups, pathname, fallback) {
  const items = groups.flatMap(group => group.items);
  const exact = items.find(item => matchPath(item.to, pathname));
  if (exact) {
    if (exact.hidden && exact.parent) {
      const parent = items.find(item => item.to === exact.parent);
      if (parent) return {
        active: parent.to,
        title: exact.title ?? exact.label,
        parent,
        layout: exact.layout,
      };
    }
    return {
      active: exact.to,
      title: exact.title ?? exact.label,
      parent: items.find(item => item.to === exact.parent),
      layout: exact.layout,
    };
  }
  for (const item of items) {
    const detail = item.details?.find(({ path }) => matchPath(path, pathname));
    if (detail) return { active: item.to, title: detail.title, parent: item };
  }
  return { title: fallback };
}
