const assert = require("node:assert/strict");
const { test } = require("node:test");
const { tenantKinds } = require("../src/services/workspace-search.service");

// PO Decision 7: search categories mirror each page's own server-side read permission.
test("tenant search categories follow role and customer type", () => {
  const kinds = (role, customerType) => tenantKinds({ role, customerType }).sort();
  assert.deepEqual(kinds("tenant_admin", "business"),
    ["archived", "driver", "geofence", "gps", "group", "sim", "subscription", "user", "vehicle"]);
  assert.deepEqual(kinds("manager", "business"), ["archived", "driver", "geofence", "gps", "group", "sim", "vehicle"]);
  assert.deepEqual(kinds("viewer", "business"), ["archived", "driver", "geofence", "gps", "group", "vehicle"]);
  assert.deepEqual(kinds("tenant_admin", "personal"), ["archived", "geofence", "gps", "subscription", "vehicle"]);
  for (const role of ["manager", "viewer"]) {
    assert.deepEqual(kinds(role, "personal"), ["archived", "geofence", "gps", "vehicle"], `${role} personal`);
  }
  assert.deepEqual(kinds("unknown", "business"), ["archived", "driver", "geofence", "gps", "group", "vehicle"]);
});
