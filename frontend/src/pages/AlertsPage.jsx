import { ActionFeedback } from "../components/EnterpriseUi";
import { Button, PanelHeader, RefreshButton, StateNotice, StatusBadge } from "../components/WorkspaceUi";
import { formatTimestamp, statusPresentation } from "../components/design-system-format";
import { APPLICATION_TIME_LABEL, applicationDayBoundary } from "../services/application-time";
import CustomerPageHeader from "../components/CustomerPageHeader";
import GeofenceWorkspace from "../components/GeofenceWorkspace";
import { useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import TenantLayout from "../components/TenantLayout";
import { useAuth } from "../context/auth-context";
import { tenantApi } from "../services/api";
import { INCIDENT_TYPES, RESOLUTIONS, incidentState } from "../components/alert-incidents";
import DateInput from "../components/DateInput";
import { useConfirm } from "../components/use-confirm";
import OverspeedPrecedence from "../components/OverspeedPrecedence";

const labels = { entry:"Geofence entry", exit:"Geofence exit", overspeed:"Overspeed", offline:"Offline",
  online:"Reconnected", ignition_on:"Ignition on", ignition_off:"Ignition off", low_battery:"Low battery",
  power_disconnected:"Power disconnected" };
const severities = ["info","warning","critical"];
const control = "field-control";
const panel = "min-w-0 rounded-panel border border-line bg-panel p-4";
const blankRule = () => ({name:"",description:"",type:"entry",severity:"warning",enabled:true,inApp:true,email:false,threshold:10,cooldown:60,vehicleId:null,groupId:null});
const message = error => error.response?.data?.message || "Could not complete this request. Try again.";

function Field({title,children}) {
  return <label className="ds-field">{title}{children}</label>;
}
function Settings({data,reload,canWrite,tab,run,busy,client=tenantApi,base="/alerts"}) {
  const [draft,setDraft] = useState(null);
  const [ask,confirmation] = useConfirm();
  const [query,setQuery] = useState("");
  const [status,setStatus] = useState("");
  if(tab==="preferences") return <section className={panel}>
    <h2 className="font-semibold">Delivery Preferences</h2>
    {[["inApp","Receive in-app alerts"],["email","Receive email alerts"]].map(([key,label])=><label key={key} className="mt-3 flex gap-2">
      <input type="checkbox" disabled={busy} checked={data[key]} onChange={e=>{const value=e.target.checked;void run(async()=>{
        await tenantApi.put("/alerts/preferences",{inApp:data.inApp,email:data.email,[key]:value});
      },"Alert delivery preferences updated.",reload);}} /> {label}
    </label>)}
    {!data.smtpEnabled&&<p className="mt-2 text-sm text-muted">Email delivery is currently unavailable.</p>}
  </section>;
  const items=data.rules.filter(r=>r.name.toLowerCase().includes(query.toLowerCase())&&(!status||String(r.enabled)===status));
  const update=patch=>setDraft({...draft,...patch});
  const save=e=>{
    e.preventDefault();
    void run(async()=>{
      if(draft.id) await client.put(`${base}/${tab}/${draft.id}`,draft);
      else await client.post(`${base}/${tab}`,draft);
    },draft.id?"Alert rule updated.":"Alert rule created.",async()=>{setDraft(null);await reload();});
  };
  return <div className="grid gap-4">
    <section className={panel} aria-label={tab}>
      <div className="ds-field-row">
        <Field title="Search"><input className={control} value={query} onChange={e=>setQuery(e.target.value)} /></Field>
        <Field title="Status"><select className={control} value={status} onChange={e=>setStatus(e.target.value)}><option value="">All</option><option value="true">Active</option><option value="false">Disabled</option></select></Field>
        {canWrite&&<Button variant="primary" disabled={busy} onClick={()=>setDraft(blankRule())}>Add Rule</Button>}
      </div>
      {!items.length&&<StateNotice>{data.rules.length ? "No alert rules match these filters." : "No alert rules have been created."}</StateNotice>}
      <ul className="mt-4 divide-y divide-line">
        {items.map(row=><li key={row.id} className="flex flex-wrap items-center gap-2 py-2">
          <span className="grow"><strong>{row.name}</strong> <span className="text-sm text-muted"><StatusBadge domain="rule" status={row.enabled?"enabled":"disabled"} /> {labels[row.type]}</span></span>
          {canWrite&&<><button className="control" type="button" disabled={busy} onClick={()=>setDraft({...row,inApp:row.in_app,vehicleId:row.vehicle_id,groupId:row.group_id})}>Edit</button>
            <Button variant="danger" disabled={busy} onClick={async()=>{if(await ask({title:"Delete Alert Rule",confirmLabel:"Delete Rule",destructive:true,description:`Delete ${row.name}?`}))void run(
              ()=>client.delete(`${base}/${tab}/${row.id}`),"Alert rule deleted.",async()=>{setDraft(null);await reload();});}}>Delete</Button></>}
        </li>)}
      </ul>
    </section>
    {draft&&canWrite&&<form className={`${panel} grid gap-3`} onSubmit={save} aria-busy={busy || undefined}>
      <fieldset className="grid min-w-0 gap-3" disabled={busy}>
      <h2 className="font-semibold">{draft.id?"Edit":"Create"} rule</h2>
      <Field title="Name"><input className={control} required maxLength={100} value={draft.name} onChange={e=>update({name:e.target.value})} /></Field>
      <label className="flex gap-2"><input type="checkbox" checked={draft.enabled} onChange={e=>update({enabled:e.target.checked})} /> Enabled</label>
      <Field title="Description"><textarea className={control} maxLength={500} value={draft.description} onChange={e=>update({description:e.target.value})} /></Field>
      <Field title="Event type"><select className={control} value={draft.type} onChange={e=>update({type:e.target.value})}>{Object.entries(labels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></Field>
      <Field title="Severity"><select className={control} value={draft.severity} onChange={e=>update({severity:e.target.value})}>{severities.map(v=><option key={v} value={v}>{statusPresentation("alertSeverity",v).label}</option>)}</select></Field>
      <Field title="Vehicle scope"><select className={control} value={draft.vehicleId?`v:${draft.vehicleId}`:draft.groupId?`g:${draft.groupId}`:""} onChange={e=>{const [type,id]=e.target.value.split(":");update({vehicleId:type==="v"?id:null,groupId:type==="g"?id:null});}}><option value="">All vehicles</option>{data.vehicles.map(v=><option key={v.id} value={`v:${v.id}`}>{v.name}</option>)}{data.groups.map(g=><option key={g.id} value={`g:${g.id}`}>Group: {g.name}</option>)}</select></Field>
      {["offline","overspeed"].includes(draft.type)&&<Field title={draft.type==="offline"?"Minimum outage minutes":"Speed threshold (km/h)"}><input className={control} required min="1" max={draft.type==="offline"?10080:500} type="number" value={draft.threshold} onChange={e=>update({threshold:Number(e.target.value)})} /></Field>}
      <Field title="Cooldown in seconds"><input className={control} required min="0" max="86400" type="number" value={draft.cooldown} onChange={e=>update({cooldown:Number(e.target.value)})} /></Field>
      <label className="flex gap-2"><input type="checkbox" checked={draft.inApp} onChange={e=>update({inApp:e.target.checked})} /> Send in-app notifications</label>
      <label className="flex gap-2"><input type="checkbox" checked={draft.email} onChange={e=>update({email:e.target.checked})} /> Send email notifications to opted-in users</label>
      <div className="flex gap-2"><Button variant="primary" type="submit">Save</Button><button className="control" type="button" onClick={()=>setDraft(null)}>Cancel</button></div>
      </fieldset>
    </form>}
    {confirmation}
  </div>;
}

export function Timeline({notifications,vehicles,run,busy,vehicleId,client=tenantApi,base="/alerts",operator=false,vehiclePath}) {
  const [filters,setFilters] = useState({});
  const [cursor,setCursor] = useState(null);
  const [snapshot,setSnapshot] = useState(null);
  const [version,setVersion] = useState(0);
  const endpoint=notifications?"notifications":"history";
  const key=JSON.stringify([endpoint,cursor,filters,version]);
  const current=snapshot?.key===key ? snapshot : null;
  const result=current?.data;
  const refresh=()=>setVersion(v=>v+1);
  useEffect(()=>{
    const controller=new AbortController();
    client.get(`${base}/${endpoint}`,{params:{...filters,before:cursor,...(vehicleId && {vehicle:vehicleId})},signal:controller.signal})
      .then(r=>{if(!controller.signal.aborted)setSnapshot({key,data:r.data});})
      .catch(e=>{if(!controller.signal.aborted)setSnapshot({key,error:message(e)});});
    return ()=>controller.abort();
  },[base,client,cursor,endpoint,filters,key,vehicleId]);
  const filter=(key,value)=>{setCursor(null);setFilters({...filters,[key]:value||undefined});};
  const mark=(id,read)=>void run(async()=>{
    await tenantApi.patch(id?`/alerts/notifications/${id}`:"/alerts/notifications/read-all",{read});
    window.dispatchEvent(new Event("alerts:read"));
    setVersion(v=>v+1);
  },!id ? "All notifications marked as read." : read ? "Notification marked as read." : "Notification marked as unread.");
  return <section className={panel}>
    <div className="mb-3"><PanelHeader title={notifications?"Notification History":"Alert History"}>
      <RefreshButton busy={!current} onRefresh={refresh} />
    </PanelHeader></div>
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {Object.entries({type:Object.entries(labels),severity:severities.map(v=>[v,statusPresentation("alertSeverity",v).label]),...(!vehicleId && {vehicle:vehicles.map(v=>[v.id,v.name])}),...(notifications?{unread:[["true","Unread"],["false","Read"]]}:{})}).map(([key,options])=><Field key={key} title={{type:"Alert Type",severity:"Severity",vehicle:"Vehicle",unread:"Read Status"}[key]}><select className={control} onChange={e=>filter(key,e.target.value)}><option value="">All</option>{options.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></Field>)}
      <Field title={`From date (${APPLICATION_TIME_LABEL})`}><DateInput className={control} data-range-name="from" rangeRole="start" rangePartner="until" onChange={e=>filter("from",applicationDayBoundary(e.target.value)??"")} /></Field>
      <Field title={`Through date (${APPLICATION_TIME_LABEL})`}><DateInput className={control} data-range-name="until" rangeRole="end" rangePartner="from" onChange={e=>filter("until",applicationDayBoundary(e.target.value,1)??"")} /></Field>
    </div>
    {notifications&&<button className="control mt-3" disabled={busy} onClick={()=>mark(null,true)}>Mark All as Read</button>}
    {current?.error?<StateNotice error onRetry={refresh}>{current.error}</StateNotice>:!result?<StateNotice loading>Loading records</StateNotice>:!result.items.length?<StateNotice>{notifications?"No matching notifications.":"No matching alerts."}</StateNotice>:
      <ul className="mt-3 divide-y divide-line">
        {result.items.map(row=><li key={row.id} className="flex flex-wrap items-center gap-2 py-3">
          <div className="min-w-0 grow">{operator?<p className="break-words font-medium">{row.message}</p>:
            <Link className="break-words font-medium text-accent" to={`/alerts/events/${row.event_id}`}>{row.message}</Link>}
            <p className="text-sm text-muted">{row.vehicle_id&&(!operator||vehiclePath)?<Link className="text-accent hover:underline" to={operator?vehiclePath(row.vehicle_id):`/vehicles?vehicle=${encodeURIComponent(row.vehicle_id)}`}>{row.vehicle_name}</Link>:row.vehicle_name} · {formatTimestamp(row.occurred_at)}</p></div>
          <StatusBadge domain="alertSeverity" status={row.severity} />
          {notifications&&<Button disabled={busy} onClick={()=>mark(row.id,!row.read_at)}>{row.read_at?"Mark Unread":"Mark Read"}</Button>}
        </li>)}
      </ul>}
    {(cursor||result?.next)&&<div className="flex gap-2"><button className="control" disabled={!cursor} onClick={()=>{setCursor(null);}}>Newest</button><button className="control" disabled={!result?.next} onClick={()=>{setCursor(result.next);}}>Older</button></div>}
  </section>;
}

// FLT-13/26/28: current conditions, separate from the recorded alert history.
function Incidents({vehicles,run,busy,canWrite,client=tenantApi,base="/alerts"}) {
  const [state,setState]=useState("open");
  const [vehicle,setVehicle]=useState("");
  const [cursor,setCursor]=useState(null);
  const [version,setVersion]=useState(0);
  const [snapshot,setSnapshot]=useState(null);
  const [history,setHistory]=useState(null);
  const key=JSON.stringify([state,vehicle,cursor,version]);
  const current=snapshot?.key===key ? snapshot : null;
  const result=current?.data;
  const refresh=()=>{setHistory(null);setVersion(v=>v+1);};
  useEffect(()=>{
    const controller=new AbortController();
    client.get(`${base}/incidents`,{params:{state,vehicle:vehicle||undefined,before:cursor||undefined},signal:controller.signal})
      .then(r=>{if(!controller.signal.aborted)setSnapshot({key,data:r.data});})
      .catch(e=>{if(!controller.signal.aborted)setSnapshot({key,error:message(e)});});
    return ()=>controller.abort();
  },[base,client,key,state,vehicle,cursor]);
  const acknowledge=row=>void run(async()=>{
    try { await client.post(`${base}/incidents/${row.id}/acknowledge`,{revision:row.revision}); }
    finally { refresh(); }
  },"Incident acknowledged. It stays open until telemetry clears the condition.");
  const showHistory=row=>{
    if(history?.id===row.id) return setHistory(null);
    setHistory({id:row.id});
    client.get(`${base}/incidents/${row.id}/history`)
      .then(r=>setHistory(value=>value?.id===row.id?{id:row.id,rows:r.data.rows}:value))
      .catch(e=>setHistory(value=>value?.id===row.id?{id:row.id,error:message(e)}:value));
  };
  return <section className={panel} aria-label="Incidents">
    <div className="mb-3"><PanelHeader title={state==="open"?"Open Incidents":"Resolved Incidents"}>
      <RefreshButton busy={!current} onRefresh={refresh} />
    </PanelHeader></div>
    <p className="mb-3 text-sm text-muted">An incident is a current condition confirmed by fresh telemetry on the vehicle's current GPS installation. Acknowledging records awareness and does not close it; later telemetry clears it. Recorded alerts remain in Alert History.</p>
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      <Field title="Incident State"><select className={control} value={state} onChange={e=>{setCursor(null);setHistory(null);setState(e.target.value);}}>
        <option value="open">Open</option><option value="resolved">Resolved</option></select></Field>
      <Field title="Vehicle"><select className={control} value={vehicle} onChange={e=>{setCursor(null);setHistory(null);setVehicle(e.target.value);}}>
        <option value="">All</option>{vehicles.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>
    </div>
    {result?.limited&&<StateNotice>Only the first 200 open incidents are shown. Filter by vehicle to review the rest.</StateNotice>}
    {current?.error?<StateNotice error onRetry={refresh}>{current.error}</StateNotice>:!result?<StateNotice loading>Loading incidents</StateNotice>:
      !result.items.length?<StateNotice>{state==="open"?"No open incidents.":"No resolved incidents."}</StateNotice>:
      <ul className="mt-3 divide-y divide-line">
        {result.items.map(row=><li key={row.id} className="grid gap-2 py-3" data-incident-condition={row.condition??"resolved"}>
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-0 grow">
              <p className="break-words font-medium">{INCIDENT_TYPES[row.type]} · {row.vehicleName}</p>
              <p className="break-words text-sm">{row.detail}</p>
              <p className={`break-words text-sm ${row.condition==="uncertain"?"text-caution":"text-muted"}`}>{incidentState(row)}</p>
              <p className="break-words text-sm text-muted">{row.ruleName??"Deleted rule"} · Opened {formatTimestamp(row.openedAt)}
                {row.status!=="resolved"&&` · Latest evidence ${formatTimestamp(row.evidenceAt)}`}
                {row.acknowledgedAt&&` · Acknowledged by ${row.acknowledgedBy??"a former user"} ${formatTimestamp(row.acknowledgedAt)}`}
                {row.resolvedAt&&` · Resolved ${formatTimestamp(row.resolvedAt)}`}</p>
            </div>
            <StatusBadge domain="alertSeverity" status={row.severity} />
          </div>
          <div className="flex flex-wrap gap-2">
            {canWrite&&row.status==="active"&&<Button disabled={busy} onClick={()=>acknowledge(row)}>Acknowledge</Button>}
            <Button aria-expanded={history?.id===row.id} onClick={()=>showHistory(row)}>Incident History</Button>
            {/* AUTODEV-02: customer workspaces open the route when the incident opened (operator views use their own vehicle paths). */}
            {base==="/alerts"&&row.vehicleId&&row.openedAt&&<Link className="control"
              to={`/vehicles?${new URLSearchParams({vehicle:row.vehicleId,section:"playback",at:row.openedAt})}`}>View Route When Opened</Link>}
          </div>
          {history?.id===row.id&&<div aria-label="Incident history" role="region">
            {history.error?<StateNotice error>{history.error}</StateNotice>:!history.rows?<StateNotice loading>Loading incident history</StateNotice>:
              <ol className="grid gap-1 text-sm">{history.rows.map(entry=><li key={entry.id}>
                {{opened:"Opened",acknowledged:"Acknowledged",resolved:"Resolved"}[entry.action]} · {entry.actor??"Alert monitoring"} · {formatTimestamp(entry.recordedAt)}
                {entry.evidenceAt&&` · evidence ${formatTimestamp(entry.evidenceAt)}`}{entry.resolution&&` · ${RESOLUTIONS[entry.resolution]}`}
              </li>)}</ol>}
          </div>}
        </li>)}
      </ul>}
    {state==="resolved"&&(cursor||result?.next)&&<div className="flex gap-2"><button className="control" disabled={!cursor} onClick={()=>setCursor(null)}>Newest</button><button className="control" disabled={!result?.next} onClick={()=>setCursor(result.next)}>Older</button></div>}
  </section>;
}

function AlertDetail({eventId}) {  const [event,setEvent]=useState(null);
  const [result,setResult]=useState(null);
  const [revision,setRevision]=useState(0);
  const current=result?.revision===revision ? result : null;
  const refresh=()=>setRevision(value=>value+1);
  useEffect(()=>{
    const controller=new AbortController();
    tenantApi.get(`/alerts/history/${encodeURIComponent(eventId)}`,{signal:controller.signal})
      .then(r=>{if(!controller.signal.aborted){setEvent(r.data);setResult({revision});}})
      .catch(e=>{if(!controller.signal.aborted)setResult({revision,error:message(e)});});
    return ()=>controller.abort();
  },[eventId,revision]);
  return <TenantLayout title="Alert details"><main className="mx-auto grid max-w-4xl gap-4 p-4 sm:p-6">
    <CustomerPageHeader title="Alert Details" description="Review the recorded alert and its associated vehicle."><RefreshButton busy={!current} onRefresh={refresh} /><Link className="control" to="/alerts">Alert History</Link></CustomerPageHeader>
    {current?.error?<StateNotice error onRetry={refresh}>{current.error}</StateNotice>:null}
    {event?<article className={panel}>
      <h2 className="font-semibold">{event.message}</h2>
      <p className="text-muted">{event.vehicle_id?<Link className="text-accent hover:underline" to={`/vehicles?vehicle=${encodeURIComponent(event.vehicle_id)}`}>{event.vehicle_name}</Link>:event.vehicle_name} · <StatusBadge domain="alertSeverity" status={event.severity} /> · <time dateTime={event.occurred_at}>{formatTimestamp(event.occurred_at)}</time></p>
      {event.vehicle_id&&<div className="flex flex-wrap gap-2">
        <Link to={`/vehicles?vehicle=${encodeURIComponent(event.vehicle_id)}`} className="control w-fit">Open Vehicle Workspace</Link>
        {/* AUTODEV-02: the route around the alert, on its PKT day, with the covering trip opened when one exists. */}
        <Link to={`/vehicles?${new URLSearchParams({vehicle:String(event.vehicle_id),section:"playback",at:event.occurred_at})}`} className="control w-fit">View Route at Alert Time</Link>
      </div>}
    </article>:!current&&<StateNotice loading>Loading alert details</StateNotice>}
  </main></TenantLayout>;
}

export default function AlertsPage({notifications=false}) {
  const {eventId}=useParams();
  const {session}=useAuth();
  const accountKey=JSON.stringify([session?.profile?.tenantId,session?.profile?.id,session?.profile?.email]);
  return eventId ? <AlertDetail key={`${accountKey}:${eventId}`} eventId={eventId} />
    : <AlertWorkspace key={accountKey} notifications={notifications} />;
}

// PO Decision 4: a Reseller uses the same workspace for an assigned customer through its own API scope.
// Personal delivery preferences and incident acknowledgement stay with the customer's own users.
export function CustomerAlertWorkspace({client,base,customerName,vehiclePath}) {
  return <AlertWorkspace operator client={client} base={base} customerName={customerName} vehiclePath={vehiclePath} />;
}

function AlertWorkspace({notifications,operator=false,client=tenantApi,base="/alerts",customerName,vehiclePath}) {
  const {session}=useAuth();
  // AUTODEV-03: workspace search opens /alerts?tab=geofences&geofence=ID on that geofence.
  const [params]=useSearchParams();
  const [tab,setTab]=useState(()=>["history","incidents","rules","geofences",...(operator?[]:["preferences"])].includes(params.get("tab"))?params.get("tab"):"history");
  const requestedGeofence=/^[1-9]\d*$/.test(params.get("geofence")??"")?params.get("geofence"):undefined;
  const [data,setData]=useState(null);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [noticeTone,setNoticeTone]=useState("success");
  const [settingsRevision,setSettingsRevision]=useState(0);
  const [settingsFailure,setSettingsFailure]=useState(null);
  const settingsError=settingsFailure?.revision===settingsRevision ? settingsFailure.error : "";
  const accountKey=JSON.stringify([session?.profile?.tenantId,session?.profile?.id,session?.profile?.email]);
  useEffect(()=>{
    const controller=new AbortController();
    client.get(`${base}/settings`,{signal:controller.signal}).then(r=>{if(!controller.signal.aborted)setData(r.data);})
      .catch(e=>{if(!controller.signal.aborted)setSettingsFailure({revision:settingsRevision,error:message(e)});});
    return ()=>controller.abort();
  },[base,client,settingsRevision]);
  const reload=async()=>setData((await client.get(`${base}/settings`)).data);
  const mutation=useRef(false);
  const [busy,setBusy]=useState(false);
  const run=async (work, success = "", afterCommit)=>{
    if(mutation.current) return false;
    mutation.current=true;
    setBusy(true);setError("");setNotice("");
    try {
      await work();
      if (afterCommit) {
        try { await afterCommit(); }
        catch {
          setNotice(success
            ? `${success} The latest settings could not be loaded.`
            : "The change was saved. The latest settings could not be loaded.");
          setNoticeTone("warning");
          return true;
        }
      }
      if (success) {
        setNotice(success);
        setNoticeTone("success");
      }
      return true;
    }
    catch(e){setError(message(e));return false;}
    finally{mutation.current=false;setBusy(false);}
  };
  const title=notifications?"Notifications":"Alerts & Geofences";
  const canWrite=operator||["tenant_admin","manager"].includes(session?.profile?.role);
  const tabs=[["history","Alert History"],["incidents","Incidents"],["rules","Rules"],["geofences","Geofences"],
    ...(operator?[]:[["preferences","Preferences"]])];
  const scope={client,base};
  const content=<main className="mx-auto grid max-w-screen-2xl gap-4 p-4 sm:p-6">
    {operator?<header className="grid gap-1"><h1 className="text-2xl font-semibold">{title}</h1>
      <p className="text-muted">{customerName?`${customerName}: `:""}changes you make are recorded under your reseller administrator identity.</p></header>
      :<CustomerPageHeader title={title} description={notifications ? "Review fleet notifications and manage unread items." : "Review open incidents, alert history, rules, geofences, and delivery preferences."} />}
    {!notifications&&<nav aria-label="Alert settings" className="flex flex-wrap gap-2">
      {tabs.map(([value,label])=><button key={value} className="control" aria-pressed={tab===value} onClick={()=>{setError("");setNotice("");setTab(value);}}>{label}</button>)}
    </nav>}
    {error&&<StateNotice error>{error}</StateNotice>}
    <ActionFeedback messages={notice?[{id:"alert-mutation",tone:noticeTone,text:notice}]:[]} onDismiss={()=>setNotice("")}/>
    {settingsError ? <StateNotice error onRetry={()=>setSettingsRevision(value=>value+1)}>{settingsError}</StateNotice>
      : !data && <StateNotice loading>Loading alert settings</StateNotice>}
    {data&&(notifications||tab==="history"
      ? <Timeline key={`${accountKey}:${notifications}`} notifications={notifications} vehicles={data.vehicles} run={run} busy={busy}
        {...scope} operator={operator} vehiclePath={vehiclePath} />
      : tab==="incidents"
        ? <Incidents key={`${accountKey}:incidents`} vehicles={data.vehicles} run={run} busy={busy} {...scope}
          canWrite={!operator&&canWrite} />
      : tab==="geofences"
        ? <GeofenceWorkspace key={`${accountKey}:geofences`} data={data} run={run} reload={reload} {...scope} canWrite={canWrite} initialSelectedId={requestedGeofence} />
        : <><Settings key={`${accountKey}:${tab}`} data={data} tab={tab} run={run} reload={reload} busy={busy} {...scope} canWrite={canWrite} />
          {tab==="rules"&&<OverspeedPrecedence key={`${accountKey}:precedence`} {...scope} revision={data} />}</>)}
  </main>;
  return operator ? content : <TenantLayout title={title}>{content}</TenantLayout>;
}
