// WC-D01: business calendar days (billing, SIM, reports) follow Asia/Karachi.
// Timestamps stay stored and exchanged in UTC; only "today" and day boundaries use Karachi.
const APPLICATION_TIME_ZONE = "Asia/Karachi";
const APPLICATION_TIME_LABEL = "GMT+5";
const SQL_TODAY = "(now() AT TIME ZONE '" + APPLICATION_TIME_ZONE + "')::date";
const calendar = new Intl.DateTimeFormat("en-CA", {
  timeZone: APPLICATION_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
});

function applicationDay(instant = new Date()) {
  const value = instant instanceof Date ? instant : new Date(instant);
  if (!Number.isFinite(+value)) return null;
  const fields = Object.fromEntries(calendar.formatToParts(value).map(({ type, value: part }) => [type, part]));
  return fields.year.padStart(4, "0") + "-" + fields.month + "-" + fields.day;
}

const wall = new Intl.DateTimeFormat("en-GB", {
  timeZone: APPLICATION_TIME_ZONE, day: "2-digit", month: "short", year: "numeric",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

// Human-readable Pakistan time for notifications, e.g. "21 Dec 2026, 04:30 PKT (GMT+5)".
function formatApplicationTime(instant) {
  if (instant == null) return "Unknown time";
  const value = instant instanceof Date ? instant : new Date(instant);
  if (!Number.isFinite(+value)) return "Unknown time";
  return wall.format(value).replace(/,? (\d{2}:\d{2})$/, ", $1") + " PKT (" + APPLICATION_TIME_LABEL + ")";
}

// SQL expression converting a timestamptz expression to its Karachi calendar date.
const sqlDay = (expression) => "(" + expression + " AT TIME ZONE '" + APPLICATION_TIME_ZONE + "')::date";

module.exports = { APPLICATION_TIME_ZONE, APPLICATION_TIME_LABEL, SQL_TODAY, applicationDay, formatApplicationTime, sqlDay };
