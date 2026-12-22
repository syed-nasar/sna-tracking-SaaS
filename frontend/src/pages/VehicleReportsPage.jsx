import { Link } from "react-router-dom";
import { Pagination } from "../components/EnterpriseUi";
import CustomerPageHeader from "../components/CustomerPageHeader";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CircleMarker, Marker, Polyline, Tooltip } from "react-leaflet";
import { divIcon } from "leaflet";
import { useMapIcons, vehicleIconKey, vehicleIconSvg } from "../components/vehicle-icons";
import { LocateFixed, Pause, Play, RotateCcw } from "lucide-react";
import TenantLayout from "../components/TenantLayout";
import HistorySummaryPanel from "../components/HistorySummaryPanel";
import { Button, MetricCard, RefreshButton, StateNotice } from "../components/WorkspaceUi";
import RouteArrows from "../components/RouteArrows";
import { interpolatedPoint, travelHeading } from "../components/map-motion";
import { UtilizationReport } from "../components/OperationalUtilization";
import EnterpriseMap from "../components/EnterpriseMap";
import { formatCount, formatTimestamp } from "../components/design-system-format";
import { APPLICATION_TIME_ZONE as timezone, applicationDay, applicationDayBoundary, shiftCalendarDay } from "../services/application-time";
import { useAuth } from "../context/auth-context";
import { tenantApi } from "../services/api";
import { reportFeedback } from "../services/report-feedback";
import { detectStops, knownGapAt, normalizeRecordedSamples, PLAYBACK_SPEEDS, recordedHeading, recordedPointAt, routeSegments } from "./trip-playback";
import DateInput from "../components/DateInput";
import PositionHistoryExport from "../components/PositionHistoryExport";
import "leaflet/dist/leaflet.css";
import "./vehicle-reports.css";

const TYPES={trips:"Trip history",mileage:"Mileage",stops:"Stops",activity:"Fleet activity",utilization:"Utilization",drivers:"Driver activity"};
const CATEGORY={unclassified:"Unclassified",business:"Business",personal:"Personal"};
const CATEGORIZED=new Set(["trips","mileage","activity"]);
const panel="min-w-0 rounded-panel border border-line bg-panel p-4";
const field="ds-field";
const control="field-control";
const decimal=new Intl.NumberFormat(undefined,{maximumFractionDigits:2});
const km=n=>n==null?"Unavailable":decimal.format(n)+" km";
const speed=n=>n==null?"Unavailable":decimal.format(n)+" km/h";
const duration=n=>n==null?"Unavailable":n>=3600?`${Math.floor(n/3600)}h ${Math.floor(n%3600/60)}m`:n>=60?`${Math.floor(n/60)}m ${Math.round(n%60)}s`:`${Math.round(n)}s`;
const coordinates=p=>p?.map(v=>v.toFixed(5)).join(", ") || "Unavailable";
const errorMessage=e=>e.response?.data?.message||"Unable to load reporting data. Try again.";
const fmtTime=v=>formatTimestamp(v,{seconds:true});
const routePosition=point=>[point.latitude,point.longitude];

function period(preset) {
  const today=applicationDay();
  if(preset==="yesterday") {
    const yesterday=shiftCalendarDay(today,-1);
    return {start:yesterday,end:yesterday};
  }
  return {start:shiftCalendarDay(today,preset==="week"?-6:preset==="month"?-29:0),end:today};
}
function parameters(filters,type) {
  const from=applicationDayBoundary(filters.start);
  const to=applicationDayBoundary(filters.end,1);
  const params=new URLSearchParams({from:from??"",to:to??"",timezone,sort:filters.sort});
  for(const id of filters.vehicles)params.append("vehicleId",id);
  if(CATEGORIZED.has(type)&&filters.category&&filters.category!=="all")params.set("category",filters.category);
  return params;
}

function CategorySummary({classification}) {
  const {filter,summary,unmatched}=classification;
  return <section className={panel} aria-label="Trip categories">
    <h2 className="font-semibold">Trip categories</h2>
    <p className="text-sm text-muted">Manual labels on verified trips.{filter!=="all"?` Report rows and trip totals show ${CATEGORY[filter]} trips only. Stop totals are not filtered by category.`:""}</p>
    <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-3">
      {summary.map(row=><li key={row.category}><strong>{CATEGORY[row.category]}</strong> · {formatCount(row.trips,"trip")} · {km(row.distance)}{row.trips&&row.partialDistance?" · partial":""}</li>)}
    </ul>
    {unmatched>0&&<p className="mt-2 text-sm text-caution">{formatCount(unmatched,"classified trip")} in this period no longer {unmatched===1?"matches":"match"} a verified trip and {unmatched===1?"is":"are"} excluded from these totals.</p>}
  </section>;
}

