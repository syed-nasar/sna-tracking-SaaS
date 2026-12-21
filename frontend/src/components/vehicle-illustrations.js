// WC-06 / WC-D07: side-view category illustrations.
// Provenance: original SNA Technologies artwork drawn for this product on 21 December 2026 as hand-written
// SVG geometry. No third-party, manufacturer, traced or scraped assets; licensing cost PKR 0.
// These are distinct from the top-down map icons (vehicle-icon-catalog.js): each is a side profile in a
// 120x64 box, front facing right, standing on a ground line at y=54. Colours come from CSS custom
// properties (see index.css, "vehicle illustration") so light and dark themes can restyle them.

// Each design: body silhouettes (paint), trim (dark parts), glass, wheels [cx, r], frame strokes,
// head and tail lamp positions [x, y, w, h], and the category paint colour.
const D = {
  car: { paint: "#2f6fde",
    body: ["M8 47V40q0-4 5-5l20-2 12-10q3-3 8-3h22q5 0 8 3l12 9 12 2q5 1 5 6v7q0 1-1 1H9q-1 0-1-1z"],
    glass: ["M37 33l10-8.5q2-1.5 5-1.5h10v10z", "M65 23h9q4 0 6 2l9 8H65z"],
    wheels: [[30, 8.5], [90, 8.5]], head: [107, 37, 5, 2.4], tail: [8, 37, 3, 3] },
  sedan: { paint: "#1f4fa8",
    body: ["M5 46v-6q0-3.5 5-4l18-1.5 14-10.5q3-2 8-2h22q5 0 8 2.5l12 8.5 17 2q6 1 6 6v5q0 2-2 2H7q-2 0-2-2z"],
    glass: ["M32 34.3l12-8.8q2-1 5-1h11v9.8z", "M63 24.5h8q4 0 6.5 2l9.5 7.5H63z"],
    wheels: [[27, 8.5], [93, 8.5]], head: [109, 38, 5, 2.4], tail: [5, 38, 3, 3] },
  hatchback: { paint: "#d4473a",
    body: ["M12 47V32q0-6 5-8l11-3q4-1 9-1h33q5 0 8 3l12 9 14 2.5q5 1 5 5.5v7q0 1-1 1H13q-1 0-1-1z"],
    glass: ["M17 32l1-5q1-2.5 5-3l17-1v9z", "M43 23h17v9H43z", "M63 23h7q4 0 6.5 2.5L84 32H63z"],
    wheels: [[30, 8.5], [88, 8.5]], head: [103, 37, 5, 2.4], tail: [12, 30, 2.4, 4] },
  suv: { paint: "#2b5d4f",
    body: ["M7 47V26q0-8 7-9l58-1q5 0 8 3l10 11 16 2.5q6 1 6 6.5v8q0 1.5-1.5 1.5h-102Q7 48.5 7 47z"],
    glass: ["M12 20l18-.5V29H11z", "M33 19.5l20-.5v10H33z", "M56 19l15-.2q4 0 6.5 2.7l7 7.5H56z"],
    trim: ["M7 40h105v2.5H7z"],
    wheels: [[29, 10], [90, 10]], head: [106, 34, 6, 2.6], tail: [7, 30, 2.6, 5] },
  crossover: { paint: "#6b4fa8",
    body: ["M8 47V32q0-7 6-8.5L34 20q6-1 12-1h28q5 0 8 3l11 9 14 2.5q5 1 5 6V47q0 1-1 1H9q-1 0-1-1z"],
    glass: ["M15 30q1-5 5-5.5l15-2V30z", "M38 22l20-.5v9H38z", "M61 21.5h12q4 0 6.5 2.5l7 6.5H61z"],
    wheels: [[30, 9.5], [90, 9.5]], head: [107, 36, 5, 2.4], tail: [8, 32, 2.6, 4] },
  pickup: { paint: "#b8862f",
    body: ["M5 47V32h45V22q0-4 5-4h17q5 0 8 3.5l9 9.5 18 2.5q6 1 6 6.5v7q0 1.5-1.5 1.5h-105Q5 48.5 5 47z"],
    trim: ["M5 32h45v3H5z", "M47 32h3v15h-3z"],
    glass: ["M54 21q0-.5 2-.5h14q4 0 6.5 3L83 30H54z"],
    wheels: [[25, 10], [92, 10]], head: [107, 36, 6, 2.6], tail: [5, 35, 2.6, 5] },
  van: { paint: "#e9edf2",
    body: ["M6 47V14q0-4 5-4h67q5 0 8 4l12 16 10 3q5 1.5 5 7v7q0 1.5-1.5 1.5h-104Q6 48.5 6 47z"],
    glass: ["M76 14h4q2 0 3.5 2l9.5 13H76z"],
    trim: ["M60 14h1.2v31H60z", "M6 40h107v2H6z"],
    wheels: [[26, 9.5], [94, 9.5]], head: [108, 36, 5, 2.6], tail: [6, 32, 2.6, 6] },
  minibus: { paint: "#f2b632",
    body: ["M5 47V14q0-5 5-5h82q6 0 9 4l8 14q4 2 4 7v13q0 1.5-1.5 1.5h-105Q5 48.5 5 47z"],
    glass: ["M10 14h14v12H10z", "M27 14h14v12H27z", "M44 14h14v12H44z", "M61 14h14v12H61z", "M78 14h13q5 0 7 3l6 9H78z"],
    trim: ["M5 34h108v2.4H5z"],
    wheels: [[24, 9], [94, 9]], head: [108, 38, 5, 2.6], tail: [5, 30, 2.6, 6] },
  bus: { paint: "#1d8a6b",
    body: ["M3 47V8q0-3 3-3h106q5 0 5 5v37q0 2-2 2H5q-2 0-2-2z"],
    glass: ["M8 10h13v14H8z", "M24 10h13v14H24z", "M40 10h13v14H40z", "M56 10h13v14H56z", "M72 10h13v14H72z", "M106 9h8v19h-8z", "M92 27h10v20H92z"],
    trim: ["M3 32h89v2H3z", "M102 32h15v2h-15z"],
    wheels: [[22, 9], [80, 9]], head: [113, 40, 4, 3], tail: [3, 36, 2.4, 6] },
  light_truck: { paint: "#2f6fde",
    body: ["M5 45V12q0-2 2-2h65q2 0 2 2v33z", "M76 47V20q0-3 3-3h13q4 0 6 3l8 11q6 2 6 7v9q0 1.5-1.5 1.5H76z"],
    trim: ["M5 45h107v3.5H5z"],
    glass: ["M80 20h12q2.5 0 4 2l6 8H80z"],
    wheels: [[24, 9], [94, 9]], head: [107, 37, 5, 2.6], tail: [5, 38, 2.4, 5] },
  truck: { paint: "#c5532f",
    body: ["M73 47V14q0-3 3-3h18q4 0 6 4l7 13q6 2 6 8v11q0 2-2 2H73z", "M4 30h66v12H4z"],
    trim: ["M4 42h69v5H4z", "M4 26h2v4H4z", "M68 26h2v4h-2z", "M24 30h1.2v12H24z", "M46 30h1.2v12H46z"],
    glass: ["M77 15h16q3 0 4.5 3l5.5 10H77z"],
    wheels: [[20, 9.5], [38, 9.5], [96, 9.5]], head: [108, 38, 5, 2.6], tail: [4, 33, 2.4, 5] },
  heavy_truck: { paint: "#e0a21b",
    body: ["M73 47V10q0-3 4-3h21q5 0 7 4l5 13q4 2 4 8v15q0 2-2 2H73z", "M4 16h66l-4 24H8z"],
    trim: ["M4 40h70v6H4z", "M10 22h52v1.5H10z", "M12 30h48v1.5H12z"],
    glass: ["M78 11h19q3 0 4.5 3l4.5 10H78z"],
    wheels: [[18, 9.5], [37, 9.5], [96, 9.5]], head: [110, 36, 4, 3], tail: [4, 36, 2.4, 4] },
  tractor_trailer: { paint: "#7a8796",
    body: ["M84 47V14q0-3 3-3h15q4 0 6 4l5 12q4 2 4 8v12q0 2-2 2H84z", "M2 10h78v30H2z"],
    trim: ["M2 40h82v4H2z", "M2 30h78v1.6H2z"],
    glass: ["M88 15h13q3 0 4 3l4.5 9H88z"],
    wheels: [[12, 7], [27, 7], [92, 7], [108, 7]], head: [113, 38, 4, 2.6], tail: [2, 34, 2.4, 5] },
  trailer: { paint: "#a9b4c0",
    body: ["M6 42V12q0-3 3-3h85q3 0 3 3v30z"],
    trim: ["M6 42h91v3H6z", "M97 38l17 2v2H97z", "M104 40h2v10h-2z", "M6 30h91v1.4H6z"],
    wheels: [[40, 8], [60, 8]], tail: [6, 34, 2.4, 6] },
  motorcycle: { paint: "#c62f3e", open: true,
    body: ["M40 30q4-6 14-6h12q6 0 8 4l2 4-18 2H44q-4 0-4-4z"],
    trim: ["M30 28q3-3 10-2l8 1-4 4H32z", "M50 34h14v9H50z"],
    frame: ["M24 44l16-10 26 2 28 8", "M94 44L84 20l-6-2", "M78 18l6-2"],
    wheels: [[24, 10], [94, 10]], head: [82, 22, 4, 3], tail: [28, 27, 3, 2] },
  scooter: { paint: "#3aa6b9", open: true,
    body: ["M20 40q-2-8 6-10l18-2q4 0 6 4l2 6h22l6-22h6l-2 6-4 18q-2 6-8 6H34q-12 0-14-6z"],
    trim: ["M24 28q2-4 8-4h14q2 0 1 3l-2 2-19 1z"],
    frame: ["M80 16l-6-3"],
    wheels: [[28, 8], [92, 8]], head: [84, 18, 3, 3], tail: [19, 34, 2.4, 3] },
  rickshaw: { paint: "#2e9a4a",
    body: ["M14 47V22q0-10 12-11l44-1q8 0 12 6l10 16q4 4 4 9v6q0 2-2 2H16q-2 0-2-2z"],
    cabin: ["M30 16l38-1 2 16H30z"],
    trim: ["M12 12q0-3 4-3l58-1v3l-60 2z", "M14 38h82v2H14z"],
    roof: "#f2c230",
    wheels: [[30, 8.5], [86, 8.5]], head: [92, 36, 4, 3], tail: [14, 32, 2.4, 4] },
  tractor: { paint: "#2f8a3a",
    body: ["M44 30l60-2q4 0 4 4v10H44z"],
    trim: ["M33 11h1.6v19H33z", "M56 11h1.6v19H56z", "M31 9h28v3H31z", "M86 14h2.4v14H86z", "M100 34h8v2h-8z"],
    glass: ["M35 12h21v16H35z"],
    fender: ["M10 30q4-14 20-14t20 14z"],
    wheels: [[30, 16], [94, 8]], head: [105, 31, 3, 3], tail: [12, 26, 2.4, 3] },
  construction: { paint: "#f0b323",
    body: ["M12 42V28q0-4 4-4h24V9q0-2 2-2h18q2 0 2 2l2 21h16v12z"],
    trim: ["M96 18l18 4 2 22h-16q-4-4-4-10z"],
    frame: ["M66 30l32-8"],
    glass: ["M44 10h14l2 18H44z"],
    wheels: [[34, 11], [86, 11]], head: [76, 32, 2.4, 3], tail: [12, 30, 2.4, 4] },
  generic: { paint: "#5d6b7a",
    body: ["M10 47V36q0-4 5-5l21-2 12-8q3-2 8-2h24q6 0 10 4l8 7 8 2q4 1 4 6v9q0 1-1 1H11q-1 0-1-1z"],
    glass: ["M40 29l10-6.5q2-1 6-1h23q4 0 7 2.5l6 5z"],
    wheels: [[32, 8.5], [88, 8.5]], head: [105, 36, 5, 2.4], tail: [10, 37, 3, 3] },
};

