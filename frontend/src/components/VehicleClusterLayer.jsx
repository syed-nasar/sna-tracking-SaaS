import { createElementObject, createLayerComponent, extendContext } from "@react-leaflet/core";
import { divIcon } from "leaflet";
import { MarkerClusterGroup } from "leaflet.markercluster";

// WC-01 (WC-D04) vehicle clustering with Leaflet.markercluster 2.0.0 (MIT). Nearby vehicles merge into a cluster that
// states how many vehicles it holds and their motion states in text (never colour alone). Clicking a cluster zooms to
// its vehicles; at street level (zoom 16 and above) every vehicle is shown individually.

const ORDER = ["Moving", "Idle", "Stopped", "Offline", "Unknown"];
const TONES = { Moving: "#16a34a", Idle: "#d97706", Stopped: "#2563eb", Offline: "#dc2626", Unknown: "#64748b" };

export function clusterSummary(states) {
  const counts = new Map(ORDER.map(state => [state, 0]));
  for (const state of states) counts.set(ORDER.includes(state) ? state : "Unknown", counts.get(ORDER.includes(state) ? state : "Unknown") + 1);
  const total = states.length;
  const parts = ORDER.filter(state => counts.get(state)).map(state => [state, counts.get(state)]);
  let angle = 0;
  const ring = parts.map(([state, count]) => {
    const start = angle;
    angle += (count / total) * 360;
    return `${TONES[state]} ${start}deg ${angle}deg`;
  }).join(",");
  const label = `${total} vehicles: ${parts.map(([state, count]) => `${count} ${state.toLowerCase()}`).join(", ")}`;
  return { total, parts, ring, label };
}

function clusterIcon(cluster) {
  const { total, ring, label } = clusterSummary(cluster.getAllChildMarkers().map(marker => marker.options.motionState));
  const size = total < 10 ? 40 : total < 100 ? 46 : 52;
  return divIcon({
    className: "vehicle-cluster-icon", iconSize: [size, size],
    html: `<span class="vehicle-cluster" title="${label}" style="background:conic-gradient(${ring})"><strong aria-hidden="true">${total}</strong><span class="sr-only">${label}. Activate to zoom in.</span></span>`,
  });
}

export const VehicleClusterLayer = createLayerComponent(function createCluster(props, context) {
  const group = new MarkerClusterGroup({
    showCoverageOnHover: false, spiderfyOnMaxZoom: true, zoomToBoundsOnClick: true, removeOutsideVisibleBounds: true,
    disableClusteringAtZoom: props.disableClusteringAtZoom ?? 16, maxClusterRadius: 56, chunkedLoading: true,
    iconCreateFunction: clusterIcon,
  });
  return createElementObject(group, extendContext(context, { layerContainer: group }));
});
