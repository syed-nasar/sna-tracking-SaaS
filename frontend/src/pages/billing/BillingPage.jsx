import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import BillingPlans from "./BillingPlans";
import BillingSubscriptions from "./BillingSubscriptions";
import BillingInvoices from "./BillingInvoices";
import BillingTracking from "./BillingTracking";
import { BillingLicenses,BillingReport } from "./BillingOverview";
import { Tabs } from "../../components/EnterpriseUi";
import { usePlatformRead } from "../platform/platform-operations-data";
import { PageHeader } from "../../components/WorkspaceUi";

const tabs = [["overview","Billing Overview"],["plans","Plans"],["subscriptions","Subscriptions"],["tracking","Tracking Subscriptions"],["invoices","Invoices"],["licenses","Licensing"]];

export default function BillingPage() {
  const [params,setParams] = useSearchParams();
  const requestedTab=params.get("tab");
  const tab = tabs.some(([id])=>id===requestedTab)?requestedTab:"overview";
  const setTab = (next, customer) => setParams(previous=>{
    const updated=new URLSearchParams(previous);
    updated.set("tab",next);
    if (customer?.id) updated.set("tenantId",customer.id); else updated.delete("tenantId");
    return updated;
  });
  const [invoice,setInvoice] = useState(null);
  const requestedTenant=params.get("tenantId");
  const [selectedTenant,setTenant] = useState(null);
  const validId = /^[1-9][0-9]{0,18}$/.test(requestedTenant??"");
  const remembered = String(selectedTenant?.id)===requestedTenant ? selectedTenant : null;
  const customer = usePlatformRead(validId && !remembered ? "/platform/tenants/"+requestedTenant : null);
  const tenant = validId ? (remembered ?? {id:requestedTenant,name:customer.data?.name ??
    (customer.error ? "Customer Unavailable" : "Loading Customer…")}) : null;
  return <main className="bg-canvas text-ink">
    <div className="mx-auto max-w-7xl space-y-5 p-4 sm:p-8">
      <PageHeader title="Subscriptions & Billing" description="Review billing activity and manage plans, subscriptions, invoices, and licenses." compact />
      <Tabs label="Billing Administration" value={tab} onChange={id=>{setInvoice(null);setTenant(null);setTab(id);}}
        items={tabs.map(([id,label])=>({id,label,content:{
          overview:<BillingReport onCustomer={customer=>{setTenant(customer);setTab("invoices",customer);}}/>,
          plans:<BillingPlans/>,
          subscriptions:<BillingSubscriptions key={requestedTenant} initialTenant={tenant} onInvoice={id=>{
            setInvoice(id);setTab("invoices",tenant);
          }}/>,
          tracking:<BillingTracking key={requestedTenant} initialTenant={tenant}/>,
          invoices:<BillingInvoices key={requestedTenant} initialInvoice={invoice} initialTenant={tenant}/>,
          licenses:<BillingLicenses/>,
        }[id]}))}/>
    </div>
  </main>;
}
