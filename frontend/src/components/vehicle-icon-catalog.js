// VEH-ICON-01 map icon catalog.
// Provenance: original SNA Technologies artwork created for this product (19 December 2026; ten further
// categories added 20 December 2026 for C8, the same way).
// No third-party, manufacturer or scraped assets. Licensing cost PKR 0.
// Each icon is a top-down silhouette pointing north (up) in a 24x24 box, so it can rotate with heading.
// The icons use currentColor so the marker keeps its movement and connectivity status colour.
const wheel = (x, y, w = 2, h = 4) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="0.6"/>`;
const glass = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="0.8" fill="#0b1626" fill-opacity="0.55"/>`;

export const VEHICLE_ICONS = Object.freeze({
  car: { label: "Passenger car", body: `${wheel(6, 6)}${wheel(16, 6)}${wheel(6, 15)}${wheel(16, 15)}<rect x="7.5" y="3" width="9" height="18" rx="3.5"/>${glass(9, 7, 6, 3)}${glass(9, 15, 6, 2.2)}` },
  suv: { label: "SUV", body: `${wheel(5.5, 5.5)}${wheel(16.5, 5.5)}${wheel(5.5, 15)}${wheel(16.5, 15)}<rect x="7" y="2.5" width="10" height="19" rx="2.6"/>${glass(8.5, 6.5, 7, 3)}${glass(8.5, 16, 7, 2.5)}` },
  pickup: { label: "Pickup", body: `${wheel(5.5, 5)}${wheel(16.5, 5)}${wheel(5.5, 16)}${wheel(16.5, 16)}<rect x="7" y="2.5" width="10" height="9" rx="2.6"/>${glass(8.5, 6, 7, 2.6)}<rect x="7" y="12.5" width="10" height="9" rx="1"/><rect x="8.6" y="14" width="6.8" height="6" rx="0.5" fill="#0b1626" fill-opacity="0.3"/>` },
  van: { label: "Van", body: `${wheel(5.5, 4.5)}${wheel(16.5, 4.5)}${wheel(5.5, 16.5)}${wheel(16.5, 16.5)}<rect x="7" y="2" width="10" height="20" rx="2.4"/>${glass(8.5, 4.5, 7, 3.2)}` },
  truck: { label: "Truck (general)", body: `${wheel(5, 4)}${wheel(17, 4)}${wheel(5, 15.5, 2, 3)}${wheel(17, 15.5, 2, 3)}${wheel(5, 19, 2, 2.6)}${wheel(17, 19, 2, 2.6)}<rect x="6.8" y="1.5" width="10.4" height="6" rx="1.8"/>${glass(8.2, 3, 7.6, 2.4)}<rect x="6.3" y="8.5" width="11.4" height="14" rx="0.8"/>` },
  bus: { label: "Bus", body: `${wheel(5, 4)}${wheel(17, 4)}${wheel(5, 17)}${wheel(17, 17)}<rect x="6.5" y="1" width="11" height="22" rx="2"/>${glass(8, 2.5, 8, 2.6)}<rect x="8" y="7" width="8" height="13" rx="0.6" fill="#0b1626" fill-opacity="0.25"/>` },
  motorcycle: { label: "Motorcycle", body: `<rect x="10.8" y="1.5" width="2.4" height="5" rx="1.2"/><rect x="10.8" y="17.5" width="2.4" height="5" rx="1.2"/><rect x="9.5" y="6" width="5" height="12" rx="2.5"/><rect x="6.5" y="6.5" width="11" height="1.6" rx="0.8"/>` },
  rickshaw: { label: "Rickshaw", body: `<rect x="10.8" y="1.5" width="2.4" height="4" rx="1.2"/>${wheel(5.5, 15)}${wheel(16.5, 15)}<path d="M9 5h6l2.5 6v9a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-9z"/>${glass(9.5, 7, 5, 2.4)}` },
  tractor: { label: "Agricultural tractor", body: `<rect x="7" y="2" width="3" height="4.5" rx="1"/><rect x="14" y="2" width="3" height="4.5" rx="1"/><rect x="9.5" y="2.5" width="5" height="11" rx="1.5"/><rect x="3.5" y="13" width="4.5" height="8.5" rx="1.4"/><rect x="16" y="13" width="4.5" height="8.5" rx="1.4"/><rect x="8" y="12.5" width="8" height="9" rx="1.6"/>${glass(9.5, 14, 5, 3)}` },
  trailer: { label: "Trailer", body: `<rect x="11" y="0.8" width="2" height="4" rx="0.8"/>${wheel(5, 14)}${wheel(17, 14)}${wheel(5, 18.5)}${wheel(17, 18.5)}<rect x="6.5" y="4.5" width="11" height="18" rx="0.8"/>` },
  sedan: { label: "Sedan", body: `${wheel(6, 5.5)}${wheel(16, 5.5)}${wheel(6, 15.5)}${wheel(16, 15.5)}<rect x="7.5" y="2" width="9" height="20" rx="3.2"/>${glass(9, 7, 6, 2.8)}${glass(9, 13.6, 6, 2.2)}<rect x="9" y="17.6" width="6" height="0.7" rx="0.35" fill="#0b1626" fill-opacity="0.35"/>` },
  hatchback: { label: "Hatchback", body: `${wheel(6, 6)}${wheel(16, 6)}${wheel(6, 14.5)}${wheel(16, 14.5)}<rect x="7.5" y="4" width="9" height="16" rx="3.4"/>${glass(9, 7.4, 6, 2.6)}${glass(9, 16, 6, 2.4)}` },
  crossover: { label: "Crossover", body: `${wheel(5.8, 5.6)}${wheel(16.2, 5.6)}${wheel(5.8, 15.2)}${wheel(16.2, 15.2)}<rect x="7.3" y="2.6" width="9.4" height="18.8" rx="3"/>${glass(8.8, 6.8, 6.4, 2.9)}${glass(8.8, 15.6, 6.4, 2.4)}<rect x="8.6" y="11" width="6.8" height="0.8" rx="0.4" fill="#0b1626" fill-opacity="0.3"/>` },
  minibus: { label: "Minibus", body: `${wheel(5.3, 4)}${wheel(16.7, 4)}${wheel(5.3, 16.5)}${wheel(16.7, 16.5)}<rect x="6.8" y="1.6" width="10.4" height="20.8" rx="2.4"/>${glass(8.3, 3.4, 7.4, 2.8)}<rect x="8.3" y="7.6" width="7.4" height="11.8" rx="0.8" fill="#0b1626" fill-opacity="0.2"/>` },
  light_truck: { label: "Light truck", body: `${wheel(5.5, 3.5)}${wheel(16.5, 3.5)}${wheel(5.5, 16.5)}${wheel(16.5, 16.5)}<rect x="7" y="1.8" width="10" height="6" rx="1.8"/>${glass(8.4, 3.2, 7.2, 2.4)}<rect x="6.8" y="8.6" width="10.4" height="13.6" rx="0.8"/><rect x="8.2" y="10" width="7.6" height="10.8" rx="0.4" fill="#0b1626" fill-opacity="0.2"/>` },
  heavy_truck: { label: "Heavy truck", body: `${wheel(4.6, 3.6)}${wheel(17.4, 3.6)}${wheel(4.6, 13.2, 2, 3)}${wheel(17.4, 13.2, 2, 3)}${wheel(4.6, 16.6, 2, 3)}${wheel(17.4, 16.6, 2, 3)}${wheel(4.6, 20, 2, 2.6)}${wheel(17.4, 20, 2, 2.6)}<rect x="6.4" y="1" width="11.2" height="6.4" rx="1.6"/>${glass(7.8, 2.4, 8.4, 2.6)}<rect x="5.9" y="8.2" width="12.2" height="15.2" rx="0.6"/><path d="M7.4 10h9.2M7.4 13h9.2M7.4 16h9.2M7.4 19h9.2" stroke="#0b1626" stroke-opacity="0.25" stroke-width="0.6"/>` },
  tractor_trailer: { label: "Tractor-trailer", body: `${wheel(6.2, 1.4, 1.8, 3)}${wheel(16, 1.4, 1.8, 3)}<rect x="8" y="0.6" width="8" height="5" rx="1.4"/>${glass(9.2, 1.6, 5.6, 1.8)}<rect x="11" y="5.6" width="2" height="1.6"/>${wheel(5, 17)}${wheel(17, 17)}${wheel(5, 20.2, 2, 2.6)}${wheel(17, 20.2, 2, 2.6)}<rect x="6.5" y="7" width="11" height="16.4" rx="0.6"/><rect x="8" y="8.4" width="8" height="13.6" rx="0.3" fill="#0b1626" fill-opacity="0.18"/>` },
  scooter: { label: "Scooter", body: `<rect x="10.9" y="1.4" width="2.2" height="4" rx="1.1"/><rect x="10.9" y="18.4" width="2.2" height="4.2" rx="1.1"/><rect x="7.6" y="5.2" width="8.8" height="1.4" rx="0.7"/><rect x="9" y="6.2" width="6" height="13" rx="3"/><rect x="10.2" y="12.6" width="3.6" height="4.6" rx="1.4" fill="#0b1626" fill-opacity="0.35"/>` },
  construction: { label: "Construction equipment", body: `<rect x="3.6" y="6" width="3.6" height="16" rx="1.2"/><rect x="16.8" y="6" width="3.6" height="16" rx="1.2"/><rect x="7.6" y="8.4" width="8.8" height="11" rx="1.6"/>${glass(8.8, 9.6, 3.6, 3.2)}<rect x="11" y="2.4" width="2" height="7"/><rect x="9" y="0.6" width="6" height="2.4" rx="0.6"/>` },
  generic: { label: "Generic vehicle", body: `<path d="M12 2.2l6.8 18.4a.8.8 0 0 1-1.1 1L12 18.6l-5.7 3a.8.8 0 0 1-1.1-1z"/>` },
});
export const ICON_KEYS = Object.keys(VEHICLE_ICONS);

export function vehicleIconKey(key) {
  return Object.hasOwn(VEHICLE_ICONS, key) ? key : "car";
}

// Returns an SVG string for map markers. Rotation is applied by the caller only when heading is reliable.
export function vehicleIconSvg(key, size = 20) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${VEHICLE_ICONS[vehicleIconKey(key)].body}</svg>`;
}