function TripClassification({trip,filters,canWrite,onSaved,onClose}) {
  const [form,setForm]=useState(()=>({category:trip.category??"unclassified",reason:trip.categoryReason??"",
    notes:trip.categoryNotes??"",revision:trip.categoryRevision??0}));
  const [saving,setSaving]=useState(false);
  const [notice,setNotice]=useState("");
  const [saveError,setSaveError]=useState("");
  const [history,setHistory]=useState(null);
  const [historyRevision,setHistoryRevision]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    tenantApi.get(`/reports/trips/${trip.id}/classification/history`,{signal:controller.signal})
      .then(r=>{if(!controller.signal.aborted)setHistory(r.data);})
      .catch(e=>{if(!controller.signal.aborted)setHistory({error:errorMessage(e)});});
    return ()=>controller.abort();
  },[trip.id,historyRevision]);
  const update=(key,value)=>setForm(current=>({...current,[key]:value}));
  const save=async event=>{
    event.preventDefault();
    if(saving)return;
    setSaving(true);setSaveError("");setNotice("");
    try {
      const {category,reason,notes,revision}=form;
      const {data}=await tenantApi.put(`/reports/trips/${trip.id}/classification`,{category,reason,notes,revision},
        {params:parameters({...filters,vehicles:[trip.vehicleId]}),timeout:45000});
      setForm(current=>({...current,revision:data.revision}));
      setNotice(data.changed?"Trip classification saved.":"No classification changes to save.");
      if(data.changed){setHistory(null);setHistoryRevision(v=>v+1);onSaved();}
    } catch(err) { setSaveError(errorMessage(err)); }
    finally { setSaving(false); }
  };
  return <section className={`${panel} grid gap-3`} aria-label="Trip classification">
    <div className="flex items-start justify-between gap-2">
      <div><h2 className="text-lg font-semibold">{trip.vehicle} trip classification</h2>
        <p className="text-sm text-muted">{fmtTime(trip.start)} to {fmtTime(trip.end)} · {km(trip.distance)}</p></div>
      <button className="control" type="button" onClick={onClose}>Close classification</button>
    </div>
    <p className="text-sm text-muted">Categories are manual labels. They do not change GPS history, trip boundaries or installation records.</p>
    {canWrite ? <form className="grid gap-3" aria-label="Trip classification form" onSubmit={save}>
      <fieldset disabled={saving} className="grid gap-3 sm:grid-cols-2">
        <label className={field}>Category<select className={control} value={form.category} onChange={e=>update("category",e.target.value)}>
          {Object.entries(CATEGORY).map(([id,label])=><option key={id} value={id}>{label}</option>)}
        </select></label>
        <label className={field}>Reason<input className={control} maxLength={200} value={form.reason} onChange={e=>update("reason",e.target.value)} /></label>
        <label className={`${field} sm:col-span-2`}>Notes<textarea className={control} maxLength={500} value={form.notes} onChange={e=>update("notes",e.target.value)} /></label>
      </fieldset>
      {saveError&&<p role="alert" className="text-negative">{saveError}</p>}
      {notice&&<p role="status">{notice}</p>}
      <div className="flex gap-2"><Button type="submit" variant="primary" disabled={saving} aria-busy={saving||undefined}>{saving?"Saving…":"Save Classification"}</Button></div>
    </form> : <p className="text-sm">Category · {CATEGORY[form.category]}{form.reason?` · ${form.reason}`:""}</p>}
    <h3 className="font-semibold">Classification history</h3>
    {!history ? <StateNotice loading>Loading classification history…</StateNotice>
      : history.error ? <p role="alert">{history.error}</p>
        : history.rows.length===0 ? <p className="text-sm text-muted">This trip has not been classified.</p>
          : <ol className="space-y-2 text-sm">{history.rows.map(row=><li key={row.revision} className="break-words">
            <p>{CATEGORY[row.category]} · {formatTimestamp(row.recordedAt)} · {row.actor||`User #${row.actorId}`}{row.reason?` · ${row.reason}`:""}</p>
            {row.notes&&<p className="text-muted">{row.notes}</p>}
            {row.previous&&<p className="text-muted">Previously {CATEGORY[row.previous.category]}{row.previous.reason?` · ${row.previous.reason}`:""}</p>}
          </li>)}</ol>}
  </section>;
}

function Overview({result}) {
  const {totals,trend}=result;
  const metrics=[
    ["GPS distance",km(totals.distance)],["Trips",totals.trips],["Movement",duration(totals.moving)],
    ["Stopped",duration(totals.stopped)],["Average trip distance",km(totals.averageDistance)],
    ["Average trip duration",duration(totals.averageDuration)],["Maximum recorded speed",speed(totals.maxSpeed)],
    ["Vehicles with activity",totals.activeVehicles],["Observed idle",duration(totals.idle)],
  ];
  const largest=Math.max(1,...trend.map(d=>d.distance??0));
  const feedback=reportFeedback(result);
  return <>
    <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-5">
      {metrics.map(([label,value])=><MetricCard key={label} title={label} value={value} />)}
    </div>
    {trend.length>0&&<section className={panel}>
      <h2 className="font-semibold">Daily GPS distance and trip count</h2>
      <p className="text-sm text-muted">Trips are grouped by their start date in PKT.</p>
      <ul className="mt-3 grid gap-2">
        {trend.map(d=><li key={d.day} className="grid grid-cols-[6rem_minmax(0,1fr)] gap-2 text-sm sm:grid-cols-[7rem_minmax(0,1fr)_13rem]">
          <span>{d.day}</span>
          <div className="self-center rounded bg-hover" aria-hidden="true"><div className="h-2 rounded bg-action" style={{width:`${(d.distance??0)*100/largest}%`}} /></div>
          <span className="col-span-2 text-muted sm:col-span-1">{km(d.distance)} · {formatCount(d.trips,"trip")}{d.partialDistance?" · partial":""}</span>
        </li>)}
      </ul>
    </section>}
    {feedback.length>0&&<div role="status" className="space-y-1 text-sm text-muted">
      {feedback.map(message=><p key={message}>{message}</p>)}
    </div>}
  </>;
}

function DriverActivity({result}) {
  const {coverage}=result;
  return <section className={panel} aria-label="Driver attribution coverage">
    <h2 className="font-semibold">Driver attribution coverage</h2>
    <p className="text-sm text-muted">{coverage.verifiedTrips-coverage.unattributedTrips} of {coverage.verifiedTrips} verified trips attributed. {coverage.unattributedTrips} unattributed.</p>
    <p className="text-sm text-muted">{coverage.verifiedStops-coverage.unattributedStops} of {coverage.verifiedStops} verified stops attributed. {coverage.omitted>0 && formatCount(coverage.omitted,"unverified interval")+" omitted."}</p>
    <p className="text-sm text-muted">Distance covers verified GPS segments. Trip duration covers verified trip intervals. Idle requires usable ignition and speed observations.</p>
    <p className="text-sm text-muted">{coverage.overspeedIncidents==null?"Confirmed overspeed incidents are unavailable.":
      `${formatCount(coverage.overspeedIncidents-coverage.unattributedOverspeed,"confirmed overspeed incident")} attributed of ${coverage.overspeedIncidents} in this period; ${coverage.unattributedOverspeed} outside attributed trips.`}
      {" "}An incident counts once per opening GPS fix, even when several rules apply. Incidents require forwarded telemetry, so zero does not prove compliance. The rate per 100 km is shown only when every attributed trip has complete GPS distance. Other driving events are unsupported.</p>
  </section>;
}

