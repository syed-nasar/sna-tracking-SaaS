import { test } from "node:test";
import assert from "node:assert/strict";
import { attachPositions, connectivity, direction, filterAndSortBySpeed, freshPosition, ignitionState, motionStatus, validCoordinates } from "../src/pages/live-tracking-data.js";

const point = { latitude:24.86,longitude:67.01,fixTime:new Date().toISOString(),valid:true,course:75,speed:12,deviceId:25 };
const vehicle = { id:"42",traccarDeviceId:"25",gpsStatus:"online",position:point };

test("location eligibility rejects invalid coordinates, invalid flags and mismatched devices", () => {
  assert.equal(validCoordinates({...point,valid:false}),false);
  assert.equal(validCoordinates({...point,latitude:95}),false);
  const [rejected] = attachPositions([vehicle],[{vehicleId:"42",position:{...point,deviceId:26}}]);
  assert.equal(rejected.position,null);
  assert.equal(rejected.positionRejected,true);
  assert.equal(attachPositions([vehicle],[])[0].positionRejected,false);
  assert.equal(attachPositions([vehicle],[{vehicleId:"42",position:point}])[0].position,point);
});

test("failed position reads retain only the last known position for the same installed device", () => {
  const [same,reassigned,uninstalled] = [
    attachPositions([vehicle],null,[vehicle])[0],
    attachPositions([{...vehicle,traccarDeviceId:"26"}],null,[vehicle])[0],
    attachPositions([{...vehicle,traccarDeviceId:null}],null,[vehicle])[0],
  ];
  assert.equal(same.position,point);
  assert.equal(same.positionDegraded,true);
  assert.equal(reassigned.position,null);
  assert.equal(uninstalled.position,null);
  assert.equal(attachPositions([vehicle],[],[vehicle])[0].position,null);
});

test("motion and course require fresh movement evidence and idle requires ignition", () => {
  const stale = {...point,fixTime:new Date(Date.now()-121_000).toISOString()};
  assert.equal(freshPosition(stale),false);
  assert.equal(motionStatus({...vehicle,position:stale})[0],"Unknown");
  assert.equal(direction({...vehicle,position:stale}),null);
  assert.equal(direction({...vehicle,position:{...point,course:360}}),null);
  assert.equal(direction(vehicle),75);
  assert.equal(motionStatus({...vehicle,position:{...point,speed:0}})[0],"Stopped");
  assert.equal(motionStatus({...vehicle,position:{...point,speed:0,attributes:null}})[0],"Stopped");
  assert.equal(motionStatus({...vehicle,position:{...point,speed:0,attributes:{ignition:true}}})[0],"Idle");
  assert.equal(direction({...vehicle,positionDegraded:true}),null);
  assert.equal(connectivity({...vehicle,traccarDeviceId:null,gpsStatus:"offline"}),"uninstalled");
  assert.equal(motionStatus({...vehicle,gpsStatus:"offline"})[0],"Offline");
});

test("ignition preserves explicit false and rejects stale or degraded data", () => {
  assert.equal(ignitionState({...vehicle,position:{...point,attributes:{ignition:false}}}),"Off");
  assert.equal(ignitionState({...vehicle,position:{...point,attributes:{ignition:true}}}),"On");
  assert.equal(ignitionState({...vehicle,position:{...point,attributes:{ignition:"false"}}}),"Unknown");
  assert.equal(ignitionState({...vehicle,positionDegraded:true}),"Last known only");
  assert.equal(ignitionState({...vehicle,position:null}),"Unavailable");
  assert.equal(freshPosition({...point,fixTime:undefined,deviceTime:point.fixTime}),false);
});

test("the bulk live-position installation must match the vehicle snapshot", () => {
  const installedVehicle={...vehicle,gpsInstalledAt:"2026-12-19T11:00:00.000Z"};
  const row={vehicleId:vehicle.id,position:point,gpsInstalledAt:"2026-12-19T11:55:00.000Z"};
  assert.equal(attachPositions([installedVehicle],[row])[0].position,null);
  assert.equal(attachPositions([installedVehicle],[{...row,gpsInstalledAt:installedVehicle.gpsInstalledAt}])[0].position,point);
});

test("speed filters use fresh readings, preserve zero and keep unavailable readings last", () => {
  const parked={...vehicle,id:"parked",position:{...point,speed:0}};
  const stale={...vehicle,id:"stale",position:{...point,fixTime:"2020-01-01T00:00:00Z",speed:100}};
  const tied={...vehicle,id:"tied"};
  const rows=[stale,parked,vehicle,tied];
  const now=Date.parse(point.fixTime);
  assert.deepEqual(filterAndSortBySpeed(rows,{minimum:"0",maximum:"0"},now),[parked]);
  assert.deepEqual(filterAndSortBySpeed(rows,{minimum:"20",maximum:"25"},now),[vehicle,tied]);
  assert.deepEqual(filterAndSortBySpeed(rows,{minimum:"",maximum:"",fastestFirst:true},now),[vehicle,tied,parked,stale]);
});
