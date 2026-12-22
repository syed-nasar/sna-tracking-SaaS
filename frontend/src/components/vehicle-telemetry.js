// WC-12: device telemetry facts, formatted with correct units. Values the tracker did not report are "Unknown";
// values that cannot exist (no tracker, no valid position) are "Unavailable"; values from a stale or offline
// position are marked "Last known". Nothing is estimated or invented.
const KNOTS_TO_KMH = 1.852;
export const TELEMETRY_FRESH_MS = 120_000;
const finite = value => typeof value === "number" && Number.isFinite(value);
const POINTS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const POINT_NAMES = { N: "north", NE: "north-east", E: "east", SE: "south-east", S: "south", SW: "south-west", W: "west", NW: "north-west" };

// Traccar reports `rssi` either as a GSM CSQ value (0-31, 99 = unknown) or as dBm (negative).
export function gsmSignal(rssi) {
  if (!finite(rssi)) return null;
  let dbm = null;
  if (rssi < 0 && rssi >= -125) dbm = Math.round(rssi);
  else if (Number.isInteger(rssi) && rssi >= 0 && rssi <= 31) dbm = -113 + 2 * rssi;
  if (dbm === null) return null;
  const quality = dbm >= -70 ? "Excellent" : dbm >= -85 ? "Good" : dbm >= -100 ? "Fair" : "Poor";
  return { dbm, quality, text: `${quality} (${dbm} dBm)` };
}

export function compassPoint(course) {
  if (!finite(course) || course < 0 || course >= 360) return null;
  const point = POINTS[Math.round(course / 45) % 8];
  return { degrees: Math.round(course) % 360, point, text: `${Math.round(course) % 360}° ${point}`, name: POINT_NAMES[point] };
}

const volts = value => finite(value) && value >= 0 && value < 100 ? `${value.toFixed(1)} V` : null;
const percent = value => finite(value) && value >= 0 && value <= 100 ? `${Math.round(value)}%` : null;

function validPosition(position) {
  return Boolean(position && position.valid !== false && finite(position.latitude) && Math.abs(position.latitude) <= 90
    && finite(position.longitude) && Math.abs(position.longitude) <= 180);
}

// `vehicle` needs: traccarDeviceId (or installed), gpsStatus ("online" | "offline" | other), positionDegraded, position.
// Operator views pass a position with `speedKmh` instead of knots; both are accepted.
export function telemetryFacts(vehicle, { now = Date.now(), formatTime = value => value ?? "Unavailable" } = {}) {
  const installedTracker = vehicle?.installed ?? vehicle?.traccarDeviceId != null;
  const position = validPosition(vehicle?.position) ? vehicle.position : null;
  const attributes = position?.attributes && typeof position.attributes === "object" ? position.attributes : {};
  const status = vehicle?.gpsStatus;
  const connectivity = !installedTracker ? "Not installed" : status === "online" ? "Online" : status === "offline" ? "Offline" : "Unknown";
  const age = position ? now - Date.parse(position.fixTime) : NaN;
  const fresh = Boolean(position) && age >= 0 && age <= TELEMETRY_FRESH_MS && status !== "offline" && !vehicle?.positionDegraded;
  const none = !installedTracker || !position ? "Unavailable" : null;
  const live = (value, unknown = "Unknown") => none ?? (value == null ? unknown : value);
  const tag = value => none || value === "Unknown" || fresh ? undefined : "Last known";

  const speedKmh = finite(position?.speedKmh) ? position.speedKmh : finite(position?.speed) && position.speed >= 0 ? position.speed * KNOTS_TO_KMH : null;
  const heading = compassPoint(position?.course);
  const signal = gsmSignal(attributes.rssi);
  const battery = [percent(attributes.batteryLevel), volts(attributes.battery)].filter(Boolean).join(" · ") || null;
  const power = volts(attributes.power);
  const charging = typeof attributes.charge === "boolean" ? (attributes.charge ? "charging" : "not charging") : null;
  const ignition = typeof attributes.ignition === "boolean" ? (attributes.ignition ? "On" : "Off") : null;
  const altitude = finite(position?.altitude) && Math.abs(position.altitude) < 10_000 ? `${Math.round(position.altitude)} m` : null;
  // FLT-22: only the odometer the tracker itself reports (Traccar `odometer`, metres). Traccar's `totalDistance` is
  // GPS distance accumulated since the device was registered, not the vehicle odometer, so it is never shown as one.
  const odometer = finite(attributes.odometer) && attributes.odometer >= 0 && attributes.odometer < 1e10
    ? `${Math.round(attributes.odometer / 1000).toLocaleString("en-US")} km` : null;
  const satellites = Number.isInteger(attributes.sat) && attributes.sat >= 0 && attributes.sat < 100 ? String(attributes.sat) : null;

  const facts = [
    { key: "connectivity", label: "Connectivity", value: connectivity },
    { key: "lastValid", label: "Last Valid Position", value: position ? formatTime(position.fixTime) : "Unavailable",
      detail: position ? `${position.latitude.toFixed(5)}, ${position.longitude.toFixed(5)}` : undefined },
    { key: "speed", label: "Speed", value: live(speedKmh == null ? null : `${speedKmh.toFixed(1)} km/h`) },
    { key: "heading", label: "Heading", value: live(heading?.text ?? null), title: heading ? `Heading ${heading.name}` : undefined },
    { key: "ignition", label: "Ignition", value: live(ignition) },
    { key: "gsm", label: "GSM Signal", value: live(signal?.text ?? null) },
    { key: "battery", label: "Tracker Battery", value: live(battery) },
    { key: "power", label: "External Power", value: live(power ? `${power}${charging ? `, ${charging}` : ""}` : charging ? `Connected, ${charging}` : null) },
    { key: "altitude", label: "Altitude", value: live(altitude) },
    { key: "satellites", label: "Satellites", value: live(satellites) },
    { key: "odometer", label: "Odometer", value: live(odometer, "Not reported"), title: odometer ? "Reported by the tracker" : undefined },
  ];
  return facts.map(fact => ({ ...fact, note: ["connectivity", "lastValid"].includes(fact.key) ? undefined : tag(fact.value) }));
}