const columns={
  drivers:[["Verified trips",r=>r.trips],["GPS distance",r=>km(r.distance)],
    ["Trips with distance",r=>r.distanceTrips],["Distance coverage",r=>r.partialDistance?"Partial":r.distanceTrips?"Recorded":"Unavailable"],
    ["Trip duration",r=>duration(r.trips?r.duration:null)],["Observed idle",r=>duration(r.idle)],
    ["Ignition observation",r=>duration(r.idleObservedSeconds || null)],
    ["Confirmed overspeed",r=>r.overspeedIncidents ?? "Unavailable"],
    ["Overspeed per 100 km",r=>r.overspeedPer100Km==null?"Unavailable":r.overspeedPer100Km.toLocaleString(undefined,{maximumFractionDigits:2})]],
  trips:[["Start",r=>fmtTime(r.start)],["End",r=>fmtTime(r.end)],["Start coordinates",r=>coordinates(r.startLocation)],
    ["End coordinates",r=>coordinates(r.endLocation)],["GPS distance",r=>km(r.distance)],["Duration",r=>duration(r.duration)],
    ["Average speed",r=>speed(r.averageSpeed)],["Maximum speed",r=>speed(r.maxSpeed)],["GPS coverage",r=>r.gaps?formatCount(r.gaps,"gap"):"Verified bounds"],
    ["Category",r=>CATEGORY[r.category]??"Unclassified"]],
  mileage:[["Trip start date",r=>r.day],["Trips",r=>formatCount(r.trips,"trip")],["GPS distance",r=>km(r.distance)],["Movement",r=>duration(r.moving)],["Coverage",r=>r.partialDistance?"Partial":"Recorded"]],
  stops:[["Start",r=>fmtTime(r.start)],["End",r=>fmtTime(r.end)],["Coordinates",r=>coordinates(r.startLocation)],
    ["Stop duration",r=>duration(r.duration)],["Observed idle",r=>duration(r.idle)],["Observed ignition off",r=>duration(r.ignitionOff)]],
  activity:[["Trips",r=>r.trips],["GPS distance",r=>km(r.distance)],["Movement",r=>duration(r.moving)],["Stopped",r=>duration(r.stopped)],
    ["Observed idle",r=>duration(r.idle)],["Max speed",r=>speed(r.maxSpeed)],["History",r=>!r.historyAvailable?"Unavailable":r.partialDistance?"Partial":"Enabled"]],
};
function ReportTable({result,open,classify,canWrite}) {
  return <div className="ds-table-frame max-w-full overflow-x-auto" role="region" tabIndex={0} aria-label={TYPES[result.type]}>
    <table className="ds-table w-full whitespace-nowrap bg-panel text-left text-sm">
      <thead className="bg-hover"><tr><th scope="col">{result.type==="drivers"?"Driver":"Vehicle"}</th>
        {columns[result.type].map(([name])=><th scope="col" key={name}>{name}</th>)}
        {result.type==="trips"&&<th scope="col">Details</th>}
      </tr></thead>
      <tbody>{result.rows.map(r=><tr className="border-t border-line" key={r.id??`${r.vehicleId}:${r.day??""}`}>
        <th scope="row" className="font-medium">{result.type==="drivers" ? r.name : <>{r.vehicle}<span className="block text-xs text-muted">{r.registration||"—"}</span></>}</th>
        {columns[result.type].map(([name,value])=><td key={name}>{value(r)}</td>)}
        {result.type==="trips"&&<td><div className="flex gap-2"><Button onClick={()=>open(r)}>View Route</Button>
          <Button onClick={()=>classify(r)}>{canWrite?"Classify":"Category History"}</Button></div></td>}
      </tr>)}</tbody>
    </table>
  </div>;
}

function RouteMarker({label,markerClass,...props}) {
  const marker=useRef(null);
  useEffect(()=>{
    const frame=requestAnimationFrame(()=>{
      const element=marker.current?.getElement();
      if(!element)return;
      element.classList.add(...markerClass.split(/\s+/).filter(Boolean));
      element.setAttribute("role","img");
      element.setAttribute("tabindex","0");
      element.setAttribute("aria-label",label);
    });
    return ()=>cancelAnimationFrame(frame);
  },[label,markerClass]);
  return <CircleMarker ref={marker} {...props} />;
}

// VEH-ICON-01: the vehicle's catalog icon drawn inside the playback marker. The marker itself stays the precise
// recorded-fix indicator; this overlay is decorative and never intercepts pointer input.
// WC-02: the vehicle marker moves smoothly between recorded fixes (presentation only) and turns to the recorded course or,
// between two bridgeable fixes, the bearing of travel. A dashed outline marks an interpolated (not recorded) position.
function PlaybackIcon({position,iconKey,heading,interpolated}) {
  const key=vehicleIconKey(iconKey);
  const rounded=heading==null?null:Math.round(heading);
  const icon=useMemo(()=>divIcon({className:"trip-playback-vehicle",iconSize:[34,34],iconAnchor:[17,17],
    html:`<span class="trip-playback-icon" data-icon="${key}" data-heading="${rounded??"none"}" data-interpolated="${interpolated}" aria-hidden="true"><span style="transform:rotate(${rounded??0}deg)">${vehicleIconSvg(key,20)}</span>${rounded==null?"":`<b style="transform:rotate(${rounded}deg)"></b>`}</span>`}),[key,rounded,interpolated]);
  return <Marker position={position} icon={icon} interactive={false} keyboard={false} zIndexOffset={1000} />;
}

