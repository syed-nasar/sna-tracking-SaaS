import { Link, useSearchParams } from "react-router-dom";
import DirectorySelector from "./DirectorySelector";
import { formatCount } from "../../components/design-system-format";
import { FilterBar } from "../../components/EnterpriseUi";
import { RefreshButton, PageHeader, SearchField, StatusBadge } from "../../components/WorkspaceUi";
import { Filter, Paging, ReadState, Table } from "./PlatformOperationsUi";
import { activeFilters, date, label, panel, usePlatformRead } from "./platform-operations-data";

export default function PlatformCustomers() {
  const [params,setParams]=useSearchParams();
  const result=usePlatformRead("/platform/tenants",params.toString(),250);
  const set=(key,value)=>setParams(previous=>{
    const next=new URLSearchParams(previous);
    if(key!=="offset") next.delete("offset");
    if(key==="ownership"&&value==="direct") next.delete("resellerId");
    if(value) next.set(key,value); else next.delete(key);
    return next;
  },{replace:true});
  const options=[
    ["type","Customer Type",["personal","business"]],
    ["status","Account Status",["active","suspended","inactive"]],
    ["ownership","Ownership",[["direct","Direct SNA"],["reseller","Reseller-owned"]]],
  ];
  return <main className="mx-auto max-w-screen-2xl space-y-5 p-4 sm:p-6">
    <PageHeader title="Customers" description="Manage customer accounts and reseller ownership.">
      <RefreshButton busy={result.loading} onRefresh={result.refresh} />
      <Link className="ds-button" data-variant="primary" to="/platform/tenants/new">Create Customer</Link>
    </PageHeader>
    <section className={panel}>
      <FilterBar>
        <SearchField showLabel label="Search Customers" value={params.get("q")??""} maxLength={150}
          placeholder="Name, slug or contact email" onChange={value=>set("q",value)} />
        {options.map(([name,title,values])=><Filter key={name} name={name} title={title} values={values}
          value={params.get(name)} onChange={e=>set(name,e.target.value)} />)}
        {params.get("ownership")!=="direct" && <DirectorySelector kind="reseller" id={params.get("resellerId")}
          onChange={id=>set("resellerId",id)} allowExactId/>}
        <button className="control" onClick={()=>setParams({}, {replace:true})}>Clear All Filters</button>
        <span className="text-sm text-muted">{activeFilters(params)}</span>
      </FilterBar>
      <ReadState result={result}>{({data,pagination})=><>
        <p className="text-sm text-muted" role="status">{formatCount(pagination.total, "matching customer")}</p>
        <Table rows={data} empty="No customers match these filters." columns={[
          ["Customer",r=><Link className="text-accent" to={`/platform/customers/${r.id}`}>{r.name}</Link>],
          ["Slug",r=>r.slug],["Contact",r=>r.email??"Unavailable"],["Type",r=>label(r.customer_type)],
          ["Status",r=><StatusBadge domain="lifecycle" status={r.status}/>],["Ownership",r=>r.reseller_id?
            <Link className="text-accent" to={`/platform/resellers/${r.reseller_id}`}>{r.reseller_name}</Link>:"Direct SNA"],
          ["Created",r=>date(r.created_at)],
        ]} />
        <Paging pagination={pagination} change={offset=>set("offset",offset)} resize={limit=>set("limit",limit)} />
      </>}</ReadState>
    </section>
  </main>;
}
