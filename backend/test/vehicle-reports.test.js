const { test } = require("node:test");
const assert = require("node:assert/strict");
const pool = require("../src/config/db");
const provider = require("../src/services/traccar.service");
let getFixtureReport;
const { mock } = require("node:test");
mock.method(provider,"getReport",(...args)=>getFixtureReport(...args));
const { parseFilters, normalize, assemble, fetchDataset } = require("../src/services/vehicle-reports");
const { exportReport } = require("../src/services/report-export");

const installed = Date.parse("2025-11-02T05:00:00.000Z");
const vehicle = {id:"4",name:"=SUM(1,2)",registration:"TEST",device_id:"65",installation:new Date(installed).toISOString()};
const filters = parseFilters({
  from:"2025-11-02T00:00:00-04:00",to:"2025-11-03T00:00:00-05:00",timezone:"America/New_York",
});
const window = {...filters,installed,from:installed+1,now:filters.to};
const raw = (id,fixTime,serverTime=fixTime) => ({
  id,deviceId:65,fixTime,serverTime,valid:true,latitude:24.86+id/10000,longitude:67,speed:12,
});
const start=raw(1,"2025-11-02T05:30:00.000Z"),end=raw(2,"2025-11-02T06:30:00.000Z");
const middle=raw(3,"2025-11-02T06:00:00.000Z");
const trip = {
  deviceId:65,startPositionId:1,endPositionId:2,startTime:start.fixTime,endTime:end.fixTime,
  distance:1e7,maxSpeed:1e7,
};

test("report periods validate calendar dates and allow a DST-length day",()=>{
  assert.equal(filters.to-filters.from,25*60*60*1000);
  assert.throws(()=>parseFilters({from:"2025-02-30T00:00:00Z",to:"2025-03-03T00:00:00Z"}),{status:400});
  assert.throws(()=>parseFilters({from:"2025-11-10T00:00:00Z",to:"2025-11-01T00:00:00Z"}),{status:400});
});

test("trip normalization rejects previous-installation receipts and foreign device rows",()=>{
  const stale={...middle,serverTime:new Date(installed-1).toISOString()};
  const data=normalize(vehicle,window,[start,stale,end],[trip,{...trip,deviceId:66}],[]);
  assert.equal(data.trips.length,0);
  assert.equal(data.omitted,1);
});

test("utilization evidence lists validated fixes and unverified provider trips only on request",()=>{
  const stale={...middle,serverTime:new Date(installed-1).toISOString()};
  assert.equal(normalize(vehicle,window,[start,stale,end],[trip],[]).fixTimes,undefined);
  const data=normalize(vehicle,{...window,collect:true},[start,stale,end],[trip,{...trip,deviceId:66}],[]);
  assert.deepEqual(data.fixTimes,[Date.parse(start.fixTime),Date.parse(end.fixTime)]);
  assert.deepEqual(data.unverifiedTrips,[{start:Date.parse(trip.startTime),end:Date.parse(trip.endTime)}]);
  const verified=normalize(vehicle,{...window,collect:true},[start,middle,end],[trip],[]);
  assert.deepEqual([verified.trips.length,verified.unverifiedTrips.length],[1,0]);
});

test("overlaps are removed and long telemetry gaps do not add distance",()=>{
  const data=normalize(vehicle,window,[start,middle,end],[trip,trip],[]);
  assert.equal(data.trips.length,1);
  assert.equal(data.omitted,1);
  assert.equal(data.trips[0].distance,null);
  assert.equal(data.trips[0].averageSpeed,null);
  assert.equal(data.trips[0].maxSpeed,22.224);
  const details=normalize(vehicle,window,[start,middle,end],[trip],[],data.trips[0].id);
  assert.deepEqual(details.route.points.map(point=>point.segment),[0,1,2]);
});

