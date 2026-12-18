import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { auditActionLabel, auditActionOptions } from "./audit-action-label";
import DirectorySelector from "./DirectorySelector";
import { Pagination } from "../../components/EnterpriseUi";
import { PageHeader, RefreshButton } from "../../components/WorkspaceUi";
import { activeFilters, date,field,label,panel,usePlatformRead } from "./platform-operations-data";
import { Filter, ReadState, Table } from "./PlatformOperationsUi";
import { APPLICATION_TIME_LABEL, applicationDayBoundary } from "../../services/application-time";

export default function PlatformAudit() {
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
  return <main className="mx-auto max-w-screen-2xl space-y-4 p-4 sm:p-6">
    <PageHeader title="Audit Logs" description={`Administrative activity. Event times and date filters use ${APPLICATION_TIME_LABEL}.`}><RefreshButton busy={result.loading} onRefresh={result.refresh} /></PageHeader>
    <section className={panel}>
      <form key={formRevision} className="flex flex-wrap items-end gap-3" onSubmit={event=>{
        event.preventDefault();
        setFilters(new URLSearchParams([...new FormData(event.currentTarget)].filter(([,value])=>value)).toString());
        setCursors([null]);
      }} onReset={()=>{setInitial({}, {replace:true});setFilters("");setCursors([null]);setCustomer("");setReseller("");resetForm(value=>value+1);}}>
        {[["from","From"],["to","Through"]].map(([name,title])=><label key={name} className="grid gap-1 text-sm">
          {title}<input type="date" name={name} defaultValue={initial.get(name)??""} className={field}/></label>)}
        <Filter name="domain" title="Domain" value={initial.get("domain")} values={["platform","customers","invitations","resellers","gps","provisioning","sim","subscriptions","billing"]}/>
        <Filter name="actorType" title="Actor Type" value={initial.get("actorType")} values={["platform","reseller","tenant","unknown"]}/>
        {[["action","Action"],["resource","Resource Type"],["resourceId","Resource ID"]]
          .map(([name,title])=><label className="grid gap-1 text-sm" key={name}>{title}
            <input className={field} name={name} defaultValue={initial.get(name)??""} list={name==="action"?"audit-actions":undefined}
              maxLength={name.endsWith("Id")?19:100} inputMode={name.endsWith("Id")?"numeric":"text"}/></label>)}
        <datalist id="audit-actions">{auditActionOptions.map(([key,title])=><option key={key} value={key}>{title}</option>)}</datalist>
        <DirectorySelector kind="customer" id={customer} onChange={setCustomer} allowExactId/>
        <DirectorySelector kind="reseller" id={reseller} onChange={setReseller} allowExactId/>
        <input type="hidden" name="tenantId" value={customer}/>
        <input type="hidden" name="resellerId" value={reseller}/>
        <button className="control">Apply Filters</button><button type="reset" className="control">Clear All Filters</button>
        <span className="text-sm text-muted">{activeFilters(new URLSearchParams(filters))}</span>
      </form>
      <ReadState result={result}>{({data,nextCursor})=><>
        <Table className="ds-audit-table" density="compact" rows={data} empty="No matching audit events." columns={[
          [`Event Time (${APPLICATION_TIME_LABEL})`,e=>date(e.at)],["Event",e=>e.id],["Domain",e=>label(e.domain)],
          ["Action",e=><span title={e.action}>{auditActionLabel(e.action,e.resource)}</span>],
          ["Resource",e=>`${label(e.resource)} ${e.resource_id??""}`],
          ["Customer ID",e=>e.tenant_id??"Unavailable"],["Reseller ID",e=>e.reseller_id??"Unavailable"],
          ["Initiator",e=>`${label(e.actor_type)} ${e.actor_id??""}`],["Executor",e=>label(e.executor??"unknown")],
          ["Outcome",e=>label(e.outcome)],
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
