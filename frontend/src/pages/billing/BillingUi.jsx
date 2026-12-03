import { date, label } from "../platform/platform-operations-data";
import { auditActionLabel } from "../platform/audit-action-label";
import { ActionFeedback } from "../../components/EnterpriseUi";
import { useState } from "react";
import { Button as SharedButton } from "../../components/WorkspaceUi";
import {
  Input, Lookup, Pagination, panelClass, ReadState, Select,
} from "../platform/connectivity/connectivity-ui";
import { dataFrom, money, platformRoot, useBillingGet } from "./billing-data";

export { Input, Pagination, ReadState, Select };

export function Panel({ children, className = "" }) {
  return <section className={`${panelClass} ${className}`}>{children}</section>;
}

export function Button({ primary, type = "submit", ...props }) {
  return <SharedButton variant={primary ? "primary" : "secondary"} type={type} {...props} />;
}

export function Feedback({ error,notice,dismissNotice }) {
  return <>
    {error && <p role="alert" className="break-words text-negative">{error}</p>}
    {notice && (dismissNotice ? <ActionFeedback messages={[{id:"billing-feedback",tone:"success",text:notice}]}
      onDismiss={dismissNotice}/> : <p role="status" className="text-positive">{notice}</p>)}
  </>;
}

const tenantOption = tenant => `${tenant.name}${tenant.customer_type ? ` · ${label(tenant.customer_type)}` : ""}`;

export function TenantLookup({ activeOnly = false, ...props }) {
  return <Lookup apiRoot={activeOnly ? "/platform" : platformRoot} path="/tenants" name="tenantId" label="Customer"
    params={activeOnly ? {status:"active"} : undefined} formatOption={tenantOption} {...props} />;
}

export function VersionLookup({ initialPlan,revision,busy }) {
  const [plan,setPlan] = useState(initialPlan || null);
  const [offset,setOffset] = useState(0);
  const { data,error } = useBillingGet(plan ? `/plans/${plan.id}/versions` : null,{ offset },revision);
  return <div className="space-y-2">
    <Lookup apiRoot={platformRoot} path="/plans" params={{ archived:"false" }} label="SaaS plan"
      value={initialPlan?.id} currentLabel={initialPlan?.name} disabled={busy}
      onChange={(next) => { setPlan(next); setOffset(0); }} required />
    {plan && <>
      <ReadState data={data} error={error} empty={data?.data.length===0} emptyText="Publish a price before assigning this plan." />
      <Select key={`${plan.id}-${offset}`} name="planVersionId" label="Published price"
        choices={(data?.data ?? []).map((version) => [version.id,
          `${version.effective_on} · ${money(version.base_price,version.currency)} / ${version.interval_months} mo`])}
        blank="Select published price" disabled={busy} required />
      {data && (offset > 0 || data.pagination.hasMore) && <Pagination result={data} offset={offset} onChange={setOffset} />}
    </>}
  </div>;
}

export function DataList({ values }) {
  return <dl className="grid gap-3 text-sm sm:grid-cols-2">
    {values.map(([label,value]) => <div key={label} className="min-w-0">
      <dt className="text-muted">{label}</dt><dd className="break-words">{value ?? "—"}</dd>
    </div>)}
  </dl>;
}

export function History({ resource,id,revision }) {
  const [offset,setOffset] = useState(0);
  const { data,error } = useBillingGet(`/history/${resource}/${id}`,{ offset },revision);
  return <section className="space-y-2 border-t border-line pt-4">
    <h3 className="font-semibold">Audit history</h3>
    <ReadState data={data} error={error} empty={data?.data.length===0} />
    <ul className="divide-y divide-line text-sm">
      {data?.data.map((entry) => <li className="space-y-1 break-words py-2" key={entry.id}>
        <p className="capitalize">{auditActionLabel(entry.action,resource)}</p>
        <p className="text-muted">{date(entry.created_at)} · {entry.actor_name}</p>
        <p className="text-muted">{Object.entries(entry.details).map(([key,value]) =>
          `${key}: ${Array.isArray(value) ? value.join(", ") : value ?? "—"}`).join(" · ")}</p>
      </li>)}
    </ul>
    <Pagination result={data} offset={offset} onChange={setOffset} />
  </section>;
}

export function ReasonForm({ label, busy,onSave, destructive = false }) {
  const [confirm,setConfirm] = useState(false);
  if (!confirm) return <Button type="button" variant={destructive?"danger":"secondary"} disabled={busy} onClick={() => setConfirm(true)}>{label}</Button>;
  return <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
    event.preventDefault();
    onSave(dataFrom(event),() => setConfirm(false));
  }}>
    <Input name="reason" label={`Reason to ${label.toLowerCase()}`} required maxLength={500} />
    <Button variant={destructive?"danger":"primary"} disabled={busy}>Confirm {label.toLowerCase()}</Button>
    <Button type="button" disabled={busy} onClick={() => setConfirm(false)}>Cancel</Button>
  </form>;
}
