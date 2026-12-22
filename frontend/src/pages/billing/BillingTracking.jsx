import { useState } from "react";
import { PanelHeader, RefreshButton, StatusBadge } from "../../components/WorkspaceUi";
import { Lookup } from "../platform/connectivity/connectivity-ui";
import { Button, DataList, Feedback, History, Input, Pagination, Panel, ReadState, Select, TenantLookup } from "./BillingUi";
import { dataFrom, platformRoot, title, useBillingGet, useBillingWrite, businessDay } from "./billing-data";
import BillingTrackingTransition from "./BillingTrackingTransition";

// PO Decision 1: only explicit, active GPS tracking subscriptions are billable. Installing a device, keeping spare
// stock or archiving a vehicle never changes billing; every change here is explicit and audited.
const STATUSES = [["active", "Active"], ["suspended", "Suspended"], ["cancelled", "Cancelled"]];
// service_status is derived by the server: an active subscription is "scheduled" before its start date and
// "expired" after its fixed term; expired subscriptions are not billed and can only be cancelled.
const TONE = { active: "positive", scheduled: "info", suspended: "caution", expired: "negative", cancelled: "neutral" };
const EVENT_LABEL = { activated: "Activated", suspended: "Suspended", resumed: "Resumed", cancelled: "Cancelled",
  device_replaced: "Device replaced", vehicle_transferred: "Moved to another vehicle", renewed: "Term renewed" };
const serviceStatus = sub => sub.service_status ?? sub.status;
const withoutBlank = values => Object.fromEntries(Object.entries(values).filter(([, value]) => value !== ""));

function TrackingDetails({ id, onChanged }) {
  const [revision, setRevision] = useState(0);
  const [form, setForm] = useState(null);
  const path = `/tracking-subscriptions/${id}`;
  const { data: sub, error } = useBillingGet(path, undefined, revision);
  const write = useBillingWrite(() => { setRevision(value => value + 1); setForm(null); onChanged(); });
  const state = sub ? serviceStatus(sub) : null;
  const renewal = sub?.term_ends_on && state !== "expired" && state !== "cancelled" ? [["renew", "Renew Term"]] : [];
  const actions = state === "expired" ? [["cancel", "Cancel"]]
    : sub?.status === "active" ? [["suspend", "Suspend"], ["cancel", "Cancel"], ["replace", "Replace Device"], ["transfer", "Move to Vehicle"], ...renewal]
      : sub?.status === "suspended" ? [["resume", "Resume"], ["cancel", "Cancel"], ["replace", "Replace Device"], ["transfer", "Move to Vehicle"], ...renewal] : [];
  return <Panel>
    <h2 className="break-words text-lg font-semibold">{sub ? `${sub.tenant_name} · Tracking #${sub.id}` : "Tracking subscription"}</h2>
    <ReadState data={sub} error={error} />
    <Feedback {...write} />
    {sub && <>
      <DataList values={[["Status", <StatusBadge key="status" tone={TONE[state]}>{title(state)}</StatusBadge>],
        ["GPS device", `${sub.device_name || sub.device_identifier} (${title(sub.device_lifecycle)})`],
        ["Vehicle", sub.vehicle_name ? `${sub.vehicle_name}${sub.vehicle_archived ? " (archived, still billed until cancelled)" : ""}` : "—"],
        ["Service start (PKT)", sub.starts_on], ["Service end (PKT)", sub.ends_on],
        ["Service term ends (PKT)", sub.term_ends_on ?? "Open-ended"],
        ["Prepaid service (PKT)", sub.prepaid_until ? `Covered to ${sub.prepaid_until}; billed only from the first period after it` : "None"],
        ...(sub.prepaid_reference ? [["Prepaid reference", sub.prepaid_reference]] : [])]} />
      {actions.length > 0 && <div className="flex flex-wrap gap-2">{actions.map(([key, label]) =>
        <Button key={key} type="button" disabled={write.busy} onClick={() => setForm(key)}>{label}</Button>)}</div>}
      {form && <form className="space-y-3 border-t border-line pt-4" onSubmit={event => {
        event.preventDefault();
        const values = dataFrom(event);
        if (form === "replace") void write.submit("post", `${path}/replacement`, values);
        else if (form === "renew") void write.submit("post", `${path}/renewal`, values);
        else if (form === "transfer") void write.submit("post", `${path}/transfer`, values);
        else void write.submit("patch", `${path}/status`, { action: form, ...values, ...(values.endsOn ? {} : { endsOn: undefined }) });
      }}>
        {form === "replace" && <Lookup apiRoot={platformRoot} path="/tracking-subscriptions/eligible-devices" params={{ tenantId: sub.tenant_id }}
          name="deviceId" label="Replacement GPS device (installed, without a subscription)" required />}
        {form === "transfer" && <Lookup apiRoot={platformRoot} path="/tracking-subscriptions/vehicles" params={{ tenantId: sub.tenant_id }}
          name="vehicleId" label="Vehicle" required />}
        {form === "cancel" && <Input name="endsOn" label="Service end date (PKT)" type="date" value={state === "expired" ? sub.term_ends_on : businessDay()} />}
        {form === "renew" && <Input name="termEndsOn" label="New term end date (PKT)" type="date" min={sub.term_ends_on} required />}
        <Input name="reason" label="Reason" required minLength={3} maxLength={500} />
        <p className="text-sm text-muted">{form === "cancel" ? "Periods already invoiced stay invoiced. The device stays in inventory and on the vehicle."
          : form === "replace" ? "The same subscription continues on the new device, so the customer is not billed twice."
            : form === "transfer" ? "The subscription follows the tracker to the chosen vehicle without creating another."
            : form === "renew" ? "The term is extended from the day after the current term ends. Expired terms cannot be renewed."
              : form === "suspend" ? "Suspended subscriptions are not billed for periods generated while suspended." : "Billing resumes from the next generated period."}</p>
        <div className="flex flex-wrap gap-2"><Button primary disabled={write.busy}>Confirm</Button>
          <Button type="button" disabled={write.busy} onClick={() => setForm(null)}>Cancel</Button></div>
      </form>}
      <h3 className="font-semibold">Service history</h3>
      <ul className="divide-y divide-line text-sm">{(sub.events ?? []).map(event => <li key={event.id} className="break-words py-2">
        <span className="font-medium">{EVENT_LABEL[event.action] ?? title(event.action)}</span> · {event.effective_on}
        {event.term_ends_on && <> · term to {event.term_ends_on}</>}{event.prepaid_until && <> · prepaid to {event.prepaid_until}</>}{event.actor_kind === "reseller" && <> · by reseller</>}
        <span className="block text-muted">{event.reason}</span></li>)}</ul>
      <History resource="tracking" id={sub.id} revision={revision} />
    </>}
  </Panel>;
}

