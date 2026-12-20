import { Link, useSearchParams } from "react-router-dom";
import { RefreshButton, PageHeader, StateNotice } from "../../components/WorkspaceUi";
import { Filter, Paging, ReadState, Table } from "./PlatformOperationsUi";
import { date, field, label, panel, usePlatformRead } from "./platform-operations-data";
import { formatCount, formatElapsedMinutes } from "../../components/design-system-format";

function Duration(seconds) {
  if (!Number.isSafeInteger(seconds) || seconds < 0) return "Unavailable";
  const minutes = Math.floor(seconds / 60);
  return <span title={`${minutes} ${minutes === 1 ? "minute" : "minutes"}`}>
    {formatElapsedMinutes(minutes)}
  </span>;
}

export default function PlatformOperations() {
  const [params,setParams]=useSearchParams();
  const mail=params.get("queue")==="invitations";
  const result=usePlatformRead("/platform/ops/"+(mail?"invitations":"provisioning"),params.toString(),200);
  const signals=usePlatformRead("/platform/ops/signals");
  function set(key,value) {
    setParams(prev=>{
      const next=new URLSearchParams(prev);
      if(key!=="offset") next.delete("offset");
      if(value) next.set(key,value); else next.delete(key);
      return next;
    },{replace:true});
  }
  const columns=mail?[
    ["Target",r=><Link className="text-accent" to={r.kind==="customer"?
      `/platform/customers/${r.tenant_id}`:`/platform/resellers/${r.reseller_id}`}>{r.target}</Link>],
    ["Invitation",r=>`${label(r.kind)} #${r.id}`],["Delivery",r=>label(r.status)],
    ["Attempts",r=>r.attempts],["Last Update",r=>date(r.updated_at)],
    ["Next Delivery",r=>["pending","retry"].includes(r.status)?date(r.available_at):"None"],
    ["Expires",r=>date(r.expires_at)],["Age",r=>Duration(r.age_seconds)],
  ]:[
    ["Tracker",r=><Link className="text-accent" to={`/platform/devices?deviceId=${r.id}`}>
      {r.device_name??r.unique_identifier??`Device #${r.id}`}</Link>],
    ["Lifecycle",r=>label(r.lifecycle_status)],["Provisioning",r=>label(r.provisioning_status)],
    ["Ownership",r=>r.reseller_name??"Direct SNA"],["Customer",r=>r.customer_name??"Unallocated"],
    ["Last Attempt",r=>date(r.last_attempt_at)],["Next Scheduled",r=>date(r.next_retry_at)],
    ["Outcome",r=>label(r.outcome_code)],["Recovery",r=>r.stale_claim?"Expired Claim":r.can_retry?"Retry Available":"—"],
    ["Age",r=>Duration(r.age_seconds)],
  ];
  return <main className="mx-auto max-w-screen-2xl space-y-5 p-4 sm:p-6">
    <PageHeader title="Operations Center" description="Monitor provisioning, invitation delivery, and operational signals."><RefreshButton busy={result.loading || signals.loading} onRefresh={()=>{result.refresh();signals.refresh();}} /></PageHeader>
    <section className={panel}>
      <div className="flex flex-wrap gap-2">
        <Link className="control aria-current:bg-selected" to="/platform/operations" aria-current={!mail?"page":undefined}>GPS Provisioning</Link>
        <Link className="control aria-current:bg-selected" to="?queue=invitations" aria-current={mail?"page":undefined}>Invitation Delivery</Link>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <Filter title="Status" value={params.get("status")} onChange={e=>set("status",e.target.value)}
          values={mail?["pending","retry","sending","failed","uncertain"]:["pending","processing","retry","failed","conflict","legacy","provisioned"]}
          blank={mail?"All open deliveries":"All provisioning work"} />
        {mail?<Filter title="Invitation Type" value={params.get("kind")} onChange={e=>set("kind",e.target.value)} values={["customer","reseller"]} />:
          <><label className="grid gap-1 text-sm">Tracker Search<input className={field} maxLength={150}
            value={params.get("q")??""} onChange={e=>set("q",e.target.value)} /></label>
          <label className="text-sm"><input type="checkbox" checked={params.get("stale")==="yes"}
            onChange={e=>set("stale",e.target.checked?"yes":"")} /> Expired Claims Only</label></>}
      </div>
      <ReadState result={result}>{({data,pagination})=><>
        <Table rows={data} rowKey={r=>mail?`${r.kind}:${r.id}`:r.id}
          columns={columns} empty="No matching operational records." />
        <Paging pagination={pagination} change={value=>set("offset",value)} returned={data.length} resize={limit=>set("limit",limit)} />
      </>}</ReadState>
    </section>
    <section className={panel}>
      <h2 className="font-semibold">Operational Signals</h2>
      <ReadState result={signals}>{data=><ul className="space-y-2">
        <li>Oldest outstanding provisioning request {data.gps?.data?
          (data.gps.data.oldest_work_at?date(data.gps.data.oldest_work_at):"None"):"Unavailable"}</li>
        <li><Link className="text-accent" to="/platform/connectivity">SIM Expiry</Link>{" "}
          {data.sim.data?`${data.sim.data.expired} expired, ${data.sim.data.expiringSoon} expiring soon`:"Unavailable"}</li>
        <li><Link className="text-accent" to="/platform/alerts">Alerts, Geofences and Email</Link>{" "}
          {data.alerts.data?`${data.alerts.data.pending} pending, ${data.alerts.data.retrying} retrying, ${data.alerts.data.failed} failed;
            ${data.alerts.data.geofences.failed??0} geofence sync failures and ${data.alerts.data.alert_email.failed??0} email failures`:"Unavailable"}</li>
        <li><Link className="text-accent" to="/platform/billing">Billing</Link>{" "}
          {data.billing.data?`${formatCount(data.billing.data.upcoming, "subscription")} with upcoming billing`:"Unavailable"}</li>
      </ul>}</ReadState>
      {mail&&<StateNotice>Uncertain deliveries require review from the invitation’s existing recovery controls.</StateNotice>}
    </section>
  </main>;
}
