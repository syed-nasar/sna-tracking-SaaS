export function orderByRecordedAlerts(vehicles, events, now) {
  const alerts = new Map();
  const installations = new Map(vehicles.map(vehicle => [String(vehicle.id), vehicle]));
  const compare = (a, b) => Number(b.critical) - Number(a.critical) || b.time - a.time;
  for (const event of events) {
    const id = String(event.vehicle_id);
    const vehicle = installations.get(id);
    const installedAt = Date.parse(vehicle?.gpsInstalledAt);
    const time = Date.parse(event.occurred_at);
    if (!vehicle?.traccarDeviceId || !Number.isFinite(installedAt) || !(time > installedAt && time <= now) ||
        !["critical","warning"].includes(event.severity)) continue;
    const current = { critical: event.severity === "critical", time };
    const prior = alerts.get(id);
    if (!prior || compare(current, prior) < 0) alerts.set(id, current);
  }
  return [...vehicles].sort((a, b) => {
    const left = alerts.get(String(a.id));
    const right = alerts.get(String(b.id));
    return left && right ? compare(left, right) : Number(Boolean(right)) - Number(Boolean(left));
  });
}
