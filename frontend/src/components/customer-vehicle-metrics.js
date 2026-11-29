export const hasInstalledGps = vehicle => vehicle.traccarDeviceId != null;

export function gpsOnlineValue(vehicles) {
  if (!vehicles.length) return 0;
  const installed = vehicles.filter(hasInstalledGps);
  if (!installed.length) return "No GPS";
  const online = installed.filter(vehicle => vehicle.gpsStatus === "online").length;
  if (online > 0) return online;
  return installed.every(vehicle => vehicle.gpsStatus === "offline") ? 0 : "Unknown";
}
