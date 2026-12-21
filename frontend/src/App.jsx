
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
} from "react-router-dom";
import { lazy, Suspense } from "react";

import { AuthProvider } from "./context/AuthContext";
import { useAuth } from "./context/auth-context";
import ProtectedRoute from "./components/ProtectedRoute";
import PlatformAlertDiagnostics from "./pages/platform/PlatformAlertDiagnostics";
import PlatformLayout from "./components/PlatformLayout";
import { detailPaths, resellerCreateCustomer, resellerGroups } from "./components/workspace-navigation";
import { StateNotice } from "./components/WorkspaceUi";
import BrandProvider from "./context/BrandProvider";

import VehiclesPage from "./pages/VehiclesPage";
import AccountPage from "./pages/AccountPage";
import UserManagementPage from "./pages/UserManagementPage";
import FleetOperationsPage from "./pages/FleetOperationsPage";
import CustomerDevicesPage from "./pages/CustomerDevicesPage";

import PlatformCustomers from "./pages/platform/PlatformCustomers";
import PlatformVehicles from "./pages/platform/PlatformVehicles";
import PlatformOperations from "./pages/platform/PlatformOperations";
import PlatformHealth from "./pages/platform/PlatformHealth";
const PlatformEmail = lazy(() => import("./pages/platform/PlatformEmail"));
import PlatformAudit from "./pages/platform/PlatformAudit";
import TenantDetails from "./pages/platform/TenantDetails";
import CompanyOnboarding from "./pages/platform/CompanyOnboarding";
import CustomerBillingPage from "./pages/billing/CustomerBillingPage";
import { PrintableInvoice } from "./pages/billing/BillingInvoices";
import { PlatformPageNotice, ResellerPageNotice, TenantPageNotice } from "./components/PageNotice";
import PageErrorBoundary from "./components/PageErrorBoundary";

const LiveTrackingPage = lazy(() => import("./pages/LiveTrackingPage"));
const DashboardPage = lazy(() => import("./pages/DashboardPage"));
const PlatformDashboard = lazy(() => import("./pages/platform/PlatformDashboard"));
const FuelPurchasesPage = lazy(() => import("./pages/FuelPurchasesPage"));
const VehicleReportsPage = lazy(() => import("./pages/VehicleReportsPage"));
const ResellerWorkspace = lazy(() => import("./pages/ResellerWorkspace"));
const OperatorVehicles = lazy(() => import("./pages/OperatorVehicles"));
const ResellerSims = lazy(() => import("./pages/ResellerSims"));
const DataImport = lazy(() => import("./pages/DataImport"));
const ResellerCustomerAlerts = lazy(() => import("./pages/ResellerCustomerAlerts"));
const AlertsPage = lazy(() => import("./pages/AlertsPage"));
const DeviceInventoryPage = lazy(() => import("./pages/platform/DeviceInventoryPage"));
const SimConnectivityPage = lazy(() => import("./pages/platform/SimConnectivityPage"));
const BillingPage = lazy(() => import("./pages/billing/BillingPage"));

const LoginPage = lazy(() => import("./pages/LoginPage"));
const InvitationAcceptance = lazy(() => import("./pages/InvitationAcceptance"));
const PublicSharePage = lazy(() => import("./pages/PublicSharePage"));

function DeferredPage({ children }) {
  return <Suspense fallback={<main className="p-4 sm:p-7"><StateNotice loading>Loading page…</StateNotice></main>}>
    <PageErrorBoundary>{children}</PageErrorBoundary>
  </Suspense>;
}

// D-22: a signed-in customer who follows an unknown link sees "Page not found" in their workspace. Signed-out
// visitors still go to sign-in, and Platform and Reseller unknown paths are answered inside their own workspaces.
function UnknownRoute() {
  const { session } = useAuth();
  if (session?.type === "tenant") return <TenantPageNotice />;
  return <HomeRedirect />;
}

