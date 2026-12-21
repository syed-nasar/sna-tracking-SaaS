import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import AppShell from "../components/AppShell";
import { resellerGroups } from "../components/workspace-navigation";
import { BackLink, StateNotice } from "../components/WorkspaceUi";
import { useAuth } from "../context/auth-context";
import { resellerApi } from "../services/api";
import { CustomerAlertWorkspace } from "./AlertsPage";

// PO Decision 4: a Reseller reviews alerts and maintains alert rules and geofences for an assigned customer.
export default function ResellerCustomerAlerts() {
  const { id } = useParams();
  const { session } = useAuth();
  const [customer, setCustomer] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    resellerApi.get(`/reseller/customers/${encodeURIComponent(id)}`, { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setCustomer({ id, name: data?.name }); })
      .catch(error => { if (!controller.signal.aborted) setCustomer({ id, error: error.response?.data?.message || "Customer not found." }); });
    return () => controller.abort();
  }, [id]);
  const current = customer?.id === id ? customer : null;
  return <AppShell reseller title="Reseller Workspace" workspaceLabel="Reseller"
    workspace={session?.profile?.display_name || "Reseller Workspace"} groups={resellerGroups}>
    <div className="mx-auto grid max-w-screen-2xl gap-2 px-4 pt-4 sm:px-6">
      <BackLink to={`/reseller/customers/${encodeURIComponent(id)}`}>Back to Customer Details</BackLink>
    </div>
    {!current && <StateNotice loading>Loading customer</StateNotice>}
    {current?.error && <div className="p-4 sm:p-6"><StateNotice error>{current.error}</StateNotice></div>}
    {current?.name && <CustomerAlertWorkspace key={id} client={resellerApi} customerName={current.name}
      vehiclePath={vehicleId => `/reseller/vehicles/${encodeURIComponent(vehicleId)}`}
      base={`/reseller/customers/${encodeURIComponent(id)}/alerts`} />}
  </AppShell>;
}
