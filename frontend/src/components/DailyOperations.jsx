import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Button, StateNotice, StatusBadge } from "./WorkspaceUi";
import { Panel, SectionHeading } from "./EnterpriseUi";
import { formatElapsedMinutes, formatTimestamp } from "./design-system-format";
import { APPLICATION_TIME_LABEL, APPLICATION_TIME_ZONE, applicationDay, applicationDayBoundary } from "../services/application-time";
import { tenantApi } from "../services/api";
import { UtilizationHeadline } from "./OperationalUtilization";

const distance = new Intl.NumberFormat(undefined,{maximumFractionDigits:1});
const reportVehicleLimit = 10;

function TripSnapshot({ day, vehicles, ready }) {
  const [snapshot,setSnapshot] = useState(null);
  const pending = useRef(null);
  const eligible = vehicles.filter(vehicle=>vehicle.traccarDeviceId && vehicle.gpsInstalledAt);
  const to = applicationDayBoundary(day,1);

  useEffect(()=>()=>pending.current?.abort(),[]);

  async function load() {
    if (pending.current || !ready || !eligible.length || eligible.length>reportVehicleLimit) return;
    const controller = new AbortController();
    pending.current = controller;
    setSnapshot({loading:true});
    try {
      const params = new URLSearchParams({
        from:applicationDayBoundary(day),to,timezone:APPLICATION_TIME_ZONE,limit:"1",
      });
      for (const vehicle of eligible) params.append("vehicleId",String(vehicle.id));
      const {data} = await tenantApi.get("/reports/trips",{params,signal:controller.signal,timeout:45000});
      if (controller.signal.aborted) return;
      setSnapshot({data,utilizationLoading:true});
      // Today's in-progress operational utilization for the same vehicles, loaded only on request.
      params.delete("limit");
      let utilization;
      try {
        utilization=(await tenantApi.get("/reports/utilization",{params,signal:controller.signal,timeout:45000})).data;
      } catch {
        utilization={error:true};
      }
      if (!controller.signal.aborted) setSnapshot({data,utilization});
    } catch {
      if (!controller.signal.aborted) setSnapshot({error:true});
    } finally {
      if (pending.current===controller) pending.current = null;
    }
  }

  const result = snapshot?.data;
  const totals = result?.totals;
  const reportable = result?.vehicles?.filter(vehicle=>vehicle.historyAvailable).length;
  return <section aria-label="Daily trip snapshot" className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">Verified Trip Snapshot</h3>
      <Link className="text-sm text-accent" to="/reports">Open Reports</Link>
    </div>
    {!ready ? <p className="text-sm text-muted">Vehicle data is required to load trip totals.</p> :
      !eligible.length ? <p className="text-sm text-muted">No current vehicle has a recorded tracking installation.</p> :
      eligible.length>reportVehicleLimit ? <p className="text-sm text-muted">Select up to {reportVehicleLimit} vehicles in Reports to review trip totals.</p> :
      <>
        {!result && <Button disabled={snapshot?.loading} onClick={()=>void load()}>
          {snapshot?.error ? "Retry trip snapshot" : snapshot?.loading ? "Loading trips…" : "Load trip snapshot"}
        </Button>}
        {snapshot?.loading && <StateNotice loading>Loading verified trip data</StateNotice>}
        {snapshot?.error && <StateNotice error>Trip telemetry is temporarily unavailable.</StateNotice>}
        {result && !reportable && <StateNotice>No verified installation history was available.</StateNotice>}
        {!!reportable && <dl className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
          <div><dt className="text-sm text-muted">Verified trips</dt><dd className="font-semibold">{totals.trips}</dd></div>
          <div><dt className="text-sm text-muted">GPS-derived distance</dt><dd className="font-semibold">{totals.distance==null ? "Unavailable" : `${distance.format(totals.distance)} km`}</dd></div>
          <div><dt className="text-sm text-muted">Average trip duration</dt><dd className="font-semibold">{totals.averageDuration==null ? "Unavailable" : totals.averageDuration<60 ? "<1 min" : formatElapsedMinutes(Math.round(totals.averageDuration/60))}</dd></div>
        </dl>}
        {!!reportable && <p className="text-sm text-muted">
          Reported for {reportable} of {vehicles.length} current vehicles. Only intervals verified by Reports are counted.
          {(totals.partialDistance || result.omitted>0) && " Some trips or distances could not be verified."}
        </p>}
        {snapshot?.utilizationLoading && <StateNotice loading>Loading operational utilization</StateNotice>}
        {snapshot?.utilization?.error && <StateNotice error>Operational utilization is temporarily unavailable.</StateNotice>}
        {snapshot?.utilization?.fleet && <div className="border-t border-line pt-3">
          <UtilizationHeadline compact summary={snapshot.utilization.fleet} threshold={snapshot.utilization.thresholdPercent}
            scope={snapshot.utilization.scope} />
        </div>}
      </>}
  </section>;
}

