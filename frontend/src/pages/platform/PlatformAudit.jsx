import { useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { SlidersHorizontal } from "lucide-react";
import { auditActionLabel, auditActionOptions } from "./audit-action-label";
import DirectorySelector from "./DirectorySelector";
import { Pagination } from "../../components/EnterpriseUi";
import { PageHeader, RefreshButton, StatusBadge } from "../../components/WorkspaceUi";
import { activeFilters, date,field,label,panel,usePlatformRead } from "./platform-operations-data";
import { Filter, ReadState, Table } from "./PlatformOperationsUi";
import { APPLICATION_TIME_LABEL, applicationDayBoundary } from "../../services/application-time";
import DateInput from "../../components/DateInput";

// WC-15 (D-10): the four most-used filters stay visible; the rest sit under More Filters (opened automatically when
// one of them is in use). Rows lead with readable meaning; identifiers stay available in each row's details.
const advancedKeys = ["actorType","resource","resourceId","tenantId","resellerId"];
const outcomeTone = value => value==="success"||value==="succeeded" ? "positive" : value==="failure"||value==="failed"||value==="denied" ? "negative" : "neutral";

export default function PlatformAudit() {
  const location = useLocation();
  const [initial,setInitial]=useSearchParams();
  const [filters,setFilters]=useState(()=>initial.toString());
  const [customer,setCustomer]=useState(initial.get("tenantId")??"");
  const [reseller,setReseller]=useState(initial.get("resellerId")??"");
  const [cursors,setCursors]=useState(()=>[initial.get("cursor")]);
  const [formRevision,resetForm]=useState(0);
  const [limit,setLimit]=useState(initial.get("limit")??"30");
  const params=new URLSearchParams(filters);
  for (const [input, output, days] of [["from","fromInstant",0],["to","until",1]]) {
    const day=params.get(input);
    if (!day) continue;
    const boundary=applicationDayBoundary(day,days);
    if (boundary) {
      params.delete(input);
      params.set(output,boundary);
    }
  }
  params.delete("cursor");
  params.set("limit",limit);
  if(cursors.at(-1)) params.set("cursor",cursors.at(-1));
  const result=usePlatformRead("/platform/ops/audit",params.toString());
  const advancedActive=advancedKeys.some(key=>new URLSearchParams(filters).get(key));
  const here={ to: location.pathname + location.search, label: "Audit Logs" };
  return <main className="mx-auto max-w-screen-2xl space-y-4 p-4 sm:p-6">
    <PageHeader title="Audit Logs" description={`Administrative activity across the platform. Times are ${APPLICATION_TIME_LABEL}.`}>
      <RefreshButton compact busy={result.loading} onRefresh={result.refresh} />
    </PageHeader>
    <section className={`${panel} wc15-audit`}>
      <form key={formRevision} className="wc15-filter-form" onSubmit={event=>{
        event.preventDefault();
        setFilters(new URLSearchParams([...new FormData(event.currentTarget)].filter(([,value])=>value)).toString());
        setCursors([null]);
      }} onReset={()=>{setInitial({}, {replace:true});setFilters("");setCursors([null]);setCustomer("");setReseller("");resetForm(value=>value+1);}}>
        <div className="wc15-filter-primary">
          {[["from","From"],["to","Through"]].map(([name,title])=><label key={name} className="grid gap-1 text-sm">
            {title}<DateInput name={name} rangeRole={name==="from"?"start":"end"} rangePartner={name==="from"?"to":"from"} defaultValue={initial.get(name)??""} className={field}/></label>)}
          <Filter name="domain" title="Domain" value={initial.get("domain")} values={["platform","customers","invitations","resellers","gps","provisioning","sim","subscriptions","billing"]}/>
          <label className="grid gap-1 text-sm">Action
            <input className={field} name="action" defaultValue={initial.get("action")??""} list="audit-actions" maxLength={100} placeholder="Any action"/></label>
          <datalist id="audit-actions">{auditActionOptions.map(([key,title])=><option key={key} value={key}>{title}</option>)}</datalist>
        </div>
        <details className="wc15-more-filters" open={advancedActive||undefined}>
          <summary><SlidersHorizontal size={15} aria-hidden="true"/> More Filters</summary>
          <div className="wc15-filter-primary">
            <Filter name="actorType" title="Actor Type" value={initial.get("actorType")} values={["platform","reseller","tenant","unknown"]}/>
            {[["resource","Resource Type"],["resourceId","Resource ID"]].map(([name,title])=><label className="grid gap-1 text-sm" key={name}>{title}
              <input className={field} name={name} defaultValue={initial.get(name)??""}
                maxLength={name.endsWith("Id")?19:100} inputMode={name.endsWith("Id")?"numeric":"text"}/></label>)}
            <DirectorySelector kind="customer" id={customer} onChange={setCustomer} allowExactId/>
            <DirectorySelector kind="reseller" id={reseller} onChange={setReseller} allowExactId/>
          </div>
        </details>
        <input type="hidden" name="tenantId" value={customer}/>
        <input type="hidden" name="resellerId" value={reseller}/>
        <div className="wc15-filter-actions">
          <span className="text-sm text-muted">{activeFilters(new URLSearchParams(filters))}</span>
          <button type="reset" className="ds-button" data-variant="secondary">Clear All Filters</button>
          <button className="ds-button" data-variant="primary">Apply Filters</button>
        </div>
      </form>
      <ReadState result={result}>{({data,nextCursor})=><>
        <Table className="ds-audit-table wc15-audit-table" density="compact" rows={data} empty="No matching audit events." columns={[
          [`Event Time (${APPLICATION_TIME_LABEL})`,e=><span className="whitespace-nowrap tabular-nums">{date(e.at)}</span>],
          ["Action",e=><span className="grid"><b className="font-semibold" title={e.action}>{auditActionLabel(e.action,e.resource)}</b>
            <span className="text-xs text-muted">{label(e.domain)}</span></span>],
          ["Resource",e=>`${label(e.resource)}${e.resource_id?` #${e.resource_id}`:""}`],
          ["Customer",e=>e.tenant_id ? <Link className="wc15-entity-link" to={`/platform/customers/${encodeURIComponent(e.tenant_id)}`} state={{from:here}}>Customer #{e.tenant_id}</Link> : <span className="text-muted" aria-label="Not applicable">—</span>],
          ["Initiator",e=>`${label(e.actor_type)}${e.actor_id?` #${e.actor_id}`:""}`],
          ["Outcome",e=><StatusBadge tone={outcomeTone(e.outcome)}>{label(e.outcome)}</StatusBadge>],
          ["Details",e=><details className="wc15-row-details"><summary>View</summary><dl>
            <div><dt>Event</dt><dd>{e.id}</dd></div>
            <div><dt>Action Code</dt><dd>{e.action}</dd></div>
            <div><dt>Reseller</dt><dd>{e.reseller_id ? <Link className="wc15-entity-link" to={`/platform/resellers/${encodeURIComponent(e.reseller_id)}`} state={{from:here}}>Reseller #{e.reseller_id}</Link> : "Not applicable"}</dd></div>
            <div><dt>Executor</dt><dd>{label(e.executor??"unknown")}</dd></div>
          </dl></details>],
        ]}/>
        <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-muted">Page {cursors.length}</p>
        <Filter title="Page Size" value={limit} values={[...new Set(["10","25","30","50","100",limit])].map(value=>[value,value])}
          onChange={event=>{setLimit(event.target.value);setCursors([null]);}}/>
        <Pagination label="Audit Pagination" cursor={{ canPrevious:cursors.length>1, canNext:!!nextCursor,
          onPrevious:()=>setCursors(value=>value.slice(0,-1)), onNext:()=>setCursors(value=>[...value,nextCursor]) }}/>
        </div>
      </>}</ReadState>
    </section>
  </main>;
}