function StopMarker({stop}) {
  const minutes=Math.round(stop.durationMs/60000);
  const label=`Stop ${stop.index} · ${minutes} min · ${fmtTime(stop.fromTime)} to ${fmtTime(stop.toTime)}`;
  const icon=useMemo(()=>divIcon({className:"trip-stop-marker",iconSize:[26,26],iconAnchor:[13,13],
    html:`<span role="img" aria-label="${label}"><b>P</b><small>${stop.index}</small></span>`}),[label,stop.index]);
  return <Marker position={[stop.latitude,stop.longitude]} icon={icon} keyboard={false}><Tooltip>{label}</Tooltip></Marker>;
}

// WC-03: also rendered by the Platform and Reseller workspace, which passes the vehicle's icon (no customer icon request).
export function TripRoute({trip,route,iconKey:fixedIcon}) {
  const {points,invalidCount,duplicateTimestamps}=useMemo(()=>normalizeRecordedSamples(route),[route]);
  const mapIcons=useMapIcons(trip.vehicleId,fixedIcon===undefined);
  const [playing,setPlaying]=useState(false);
  const [playbackAt,setPlaybackAt]=useState(()=>points[0]?.at??0);
  const [playbackSpeed,setPlaybackSpeed]=useState(1);
  const [followPlayback,setFollowPlayback]=useState(true);
  const playhead=useRef(playbackAt);
  const seek=useCallback(at=>{
    playhead.current=at;
    setPlaybackAt(at);
  },[]);
  const firstAt=points[0]?.at??0;
  const lastAt=points.at(-1)?.at??firstAt;
  const selectedIndex=recordedPointAt(points,playbackAt);
  const selectedPoint=points[Math.max(0,selectedIndex)]??null;
  const segments=useMemo(()=>routeSegments(points).map(segment=>({
    id:segment[0].segment,positions:segment.map(routePosition),
  })),[points]);
  const fitPoints=useMemo(()=>points.map(routePosition),[points]);
  const stops=useMemo(()=>detectStops(points),[points]);

  useEffect(()=>{
    if(!playing||points.length<2)return undefined;
    const startAt=playhead.current;
    const wallStart=performance.now();
    let frame;
    let lastUpdate=0;
    const tick=now=>{
      const current=Math.min(lastAt,startAt+Math.floor(Math.max(0,now-wallStart)*playbackSpeed));
      if(now-lastUpdate>=33||current>=lastAt){
        lastUpdate=now;
        seek(current);
      }
      if(current>=lastAt){setPlaying(false);return;}
      frame=requestAnimationFrame(tick);
    };
    frame=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(frame);
  },[playing,playbackSpeed,lastAt,points.length,seek]);

  if(!points.length)return <StateNotice>No valid recorded positions are available for this trip route.</StateNotice>;
  const sampleNumber=Math.max(0,selectedIndex)+1;
  const gap=knownGapAt(points,playbackAt);
  const nextPoint=points[selectedIndex+1];
  const sameNextPosition=nextPoint?.latitude===selectedPoint.latitude&&nextPoint?.longitude===selectedPoint.longitude;
  const presented=interpolatedPoint(points,Math.max(0,selectedIndex),playbackAt);
  const presentedPosition=presented?[presented.latitude,presented.longitude]:routePosition(selectedPoint);
  const presentedHeading=gap?null:travelHeading(selectedPoint,presented?.to??null);
  const activeStop=stops.find(stop=>playbackAt>=stop.from&&playbackAt<=stop.to);
  const sameEndpoints=points.length>1&&points[0].latitude===points.at(-1).latitude&&points[0].longitude===points.at(-1).longitude;
  const overlapsStart=selectedPoint?.latitude===points[0].latitude&&selectedPoint?.longitude===points[0].longitude;
  const overlapsEnd=points.length>1&&selectedPoint?.latitude===points.at(-1).latitude&&selectedPoint?.longitude===points.at(-1).longitude;
  const dataNotice=[
    route?.sampled?`Map contains ${formatCount(points.length,"sampled recorded position")} from ${formatCount(route.pointCount,"authorized point")}.`:
      `${formatCount(points.length,"recorded position")} ${points.length===1?"is":"are"} available.`,
    trip.gaps?`${formatCount(trip.gaps,"known GPS gap")} ${trip.gaps===1?"is":"are"} shown as separate route segments.`:"",
    invalidCount?`${formatCount(invalidCount,"invalid position")} ${invalidCount===1?"was":"were"} excluded from the map and playback.`:"",
    duplicateTimestamps?`${formatCount(duplicateTimestamps,"duplicate timestamp")} ${duplicateTimestamps===1?"is":"are"} retained as recorded samples; playback resolves ties to the last sample.`:"",
  ].filter(Boolean).join(" ");
  const playbackState=points.length<2?"Playback unavailable — only one recorded position."
    :playing?"Playing recorded positions":playbackAt>=lastAt?"Playback complete":"Paused";

  return <div className="trip-route-workspace">
    <div className="trip-route-summary" role="status">{dataNotice}
      <span>Between recorded fixes the vehicle moves smoothly for viewing only; positions in between are interpolated, not recorded telemetry. Gaps longer than five minutes or implausible jumps are never bridged.</span>
    </div>
    {points.length===1&&<p className="trip-playback-limitation" role="status">
      Playback unavailable — only one recorded position.
    </p>}
    <dl className="trip-route-endpoints" aria-label="Recorded route endpoints">
      <div><dt>Start · {fmtTime(points[0].time)}</dt><dd>{coordinates([points[0].latitude,points[0].longitude])}</dd></div>
      {points.length>1&&<div><dt>End · {fmtTime(points.at(-1).time)}</dt>
        <dd>{coordinates([points.at(-1).latitude,points.at(-1).longitude])}</dd></div>}
    </dl>
    <EnterpriseMap label={`${trip.vehicle} historical route map`} center={routePosition(points[0])} zoom={14}
      initialBounds={fitPoints} fitPoints={fitPoints} fitKey={trip.id}
      follow={followPlayback} followCentered={playing} onManualViewport={() => setFollowPlayback(false)} followPoint={presentedPosition} heightClass="h-[24rem]"
      controls={<section className="trip-playback-controls" aria-label="Historical trip playback">
        <div className="trip-playback-buttons">
          <Button type="button" aria-label={playing?"Pause trip playback":"Play trip playback"}
            disabled={points.length<2} onClick={()=>{
              if(playbackAt>=lastAt)seek(firstAt);
              setPlaying(value=>!value);
            }}>
            {playing?<Pause size={15} aria-hidden="true"/>:<Play size={15} aria-hidden="true"/>}{playing?"Pause":"Play"}
          </Button>
          <Button type="button" aria-label="Restart trip playback" disabled={points.length<2} onClick={()=>{
            setPlaying(false);seek(firstAt);
          }}><RotateCcw size={15} aria-hidden="true"/>Restart</Button>
          <Button type="button" disabled={points.length<2} onClick={()=>setFollowPlayback(true)} aria-label="Recenter on playback vehicle">
            <LocateFixed size={15} aria-hidden="true"/>Recenter</Button>
          <label className="trip-playback-speed">Speed
            <select className="field-control" aria-label="Playback speed" value={playbackSpeed} disabled={points.length<2}
              onChange={event=>setPlaybackSpeed(Number(event.target.value))}>
              {PLAYBACK_SPEEDS.map(value=><option key={value} value={value}>{value}×</option>)}
            </select>
          </label>
        </div>
        <label className="trip-playback-timeline">Playback timeline
          <input aria-label="Playback timeline" type="range" min={firstAt} max={Math.max(firstAt+1,lastAt)} step="1"
            value={Math.min(lastAt,playbackAt)} disabled={points.length<2}
            onChange={event=>{setPlaying(false);seek(Number(event.target.value));}} />
        </label>
        <div className="trip-playback-readout">
          <span><strong>Playback time</strong>
            <time dateTime={new Date(playbackAt).toISOString()}>{fmtTime(new Date(playbackAt))}</time></span>
          <span><strong>Last recorded fix</strong>
            <time dateTime={selectedPoint.time}>{fmtTime(selectedPoint.time)}</time></span>
          <span><strong>Recorded sample</strong>{sampleNumber} of {points.length}</span>
          <span><strong>Position</strong>{gap?"Holding last recorded fix (GPS gap)":presented?.interpolated?"Interpolated between recorded fixes":"On recorded fix"}</span>
          <span><strong>Recorded speed</strong>{speed(selectedPoint.speed)}</span>
          {activeStop&&<span><strong>Stopped</strong>{Math.round(activeStop.durationMs/60000)} min · stop {activeStop.index}</span>}
          <span className="trip-playback-state" role="status">{playbackState}</span>
          <label><input type="checkbox" checked={followPlayback} disabled={points.length<2}
            onChange={event=>setFollowPlayback(event.target.checked)} />Follow playback marker</label>
        </div>
        {gap&&<p className="trip-playback-gap" role="status">
          No GPS position was recorded from {fmtTime(gap.from.time)} to {fmtTime(gap.to.time)}. Showing the last recorded fix.
        </p>}
        {playing&&!gap&&nextPoint&&!presented?.interpolated&&<p className="trip-playback-gap">
          Holding the last recorded fix until {fmtTime(nextPoint.time)}.
          {sameNextPosition?" The next fix has the same coordinates.":""}
        </p>}
        <ul className="trip-marker-legend" aria-label="Recorded route marker legend">
          <li><i className="trip-marker-swatch trip-marker-start" aria-hidden="true" />Start · {fmtTime(points[0].time)}</li>
          {points.length>1&&<li><i className="trip-marker-swatch trip-marker-end" aria-hidden="true" />End · {fmtTime(points.at(-1).time)}</li>}
          <li><i className="trip-marker-swatch trip-marker-playback" aria-hidden="true" />
            Playback · {fmtTime(selectedPoint.time)}{overlapsStart&&overlapsEnd?" · same start/end coordinates":overlapsStart?" · at start":overlapsEnd?" · at end":""}
          </li>
          {stops.length>0&&<li><i className="trip-marker-swatch trip-marker-stop" aria-hidden="true" />{formatCount(stops.length,"stop")} of 2 minutes or longer</li>}
          {sameEndpoints&&<li className="trip-marker-overlap-note">Start and end markers share the same recorded coordinates.</li>}
        </ul>
        {stops.length>0&&<ol className="trip-stop-list" aria-label="Stops on this route">
          {stops.map(stop=><li key={stop.index}><button type="button" className="ds-button" onClick={()=>{setPlaying(false);seek(stop.from);setFollowPlayback(true);}}>
            Stop {stop.index} · {Math.round(stop.durationMs/60000)} min · {fmtTime(stop.fromTime)}</button></li>)}
        </ol>}
      </section>}>
      {segments.map((segment,index)=>segment.positions.length>1&&<Polyline key={`${segment.id}:${index}`}
        positions={segment.positions} pathOptions={{color:"#2563eb",weight:4}} />)}
      <RouteArrows segments={segments.map(segment=>segment.positions)} />
      {stops.map(stop=><StopMarker key={stop.index} stop={stop} />)}
      <RouteMarker markerClass="trip-route-marker trip-route-marker-start" center={routePosition(points[0])} radius={sameEndpoints?11:8}
        label={`Start marker at ${fmtTime(points[0].time)}, coordinates ${coordinates(routePosition(points[0]))}, reported speed ${speed(points[0].speed)}.`}
        pathOptions={{color:"#116342",fillColor:"#e1f5ea",fillOpacity:sameEndpoints?0:1,weight:3}}>
        <Tooltip>Start · {fmtTime(points[0].time)} · {speed(points[0].speed)}</Tooltip>
      </RouteMarker>
      {points.length>1&&<RouteMarker markerClass="trip-route-marker trip-route-marker-end" center={routePosition(points.at(-1))} radius={8}
        label={`End marker at ${fmtTime(points.at(-1).time)}, coordinates ${coordinates(routePosition(points.at(-1)))}, reported speed ${speed(points.at(-1).speed)}.`}
        pathOptions={{color:"#9f2b40",fillColor:"#fce9ed",fillOpacity:sameEndpoints?0:1,weight:3}}>
        <Tooltip>End · {fmtTime(points.at(-1).time)} · {speed(points.at(-1).speed)}</Tooltip>
      </RouteMarker>}
      {selectedPoint&&<RouteMarker markerClass="trip-route-marker trip-route-marker-playback" center={routePosition(selectedPoint)} radius={overlapsStart||overlapsEnd?5:9}
        label={`Playback marker at last recorded fix ${fmtTime(selectedPoint.time)}, coordinates ${coordinates(routePosition(selectedPoint))}.${overlapsStart&&overlapsEnd?" It overlaps the start and end markers at the same recorded coordinates.":overlapsStart?" It overlaps the start marker.":overlapsEnd?" It overlaps the end marker.":""}${gap?" Playback time is within a known GPS gap.":""}`}
        pathOptions={{color:"#fff",fillColor:"#2459bf",fillOpacity:1,weight:3}}>
        <Tooltip direction="right" offset={[14,0]}>{`Recorded fix · ${fmtTime(selectedPoint.time)}`}</Tooltip>
      </RouteMarker>}
      {selectedPoint&&<PlaybackIcon position={presentedPosition} interpolated={Boolean(presented?.interpolated)}
        iconKey={fixedIcon ?? mapIcons.get(String(trip.vehicleId))} heading={presentedHeading ?? recordedHeading(selectedPoint,gap)} />}
    </EnterpriseMap>
  </div>;
}

