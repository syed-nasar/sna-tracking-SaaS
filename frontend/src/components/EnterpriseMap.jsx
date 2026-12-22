import { useEffect, useRef, useState } from "react";
import { Crosshair, Maximize, Minimize } from "lucide-react";
import { MapContainer, TileLayer, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { Button } from "./WorkspaceUi";
import useViewportScrollLock from "./use-viewport-scroll-lock";
import "./enterprise-map.css";

// FLT-35: every layer comes from a provider the map already used (OpenStreetMap and Esri ArcGIS Online basemaps),
// so no new vendor, key or paid service is introduced. Hybrid is the Esri imagery with the Esri reference labels
// overlay; Terrain is the Esri World Topographic basemap. Esri basemap terms apply to the Esri layers.
const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services";
const ESRI_IMAGERY_ATTRIBUTION = "Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community";
const MAP_LAYERS = [
  { key: "street", label: "Street", tiles: [{ url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }] },
  { key: "satellite", label: "Satellite", tiles: [{ url: `${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`,
    attribution: ESRI_IMAGERY_ATTRIBUTION }] },
  { key: "hybrid", label: "Hybrid", tiles: [{ url: `${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`,
    attribution: ESRI_IMAGERY_ATTRIBUTION },
  { url: `${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`, overlay: true,
    attribution: "Labels: Esri, HERE, Garmin, and the GIS User Community" }] },
  { key: "terrain", label: "Terrain", tiles: [{ url: `${ESRI}/World_Topo_Map/MapServer/tile/{z}/{y}/{x}`,
    attribution: "Source: Esri, HERE, Garmin, Intermap, USGS, FAO, NPS, NRCAN, &copy; OpenStreetMap contributors, and the GIS User Community" }] },
];
const LAYER_BY_KEY = new Map(MAP_LAYERS.map(entry => [entry.key, entry]));

function fitMapToPoints(map, points, expanded = false) {
  const validPoints = points.filter(point =>
    Array.isArray(point) && point.length === 2 && point.every(Number.isFinite));
  if (validPoints.length === 1) map.setView(validPoints[0], 15, { animate: false });
  else if (validPoints.length > 1) {
    const padding = expanded ? [8, 8] : [16, 16];
    map.fitBounds(validPoints, { padding, maxZoom: 17, animate: false });
  }
}

function boundsContainPoints(bounds, points) {
  const validPoints = points.filter(point =>
    Array.isArray(point) && point.length === 2 && point.every(Number.isFinite));
  return validPoints.length > 0 && validPoints.every(point => bounds.contains(point));
}

export function MapLayerButtons({ layer, onChange, className = "" }) {
  return <div className={`enterprise-map-layers ${className}`} role="group" aria-label="Map layer">
    {MAP_LAYERS.map(entry => <Button key={entry.key} className="enterprise-map-layer-button"
      variant={layer === entry.key ? "primary" : "secondary"} aria-pressed={layer === entry.key}
      onClick={() => onChange(entry.key)}>{entry.label}</Button>)}
  </div>;
}

export function EnterpriseTileLayer({ layer, revision = 0, onTileError }) {
  const entry = LAYER_BY_KEY.get(layer) ?? MAP_LAYERS[0];
  const eventHandlers = onTileError ? { tileerror: onTileError } : undefined;
  return <>{entry.tiles.map((tile, index) => <TileLayer key={`${entry.key}:${index}:${revision}`} url={tile.url}
    attribution={tile.attribution} zIndex={tile.overlay ? 2 : 1} maxZoom={19}
    className={tile.overlay ? "enterprise-tiles enterprise-tiles-labels" : `enterprise-tiles enterprise-tiles-${entry.key}`}
    eventHandlers={eventHandlers} />)}</>;
}

function MapCommands({ fitPoints, initialBounds, fitRequest, fitKey, followPoint, follow, followCentered, onManualViewport, expanded }) {
  const map = useMap();
  const latestFitPoints = useRef(fitPoints);
  const latestExpanded = useRef(expanded);
  const initialFitPoints = useRef(initialBounds);
  const priorRequest = useRef(fitRequest);
  const priorFitKey = useRef(fitKey);
  const priorExpanded = useRef(expanded);
  const initialFitDone = useRef(false);
  const userControlledViewport = useRef(false);

  useEffect(() => {
    latestFitPoints.current = fitPoints;
  }, [fitPoints]);

  useEffect(() => {
    latestExpanded.current = expanded;
  }, [expanded]);

  useEffect(() => {
    initialFitPoints.current = initialBounds;
  }, [initialBounds]);

  useEffect(() => {
    const container = map.getContainer();
    let frame;
    const markUserControlled = () => { userControlledViewport.current = true; };
    const markKeyboardViewportControl = event => {
      if (["ArrowDown", "ArrowLeft", "ArrowRight", "ArrowUp", "+", "-", "="].includes(event.key)) {
        markUserControlled();
      }
    };
    const markZoomControlPointer = event => {
      if (event.target.closest(".leaflet-control-zoom")) markUserControlled();
    };
    const markTouchViewportControl = event => {
      if (event.touches.length > 1) markUserControlled();
    };
    const invalidate = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const points = initialFitDone.current || !initialFitPoints.current?.length
          ? latestFitPoints.current : initialFitPoints.current;
        const pointsWereVisible = boundsContainPoints(map.getBounds(), points);
        map.invalidateSize({ pan: false });
        map.eachLayer(layer => {
          if (typeof layer.redraw === "function") layer.redraw();
        });
        initialFitDone.current = true;
        const pointsNoLongerFit = pointsWereVisible && !boundsContainPoints(map.getBounds(), points);
        if (!userControlledViewport.current || pointsNoLongerFit) {
          fitMapToPoints(map, points, latestExpanded.current);
        }
      });
    };
    const observer = new ResizeObserver(invalidate);
    map.on("dragend", markUserControlled);
    container.addEventListener("pointerdown", markZoomControlPointer);
    container.addEventListener("wheel", markUserControlled, { passive: true });
    container.addEventListener("dblclick", markUserControlled);
    container.addEventListener("keydown", markKeyboardViewportControl);
    container.addEventListener("touchmove", markTouchViewportControl, { passive: true });
    observer.observe(container);
    invalidate();
    return () => {
      observer.disconnect();
      map.off("dragend", markUserControlled);
      container.removeEventListener("pointerdown", markZoomControlPointer);
      container.removeEventListener("wheel", markUserControlled);
      container.removeEventListener("dblclick", markUserControlled);
      container.removeEventListener("keydown", markKeyboardViewportControl);
      container.removeEventListener("touchmove", markTouchViewportControl);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [map]);

  useEffect(() => {
    if (priorFitKey.current === fitKey) return;
    priorFitKey.current = fitKey;
    fitMapToPoints(map, latestFitPoints.current, expanded);
  }, [expanded, fitKey, map]);

  useEffect(() => {
    if (priorRequest.current === fitRequest) return;
    priorRequest.current = fitRequest;
    userControlledViewport.current = false;
    fitMapToPoints(map, latestFitPoints.current, expanded);
  }, [expanded, fitRequest, map]);

  useEffect(() => {
    if (priorExpanded.current === expanded) return undefined;
    priorExpanded.current = expanded;
    if (userControlledViewport.current) return undefined;
    const frame = requestAnimationFrame(() => {
      map.invalidateSize({ pan: false });
      map.eachLayer(layer => {
        if (typeof layer.redraw === "function") layer.redraw();
      });
      fitMapToPoints(map, latestFitPoints.current, expanded);
    });
    return () => cancelAnimationFrame(frame);
  }, [expanded, map]);

  useEffect(() => {
    if (!onManualViewport) return;
    const container = map.getContainer();
    const onKey = event => {
      if (["ArrowUp","ArrowDown","ArrowLeft","ArrowRight","+","-","="].includes(event.key)) onManualViewport();
    };
    const onControl = event => {
      if (event.target.closest(".leaflet-control-zoom")) onManualViewport();
    };
    const onTouch = event => { if (event.touches.length > 1) onManualViewport(); };
    map.on("dragstart boxzoomstart dblclick",onManualViewport);
    container.addEventListener("wheel",onManualViewport,{passive:true});
    container.addEventListener("touchstart",onTouch,{passive:true});
    container.addEventListener("keydown",onKey);
    container.addEventListener("click",onControl,true);
    return () => {
      map.off("dragstart boxzoomstart dblclick",onManualViewport);
      container.removeEventListener("wheel",onManualViewport);
      container.removeEventListener("touchstart",onTouch);
      container.removeEventListener("keydown",onKey);
      container.removeEventListener("click",onControl,true);
    };
  },[map,onManualViewport]);

  const followLatitude = Array.isArray(followPoint) ? followPoint[0] : null;
  const followLongitude = Array.isArray(followPoint) ? followPoint[1] : null;

  useEffect(() => {
    if (follow && Number.isFinite(followLatitude) && Number.isFinite(followLongitude)) {
      const point = [followLatitude,followLongitude];
      // WC-02: centred following keeps the moving playback marker in the middle of the map frame by frame.
      if (followCentered) { map.panTo(point,{animate:false}); return; }
      const pixel = map.latLngToContainerPoint(point);
      const {x,y} = map.getSize();
      if (pixel.x < x*0.2 || pixel.x > x*0.8 || pixel.y < y*0.2 || pixel.y > y*0.8) {
        map.panTo(point,{animate:!window.matchMedia("(prefers-reduced-motion: reduce)").matches,duration:0.25});
      }
    }
  }, [follow, followCentered, followLatitude, followLongitude, map]);

  return null;
}

