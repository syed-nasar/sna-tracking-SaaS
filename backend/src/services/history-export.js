// MIG-07: interoperable position history export (Step 43.6).
//
// The input is the validated fixes that vehicle-reports collects inside the vehicle's own installation windows.
// Positions from a tracker's earlier installation with another vehicle or customer never appear. Two formats:
//   csv  plain RFC 4180, one row per fix, UTC ISO 8601 times;
//   gpx  GPX 1.1 (topografix.com/GPX/1/1), one track per vehicle and one segment per installation window.
// History import is deferred by PO Decision 6 (owner decision D-20). Nothing here imports.
const FORMATS = { csv: "text/csv; charset=utf-8", gpx: "application/gpx+xml; charset=utf-8" };
const iso = value => new Date(value).toISOString();
const safe = value => {
  const text = value == null ? "" : String(value);
  return /^[\s\u0000-\u001f]*[=+\-@]/u.test(text) || /^[\t\r\n]/.test(text) ? "'" + text : text;
};
const field = value => { const text = safe(value); return /[",\r\n]/.test(text) ? `"${text.replaceAll("\"", "\"\"")}"` : text; };
const number = (value, digits) => Number.isFinite(value) ? Number(value.toFixed(digits)) : "";
const xml = value => String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
  .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\"", "&quot;").replaceAll("'", "&apos;");

function csv(windows) {
  const header = "vehicle,registration,time_utc,latitude,longitude,speed_kmh,course_deg,ignition";
  const rows = windows.flatMap(window => window.points.map(point => [window.vehicle, window.registration, iso(point.at),
    number(point.latitude, 7), number(point.longitude, 7), number(point.speed, 1), number(point.course, 1),
    point.ignition == null ? "" : String(point.ignition)].map(field).join(",")));
  return [header, ...rows].join("\r\n") + "\r\n";
}

function gpx(windows, generatedAt = new Date()) {
  const tracks = new Map();
  for (const window of windows) {
    if (!tracks.has(window.vehicleId)) tracks.set(window.vehicleId, { name: [window.vehicle, window.registration].filter(Boolean).join(" · "), segments: [] });
    if (window.points.length) tracks.get(window.vehicleId).segments.push(window.points);
  }
  const body = [...tracks.values()].map(track => `  <trk>\n    <name>${xml(track.name)}</name>\n${track.segments.map(points =>
    `    <trkseg>\n${points.map(point => `      <trkpt lat="${number(point.latitude, 7)}" lon="${number(point.longitude, 7)}"><time>${iso(point.at)}</time>${
      Number.isFinite(point.speed) ? `<extensions><speed_kmh>${number(point.speed, 1)}</speed_kmh></extensions>` : ""}</trkpt>`).join("\n")}\n    </trkseg>`).join("\n")}\n  </trk>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="SNA Fleet" xmlns="http://www.topografix.com/GPX/1/1">\n` +
    `  <metadata><time>${iso(generatedAt)}</time></metadata>\n${body.join("\n")}${body.length ? "\n" : ""}</gpx>\n`;
}

function render(windows, format) {
  if (!Object.hasOwn(FORMATS, format)) return null;
  return { type: FORMATS[format], body: format === "csv" ? csv(windows) : gpx(windows),
    count: windows.reduce((total, window) => total + window.points.length, 0) };
}

module.exports = { FORMATS, csv, gpx, render };