// WC-03: trips and stops for one vehicle in the operator workspace; trip categories are customer data and are not shown.
export function VehicleHistoryTable({result,onOpen}) {
  const shown=columns[result.type].filter(([name])=>name!=="Category");
  return <div className="ds-table-frame max-w-full overflow-x-auto" role="region" tabIndex={0} aria-label={TYPES[result.type]}>
    <table className="ds-table w-full whitespace-nowrap bg-panel text-left text-sm">
      <thead className="bg-hover"><tr>{shown.map(([name])=><th scope="col" key={name}>{name}</th>)}
        {result.type==="trips"&&<th scope="col">Playback</th>}</tr></thead>
      <tbody>{result.rows.map(r=><tr className="border-t border-line" key={r.id??`${r.vehicleId}:${r.start}`}>
        {shown.map(([name,value])=><td key={name}>{value(r)}</td>)}
        {result.type==="trips"&&<td><Button onClick={()=>onOpen(r)}>View Route</Button></td>}
      </tr>)}</tbody>
    </table>
  </div>;
}

export default function VehicleReportsPage() {
  const {session}=useAuth();
  const key=JSON.stringify([session?.profile?.tenantId,session?.profile?.id,session?.profile?.email]);
  return <TenantLayout title="Reports & Analytics" description="Review trips, stops, mileage, and fleet activity using verified installation history."><ReportWorkspace key={key} business={session?.profile?.customerType==="business"} /><div className="mt-4"><HistorySummaryPanel key={key} /></div></TenantLayout>;
}
// AUTODEV-02: a deep link may focus one moment (for example an alert). The report then opens on that PKT day and,
// when a verified trip covers the moment, opens its route. Nothing is opened when no recorded trip covers it.
function focusInstant(value) {
  const at = typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(at) ? at : null;
}

