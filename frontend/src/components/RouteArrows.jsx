import { useState } from "react";
import { divIcon } from "leaflet";
import { Marker, useMap, useMapEvents } from "react-leaflet";
import { arrowPlan } from "./map-motion";

// FLT-30 / WC-02: direction arrows along recorded route segments (never across a known gap). Density adapts to the
// drawn route length at the current zoom: arrows are at least `minSpacing` pixels apart and, on long routes, spread
// so that roughly one arrow appears every `targetSpacing` pixels, bounded by `maxArrows`.
const ARROW = angle => divIcon({ className: "", iconSize: [16, 16], iconAnchor: [8, 8],
  html: `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" style="transform:rotate(${angle}deg)"><path d="m5 3 5 5-5 5" fill="none" stroke="#172554" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="m5 3 5 5-5 5" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>` });

export default function RouteArrows({ segments, maxArrows = 60 }) {
  const map = useMap();
  const [zoom, setZoom] = useState(() => map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });
  const projected = segments.map(points => points.map(point => map.project(point, zoom)));
  const lengths = projected.flatMap(points => points.slice(1).map((point, index) => points[index].distanceTo(point)));
  const { cap, spacing: target } = arrowPlan(lengths, { maxArrows });
  const arrows = [];
  for (const points of projected) {
    let spacing = 0;
    for (let index = 1; index < points.length && arrows.length < cap; index++) {
      const before = points[index - 1];
      const after = points[index];
      const length = before.distanceTo(after);
      spacing += length;
      // Dense routes (fixes a few pixels apart) still get arrows: only zero-length steps are skipped.
      if (spacing < target || length < 0.5) continue;
      spacing = 0;
      const angle = Math.atan2(after.y - before.y, after.x - before.x) * 180 / Math.PI;
      const position = map.unproject(before.add(after).divideBy(2), zoom);
      arrows.push(<Marker key={arrows.length} position={position} icon={ARROW(Math.round(angle))} interactive={false} keyboard={false} />);
    }
  }
  return arrows;
}
