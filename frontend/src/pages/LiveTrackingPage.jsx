import { Link } from "react-router-dom";
import { useMapIcons, vehicleIconKey, vehicleIconSvg } from "../components/vehicle-icons";
import VehicleIconBadge from "../components/VehicleIconBadge";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Activity, CarFront, ChevronDown, CircleHelp, Clock3, Compass as CompassIcon, Crosshair, Layers, List, LocateFixed, MapIcon, MapPin, Maximize, Minimize, Navigation, Pause, Play, Users, Wifi, WifiOff } from "lucide-react";
import { useLeafletContext } from "@react-leaflet/core";
import { divIcon } from "leaflet";
import { Circle, MapContainer, Marker, Polygon, Polyline, Popup, Tooltip, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import "./live-tracking.css";

import { useAuth } from "../context/auth-context";
import { useBrand } from "../context/brand";
import TenantLayout from "../components/TenantLayout";
import FleetGroupFilter from "../components/FleetGroupFilter";
import VehicleImage from "../components/VehicleImage";
import CustomerPageHeader from "../components/CustomerPageHeader";
import { Button, RefreshButton, SearchField, StateNotice, StatusBadge } from "../components/WorkspaceUi";
import { formatCount, formatTimestamp, statusPresentation } from "../components/design-system-format";
import { Pagination } from "../components/EnterpriseUi";
import { EnterpriseTileLayer, MapLayerButtons } from "../components/EnterpriseMap";
import RouteArrows from "../components/RouteArrows";
import RotatingMapFrame, { Compass, MapRotationBridge } from "../components/RotatingMapFrame";
import { VehicleClusterLayer } from "../components/VehicleClusterLayer";
import { glideDuration, nextMapBearing } from "../components/map-motion";
import useViewportScrollLock from "../components/use-viewport-scroll-lock";
import { applicationDay, applicationDayBoundary } from "../services/application-time";
import { tenantApi } from "../services/api";
import { orderByNeedsAttention } from "./vehicle-attention";
import { incidentTypes } from "../components/alert-incidents";
import { appendTrail, canBridge, connectivity, direction, filterAndSortBySpeed, fixTime, freshPosition, installed, motionStatus } from "./live-tracking-data";
import useLiveTracking from "./use-live-tracking";
import VehicleTelemetryFacts from "../components/VehicleTelemetryFacts";
import TrackingTelemetryPanel from "../components/TrackingTelemetryPanel";

const DEFAULT_CENTER = [24.8607,67.0011];
const PAGE_SIZE = 25;
const number = new Intl.NumberFormat();
const coords = position => [position.latitude,position.longitude];
const nameOf = vehicle => vehicle.name || `Vehicle ${vehicle.id}`;
const modelOf = vehicle => [vehicle.make,vehicle.model].filter(Boolean).join(" ") || "Model not specified";
const speedOf = position => Number.isFinite(position?.speed) && position.speed >= 0 ? `${(position.speed*1.852).toFixed(1)} km/h` : "Unavailable";
const positionMessage = vehicle => !installed(vehicle) ? "GPS is not installed on this vehicle."
  : vehicle.positionDegraded ? "GPS positions are temporarily unavailable."
  : vehicle.positionRejected ? "The reported GPS fix was invalid."
  : "This vehicle has no reported GPS coordinates yet.";
const animates = () => !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
// GPS-MOTION-01 / WC-01: every visible marker glides between two consecutive bridgeable fresh fixes. The marker is placed
// on the recorded fix at once (clusters and accessibility use it) and only its drawn icon is offset and animated back,
// on the compositor, over about 80% of the reporting interval (0.4-4 s). Movement always ends on the recorded fix and is
// never extrapolated or drawn across stale, degraded, gap or installation boundaries; reduced motion disables it.
// Clustered and off-screen markers have no drawn icon and simply move. Above this fleet size only the selected glides.
const GLIDE_LIMIT = 500;
const ORIENTATION_KEY = "sna.tracking.orientation";
const CLUSTER_KEY = "sna.tracking.cluster";
const readPreference = (key, fallback) => { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } };
const writePreference = (key, value) => { try { localStorage.setItem(key, value); } catch { /* Preference is optional. */ } };

function statusOf(vehicle) {
  const status = connectivity(vehicle);
  return status === "uninstalled" ? "GPS Not Installed" : {online:"Online",offline:"Offline",unknown:"Unknown Connectivity"}[status];
}

function VehicleStatuses({ vehicle, installation = false, inline = false }) {
  const [motion,tone] = motionStatus(vehicle);
  const Container = inline?"span":"div";
  return <Container className="tracking-statuses">
    {installation && installed(vehicle) && <StatusBadge tone="neutral">GPS Installed</StatusBadge>}
    <StatusBadge domain="connectivity" status={connectivity(vehicle)}>{statusOf(vehicle)}</StatusBadge>
    {connectivity(vehicle)==="online" && <StatusBadge tone={tone}>{motion==="Unknown"?"Motion Unknown":motion}</StatusBadge>}
    {vehicle.position && (vehicle.positionDegraded || !freshPosition(vehicle.position)) && <StatusBadge tone="caution">Last Known</StatusBadge>}
  </Container>;
}

function MapCamera({ located, command, following, onStop }) {
  const map = useMap();
  const initialized = useRef(false);
  const followed = useRef(null);
  useEffect(() => {
    const el = map.getContainer();
    const resize = new ResizeObserver(() => map.invalidateSize({pan:false}));
    resize.observe(el);
    map.on("dragstart boxzoomstart dblclick",onStop);
    el.addEventListener("wheel",onStop,{passive:true});
    const stopOnPinch = event => { if (event.touches.length > 1) onStop(); };
    el.addEventListener("touchstart",stopOnPinch,{passive:true});
    const onKeyboardMap = event => {
      if (["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","+","-","="].includes(event.key) && !(event.target instanceof HTMLInputElement)) onStop();
    };
    el.addEventListener("keydown",onKeyboardMap);
    return () => {
      resize.disconnect();
      map.off("dragstart boxzoomstart dblclick",onStop);
      el.removeEventListener("wheel",onStop);
      el.removeEventListener("keydown",onKeyboardMap);
      el.removeEventListener("touchstart",stopOnPinch);
    };
  },[map,onStop]);

  useEffect(() => {
    if (initialized.current || !located.length) return;
    initialized.current = true;
    if (located.length===1) map.setView(coords(located[0].position),14,{animate:false});
    else map.fitBounds(located.map(vehicle=>coords(vehicle.position)),{padding:[45,45],maxZoom:15,animate:false});
  },[located,map]);

  useEffect(() => {
    if (!command) return;
    const {points,zoom} = command;
    if (points.length===1) map.setView(points[0],zoom,{animate:animates()});
    else if (points.length) map.fitBounds(points,{padding:[45,45],maxZoom:15,animate:animates()});
  },[command,map]);

  // WC-01: the camera pans linearly over the same duration as the marker glide, so the followed vehicle stays centred.
  useEffect(() => {
    const prior = followed.current;
    followed.current = following;
    if (!following) return;
    const motion = animates();
    if (!prior) { map.panTo(coords(following),{animate:motion,duration:0.5}); return; }
    const duration = glideDuration(Date.parse(fixTime(prior)),Date.parse(fixTime(following)),!motion);
    map.panTo(coords(following),duration ? {animate:true,duration:duration/1000,easeLinearity:1,noMoveStart:true} : {animate:false});
  },[following,map]);
  return null;
}

