export const APPLICATION_TIME_ZONE = "Asia/Karachi";
// WC-15 (owner direction, 22 December 2026): the application labels Pakistan time "PKT"; emails and exports use "PKT (GMT+5)".
export const APPLICATION_TIME_LABEL = "PKT";

const calendar = new Intl.DateTimeFormat("en-CA", {
  timeZone: APPLICATION_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
});
const offsetFormatter = new Intl.DateTimeFormat("en", {
  timeZone: APPLICATION_TIME_ZONE, timeZoneName: "longOffset",
});

export function applicationDay(instant = new Date()) {
  if (!Number.isFinite(+instant)) return null;
  const fields = Object.fromEntries(calendar.formatToParts(instant).map(({ type, value }) => [type, value]));
  return `${fields.year.padStart(4, "0")}-${fields.month}-${fields.day}`;
}

export function shiftCalendarDay(value, days) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const day = new Date(value + "T00:00:00.000Z");
  if (!Number.isFinite(+day) || day.toISOString().slice(0, 10) !== value) return null;
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

export function applicationDayBoundary(value, days = 0) {
  const day = shiftCalendarDay(value, days);
  if (!day) return null;
  const wallMidnight = Date.parse(day + "T00:00:00.000Z");
  const offsetAt = instant => {
    const zone = offsetFormatter.formatToParts(instant).find(part => part.type === "timeZoneName").value;
    const offset = /^GMT([+-])(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(zone);
    return offset ? (offset[1] === "-" ? -1 : 1) *
      (Number(offset[2]) * 3600 + Number(offset[3]) * 60 + Number(offset[4] || 0)) * 1000 : 0;
  };
  const estimate = wallMidnight - offsetAt(wallMidnight);
  return new Date(wallMidnight - offsetAt(estimate)).toISOString();
}
