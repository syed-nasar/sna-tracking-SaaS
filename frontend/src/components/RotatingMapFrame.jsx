import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Minus, Plus } from "lucide-react";
import { useMap } from "react-leaflet";
import "./rotating-map.css";

// WC-01 (WC-D04) heading-up map orientation without a third-party rotation plugin. The only maintained Leaflet
// rotation plugin is GPL-3.0, which is unsuitable for this commercial client bundle, so the map is rotated by its
// frame: while heading-up is active the Leaflet container is enlarged to the viewport diagonal (no blank corners) and
// rotated by the negative bearing. Leaflet's pointer maths assume an unrotated container, so pan, wheel, pinch,
// double-click and keyboard handlers are disabled while rotated. Any such manual interaction first returns the map to
// north-up synchronously (before Leaflet sees the event) and the caller stops following; Resume Follow restores
// heading-up. Zoom buttons and map attribution are drawn unrotated over the viewport while rotated.

const HANDLERS = ["dragging", "scrollWheelZoom", "doubleClickZoom", "touchZoom", "boxZoom", "keyboard"];
const EXEMPT = ".leaflet-marker-icon, .leaflet-popup, .map-frame-overlay";
const VIEW_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "+", "-", "="]);

export function MapRotationBridge({ rotated, onMap }) {
  const map = useMap();
  useEffect(() => { onMap?.(map); return () => onMap?.(null); }, [map, onMap]);
  useLayoutEffect(() => {
    map.invalidateSize({ pan: true, animate: false });
    for (const name of HANDLERS) {
      const handler = map[name];
      if (!handler) continue;
      if (rotated) handler.disable();
      else handler.enable();
    }
  }, [map, rotated]);
  return null;
}

export function Compass({ bearing = 0, headingUp, onResetNorth }) {
  const display = Math.round(((bearing % 360) + 360) % 360);
  return <button type="button" className="map-compass" onClick={onResetNorth}
    aria-label={headingUp ? `Map heading ${display} degrees. Reset to north up.` : "Map is north up"}
    title={headingUp ? "Reset to north up" : "North up"} data-heading-up={headingUp || undefined}>
    <span className="map-compass-needle" style={{ transform: `rotate(${-bearing}deg)` }} aria-hidden="true">
      <svg viewBox="0 0 24 24" width="26" height="26"><path d="M12 2 16 12h-8z" fill="#dc2626" /><path d="M12 22 8 12h8z" fill="currentColor" opacity=".55" />
        <circle cx="12" cy="12" r="1.6" fill="currentColor" /></svg>
      <b>N</b>
    </span>
  </button>;
}

export default function RotatingMapFrame({ bearing = 0, rotated = false, onManualExit, map, overlay, className = "", children }) {
  const viewport = useRef(null);
  const [size, setSize] = useState(null);
  const [attribution, setAttribution] = useState("");
  const latest = useRef({ rotated, onManualExit });
  useEffect(() => { latest.current = { rotated, onManualExit }; });

  useLayoutEffect(() => {
    const node = viewport.current;
    const measure = () => setSize(current => {
      const next = { width: node.clientWidth, height: node.clientHeight };
      return current?.width === next.width && current?.height === next.height ? current : next;
    });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // Manual interaction while rotated: return to north-up before Leaflet handles the event.
  useEffect(() => {
    const node = viewport.current;
    const exit = event => {
      if (!latest.current.rotated || event.target.closest?.(EXEMPT)) return;
      if (event.type === "keydown" && !VIEW_KEYS.has(event.key)) return;
      if (event.type === "touchstart" && event.target.closest?.(".leaflet-marker-icon")) return;
      flushSync(() => latest.current.onManualExit?.());
    };
    const types = ["pointerdown", "wheel", "touchstart", "keydown", "dblclick"];
    for (const type of types) node.addEventListener(type, exit, { capture: true, passive: true });
    return () => { for (const type of types) node.removeEventListener(type, exit, { capture: true }); };
  }, []);

  useEffect(() => {
    if (!map || !rotated) return undefined;
    const read = () => setAttribution(map.attributionControl?.getContainer()?.innerHTML ?? "");
    read();
    map.on("layeradd layerremove", read);
    return () => map.off("layeradd layerremove", read);
  }, [map, rotated]);

  const diagonal = size ? Math.ceil(Math.hypot(size.width, size.height)) : 0;
  const style = rotated && size ? {
    width: diagonal, height: diagonal, left: (size.width - diagonal) / 2, top: (size.height - diagonal) / 2,
    transform: `rotate(${-bearing}deg)`,
  } : { inset: 0, transform: "none", transition: "none" };

  return <div ref={viewport} className={`map-frame ${className}`} data-rotated={rotated || undefined}>
    <div className="map-frame-rotor" style={style}>{children}</div>
    <div className="map-frame-overlay">
      {overlay}
      {rotated && map && <div className="map-frame-zoom" role="group" aria-label="Zoom">
        <button type="button" aria-label="Zoom in" onClick={() => map.zoomIn()}><Plus size={16} aria-hidden="true" /></button>
        <button type="button" aria-label="Zoom out" onClick={() => map.zoomOut()}><Minus size={16} aria-hidden="true" /></button>
      </div>}
    </div>
    {rotated && attribution && <div className="map-frame-attribution" dangerouslySetInnerHTML={{ __html: attribution }} />}
  </div>;
}