const markerSymbols = {Moving:"&#8226;",Idle:"&#10073;&#10073;",Stopped:"&#9632;",Offline:"&#8722;",Unknown:"?"};



function SelectedTrail({ vehicle }) {
  const [points, setPoints] = useState([]);
  const position = vehicle.position;
  const {id,gpsInstalledAt} = vehicle;
  useEffect(() => {
    if (!gpsInstalledAt) return;
    const controller = new AbortController();
    tenantApi.get(`/reports/vehicles/${id}/recent-route`,{signal:controller.signal})
      .then(({data}) => {
        if (controller.signal.aborted || Date.parse(data.installation) !== Date.parse(gpsInstalledAt)) return;
        setPoints(current => {
          const byTime = new Map([...data.points,...current].map(fix => [Date.parse(fixTime(fix)),fix]));
          const now = Date.now();
          return [...byTime.entries()].sort(([a],[b])=>a-b).reduce((trail,[at,fix]) => {
            if (!Number.isFinite(at) || now-at>600000) return trail;
            return appendTrail(trail,fix,at);
          },[]);
        });
      })
      .catch(() => {});
    return () => controller.abort();
  },[id,gpsInstalledAt]);
  const online = connectivity(vehicle) === "online" && !vehicle.positionDegraded;

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) setPoints(prior => online ? appendTrail(prior, position, Date.now()) : []);
    });
    return () => { active = false; };
  }, [position, online]);

  return online && freshPosition(position) && points.length > 1 &&
    <><Polyline positions={points.map(coords)} pathOptions={{color:"#0891b2",weight:5,opacity:0.85}} />
      <RouteArrows segments={[points.map(coords)]} maxArrows={12} /></>;
}

// openPopup: the selection came from this marker while clustering moved it out of the cluster layer (a new Leaflet
// marker), so its popup is reopened once mounted.
function VehicleMarker({vehicle,selected,onSelect,iconKey="car",glide=false,openPopup=false,onPopupOpened}) {
  const map = useMap();
  const { layerContainer } = useLeafletContext();
  const marker = useRef(null);
  const popup = useRef(null);
  const previous = useRef(null);
  const { position, gpsInstalledAt, traccarDeviceId, positionDegraded } = vehicle;
  // When a filter removes this marker, react-leaflet unbinds the popup without closing it, which would leave an
  // empty popup shell on the map. Close this marker's own popup on unmount.
  useEffect(() => {
    const own = popup.current;
    return () => { if (own?.isOpen()) own.close(); };
  }, []);
  const online = connectivity(vehicle) === "online";
  useEffect(() => {
    if (!openPopup) return;
    marker.current?.openPopup();
    onPopupOpened?.();
  }, [openPopup, onPopupOpened]);
  useEffect(() => {
    const node = marker.current;
    const prior = previous.current;
    previous.current = {position,gpsInstalledAt,traccarDeviceId};
    if (!node) return;
    const from = prior?.position && node.getElement() ? map.latLngToLayerPoint(coords(prior.position)) : null;
    node.setLatLng(coords(position));
    const element = node.getElement();
    if (!from || !element || !(selected || glide) || !online || positionDegraded || !freshPosition(position) ||
        prior?.gpsInstalledAt !== gpsInstalledAt || prior?.traccarDeviceId !== traccarDeviceId ||
        !canBridge(prior?.position, position)) return;
    const duration = glideDuration(Date.parse(fixTime(prior.position)), Date.parse(fixTime(position)), !animates());
    const to = map.latLngToLayerPoint(coords(position));
    const [dx, dy] = [from.x - to.x, from.y - to.y];
    if (!duration || (!dx && !dy) || Math.hypot(dx, dy) > 2000) return;
    for (const running of element.getAnimations?.() ?? []) running.cancel();
    const animation = element.animate?.([{translate:`${dx}px ${dy}px`},{translate:"0px 0px"}],{duration,easing:"linear"});
    const settle = () => animation?.finish();
    map.once("zoomstart", settle);
    return () => { map.off("zoomstart", settle); animation?.cancel(); };
  }, [map,position,gpsInstalledAt,traccarDeviceId,positionDegraded,online,selected,glide]);
  const [state,tone] = motionStatus(vehicle);
  const course = direction(vehicle);
  const name = nameOf(vehicle);
  useEffect(() => {
    const node = marker.current;
    if (!node || node.options.motionState === state) return;
    node.options.motionState = state;
    layerContainer?.refreshClusters?.(node);
  }, [layerContainer,state]);
  const icon = useMemo(() => divIcon({className:"tracking-leaflet-marker",iconSize:[36,38],iconAnchor:[18,35],popupAnchor:[0,-32],
    // The top-down icon rotates only with a reliable fresh heading; otherwise it points north.
    html:`<span class="tracking-marker ${selected?"is-selected":""}" data-tone="${tone}" data-icon="${vehicleIconKey(iconKey)}"><span class="tracking-vehicle-icon" style="transform:rotate(${course??0}deg)">${vehicleIconSvg(iconKey,20)}</span><i>${markerSymbols[state]}</i>${course===null?"":`<b style="transform:rotate(${course}deg)"></b>`}</span>`}),[selected,tone,course,state,iconKey]);

  useEffect(() => {
    const node = marker.current;
    if (!node) return;
    const key = event => {
      if (event.key===" " || event.key==="Enter") {
        event.preventDefault();
        event.stopPropagation();
        marker.current?.openPopup();
        onSelect(vehicle,false,true);
      }
    };
    let element = null;
    // Clustered markers have no element until the cluster layer adds them, so decorate on every add.
    const decorate = () => {
      const current = node.getElement();
      if (!current) return;
      if (element && element !== current) element.removeEventListener("keydown",key);
      current.setAttribute("role","button");
      current.setAttribute("tabindex","0");
      current.setAttribute("aria-label",`Select ${name} on map. ${statusOf(vehicle)}. ${state}. ${vehicle.positionDegraded || !freshPosition(vehicle.position) ? "Last known position." : "Fresh position."}`);
      current.setAttribute("aria-pressed",String(selected));
      if (element !== current) current.addEventListener("keydown",key);
      element = current;
    };
    decorate();
    node.on("add",decorate);
    return () => { node.off("add",decorate); element?.removeEventListener("keydown",key); };
  },[icon,name,onSelect,selected,state,vehicle]);

  return <Marker ref={marker} position={coords(vehicle.position)} icon={icon} motionState={state} eventHandlers={{click:()=>onSelect(vehicle,false,true)}}>
    <Tooltip direction="top">{name}</Tooltip>
    <Popup ref={popup} className="tracking-vehicle-popup" minWidth={174} maxWidth={295}>
      <div className="tracking-popup">
        <VehicleImage vehicleId={vehicle.id} imageUrl={vehicle.imageUrl} className="tracking-popup-image"/>
        <div><strong>{name}</strong><div>{vehicle.registrationNumber || "Registration unavailable"}</div><div>{modelOf(vehicle)}</div></div>
      </div>
      <VehicleStatuses vehicle={vehicle}/>
      <dl className="tracking-popup-facts"><div><dt>Reported Speed</dt><dd>{speedOf(vehicle.position)}</dd></div><div><dt>Last GPS Fix</dt><dd>{formatTimestamp(vehicle.position?.fixTime)}</dd></div><div><dt>Last Updated</dt><dd>{formatTimestamp(vehicle.lastUpdate)}</dd></div></dl>
    </Popup>
  </Marker>;
}

