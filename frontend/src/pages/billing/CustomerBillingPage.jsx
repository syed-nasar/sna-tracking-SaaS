import CustomerPageHeader from "../../components/CustomerPageHeader";
import { useState } from "react";
import { Button, RefreshButton, StatusBadge } from "../../components/WorkspaceUi";
import TenantLayout from "../../components/TenantLayout";
import { useAuth } from "../../context/auth-context";
import { InvoiceDetails } from "./BillingInvoices";
import { DataList,Pagination,Panel,ReadState } from "./BillingUi";
import { money,title,useBillingGet } from "./billing-data";

export default function CustomerBillingPage() {
  const { session } = useAuth();
  const allowed = session?.profile?.role==="tenant_admin";
  const personal = session?.profile?.customerType==="personal";
  const [offset,setOffset] = useState(0);
  const [selected,setSelected] = useState(null);
  const [subscriptionRevision,retrySubscription] = useState(0);
  const [invoiceRevision,retryInvoices] = useState(0);
  const subscriptions = useBillingGet(allowed ? "/subscriptions" : null,{ limit:1 },subscriptionRevision,false);
  const invoices = useBillingGet(allowed ? "/invoices" : null,{ offset },invoiceRevision,false);
  const [trackingOffset,setTrackingOffset] = useState(0);
  const tracking = useBillingGet(allowed ? "/tracking-subscriptions" : null,{ offset:trackingOffset },subscriptionRevision,false);
  const sub = subscriptions.data?.data[0];
  const label = personal ? "My Billing" : "Company Billing";
  return <TenantLayout title={label}>
    <main className="mx-auto max-w-screen-2xl space-y-4 p-4 sm:p-6">
      <CustomerPageHeader title={label} description="Review your subscription, renewal dates, and issued invoices.">
        {allowed && <RefreshButton busy={(!subscriptions.data && !subscriptions.error) || (!invoices.data && !invoices.error)}
          onRefresh={() => { retrySubscription(value => value + 1); retryInvoices(value => value + 1); }} />}
      </CustomerPageHeader>
      {!allowed ? <Panel><p>Only your account administrator can view billing records.</p></Panel> : <>
        <p className="text-sm text-muted">Online payments are not integrated. Recorded payments appear in each invoice.</p>
        <Panel>
          <h2 className="text-lg font-semibold">Subscription</h2>
          <ReadState {...subscriptions} empty={!sub} emptyText="No subscription recorded." />
          {subscriptions.error && <Button onClick={() => retrySubscription(value => value + 1)}>Retry Subscription</Button>}
          {sub && <DataList values={[
            ["Plan",sub.plan_name],["Status",<StatusBadge domain="subscription" status={sub.effective_status}>{title(sub.effective_status)}</StatusBadge>],
            ["Next Billing Date (PKT)",["active","trialing","past_due"].includes(sub.status) ? sub.next_bill_on : "—"],
            ["Price",money(sub.effective_base,sub.currency)],
            ...(!personal ? [["Included Devices",sub.included_devices],["User Limit",sub.user_limit]] : []),
            ...(sub.trial_ends_on ? [["Trial ends (PKT)",sub.trial_ends_on]] : []),
            ...(sub.grace_until ? [["Payment grace through (PKT)",sub.grace_until]] : []),
            ...(sub.entitlements.warning ? [["Billing notice",title(sub.entitlements.warning)]] : []),
          ]} />}
          {sub && ["active","trialing","past_due"].includes(sub.status) && sub.days_to_renewal <= sub.notice_days &&
            <p role="status" className="text-sm text-accent">{sub.days_to_renewal <= 0
              ? "The scheduled billing date has been reached."
              : `Renewal is scheduled in ${sub.days_to_renewal} ${sub.days_to_renewal === 1 ? "day" : "days"}.`}</p>}
        </Panel>
        <Panel>
          <h2 className="text-lg font-semibold">GPS Tracking Subscriptions</h2>
          <p className="text-sm text-muted">You are billed for active tracking subscriptions only. Spare or uninstalled trackers are not billed.</p>
          <ReadState {...tracking} empty={tracking.data?.data?.length===0} emptyText="No GPS tracking subscriptions are active." />
          <ul className="divide-y divide-line" aria-label="GPS tracking subscriptions">
            {tracking.data?.data?.map(row => <li key={row.id} className="break-words py-2 text-sm">
              <span className="font-semibold">{row.vehicle_name ?? "No vehicle"}</span> · {row.device_name || row.device_identifier} · <StatusBadge tone={{ active:"positive",suspended:"caution",cancelled:"neutral" }[row.status]}>{title(row.status)}</StatusBadge>
              <span className="block text-muted">From {row.starts_on}{row.ends_on ? ` to ${row.ends_on}` : ""} (PKT)</span>
              {row.prepaid_until && <span className="block text-muted">Already paid through {row.prepaid_until} (PKT): not billed again for that time</span>}
            </li>)}
          </ul>
          <Pagination result={tracking.data?.pagination ? tracking.data : null} offset={trackingOffset} onChange={setTrackingOffset} />
        </Panel>
        <div className="grid items-start gap-5 xl:grid-cols-2">
          <Panel>
            <h2 className="text-lg font-semibold">Issued Invoices</h2>
            <ReadState {...invoices} empty={invoices.data?.data.length===0} emptyText="No invoices issued yet." />
            {invoices.error && <Button onClick={() => retryInvoices(value => value + 1)}>Retry Invoices</Button>}
            <ul className="divide-y divide-line">
              {invoices.data?.data.map((row) => <li key={row.id} className="py-2">
                <button className="w-full break-words text-left font-semibold hover:text-accent" onClick={() => setSelected(row.id)}>
                  {row.invoice_number}
                </button>
                <p className="text-sm text-muted">{row.issued_on} PKT · <StatusBadge domain="invoice" status={row.status} /> · {money(row.total,row.currency)}</p>
              </li>)}
            </ul>
            <Pagination result={invoices.data} offset={offset} onChange={setOffset} />
          </Panel>
          {selected && <InvoiceDetails key={selected} id={selected} platform={false} />}
        </div>
      </>}
    </main>
  </TenantLayout>;
}
