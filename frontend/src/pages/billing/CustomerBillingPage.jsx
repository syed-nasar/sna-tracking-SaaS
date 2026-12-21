import CustomerPageHeader from "../../components/CustomerPageHeader";
import { useState } from "react";
import { FileText, Info, Radio, Receipt } from "lucide-react";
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
        <p className="wc15-billing-note"><Info size={16} aria-hidden="true" />Online payments are not integrated. Recorded payments appear in each invoice.</p>
        <div className="wc15-billing-grid">
          <Panel className="wc15-billing-card">
            <header className="wc15-billing-head">
              <span className="wc15-billing-icon" aria-hidden="true"><Receipt size={18} /></span>
              <div className="min-w-0"><h2>Subscription</h2>{sub && <p className="wc15-billing-plan">{sub.plan_name}</p>}</div>
              {sub && <StatusBadge domain="subscription" status={sub.effective_status}>{title(sub.effective_status)}</StatusBadge>}
            </header>
            <ReadState {...subscriptions} empty={!sub} emptyText="No subscription recorded." />
            {subscriptions.error && <Button onClick={() => retrySubscription(value => value + 1)}>Retry Subscription</Button>}
            {sub && <DataList values={[
              ["Plan",sub.plan_name],["Status",title(sub.effective_status)],
              ["Next Billing Date (PKT)",["active","trialing","past_due"].includes(sub.status) ? sub.next_bill_on : "—"],
              ["Price",money(sub.effective_base,sub.currency)],
              ...(!personal ? [["Included Devices",sub.included_devices],["User Limit",sub.user_limit]] : []),
              ...(sub.trial_ends_on ? [["Trial Ends (PKT)",sub.trial_ends_on]] : []),
              ...(sub.grace_until ? [["Payment Grace Through (PKT)",sub.grace_until]] : []),
              ...(sub.entitlements.warning ? [["Billing Notice",title(sub.entitlements.warning)]] : []),
            ]} />}
            {sub && ["active","trialing","past_due"].includes(sub.status) && sub.days_to_renewal <= sub.notice_days &&
              <p role="status" className="text-sm text-accent">{sub.days_to_renewal <= 0
                ? "The scheduled billing date has been reached."
                : `Renewal is scheduled in ${sub.days_to_renewal} ${sub.days_to_renewal === 1 ? "day" : "days"}.`}</p>}
          </Panel>
          <Panel className="wc15-billing-card">
            <header className="wc15-billing-head">
              <span className="wc15-billing-icon" aria-hidden="true"><Radio size={18} /></span>
              <div className="min-w-0"><h2>GPS Tracking Subscriptions</h2>
                <p>You are billed for active tracking subscriptions only. Spare or uninstalled trackers are not billed.</p></div>
            </header>
            <ReadState {...tracking} empty={tracking.data?.data?.length===0} emptyText="No GPS tracking subscriptions are active." />
            {tracking.data?.data?.length > 0 && <ul className="wc15-billing-list" aria-label="GPS tracking subscriptions">
              {tracking.data.data.map(row => <li key={row.id}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 break-words font-semibold">{row.vehicle_name ?? "No vehicle"}</span>
                  <StatusBadge tone={{ active:"positive",suspended:"caution",cancelled:"neutral" }[row.status]}>{title(row.status)}</StatusBadge>
                </div>
                <span className="block break-words text-muted">{row.device_name || row.device_identifier}</span>
                <span className="block text-muted">From {row.starts_on}{row.ends_on ? ` to ${row.ends_on}` : ""} (PKT)</span>
                {row.prepaid_until && <span className="block text-muted">Already paid through {row.prepaid_until} (PKT): not billed again for that time</span>}
              </li>)}
            </ul>}
            <Pagination result={tracking.data?.pagination ? tracking.data : null} offset={trackingOffset} onChange={setTrackingOffset} />
          </Panel>
        </div>
        <div className={selected ? "grid items-start gap-4 xl:grid-cols-2" : "grid gap-4"}>
          <Panel className="wc15-billing-card">
            <header className="wc15-billing-head">
              <span className="wc15-billing-icon" aria-hidden="true"><FileText size={18} /></span>
              <div className="min-w-0"><h2>Issued Invoices</h2><p>Select an invoice to see its lines and recorded payments.</p></div>
            </header>
            <ReadState {...invoices} empty={invoices.data?.data.length===0} emptyText="No invoices issued yet." />
            {invoices.error && <Button onClick={() => retryInvoices(value => value + 1)}>Retry Invoices</Button>}
            {invoices.data?.data.length > 0 && <div className="ds-table-frame overflow-x-auto" role="region" tabIndex={0} aria-label="Issued invoices">
              <table className="ds-table w-full text-left text-sm" data-density="regular">
                <thead><tr><th scope="col">Invoice</th><th scope="col">Issued (PKT)</th><th scope="col">Status</th><th scope="col" className="text-right">Total</th></tr></thead>
                <tbody>{invoices.data.data.map((row) => <tr key={row.id} className="border-b border-line" data-selected={selected === row.id || undefined}>
                  <td><button type="button" className="wc15-link-button" onClick={() => setSelected(row.id)}>{row.invoice_number}</button></td>
                  <td className="whitespace-nowrap tabular-nums">{row.issued_on}</td>
                  <td><StatusBadge domain="invoice" status={row.status} /></td>
                  <td className="whitespace-nowrap text-right tabular-nums">{money(row.total,row.currency)}</td>
                </tr>)}</tbody>
              </table>
            </div>}
            <Pagination result={invoices.data} offset={offset} onChange={setOffset} />
          </Panel>
          {selected && <InvoiceDetails key={selected} id={selected} platform={false} />}
        </div>
      </>}
    </main>
  </TenantLayout>;
}
