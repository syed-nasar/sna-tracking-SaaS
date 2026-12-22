import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import CustomerPageHeader from "../components/CustomerPageHeader";
import { Pagination } from "../components/EnterpriseUi";
import TenantLayout from "../components/TenantLayout";
import { Button, StateNotice } from "../components/WorkspaceUi";
import { formatCount, formatTimestamp } from "../components/design-system-format";
import { useAuth } from "../context/auth-context";
import { tenantApi } from "../services/api";
import { applicationDay, shiftCalendarDay } from "../services/application-time";
import DateInput from "../components/DateInput";

const panel="min-w-0 space-y-3 rounded-panel border border-line bg-panel p-4";
const field="field-control";
const message=error=>error.response?.data?.message || "Fuel purchases could not be loaded or saved.";
const defaults=()=>({from:shiftCalendarDay(applicationDay(),-29),to:applicationDay(),vehicleId:""});
const optionsFor=(vehicles,current)=>current && !vehicles.some(vehicle=>vehicle.id===current.id) ? [current,...vehicles] : vehicles;

function FuelPurchases({ canWrite }) {
  const [draft,setDraft]=useState(defaults);
  const [filters,setFilters]=useState(defaults);
  const [query,setQuery]=useState("");
  const [vehicles,setVehicles]=useState({vehicles:[]});
  const [vehicleError,setVehicleError]=useState("");
  const [selected,setSelected]=useState(null);
  const [page,setPage]=useState(1);
  const [revision,setRevision]=useState(0);
  const [result,setResult]=useState(null);
  const [error,setError]=useState("");
  const [editor,setEditor]=useState(null);
  const [saving,setSaving]=useState(false);
  const [saveError,setSaveError]=useState("");
  const [notice,setNotice]=useState("");
  const [auditId,setAuditId]=useState(null);
  const [audit,setAudit]=useState(null);
  const [exportBusy,setExportBusy]=useState(false);

  useEffect(()=>{
    const ctrl=new AbortController();
    const timer=setTimeout(()=>{
      tenantApi.get("/fuel/vehicles",{params:{q:query},signal:ctrl.signal})
        .then(({data})=>{if(!ctrl.signal.aborted){
          // WC-15 rectification: an unexpected response is reported, never rendered as a broken page.
          if(!Array.isArray(data?.vehicles)){setVehicleError("Vehicles could not be loaded.");return;}
          setVehicles(data);setVehicleError("");}})
        .catch(e=>{if(!ctrl.signal.aborted)setVehicleError(message(e));});
    },200);
    return ()=>{clearTimeout(timer);ctrl.abort();};
  },[query]);
  useEffect(()=>{
    const ctrl=new AbortController();
    tenantApi.get("/fuel",{params:{...filters,vehicleId:filters.vehicleId||undefined,page},signal:ctrl.signal})
      .then(({data})=>{if(!ctrl.signal.aborted){
        if(!Array.isArray(data?.rows)||!Array.isArray(data?.totals)){setError("Fuel records could not be loaded.");return;}
        setResult(data);setError("");}})
      .catch(e=>{if(!ctrl.signal.aborted)setError(message(e));});
    return ()=>ctrl.abort();
  },[filters,page,revision]);
  useEffect(()=>{
    if(!auditId) return;
    const ctrl=new AbortController();
    tenantApi.get("/fuel/"+auditId+"/history",{signal:ctrl.signal})
      .then(({data})=>{if(!ctrl.signal.aborted)setAudit(data);})
      .catch(e=>{if(!ctrl.signal.aborted)setAudit({error:message(e)});});
    return ()=>ctrl.abort();
  },[auditId,revision]);

  function apply(e) {
    e.preventDefault();
    setResult(null);setError("");setPage(1);setFilters({...draft});
  }
  function edit(row) {
    setSaveError("");setNotice("");
    setEditor(row || {vehicleId:draft.vehicleId,filledOn:applicationDay(),litres:"",cost:"",currency:"PKR",notes:""});
  }
  async function save(e) {
    e.preventDefault();
    if(saving) return;
    setSaving(true);setSaveError("");
    const {vehicleId,filledOn,litres,cost,currency,notes,revision:recordRevision}=editor;
    const payload={vehicleId,filledOn,litres,cost,currency:currency.trim().toUpperCase(),notes,revision:recordRevision};
    try {
      if(editor.id) await tenantApi.patch("/fuel/"+editor.id,payload);
      else await tenantApi.post("/fuel",payload);
      setEditor(null);setResult(null);setPage(1);setRevision(r=>r+1);setNotice("Fuel purchase saved.");
    } catch(e) { setSaveError(message(e)); }
    finally { setSaving(false); }
  }
  async function download() {
    if(exportBusy)return;
    setExportBusy(true);setError("");
    try {
      const {data}=await tenantApi.get("/fuel/export.csv",{
        params:{...filters,vehicleId:filters.vehicleId||undefined},responseType:"blob",
      });
      const url=URL.createObjectURL(data);
      const link=document.createElement("a");
      link.href=url;link.download="fuel-purchases.csv";link.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    } catch(e) {
      const payload=e.response?.data;
      if(payload instanceof Blob) {
        try { setError(JSON.parse(await payload.text()).message||"Fuel export failed."); }
        catch { setError("Fuel export failed."); }
      } else setError("Fuel export failed.");
    } finally { setExportBusy(false); }
  }
  const update=(key,value)=>setEditor(current=>({...current,[key]:value}));
  const editorVehicle=editor && (editor.vehicle ?
    {id:editor.vehicleId,name:editor.vehicle} : selected?.id===editor.vehicleId ? selected : null);
  return <main className="mx-auto grid max-w-screen-2xl gap-4 p-4 sm:p-6">
    <CustomerPageHeader title="Fuel Purchases" description="Review manually recorded litres and costs. Fuel consumption and efficiency require verified measurements.">
      <Link className="control" to="/reports">Reports &amp; Analytics</Link>
      {canWrite && <Button variant="primary" disabled={saving} onClick={()=>edit()}>Record Fuel Purchase</Button>}
    </CustomerPageHeader>
    <section className={panel}>
      <label className="ds-field">Find a vehicle<input className={field} maxLength={100} value={query} onChange={e=>setQuery(e.target.value)} /></label>
      {vehicles.more && <p className="text-sm text-muted">Showing the first 100 vehicles. Narrow the search to see other matches.</p>}
      {vehicleError && <p role="alert">{vehicleError}</p>}
      <form onSubmit={apply} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="ds-field">Vehicle<select className={field} value={draft.vehicleId} onChange={e=>{
          const id=e.target.value;setDraft({...draft,vehicleId:id});setSelected(vehicles.vehicles.find(v=>v.id===id) ?? null);
        }}>
          <option value="">All vehicles</option>
          {optionsFor(vehicles.vehicles,selected).map(v=><option value={v.id} key={v.id}>{v.name}{v.archived?" (archived)":""}</option>)}
        </select></label>
        {["from","to"].map(key=><label key={key} className="ds-field">{key==="from"?"First fill date":"Last fill date"}
          <DateInput data-range-name={key} rangeRole={key==="from"?"start":"end"} rangePartner={key==="from"?"to":"from"} required min={key==="to"?draft.from:undefined} className={field} value={draft[key]} onChange={e=>setDraft({...draft,[key]:e.target.value})} />
        </label>)}
        <div className="flex flex-wrap items-end gap-2"><Button type="submit">Apply Filters</Button>
          <Button type="button" disabled={exportBusy||!result} onClick={download}>Export CSV</Button></div>
      </form>
      <p className="text-sm text-muted">Fill dates use the PKT calendar.</p>
    </section>
    {editor && <form className={panel} onSubmit={save} aria-label="Fuel purchase form">
      <h2 className="font-semibold">{editor.id?"Correct Fuel Purchase":"Record Fuel Purchase"}</h2>
      <fieldset disabled={saving} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="ds-field">Purchase vehicle<select required className={field} value={editor.vehicleId} onChange={e=>{
          const id=e.target.value;
          setEditor(current=>({...current,vehicleId:id,vehicle:vehicles.vehicles.find(v=>v.id===id)?.name}));
        }}>
          <option value="">Select a vehicle</option>
          {optionsFor(vehicles.vehicles.filter(v=>!v.archived || v.id===editorVehicle?.id),editorVehicle)
            .map(v=><option key={v.id} value={v.id}>{v.name}</option>)}
        </select></label>
        <label className="ds-field">Fill date<DateInput required max={applicationDay()} className={field} value={editor.filledOn} onChange={e=>update("filledOn",e.target.value)} /></label>
        <label className="ds-field">Litres purchased<input required inputMode="decimal" className={field} value={editor.litres} onChange={e=>update("litres",e.target.value)} /></label>
        <label className="ds-field">Purchase cost<input required inputMode="decimal" className={field} value={editor.cost} onChange={e=>update("cost",e.target.value)} /></label>
        <label className="ds-field">Currency code<input required maxLength={3} className={field} value={editor.currency} onChange={e=>update("currency",e.target.value)} /></label>
        <label className="ds-field sm:col-span-2">Notes<textarea className={field} maxLength={500} value={editor.notes} onChange={e=>update("notes",e.target.value)} /></label>
      </fieldset>
      <p className="text-sm text-muted">Cost per litre is calculated from the recorded purchase.</p>
      {saveError && <p role="alert">{saveError}</p>}
      <div className="flex gap-2"><Button type="submit" variant="primary" disabled={saving}>Save Purchase</Button>
        <Button type="button" onClick={()=>setEditor(null)} disabled={saving}>Cancel</Button></div>
    </form>}
    {notice && <p role="status">{notice}</p>}
    {error && <StateNotice error>{error}</StateNotice>}
    {!result&&!error&&<StateNotice loading>Loading purchases</StateNotice>}
    {result&&<section className={panel} aria-label="Fuel purchase results">
      <h2 className="font-semibold">Purchase Summary</h2>
      {result.totals.map(row=><p key={row.currency}>{row.litres} L purchased · {row.currency} {row.cost} · {formatCount(row.purchases,"record")}</p>)}
      {/* AUTODEV-02: purchase totals per vehicle for the same filters. Purchases are not fuel consumed. */}
      {result.byVehicle?.length>1&&<div className="overflow-x-auto" role="region" tabIndex={0} aria-label="Purchases by vehicle">
        <h3 className="mt-2 font-semibold">Purchases by Vehicle</h3>
        <p className="text-sm text-muted">Totals of recorded purchases for the selected dates. Purchased fuel is not a measure of fuel consumed.</p>
        {/* AUTODEV-03: the cap applies to this table only; say so before the rows, so a partial list is never read as the fleet total. */}
        {result.byVehicleLimited&&<p id="fuel-by-vehicle-limit" role="note" className="text-sm text-caution">Only the {formatCount(result.byVehicle.length,"vehicle and currency group")} with the most litres purchased are listed. The Purchase Summary above includes every matching purchase. Select a vehicle or narrow the dates to review the rest.</p>}
        <table className="ds-table w-full whitespace-nowrap" aria-describedby={result.byVehicleLimited?"fuel-by-vehicle-limit":undefined}>
          <thead><tr>{["Vehicle","Purchases","Litres purchased","Purchase cost","Last fill date"].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{result.byVehicle.map(row=><tr key={row.vehicleId+":"+row.currency}>
            <th scope="row">{row.vehicle}</th><td>{row.purchases}</td><td>{row.litres}</td><td>{row.currency} {row.cost}</td><td>{row.lastFilledOn}</td>
          </tr>)}</tbody>
        </table>
      </div>}
      {result.rows.length===0 ? <StateNotice>No fuel purchases found.</StateNotice> :
        <div className="overflow-x-auto" role="region" tabIndex={0} aria-label="Fuel purchase records">
          <table className="ds-table w-full whitespace-nowrap">
            <thead><tr>{["Vehicle","Fill date","Litres","Purchase cost","Cost per litre","Notes","Actions"].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
            <tbody>{result.rows.map(row=><tr key={row.id}>
              <th scope="row">{row.vehicle}</th><td>{row.filledOn}</td><td>{row.litres}</td><td>{row.currency} {row.cost}</td>
              <td>{row.currency} {row.unitPrice}</td><td className="max-w-xs whitespace-normal break-words">{row.notes||"None"}</td>
              <td><div className="flex gap-2">{canWrite&&<Button onClick={()=>edit(row)} disabled={saving}>Correct</Button>}
                <Button onClick={()=>{if(auditId!==row.id){setAudit(null);setAuditId(row.id);}}}>History</Button></div></td>
            </tr>)}</tbody>
          </table>
        </div>}
      {result.totalRows>result.limit && <Pagination label="Fuel Purchase Pagination"
        pageData={{offset:(page-1)*result.limit,limit:result.limit,total:result.totalRows,returned:result.rows.length}}
        onOffsetChange={offset=>{setResult(null);setPage(offset/result.limit+1);}} />}
    </section>}
    {auditId && <section className={panel} aria-label="Fuel purchase history">
      <div className="flex justify-between gap-2"><h2 className="font-semibold">Purchase History</h2><Button onClick={()=>setAuditId(null)}>Close History</Button></div>
      {!audit ? <StateNotice loading>Loading purchase history</StateNotice> : audit.error ? <StateNotice error>{audit.error}</StateNotice> :
        <ol className="space-y-2">{audit.rows.map(row=><li key={row.revision} className="break-words">
          <p>{row.revision===1?"Recorded":"Corrected"} · {formatTimestamp(row.recordedAt)} · User #{row.actorId}</p>
          {row.previous && <p className="text-sm text-muted">Previous record · Vehicle #{row.previous.vehicle_id} · {row.previous.filled_on} · {row.previous.litres} L · {row.previous.currency} {row.previous.cost}{row.previous.notes ? " · "+row.previous.notes : ""}</p>}
        </li>)}</ol>}
    </section>}
  </main>;
}

export default function FuelPurchasesPage() {
  const {session}=useAuth();
  const profile=session?.profile;
  return <TenantLayout title="Fuel Purchases">
    <FuelPurchases key={JSON.stringify([profile?.tenantId,profile?.id])} canWrite={["tenant_admin","manager"].includes(profile?.role)} />
  </TenantLayout>;
}