export default function BillingTracking({ initialTenant }) {
  const [revision, setRevision] = useState(0);
  const [query, setQuery] = useState({ tenantId: initialTenant?.id, offset: 0 });
  const [selected, setSelected] = useState(null);
  const [creating, setCreating] = useState(false);
  const [tenant, setTenant] = useState(initialTenant ?? null);
  const refresh = () => setRevision(value => value + 1);
  const write = useBillingWrite(refresh);
  const result = useBillingGet("/tracking-subscriptions", query, revision);
  return <div className={`grid items-start gap-5 ${selected ? "xl:grid-cols-2" : ""}`}>
    <Panel>
      <PanelHeader title="GPS Tracking Subscriptions" description="Customers are billed for active tracking subscriptions only, at the per-device price of their plan. Installing a tracker does not start billing and archiving a vehicle does not stop it.">
        <RefreshButton busy={result.loading || write.busy} onRefresh={refresh} />
        <Button primary type="button" onClick={() => { setCreating(true); setSelected(null); }}>Activate Tracking</Button>
      </PanelHeader>
      <Feedback {...write} />
      <form className="ds-field-row" aria-label="Filter tracking subscriptions" onSubmit={event => { event.preventDefault(); setQuery({ ...dataFrom(event), limit: query.limit, offset: 0 }); }}>
        <TenantLookup value={initialTenant?.id} currentLabel={initialTenant?.name} blank="All customers" />
        <Select name="status" label="Status" choices={STATUSES} blank="All statuses" />
        <Button>Filter Tracking Subscriptions</Button>
      </form>
      {creating && <form className="ds-field-grid border-y border-line py-4" aria-label="Activate tracking subscription" onSubmit={event => {
        event.preventDefault();
        void write.submit("post", "/tracking-subscriptions", withoutBlank(dataFrom(event)), sub => { setCreating(false); setSelected(sub.id); });
      }}>
        <TenantLookup required activeOnly onChange={setTenant} />
        {tenant && <Lookup key={tenant.id} apiRoot={platformRoot} path="/tracking-subscriptions/eligible-devices" params={{ tenantId: tenant.id }}
          name="deviceId" label="Installed GPS device without a subscription" required />}
        <Input name="startsOn" label="Service start date (PKT)" type="date" rangeRole="start" rangePartner="termEndsOn" value={businessDay()} max={businessDay()} required />
        <Input name="termEndsOn" label="Service term ends (PKT, optional)" type="date" rangeRole="end" rangePartner="startsOn" min={businessDay()} />
        <Input name="prepaidUntil" label="Already paid through (PKT, optional)" type="date" min={businessDay()} />
        <Input name="prepaidReference" label="Prepaid receipt or approval reference (with a paid-through date)" maxLength={200} />
        <Input name="reason" label="Reason or order reference" required minLength={3} maxLength={500} />
        <div className="flex flex-wrap gap-2"><Button primary disabled={write.busy || !tenant}>Activate</Button>
          <Button type="button" onClick={() => setCreating(false)}>Cancel</Button></div>
      </form>}
      <ReadState {...result} empty={result.data?.data?.length === 0} emptyText="No tracking subscriptions match." />
      <ul className="divide-y divide-line" aria-label="Tracking subscriptions">
        {result.data?.data?.map(row => <li key={row.id} className="py-2">
          <button type="button" className="w-full break-words text-left font-semibold hover:text-accent" onClick={() => { setSelected(row.id); setCreating(false); }}>
            {row.tenant_name} · {row.vehicle_name ?? "No vehicle"}</button>
          <p className="text-sm text-muted">{row.device_name || row.device_identifier} · <StatusBadge tone={TONE[serviceStatus(row)]}>{title(serviceStatus(row))}</StatusBadge> · from {row.starts_on}{row.term_ends_on ? ` to ${row.term_ends_on}` : ""}{row.prepaid_until ? ` · prepaid to ${row.prepaid_until}` : ""}</p>
        </li>)}
      </ul>
      <Pagination result={result.data} offset={query.offset} onChange={offset => setQuery({ ...query, offset })}
        onPageSizeChange={limit => setQuery({ ...query, limit, offset: 0 })} />
    </Panel>
    {selected && <TrackingDetails key={selected} id={selected} onChanged={refresh} />}
    <BillingTrackingTransition onDone={refresh} />
  </div>;
}
