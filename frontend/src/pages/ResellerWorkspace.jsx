import { lazy,Suspense,useEffect,useId,useRef,useState } from "react";
import { useConfirm } from "../components/use-confirm";
import { Activity, Cpu, FolderOpen, Globe, Palette, ShieldCheck, Users } from "lucide-react";
import { Link,useLocation,useParams,useSearchParams } from "react-router-dom";
import AppShell from "../components/AppShell";
import { resellerGroups } from "../components/workspace-navigation";
import { ActionFeedback, DataTable, DetailSection, FilterBar, Panel, SectionHeading } from "../components/EnterpriseUi";
import { auditActionLabel } from "./platform/audit-action-label";
import { formatTimestamp, kpiLabel } from "../components/design-system-format";
import { date as platformDate, label as platformLabel } from "./platform/platform-operations-data";
import { BackLink, Button, ConfirmDialog, MetricCard, Modal, PageHeader, RefreshButton, StateNotice, StatusBadge } from "../components/WorkspaceUi";
import { useAuth } from "../context/auth-context";
import { brandAsset } from "../context/brand";
import BrandMark from "../components/BrandMark";
import { brandContrast } from "../components/brand-contrast";
import { platformApi,resellerApi } from "../services/api";
import DeviceDecommission from "./platform/DeviceDecommission";
import CompanyOnboarding from "./platform/CompanyOnboarding";
import { Paging, Table } from "./platform/PlatformOperationsUi";
import AsyncCombobox from "../components/AsyncCombobox";
import ResellerCustomerUsers, { ResellerCustomerSubscriptions } from "./ResellerCustomerUsers";
import VehicleImport from "../components/VehicleImport";
import { ResellerCustomerFleet } from "../components/ResellerFleet";
import FileInput from "../components/FileInput";
const ResellerDashboard=lazy(()=>import("./ResellerDashboard"));

async function activeCustomers(query,signal,offset){
  const {data}=await resellerApi.get("/reseller/customers",{params:{q:query,status:"active",limit:25,offset},signal});
  return {options:data.items.map(row=>({id:row.id,label:row.name})),pagination:data.pagination};
}

function DeviceAllocation({device,busy,operate}){
  const [customer,setCustomer]=useState(null);
  return <form className="ds-field-row" onSubmit={event=>{
    event.preventDefault();
    if(customer) void operate(()=>resellerApi.post(`/reseller/inventory/${device.id}/allocation`,{tenantId:customer.id}),
      "Allocate this available device?","GPS device allocated successfully.");
  }}>
    <AsyncCombobox label="Customer" value={customer} onChange={setCustomer} search={activeCustomers} required disabled={busy}/>
    <Button type="submit" disabled={busy||!customer}>Allocate</Button>
  </form>;
}

// PO Decisions 2 and 4: register a new GPS identity into this reseller's own stock.
function GpsRegistration({busy,operate,onClose}){
  const labelId=useId();
  const optional=["manufacturer","model","serialNumber"];
  return <Modal labelId={labelId} onClose={onClose}>
    <form className="grid gap-4 p-5" onSubmit={async event=>{
      event.preventDefault();
      const values=Object.fromEntries(new FormData(event.currentTarget));
      const body={name:values.name.trim(),uniqueId:values.uniqueId.trim()};
      for(const key of optional) if(values[key].trim()) body[key]=values[key].trim();
      if(await operate(()=>resellerApi.post("/reseller/inventory",body),null,
        "GPS device registered. Provider verification is pending; allocation becomes available once it is provisioned.")) onClose();
    }}>
      <div><h2 id={labelId} className="text-lg font-semibold">Register GPS Device</h2>
        <p className="text-sm text-muted">The device is added to your stock under your administrator identity. SNA verifies it with the tracking provider before it can be allocated.</p></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="ds-field">Device name<input name="name" className={field} required maxLength={150} autoFocus/></label>
        <label className="ds-field">Unique identifier (IMEI)<input name="uniqueId" className={field} required maxLength={100}
          pattern="[A-Za-z0-9][A-Za-z0-9._:\-]{0,99}" title="Letters, digits, dot, underscore, colon or hyphen"/></label>
        <label className="ds-field">Manufacturer (optional)<input name="manufacturer" className={field} maxLength={100}/></label>
        <label className="ds-field">Model (optional)<input name="model" className={field} maxLength={100}/></label>
        <label className="ds-field">Serial number (optional)<input name="serialNumber" className={field} maxLength={100}/></label>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" onClick={onClose} disabled={busy}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={busy}>Register Device</Button>
      </div>
    </form>
  </Modal>;
}

function FilterSelect({label,name,value,options,onChange}){
  return <label className="ds-field">{label}<select className={field} value={value} name={name}
    onChange={event=>onChange(name,event.target.value)}>
    <option value="">All</option>{options.map(option=>{
      const [key,title]=Array.isArray(option)?option:[option,platformLabel(option)];
      return <option key={key} value={key}>{title}</option>;
    })}
  </select></label>;
}

const panel="ds-panel min-w-0";
const field="field-control";
const button="control";
const orgFields=[["legal_name","Legal name"],["display_name","Display name"],["contact_email","Contact email"],["contact_phone","Contact phone"]];
const adminFields=[["full_name","Administrator name"],["email","Administrator email"]];
const brandFields=[["display_name","Brand name"],["primary_color","Primary color (#RRGGBB)"],["accent_color","Accent color (#RRGGBB)"],
  ["support_email","Support email"],["support_phone","Support phone"],["support_website","HTTPS support website"],["welcome","Welcome message"]];
const statusLabel=value=>String(value??"manual").replaceAll("_"," ");
const date=value=>value?formatTimestamp(value):"—";
const errorText=error=>error.response?.data?.message||"The operation could not be completed.";

