import { useRef, useState } from "react";
import { Button, DataList, Feedback, Input, Panel, TenantLookup } from "./BillingUi";
import { dataFrom, money, useBillingWrite, businessDay } from "./billing-data";

// Batch C C1: owner-controlled transition of trackers that are already installed. Nothing is activated
// automatically: the owner chooses the customer, an explicit start date (today or later, so nothing is billed
// retrospectively) and the devices, reviews the billing impact from the configured plan, and then confirms.
// The confirmation applies exactly the previewed set, all-or-nothing, and a retried confirmation is not repeated.
const REJECTED = {
  duplicate: "Listed twice",
  not_installed: "Not installed on a vehicle of this customer",
  not_found: "Not a device of this customer",
  already_subscribed: "Already has a tracking subscription",
};

function TransitionPreview({ preview, excluded, toggle }) {
  const { data } = preview;
  const billing = data.billing;
  return <div className="space-y-3 border-t border-line pt-4" aria-label="Transition preview">
    <h3 className="font-semibold">Preview for {data.tenant.name}</h3>
    <DataList values={[
      ["Service start (PKT)", data.startsOn],
      ["Service term ends (PKT)", data.termEndsOn ?? "Open-ended"],
      ["Prepaid service (PKT)", data.prepaidUntil ? `Paid through ${data.prepaidUntil} (${data.prepaidReference})` : "None"],
      ...(data.prepaidUntil ? [["Next eligible billing date (PKT)", billing.nextEligibleBillingDate ?? "—"]] : []),
      ["Active subscriptions on the start date", `${data.impact.activeBefore} → ${data.impact.activeAfter}`],
      ...(billing.warning ? [] : [
        ["Billing plan", `${billing.planName} (${billing.includedDevices} device${billing.includedDevices === 1 ? "" : "s"} included)`],
        ["Additional devices billed", `${data.impact.excessBefore} → ${data.impact.excessAfter} at ${money(billing.excessPrice, billing.currency)} each`],
        ["Change per billing period", money(data.impact.perPeriodDelta, billing.currency)],
        ["First affected period", `${billing.firstAffectedPeriod.start} to ${billing.firstAffectedPeriod.end}`],
        ...(data.prepaidUntil ? [
          ["Change in the first affected period", money(data.impact.firstPeriodDelta, billing.currency)],
          ["First billed period", `${billing.firstBillablePeriod.start} to ${billing.firstBillablePeriod.end}`],
          ["Days after prepaid cover not charged", String(billing.uncoveredDaysNotCharged ?? 0)],
        ] : []),
      ]),
    ]} />
    {billing.warning && <p role="note" className="text-sm text-caution">{billing.warning}</p>}
    <p className="text-sm text-muted">Invoices already issued are not changed. Billing follows the plan configured for this customer.
      {data.prepaidUntil ? " Prepaid service is never charged again: these subscriptions are billed only from the first billing period that starts after the paid-through date. Proration is not an approved policy, so a period that overlaps the prepaid cover is not charged." : ""}</p>
    {data.eligible.length === 0 ? <p className="text-sm">No installed trackers without a subscription were found.</p> :
      <fieldset className="space-y-2">
        <legend className="font-medium">Eligible trackers ({data.eligible.length - excluded.size} selected)</legend>
        <ul className="max-h-80 divide-y divide-line overflow-y-auto">
          {data.eligible.map(row => <li key={row.deviceId} className="py-1">
            <label className="flex items-start gap-2 break-words text-sm">
              <input type="checkbox" className="mt-1" checked={!excluded.has(row.deviceId)} onChange={() => toggle(row.deviceId)} />
              <span>{row.vehicleName}{row.registrationNumber ? ` · ${row.registrationNumber}` : ""}
                <span className="block text-muted">{row.deviceName || row.identifier}</span></span>
            </label>
          </li>)}
        </ul>
      </fieldset>}
    {data.rejected.length > 0 && <div>
      <h4 className="font-medium">Not included</h4>
      <ul className="text-sm text-muted">{data.rejected.map((row, index) =>
        <li key={`${row.deviceId}-${index}`}>Device #{row.deviceId}: {REJECTED[row.reason] ?? row.reason}</li>)}</ul>
    </div>}
  </div>;
}

export default function BillingTrackingTransition({ onDone }) {
  const [tenant, setTenant] = useState(null);
  const [preview, setPreview] = useState(null);
  const [excluded, setExcluded] = useState(() => new Set());
  const [result, setResult] = useState(null);
  const key = useRef(null);
  const write = useBillingWrite(onDone);
  const runPreview = request => write.submit("post", "/tracking-subscriptions/transitions/preview", request, data => {
    setPreview({ request, data });
    setExcluded(new Set());
    setResult(null);
    key.current = crypto.randomUUID();
  });
  const toggle = id => setExcluded(current => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const selection = preview ? preview.data.eligible.map(row => row.deviceId).filter(id => !excluded.has(id)) : [];
  const confirm = () => write.submit("post", "/tracking-subscriptions/transitions",
    { ...preview.request, idempotencyKey: key.current, fingerprint: preview.data.fingerprint }, data => { setResult(data); setPreview(null); });
  return <Panel className="xl:col-span-2">
    <h2 className="text-lg font-semibold">Transition Installed Trackers</h2>
    <p className="text-sm text-muted">Start tracking subscriptions for trackers that are already installed. Nothing changes until you review the preview and confirm it. The start date must be today or later, so nothing is billed retrospectively.</p>
    <Feedback {...write} />
    <form className="grid gap-3 md:grid-cols-2" aria-label="Preview subscription transition" onSubmit={event => {
      event.preventDefault();
      const values = dataFrom(event);
      void runPreview({ tenantId: values.tenantId, startsOn: values.startsOn, reason: values.reason,
        ...(values.termEndsOn ? { termEndsOn: values.termEndsOn } : {}),
        ...(values.prepaidUntil || values.prepaidReference ? { prepaidUntil: values.prepaidUntil || undefined, prepaidReference: values.prepaidReference || undefined } : {}) });
    }}>
      <TenantLookup required activeOnly onChange={value => { setTenant(value); setPreview(null); setResult(null); }} />
      <Input name="startsOn" label="Service start date (PKT, today or later)" type="date" rangeRole="start" rangePartner="termEndsOn" value={businessDay()} min={businessDay()} required />
      <Input name="termEndsOn" label="Service term ends (PKT, optional)" type="date" rangeRole="end" rangePartner="startsOn" min={businessDay()} />
      <Input name="prepaidUntil" label="Already paid through (PKT, optional)" type="date" min={businessDay()} />
      <Input name="prepaidReference" label="Prepaid receipt or approval reference (with a paid-through date)" maxLength={200} />
      <Input name="reason" label="Reason or commercial approval reference" required minLength={3} maxLength={500} />
      <div className="md:col-span-2"><Button disabled={write.busy || !tenant}>Preview Transition</Button></div>
    </form>
    {preview && <>
      <TransitionPreview preview={preview} excluded={excluded} toggle={toggle} />
      <div className="flex flex-wrap gap-2">
        {excluded.size > 0
          ? <Button primary type="button" disabled={write.busy || !selection.length}
            onClick={() => void runPreview({ ...preview.request, deviceIds: selection })}>Preview Selected Trackers</Button>
          : <Button primary type="button" disabled={write.busy || !preview.data.eligible.length}
            onClick={() => void confirm()}>Activate {preview.data.eligible.length} Subscription{preview.data.eligible.length === 1 ? "" : "s"}</Button>}
        <Button type="button" disabled={write.busy} onClick={() => setPreview(null)}>Discard Preview</Button>
      </div>
      {excluded.size > 0 && <p className="text-sm text-muted">You changed the selection. Preview it again before confirming.</p>}
    </>}
    {result && <p role="status" className="text-sm">
      Transition #{result.transitionId}: {result.created.length} tracking subscription{result.created.length === 1 ? "" : "s"} from {result.startsOn}{result.prepaidUntil ? `, prepaid through ${result.prepaidUntil}` : ""}.
    </p>}
  </Panel>;
}
