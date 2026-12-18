import assert from "node:assert/strict";
import test from "node:test";
import { appendTrail, attachPositions, canBridge } from "../src/pages/live-tracking-data.js";

const now = Date.parse("2026-12-18T10:00:00Z");
const fix = (seconds, latitude = 24.86) => ({valid:true,latitude,longitude:67.01,fixTime:new Date(now + seconds * 1000).toISOString()});

test("trail retains actual ordered fixes and breaks on invalid data, long gaps and jumps", () => {
  const first = fix(-15), last = fix(0, 24.861);
  assert.deepEqual(appendTrail([first],last,now),[first,last]);
  assert.deepEqual(appendTrail([first,last],first,now),[first,last]);
  assert.deepEqual(appendTrail([first],{...last,valid:false},now),[]);
  assert.deepEqual(appendTrail([fix(-121)],last,now),[last]);
  assert.deepEqual(appendTrail([first],fix(0,30),now),[fix(0,30)]);
  assert.equal(canBridge(last,first),false);
  let points=[];
  for (let sec = -50; sec <= 0; sec++) points = appendTrail(points,fix(sec),now);
  assert.equal(points.length,40);
});

test("a failed refresh cannot reuse a position from an earlier installation of the same tracker", () => {
  const vehicle = {id:"1",traccarDeviceId:"5",gpsInstalledAt:"new"};
  const prior = {...vehicle,gpsInstalledAt:"old",position:fix(-15)};
  assert.equal(attachPositions([vehicle],null,[prior])[0].position,null);
});