function HomeRedirect() {
  const { session } = useAuth();

  if (session?.type === "platform") {
    return <Navigate to="/platform/dashboard" replace />;
  }

  if (session?.type === "tenant") {
    return <Navigate to="/dashboard" replace />;
  }
  if(session?.type==="reseller")return <Navigate to="/reseller/dashboard" replace />;

  return <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
      <BrandProvider>
      <PageErrorBoundary><Routes>
        <Route path="/" element={<HomeRedirect />} />

        <Route
          path="/login"
          element={<DeferredPage><LoginPage key="tenant-login" type="tenant" /></DeferredPage>}
        />

        <Route
          path="/platform/login"
          element={<DeferredPage><LoginPage key="platform-login" type="platform" /></DeferredPage>}
        />

        <Route
          path="/accept-invitation"
          element={<DeferredPage><InvitationAcceptance /></DeferredPage>}
        />
        <Route path="/r/:brandSlug/login" element={<DeferredPage><LoginPage key="branded-login" /></DeferredPage>} />
        <Route path="/r/:brandSlug/reseller/login" element={<DeferredPage><LoginPage key="branded-reseller-login" type="reseller" /></DeferredPage>} />
        <Route path="/r/:brandSlug/accept-invitation" element={<DeferredPage><InvitationAcceptance key="branded-acceptance" /></DeferredPage>} />
        <Route path="/r/:brandSlug/activate-admin" element={<DeferredPage><InvitationAcceptance key="reseller-acceptance" reseller /></DeferredPage>} />
        <Route path="/share" element={<DeferredPage><PublicSharePage /></DeferredPage>} />
        <Route path="/reseller/login" element={<DeferredPage><LoginPage key="reseller-login" type="reseller" /></DeferredPage>} />
        <Route element={<ProtectedRoute type="reseller" />}>
          {resellerGroups.flatMap(({ items }) => items).filter(item => !item.operator).map(({ to }) =>
            <Route key={to} path={to} element={<DeferredPage><ResellerWorkspace key={to} onboard={to === resellerCreateCustomer} /></DeferredPage>} />)}
          <Route path={detailPaths.resellerCustomer} element={<DeferredPage><ResellerWorkspace key="customer" /></DeferredPage>} />
        <Route path="/reseller/sims" element={<DeferredPage><ResellerSims /></DeferredPage>} />
          <Route path="/reseller/imports" element={<DeferredPage><DataImport kind="reseller" /></DeferredPage>} />
        <Route path="/reseller/customers/:id/alerts" element={<DeferredPage><ResellerCustomerAlerts /></DeferredPage>} />
        <Route path="/reseller/vehicles" element={<DeferredPage><OperatorVehicles key="reseller-vehicles" kind="reseller" /></DeferredPage>} />
        <Route path={detailPaths.resellerVehicle} element={<DeferredPage><OperatorVehicles key="reseller-vehicle" kind="reseller" /></DeferredPage>} />
        <Route path="/reseller/*" element={<ResellerPageNotice />} />
        </Route>

        {/* Tenant routes */}
        <Route element={<ProtectedRoute type="tenant" />}>
          <Route
            path="/dashboard"
            element={<DeferredPage><DashboardPage /></DeferredPage>}
          />

          <Route
            path="/vehicles"
            element={<VehiclesPage />}
          />

          <Route
            path="/tracking"
            element={<DeferredPage><LiveTrackingPage /></DeferredPage>}
          />
          <Route path="/account" element={<AccountPage />} />
          <Route path="/users" element={<UserManagementPage />} />
          <Route path="/fleet" element={<FleetOperationsPage />} />
          <Route path="/devices" element={<CustomerDevicesPage />} />
          <Route path="/reports/fuel" element={<DeferredPage><FuelPurchasesPage /></DeferredPage>} />
          <Route path="/reports" element={<DeferredPage><VehicleReportsPage /></DeferredPage>} />
          <Route path="/alerts" element={<DeferredPage><AlertsPage /></DeferredPage>} />
          <Route path="/notifications" element={<DeferredPage><AlertsPage notifications /></DeferredPage>} />
          <Route path={detailPaths.alert} element={<DeferredPage><AlertsPage /></DeferredPage>} />
          <Route path="/billing" element={<CustomerBillingPage />} />
          <Route path="/billing/invoices/:id/print" element={<PrintableInvoice platform={false} />} />
        </Route>

        {/* Platform Admin routes */}
        <Route element={<ProtectedRoute type="platform" />}>
          <Route path="/platform/billing/invoices/:id/print" element={<PrintableInvoice platform />} />
          <Route element={<PlatformLayout />}>
            <Route path="/platform/resellers" element={<DeferredPage><ResellerWorkspace key="platform-resellers" platform /></DeferredPage>} />
            <Route path={detailPaths.platformReseller} element={<DeferredPage><ResellerWorkspace key="platform-reseller" platform /></DeferredPage>} />
            <Route path="/platform/devices" element={<DeferredPage><DeviceInventoryPage /></DeferredPage>} />
            <Route path="/platform/connectivity" element={<DeferredPage><SimConnectivityPage /></DeferredPage>} />
          <Route path="/platform/imports" element={<DeferredPage><DataImport kind="platform" /></DeferredPage>} />
            <Route path="/platform/billing" element={<DeferredPage><BillingPage /></DeferredPage>} />
            <Route path="/platform/dashboard" element={<DeferredPage><PlatformDashboard /></DeferredPage>} />
            <Route path="/platform/customers" element={<PlatformCustomers />} />
            <Route path="/platform/vehicles" element={<PlatformVehicles />} />
            <Route path={detailPaths.platformVehicle} element={<DeferredPage><OperatorVehicles key="platform-vehicle" kind="platform" /></DeferredPage>} />
            <Route path="/platform/operations" element={<PlatformOperations />} />
            <Route path="/platform/health" element={<PlatformHealth />} />
            <Route path="/platform/email" element={<DeferredPage><PlatformEmail /></DeferredPage>} />
            <Route path="/platform/audit" element={<PlatformAudit />} />
            <Route path="/platform/alerts" element={<PlatformAlertDiagnostics />} />
            <Route path="/platform/tenants/new" element={<CompanyOnboarding />} />
            <Route path={detailPaths.platformCustomer} element={<TenantDetails />} />
            <Route path="/platform/*" element={<PlatformPageNotice />} />
          </Route>
        </Route>

        <Route path="*" element={<UnknownRoute />} />
      </Routes></PageErrorBoundary>
      </BrandProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
