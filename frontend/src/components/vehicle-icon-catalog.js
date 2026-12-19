// VEH-ICON-01 map icon catalog.
// Provenance: original SNA Technologies artwork created for this product (19 December 2026).
// No third-party, manufacturer or scraped assets. Licensing cost PKR 0.
// Each icon is a top-down silhouette pointing north (up) in a 24x24 box, so it can rotate with heading.
// The icons use currentColor so the marker keeps its movement and connectivity status colour.
const wheel = (x, y, w = 2, h = 4) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="0.6"/>`;
const glass = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="0.8" fill="#0b1626" fill-opacity="0.55"/>`;

export const VEHICLE_ICONS = Object.freeze({
  car: { label: "Car", body: `${wheel(6, 6)}${wheel(16, 6)}${wheel(6, 15)}${wheel(16, 15)}<rect x="7.5" y="3" width="9" height="18" rx="3.5"/>${glass(9, 7, 6, 3)}${glass(9, 15, 6, 2.2)}` },
  suv: { label: "SUV", body: `${wheel(5.5, 5.5)}${wheel(16.5, 5.5)}${wheel(5.5, 15)}${wheel(16.5, 15)}<rect x="7" y="2.5" width="10" height="19" rx="2.6"/>${glass(8.5, 6.5, 7, 3)}${glass(8.5, 16, 7, 2.5)}` },
  pickup: { label: "Pickup", body: `${wheel(5.5, 5)}${wheel(16.5, 5)}${wheel(5.5, 16)}${wheel(16.5, 16)}<rect x="7" y="2.5" width="10" height="9" rx="2.6"/>${glass(8.5, 6, 7, 2.6)}<rect x="7" y="12.5" width="10" height="9" rx="1"/><rect x="8.6" y="14" width="6.8" height="6" rx="0.5" fill="#0b1626" fill-opacity="0.3"/>` },
  van: { label: "Van", body: `${wheel(5.5, 4.5)}${wheel(16.5, 4.5)}${wheel(5.5, 16.5)}${wheel(16.5, 16.5)}<rect x="7" y="2" width="10" height="20" rx="2.4"/>${glass(8.5, 4.5, 7, 3.2)}` },
  truck: { label: "Truck", body: `${wheel(5, 4)}${wheel(17, 4)}${wheel(5, 15.5, 2, 3)}${wheel(17, 15.5, 2, 3)}${wheel(5, 19, 2, 2.6)}${wheel(17, 19, 2, 2.6)}<rect x="6.8" y="1.5" width="10.4" height="6" rx="1.8"/>${glass(8.2, 3, 7.6, 2.4)}<rect x="6.3" y="8.5" width="11.4" height="14" rx="0.8"/>` },
  bus: { label: "Bus", body: `${wheel(5, 4)}${wheel(17, 4)}${wheel(5, 17)}${wheel(17, 17)}<rect x="6.5" y="1" width="11" height="22" rx="2"/>${glass(8, 2.5, 8, 2.6)}<rect x="8" y="7" width="8" height="13" rx="0.6" fill="#0b1626" fill-opacity="0.25"/>` },
  motorcycle: { label: "Motorcycle", body: `<rect x="10.8" y="1.5" width="2.4" height="5" rx="1.2"/><rect x="10.8" y="17.5" width="2.4" height="5" rx="1.2"/><rect x="9.5" y="6" width="5" height="12" rx="2.5"/><rect x="6.5" y="6.5" width="11" height="1.6" rx="0.8"/>` },
  rickshaw: { label: "Rickshaw", body: `<rect x="10.8" y="1.5" width="2.4" height="4" rx="1.2"/>${wheel(5.5, 15)}${wheel(16.5, 15)}<path d="M9 5h6l2.5 6v9a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-9z"/>${glass(9.5, 7, 5, 2.4)}` },
  tractor: { label: "Tractor", body: `<rect x="7" y="2" width="3" height="4.5" rx="1"/><rect x="14" y="2" width="3" height="4.5" rx="1"/><rect x="9.5" y="2.5" width="5" height="11" rx="1.5"/><rect x="3.5" y="13" width="4.5" height="8.5" rx="1.4"/><rect x="16" y="13" width="4.5" height="8.5" rx="1.4"/><rect x="8" y="12.5" width="8" height="9" rx="1.6"/>${glass(9.5, 14, 5, 3)}` },
  trailer: { label: "Trailer", body: `<rect x="11" y="0.8" width="2" height="4" rx="0.8"/>${wheel(5, 14)}${wheel(17, 14)}${wheel(5, 18.5)}${wheel(17, 18.5)}<rect x="6.5" y="4.5" width="11" height="18" rx="0.8"/>` },
});
export const ICON_KEYS = Object.keys(VEHICLE_ICONS);

export function vehicleIconKey(key) {
  return Object.hasOwn(VEHICLE_ICONS, key) ? key : "car";
}

// Returns an SVG string for map markers. Rotation is applied by the caller only when heading is reliable.
export function vehicleIconSvg(key, size = 20) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${VEHICLE_ICONS[vehicleIconKey(key)].body}</svg>`;
}
