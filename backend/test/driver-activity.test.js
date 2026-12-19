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
  assert.deepEqual(result.coverage,{verifiedTrips:2,unattributedTrips:1,verifiedStops:2,unattributedStops:1,omitted:1,
    overspeedIncidents:0,unattributedOverspeed:0});
  assert.deepEqual(result.rows,[{id:"3",name:"Fixture Driver",trips:1,distance:10,distanceTrips:1,
    duration:3600,idle:30,idleObservedSeconds:60,partialDistance:true,overspeedIncidents:0,overspeedPer100Km:null,first:start,last:end}]);
});

test("confirmed overspeed openings count inside attributed verified trips and normalize only by complete distance",()=>{
  const start="2026-12-19T10:00:00Z",end="2026-12-19T11:00:00Z";
  const interval={vehicleId:"9",start,end,duration:3600};
  const assignments=[
    {tenantId:"5",vehicleId:"9",driverId:"3",driverName:"Complete Driver",startedAt:start,endedAt:end},
    {tenantId:"5",vehicleId:"11",driverId:"4",driverName:"Partial Driver",startedAt:start,endedAt:end},
  ];
  const overspeed=[
    {vehicleId:"9",openedAt:start},{vehicleId:"9",openedAt:"2026-12-19T10:30:00Z"},{vehicleId:"9",openedAt:end},
    {vehicleId:"9",openedAt:"2026-12-19T11:00:01Z"},
    {vehicleId:"10",openedAt:"2026-12-19T10:15:00Z"},
    {vehicleId:"11",openedAt:"2026-12-19T10:15:00Z"},
  ];
  const result=summarizeDriverActivity("5",{
    trips:[{...interval,distance:40,gaps:0},{...interval,vehicleId:"10",distance:5,gaps:0},{...interval,vehicleId:"11",distance:null,gaps:0}],
    stops:[],omitted:0,
  },assignments,overspeed);
  // Boundary openings count; openings outside trips and on unassigned vehicles stay unattributed.
  assert.deepEqual(result.rows.map(row=>[row.name,row.overspeedIncidents,row.overspeedPer100Km]),
    [["Complete Driver",3,7.5],["Partial Driver",1,null]]);
  assert.deepEqual([result.coverage.overspeedIncidents,result.coverage.unattributedOverspeed],[6,2]);
  // Zero exposure is never normalized.
  const idle=summarizeDriverActivity("5",{trips:[{...interval,distance:0,gaps:0}],stops:[],omitted:0},assignments.slice(0,1),[]);
  assert.equal(idle.rows[0].overspeedPer100Km,null);
});