function useResource(client,url,version,retain=false){
  const [result,setResult]=useState(null);
  useEffect(()=>{
    if(!url)return;
    const controller=new AbortController();
    client.get(url,{signal:controller.signal}).then(({data})=>{
      if(!controller.signal.aborted)setResult({url,version,data});
    }).catch(error=>{if(!controller.signal.aborted)setResult(previous=>({url,version,error:errorText(error),
        data:retain&&previous?.url===url?previous.data:undefined}));});
    return ()=>controller.abort();
  },[client,url,version,retain]);
  if (result?.url!==url) return null;
  if (result.version===version) return result;
  return retain && result.data ? { data:result.data, refreshing:true } : null;
}
function Form({title,description,fields,initial={},submit,label="Save",children,disabled,variant}){
  return <form className={`${panel} grid gap-3`} onSubmit={e=>{e.preventDefault();submit(Object.fromEntries(new FormData(e.currentTarget)));}}>
    <h2 className="font-semibold">{title}</h2>
    {description && <p className="text-sm text-muted">{description}</p>}
    <div className="grid gap-2 sm:grid-cols-2">{fields.map(([key,name])=>
      <label key={key} className="ds-field">{name}<input name={key} className={field} maxLength={500} defaultValue={initial[key]??""} /></label>)}</div>
    {children}
    <Button type="submit" className="w-fit" variant={variant} disabled={disabled}>{label}</Button>
  </form>;
}
function ManualInvitation({invitation,platform}){
  const [feedback,setFeedback]=useState("");
  if(!invitation)return null;
  const token=invitation.manualToken??invitation.developmentToken;
  const link=invitation.activationLink;
  const copy=async value=>{
    try {await navigator.clipboard.writeText(value);setFeedback("Copied.");}
    catch {setFeedback("Select and copy the value manually.");}
  };
  return <section className={panel}>
    <p role="status">Invitation {statusLabel(invitation.deliveryStatus)} · expires {platform?date(invitation.expiresAt):platformDate(invitation.expiresAt)}</p>
    {token&&<><label className="ds-field mt-2">Manual invitation token
      <textarea className="control w-full break-all font-mono" readOnly value={token} /></label>
      <p className="text-sm text-muted">Share privately using the activation page.</p>
      <button type="button" className={button} onClick={()=>void copy(token)}>Copy token</button>
      {invitation.acceptancePath&&<Link className="ms-2 text-accent" to={invitation.acceptancePath}>Open activation page</Link>}
      {link&&<label className="ds-field mt-2">Activation link
        <textarea className="control w-full break-all" readOnly value={link} /></label>}
      {link&&<button type="button" className={button} onClick={()=>void copy(link)}>Copy activation link</button>}
      {feedback&&<p role="status">{feedback}</p>}</>}
  </section>;
}
const resellerStockLabels = {total:"Total GPS Devices",allocated:"Allocated GPS Devices",
  installed:"Installed GPS Devices",available:"Available GPS Devices",
  ready_available:"Ready and Available GPS Devices",unverified:"Unverified GPS Devices"};

function Metrics({data,platform}){
  if(!data)return null;
  return <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
    {Object.entries(data.counts).map(([key,value])=><MetricCard key={key} title={platform?
      (key==="inactive"?"Inactive Customers":kpiLabel("customers",key)):key==="total"?"Total customers":`${key} customers`} value={value} />)}
    {Object.entries(data.inventory).map(([key,value])=><MetricCard key={key} title={platform?
      resellerStockLabels[key]??"Other GPS Devices":`${key} GPS devices`} value={value} />)}
  </section>;
}
function Audit({rows,platform=false}){
  const content=<>
    {!rows.length&&<p className="text-muted">No activity recorded.</p>}
    <ul className="divide-y divide-line">{rows.map(row=><li key={row.id} className="flex flex-wrap gap-2 py-2 text-sm">
      <span className="grow">{auditActionLabel(row.action)}</span><time className="text-muted" dateTime={row.created_at}>{platformDate(row.created_at)}</time>
    </li>)}</ul>
  </>;
  return platform?<section className={panel}><h2 className="font-semibold">Recent activity</h2>{content}</section>
    :<Panel className="space-y-2"><SectionHeading>Recent Activity</SectionHeading>{content}</Panel>;
}
function BrandImageForm({label,busy,hasAsset,upload,remove}){
  const id=useId();
  const input=useRef(null);
  const [filename,setFilename]=useState("");
  return <form className="reseller-file-row" onSubmit={event=>{
    event.preventDefault();
    if(input.current?.files.length) upload(new FormData(event.currentTarget));
  }}>
    <span className="text-sm font-medium" id={id}>{label}</span>
    <div className="reseller-file-actions">
      <div className="reseller-file-picker">
        <Button className="reseller-file-trigger" id={id+"-choose"} disabled={busy}
          aria-labelledby={id+"-choose "+id} aria-describedby={id+"-filename"}
          onClick={()=>input.current?.click()}>
          <FolderOpen size={15} aria-hidden="true"/> Choose File
        </Button>
        <input ref={input} hidden type="file" name="asset" accept="image/png" disabled={busy}
          aria-labelledby={id} onChange={event=>setFilename(event.target.files[0]?.name??"")}/>
        <span id={id+"-filename"} className="truncate text-sm text-muted" title={filename} aria-live="polite">
          {filename||"No file chosen"}
        </span>
      </div>
      <Button type="submit" disabled={busy||!filename}>Upload PNG</Button>
      {hasAsset&&<Button disabled={busy} onClick={remove}>Remove</Button>}
    </div>
  </form>;
}

const activityTypes={
  customer:[Users,"text-info"],inventory:[Cpu,"text-positive"],branding:[Palette,"text-accent"],
  domain:[Globe,"text-info"],admin:[ShieldCheck,"text-caution"],
};