function TrackingVehicleRow({ vehicle, selected, following, canFollow, incident, onSelect, onFollow, onDetails, playbackTo, sharingTo, iconKey }) {
  const position = vehicle.position;
  const followHint = position ? "A fresh GPS fix is required to follow this vehicle." : "There is no position to follow.";
  const expandedId = `tracking-expanded-${vehicle.id}`;
  return <article className="tracking-row" data-selected={selected} data-vehicle-id={vehicle.id}>
    <div className="tracking-row-main">
      <VehicleImage vehicleId={vehicle.id} imageUrl={vehicle.imageUrl} iconKey={iconKey} className="tracking-roster-image"/>
      <button type="button" className="tracking-row-select" aria-pressed={selected} aria-expanded={selected}
        aria-controls={selected?expandedId:undefined} onClick={onSelect}>
        <strong title={nameOf(vehicle)}>{nameOf(vehicle)}</strong>
        <span className="tracking-row-identity"><VehicleIconBadge iconKey={iconKey} decorative className="tracking-row-icon"/>
          {vehicle.registrationNumber || "No registration"} · {modelOf(vehicle)}</span>
        <VehicleStatuses vehicle={vehicle} installation inline/>
        <span className="tracking-row-fix">{vehicle.position?`Last GPS Fix ${formatTimestamp(vehicle.position?.fixTime)}`:"No GPS position"}</span>
        {incident && <span className="tracking-row-incident" data-severity={incident.severity}>
          {statusPresentation("alertSeverity",incident.severity).label} incident: {incidentTypes(incident)}{incident.count>1?` (${incident.count})`:""}
        </span>}
        <span className="tracking-row-expand-label">{selected?"Hide tracking details":"Show tracking details"}<ChevronDown size={14} aria-hidden="true"/></span>
      </button>
    </div>
    <div className="tracking-row-speed"><span>Reported Speed</span><strong>{speedOf(position)}</strong></div>
    {selected && <div id={expandedId} className="tracking-row-expanded">
      {position ? <div className="tracking-row-position"><span>Position</span><strong>{coords(position).map(value=>value.toFixed(5)).join(", ")}</strong></div>
        : <p className="tracking-selected-notice">{positionMessage(vehicle)}</p>}
      {following && !canFollow && <p className="tracking-selected-notice" role="status">Follow paused while waiting for a fresh GPS position.</p>}
      <div className="tracking-selected-actions">
        <Button variant={following?"primary":"secondary"} aria-pressed={following} onClick={onFollow}
          aria-describedby={!following&&!canFollow?"tracking-follow-hint":undefined} disabled={!following && !canFollow}><Navigation size={15} aria-hidden="true"/>Follow Vehicle</Button>
        {!following&&!canFollow && <span className="sr-only" id="tracking-follow-hint">{followHint}</span>}
        <Button onClick={onDetails}>Vehicle Details</Button>
        {/* Inside the selected card so selection never resizes the map canvas. */}
        {playbackTo && <Link className="ds-button" to={playbackTo}>Open Vehicle Playback</Link>}
        {/* WC-15 D-26: the selected vehicle opens its own workspace directly. */}
        {playbackTo && <Link className="ds-button" to={`/vehicles?vehicle=${encodeURIComponent(vehicle.id)}`}>Vehicle Workspace</Link>}
        {/* FLT-24: share this vehicle's live location; permissions are enforced by the sharing section and the API. */}
        {sharingTo && <Link className="ds-button" to={sharingTo}>Location Sharing</Link>}
      </div>
    </div>}
  </article>;
}

function VehicleDetailsDialog({ vehicle, business, dialogRef, onClose, onRecenter }) {
  const position = vehicle.position;
  return <dialog className="tracking-vehicle-dialog" ref={dialogRef} aria-labelledby="tracking-details-title" onClose={onClose}>
      <header><div><p>Vehicle Details</p><h2 id="tracking-details-title">{nameOf(vehicle)}</h2></div><Button autoFocus onClick={()=>dialogRef.current.close()}>Close Details</Button></header>
      <div className="tracking-details-body">
        <VehicleStatuses vehicle={vehicle} installation/>
        <dl className="tracking-detail-fields">
          <div><dt>Registration Number</dt><dd>{vehicle.registrationNumber || "Unavailable"}</dd></div>
          <div><dt>Make and Model</dt><dd>{modelOf(vehicle)}</dd></div>
          <div><dt>Lifecycle</dt><dd><StatusBadge domain="lifecycle" status={vehicle.status}/></dd></div>
          <div><dt>GPS Installation</dt><dd>{installed(vehicle)?"Installed":"Not installed"}</dd></div>
          <div><dt>GPS Device ID</dt><dd>{vehicle.traccarDeviceId ?? "Unavailable"}</dd></div>
          <div><dt>Last GPS Fix</dt><dd>{formatTimestamp(position?.fixTime)}</dd></div>
          <div><dt>Last Updated</dt><dd>{formatTimestamp(vehicle.lastUpdate)}</dd></div>
          <div><dt>Position</dt><dd>{position?coords(position).map(value=>value.toFixed(5)).join(", "):"Unavailable"}</dd></div>
          {business&&<><div><dt>Group</dt><dd>{vehicle.groupName || "Ungrouped"}</dd></div>
            <div><dt>Driver</dt><dd>{vehicle.driverName || "Unassigned"}</dd></div>
            <div><dt>Fleet Number</dt><dd>{vehicle.fleetNumber || "Unspecified"}</dd></div></>}
        </dl>
        {installed(vehicle) && <section className="grid gap-2" aria-labelledby="tracking-telemetry-title">
          <h3 id="tracking-telemetry-title" className="font-semibold">Device Telemetry</h3>
          <VehicleTelemetryFacts vehicle={vehicle} omit={["lastValid"]} />
        </section>}
        {position && <details className="text-sm text-muted">
          <summary>Technical timing</summary>
          <dl className="tracking-detail-fields">
            <div><dt>Device Reported Time</dt><dd>{formatTimestamp(position.deviceTime)}</dd></div>
            <div><dt>Server Receipt Time</dt><dd>{formatTimestamp(position.serverTime)}</dd></div>
          </dl>
        </details>}
        {!position && <p>{positionMessage(vehicle)}</p>}
        <Button disabled={!position} onClick={()=>{dialogRef.current.close();onRecenter();}}>Recenter</Button>
      </div>
    </dialog>
}

