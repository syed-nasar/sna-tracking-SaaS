import assert from "node:assert/strict";
import test from "node:test";
import { describeCapacity } from "../src/components/vehicle-capacity.js";
import { orderByRecordedAlerts } from "../src/pages/vehicle-attention.js";

test("capacity uses allocated and nonarchived counts, with explicit zero, invalid and unconfigured states", () => {
  assert.equal(describeCapacity({authorized:10,utilized:4}), "40%");
  assert.match(describeCapacity({authorized:10,utilized:11}), /^110%/);
  assert.equal(describeCapacity({authorized:0,utilized:0}), "Zero slots allocated");
  assert.equal(describeCapacity({authorized:0,utilized:1}), "Over allocated capacity");
  assert.equal(describeCapacity({authorized:null,utilized:5}), "No configured limit");
  assert.equal(describeCapacity({authorized:10,utilized:-1}), "Unavailable");
});

test("roster orders confirmed critical then warning alerts and preserves stable ties and unranked order", () => {
  const install = "2026-12-19T08:00:00Z";
  const vehicles = [6, 1, 2, 3, 4, 5, 7].map(id => ({id, traccarDeviceId:id, gpsInstalledAt:install}));
  const alert = (vehicle_id, severity, occurred_at) => ({vehicle_id,severity,occurred_at});
  const events = [
    alert(1,"warning","2026-12-19T09:00:00Z"),
    alert(2,"critical","2026-12-19T08:30:00Z"),
    alert(3,"critical","2026-12-19T08:30:00Z"),
    alert(4,"critical",install),
    alert(5,"critical","2026-12-19T12:00:00Z"),
    alert(6,"info","2026-12-19T09:00:00Z"),
    alert(7,"critical","2026-12-19T08:40:00Z"),
  ];
  assert.deepEqual(orderByRecordedAlerts(vehicles,events,Date.parse("2026-12-19T11:00:00Z")).map(({id})=>id),
    [7,2,3,1,6,4,5]);
  assert.deepEqual(vehicles.map(({id})=>id),[6,1,2,3,4,5,7]);
});
