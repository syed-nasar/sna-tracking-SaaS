import { useEffect, useRef, useState } from "react";
import { tenantApi } from "../services/api";
import { Button, StateNotice } from "../components/WorkspaceUi";
import { formatTimestamp } from "../components/design-system-format";

const message = error => error.response?.data?.message || "The GPS operation could not be completed.";
const reasons = {
  removed:"Tracker removed", replaced:"Hardware replaced", transferred:"Tracker transferred",
  identifier_corrected:"Identifier corrected", vehicle_archived:"Vehicle archived",
};

export function VehicleCapacity() {
  const [value,setValue] = useState(null);
  useEffect(() => {
    const controller=new AbortController();
    tenantApi.get("/vehicles/tracking-capacity",{signal:controller.signal})
      .then(({data})=>{if(!controller.signal.aborted && Number.isInteger(data.utilized)) setValue(data);})
      .catch(()=>{});
    return ()=>controller.abort();
  },[]);
  if (!value) return null;
  return <dl aria-label="Vehicle capacity" className="grid gap-3 rounded-panel border border-line bg-panel p-4 text-sm sm:grid-cols-3">
    <div><dt className="text-muted">Authorized vehicles</dt><dd>{value.authorized ?? "No configured limit"}</dd></div>
    <div><dt className="text-muted">Used vehicle slots</dt><dd>{value.utilized}</dd></div>
    <div><dt className="text-muted">Available vehicle slots</dt><dd>{value.available ?? "No configured limit"}</dd></div>
  </dl>;
}

export function InstallationHistory({vehicleId}) {
  const [state,setState]=useState(null);
  useEffect(()=>{
    const controller=new AbortController();
    tenantApi.get(`/vehicles/${vehicleId}/installation-history`,{signal:controller.signal})
      .then(({data})=>{if(!controller.signal.aborted)setState(data.installations);})
      .catch(error=>{if(!controller.signal.aborted)setState({error:message(error)});});
    return ()=>controller.abort();
  },[vehicleId]);
  return <section className="grid gap-3 rounded-panel border border-line bg-panel p-4" aria-label="Installation history">
    <h2 className="text-lg font-semibold">Installation History</h2>
    {!state ? <StateNotice loading>Loading installation history</StateNotice> :
      state.error ? <StateNotice error>{state.error}</StateNotice> :
      state.length===0 ? <p>No trusted installation intervals are available.</p> :
      <ul className="grid gap-2">{state.map(entry=><li key={entry.installedAt} className="rounded-lg border border-line p-3">
        <dl className="grid gap-2 break-words text-sm sm:grid-cols-4">
          <div><dt className="text-muted">Identifier</dt><dd>{entry.identifier || "Unavailable"}</dd></div>
          <div><dt className="text-muted">Installed at</dt><dd>{formatTimestamp(entry.installedAt)}</dd></div>
          <div><dt className="text-muted">Ended at</dt><dd>{entry.endedAt ? formatTimestamp(entry.endedAt) : "Current"}</dd></div>
          <div><dt className="text-muted">Status</dt><dd>{reasons[entry.reason] ?? (entry.status==="current"?"Installed":"Completed")}</dd></div>
        </dl>
      </li>)}</ul>}
  </section>;
}

export default function WorkspaceGps({vehicle,actions,canManage,onSaved}) {
  const [devices,setDevices]=useState(null);
  const [mode,setMode]=useState(null);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const pending=useRef(false);
  const {id,traccarDeviceId}=vehicle;

  useEffect(()=>{
    const controller=new AbortController();
    let fetching=false;
    async function refresh() {
      if(fetching || controller.signal.aborted)return;
      fetching=true;
      try {
        const {data}=await tenantApi.get("/vehicles/devices",{signal:controller.signal});
        if(controller.signal.aborted)return;
        setDevices(data);
        const current=data.find(device=>String(device.vehicleId)===String(id));
        if(current && String(current.traccarDeviceId)!==String(traccarDeviceId)) void onSaved(controller.signal);
      } catch {
        if(!controller.signal.aborted)setError("Could not load GPS devices. Retrying automatically.");
      } finally {fetching=false;}
    }
    void refresh();
    const timer=setInterval(()=>{if(document.visibilityState==="visible")void refresh();},5000);
    return ()=>{controller.abort();clearInterval(timer);};
  },[id,traccarDeviceId,onSaved]);

  async function mutate(path,body) {
    if(pending.current)return;
    pending.current=true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await tenantApi.post(path,body);
      setMode(null);
      setNotice("Request queued. The GPS status updates automatically.");
    } catch(error) {setError(message(error));}
    finally {pending.current=false;setBusy(false);}
  }

  function submit(event) {
    event.preventDefault();
    void mutate(mode==="correct" ? `/vehicles/${id}/gps-identifier` : "/vehicles/devices/register",
      Object.fromEntries(new FormData(event.currentTarget)));
  }

  const attached=devices?.find(device=>String(device.vehicleId)===String(id));
  const registrations=devices?.filter(device=>device.customerManaged && device.lifecycleStatus==="reserved").slice(0,50);

  return <section className="grid gap-4 rounded-panel border border-line bg-panel p-4" aria-label="GPS device details">
    {attached ? <dl className="grid gap-3 break-words text-sm sm:grid-cols-3">
      <div><dt className="text-muted">Device name</dt><dd>{attached.deviceName || "Unavailable"}</dd></div>
      <div><dt className="text-muted">Device identifier</dt><dd>{attached.uniqueId || "Unavailable"}</dd></div>
      <div><dt className="text-muted">Installed at</dt><dd>{formatTimestamp(vehicle.gpsInstalledAt)}</dd></div>
    </dl> : <p>{devices ? "No GPS device is installed." : "Loading GPS device details…"}</p>}
    {actions}
    {canManage && <div className="flex flex-wrap gap-2">
      <Button onClick={()=>setMode("register")}>Register GPS Device</Button>
      {attached && <Button onClick={()=>setMode("correct")}>Correct Device Identifier</Button>}
    </div>}
    {mode && <form onSubmit={submit} className="grid gap-3 rounded-lg border border-line p-3">
      <h2 className="font-semibold">{mode==="correct"?"Correct GPS Identifier":"Register GPS Device"}</h2>
      {mode==="correct" && <p className="text-sm text-muted">Use this for an identifier error on the same hardware. To swap physical trackers, use the installation controls.</p>}
      <label>Device identifier<input className="field-control" name="uniqueId" maxLength={100} required autoComplete="off" /></label>
      <label>Device name<input className="field-control" name="name" maxLength={150} required defaultValue={mode==="correct"?attached?.deviceName??"":""} /></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>Manufacturer<input className="field-control" name="manufacturer" maxLength={100} /></label>
        <label>Model<input className="field-control" name="model" maxLength={100} /></label>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={busy}>Submit</Button>
        <Button type="button" disabled={busy} onClick={()=>setMode(null)}>Cancel</Button>
      </div>
    </form>}
    {error && <p role="alert" className="text-negative">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {!!registrations?.length && <ul aria-label="Registered GPS devices" className="divide-y divide-line">
      {registrations.map(device=><li key={device.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
        <span className="break-all">{device.deviceName} · {device.uniqueId}</span>
        <span className="text-muted">{device.provisioningStatus==="provisioned"?"Ready to install":device.provisioningStatus}</span>
        {canManage && device.provisioningStatus==="failed" &&
          <Button disabled={busy} onClick={()=>void mutate(`/vehicles/devices/${device.id}/retry`)}>Retry</Button>}
      </li>)}
    </ul>}
  </section>;
}