function ActivityRows({rows}){
  if(!rows.length)return <p className="text-sm text-muted">No activity recorded.</p>;
  return <ul className="divide-y divide-line">{rows.map(row=>{
    const [Icon,tone]=activityTypes[row.action.split(".")[0]]??[Activity,"text-muted"];
    return <li key={row.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
      <Icon size={16} className={tone} aria-hidden="true"/>
      <span className="grow">{auditActionLabel(row.action)}</span>
      <time className="text-muted tabular-nums" dateTime={row.created_at}>{platformDate(row.created_at)}</time>
    </li>;
  })}</ul>;
}

function ResellerActivity({audit,auditPagination,version}){
  const [open,setOpen]=useState(false);
  const [offset,setOffset]=useState(0);
  const [retry,setRetry]=useState(0);
  const history=useResource(resellerApi,open&&offset>0?"/reseller/dashboard?auditOffset="+offset:null,`${version}:${retry}`);
  const page=offset===0?{data:{audit,auditPagination}}:history;
  return <Panel className="space-y-2" aria-label="Recent Activity">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <SectionHeading>Recent Activity</SectionHeading>
      {auditPagination&&<Button onClick={()=>{setOffset(0);setOpen(true);}}>View All Activity</Button>}
    </div>
    <ActivityRows rows={audit.slice(0,5)}/>
    {open&&<Modal placement="end" labelId="reseller-activity-history" onClose={()=>setOpen(false)}>
      <div className="space-y-4 p-5">
        <div className="flex items-center justify-between gap-2">
          <SectionHeading id="reseller-activity-history">Activity History</SectionHeading>
          <Button autoFocus onClick={()=>setOpen(false)}>Close</Button>
        </div>
        {!page&&<StateNotice loading>Loading activity…</StateNotice>}
        {page?.error&&<StateNotice error onRetry={()=>setRetry(value=>value+1)}>{page.error}</StateNotice>}
        {page?.data&&<><ActivityRows rows={page.data.audit??[]}/>
          {page.data.auditPagination&&<Paging pagination={page.data.auditPagination} change={setOffset}/>}</>}
      </div>
    </Modal>}
  </Panel>;
}

function Settings({data,client,base,operate,busy,platform,section}){
  const [preview,setPreview]=useState(null);
  const r=data.reseller,d=data.domain;
  const brand=preview??data.brand;
  const messages={
    "put /branding":"Branding updated successfully.",
    "put /branding/assets":"Brand asset uploaded successfully.",
    "delete /branding/assets":"Brand asset removed successfully.",
    "put /domain":"DNS verification challenge created.",
    "post /domain/verify":"Domain ownership verified.",
    "patch /domain/revoke":"Domain verification revoked.",
    "delete /domain":"Domain removed successfully.",
  };
  const call=(method,url,body,confirm)=>operate(async()=>{
    if(body instanceof FormData)await client[method](url,body,{headers:{"Content-Type":"multipart/form-data"}});
    else await client[method](url,...(body===undefined?[]:[body]));
    if(url.endsWith("/branding")||url.includes("/branding/assets"))window.dispatchEvent(new Event("sna:brand-updated"));
  },confirm,messages[method+" "+url.slice(base.length).replace(/\/branding\/assets\/[^/]+$/,"/branding/assets")]);
  return <>
    {section!=="domains"&&<><Form key={r.updated_at} title={platform?"Brand identity":"Brand Identity"}
      fields={platform?brandFields:[["display_name","Brand Name"],["primary_color","Primary Color (#RRGGBB)"],["accent_color","Accent Color (#RRGGBB)"],
        ["support_email","Support Email"],["support_phone","Support Phone"],["support_website","HTTPS Support Website"],["welcome","Welcome Message"]]}
      initial={r} disabled={busy}
      submit={body=>call("put",base+"/branding",body)}>
      <button className={`${button} w-fit`} type="button" onClick={e=>{
        const data=Object.fromEntries(new FormData(e.currentTarget.form));
        setPreview({...brand,...data,primary_color:/^#[a-f0-9]{6}$/i.test(data.primary_color)?data.primary_color:null});
      }}>{platform?"Preview colors and name":"Preview Colors and Name"}</button>
      <button className={`${button} w-fit`} type="button"
        onClick={()=>{setPreview(null);call("put",base+"/branding",{display_name:r.legal_name},"Reset optional branding settings?");}}>Reset optional branding</button>
    </Form>
    <section className={panel} aria-label="Brand preview">
      {!platform&&<SectionHeading>Brand Preview</SectionHeading>}
      <div className="flex items-center gap-2"><span className="size-7 rounded-full border border-line" style={{backgroundColor:brand?.primary_color??"#2459bf"}} />
        {platform?brandAsset(brand,"logo")&&<img alt="" src={brandAsset(brand,"logo")} className="size-10 object-contain" />:<BrandMark brand={brand}/>}
        <strong className="min-w-0 break-words">{brand?.display_name||r.display_name}</strong>
      </div>
      <p className="text-sm text-muted">{brand?.welcome}</p>
      <BrandContrast color={brand?.primary_color} />
      <Link className="text-accent" to={`/r/${r.slug}/login`}>Open customer sign-in</Link>
    </section>
    <section className={panel}><h2 className="font-semibold">{platform?"Brand images":"Brand Images"}</h2>
      {["logo","dark-logo","favicon"].map(kind=>platform?<form key={kind} className="mt-2 flex flex-wrap items-center gap-2" onSubmit={e=>{
        e.preventDefault();call("put",base+"/branding/assets/"+kind,new FormData(e.currentTarget));}}>
        <FileInput className="min-w-0 flex-1" label={{"logo":"Light Logo","dark-logo":"Dark Logo","favicon":"Favicon"}[kind]}
          name="asset" accept="image/png" hint="PNG image" required />
        <button type="submit" className={button} disabled={busy}>Upload PNG</button>
        {data.brand?.assets.includes(kind)&&<button type="button" className={button} disabled={busy}
          onClick={()=>call("delete",base+"/branding/assets/"+kind,undefined,"Remove this image?")}>Remove</button>}
      </form>:<BrandImageForm key={kind} label={{logo:"Light Logo","dark-logo":"Dark Logo",favicon:"Favicon"}[kind]}
        busy={busy} hasAsset={data.brand?.assets.includes(kind)}
        upload={body=>call("put",base+"/branding/assets/"+kind,body)}
        remove={()=>call("delete",base+"/branding/assets/"+kind,undefined,"Remove this image?")}/>)}
    </section></>}
    {section!=="branding"&&<Form title="Custom Domain" fields={[["hostname","Public hostname"]]} initial={d??{}} key={d?.hostname||"domain"} disabled={busy}
      label="Save and issue challenge" submit={body=>call("put",base+"/domain",body,d?"Replace the existing domain challenge?":null)}>
      {d&&<div className="space-y-2 text-sm"><p>Status {d.status}</p>
        {d.status==="pending"&&<><p>Add a DNS TXT record at <code className="break-all">_sna-fleet-verification.{d.hostname}</code> with this value.</p>
          <code className="block break-all">sna-fleet={d.challenge}</code>
          <Button variant="primary" disabled={busy} onClick={()=>call("post",base+"/domain/verify",{})}>Verify DNS Ownership</Button></>}
        <Button variant="danger" disabled={busy} onClick={()=>call("delete",base+"/domain",undefined,"Remove this domain and its verification?")}>Remove Domain</Button>
        {platform&&d.status!=="disabled"&&<Button variant="danger" className="ms-2" disabled={busy}
          onClick={()=>call("patch",base+"/domain/revoke",{},"Revoke this domain?")}>Revoke</Button>}
      </div>}
    </Form>}
  </>;
}

// WC-08: contrast of the brand colour where the product uses it.
function BrandContrast({ color }) {
  const result=brandContrast(color);
  if(!result)return <p className="text-sm text-muted">No primary colour set: the default SNA colour is used.</p>;
  return <div className="grid gap-2 text-sm" aria-label="Colour contrast" data-contrast={result.passes?"pass":"fail"}>
    <div className="flex flex-wrap items-center gap-2">
      <span className="rounded-md px-3 py-1 font-semibold text-white" style={{backgroundColor:result.color}}>Sample Button</span>
      <StatusBadge tone={result.passes?"positive":"caution"}>{result.passes?"Contrast checks pass":"Contrast needs attention"}</StatusBadge>
    </div>
    <ul className="grid gap-1">{result.checks.map(check=><li key={check.key} data-check={check.key}>
      {check.passes?"Pass":"Below minimum"}: {check.label}, {check.ratio.toFixed(2)}:1 (minimum {check.minimum}:1)</li>)}</ul>
    {!result.passes&&<p className="text-muted">Choose a darker or more saturated colour so buttons and links stay readable for all customers.</p>}
  </div>;
}

export default function ResellerWorkspace({platform=false,onboard=false}){
  const {session}=useAuth();
  const {id}=useParams();
  const {pathname,hash,state:navigationState}=useLocation();
  const origin=navigationState?.from;
  const [params,setParams]=useSearchParams();
  const sections=[["overview","Overview"],["administrators","Administrators"],["customers","Customers"],
    ["inventory","GPS Inventory"],["branding","Branding"],["domains","Domains"],["activity","Activity"]];
  const requestedSection=params.get("section")??hash.slice(1);
  const section=sections.some(([key])=>key===requestedSection)?requestedSection:"overview";
  const client=platform?platformApi:resellerApi;
  const base=platform?id?`/platform/resellers/${id}`:"/platform/resellers":"/reseller";
  const list=platform&&!id;
  const customers=!platform&&pathname==="/reseller/customers";
  const customer=!platform&&id&&!onboard;
  const inventory=!platform&&pathname==="/reseller/inventory";
  const settings=!platform&&pathname==="/reseller/settings";
  const urlQuery=params.get("q")??"";
  const [search,setSearch]=useState(urlQuery);
  // Step 43.6: a workspace search link to /reseller/inventory?q=… also replaces the term shown in the search box.
  const [linkedQuery,setLinkedQuery]=useState(urlQuery);
  if(linkedQuery!==urlQuery){setLinkedQuery(urlQuery);setSearch(urlQuery);}
  const [query,setQuery]=useState("");
  const [filter,setFilter]=useState(()=>new URLSearchParams(window.location.search).get("status")??"");
  const [offset,setOffset]=useState(0);
  const [stockOffset,setStockOffset]=useState(0);
  const [auditOffset,setAuditOffset]=useState(0);
  const [adminOffset,setAdminOffset]=useState(0);
  const [version,setVersion]=useState(0);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [error,setError]=useState("");
  const [manual,setManual]=useState(null);
  const [historyDevice,setHistoryDevice]=useState(null);
  const [historyOffset,setHistoryOffset]=useState(0);
  const [lifecycleDialog,setLifecycleDialog]=useState(false);
  const [resend,setResend]=useState(false);
  const [registering,setRegistering]=useState(false);
  const [creatingReseller,setCreatingReseller]=useState(false);
  function filterBy(key,value){
    const next=new URLSearchParams(params);
    if (key!=="offset") next.delete("offset");
    if (value) next.set(key,value); else next.delete(key);
    setParams(next);
  }
  const queryString=new URLSearchParams([...params].filter(([key])=>["q","offset","status","type","lifecycle","readiness"].includes(key))).toString();
  const detailUrl=list||customers||customer||inventory||onboard?null:platform?base:base+"/dashboard";
  const resourceUrl=list?`${base}?q=${encodeURIComponent(query)}&status=${filter}&offset=${offset}`:
    customers?`${base}/customers?${queryString}`:
    customer?`${base}/customers/${id}`:inventory?`${base}/inventory?${queryString}`:
      detailUrl?platform?`${detailUrl}?adminOffset=${adminOffset}&auditOffset=${auditOffset}`:detailUrl:null;
  const main=useResource(client,resourceUrl,version,true);
  const inv=useResource(client,platform&&id?`${base}/inventory?offset=${stockOffset}`:null,version);
  const customerInvite=useResource(client,customer?`${base}/customers/${id}/invitations/status`:null,version);
  const history=useResource(client,historyDevice?`${base}/inventory/${historyDevice.id}/history?offset=${historyOffset}`:null,version);
  const operation = useRef(false);
  const [lifecycleError,setLifecycleError]=useState("");
  const [ask,confirmation]=useConfirm();
  const operate=async(work,confirm,success,onError=setError)=>{
    if(operation.current)return false;
    // UI-IMP-09a: the themed confirmation; another action may have started while it was open.
    if(confirm&&(!(await ask({title:"Confirm Action",description:confirm}))||operation.current))return false;
    operation.current=true;
    setBusy(true);setError("");setNotice("");
    try {const result=await work();if(result?.invitation)setManual({path:pathname,invitation:result.invitation});setNotice(success??"");setVersion(n=>n+1);return true;}
    catch(error){onError(errorText(error));return false;}
    finally{operation.current=false;setBusy(false);}
  };
  const listed=main?.data?.items??[];
  const data=main?.data;
  const content=<main className={platform?"mx-auto grid max-w-6xl gap-4 p-4 sm:p-6":
    `reseller-page mx-auto grid max-w-screen-2xl gap-4 p-4 sm:p-6 ${detailUrl&&!settings?"reseller-dashboard-page":""}`}>
    {(customer||(detailUrl&&(platform||settings)))&&<BackLink to={customer&&origin?.to?origin.to:platform?"/platform/resellers":customer?"/reseller/customers":"/reseller/dashboard"}>
      {customer&&origin?.label?`Back to ${origin.label}`:platform?"Back to Reseller Directory":customer?"Back to Customer Directory":"Back to Reseller Dashboard"}
    </BackLink>}
    <PageHeader title={list?"Resellers":customers?"Customers":customer?data?.name??"Customer Details":inventory?"GPS Inventory":settings?"Settings & Branding":platform?"Reseller Details":"Reseller Dashboard"}
      description={list?"Manage reseller organizations and administrator access.":customers?"Search and manage customers assigned to your organization.":customer?"Review the customer account and administrator invitation.":inventory?"Review reseller stock and allocate eligible GPS devices.":settings?"Manage your customer-facing brand and sign-in domain.":platform?"Review reseller settings, administrators, and inventory.":"Monitor customer accounts and GPS stock across your workspace."}>
      {resourceUrl && <RefreshButton busy={busy || !main || main.refreshing} onRefresh={() => setVersion(value => value + 1)} />}
      {list && <Button variant="primary" disabled={busy} onClick={()=>setCreatingReseller(true)}>Add Reseller</Button>}
      {customers && <Link to="/reseller/customers/new" className="ds-button" data-variant="primary">Create Customer</Link>}
      {inventory && <Button variant="primary" disabled={busy} onClick={()=>setRegistering(true)}>Register GPS Device</Button>}
    </PageHeader>
    {error&&<StateNotice error>{error}</StateNotice>}
    <ActionFeedback messages={notice?[{id:"reseller-action",tone:"success",text:notice}]:[]} onDismiss={()=>setNotice("")}/>
    {manual?.path===pathname&&<ManualInvitation key={manual.invitation.id} invitation={manual.invitation} platform={platform}/>}
    {main?.error&&<StateNotice error onRetry={()=>setVersion(value=>value+1)}>{main.error}</StateNotice>}
    {!main&&resourceUrl&&<StateNotice loading>Loading…</StateNotice>}
    {list&&creatingReseller&&<Modal labelId="add-reseller-title" descriptionId="add-reseller-description" busy={busy} onClose={()=>setCreatingReseller(false)}>
      <form className="grid gap-4 p-5" onSubmit={async event=>{
        event.preventDefault();
        const {admin_name,admin_email,...org}=Object.fromEntries(new FormData(event.currentTarget));
        const saved=await operate(async()=>(await client.post(base,{...org,administrator:{full_name:admin_name,email:admin_email}})).data,
          null,"Reseller created successfully.");
        if(saved)setCreatingReseller(false);
      }}>
        <div><h2 id="add-reseller-title" className="text-lg font-semibold">Add Reseller</h2>
          <p id="add-reseller-description" className="text-sm text-muted">Register the reseller organization and invite its first administrator.</p></div>
        {error&&<p role="alert" className="text-sm text-negative">{error}</p>}
        <fieldset className="grid gap-3 sm:grid-cols-2"><legend className="mb-2 text-sm font-semibold">Organization</legend>
          {[["slug","Reseller Slug"],["legal_name","Legal Name"],["display_name","Display Name"],["contact_email","Contact Email"],["contact_phone","Contact Phone"]].map(([key,name])=>
            <label key={key} className="ds-field">{name}<input name={key} className={field} maxLength={500} disabled={busy}/></label>)}
        </fieldset>
        <fieldset className="grid gap-3 sm:grid-cols-2"><legend className="mb-2 text-sm font-semibold">First Administrator</legend>
          <label className="ds-field">Full Name<input name="admin_name" className={field} maxLength={500} disabled={busy}/></label>
          <label className="ds-field">Email<input name="admin_email" type="email" className={field} maxLength={500} disabled={busy}/></label>
        </fieldset>
        <div className="flex flex-wrap justify-end gap-2"><Button disabled={busy} onClick={()=>setCreatingReseller(false)}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy} aria-busy={busy||undefined}>Add Reseller</Button></div>
      </form>
    </Modal>}
    {list&&<Panel className="ds-results-stack">
      <FilterBar as="form" role="search" onSubmit={e=>{e.preventDefault();setQuery(search);setOffset(0);}}>
        <label className="ds-field grow">Search<input className="field-control" value={search} onChange={e=>setSearch(e.target.value)} /></label>
        <label className="ds-field">Status<select className="field-control" value={filter} onChange={e=>{setFilter(e.target.value);setOffset(0);}}>
          <option value="">All</option><option value="active">Active</option><option value="suspended">Suspended</option></select></label>
        <Button type="submit">Search</Button>
      </FilterBar>
      {list && main?.data && <Table rows={listed} empty="No resellers match these filters." columns={[
        ["Reseller",row=><Link className="font-medium text-accent" to={`${base}/${row.id}`}>{row.display_name}</Link>],
        ["Organization",row=>row.legal_name],
        ["Account Status",row=>platformLabel(row.status)],
        ["Customers",row=>row.customers??"Unavailable"],
        ["GPS Devices",row=>row.devices??"Unavailable"],
      ]}/>}
      {main?.data?.pagination&&<Paging pagination={main.data.pagination} change={setOffset}/>}
    </Panel>}
    {customer&&data&&<div className="grid items-start gap-4 lg:grid-cols-2">
      <DetailSection title="Customer Overview" values={[
        ["Customer Type",platformLabel(data.customer_type)],["Account Status",<StatusBadge domain="lifecycle" status={data.status}/>],
        ["Customer Slug",data.slug],["Created",platformDate(data.created_at)],["Contact Email",data.email],["Contact Phone",data.phone],
      ]}/>
      <Panel className="grid gap-3">
        <SectionHeading>Administrator Invitation</SectionHeading>
        {!customerInvite&&<StateNotice loading>Loading invitation status</StateNotice>}
        {customerInvite?.error&&<StateNotice error>{customerInvite.error}</StateNotice>}
        {customerInvite?.data&&<dl className="grid gap-2 text-sm">
          <div><dt className="text-muted">Invitation State</dt><dd>{platformLabel(customerInvite.data.invitation?.state??"unavailable")}</dd></div>
          <div><dt className="text-muted">Delivery</dt><dd>{platformLabel(customerInvite.data.invitation?.deliveryStatus??"unavailable")}</dd></div>
          <div><dt className="text-muted">Expires</dt><dd>{platformDate(customerInvite.data.invitation?.expiresAt)}</dd></div>
        </dl>}
        <Button className="w-fit" disabled={busy||!customerInvite?.data?.invitation?.canResend} onClick={()=>setResend(true)}>Resend Invitation</Button>
      </Panel>
      <Panel className="grid gap-3">
        <SectionHeading>Account Lifecycle</SectionHeading>
        <p className="text-sm text-muted">Changing access invalidates existing customer sessions. An administrative reason is required.</p>
        <Button className="w-fit" variant={data.status==="active"?"danger":"secondary"} disabled={busy} onClick={()=>{setLifecycleError("");setLifecycleDialog(true);}}>
          {data.status==="active"?"Suspend Customer":"Reactivate Customer"}
        </Button>
      </Panel>
      <Panel className="grid gap-3">
        <SectionHeading>Customer Operations</SectionHeading>
        <p className="text-sm text-muted">Work for this customer under your own reseller administrator identity. Every change is recorded.</p>
        <div className="flex flex-wrap gap-2">
          <Link className="ds-button" to={`/reseller/customers/${id}/alerts`}>Alerts & Geofences</Link>
          <Link className="ds-button" to={`/reseller/vehicles?tenantId=${encodeURIComponent(id)}`}>Customer Vehicles</Link>
        </div>
      </Panel>
      <ResellerCustomerUsers customerId={id} business={data.customer_type==="business"} active={data.status==="active"}
        busy={busy} operate={operate} version={version}/>
      <ResellerCustomerSubscriptions customerId={id} version={version} active={data.status==="active"}/>
      <VehicleImport client={resellerApi} base="/reseller/imports" customerId={String(id)} active={data.status==="active"} className="lg:col-span-2"/>
      {data.customer_type==="business"&&<ResellerCustomerFleet customerId={String(id)} active={data.status==="active"} className="lg:col-span-2"/>}
      <Audit rows={data.recent_activity??[]}/>
      {resend&&<ConfirmDialog title="Resend Invitation" description="Send a new initial administrator invitation."
        onClose={()=>setResend(false)} onConfirm={()=>{
          setResend(false);
          void operate(async()=>(await client.post(base+"/customers/"+id+"/invitations/reissue",{})).data,null,"Administrator invitation reissued.");
        }}/>}
      {lifecycleDialog&&<Modal labelId="reseller-lifecycle-title" busy={busy} descriptionId={lifecycleError?"reseller-lifecycle-error":undefined} onClose={()=>setLifecycleDialog(false)}>
        <form className="grid gap-4 p-5" onSubmit={async event=>{
          event.preventDefault();
          const input=event.currentTarget.elements.reason;
          const reason=input.value.trim();
          if(!reason){input.setCustomValidity("Enter an administrative reason.");input.reportValidity();return;}
          const status=data.status==="active"?"suspended":"active";
          setLifecycleError("");
          const saved=await operate(()=>client.patch(base+"/customers/"+id+"/status",{status,version:data.version,reason}),null,
            status==="active"?"Customer reactivated successfully.":"Customer suspended successfully.",setLifecycleError);
          if(saved)setLifecycleDialog(false);
        }}>
          <h2 id="reseller-lifecycle-title" className="font-semibold">{data.status==="active"?"Suspend Customer":"Reactivate Customer"}</h2>
          <p className="text-sm text-muted">This changes access for {data.name} and invalidates existing sessions.</p>
          <label className="ds-field">Administrative Reason
            <textarea autoFocus required disabled={busy} name="reason" maxLength={500} className={field} onInput={event=>event.currentTarget.setCustomValidity("")}/>
          </label>
          {lifecycleError&&<p id="reseller-lifecycle-error" role="alert" className="text-negative">{lifecycleError}</p>}
          <div className="flex flex-wrap justify-end gap-2"><Button disabled={busy} onClick={()=>setLifecycleDialog(false)}>Cancel</Button>
            <Button disabled={busy} aria-busy={busy || undefined} type="submit" variant={data.status==="active"?"danger":"primary"}>Confirm</Button></div>
        </form>
      </Modal>}
    </div>}
    {detailUrl&&data&&<>
      {platform&&<nav aria-label="Reseller Details Sections" className="flex flex-wrap gap-2">
        {sections.map(([key,title])=>{
          const target=new URLSearchParams(params);
          target.set("section",key);
          return <Link key={key} to={{search:target.toString()}} aria-current={section===key?"page":undefined}
            className="control aria-current:bg-selected aria-current:text-accent">{title}</Link>;
        })}
      </nav>}
      {platform&&<Panel id="overview"><SectionHeading>{data.reseller.display_name}</SectionHeading>
        <p>{platformLabel(data.reseller.status)} · {data.reseller.legal_name}</p></Panel>}
      {platform&&(section==="overview"||section==="customers")&&<Metrics data={data} platform />}
      {!platform&&!settings&&<Suspense fallback={<StateNotice loading>Loading dashboard…</StateNotice>}>
        <ResellerDashboard data={data}/>
      </Suspense>}
      {platform&&section==="customers"&&<div className="flex flex-wrap gap-3">
        <Link className={button} to={`/platform/customers?ownership=reseller&resellerId=${id}`}>View Customers</Link>
        <Link className={button} to={`/platform/devices?resellerId=${id}`}>View GPS Stock</Link>
      </div>}
      {platform&&section==="overview"&&<p className="text-sm">Customers suspended: {data.counts.suspended}. GPS stock ready and available: {data.inventory.ready_available}. Unverified GPS stock: {data.inventory.unverified}.</p>}
      {platform&&section==="overview"&&<Form key={data.reseller.updated_at} title="Organization" fields={orgFields.filter(([key])=>key!=="display_name")}
        initial={data.reseller} disabled={busy} submit={body=>operate(()=>client.patch(base,{...body,status:data.reseller.status}),null,"Reseller details updated successfully.")}>
        <p className="text-sm">{platformLabel(data.reseller.status)} · {data.reseller.slug}</p>
        <button type="button" disabled={busy} className={`${button} w-fit`} onClick={()=>operate(()=>client.patch(base,{...data.reseller,
          status:data.reseller.status==="active"?"suspended":"active"}),"Change reseller administrative access? Customer telemetry and access will continue.",data.reseller.status==="active"?"Reseller suspended successfully.":"Reseller reactivated successfully.")}>
          {data.reseller.status==="active"?"Suspend reseller":"Reactivate reseller"}</button>
      </Form>}
      {platform&&section==="administrators"&&<div className="space-y-3" id="administrators"><Form title="Invite Administrator" fields={adminFields} label="Create invitation" disabled={busy}
        submit={body=>operate(async()=>(await client.post(base+"/admins",body)).data,null,"Administrator invitation created.")} />
        <section className={panel}><h2 className="font-semibold">Administrators</h2>
          {data.adminCounts&&<p>{data.adminCounts.enabled} enabled, {data.adminCounts.disabled} disabled, {data.adminCounts.activated} activated</p>}<ul className="divide-y divide-line">
          {data.emailAvailability!=="ready"&&<li className="py-2 text-sm text-muted">Email {statusLabel(data.emailAvailability)}</li>}
          {data.admins.map(a=><li key={a.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
            <span className="min-w-0 grow break-words">{a.full_name} · {a.email} · {a.activated?"Activated":statusLabel(a.delivery_status)}</span>
            {!a.activated&&<button type="button" className={button} disabled={busy||!a.enabled} onClick={()=>operate(async()=>
              (await client.post(`${base}/admins/${a.id}/invitation`,{})).data,"Resend this invitation?","Administrator invitation reissued.")}>Resend</button>}
            <button type="button" className={button} disabled={busy} onClick={()=>operate(()=>client.patch(`${base}/admins/${a.id}`,{enabled:!a.enabled}),"Change administrator access?",a.enabled?"Administrator disabled.":"Administrator enabled.")}>{a.enabled?"Disable":"Enable"}</button>
          </li>)}</ul>{data.adminPagination&&<Paging pagination={data.adminPagination} change={setAdminOffset}/>}</section></div>}
        {platform&&section==="inventory"&&<section id="inventory" className={panel}><SectionHeading>GPS Inventory Assignment</SectionHeading>
          {inv?.error&&<StateNotice error>{inv.error}</StateNotice>}
          <ul className="divide-y divide-line">{inv?.data?.items.map(d=><li key={d.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
            <span className="grow">{d.device_name||d.unique_identifier||`Device ${d.id}`} · {platformLabel(d.lifecycle_status)}</span>
            {d.lifecycle_status==="available"&&<Button variant={d.reseller_id?"danger":"primary"} disabled={busy || (!d.reseller_id && !d.allocation_ready)} onClick={()=>operate(()=>
              client.put(`${base}/inventory/${d.id}`,{assign:d.reseller_id==null}),"Change reseller inventory assignment?",d.reseller_id?"Device returned to platform stock.":"Device assigned to reseller.")}>{d.reseller_id?"Return to Platform":"Assign to Reseller"}</Button>}
          </li>)}</ul>
          {inv?.data?.pagination&&<Paging pagination={inv.data.pagination} change={setStockOffset}/>}
        </section>}
      {((platform&&["branding","domains"].includes(section))||settings)&&<div id={platform?"branding":undefined}
        className={platform?"grid gap-4":"reseller-settings grid items-start gap-4 lg:grid-cols-2"}>
        {!platform&&<DetailSection title="Organization" values={[["Legal Name",data.reseller.legal_name],["Account Status",platformLabel(data.reseller.status)]]}/>}
        <Settings data={data} client={client} base={base} operate={operate} busy={busy} platform={platform} section={platform?section:undefined} />
      </div>}
      {!platform&&<ResellerActivity audit={data.audit??[]} auditPagination={data.auditPagination} version={version}/>}
      {platform&&section==="activity"&&<div id="activity" className="space-y-2"><Audit rows={data.audit} platform />
        {data.auditPagination&&<Paging pagination={data.auditPagination} change={setAuditOffset}/>}</div>}
    </>}
    {(customers||inventory)&&<Panel className="min-w-0 space-y-4">
      <form key={params.get("q")??""} onSubmit={event=>{
        event.preventDefault();filterBy("q",new FormData(event.currentTarget).get("q").trim());
      }}>
        <FilterBar>
          <label className="ds-field grow">Search {customers?"Customers":"Devices"}
            <input className={field} name="q" maxLength={100} defaultValue={params.get("q")??""}
              placeholder={customers?"Name or slug":"Device name or unique identifier"}/>
          </label>
          {customers?<><FilterSelect label="Customer Type" name="type" value={params.get("type")??""} options={["business","personal"]} onChange={filterBy}/>
            <FilterSelect label="Account Status" name="status" value={params.get("status")??""} options={["active","suspended","inactive"]} onChange={filterBy}/></>:
            <><FilterSelect label="Lifecycle" name="lifecycle" value={params.get("lifecycle")??""}
              options={["available","reserved","installed","faulty","retired"]} onChange={filterBy}/>
            <FilterSelect label="Allocation Readiness" name="readiness" value={params.get("readiness")??""}
              options={[["ready","Provisioned"],["unverified","Not Verified for Allocation"]]} onChange={filterBy}/></>}
          <Button type="submit">Search</Button>
          <Button type="button" onClick={()=>{setParams({});}}>Clear Filters</Button>
        </FilterBar>
      </form>
      {data&&<><DataTable label={customers?"Reseller Customers":"Reseller GPS Inventory"} rows={listed}
        empty={customers?"No customers match your filters.":"No GPS devices match your filters."} columns={customers?[
          ["Customer",row=><Link className="font-semibold text-accent" to={"/reseller/customers/"+row.id}>{row.name}</Link>],
          ["Customer Slug",row=>row.slug],["Customer Type",row=>platformLabel(row.customer_type)],
          ["Account Status",row=><StatusBadge domain="lifecycle" status={row.status}/>],
          ["Created",row=>platformDate(row.created_at)],
        ]:[
          ["GPS Device",row=><><strong>{row.device_name||row.unique_identifier||"GPS Device"}</strong>
            {row.device_name&&<small className="block text-muted">{row.unique_identifier}</small>}</>],
          ["Lifecycle",row=><StatusBadge domain="lifecycle" status={row.lifecycle_status}/>],
          ["Provisioning",row=>row.provisioning_status?<StatusBadge domain="provisioning" status={row.provisioning_status}/>:
            row.allocation_ready?"Provisioned":"Verification Unavailable"],
          ["Customer",row=>row.customer??"Unallocated"],
          ["Actions",row=><div className="grid min-w-44 gap-2">
            <Button className="w-fit" onClick={()=>{setHistoryDevice(row);setHistoryOffset(0);}}>History</Button>
            {row.lifecycle_status==="available"&&(row.allocation_ready?<DeviceAllocation device={row} busy={busy} operate={operate}/>:
              <small className="text-muted">{["pending","processing","retry"].includes(row.provisioning_status)?
                "Provider verification pending":"Platform provisioning required"}</small>)}
          </div>],
        ]}/>
        {data.pagination&&<Paging pagination={data.pagination} change={value=>filterBy("offset",value)}/>}</>}
    </Panel>}
    {inventory&&registering&&<GpsRegistration busy={busy} operate={operate} onClose={()=>setRegistering(false)}/>}
    {historyDevice&&<Modal labelId="reseller-device-history" onClose={()=>setHistoryDevice(null)} placement="end">
      <div className="grid gap-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div><h2 id="reseller-device-history" className="text-lg font-semibold">Device History</h2>
            <p className="break-all text-muted">{historyDevice.device_name||historyDevice.unique_identifier||"GPS Device"}</p>
            {historyDevice.device_name&&<p className="break-all text-sm text-muted">{historyDevice.unique_identifier}</p>}
          </div>
          <Button autoFocus onClick={()=>setHistoryDevice(null)}>Close</Button>
        </div>
        {!history&&<StateNotice loading>Loading device history</StateNotice>}
        {history?.error&&<StateNotice error onRetry={()=>setVersion(value=>value+1)}>{history.error}</StateNotice>}
        {history?.data&&<><SectionHeading>Customer Allocation History</SectionHeading><DataTable label="Customer Allocation History" rows={history.data.items}
          empty="No customer allocation history." columns={[
            ["Event",row=>auditActionLabel(row.action,"gps")],
            ["Recorded",row=>platformDate(row.created_at)],
          ]}/>
          {history.data.pagination&&<Paging pagination={history.data.pagination} change={setHistoryOffset}/>}</>}
        {!platform&&<DeviceDecommission client={resellerApi} url={`/reseller/inventory/${historyDevice.id}`} revision={version}
          onDone={text=>{setNotice(text);setVersion(value=>value+1);}}/>}
      </div>
    </Modal>}
    {confirmation}
  </main>;
  if(platform)return content;
  return <AppShell reseller title="Reseller Workspace" workspaceLabel="Reseller"
    workspace={session?.profile?.display_name || "Reseller Workspace"} entityName={customer ? data?.name : undefined} groups={resellerGroups}>
    {onboard?<CompanyOnboarding reseller />:content}
  </AppShell>;
}