export const ILLUSTRATION_KEYS = Object.freeze(Object.keys(D));

// Search vocabulary for the appearance selector: plain descriptive words, no brand names.
export const ILLUSTRATION_KEYWORDS = Object.freeze({
  car: "passenger compact small car", sedan: "saloon four door car", hatchback: "compact city car small",
  suv: "jeep four by four 4x4 sport utility", crossover: "compact suv cuv", pickup: "double cabin ute pick-up bakkie",
  van: "panel delivery cargo", minibus: "wagon shuttle high roof", bus: "coach school passenger",
  light_truck: "box delivery small lorry", truck: "cargo lorry dropside medium", heavy_truck: "dump tipper dumper",
  tractor_trailer: "semi prime mover articulated container", trailer: "box trailer towed", motorcycle: "motorbike bike",
  scooter: "moped step-through", rickshaw: "auto three wheeler tuk tuk loader", tractor: "farm agricultural",
  construction: "loader excavator plant equipment", generic: "other unknown vehicle",
});

let sequence = 0;
const rect = ([x, y, w, h], cls) => `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(w, h) / 2.4}"/>`;
const paths = (list = [], cls, style) => list.map(d => `<path class="${cls}" d="${d}" style="${style}"/>`).join("");

function wheel([cx, r], open = false) {
  const cy = 54 - r;
  const well = r + 1.8;
  return (open ? "" : `<path class="vi-arch" d="M${cx - well} ${cy}A${well} ${well} 0 0 1 ${cx + well} ${cy}z" style="fill:var(--vi-arch,#0e151d)"/>`)
    + `<circle class="vi-tyre" cx="${cx}" cy="${cy}" r="${r}" style="fill:var(--vi-tyre,#1b2026)"/>`
    + `<circle class="vi-rim" cx="${cx}" cy="${cy}" r="${(r * 0.56).toFixed(2)}" style="fill:var(--vi-rim,#c3ccd6)"/>`
    + `<circle class="vi-hub" cx="${cx}" cy="${cy}" r="${(r * 0.2).toFixed(2)}" style="fill:var(--vi-hub,#56626f)"/>`;
}

