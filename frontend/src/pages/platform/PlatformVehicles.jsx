import { Link,useSearchParams } from "react-router-dom";
import DirectorySelector from "./DirectorySelector";
import VehicleImageCatalog from "./VehicleImageCatalog";
import { formatCount } from "../../components/design-system-format";
import { FilterBar } from "../../components/EnterpriseUi";
import { RefreshButton, PageHeader, SearchField, StatusBadge } from "../../components/WorkspaceUi";
import { Filter,Paging,ReadState,Table } from "./PlatformOperationsUi";
import { activeFilters, label,panel,usePlatformRead } from "./platform-operations-data";

const filters=[
  ["status","Vehicle Lifecycle",["active","inactive"]],
  ["type","Customer Type",["personal","business"]],
  ["ownership","Ownership",[["direct","Direct SNA"],["reseller","Reseller-owned"]]],
  ["gps","GPS Installation & Trusted History",[["installed","Installed GPS"],["uninstalled","Without GPS"],
    ["unverified","Installed GPS without verified history"]]],
];
const columns=[
  // UVW-14: the name and registration open the vehicle's single Platform workspace.
  ["Vehicle",r=><Link className="font-semibold text-accent" to={`/platform/vehicles/${r.id}/actions`}>{r.name}</Link>],
  ["Registration Number",r=>r.registration_number?<Link className="text-accent" to={`/platform/vehicles/${r.id}/actions`}
    aria-label={`Open workspace for registration ${r.registration_number}`}>{r.registration_number}</Link>:"Unavailable"],
  ["Customer",r=><Link className="text-accent" to={`/platform/customers/${r.tenant_id}`}>{r.customer_name}</Link>],
  ["Customer Type",r=>label(r.customer_type)],
  ["Ownership",r=>r.reseller_id?
    <Link className="text-accent" to={`/platform/resellers/${r.reseller_id}`}>{r.reseller_name}</Link>:"Direct SNA"],
  ["Lifecycle",r=><StatusBadge domain="lifecycle" status={r.status}/>],["GPS",r=>r.gps_installed?"Installed":"Uninstalled"],
  ["Trusted History",r=>r.trusted_history?"Available":"Unavailable"],
  ["Actions",r=><Link className="text-accent" to={`/platform/vehicles/${r.id}/actions`} aria-label={`Vehicle workspace for ${r.name}`}>Open Workspace</Link>],
];

export default function PlatformVehicles() {
  const [params,setParams]=useSearchParams();
  const result=usePlatformRead("/platform/ops/vehicles",params.toString(),250);
  function set(name,value) {
    setParams(previous=>{
      const next=new URLSearchParams(previous);
      if(name!=="offset") next.delete("offset");
      if(name==="ownership"&&value==="direct") next.delete("resellerId");
      if(value) next.set(name,value); else next.delete(name);
      return next;
    },{replace:true});
  }
  return <main className="mx-auto max-w-screen-2xl space-y-5 p-4 sm:p-6">
    <PageHeader title="Vehicle Directory" description="Review vehicle ownership, GPS installation and trusted history."><RefreshButton busy={result.loading} onRefresh={result.refresh} /></PageHeader>
    <section className={panel}>
      <FilterBar>
        {params.has("vehicleId") && <button className="control" onClick={()=>set("vehicleId",null)}>Show All Vehicles</button>}
        {params.has("tenantId") && <button className="control" onClick={()=>set("tenantId",null)}>Show All Customers' Vehicles</button>}
        <SearchField showLabel label="Search Vehicles" value={params.get("q")??""} maxLength={150}
          placeholder="Name, registration or customer" onChange={value=>set("q",value)} />
        {filters.map(([name,title,values])=><Filter key={name} name={name} title={title} values={values}
          value={params.get(name)} onChange={e=>set(name,e.target.value)}/>)}
        {params.get("ownership")!=="direct"&& <DirectorySelector kind="reseller" id={params.get("resellerId")} onChange={value=>set("resellerId",value)} allowExactId/>}
        <button className="control" onClick={()=>setParams({},{replace:true})}>Clear All Filters</button>
        <span className="text-sm text-muted">{activeFilters(params)}</span>
      </FilterBar>
      <ReadState result={result}>{({data,pagination})=><>
        <p role="status" className="text-sm text-muted">{formatCount(pagination.total, "matching vehicle")}</p>
        <Table columns={columns} rows={data} empty="No vehicles match these filters." />
        <Paging pagination={pagination} change={offset=>set("offset",offset)} resize={limit=>set("limit",limit)} />
      </>}</ReadState>
    </section>
    <VehicleImageCatalog />
  </main>;
}
