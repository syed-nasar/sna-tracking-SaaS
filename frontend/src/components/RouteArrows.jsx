import { useState } from "react";
import { divIcon } from "leaflet";
import { Marker, useMap, useMapEvents } from "react-leaflet";

export default function RouteArrows({ segments }) {
  const map = useMap();
  const [zoom,setZoom] = useState(() => map.getZoom());
  useMapEvents({zoomend:()=>setZoom(map.getZoom())});
  const arrows = [];
  for (const points of segments) {
    let spacing = 0;
    for (let index=1; index<points.length && arrows.length<12; index++) {
      const before = map.project(points[index-1],zoom);
      const after = map.project(points[index],zoom);
      const length = before.distanceTo(after);
      spacing += length;
      if (spacing < 72 || length < 10) continue;
      spacing = 0;
      const angle = Math.atan2(after.y-before.y,after.x-before.x)*180/Math.PI;
      const position = map.unproject(before.add(after).divideBy(2),zoom);
      const icon = divIcon({className:"",iconSize:[16,16],iconAnchor:[8,8],
        html:`<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" style="transform:rotate(${angle}deg)"><path d="m5 3 5 5-5 5" fill="none" stroke="#172554" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="m5 3 5 5-5 5" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`});
      arrows.push(<Marker key={arrows.length} position={position} icon={icon} interactive={false} keyboard={false} />);
    }
  }
  return arrows;
}
