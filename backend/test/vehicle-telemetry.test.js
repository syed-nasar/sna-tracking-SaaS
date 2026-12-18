const test = require("node:test");
const assert = require("node:assert/strict");
const { providerTime, scopedLatestPositions, trackerContact } = require("../src/services/vehicle-telemetry");

const now = Date.parse("2026-12-19T12:00:00Z");
const at = seconds => new Date(now + seconds*1000).toISOString();
const vehicle = {id:"7",traccar_device_id:"82",gps_installed_at:at(-180)};
const fix = (fixOffset,receiptOffset,extra = {}) => ({
  deviceId:82,valid:true,latitude:24.86,longitude:67.01,
  fixTime:at(fixOffset),serverTime:at(receiptOffset),...extra,
});

test("live positions require a scoped device, trusted installation and independent fix and receipt times", () => {
  const rejected = [
    fix(-190,-20), fix(-60,-181), fix(-180,-30), fix(-15,10), fix(10,-1),
    fix(-20,-10,{deviceId:83}),fix(-20,-10,{valid:false}),fix(-20,-10,{latitude:91}),
    fix(-20,-10,{fixTime:undefined,deviceTime:at(-20)}),
    fix(-20,-10,{serverTime:undefined}),null,
  ];
  assert.equal(scopedLatestPositions(rejected,[vehicle],now).size,0);
  assert.equal(scopedLatestPositions([fix(-15,-4)],[{...vehicle,gps_installed_at:null}],now).size,0);
  assert.equal(scopedLatestPositions([fix(-15,-4)],[],now).size,0);
  assert.throws(()=>scopedLatestPositions({invalid:true},[vehicle],now),TypeError);
});

test("late receipts and invalid position rows do not replace the newest valid fix", () => {
  const newest = fix(-10,-5,{latitude:0,longitude:0,speed:0});
  const newestReceipt = {...newest,serverTime:at(-4)};
  const positions = [newestReceipt,fix(-55,-1),newest,fix(-1,-1,{valid:false})];
  assert.equal(scopedLatestPositions(positions,[vehicle],now).get("7").position,newestReceipt);
});

test("provider time rejects impossible dates and keeps tracker contact independent of fix time", () => {
  assert.ok(Number.isNaN(providerTime("2026-02-30T00:00:00Z")));
  assert.ok(Number.isNaN(providerTime("2026-12-19T17:00:00")));
  assert.equal(providerTime("2026-12-19T17:00:00+05:00"),now);
  const contact = {lastUpdate:at(-12),status:"online"};
  assert.equal(trackerContact(contact,vehicle.gps_installed_at,now),contact);
  assert.equal(trackerContact(contact,null,now),null);
  assert.equal(trackerContact({lastUpdate:at(1)},vehicle.gps_installed_at,now),null);
  assert.equal(trackerContact({lastUpdate:at(-180)},vehicle.gps_installed_at,now),null);
});
