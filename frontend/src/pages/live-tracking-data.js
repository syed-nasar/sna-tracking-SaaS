export const REFRESH_INTERVAL = 15_000;
export const FRESH_FIX = 120_000;

export function validCoordinates(position) {
  return Boolean(position && position.valid !== false &&
    Number.isFinite(position.latitude) && Math.abs(position.latitude) <= 90 &&
    Number.isFinite(position.longitude) && Math.abs(position.longitude) <= 180);
}

export const fixTime = position => position?.fixTime ?? position?.deviceTime;
export const installed = vehicle => vehicle.traccarDeviceId != null;

export function connectivity(vehicle) {
  if (!installed(vehicle)) return "uninstalled";
  return ["online","offline"].includes(vehicle.gpsStatus) ? vehicle.gpsStatus : "unknown";
}

export function freshPosition(position, now = Date.now()) {
  const age = now - Date.parse(fixTime(position));
  return validCoordinates(position) && age >= 0 && age <= FRESH_FIX;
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
  const incoming = new Map((rows ?? []).map(({ vehicleId, position }) => [String(vehicleId),position]));
  const prior = new Map(previous.map(vehicle => [String(vehicle.id),vehicle]));
  return vehicles.map(vehicle => {
    const old = prior.get(String(vehicle.id));
    const position = rows ? incoming.get(String(vehicle.id)) :
      installed(vehicle) && old?.traccarDeviceId === vehicle.traccarDeviceId ? old.position : null;
    const accepted = installed(vehicle) && validCoordinates(position) &&
      (position.deviceId == null || String(position.deviceId) === String(vehicle.traccarDeviceId));
    return {...vehicle, position:accepted ? position : null,
      positionRejected:Boolean(rows && installed(vehicle) && position && !accepted),
      positionDegraded:!rows};

  });
}
