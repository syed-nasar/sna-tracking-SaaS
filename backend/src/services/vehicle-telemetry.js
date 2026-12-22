// Provider communication, receipt and GPS fix timestamps have different meanings.
function providerTime(value) {
  if (typeof value !== "string") return NaN;
  const match = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!match) return NaN;
  const day = new Date(match[1]+"T00:00:00Z");
  return Number.isFinite(+day) && day.toISOString().slice(0,10) === match[1] ? Date.parse(value) : NaN;
}

function validProviderFix(position) {
  return position?.valid === true && Number.isFinite(position.latitude) && Math.abs(position.latitude) <= 90 &&
    Number.isFinite(position.longitude) && Math.abs(position.longitude) <= 180;
}

function trackerContact(device, installedAt, now = Date.now()) {
  const contact = providerTime(device?.lastUpdate);
  return contact > new Date(installedAt ?? undefined).valueOf() && contact <= now ? device : null;
}

function scopedLatestPositions(positions, vehicles, now = Date.now()) {
  if (!Array.isArray(positions)) throw new TypeError("Invalid provider position list");
  const scope = new Map(vehicles.filter(vehicle=>vehicle.traccar_device_id && vehicle.gps_installed_at)
    .map(vehicle=>[String(vehicle.traccar_device_id),vehicle]));
  const latest = new Map();
  for (const position of positions) {
    const rawId = position?.deviceId;
    if (typeof rawId !== "string" && !Number.isSafeInteger(rawId)) continue;
    const vehicle = scope.get(String(rawId));
    if (!vehicle || !validProviderFix(position)) continue;
    const installed = new Date(vehicle.gps_installed_at).valueOf();
    const received = providerTime(position.serverTime);
    const fix = providerTime(position.fixTime);
    if (!(received > installed && received <= now && fix > installed && fix <= now)) continue;
    const previous = latest.get(String(vehicle.id));
    if (!previous || fix > previous.fix || (fix === previous.fix && received > previous.received)) {
      latest.set(String(vehicle.id), {position,fix,received});
    }
  }
  return latest;
}

// WC-12: the telemetry fields operator views may show. Booleans and finite numbers only; anything else is dropped.
const TELEMETRY_FIELDS = {rssi:"number",batteryLevel:"number",battery:"number",power:"number",charge:"boolean",ignition:"boolean",sat:"number",motion:"boolean",odometer:"number"};
function telemetryAttributes(attributes) {
  const result = {};
  if (!attributes || typeof attributes !== "object") return result;
  for (const [key, type] of Object.entries(TELEMETRY_FIELDS)) {
    const value = attributes[key];
    if (type === "boolean" ? typeof value === "boolean" : Number.isFinite(value)) result[key] = value;
  }
  return result;
}

module.exports = {providerTime,validProviderFix,trackerContact,scopedLatestPositions,telemetryAttributes};