function Fences({ fences }) {
  return fences.map(fence => {
    const geometry = fence.geometry;
    const props = {pathOptions:{color:fence.enabled?"#9772ee":"#8492a6",dashArray:"6 5",fillOpacity:.14,weight:2},
      children:<Tooltip sticky>{fence.name}{!fence.enabled?" (Disabled)":""}</Tooltip>};
    if (geometry?.type==="circle") return <Circle key={fence.id} center={geometry.center} radius={geometry.radius} {...props}/>;
    if (geometry?.type==="polygon") return <Polygon key={fence.id} positions={geometry.vertices} {...props}/>;
    return null;
  });
}

function FleetSummary({vehicles,loaded,positionUnavailable}) {
  const online = vehicles.filter(vehicle=>connectivity(vehicle)==="online").length;
  const offline = vehicles.filter(vehicle=>connectivity(vehicle)==="offline").length;
  const unknown = vehicles.filter(vehicle=>connectivity(vehicle)==="unknown").length;
  const motions = vehicles.map(vehicle=>motionStatus(vehicle)[0]);
  const metrics = [
    ["Total Vehicles",vehicles.length,CarFront,"info"],["GPS Online",online,Wifi,"positive"],["GPS Offline",offline,WifiOff,"negative"],
    ["Unknown Connectivity",unknown,CircleHelp,"neutral"],["Moving",motions.filter(value=>value==="Moving").length,Play,"positive"],
    ["Idle",motions.filter(value=>value==="Idle").length,Pause,"caution"],["Stopped",motions.filter(value=>value==="Stopped").length,Activity,"info"],
  ];
  return <section aria-label="Fleet Summary" className="tracking-summary">
    {metrics.map(([label,value,Icon,tone],index)=><div key={label} className="tracking-metric" data-tone={tone}>
      <Icon size={19} aria-hidden="true"/><div><span>{label}</span><strong>{!loaded || (index>3&&positionUnavailable)?"—":number.format(value)}</strong></div>
    </div>)}
  </section>;
}

export default function LiveTrackingPage() {
  const { session } = useAuth();
  const brand = useBrand();
  const profile = session?.profile;
  return <TrackingWorkspace key={`${profile?.tenantId}:${profile?.id}`} personal={profile?.customerType==="personal"} brand={brand}/>;
}

