import { formatCount } from "./design-system-format.js";

// Presentation helpers for PO Decisions 5 (location sharing) and 9 (vehicle security commands).

// The token is in the URL fragment, so it is never sent to a server in a request line or Referer.
export function shareUrl(token, origin = window.location.origin) {
  return `${origin}/share#${token}`;
}

export function shareFreshness(data) {
  if (!data || data.positionStatus === "unavailable" || !data.position) return { label: "Location unavailable", tone: "neutral" };
  const age = Math.max(0, Number(data.position.ageSeconds) || 0);
  const ago = `${age < 60 ? formatCount(age, "second") : age < 3600 ? formatCount(Math.floor(age / 60), "minute") : formatCount(Math.floor(age / 3600), "hour")} ago`;
  return data.positionStatus === "live" ? { label: `Live · updated ${ago}`, tone: "positive" } : { label: `Last known · ${ago}`, tone: "caution" };
}

// A submitted or provider-acknowledged command is never presented as executed.
export const COMMAND_STATUS = {
  requested: ["Requested", "neutral"], rejected: ["Rejected before sending", "negative"], sent: ["Sent to provider", "caution"],
  acknowledged: ["Accepted by provider · not confirmed", "caution"], confirmed: ["Confirmed by device", "positive"],
  failed: ["Failed", "negative"], unknown: ["Outcome unknown", "caution"],
};

export function commandStatus(status) {
  return COMMAND_STATUS[status] ?? ["Outcome unknown", "caution"];
}

export const REJECTION_REASONS = {
  compatibility_unverified: "Tracker and immobilizer compatibility has not been verified for this installation.",
  device_offline: "The tracker is not online, so the command cannot be delivered safely.",
  telemetry_unavailable: "No current position is available to confirm the vehicle is stationary.",
  telemetry_stale: "The latest position is not recent enough to confirm the vehicle is stationary.",
  speed_unavailable: "Speed is unavailable, so the vehicle cannot be confirmed stationary.",
  vehicle_moving: "The vehicle is moving. It is never immobilized while moving.",
  telemetry_contradictory: "Telemetry is contradictory, so safety cannot be established.",
};

// Manually recorded physical state after a failed or unknown outcome.
export const RESOLUTIONS = { verified_mobile: "Vehicle can start (mobile)", verified_immobilized: "Vehicle cannot start (immobilized)" };

// Customer notification wording (simulated outbox). Acknowledgement is never described as execution.
export const NOTIFICATION_EVENTS = {
  requested: "requested", rejected: "rejected by safety checks", acknowledged: "accepted by provider, not confirmed",
  confirmed: "confirmed by device", failed: "failed", unknown: "outcome unknown", manually_resolved: "resolved with verified evidence",
};

// RFC 4122 version 4 identifier for command idempotency. getRandomValues works outside secure contexts too.
export function requestId(random = globalThis.crypto) {
  const bytes = random.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map(value => value.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
// Decision 5: configurable, bounded expiry. Mirrors the server limits (5 minutes to 7 days, whole minutes).
export const SHARE_MIN_MINUTES = 5;
export const SHARE_MAX_MINUTES = 7 * 24 * 60;
const UNIT_MINUTES = { minutes: 1, hours: 60, days: 1440 };
export function shareDurationMinutes(amount, unit) {
  const value = Number(amount);
  if (!Object.hasOwn(UNIT_MINUTES, unit) || !Number.isFinite(value) || value <= 0) return null;
  const minutes = value * UNIT_MINUTES[unit];
  return Number.isInteger(minutes) && minutes >= SHARE_MIN_MINUTES && minutes <= SHARE_MAX_MINUTES ? minutes : null;
}