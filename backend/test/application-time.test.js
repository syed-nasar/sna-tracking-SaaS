const test = require("node:test");
const assert = require("node:assert/strict");
const time = require("../src/services/application-time");

test("WC-05: business days follow the Asia/Karachi calendar, including 00:00-05:00 PKT", () => {
  // 19:00 UTC is midnight in Karachi: the UTC date is still the previous day.
  assert.equal(time.applicationDay(new Date("2026-12-21T18:59:59Z")), "2026-12-21");
  assert.equal(time.applicationDay(new Date("2026-12-21T19:00:00Z")), "2026-12-22");
  assert.equal(time.applicationDay(new Date("2026-12-21T23:59:00Z")), "2026-12-22");
  // Dates stored at 00:00 UTC (05:00 PKT) keep their calendar date.
  assert.equal(time.applicationDay(new Date("2026-12-31T00:00:00Z")), "2026-12-31");
  assert.equal(time.applicationDay("not a date"), null);
  assert.match(time.SQL_TODAY, /AT TIME ZONE 'Asia\/Karachi'/);
  assert.equal(time.sqlDay("x.created_at"), "(x.created_at AT TIME ZONE 'Asia/Karachi')::date");
});

test("WC-05: notification times are shown in Pakistan time", () => {
  assert.equal(time.formatApplicationTime(new Date("2026-12-21T19:30:00Z")), "22 Dec 2026, 00:30 PKT (GMT+5)");
  assert.equal(time.formatApplicationTime("2026-06-01T04:05:00.000Z"), "01 Jun 2026, 09:05 PKT (GMT+5)");
  assert.equal(time.formatApplicationTime(null), "Unknown time");
  assert.equal(time.formatApplicationTime("bad"), "Unknown time");
});

test("WC-05: billing and SIM services no longer derive today from UTC", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const dir = path.join(__dirname, "../src/services");
  for (const file of ["billing-common.js", "sim-inventory.service.js", "sim-period.service.js",
    "gps-inventory.service.js", "billing-report.service.js"]) {
    const text = fs.readFileSync(path.join(dir, file), "utf8");
    assert.doesNotMatch(text, /now\(\) AT TIME ZONE 'UTC'\)::date|CURRENT_TIMESTAMP AT TIME ZONE 'UTC'/i, file);
  }
});

test("WC-12: operator telemetry is limited to whitelisted, well-typed fields", () => {
  const { telemetryAttributes } = require("../src/services/vehicle-telemetry");
  assert.deepEqual(telemetryAttributes({ rssi: 20, batteryLevel: 80, battery: 4.1, power: 12.5, charge: true, ignition: false,
    sat: 9, motion: true, odometer: 1500, totalDistance: 9, raw: "7878...", ip: "10.0.0.1", rssiText: "x", alarm: "sos" }),
  { rssi: 20, batteryLevel: 80, battery: 4.1, power: 12.5, charge: true, ignition: false, sat: 9, motion: true, odometer: 1500 });
  assert.deepEqual(telemetryAttributes({ rssi: "20", ignition: "true", power: Infinity }), {});
  assert.deepEqual(telemetryAttributes(null), {});
});
