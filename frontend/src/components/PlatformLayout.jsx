import { Building2,Cpu, LayoutDashboard, Receipt, ShieldAlert, Signal, Users, Activity, ClipboardList, ListChecks, Truck, FileUp, Mail } from "lucide-react";
import { Outlet } from "react-router-dom";
import AppShell from "./AppShell";
import { detailPaths } from "./workspace-navigation";
import PageErrorBoundary from "./PageErrorBoundary";

const groups = [
  { name: "Platform", items: [
    { to: "/platform/dashboard", label: "Platform Dashboard", icon: LayoutDashboard, end: true },
    { to: "/platform/customers", label: "Customers", icon: Users,
      details: [
        { path: "/platform/tenants/new", title: "Create Customer" },
        { path: detailPaths.platformCustomer, title: "Customer Details" },
      ] },
    { to: "/platform/resellers", label: "Resellers", icon: Building2,
      details: [{ path: detailPaths.platformReseller, title: "Reseller Details" }] },
    { to: "/platform/vehicles", label: "Vehicles", title: "Vehicle Directory", icon: Truck, end: true,
      details: [{ path: detailPaths.platformVehicle, title: "Vehicle Workspace" }] },
  ] },
  { name: "Operations", items: [
    { to: "/platform/devices", label: "GPS Device Inventory", icon: Cpu },
    { to: "/platform/connectivity", label: "SIM & Connectivity", icon: Signal },
    { to: "/platform/operations", label: "Operations Center", icon: ListChecks },
    { to: "/platform/imports", label: "Data Import", icon: FileUp },
    { to: "/platform/health", label: "System Health", icon: Activity },
    { to: "/platform/email", label: "Email Delivery", icon: Mail },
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
    <PageErrorBoundary><Outlet /></PageErrorBoundary>
  </AppShell>;
}
