import { test } from "node:test";
import assert from "node:assert/strict";
import { gpsOnlineValue } from "../src/components/customer-vehicle-metrics.js";

test("GPS Online distinguishes confirmed counts, unknown connectivity and no installations", () => {
  const vehicle = (gpsStatus, traccarDeviceId = "12") => ({ gpsStatus, traccarDeviceId });
  assert.equal(gpsOnlineValue([]), 0);
  assert.equal(gpsOnlineValue([vehicle("online", null)]), "No GPS");
  assert.equal(gpsOnlineValue([vehicle("offline"),vehicle("unknown")]), "Unknown");
  assert.equal(gpsOnlineValue([vehicle("unknown")]), "Unknown");
  assert.equal(gpsOnlineValue([vehicle("offline")]), 0);
  assert.equal(gpsOnlineValue([vehicle("online"),vehicle("unknown")]), 1);
});
