import assert from "node:assert/strict";
import { test } from "node:test";
import { compassPoint, gsmSignal, telemetryFacts } from "../src/components/vehicle-telemetry.js";

const now = Date.parse("2026-12-21T10:00:00Z");
const byKey = facts => Object.fromEntries(facts.map(fact => [fact.key, fact]));
const position = (extra = {}) => ({ valid: true, latitude: 24.86, longitude: 67.01, fixTime: "2026-12-21T09:59:30Z",
  speed: 27, course: 92, altitude: 14.6, attributes: { rssi: 21, batteryLevel: 87, battery: 4.06, power: 12.64, ignition: true, sat: 11, charge: true, odometer: 123456789 }, ...extra });

test("WC-12: units and conversions", () => {
  assert.deepEqual(gsmSignal(21), { dbm: -71, quality: "Good", text: "Good (-71 dBm)" });
  assert.equal(gsmSignal(-65).text, "Excellent (-65 dBm)");
  assert.equal(gsmSignal(99), null, "CSQ 99 means unknown");
  assert.equal(gsmSignal("21"), null);
  assert.equal(compassPoint(92).text, "92° E");
  assert.equal(compassPoint(359.6).point, "N");
  assert.equal(compassPoint(360), null);
  const facts = byKey(telemetryFacts({ traccarDeviceId: 7, gpsStatus: "online", position: position() }, { now }));
  assert.equal(facts.speed.value, "50.0 km/h", "27 knots is 50.0 km/h");
  assert.equal(facts.heading.value, "92° E");
  assert.equal(facts.ignition.value, "On");
  assert.equal(facts.gsm.value, "Good (-71 dBm)");
  assert.equal(facts.battery.value, "87% · 4.1 V");
  assert.equal(facts.power.value, "12.6 V, charging");
  assert.equal(facts.altitude.value, "15 m");
  assert.equal(facts.satellites.value, "11");
  assert.equal(facts.odometer.value, "123,457 km", "tracker odometer in metres is shown in km");
  assert.equal(facts.connectivity.value, "Online");
  assert.equal(facts.lastValid.detail, "24.86000, 67.01000");
  assert.ok(Object.values(facts).every(fact => fact.note === undefined), "fresh values are not marked last known");
});

test("WC-12: Unknown, Unavailable and Last known states are never invented", () => {
  const unknown = byKey(telemetryFacts({ traccarDeviceId: 7, gpsStatus: "online", position: position({ attributes: {}, altitude: undefined, course: undefined }) }, { now }));
  for (const key of ["gsm", "battery", "power", "ignition", "altitude", "satellites", "heading"]) assert.equal(unknown[key].value, "Unknown", key);
  const none = byKey(telemetryFacts({ traccarDeviceId: 7, gpsStatus: "online", position: null }, { now }));
  for (const key of ["speed", "gsm", "battery", "ignition", "altitude"]) assert.equal(none[key].value, "Unavailable", key);
  assert.equal(none.lastValid.value, "Unavailable");
  const uninstalled = byKey(telemetryFacts({ traccarDeviceId: null, position: position() }, { now }));
  assert.equal(uninstalled.connectivity.value, "Not installed");
  assert.equal(uninstalled.speed.value, "Unavailable");
  const invalid = byKey(telemetryFacts({ traccarDeviceId: 7, gpsStatus: "online", position: position({ valid: false }) }, { now }));
  assert.equal(invalid.speed.value, "Unavailable");
  const stale = byKey(telemetryFacts({ traccarDeviceId: 7, gpsStatus: "offline", position: position({ fixTime: "2026-12-21T08:00:00Z" }) }, { now }));
  assert.equal(stale.connectivity.value, "Offline");
  assert.equal(stale.speed.note, "Last known");
  assert.equal(stale.gsm.note, "Last known");
  const odd = byKey(telemetryFacts({ traccarDeviceId: 7, gpsStatus: "online", position: position({ attributes: { batteryLevel: 140, power: -3, sat: 2.5, ignition: "yes" } }) }, { now }));
  assert.equal(odd.battery.value, "Unknown");
  assert.equal(odd.power.value, "Unknown");
  assert.equal(odd.satellites.value, "Unknown");
  assert.equal(odd.ignition.value, "Unknown");
  assert.equal(unknown.odometer.value, "Not reported", "no odometer is shown when the tracker does not report one");
  assert.equal(none.odometer.value, "Unavailable");
  const derivedOnly = byKey(telemetryFacts({ traccarDeviceId: 7, gpsStatus: "online", position: position({ attributes: { totalDistance: 5000000 } }) }, { now }));
  assert.equal(derivedOnly.odometer.value, "Not reported", "Traccar GPS totalDistance is not presented as the odometer");
  const operator = byKey(telemetryFacts({ installed: true, position: { ...position(), speed: undefined, speedKmh: 42 } }, { now }));
  assert.equal(operator.speed.value, "42.0 km/h");
  assert.equal(operator.connectivity.value, "Unknown");
});
