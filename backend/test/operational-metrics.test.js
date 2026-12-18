const assert = require("node:assert/strict");
const { test } = require("node:test");
const { vehicleDayUtilization, historicalTripDriver } = require("../src/services/operational-metrics");

const moving = { sufficientlyObserved:true, verifiedMovement:true };
const stationary = { sufficientlyObserved:true, verifiedMovement:false };
const missing = { sufficientlyObserved:false, verifiedMovement:true };
const scenario = observed => Array.from({ length:100 }, (_, i) => i<60 ? moving : i<observed ? stationary : missing);

test("observed utilization withholds the KPI below 80% and discloses coverage at and above it", () => {
  assert.equal(vehicleDayUtilization(scenario(79)).utilizationPercent,null);
  assert.deepEqual(vehicleDayUtilization(scenario(80)),{
    eligible:100,utilized:60,nonUtilized:20,insufficient:20,coveragePercent:80,utilizationPercent:75,status:"observed",
  });
  assert.equal(vehicleDayUtilization(scenario(81)).status,"observed");
  assert.equal(vehicleDayUtilization(scenario(100)).status,"complete");
  assert.equal(vehicleDayUtilization([stationary]).utilizationPercent,0);
});

test("no eligible days and unresolved observations never become zero utilization", () => {
  assert.equal(vehicleDayUtilization([]).status,"no_eligible_days");
  assert.equal(vehicleDayUtilization([]).coveragePercent,null);
  const result=vehicleDayUtilization([missing,{sufficientlyObserved:true}]);
  assert.equal(result.status,"no_observed_days");
  assert.equal(result.insufficient,2);
  assert.equal(result.utilizationPercent,null);
});

const trip={tenantId:"5",vehicleId:"9",start:"2026-12-19T10:00:00Z",end:"2026-12-19T11:00:00Z"};
const assignment={tenantId:"5",vehicleId:"9",driverId:"3",startedAt:trip.start,endedAt:trip.end};

test("driver attribution accepts one interval covering the whole trip and excludes other vehicle or tenant records",()=>{
  assert.equal(historicalTripDriver(trip,[{...assignment,startedAt:"2026-12-19T09:00:00Z",endedAt:null}]),"3");
  assert.equal(historicalTripDriver(trip,[assignment,{...assignment,tenantId:"6"},{...assignment,vehicleId:"10"}]),"3");
  assert.equal(historicalTripDriver(trip,[assignment,{...assignment,driverId:"4",startedAt:trip.end,endedAt:null}]),"3");
  assert.equal(historicalTripDriver(trip,[{...assignment,tenantId:"6"}]),null);
});

test("driver attribution rejects missing records, handoffs, overlaps and invalid intervals",()=>{
  const handoff="2026-12-19T10:30:00Z";
  assert.equal(historicalTripDriver(trip,[]),null);
  assert.equal(historicalTripDriver(trip,[{...assignment,startedAt:handoff}]),null);
  assert.equal(historicalTripDriver(trip,[{...assignment,endedAt:handoff},{...assignment,startedAt:handoff,driverId:"4"}]),null);
  assert.equal(historicalTripDriver(trip,[assignment,{...assignment,startedAt:handoff,driverId:"4"}]),null);
  assert.equal(historicalTripDriver(trip,[assignment,{...assignment,startedAt:"invalid"}]),null);
});
