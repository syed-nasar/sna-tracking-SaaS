const assert=require("node:assert/strict");
const {test}=require("node:test");
const {summarizeDriverActivity}=require("../src/services/operational-metrics");

test("driver activity separates GPS distance, ignition exposure and unassigned intervals",()=>{
  const start="2026-12-19T10:00:00Z",end="2026-12-19T11:00:00Z";
  const interval={vehicleId:"9",start,end,duration:3600};
  const assignments=[{tenantId:"5",vehicleId:"9",driverId:"3",driverName:"Fixture Driver",startedAt:start,endedAt:end}];
  const result=summarizeDriverActivity("5",{
    trips:[{...interval,distance:10,gaps:1},{...interval,vehicleId:"10",distance:20,gaps:0}],
    stops:[{...interval,idle:30,ignitionCoverage:60},{...interval,vehicleId:"10",idle:null,ignitionCoverage:20}],omitted:1,
  },assignments);
  assert.deepEqual(result.coverage,{verifiedTrips:2,unattributedTrips:1,verifiedStops:2,unattributedStops:1,omitted:1});
  assert.deepEqual(result.rows,[{id:"3",name:"Fixture Driver",trips:1,distance:10,distanceTrips:1,
    duration:3600,idle:30,idleObservedSeconds:60,partialDistance:true,first:start,last:end}]);
});
