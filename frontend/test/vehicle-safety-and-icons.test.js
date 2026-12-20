import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ICON_KEYS, VEHICLE_ICONS, vehicleIconKey, vehicleIconSvg } from "../src/components/vehicle-icon-catalog.js";
import { COMMAND_STATUS, REJECTION_REASONS, commandStatus, requestId, shareDurationMinutes, shareFreshness, shareUrl } from "../src/components/vehicle-safety-format.js";

test("VEH-ICON-01 catalog matches the server catalog and falls back to the car icon", () => {
  // C8: the server's shared category list (vehicle-categories.js) and migration 038 hold the same keys.
  const server = readFileSync(new URL("../../backend/src/services/vehicle-categories.js", import.meta.url), "utf8");
  const keys = JSON.parse(server.match(/const CATEGORIES = Object\.freeze\((\[[^\]]+\])\)/)[1]);
  assert.deepEqual([...ICON_KEYS].sort(), [...keys].sort());
  const migration = readFileSync(new URL("../../backend/database/038_vehicle_icon_categories.sql", import.meta.url), "utf8");
  for (const key of ICON_KEYS) assert.match(migration, new RegExp(`'${key}'`));
  // The 19 categories required by C8 (plus the general "truck" kept for existing records).
  for (const key of ["car", "sedan", "hatchback", "suv", "crossover", "pickup", "van", "minibus", "bus", "light_truck", "heavy_truck",
    "tractor_trailer", "motorcycle", "scooter", "rickshaw", "tractor", "construction", "trailer", "generic"]) assert.ok(ICON_KEYS.includes(key), key);
  assert.equal(new Set(ICON_KEYS.map(key => VEHICLE_ICONS[key].body)).size, ICON_KEYS.length);
  assert.equal(vehicleIconKey("spaceship"), "car");
  assert.equal(vehicleIconKey("__proto__"), "car");
  assert.equal(vehicleIconKey(undefined), "car");
  for (const key of ICON_KEYS) {
    const svg = vehicleIconSvg(key, 18);
    assert.match(svg, /^<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">/);
    assert.doesNotMatch(svg, /<script|href|on\w+=/i);
    assert.ok(VEHICLE_ICONS[key].label);
  }
  assert.equal(vehicleIconSvg("unknown"), vehicleIconSvg("car"));
});

test("Decision 5 share links keep the token in the fragment and freshness is explicit", () => {
  assert.equal(shareUrl("abc_DEF-123", "https://fleet.example"), "https://fleet.example/share#abc_DEF-123");
  assert.deepEqual(shareFreshness({ positionStatus: "unavailable", position: null }), { label: "Location unavailable", tone: "neutral" });
  assert.deepEqual(shareFreshness(null), { label: "Location unavailable", tone: "neutral" });
  assert.deepEqual(shareFreshness({ positionStatus: "live", position: { ageSeconds: 42 } }), { label: "Live · updated 42 seconds ago", tone: "positive" });
  assert.deepEqual(shareFreshness({ positionStatus: "last_known", position: { ageSeconds: 7260 } }), { label: "Last known · 2 hours ago", tone: "caution" });
  assert.deepEqual(shareFreshness({ positionStatus: "last_known", position: { ageSeconds: 300 } }), { label: "Last known · 5 minutes ago", tone: "caution" });
  // BUG-03: singular counts read naturally ("1 minute", not "1 minutes").
  assert.equal(shareFreshness({ positionStatus: "live", position: { ageSeconds: 1 } }).label, "Live · updated 1 second ago");
  assert.equal(shareFreshness({ positionStatus: "last_known", position: { ageSeconds: 3600 } }).label, "Last known · 1 hour ago");
});

test("Decision 9D command statuses never present acknowledgement as execution", () => {
  assert.deepEqual(Object.keys(COMMAND_STATUS).sort(), ["acknowledged", "confirmed", "failed", "rejected", "requested", "sent", "unknown"]);
  for (const [status, [label, tone]] of Object.entries(COMMAND_STATUS)) {
    if (status !== "confirmed") {
      assert.notEqual(tone, "positive", status);
      assert.doesNotMatch(label, /immobilized|executed|complete/i, status);
    }
  }
  assert.match(commandStatus("acknowledged")[0], /not confirmed/);
  assert.deepEqual(commandStatus("something-new"), ["Outcome unknown", "caution"]);
  const service = readFileSync(new URL("../../backend/src/services/vehicle-commands.js", import.meta.url), "utf8");
  for (const reason of service.matchAll(/return "([a-z_]+)";/g)) assert.ok(REJECTION_REASONS[reason[1]], `missing text for ${reason[1]}`);
});

test("command request identifiers satisfy the server's UUID check and are unique", () => {
  const server = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const ids = new Set(Array.from({ length: 200 }, () => requestId()));
  assert.equal(ids.size, 200);
  for (const id of ids) assert.match(id, server);
  assert.equal(requestId({ getRandomValues: bytes => bytes.fill(255) }), "ffffffff-ffff-4fff-bfff-ffffffffffff");
});
test("Decision 5 custom share durations are bounded to 5 minutes through 7 days", () => {
  assert.equal(shareDurationMinutes("90", "minutes"), 90);
  assert.equal(shareDurationMinutes("36", "hours"), 2160);
  assert.equal(shareDurationMinutes("7", "days"), 10080);
  assert.equal(shareDurationMinutes("1.5", "hours"), 90);
  for (const [amount, unit] of [["4", "minutes"], ["8", "days"], ["10081", "minutes"], ["0", "hours"], ["-1", "days"], ["", "hours"],
    ["1.5", "minutes"], ["abc", "hours"], ["1", "weeks"], ["1", "__proto__"]]) {
    assert.equal(shareDurationMinutes(amount, unit), null, `${amount} ${unit}`);
  }
  const server = readFileSync(new URL("../../backend/src/services/location-sharing.js", import.meta.url), "utf8");
  assert.match(server, /MIN_MINUTES = 5\b/);
  assert.match(server, /MAX_MINUTES = 7 \* 24 \* 60\b/);
});