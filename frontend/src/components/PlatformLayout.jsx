import { Building2,Cpu, LayoutDashboard, Receipt, ShieldAlert, Signal, UserPlus, Users, Activity, ClipboardList, ListChecks, Truck } from "lucide-react";
import { Outlet } from "react-router-dom";
import AppShell from "./AppShell";
import { detailPaths } from "./workspace-navigation";

const groups = [
  { name: "Platform", items: [
    { to: "/platform/dashboard", label: "Platform Dashboard", icon: LayoutDashboard, end: true },
    { to: "/platform/customers", label: "Customers", icon: Users,
      details: [{ path: detailPaths.platformCustomer, title: "Customer Details" }] },
    { to: "/platform/tenants/new", label: "Create Customer", icon: UserPlus, parent: "/platform/customers" },
    { to: "/platform/resellers", label: "Resellers", icon: Building2,
      details: [{ path: detailPaths.platformReseller, title: "Reseller Details" }] },
    { to: "/platform/vehicles", label: "Vehicles", title: "Vehicle Directory", icon: Truck, end: true },
  ] },
  { name: "Operations", items: [
    { to: "/platform/devices", label: "GPS Device Inventory", icon: Cpu },
    { to: "/platform/connectivity", label: "SIM & Connectivity", icon: Signal },
    { to: "/platform/operations", label: "Operations Center", icon: ListChecks },
    { to: "/platform/health", label: "System Health", icon: Activity },
    { to: "/platform/alerts", label: "Alert Diagnostics", icon: ShieldAlert },
  ] },
  { name: "Finance", items: [
    { to: "/platform/billing", label: "Subscriptions & Billing", icon: Receipt },
  ] },
  { name: "Compliance", items: [
    { to: "/platform/audit", label: "Audit Logs", icon: ClipboardList },
  ] },
];

export default function PlatformLayout() {
  return <AppShell platform title="Platform Administration" workspace="Platform Administration" workspaceLabel="Platform" groups={groups}>
    <Outlet />
  </AppShell>;
}
