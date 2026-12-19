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

// Confirmed active incidents first, in the server's configured-severity order with deterministic ties.
// Remaining vehicles keep the recorded-alert ordering, which is also the fallback without incidents.
export function orderByNeedsAttention(vehicles, incidents, events, now) {
  const rank = new Map((incidents ?? []).map((row, index) => [String(row.vehicleId), index]));
  const recorded = events ? orderByRecordedAlerts(vehicles, events, now) : vehicles;
  const position = new Map(recorded.map((vehicle, index) => [String(vehicle.id), index]));
  return [...vehicles].sort((a, b) => {
    const left = rank.get(String(a.id));
    const right = rank.get(String(b.id));
    if (left != null || right != null) return left == null ? 1 : right == null ? -1 : left - right;
    return position.get(String(a.id)) - position.get(String(b.id));
  });
}