export default function EnterpriseMap({
  label = "Map",
  center = [24.8607, 67.0011],
  zoom = 12,
  initialBounds,
  fitPoints = [],
  fitKey = "",
  followPoint = null,
  follow = false,
  followCentered = false,
  onManualViewport,
  children,
  className = "",
  heightClass = "h-[22rem]",
  controls = null,
}) {
  const frame = useRef(null);
  const fullscreenButton = useRef(null);
  const [layer, setLayer] = useState("street");
  const [tileFailed, setTileFailed] = useState(false);
  const [tileRevision, setTileRevision] = useState(0);
  const [fitRequest, setFitRequest] = useState(0);
  const [nativeFullscreen, setNativeFullscreen] = useState(false);
  const [fallbackFullscreen, setFallbackFullscreen] = useState(false);
  const [fullscreenNotice, setFullscreenNotice] = useState("");
  const expanded = nativeFullscreen || fallbackFullscreen;
  const captureViewportScroll = useViewportScrollLock(expanded);

  useEffect(() => {
    const onFullscreenChange = () => {
      const active = document.fullscreenElement === frame.current;
      setNativeFullscreen(active);
      if (!active && !fallbackFullscreen) fullscreenButton.current?.focus({ preventScroll: true });
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, [fallbackFullscreen]);

  useEffect(() => {
    if (!fallbackFullscreen) return undefined;
    const onKeyDown = event => {
      if (event.key === "Escape") {
        setFallbackFullscreen(false);
        fullscreenButton.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [fallbackFullscreen]);

  useEffect(() => {
    if (expanded) fullscreenButton.current?.focus({ preventScroll: true });
  }, [expanded]);

  async function toggleFullscreen() {
    setFullscreenNotice("");
    if (document.fullscreenElement === frame.current) {
      try {
        await document.exitFullscreen();
      } catch {
        setFullscreenNotice("Fullscreen could not be exited. Press Escape or retry the control.");
      }
      return;
    }
    if (fallbackFullscreen) {
      setFallbackFullscreen(false);
      fullscreenButton.current?.focus({ preventScroll: true });
      return;
    }
    captureViewportScroll();
    try {
      if (!frame.current?.requestFullscreen) throw new Error("Fullscreen is unavailable.");
      await frame.current.requestFullscreen();
    } catch {
      setFullscreenNotice("Native fullscreen is unavailable; using the expanded map view.");
      setFallbackFullscreen(true);
    }
  }

  function containExpandedFocus(event) {
    if (!expanded || event.key !== "Tab") return;
    const controls = [...(frame.current?.querySelectorAll(
      'button:not(:disabled),input:not(:disabled),select:not(:disabled),a[href],[tabindex="0"]',
    ) ?? [])].filter(element => element.getClientRects().length);
    const first = controls[0];
    const last = controls.at(-1);
    if (event.shiftKey && event.target === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && event.target === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  return <section ref={frame} className={`enterprise-map-frame ${fallbackFullscreen ? "is-expanded" : ""} ${className}`}
    role={expanded ? "dialog" : undefined} aria-modal={expanded || undefined} aria-label={label}
    data-fullscreen={expanded} onKeyDown={containExpandedFocus}>
    <div className="enterprise-map-toolbar" aria-label={`${label} controls`}>
      <MapLayerButtons layer={layer} onChange={setLayer} />
      {fitPoints.length > 0 && <Button className="enterprise-map-action" onClick={() => setFitRequest(value => value + 1)}
        aria-label="Fit map to features"><Crosshair size={15} aria-hidden="true" />Fit</Button>}
      <Button ref={fullscreenButton} className="enterprise-map-action enterprise-map-fullscreen"
        onClick={() => void toggleFullscreen()} aria-label={expanded ? "Exit Fullscreen Map" : "Fullscreen Map"}
        aria-pressed={expanded} title={expanded ? "Exit Fullscreen Map" : "Fullscreen Map"}>
        {expanded ? <Minimize size={16} aria-hidden="true" /> : <Maximize size={16} aria-hidden="true" />}
      </Button>
    </div>
    {fullscreenNotice && <p className="enterprise-map-fullscreen-notice" role="status">{fullscreenNotice}</p>}
    {controls}
    <div className={`enterprise-map-view ${heightClass}`} data-layer={layer}>
      <MapContainer center={center} zoom={zoom}
        scrollWheelZoom className="h-full w-full" aria-label={label}>
        <EnterpriseTileLayer layer={layer} revision={tileRevision} onTileError={() => setTileFailed(true)} />
        <MapCommands fitPoints={fitPoints} initialBounds={initialBounds} fitRequest={fitRequest} fitKey={fitKey}
          followPoint={followPoint} follow={follow} followCentered={followCentered} onManualViewport={onManualViewport} expanded={expanded} />
        {children}
      </MapContainer>
      {tileFailed && <div className="enterprise-map-tile-warning" role="status">
        <span>Map tiles could not load. Geofence and report data are still available.</span>
        <Button onClick={() => { setTileFailed(false); setTileRevision(value => value + 1); }}>Retry Tiles</Button>
      </div>}
    </div>
  </section>;
}