export function ReportWorkspace({ vehicleId, business = false, focusTime = null } = {}) {
  const {session}=useAuth();
  const focusAt = vehicleId ? focusInstant(focusTime) : null;
  const focusDay = focusAt == null ? null : applicationDay(new Date(focusAt));
  const focusPeriod = focusDay ? {start:focusDay,end:focusDay} : null;
  const focusHandled = useRef(focusAt == null);
  const focusAtRef = useRef(focusAt);
  const [focusNotice,setFocusNotice]=useState("");
  const canWrite=["tenant_admin","manager"].includes(session?.profile?.role);
  const [vehicles,setVehicles]=useState(null);
  const [vehicleQuery,setVehicleQuery]=useState("");
  const [draft,setDraft]=useState(()=>({...(focusPeriod ?? period("week")),vehicles:vehicleId ? [String(vehicleId)] : [],sort:"newest",category:"all"}));
  const [preset,setPreset]=useState(focusPeriod ? "custom" : "week");
  const [filters,setFilters]=useState(() => vehicleId ? {...(focusPeriod ?? period("week")),vehicles:[String(vehicleId)],sort:"newest",category:"all"} : null);
  const [classifying,setClassifying]=useState(null);
  const [type,setType]=useState("trips");
  const [page,setPage]=useState(1);
  const [revision,setRevision]=useState(0);
  const [vehicleRevision,setVehicleRevision]=useState(-1);
  const [reportRevision,setReportRevision]=useState(-1);
  const [result,setResult]=useState(null);
  const [selected,setSelected]=useState(null);
  const [details,setDetails]=useState(null);
  const [error,setError]=useState("");
  const [vehicleError,setVehicleError]=useState("");
  const [detailError,setDetailError]=useState("");
  const [exporting,setExporting]=useState("");
  const exportRequest=useRef(null);
  useEffect(()=>()=>exportRequest.current?.abort(),[]);
  useEffect(()=>{
    if (vehicleId) return;
    const controller=new AbortController();
    const timer=setTimeout(()=>{
      tenantApi.get("/reports/vehicles",{params:{q:vehicleQuery},signal:controller.signal})
        .then(r=>{if(!controller.signal.aborted){setVehicles(r.data);setVehicleError("");}})
        .catch(e=>{if(!controller.signal.aborted)setVehicleError(errorMessage(e));})
        .finally(()=>{if(!controller.signal.aborted)setVehicleRevision(revision);});
    },250);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[revision,vehicleQuery,vehicleId]);
  useEffect(()=>{
    if(!filters)return;
    const controller=new AbortController();
    const params=parameters(filters,type);
    params.set("page",page);
    tenantApi.get(`/reports/${type}`,{params,signal:controller.signal,timeout:45000})
      .then(r=>{
        if(controller.signal.aborted)return;
        setResult(r.data);setError("");
        if(focusHandled.current||r.data.type!=="trips")return;
        focusHandled.current=true;
        const at=focusAtRef.current;
        const covering=r.data.rows.find(row=>Date.parse(row.start)<=at&&at<=Date.parse(row.end));
        if(covering){setSelected(covering);setDetails(null);setDetailError("");return;}
        setFocusNotice(`No verified trip on this page covers ${fmtTime(new Date(at).toISOString())}. The vehicle may have been stationary, or no trusted GPS history covers that moment${r.data.totalRows>r.data.rows.length?"; check the other pages of this day":""}.`);
      })
      .catch(e=>{if(!controller.signal.aborted)setError(errorMessage(e));})
      .finally(()=>{if(!controller.signal.aborted)setReportRevision(revision);});
    return ()=>controller.abort();
  },[filters,type,page,revision]);
  useEffect(()=>{
    if(!selected||!filters)return;
    const controller=new AbortController();
    const params=parameters({...filters,vehicles:[selected.vehicleId]});
    tenantApi.get(`/reports/trips/${selected.id}`,{params,signal:controller.signal,timeout:45000})
      .then(r=>{if(!controller.signal.aborted)setDetails(r.data);})
      .catch(e=>{if(!controller.signal.aborted)setDetailError(errorMessage(e));});
    return ()=>controller.abort();
  },[selected,filters]);
  const reset=()=>{setFocusNotice("");setResult(null);setError("");setSelected(null);setDetails(null);setDetailError("");setClassifying(null);};
  const update=(key,value)=>setDraft({...draft,[key]:value});
  const open=trip=>{setSelected(trip);setDetails(null);setDetailError("");if(trip)setClassifying(null);};
  const submit=e=>{
    e.preventDefault();
    reset();setPage(1);
    if(draft.vehicles.length>10){setFilters(null);setError("Select at most 10 vehicles.");return;}
    setFilters({...draft});
  };
  const download=async format=>{
    if(exportRequest.current||!filters)return;
    const controller=new AbortController();
    exportRequest.current=controller;
    setExporting(format);setError("");
    try {
      const {data}=await tenantApi.get(`/reports/exports/${type}/${format}`,{
        params:parameters(filters,type),responseType:"blob",timeout:60000,signal:controller.signal,
      });
      if(controller.signal.aborted)return;
      const url=URL.createObjectURL(data);
      const link=document.createElement("a");link.href=url;link.download=`sna-${type}.${format}`;link.click();
      window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    } catch(err){
      if(controller.signal.aborted)return;
      let message="Export failed. Try a shorter date range or fewer vehicles.";
      if(err.response?.data instanceof Blob){try{message=JSON.parse(await err.response.data.text()).message||message;}catch{/* Use fallback. */}}
      setError(message);
    } finally {exportRequest.current=null;if(!controller.signal.aborted)setExporting("");}
  };
  const exportFormats=["drivers","utilization"].includes(type)?[]:["csv","xlsx","pdf"];
  const pageCount=result&&result.type!=="utilization"?Math.max(1,Math.ceil(result.totalRows/result.limit)):1;
  const Container = vehicleId ? "section" : "main";
  return <Container className="mx-auto grid max-w-screen-2xl gap-4 p-4 sm:p-6">
    <CustomerPageHeader title="Reports & Analytics" description="Review trips, stops, mileage, and fleet activity using verified installation history.">
      <RefreshButton busy={(!vehicleId && vehicleRevision!==revision) || Boolean(filters && (reportRevision!==revision || (!result && !error)))}
        onRefresh={()=>setRevision(v=>v+1)} />
    </CustomerPageHeader>
    {!vehicleId && <Link className="control justify-self-start" to="/reports/fuel">Fuel Purchases</Link>}
    <form className={`${panel} grid gap-3`} onSubmit={submit}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className={field}>Period<select className={control} value={preset} onChange={e=>{setPreset(e.target.value);if(e.target.value!=="custom")setDraft({...draft,...period(e.target.value)});}}>
          <option value="today">Today</option><option value="yesterday">Yesterday</option><option value="week">Last 7 days</option><option value="month">Last 30 days</option><option value="custom">Custom</option>
        </select></label>
        <label className={field}>First Day<DateInput className={control} data-range-name="start" rangeRole="start" rangePartner="end" value={draft.start} required onChange={e=>{setPreset("custom");update("start",e.target.value);}} /></label>
        <label className={field}>Last Day<DateInput className={control} data-range-name="end" rangeRole="end" rangePartner="start" min={draft.start} value={draft.end} required onChange={e=>{setPreset("custom");update("end",e.target.value);}} /></label>
        <label className={field}>Sort<select className={control} value={draft.sort} onChange={e=>update("sort",e.target.value)}>
          <option value="newest">Newest</option><option value="oldest">Oldest</option><option value="vehicle">{type==="drivers"?"Driver":"Vehicle"}</option><option value="distance">Distance</option><option value="duration">Duration</option>
        </select></label>
        {CATEGORIZED.has(type)&&<label className={field}>Trip category<select className={control} value={draft.category} onChange={e=>update("category",e.target.value)}>
          <option value="all">All categories</option>
          {Object.entries(CATEGORY).map(([id,label])=><option key={id} value={id}>{label}</option>)}
        </select></label>}
      </div>
      {!vehicleId && <>
      <label className={field}>Find a vehicle<input className={control} maxLength={100} value={vehicleQuery} onChange={e=>setVehicleQuery(e.target.value)} /></label>
      <label className={field}>Vehicles<select multiple className={control} size={Math.min(5,Math.max(2,vehicles?.vehicles.length??0))}
        value={draft.vehicles} onChange={e=>{const visible=new Set(vehicles.vehicles.map(v=>v.id));update("vehicles",[
          ...draft.vehicles.filter(id=>!visible.has(id)),...[...e.target.selectedOptions].map(o=>o.value),
        ]);}}>
        {vehicles?.vehicles.map(v=><option key={v.id} value={v.id}>{v.name}{v.registration?` · ${v.registration}`:""}{!v.historyAvailable?" · history unavailable":""}</option>)}
      </select></label>
      {draft.vehicles.length>0&&<div className="flex items-center gap-2 text-sm text-muted">
        <span>{draft.vehicles.length} selected</span><button type="button" className="control" onClick={()=>update("vehicles",[])}>Clear Selection</button>
      </div>}
      <p className="text-sm text-muted">Select up to 10 vehicles. Leaving the selection empty includes all vehicles when the fleet fits that limit. Dates use PKT.</p>
      {vehicles?.more&&<p className="text-sm text-caution">Showing the first 100 matches. Search by name or registration to narrow the list.</p>}
      {vehicleError&&<p role="alert">{vehicleError}</p>}
      {!vehicles&&!vehicleError&&<StateNotice loading>Loading vehicles…</StateNotice>}
      </>}
      {vehicleId && <p className="text-sm text-muted">Dates use PKT.</p>}
      <div className="flex flex-wrap gap-2"><Button variant="primary" type="submit">Apply Filters</Button></div>
    </form>
    <nav aria-label="Report type" className="flex flex-wrap gap-2">
      {Object.entries(TYPES).filter(([id])=>id!=="drivers"||business).map(([id,label])=><button key={id} className="control aria-pressed:bg-accent-soft aria-pressed:text-accent"
        type="button" aria-pressed={type===id} onClick={()=>{if(type!==id){reset();setPage(1);setType(id);}}}>{label}</button>)}
    </nav>
    {error&&<p role="alert" className="text-negative">{error}</p>}
    {focusNotice&&<StateNotice>{focusNotice}</StateNotice>}
    {!filters&&!error&&<StateNotice>Apply filters to load {TYPES[type].toLowerCase()}.</StateNotice>}
    {filters&&!result&&!error&&<StateNotice loading>Loading report…</StateNotice>}
    {result?.type==="utilization"&&<><h2 className="text-xl font-semibold">Operational utilization</h2>
      {result.vehicles.length===0?<StateNotice>No vehicles are available for reporting.</StateNotice>:<UtilizationReport result={result} />}</>}
    {result&&result.type!=="utilization"&&<>
      {result.type==="drivers" ? <DriverActivity result={result} /> : <Overview result={result} />}
      {CATEGORIZED.has(result.type)&&result.classification&&<CategorySummary classification={result.classification} />}
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="grow text-xl font-semibold">{TYPES[type]}</h2>
        {exportFormats.map(format=><Button key={format} disabled={Boolean(exporting)} aria-busy={exporting===format || undefined}
          onClick={()=>void download(format)}>{exporting===format?"Exporting…":`Export ${format.toUpperCase()}`}</Button>)}
        {type==="trips"&&filters?.vehicles?.length===1&&<PositionHistoryExport client={tenantApi} path="/reports/exports/positions"
          params={parameters(filters,type)} onError={setError} />}
      </div>
      {result.rows.length?<ReportTable result={result} open={open} canWrite={canWrite}
        classify={trip=>{setSelected(null);setDetails(null);setClassifying(trip);}} />:<StateNotice>{
        result.vehicles?.length===0 ? "No vehicles are available for reporting."
          : result.type==="trips"&&result.vehicles?.length>0&&result.vehicles.every(vehicle=>!vehicle.historyAvailable)
            ? "No authorized historical positions are available for the selected vehicles. A trusted GPS installation is required."
            : result.type==="trips"
              ? "No trips are available for the selected vehicles and dates."
              : `No ${TYPES[result.type].toLowerCase()} records are available for the selected vehicles and dates.`
      }</StateNotice>}
      {pageCount>1&&<Pagination label="Report Results Pagination"
        pageData={{offset:(page-1)*result.limit,limit:result.limit,total:result.totalRows,returned:result.rows.length}}
        busy={reportRevision!==revision}
        onOffsetChange={offset=>{reset();setPage(offset/result.limit+1);}} />}
    </>}
    {classifying&&filters&&<TripClassification key={classifying.id} trip={classifying} filters={filters} canWrite={canWrite}
      onClose={()=>setClassifying(null)} onSaved={()=>setRevision(v=>v+1)} />}
    {selected&&<section className={`${panel} grid gap-3`} aria-label="Trip route">
      <div className="flex items-start justify-between gap-2">
        <div><h2 className="text-lg font-semibold">{selected.vehicle} trip route</h2><p className="text-sm text-muted">{fmtTime(selected.start)} · {km(selected.distance)} · {duration(selected.duration)} · {speed(selected.maxSpeed)} max</p></div>
        <button className="control" type="button" onClick={()=>open(null)}>Close route</button>
      </div>
      {detailError?<p role="alert">{detailError}</p>:details?<TripRoute key={selected.id} {...details} />:<StateNotice loading>Loading historical route…</StateNotice>}
    </section>}
  </Container>;
}