export function TrackingWorkspace({personal,brand,vehicleId}) {
  const [automatic,setAutomatic] = useState(true);
  const {vehicles:records,loaded,error,positionError,lastSuccess,busy,refresh} = useLiveTracking(automatic);
  const mapIcons = useMapIcons(records.length);
  const vehicles = useMemo(() => {
    const scoped = vehicleId ? records.filter(vehicle => String(vehicle.id) === String(vehicleId)) : records;
    return error ? scoped.map(vehicle => ({...vehicle,positionDegraded:true})) : scoped;
  }, [records,error,vehicleId]);
  const [search,setSearch] = useState("");
  const [group,setGroup] = useState("");
  const [gps,setGps] = useState("");
  const [installation,setInstallation] = useState("");
  const [availability,setAvailability] = useState("");
  const [speedFilters,setSpeedFilters] = useState({minimum:"",maximum:"",fastestFirst:false});
  const [attentionFirst,setAttentionFirst] = useState(false);
  const [attention,setAttention] = useState(null);
  const [offset,setOffset] = useState(0);
  const [listOpen,setListOpen] = useState(!vehicleId);
  const [selection,setSelectedId] = useState(null);
  const selectedId = vehicleId ? vehicles[0]?.id : selection;
  const [command,setCommand] = useState(null);
  const [followId,setFollowId] = useState(null);
  const [pausedFollowId,setPausedFollowId] = useState(null);
  const [orientation,setOrientationState] = useState(()=>readPreference(ORIENTATION_KEY,"north")==="heading"?"heading":"north");
  const [clustering,setClusteringState] = useState(()=>readPreference(CLUSTER_KEY,"on")!=="off");
  const [bearing,setBearing] = useState(0);
  const [bearingSource,setBearingSource] = useState(null);
  const [leafletMap,setLeafletMap] = useState(null);
  const [layer,setLayer] = useState("street");
  const layerMenu = useRef(null);
  const layerName = layer.charAt(0).toUpperCase()+layer.slice(1);
  const [tileFailed,setTileFailed] = useState(false);
  const [tileRevision,setTileRevision] = useState(0);
  const [expanded,setExpanded] = useState(false);
  const [fenceMode,setFenceMode] = useState("selected");
  const [showDisabled,setShowDisabled] = useState(false);
  const [fenceState,setFenceState] = useState(null);
  const [fenceRevision,retryFences] = useState(0);
  const [clock,setClock] = useState(Date.now);
  const workspace = useRef(null);
  const fullscreenToggle = useRef(null);
  const detailsDialog = useRef(null);
  const detailsTrigger = useRef(null);
  const selectionDetailsFallback = useRef(null);
  const captureViewportScroll = useViewportScrollLock(expanded);


  useEffect(() => {
    const timer = setInterval(()=>setClock(Date.now()),5000);
    return ()=>clearInterval(timer);
  },[]);

  const attentionDay = applicationDay(clock);
  useEffect(() => {
    if (!attentionFirst) return;
    const controller = new AbortController();
    const from = applicationDayBoundary(attentionDay);
    const until = applicationDayBoundary(attentionDay, 1);
    // Confirmed incidents and recorded alerts load independently, so either can fall back to the other.
    const recorded = Promise.all(["critical", "warning"].map(severity =>
      tenantApi.get("/alerts/history", { params: { severity, from, until }, signal: controller.signal })
    )).then(responses => responses.every(({data}) => data.next == null && Array.isArray(data.items))
      ? { status:"ready", events:responses.flatMap(({data})=>data.items) } : { status:"limited", events:null },
    () => ({ status:"unavailable", events:null }));
    const incidents = tenantApi.get("/alerts/incidents/attention", { signal: controller.signal })
      .then(({data}) => Array.isArray(data?.vehicles) && !data.limited ? data.vehicles : null, () => null);
    void Promise.all([recorded, incidents]).then(([alerts, confirmed]) => {
      if (!controller.signal.aborted) setAttention({day:attentionDay, recorded:alerts.status, events:alerts.events, incidents:confirmed});
    });
    return () => controller.abort();
  }, [attentionFirst, attentionDay, lastSuccess]);

  const fencesRequested = fenceMode === "all" || (fenceMode === "selected" && selectedId != null);
  const shouldLoadFences = fencesRequested && fenceState?.revision !== fenceRevision;
  useEffect(() => {
    if (!shouldLoadFences) return;
    const controller = new AbortController();
    tenantApi.get("/alerts/settings",{signal:controller.signal})
      .then(({data})=>{if(!controller.signal.aborted)setFenceState({revision:fenceRevision,rows:data.fences ?? []});})
      .catch(()=>{if(!controller.signal.aborted)setFenceState({revision:fenceRevision,error:true,rows:[]});});
    return ()=>controller.abort();
  },[shouldLoadFences,fenceRevision]);

  const stopFollow = useCallback(()=>setFollowId(null),[]);
  // Manual pan, zoom or investigation pauses following; Resume Follow returns to the same vehicle (WC-01).
  const pauseFollow = useCallback(()=>setFollowId(current=>{ if (current!==null) setPausedFollowId(current); return null; }),[]);
  const setOrientation = useCallback(value=>{ setOrientationState(value); writePreference(ORIENTATION_KEY,value); },[]);
  const setClustering = useCallback(value=>{ setClusteringState(value); writePreference(CLUSTER_KEY,value?"on":"off"); },[]);
  useEffect(() => {
    const node = workspace.current;
    const onFullscreen = () => {
      if (!document.fullscreenElement || document.fullscreenElement !== node) {
        setExpanded(false);
        fullscreenToggle.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener("fullscreenchange",onFullscreen);
    return ()=>document.removeEventListener("fullscreenchange",onFullscreen);
  },[]);

  useEffect(() => {
    if (expanded) fullscreenToggle.current?.focus({ preventScroll: true });
  },[expanded]);

  function expandedKeys(event) {
    if (!expanded || event.target.closest?.(".tracking-vehicle-dialog")) return;
    if (event.key==="Escape" && !document.fullscreenElement) {
      event.preventDefault();
      void toggleFullscreen();
    }
    if (event.key==="Tab") {
      const controls = [...workspace.current.querySelectorAll('button:not(:disabled),summary,select,input,[tabindex="0"],a[href]')]
        .filter(element=>element.getClientRects().length);
      const first = controls[0], last = controls.at(-1);
      if (event.shiftKey && event.target===first) { event.preventDefault();last?.focus(); }
      if (!event.shiftKey && event.target===last) { event.preventDefault();first?.focus(); }
    }
  }

  async function toggleFullscreen() {
    if (expanded) {
      if (document.fullscreenElement===workspace.current) await document.exitFullscreen();
      else {setExpanded(false);requestAnimationFrame(()=>fullscreenToggle.current?.focus({ preventScroll: true }));}
      return;
    }
    captureViewportScroll();
    try { await workspace.current.requestFullscreen?.(); } catch { /* Use the in-page expanded view. */ }
    setExpanded(true);
  }

  const activeGroup = group==="ungrouped" || vehicles.some(vehicle=>vehicle.groupId===group) ? group : "";
  const positionUnavailable = Boolean(positionError||error);
  const eligible = useMemo(()=>vehicles.filter(vehicle=>
    (!activeGroup || (vehicle.groupId ?? "ungrouped")===activeGroup) &&
    (!gps || connectivity(vehicle)===gps) &&
    (!installation || installed(vehicle)===(installation==="installed")) &&
    (!availability || positionUnavailable || Boolean(vehicle.position)===(availability==="located"))
  ),[activeGroup,availability,gps,installation,positionUnavailable,vehicles]);
  const located = useMemo(()=>eligible.filter(vehicle=>vehicle.position),[eligible]);
  const query = search.trim().toLowerCase();
  const matching = eligible.filter(vehicle=>!query || [
    vehicle.name,vehicle.registrationNumber,vehicle.make,vehicle.model,vehicle.fleetNumber,vehicle.groupName,vehicle.driverName,
  ].some(value=>String(value??"").toLowerCase().includes(query)));
  const {minimum,maximum,fastestFirst} = speedFilters;
  const invalidRange = [minimum,maximum].some(value=>value!=="" && (!Number.isFinite(Number(value)) || Number(value)<0)) ||
    (minimum!=="" && maximum!=="" && Number(minimum)>Number(maximum));
  const speedMatches = positionUnavailable || invalidRange || (minimum==="" && maximum==="" && !fastestFirst)
    ? matching : filterAndSortBySpeed(matching,speedFilters,clock);
  const attentionResult = attention?.day === attentionDay ? attention : null;
  const filtered = attentionFirst && attentionResult && (attentionResult.incidents || attentionResult.events)
    ? orderByNeedsAttention(speedMatches, attentionResult.incidents, attentionResult.events, clock) : speedMatches;
  const incidentByVehicle = new Map((attentionFirst && attentionResult?.incidents || []).map(row=>[String(row.vehicleId),row]));
  const start = Math.min(offset,Math.max(0,(Math.ceil(filtered.length/PAGE_SIZE)-1)*PAGE_SIZE));
  const pageVehicles = filtered.slice(start,start+PAGE_SIZE);
  const selected = vehicles.find(vehicle=>vehicle.id===selectedId);
  const selectedInFilters = eligible.find(vehicle=>vehicle.id===selectedId);
  const selectedVisible = Boolean(selected && listOpen && pageVehicles.some(vehicle=>vehicle.id===selected.id));
  const freshnessClock = Math.max(clock, Date.parse(lastSuccess ?? "") || 0);
  const canFollow = Boolean(selectedInFilters?.position && !positionUnavailable && freshPosition(selectedInFilters.position,freshnessClock));
  const following = followId!==null && selectedInFilters?.id===followId;
  const followedPosition = following&&canFollow?selected.position:null;
  const followCourse = following&&canFollow?direction(selected):null;
  const headingUp = orientation==="heading" && Boolean(followedPosition);
  // Heading-up turns the map only for a reliable heading beyond a small hysteresis and holds the last bearing while
  // stationary or when the heading is unreliable. North-up and stopped following always return to 0°.
  if (bearingSource?.position !== followedPosition || bearingSource?.headingUp !== headingUp) {
    setBearingSource({position:followedPosition,headingUp});
    setBearing(current => headingUp ? nextMapBearing(current, followCourse) : Math.round(current/360)*360);
  }
  const shownBearing = headingUp ? bearing : Math.round(bearing/360)*360;
  const pausedVehicle = pausedFollowId!==null && followId===null ? eligible.find(vehicle=>vehicle.id===pausedFollowId) : null;
  const overlays = fenceMode==="hidden" ? [] : (fenceState?.rows ?? []).filter(fence=>
    (showDisabled || fence.enabled) && (fenceMode==="all" || (selected && fence.vehicles?.some(id=>String(id)===String(selected.id)))));

  // fromMarker: chosen on the map; with clustering the marker moves out of the cluster layer and reopens its popup.
  const [popupFor,setPopupFor] = useState(null);
  const popupOpened = useCallback(()=>setPopupFor(null),[]);
  const select = useCallback((vehicle,toggle=false,fromMarker=false)=>{
    setSelectedId(previous=>toggle&&previous===vehicle.id?null:vehicle.id);
    setPopupFor(fromMarker?vehicle.id:null);
    setFollowId(null);
    setPausedFollowId(null);
    if (vehicle.position && (!toggle || selectedId!==vehicle.id)) setCommand({points:[coords(vehicle.position)],zoom:16});
  },[selectedId]);
  const openDetails = useCallback(trigger=>{
    detailsTrigger.current=trigger;
    if (!detailsDialog.current?.open) detailsDialog.current?.showModal();
  },[]);
  const restoreDetailsFocus = useCallback(()=>{
    if (detailsTrigger.current?.isConnected) detailsTrigger.current.focus();
    else selectionDetailsFallback.current?.focus();
  },[]);
  const title = personal?"My Vehicle Tracking":"Live Fleet Tracking";
  const roster = personal?"My Vehicles":"Fleet Vehicles";
  const filterCount = [activeGroup,gps,availability,installation,minimum || maximum].filter(Boolean).length;
  const filtersActive = Boolean(query||filterCount||fastestFirst||attentionFirst);
  const mapEmpty = positionUnavailable ? "GPS positions are unavailable."
    : !vehicles.length ? "No vehicles are available for tracking."
    : !vehicles.some(installed) ? "No vehicles have GPS installed."
    : selectedInFilters ? positionMessage(selectedInFilters)
    : filterCount ? "No GPS positions match the map filters."
    : vehicles.some(vehicle=>vehicle.positionRejected) ? "No valid GPS positions are available."
    : "No GPS positions have been reported yet.";

  function changeLayer(value) {
    if (layer===value) return;
    setTileFailed(false);
    setLayer(value);
  }

  function clearFilters() {
    setSearch("");setGroup("");setGps("");setInstallation("");setAvailability("");setSpeedFilters({minimum:"",maximum:"",fastestFirst:false});setAttentionFirst(false);setAttention(null);setOffset(0);
  }

  function filter(set) {
    return value=>{set(value);setOffset(0);};
  }

  const Layout = vehicleId ? "div" : TenantLayout;
  const Container = vehicleId ? "section" : "main";
  return <Layout {...(!vehicleId && {title:personal?"My Tracking":title})}>
    <Container className="tracking-workspace">
      <CustomerPageHeader title={title} description={personal?"Locate your vehicles and review their latest reported GPS information.":"Locate fleet vehicles and review their latest reported GPS information."}>
        <div className="tracking-refresh customer-dashboard-actions ds-toolbar">
          <div className="analysis-freshness" aria-live="polite"><Clock3 size={16} aria-hidden="true"/><div>
            <span>Last Successful Refresh</span><time dateTime={lastSuccess ?? undefined}>{lastSuccess?formatTimestamp(lastSuccess):"Awaiting Data"}</time>
          </div></div>
          <label className="tracking-auto"><input type="checkbox" role="switch" checked={automatic} onChange={event=>setAutomatic(event.target.checked)}/>Auto Refresh <small>{automatic?"15 seconds":"Paused"}</small></label>
          <RefreshButton busy={busy} onRefresh={() => void refresh()} />
        </div>
      </CustomerPageHeader>

      {!vehicleId && <FleetSummary vehicles={vehicles} loaded={loaded} positionUnavailable={positionUnavailable}/>}
      <p className="tracking-scope">{vehicleId ? "Selected vehicle" : "All authorized vehicles"}{loaded&&!positionUnavailable?` · ${formatCount(vehicles.filter(vehicle=>vehicle.position).length,"vehicle with a GPS position","vehicles with GPS positions")} · ${formatCount(vehicles.filter(vehicle=>!vehicle.position).length,"vehicle without a GPS position","vehicles without GPS positions")}`:""}.</p>
      {(error||positionError) && <p role="alert" className="tracking-warning">{error||positionError}{error&&loaded?" Showing the last successful vehicle data.":""}</p>}

      <div className="tracking-grid" ref={workspace} data-roster={listOpen} data-expanded={expanded}
        role={expanded?"dialog":undefined} aria-label={expanded?"Expanded Tracking Workspace":undefined} aria-modal={expanded||undefined} onKeyDown={expandedKeys}>
        <section id="tracking-vehicle-panel" className="tracking-roster" aria-label={roster} hidden={!listOpen}>
          <div className="tracking-roster-header">
            <h2>{roster}{loaded?` (${number.format(filtered.length)})`:""}</h2>
            <SearchField label="Search tracking vehicles" placeholder={personal?"Search my vehicles…":"Search fleet vehicles…"} value={search} onChange={filter(setSearch)}/>
            {!personal && <details className="tracking-roster-filters"><summary>Filters{filterCount ? ` (${filterCount} active)` : ""}</summary><div className="tracking-filters">
              <FleetGroupFilter vehicles={vehicles} value={activeGroup} onChange={filter(setGroup)}/>
              <select className="field-control" aria-label="GPS status" value={gps} onChange={event=>filter(setGps)(event.target.value)}>
                <option value="">All GPS Statuses</option><option value="online">Online</option><option value="offline">Offline</option><option value="unknown">Unknown</option>
              </select>
              <select className="field-control" aria-label="GPS installation" value={installation} onChange={event=>filter(setInstallation)(event.target.value)}>
                <option value="">Any Installation</option><option value="installed">GPS Installed</option><option value="missing">GPS Not Installed</option>
              </select>
              <select className="field-control" aria-label="Position availability" value={availability} disabled={positionUnavailable} onChange={event=>filter(setAvailability)(event.target.value)}>
                <option value="">All Positions</option><option value="located">With GPS Position</option><option value="missing">Without GPS Position</option>
              </select>
              {["minimum","maximum"].map(bound=><label key={bound} className="ds-field">{bound==="minimum"?"Minimum speed (km/h)":"Maximum speed (km/h)"}
                <input className="field-control" type="number" min="0" step="any" value={speedFilters[bound]}
                  disabled={positionUnavailable} aria-invalid={invalidRange || undefined}
                  onChange={event=>filter(setSpeedFilters)({...speedFilters,[bound]:event.target.value})} />
              </label>)}
              {invalidRange&&<p role="status">Enter a non-negative speed range with the minimum at or below the maximum.</p>}
              <label className="ds-field">Roster order<select className="field-control" value={attentionFirst ? "alerts" : fastestFirst ? "speed" : "default"} onChange={event=>{
                const order=event.target.value;
                setAttention(null);
                setAttentionFirst(order==="alerts");
                filter(setSpeedFilters)({...speedFilters,fastestFirst:order==="speed"});
              }}>
                <option value="default">Default order</option><option value="speed">Fastest first</option><option value="alerts">Needs attention first</option>
              </select></label>
            </div></details>}
            {filtersActive && <Button onClick={clearFilters}>Clear Filters</Button>}
          </div>
          {attentionFirst && <p className="text-sm text-muted" role="status">{
            !attentionResult ? "Loading active incidents and today's alerts…" :
              !attentionResult.incidents && !attentionResult.events ? (attentionResult.recorded === "limited"
                ? "Active incidents are unavailable and there are too many alerts to order the roster. Review Alerts for the full history."
                : "Attention ordering is unavailable. Use Refresh to retry.") :
              !attentionResult.incidents ? "Active incidents are unavailable. Ordered by today's recorded critical alerts, then warnings." :
              attentionResult.recorded === "ready" ? "Confirmed active incidents first by configured severity, then today's recorded critical alerts and warnings. GPS status is shown separately." :
              "Confirmed active incidents first by configured severity. Too many recorded alerts today to order the remaining vehicles; review Alerts for the full history."
          }</p>}
          <div className="tracking-roster-scroll" tabIndex={0} role="region" aria-label="Scrollable Vehicle Roster">
            {busy&&!loaded ? <StateNotice loading>Loading vehicles…</StateNotice> : !loaded&&error ? <StateNotice>Unable to display vehicles. Use Refresh to retry.</StateNotice> :
              !filtered.length ? <StateNotice>{filtersActive?"No vehicles match your search or filters.":personal?
                `No vehicles available for tracking yet. Contact ${brand?.display_name || "SNA Technologies"} to register your first vehicle.`:"No fleet vehicles available for tracking yet."}</StateNotice> :
              pageVehicles.map(vehicle=><TrackingVehicleRow key={vehicle.id} vehicle={vehicle} selected={selectedId===vehicle.id}
                incident={incidentByVehicle.get(String(vehicle.id))}
                following={following&&selected?.id===vehicle.id} canFollow={canFollow} onSelect={()=>select(vehicle,true)}
                onFollow={()=>{setPausedFollowId(null);setFollowId(following?null:vehicle.id);}} onDetails={event=>openDetails(event.currentTarget)}
                playbackTo={vehicleId?null:`/vehicles?vehicle=${vehicle.id}&section=playback`}
                sharingTo={vehicleId?null:`/vehicles?vehicle=${vehicle.id}&section=sharing`}
                iconKey={mapIcons.get(String(vehicle.id))}/>)}
          </div>
          {selected&&!selectedVisible&&<div className="tracking-selection-notice">
            <span>Selected: <strong>{nameOf(selected)}</strong></span>
            <Button ref={selectionDetailsFallback} onClick={event=>openDetails(event.currentTarget)}>Vehicle Details</Button>
          </div>}
          {filtered.length>PAGE_SIZE && <div className="tracking-paging"><Pagination label="Vehicle Results" pageData={{offset:start,limit:PAGE_SIZE,total:filtered.length}} onOffsetChange={setOffset}/></div>}
        </section>

        <section className="tracking-surface" aria-label={personal?"My Vehicles on Map":"Fleet Tracking Map"}>
          <div className="tracking-toolbar fleet-map-toolbar">
            {/* FLT-35: four base layers sit in a compact menu, like Map Options, so the toolbar stays on one line. */}
            <details ref={layerMenu} className="tracking-overlay-control tracking-layer-control">
              <summary aria-label={`Map layer: ${layerName}`}><MapIcon size={15} aria-hidden="true"/>{layerName}</summary>
              <div><MapLayerButtons className="tracking-layer" layer={layer} onChange={value=>{changeLayer(value);if(layerMenu.current)layerMenu.current.open=false;}} /></div>
            </details>
            <Button onClick={()=>{stopFollow();setPausedFollowId(null);setCommand({points:located.map(vehicle=>coords(vehicle.position)),zoom:15});}} disabled={!located.length} aria-describedby={!located.length?"tracking-fit-hint":undefined}><Users size={15} aria-hidden="true"/>Show All Vehicles</Button>
            <Button onClick={()=>setCommand({points:[coords(selectedInFilters.position)],zoom:16})} disabled={!selectedInFilters?.position} title="Recenter selected vehicle" aria-describedby={!selectedInFilters?.position?"tracking-recenter-hint":undefined}><Crosshair size={15} aria-hidden="true"/>Recenter</Button>
            {/* WC-01: orientation and grouping live in one compact menu so the toolbar stays on one line and the map keeps its height. */}
            <details className="tracking-overlay-control tracking-map-options">
              <summary aria-label={`Map options: ${orientation==="heading"?"Heading Up":"North Up"}${clustering?", nearby vehicles grouped":""}`}>
                <CompassIcon size={15} aria-hidden="true"/>{orientation==="heading"?"Heading Up":"North Up"}</summary>
              <div>
                <div className="enterprise-map-layers tracking-orientation" role="group" aria-label="Map orientation">
                  <Button variant={orientation==="north"?"primary":"secondary"} aria-pressed={orientation==="north"} onClick={()=>setOrientation("north")}>North Up</Button>
                  <Button variant={orientation==="heading"?"primary":"secondary"} aria-pressed={orientation==="heading"} onClick={()=>setOrientation("heading")}
                    title="Turns the map to the followed vehicle's direction of travel"><CompassIcon size={15} aria-hidden="true"/>Heading Up</Button>
                </div>
                <p className="text-muted">Heading Up turns the map with the followed vehicle. Moving the map returns to North Up; Resume Follow restores it.</p>
                <label className="tracking-cluster-toggle"><input type="checkbox" checked={clustering} onChange={event=>setClustering(event.target.checked)}/>Group Nearby Vehicles</label>
              </div>
            </details>
            <details className="tracking-overlay-control tracking-geofence-control">
              <summary><Layers size={15} aria-hidden="true"/>Geofences ({overlays.length})</summary>
              <div><label className="ds-field">Visibility<select className="field-control" value={fenceMode} onChange={event=>setFenceMode(event.target.value)}>
                <option value="hidden">Hide Geofences</option><option value="selected">Selected Vehicle's Geofences</option>{!vehicleId && <option value="all">All Loaded Geofences</option>}
              </select></label><label><input type="checkbox" checked={showDisabled} onChange={event=>setShowDisabled(event.target.checked)}/> Show Disabled Geofences</label>
              {fencesRequested && (!fenceState || shouldLoadFences) && <span role="status">Loading geofences…</span>}
              {fencesRequested && (fenceState?.rows.length ?? 0)>=500 && <p role="status">The server returned its limit of 500 geofences. Additional geofences may exist, including for the selected vehicle.</p>}
              {fencesRequested && fenceState?.error && <><span role="status">Geofences unavailable.</span><Button onClick={()=>retryFences(value=>value+1)}>Retry Geofences</Button></>}
              </div>
            </details>
            <Button aria-controls="tracking-vehicle-panel" aria-expanded={listOpen} onClick={()=>setListOpen(value=>!value)}><List size={15} aria-hidden="true"/>{listOpen?"Collapse Vehicle List":"Expand Vehicle List"}</Button>
            <Button ref={fullscreenToggle} className="tracking-fullscreen" onClick={()=>void toggleFullscreen()} aria-label={expanded?"Exit Fullscreen":"Fullscreen"} aria-pressed={expanded} title={expanded?"Exit Fullscreen":"Fullscreen"}>
              {expanded?<Minimize size={17} aria-hidden="true"/>:<Maximize size={17} aria-hidden="true"/>}</Button>
          </div>

          <span className="sr-only" id="tracking-fit-hint">No usable vehicle positions are available to fit.</span>
          <span className="sr-only" id="tracking-recenter-hint">Select a vehicle with a valid position to recenter.</span>
          <div className="tracking-map fleet-map" data-layer={layer} onClick={event=>{if(event.target.closest(".leaflet-control-zoom"))stopFollow();}}>
            <RotatingMapFrame bearing={shownBearing} rotated={headingUp} map={leafletMap} onManualExit={pauseFollow}
              overlay={<>
                <Compass bearing={shownBearing} headingUp={headingUp} onResetNorth={()=>setOrientation("north")}/>
                {selectedInFilters?.traccarDeviceId!=null && <TrackingTelemetryPanel vehicle={selectedInFilters} name={nameOf(selectedInFilters)}/>}
                {pausedVehicle && <div className="tracking-resume-follow"><Button variant="primary" onClick={()=>{
                  setPausedFollowId(null);setFollowId(pausedVehicle.id);
                }} disabled={!(pausedVehicle.id===selectedInFilters?.id && canFollow)}><LocateFixed size={15} aria-hidden="true"/>Resume Follow · {nameOf(pausedVehicle)}</Button></div>}
              </>}>
            <MapContainer center={DEFAULT_CENTER} zoom={11} scrollWheelZoom className="h-full w-full">
              <MapRotationBridge rotated={headingUp} onMap={setLeafletMap}/>
              <EnterpriseTileLayer layer={layer} revision={tileRevision} onTileError={()=>setTileFailed(true)} />
              <MapCamera located={located} command={command} following={followedPosition} onStop={pauseFollow}/>
              <Fences fences={overlays}/>
              {selectedInFilters?.position && <SelectedTrail key={JSON.stringify([selectedInFilters.id,selectedInFilters.traccarDeviceId,selectedInFilters.gpsInstalledAt])} vehicle={selectedInFilters} />}
              {/* With clustering, the selected vehicle is drawn outside the cluster layer so it is never grouped. Without it,
                  one keyed list keeps each Leaflet marker (and its open popup) when the selection changes. */}
              {clustering && located.length>1 ? <>
                {located.filter(vehicle=>vehicle.id===selectedId).map(vehicle=><VehicleMarker key={vehicle.id} vehicle={vehicle} selected onSelect={select}
                  iconKey={mapIcons.get(String(vehicle.id))} glide openPopup={popupFor===vehicle.id} onPopupOpened={popupOpened}/>)}
                <VehicleClusterLayer>{located.filter(vehicle=>vehicle.id!==selectedId).map(vehicle=><VehicleMarker key={vehicle.id} vehicle={vehicle} selected={false} onSelect={select}
                  iconKey={mapIcons.get(String(vehicle.id))} glide={located.length<=GLIDE_LIMIT}/>)}</VehicleClusterLayer>
              </> : located.map(vehicle=><VehicleMarker key={vehicle.id} vehicle={vehicle} selected={vehicle.id===selectedId} onSelect={select}
                  iconKey={mapIcons.get(String(vehicle.id))} glide={vehicle.id===selectedId||located.length<=GLIDE_LIMIT}/>)}
            </MapContainer>
            </RotatingMapFrame>
            {tileFailed && <div className="tracking-tile-warning" role="status">Map tiles could not load. Vehicle information is still available.
              <Button onClick={()=>{setTileFailed(false);setTileRevision(value=>value+1);}}>Retry Tiles</Button></div>}
            {loaded&&!located.length && <div className="tracking-map-empty" role="status"><MapPin size={18} aria-hidden="true"/><div><strong>{mapEmpty}</strong><p>Default map view. No vehicle location is shown.</p></div></div>}
          </div>
          <div className="tracking-map-caption">
            {vehicleId && selected && <Button disabled={!following && !canFollow} onClick={() => setFollowId(following ? null : selected.id)}>
              {following ? "Stop Following" : pausedVehicle ? "Resume Follow" : "Follow Vehicle"}
            </Button>}
            <span title={`Search, paging and list collapse leave map markers visible. Markers glide between recorded fixes and stop on the latest one.${headingUp?" Heading up: moving the map returns to north up.":""}`}>{formatCount(located.length,positionUnavailable?"last known vehicle":"located vehicle")}{headingUp?" · Heading up":""}</span>
            {selected&&!selectedVisible&&!listOpen&&<div className="tracking-selection-notice"><span>Selected: <strong>{nameOf(selected)}</strong></span>
              <Button ref={selectionDetailsFallback} onClick={event=>openDetails(event.currentTarget)}>Vehicle Details</Button></div>}
            <span role="status">{following?(canFollow?"Following Vehicle":"Follow Paused"):""}</span></div>
        </section>
      </div>
      {selected&&<VehicleDetailsDialog vehicle={selected} business={!personal} dialogRef={detailsDialog} onClose={restoreDetailsFocus}
        onRecenter={()=>setCommand({points:[coords(selected.position)],zoom:16})}/>}
    </Container>
  </Layout>;
}