// Returns the SVG markup for a category. `label` makes it an accessible image; without it the SVG is decorative.
export function vehicleIllustrationSvg(key, { label = null, className = "" } = {}) {
  const category = illustrationCategory(key);
  const d = D[category];
  const shade = `vi-shade-${++sequence}`;
  const paint = `fill:var(--vi-paint,${d.paint})`;
  const a11y = label ? `role="img" aria-label="${String(label).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)}"` : `aria-hidden="true" focusable="false"`;
  return `<svg class="vehicle-illustration ${className}" data-illustration="${category}" viewBox="0 0 120 64" ${a11y}>`
    + `<defs><linearGradient id="${shade}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".34"/>`
    + `<stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></linearGradient></defs>`
    + `<ellipse class="vi-shadow" cx="60" cy="55" rx="56" ry="3.2" style="fill:var(--vi-shadow,#000);fill-opacity:.18"/>`
    + paths(d.body, "vi-body", paint)
    + paths(d.body, "vi-sheen", `fill:url(#${shade})`)
    + (d.roof ? paths([d.trim[0]], "vi-roof", `fill:${d.roof}`) : "")
    + paths(d.roof ? d.trim.slice(1) : d.trim, "vi-trim", "fill:var(--vi-trim,#24303d)")
    + paths(d.cabin, "vi-cabin", "fill:var(--vi-cabin,#2a3440)")
    + paths(d.glass, "vi-glass", "fill:var(--vi-glass,#a9cbea)")
    + (d.frame || []).map(p => `<path class="vi-frame" d="${p}" style="fill:none;stroke:var(--vi-trim,#24303d);stroke-width:3;stroke-linecap:round;stroke-linejoin:round"/>`).join("")
    + d.wheels.map(w => wheel(w, d.open)).join("")
    + paths(d.fender, "vi-body", paint)
    + (d.head ? rect(d.head, "vi-head").replace("/>", ` style="fill:var(--vi-head,#ffe7a1)"/>`) : "")
    + (d.tail ? rect(d.tail, "vi-tail").replace("/>", ` style="fill:var(--vi-tail,#dd4a4f)"/>`) : "")
    + `</svg>`;
}

export function illustrationCategory(key) {
  return Object.hasOwn(D, key) ? key : "generic";
}
