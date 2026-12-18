export const REFRESH_INTERVAL = 15_000;
export const FRESH_FIX = 120_000;

export function validCoordinates(position) {
  return Boolean(position && position.valid !== false &&
    Number.isFinite(position.latitude) && Math.abs(position.latitude) <= 90 &&
    Number.isFinite(position.longitude) && Math.abs(position.longitude) <= 180);
}

export const fixTime = position => position?.fixTime;
export const installed = vehicle => vehicle.traccarDeviceId != null;

export function connectivity(vehicle) {
  if (!installed(vehicle)) return "uninstalled";
  return ["online","offline"].includes(vehicle.gpsStatus) ? vehicle.gpsStatus : "unknown";
}

export function freshPosition(position, now = Date.now()) {
  const age = now - Date.parse(fixTime(position));
  return validCoordinates(position) && age >= 0 && age <= FRESH_FIX;
}

export function freshVehicleSpeed(vehicle, now = Date.now()) {
  const position = vehicle.position;
  if (connectivity(vehicle) !== "online" || vehicle.positionDegraded || !freshPosition(position, now)) return null;
  return Number.isFinite(position.speed) && position.speed >= 0 ? position.speed * 1.852 : null;
}

export function filterAndSortBySpeed(vehicles, {minimum, maximum, fastestFirst}, now) {
  const ranked = vehicles.map(vehicle=>({vehicle,speed:freshVehicleSpeed(vehicle,now)}))
    .filter(({speed}) => (minimum === "" && maximum === "") ||
      (speed !== null && (minimum === "" || speed >= Number(minimum)) && (maximum === "" || speed <= Number(maximum))));
  if (fastestFirst) ranked.sort((a,b)=>(b.speed ?? -1)-(a.speed ?? -1));
  return ranked.map(({vehicle})=>vehicle);
}

export function ignitionState(vehicle, now = Date.now()) {
  const position = vehicle.position;
  if (!position || !validCoordinates(position)) return "Unavailable";
  if (vehicle.positionDegraded || connectivity(vehicle) === "offline" || !freshPosition(position, now)) return "Last known only";
  const ignition = position.attributes?.ignition;
  return ignition === true ? "On" : ignition === false ? "Off" : "Unknown";
}

export function motionStatus(vehicle) {
  if (connectivity(vehicle) === "offline") return ["Offline","negative"];
  if (connectivity(vehicle) !== "online" || vehicle.positionDegraded || !freshPosition(vehicle.position)) return ["Unknown","neutral"];
  const { speed } = vehicle.position;
  const attributes = vehicle.position.attributes ?? {};
  if (attributes.motion === true || (Number.isFinite(speed) && speed > 0)) return ["Moving","positive"];
  if (attributes.motion === false || speed === 0) return attributes.ignition === true ? ["Idle","caution"] : ["Stopped","info"];
  return ["Unknown","neutral"];
}

export function direction(vehicle) {
  const course = vehicle.position?.course;
  return motionStatus(vehicle)[0] === "Moving" && Number.isFinite(course) && course >= 0 && course < 360 ? course : null;
}

export function attachPositions(vehicles, rows, previous = []) {
  const incoming = new Map((rows ?? []).map(row => [String(row.vehicleId),row]));
  const prior = new Map(previous.map(vehicle => [String(vehicle.id),vehicle]));
  return vehicles.map(vehicle => {
    const old = prior.get(String(vehicle.id));
    const row = incoming.get(String(vehicle.id));
    const sequenceMatches = row?.gpsInstalledAt === undefined || row.gpsInstalledAt === vehicle.gpsInstalledAt;
    const position = rows ? (sequenceMatches ? row?.position : null) :
      installed(vehicle) && old?.traccarDeviceId === vehicle.traccarDeviceId &&
      old.gpsInstalledAt === vehicle.gpsInstalledAt ? old.position : null;
    const accepted = installed(vehicle) && validCoordinates(position) &&
      (position.deviceId == null || String(position.deviceId) === String(vehicle.traccarDeviceId));
    return {...vehicle, position:accepted ? position : null,
      positionRejected:Boolean(rows && installed(vehicle) && position && !accepted),
      positionDegraded:!rows};

  });
}

// A trail is a bounded sample of actual fixes received while a vehicle is selected.
export function appendTrail(prior, position, now) {
  if (position?.valid !== true || !freshPosition(position, now)) return [];
  const points = prior.filter(point => now - Date.parse(fixTime(point)) <= 600_000);
  const previous = points.at(-1);
  if (!previous) return [position];
  const elapsed = Date.parse(fixTime(position)) - Date.parse(fixTime(previous));
  if (elapsed <= 0) return points;
  if (!canBridge(previous, position)) return [position];
  return [...points.slice(-39), position];
}

export function canBridge(from, to) {
  if (from?.valid !== true || to?.valid !== true || !validCoordinates(from) || !validCoordinates(to)) return false;
  const elapsed = Date.parse(fixTime(to)) - Date.parse(fixTime(from));
  if (!(elapsed > 0 && elapsed <= FRESH_FIX) || Math.abs(to.longitude - from.longitude) > 180) return false;
  const radians = Math.PI / 180;
  const a = Math.sin((to.latitude - from.latitude) * radians / 2) ** 2 +
    Math.cos(from.latitude * radians) * Math.cos(to.latitude * radians) *
    Math.sin((to.longitude - from.longitude) * radians / 2) ** 2;
  const meters = 12_742_000 * Math.asin(Math.sqrt(Math.min(1, a)));
  return meters <= 35 + elapsed * 0.065;
}