export default function DailyOperations({vehicles,vehicleListReady,personal}) {
  const [day] = useState(()=>applicationDay());
  const [alerts,setAlerts] = useState(null);
  useEffect(()=>{
    const controller = new AbortController();
    tenantApi.get("/alerts/daily-summary",{params:{day},signal:controller.signal})
      .then(({data})=>{if(!controller.signal.aborted)setAlerts(data.day===day && Array.isArray(data.items) ? data : {error:true});})
      .catch(()=>{if(!controller.signal.aborted)setAlerts({error:true});});
    return ()=>controller.abort();
  },[day]);

  return <Panel className="min-w-0 space-y-4" aria-label="Daily operations">
    <div>
      <SectionHeading>{personal ? "Daily Activity" : "Daily Fleet Activity"}</SectionHeading>
      <p className="text-sm text-muted"><time dateTime={day}>{new Date(day+"T00:00:00Z").toLocaleDateString("en-GB",{timeZone:"UTC",day:"numeric",month:"short",year:"numeric"})}</time> · {APPLICATION_TIME_LABEL}</p>
    </div>
    <div className="grid gap-5 lg:grid-cols-2">
      <TripSnapshot day={day} vehicles={vehicles} ready={vehicleListReady} />
      <section aria-label="Daily alert activity" className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">Recorded Alerts{typeof alerts?.total==="number" ? ` (${alerts.total})` : ""}</h3>
          <Link className="text-sm text-accent" to="/alerts">Open Alerts</Link>
        </div>
        {/* AUTODEV-02: the day's recorded alerts by severity (all of them, not only the five listed). */}
        {alerts?.bySeverity?.length>0 && <ul className="flex flex-wrap gap-2" aria-label="Recorded alerts by severity">
          {alerts.bySeverity.map(entry=><li key={entry.severity} className="flex items-center gap-1 text-sm">
            <StatusBadge domain="alertSeverity" status={entry.severity} /><span>{entry.count}</span>
          </li>)}
        </ul>}
        {!alerts ? <StateNotice loading>Loading alert activity</StateNotice> : alerts.error ?
          <StateNotice error>Alert activity is temporarily unavailable.</StateNotice> : alerts.items.length===0 ?
          <p className="text-sm text-muted">No alerts were recorded for this day.</p> :
          <ul className="divide-y divide-line">
            {alerts.items.map(event=><li key={event.id} className="flex flex-wrap items-start justify-between gap-2 py-2">
              <div className="min-w-0">
                <Link className="break-words text-sm font-medium text-accent" to={`/alerts/events/${event.id}`}>{event.message}</Link>
                <p className="break-words text-sm text-muted">{event.vehicle_id?<Link className="text-accent hover:underline" to={`/vehicles?vehicle=${encodeURIComponent(event.vehicle_id)}`}>{event.vehicle_name}</Link>:event.vehicle_name} · {formatTimestamp(event.occurred_at)}</p>
              </div>
              <StatusBadge domain="alertSeverity" status={event.severity} />
            </li>)}
          </ul>}
      </section>
    </div>
  </Panel>;
}
