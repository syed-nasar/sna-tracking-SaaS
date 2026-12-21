import { RefreshButton } from "../../components/WorkspaceUi";
import { useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, CreditCard, ReceiptText } from "lucide-react";
import { Button,Feedback,Input,Pagination,Panel,ReadState,Select,TenantLookup } from "./BillingUi";
import { dataFrom,money,title,useBillingGet,useBillingWrite,businessDay } from "./billing-data";

export function BillingReport({ onCustomer,compact = false }) {
  const [query,setQuery] = useState({});
  const [customer,setCustomer] = useState(null);
  const [reportRevision, setReportRevision] = useState(0);
  const result = useBillingGet("/report",query,reportRevision);
  const report = result.data;
  return <Panel className={compact?"dashboard-billing-panel":undefined}>
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-semibold">{compact&&<CreditCard aria-hidden="true" size={22}/>}Billing Overview</h2>
      {!compact && <RefreshButton compact busy={!result.data && !result.error} onRefresh={() => setReportRevision(value => value + 1)}>Refresh Billing Report</RefreshButton>}
      {compact && <Link className="text-sm text-accent" to="/platform/billing">Manage Billing</Link>}
    </header>
    {!compact && <form className="wc15-report-filters" onSubmit={(event) => { event.preventDefault();setQuery(dataFrom(event)); }}>
      <Input name="from" label="Report Start (PKT)" type="date" rangeRole="start" rangePartner="to" />
      <Input name="to" label="Report End (PKT)" type="date" rangeRole="end" rangePartner="from" />
      <div className="min-w-0"><TenantLookup blank="All customers" onChange={setCustomer} /></div>
      <div className="wc15-report-actions"><Button primary>Apply Report Filters</Button>
        {customer && customer.id===query.tenantId && <Button type="button" onClick={() => onCustomer(customer)}>View Customer Invoices</Button>}
      </div>
    </form>}
    <ReadState {...result} />
    {report && <>
      <p className="text-sm text-muted">{report.from} to {report.to} PKT · Balances as of now</p>
      <dl className={compact?"dashboard-billing-metrics":"dashboard-billing-metrics wc15-billing-metrics"}>
        <div><ReceiptText aria-hidden="true" size={20}/><dt>Active Subscriptions</dt><dd>{report.active ?? "Unavailable"}</dd></div>
        <div><CalendarDays aria-hidden="true" size={20}/><dt>Renewals Due or Upcoming</dt><dd>{report.upcoming ?? "Unavailable"}</dd></div>
      </dl>
      <div className={report.currencies.length ? "ds-table-frame max-w-full overflow-x-auto" : undefined}
        role={report.currencies.length ? "region" : undefined} tabIndex={report.currencies.length ? 0 : undefined}
        aria-label={report.currencies.length ? "Billing Totals by Currency" : undefined}>
        {report.currencies.length ? <table className="ds-table finance-table w-full min-w-[510px] text-left text-sm">
          <thead><tr>{["Currency","Invoiced","Recorded Payments, Net","Outstanding","Overdue Invoices"].map((label) =>
            <th key={label} scope="col" className="p-2">{label}</th>)}</tr></thead>
          <tbody>{report.currencies.map((row) => <tr key={row.currency} className="border-t border-line">
            <th scope="row" className="p-2 font-medium">{row.currency}</th><td className="p-2">{money(row.invoiced,row.currency)}</td>
            <td className="p-2">{money(row.collected,row.currency)}</td><td className="p-2">{money(row.outstanding,row.currency)}</td>
            <td className="p-2">{row.overdue}</td>
          </tr>)}</tbody>
        </table> : <p className="text-sm text-muted">No issued invoices or recorded payments in this date range.</p>}
      </div>
      {!compact && <section className="space-y-2">
        <h3 className="font-semibold">Next Renewals</h3>
        {report.renewals.length===0 && <p className="text-sm text-muted">No renewals within the configured notice windows.</p>}
        <ul className="divide-y divide-line text-sm">
          {report.renewals.map((row) => <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span className="break-words">{row.tenant_name} · {row.next_bill_on} PKT · {title(row.renewal_mode)}</span>
            <Button type="button" onClick={() => onCustomer({ id:row.tenant_id,name:row.tenant_name })}>View Invoices</Button>
          </li>)}
        </ul>
      </section>}
    </>}
  </Panel>;
}

export function BillingLicenses() {
  const [revision,setRevision] = useState(0);
  const [query,setQuery] = useState({ offset:0 });
  const [creating,setCreating] = useState(false);
  const result = useBillingGet("/licenses",query,revision);
  const write = useBillingWrite(() => setRevision((value) => value+1));
  return <Panel>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-semibold">Enterprise licensing metadata</h2>
        <RefreshButton busy={result.loading || write.busy} onRefresh={() => setRevision(value => value + 1)} />
      <Button primary onClick={() => setCreating((value) => !value)}>New license record</Button>
    </div>
    <p className="text-sm text-muted">Hosted and self-hosted records are tracked separately. Limits are informational.</p>
    <Feedback {...write} />
    {creating && <form className="space-y-3 border-y border-line py-4" onSubmit={(event) => {
      event.preventDefault();void write.submit("post","/licenses",dataFrom(event),() => setCreating(false));
    }}>
      <TenantLookup required />
      <div className="grid gap-3 sm:grid-cols-2">
        <Input name="reference" label="License reference" maxLength={100} required />
        <Select name="deployment" label="Deployment" choices={[["hosted","Hosted"],["self_hosted","Self-hosted"]]} />
        <Input name="deviceLimit" label="Device limit" type="number" min="1" />
        <Input name="userLimit" label="User limit" type="number" min="1" />
        <Input name="startsOn" label="Start (PKT)" type="date" value={businessDay()} required rangeRole="start" rangePartner="endsOn" />
        <Input name="endsOn" label="End (PKT)" type="date" rangeRole="end" rangePartner="startsOn" />
        <Input name="notes" label="Internal notes" maxLength={500} />
      </div>
      <Button primary disabled={write.busy}>Save License Metadata</Button>
    </form>}
    <form className="space-y-3" onSubmit={(event) => { event.preventDefault();setQuery({ ...dataFrom(event),limit:query.limit,offset:0 }); }}>
      <TenantLookup blank="All customers" /><Button>Filter Licenses</Button>
    </form>
    <ReadState {...result} empty={result.data?.data.length===0} />
    <ul className="divide-y divide-line text-sm">
      {result.data?.data.map((row) => <li key={row.id} className="flex flex-wrap justify-between gap-3 py-2">
        <div className="min-w-0 break-words"><p className="font-semibold">{row.reference} · {row.tenant_name}</p>
          <p className="text-muted">{title(row.deployment)} · {row.starts_on} to {row.ends_on || "open ended"} · {row.archived ? "Archived" : "Current"}</p>
          <p className="text-muted">Device limit {row.device_limit ?? "—"} · User limit {row.user_limit ?? "—"}</p>
          {row.notes && <p className="text-muted">{row.notes}</p>}</div>
        <Button type="button" variant={row.archived?"secondary":"danger"} disabled={write.busy} onClick={() => write.submit("patch",`/licenses/${row.id}`,{ archived:!row.archived })}>
          {row.archived ? "Restore record" : "Archive record"}
        </Button>
      </li>)}
    </ul>
    <Pagination result={result.data} offset={query.offset} onChange={(offset) => setQuery({ ...query,offset })}
        onPageSizeChange={limit=>setQuery({...query,limit,offset:0})} />
  </Panel>;
}