test("all export formats use one authorized dataset and preserve DST offsets",async()=>{
  const data=normalize(vehicle,window,[start,middle,end],[trip],[]);
  const report=assemble({...data,vehicles:[vehicle]},"trips",filters,false);
  const csv=(await exportReport(report,"csv")).body.toString();
  assert.match(csv,/'=SUM/);
  assert.match(csv,/01:30:00 GMT-04:00/);
  assert.match(csv,/01:30:00 GMT-05:00/);
  assert.equal((await exportReport(report,"xlsx")).body.subarray(0,2).toString(),"PK");
  assert.equal((await exportReport(report,"pdf")).body.subarray(0,4).toString(),"%PDF");
  await assert.rejects(exportReport({...report,totalRows:501},"pdf"),{status:413});
});

test("Karachi report windows group activity and export with the same offset",async()=>{
  const bounds=parseFilters({
    from:"2025-11-01T19:00:00.000Z",to:"2025-11-02T19:00:00.000Z",timezone:"Asia/Karachi",
  });
  assert.equal(bounds.day(Date.parse("2025-11-01T19:00:00.000Z")),"2025-11-02");
  const data=normalize(vehicle,{...bounds,installed,now:bounds.to},[start,middle,end],[trip],[]);
  const report=assemble({...data,vehicles:[vehicle]},"trips",bounds,false);
  assert.equal(report.rows[0].day,"2025-11-02");
  assert.match((await exportReport(report,"csv")).body.toString(),/10:30:00 GMT\+05:00/);
});

test("verified trip identity is independent of database time zone text and bound to the installation",()=>{
  const id=row=>normalize(row,window,[start,middle,end],[trip],[]).trips[0].id;
  const utc=id(vehicle);
  assert.match(utc,/^[a-f0-9]{64}$/);
  // The same installation instant rendered in another session time zone keeps the identity.
  assert.equal(id({...vehicle,installation:"2025-11-02 10:00:00+05"}),utc);
  assert.notEqual(normalize(vehicle,{...window,installed:installed-1000},[start,middle,end],[trip],[]).trips[0].id,utc);
  assert.notEqual(id({...vehicle,id:"5"}),utc);
  // Repeated requests and wider or later-ending report windows produce the same identity.
  assert.equal(id(vehicle),utc);
  const wider={...window,from:installed+1,to:filters.to+86400000,now:filters.to+86400000};
  assert.equal(normalize(vehicle,wider,[start,middle,end],[trip],[]).trips[0].id,utc);
  // A changed provider boundary is a different trip, never the same identity.
  const shorter={...trip,endPositionId:3,endTime:middle.fixTime};
  assert.notEqual(normalize(vehicle,window,[start,middle,end],[shorter],[]).trips[0].id,utc);
});

test("trip exports carry manual categories with formula-safe reasons and category totals",async()=>{
  const data=normalize(vehicle,window,[start,middle,end],[trip],[]);
  const trips=data.trips.map(row=>({...row,category:"business",categoryReason:"=cmd",categoryNotes:"@note"}));
  const report={...assemble({...data,trips,vehicles:[vehicle]},"trips",{...filters,category:"business"},false),
    classification:{filter:"business",unmatched:2,summary:[
      {category:"unclassified",trips:0,distance:null,duration:0,partialDistance:false},
      {category:"business",trips:1,distance:1.5,duration:3600,partialDistance:true},
      {category:"personal",trips:0,distance:null,duration:0,partialDistance:false}]}};
  const csv=(await exportReport(report,"csv")).body.toString();
  assert.match(csv,/"Category","Classification reason","Classification notes"/);
  assert.match(csv,/"Business","'=cmd","'@note"/);
  assert.match(csv,/"Trip category filter","Business"/);
  assert.match(csv,/Business 1 trips, 1\.500 km \(partial\)/);
  assert.match(csv,/"Classified trips without a matching verified trip","2"/);
  assert.equal((await exportReport(report,"pdf")).body.subarray(0,4).toString(),"%PDF");
  assert.equal((await exportReport(report,"xlsx")).body.subarray(0,2).toString(),"PK");
});

const stationary=raw(77,"2025-11-02T05:17:33.000Z");
const moving=raw(78,"2025-11-02T05:23:14.000Z");
const shortStop={deviceId:65,positionId:77,startTime:stationary.fixTime,endTime:stationary.fixTime};
const shortTrip={deviceId:65,startPositionId:78,endPositionId:78,startTime:moving.fixTime,endTime:moving.fixTime};
const verifiedVehicle={...vehicle,historyAvailable:true};

test("verified zero-duration rows are diagnostic only, preserving the 341-second stop",()=>{
  const first=normalize(vehicle,window,[stationary],[],[shortStop]);
  const second=normalize(vehicle,window,[stationary,moving],[shortTrip],[{...shortStop,endTime:moving.fixTime}]);
  for(const [data,active,stopped] of [[first,0,0],[second,1,341]]){
    const dataset={...data,vehicles:[verifiedVehicle]};
    const report=assemble(dataset,"activity",filters);
    assert.equal(report.omitted,0);
    assert.equal(report.zeroDurationIntervals,1);
    assert.equal(report.totals.activeVehicles,active);
    assert.equal(report.totals.stopped,stopped);
    assert.equal(report.totals.trips,0);
    assert.equal(report.totals.distance,null);
    assert.equal(assemble(dataset,"trips",filters).totalRows,0);
    assert.equal(assemble(dataset,"mileage",filters).totalRows,0);
    assert.equal(assemble(dataset,"stops",filters).totalRows,active);
  }
});

test("unverified or malformed zero-duration rows remain omissions, and foreign rows are ignored",()=>{
  const zeroAt=(value)=>({...shortStop,startTime:value,endTime:value});
  const prior=new Date(installed-1).toISOString();
  for(const [label,row,points,reportWindow] of [
    ["unknown position",{...shortStop,positionId:99},[stationary],window],
    ["foreign referenced point",shortStop,[{...stationary,deviceId:66}],window],
    ["wrong trip end reference",{...shortTrip,endPositionId:77},[moving],window],
    ["before installation",zeroAt(prior),[raw(77,prior)],window],
    ["stale receipt",shortStop,[{...stationary,serverTime:prior}],window],
    ["invalid receipt",shortStop,[{...stationary,serverTime:"invalid"}],window],
    ["outside window",shortStop,[stationary],{...window,to:Date.parse(stationary.fixTime)}],
    ["invalid timestamp",zeroAt("invalid"),[stationary],window],
    ["reversed",{...shortStop,endTime:new Date(installed+1).toISOString()},[stationary],window],
  ]){
    const isTrip=Object.hasOwn(row,"startPositionId");
    const result=normalize(vehicle,reportWindow,points,isTrip?[row]:[],isTrip?[]:[row]);
    assert.equal(result.omitted,1,label);
    assert.equal(result.zeroDurationIntervals,0,label);
  }
  const foreign=normalize(vehicle,window,[stationary],[],[{...shortStop,deviceId:66}]);
  assert.equal(foreign.omitted,0);
  assert.equal(foreign.zeroDurationIntervals,0);

  const overlapping=normalize(vehicle,window,[stationary,moving,middle],[],
    [{...shortStop,endTime:middle.fixTime},{...shortStop,positionId:78,startTime:moving.fixTime,endTime:moving.fixTime}]);
  assert.equal(overlapping.omitted,1);
  assert.equal(overlapping.zeroDurationIntervals,0);
  assert.equal(overlapping.stops.length,1);
});

test("report scope denies unavailable vehicles and rechecks mapping after provider calls",async(t)=>{
  const auth={tenantId:"7",userId:"3",tokenVersion:0};
  const selected={...filters,vehicles:[vehicle.id]};
  const mapping={...vehicle,inventory_id:"36",installed_ms:installed};
  let available=false;
  let providerCalls=0;
  t.mock.method(pool,"query",async (sql,params)=>{
    assert.match(sql,/WHERE v.tenant_id=\$1/);
    assert.equal(params[0],auth.tenantId);
    assert.deepEqual(params[3],[vehicle.id]);
    return {rows:available?[providerCalls?{...mapping,installation:new Date(installed+1000).toISOString()}:mapping]:[]};
  });
  getFixtureReport=async (kind,params)=>{
    providerCalls++;
    assert.equal(params.deviceId,vehicle.device_id);
    assert.ok(Date.parse(params.from)>installed);
    return kind==="route"?[stationary]:kind==="stops"?[shortStop]:[];
  };
  await assert.rejects(fetchDataset(auth,selected),{status:404});
  assert.equal(providerCalls,0);
  available=true;
  await assert.rejects(fetchDataset(auth,selected),{status:409});
  assert.equal(providerCalls,3);
});

test("report feedback distinguishes validated zero durations and conditional warnings",async()=>{
  const {reportFeedback}=await import("../../frontend/src/services/report-feedback.js");
  const result={omitted:0,zeroDurationIntervals:0,totals:{activeVehicles:0},vehicles:[verifiedVehicle]};
  assert.deepEqual(reportFeedback(result),[]);
  assert.match(reportFeedback({...result,omitted:1})[0],/^1 interval was omitted /);
  assert.match(reportFeedback({...result,omitted:2})[0],/^2 intervals were omitted /);
  assert.match(reportFeedback({...result,zeroDurationIntervals:1})[0],/too few verified GPS observations/);
  assert.deepEqual(reportFeedback({...result,zeroDurationIntervals:1,totals:{activeVehicles:1}}),[]);
  assert.match(reportFeedback({...result,vehicles:[verifiedVehicle,{historyAvailable:false}]})[0],/without a verified installation/);
});

test("the fleet-day pilot bounds large fleets and exposes verified subtotals and failures",async(t)=>{
  const {prototypeFleetDay}=require("../src/services/vehicle-reports");
  const now=Date.parse("2026-12-19T06:00:00Z");
  t.mock.method(Date,"now",()=>now);
  const startTime="2026-12-19T05:00:00.000Z";
  const endTime="2026-12-19T05:01:00.000Z";
  const auth={tenantId:"7",userId:"3",tokenVersion:0};
  const installed_ms=Date.parse("2026-12-19T04:00:00Z");
  const mappings=Array.from({length:20},(_,index)=>({
    id:String(index+1),device_id:String(index+100),inventory_id:String(index+50),
    installation:new Date(installed_ms).toISOString(),installed_ms,fleet_size:250,
  }));
  mappings[19].inventory_id=null;
  let changes=false,queries=0,requests=0,active=0,peak=0;
  t.mock.method(pool,"query",async(sql,params)=>{
    assert.match(sql,/v\.tenant_id=\$1 AND v\.archived_at IS NULL/);
    assert.deepEqual(params,["7","3",0,20]);
    queries++;
    return {rows:changes ? mappings.map(row=>({...row,installation:"changed"})) : mappings};
  });
  getFixtureReport=async(kind,params)=>{
    assert.ok(Date.parse(params.from)>installed_ms);
    assert.equal(Date.parse(params.to),now);
    assert.ok(Number(params.deviceId)<119);
    requests++;
    active++;peak=Math.max(peak,active);
    try {
      await Promise.resolve();
      if(params.deviceId==="100") throw Error("fixture outage");
      if(params.deviceId==="101") return [];
      if(params.deviceId==="102") return kind==="route" ? [
        {...raw(1,startTime),deviceId:999},{...raw(2,endTime),deviceId:999},
      ] : [];
      return kind==="route" ? [
        {...raw(1,startTime),deviceId:params.deviceId},{...raw(2,endTime),deviceId:params.deviceId},
      ] : [{...trip,deviceId:params.deviceId,startTime,endTime}];
    } finally {active--;}
  };
  const pending=prototypeFleetDay(auth);
  await assert.rejects(prototypeFleetDay(auth),{status:503});
  const result=await pending;
  assert.equal(queries,2);
  assert.equal(requests,38);
  assert.equal(peak,2);
  assert.equal(result.day,"2026-12-19");
  assert.equal(result.range.from,"2026-12-18T19:00:00.000Z");
  assert.deepEqual(result.coverage,{totalVehicles:250,inspected:20,budgetSkipped:230,
    verified:16,noInstallation:1,noValidFix:2,providerUnavailable:1,deadlineSkipped:0,omitted:0});
  assert.equal(result.observedSubtotal.trips,16);
  assert.equal(result.observedSubtotal.averageDuration,60);
  assert.ok(result.observedSubtotal.distance>0);
  const previous=getFixtureReport;
  getFixtureReport=(...args)=>{changes=true;return previous(...args);};
  await assert.rejects(prototypeFleetDay(auth),{status:409});
});

test("the fleet-day pilot discards oversized responses and stops admitting reads at its deadline",async(t)=>{
  const {prototypeFleetDay}=require("../src/services/vehicle-reports");
  const now=Date.parse("2026-12-19T06:00:00Z");
  const installed_ms=now-3600000;
  t.mock.method(Date,"now",()=>now);
  const deadline=new AbortController();
  const timeout=t.mock.method(AbortSignal,"timeout",ms=>{
    assert.equal(ms,35000);
    return deadline.signal;
  });
  const rows=Array.from({length:4},(_,index)=>({
    id:String(index+1),device_id:String(index+100),inventory_id:String(index+50),
    installation:new Date(installed_ms).toISOString(),installed_ms,fleet_size:4,
  }));
  t.mock.method(pool,"query",async()=>({rows}));
  const requests=[];
  getFixtureReport=async(kind,{deviceId},signal)=>{
    requests.push([kind,deviceId]);
    if(deviceId==="100") return kind==="route" ? Array(40001).fill(null) : [];
    assert.equal(deviceId,"101");
    deadline.abort();
    signal.throwIfAborted();
  };
  const result=await prototypeFleetDay({tenantId:"7",userId:"3",tokenVersion:0});
  assert.equal(timeout.mock.callCount(),1);
  assert.deepEqual(requests,[["route","100"],["trips","100"],["route","101"],["trips","101"]]);
  assert.equal(result.coverage.providerUnavailable,2);
  assert.equal(result.coverage.deadlineSkipped,2);
  assert.equal(result.coverage.verified,0);
  assert.equal(result.observedSubtotal,null);
});

// FLT-01 fleet-wide slices against a simulated provider and an in-memory tenant fleet.
function simulatedFleet(t,{size,untracked=[],now}) {
  process.env.JWT_SECRET ??= "fixture-only-secret-for-continuation-signing-0001";
  const installed_ms=now-6*3600000;
  const fleet=Array.from({length:size},(_,index)=>({
    id:String(index+1),device_id:String(index+1000),inventory_id:untracked.includes(index+1)?null:String(index+500),
    installation:new Date(installed_ms).toISOString(),installed_ms,
  }));
  const state={fleet,sliceQueries:0,censusQueries:0,mutateSlice:null};
  t.mock.method(pool,"query",async(sql,params)=>{
    assert.deepEqual(params.slice(0,3),["7","3",0]);
    assert.match(sql,/v\.tenant_id=\$1 AND v\.archived_at IS NULL/);
    if(/count\(\*\)/.test(sql)) {
      state.censusQueries++;
      const tracked=state.fleet.filter(row=>row.inventory_id!=null).length;
      return {rows:[{total:state.fleet.length,tracked,max_id:state.fleet.at(-1)?.id??"0"}]};
    }
    state.sliceQueries++;
    assert.equal(params[4],20);
    const rows=state.fleet.filter(row=>BigInt(row.id)>BigInt(params[3])).slice(0,params[4]).map(row=>({...row}));
    return {rows:state.mutateSlice?state.mutateSlice(rows):rows};
  });
  return state;
}
const fleetAuth={tenantId:"7",userId:"3",tokenVersion:0};
const simulatedReport=({fail=[],noFix=[]}={})=>async(kind,params)=>{
  await new Promise(resolve=>setImmediate(resolve));
  const device=Number(params.deviceId);
  if(fail.includes(device)) throw Error("simulated provider outage");
  const startTime=new Date(Date.parse(params.from)+60000).toISOString();
  const endTime=new Date(Date.parse(params.from)+660000).toISOString();
  if(kind==="route") return noFix.includes(device)?[]:[
    {...raw(1,startTime),deviceId:device},{...raw(2,endTime),deviceId:device}];
  return noFix.includes(device)?[]:[{...trip,deviceId:device,startTime,endTime}];
};

test("fleet-day slices resume across the whole fleet with bounded provider concurrency",async(t)=>{
  const {fleetDaySlice}=require("../src/services/vehicle-reports");
  const now=Date.parse("2026-12-19T06:00:00Z");
  t.mock.method(Date,"now",()=>now);
  const db=simulatedFleet(t,{size:45,untracked:[5,30],now});
  const requested=new Map();
  let inFlight=0,peak=0;
  const base=simulatedReport({fail:[1010],noFix:[1020]});
  getFixtureReport=async(kind,params,signal)=>{
    requested.set(`${kind}:${params.deviceId}`,(requested.get(`${kind}:${params.deviceId}`)??0)+1);
    inFlight++;peak=Math.max(peak,inFlight);
    try { return await base(kind,params,signal); } finally { inFlight--; }
  };
  const slices=[];
  let result=await fleetDaySlice(fleetAuth,{});
  slices.push(result);
  while(result.continuation) { result=await fleetDaySlice(fleetAuth,{continuation:result.continuation}); slices.push(result); }
  assert.deepEqual(slices.map(slice=>[slice.status,slice.coverage.processed]),[["in_progress",20],["in_progress",40],["finished",45]]);
  // Two vehicles at a time, each with a route and a trips read.
  assert.ok(peak<=4);
  // Every tracked vehicle is read exactly once; untracked vehicles are never sent to the provider.
  assert.equal(requested.size,86);
  assert.ok([...requested.values()].every(count=>count===1));
  assert.equal(requested.has("route:1004"),false);
  assert.deepEqual(result.coverage,{totalVehicles:45,trackedVehicles:43,remaining:0,processed:45,verified:41,
    noInstallation:2,noValidFix:1,providerUnavailable:1,omitted:0});
  // One outage and one vehicle without a fix keep the result partial, with the verified subtotal labelled as such.
  assert.equal(result.complete,false);
  assert.equal(result.observedSubtotal.trips,41);
  assert.equal(result.observedSubtotal.averageDuration,600);
  assert.equal(result.day,"2026-12-19");
  assert.equal(result.range.from,"2026-12-18T19:00:00.000Z");
  // The window is fixed by the first slice and reused by every later slice.
  assert.ok(slices.every(slice=>slice.range.to===slices[0].range.to));
  assert.equal(db.censusQueries,2);

  // A fully verified fleet is complete; a fleet that changes before the last slice is not.
  getFixtureReport=simulatedReport();
  let full=await fleetDaySlice(fleetAuth,{});
  while(full.continuation) full=await fleetDaySlice(fleetAuth,{continuation:full.continuation});
  assert.deepEqual([full.complete,full.coverage.verified,full.fleetChanged],[true,43,false]);
  let changed=await fleetDaySlice(fleetAuth,{});
  db.fleet.push({...db.fleet.at(-1),id:"46",device_id:"1045",inventory_id:"545"});
  while(changed.continuation) changed=await fleetDaySlice(fleetAuth,{continuation:changed.continuation});
  assert.deepEqual([changed.status,changed.fleetChanged,changed.complete],["finished",true,false]);
});

test("fleet-day continuations are bound to the session and reject tampering, expiry and access changes",async(t)=>{
  const {fleetDaySlice}=require("../src/services/vehicle-reports");
  let now=Date.parse("2026-12-19T06:00:00Z");
  t.mock.method(Date,"now",()=>now);
  const db=simulatedFleet(t,{size:30,now});
  getFixtureReport=simulatedReport();
  const first=await fleetDaySlice(fleetAuth,{});
  const [body,signature]=first.continuation.split(".");
  const state=JSON.parse(Buffer.from(body,"base64url").toString());
  const forged=Buffer.from(JSON.stringify({...state,cursor:"29",coverage:{...state.coverage,verified:29}})).toString("base64url");
  await assert.rejects(fleetDaySlice(fleetAuth,{continuation:`${forged}.${signature}`}),{status:400});
  await assert.rejects(fleetDaySlice({...fleetAuth,userId:"4"},{continuation:first.continuation}),{status:400});
  await assert.rejects(fleetDaySlice({...fleetAuth,tokenVersion:1},{continuation:first.continuation}),{status:400});
  await assert.rejects(fleetDaySlice(fleetAuth,{continuation:"x".repeat(5000)}),{status:400});
  await assert.rejects(fleetDaySlice(fleetAuth,{continuation:first.continuation,vehicleId:"1"}),{status:400});
  // A vehicle whose installation changes during provider reads invalidates the slice.
  db.mutateSlice=rows=>{ if(db.sliceQueries%2===0) rows[0].installation="changed"; return rows; };
  await assert.rejects(fleetDaySlice(fleetAuth,{continuation:first.continuation}),{status:409});
  db.mutateSlice=null;
  now+=30*60000;
  await assert.rejects(fleetDaySlice(fleetAuth,{continuation:first.continuation}),{status:400});
  // Only one fleet slice runs per process at a time.
  now-=30*60000;
  const pending=fleetDaySlice(fleetAuth,{});
  await assert.rejects(fleetDaySlice(fleetAuth,{}),{status:503});
  await pending;
});

test("fleet-day slices time out slow vehicles and never advance past vehicles cut off by the slice deadline",async(t)=>{
  const {fleetDaySlice}=require("../src/services/vehicle-reports");
  const now=Date.parse("2026-12-19T06:00:00Z");
  t.mock.method(Date,"now",()=>now);
  simulatedFleet(t,{size:6,now});
  let slice=new AbortController();
  const vehicleTimers=[];
  t.mock.method(AbortSignal,"timeout",ms=>{
    if(ms===25000) return slice.signal;
    assert.equal(ms,10000);
    const controller=new AbortController();
    vehicleTimers.push(controller);
    return controller.signal;
  });
  const hang=signal=>new Promise((_,fail)=>signal.addEventListener("abort",()=>fail(signal.reason),{once:true}));
  const fine=simulatedReport();
  getFixtureReport=async(kind,params,signal)=>{
    // Vehicle 2 hangs until its own ten-second timeout fires.
    if(params.deviceId==="1001") { queueMicrotask(()=>vehicleTimers.at(-1).abort()); return hang(signal); }
    // Vehicle 4 is still reading when the slice deadline expires.
    if(params.deviceId==="1003") { setImmediate(()=>slice.abort()); return hang(signal); }
    return fine(kind,params,signal);
  };
  const first=await fleetDaySlice(fleetAuth,{});
  assert.equal(first.status,"in_progress");
  assert.equal(first.coverage.providerUnavailable,1);
  assert.ok(first.coverage.processed<=3);
  const state=JSON.parse(Buffer.from(first.continuation.split(".")[0],"base64url").toString());
  assert.ok(BigInt(state.cursor)<4n);
  // The next slice resumes at the first uncommitted vehicle and completes the fleet.
  slice=new AbortController();
  getFixtureReport=async(kind,params,signal)=>params.deviceId==="1001"?hang(signal):fine(kind,params,signal);
  let result=await fleetDaySlice(fleetAuth,{continuation:first.continuation});
  while(result.continuation) result=await fleetDaySlice(fleetAuth,{continuation:result.continuation});
  assert.deepEqual([result.coverage.processed,result.coverage.verified,result.coverage.providerUnavailable,result.complete],[6,5,1,false]);
});
