const { createHash, createHmac, timingSafeEqual } = require("node:crypto");
const pool = require("../config/db");
const { getReport } = require("./traccar.service");
const { providerTime, validProviderFix } = require("./vehicle-telemetry");
const historySummaries = require("./history-summaries");

const DAY = 86400000;
const MAX_VEHICLES = 10;
const MAX_POINTS = 40000;
const MAX_RECORDS = 10000;
const TYPES = ["trips", "stops", "mileage", "activity"];
class ReportError extends Error {
  constructor(status,message) { super(message); this.status=status; }
}
const reject = (status,message) => { throw new ReportError(status,message); };
const iso = value => new Date(value).toISOString();
const time = value => typeof value==="string" && /(?:Z|[+-]\d\d:\d\d)$/.test(value) ? Date.parse(value) : NaN;
function filterTime(value) {
  if(typeof value!=="string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(value)) return NaN;
  const date=new Date(value.slice(0,10)+"T00:00:00.000Z");
  return Number.isFinite(+date) && date.toISOString().slice(0,10)===value.slice(0,10) ? time(value) : NaN;
}
const numeric = value => Number.isFinite(value) && value>=0;
const id = value => typeof value==="string" && /^[1-9]\d{0,18}$/.test(value) && BigInt(value)<=9223372036854775807n;
const bounded = (value, max, fallback) => value==null ? fallback
  : typeof value==="string" && /^\d{1,9}$/.test(value) && +value>=1 && +value<=max
    ? +value : reject(400,"Invalid pagination.");

function parseFilters(query) {
  const fields=["from","to","timezone","vehicleId","page","limit","sort","category"];
  if (Object.keys(query).some(key=>!fields.includes(key))) reject(400,"Unsupported report filter.");
  const from=filterTime(query.from),to=filterTime(query.to);
  if (from<0 || !(to>from) || to-from>31*DAY+7200000 || from>Date.now() || to>Date.now()+2*DAY) {
    reject(400,"Choose a valid report period of up to 31 calendar days.");
  }
  const tz=query.timezone??"UTC";
  if(typeof tz!=="string" || tz.length>64) reject(400,"Invalid timezone.");
  let day;
  try {
    const formatter=new Intl.DateTimeFormat("en-CA",{timeZone:tz,year:"numeric",month:"2-digit",day:"2-digit"});
    day=value=>formatter.format(new Date(value));
  } catch { reject(400,"Invalid timezone."); }
  const vehicles=query.vehicleId==null?[]:Array.isArray(query.vehicleId)?query.vehicleId:[query.vehicleId];
  if(vehicles.length>MAX_VEHICLES || vehicles.some(value=>!id(value))) reject(400,"Select up to 10 valid vehicle IDs.");
  const sort=query.sort??"newest";
  if(!["newest","oldest","distance","duration","vehicle"].includes(sort)) reject(400,"Invalid sort order.");
  const category=query.category??"all";
  if(!["all","unclassified","business","personal"].includes(category)) reject(400,"Unsupported trip category.");
  return {from,to,timezone:tz,day,vehicles:[...new Set(vehicles)],sort,category,
    page:bounded(query.page,10000,1),limit:bounded(query.limit,100,25)};
}

// WC-03 / WC-D05: an operator scope ({operator:true,tenantId}) comes only from operatorForVehicle, which has already
// resolved the Platform or Reseller administrator's access to this customer; customer scopes keep the user check.
async function scope(auth,ids,limit=MAX_VEHICLES+1,search=null) {
  return (await pool.query(`SELECT v.id,v.name,v.registration_number AS registration,
    v.traccar_device_id AS device_id,d.id AS inventory_id,
    v.gps_installed_at::text AS installation,
    EXISTS (SELECT 1 FROM vehicle_completed_installations h WHERE (h.vehicle_id,h.tenant_id)=(v.id,v.tenant_id)) AS completed_history,
    extract(epoch FROM v.gps_installed_at)*1000 AS installed_ms,
    extract(epoch FROM v.archived_at)*1000 AS archived_ms
    FROM vehicles v JOIN tenants t ON t.id=v.tenant_id AND (${auth.operator?"$2::text IS NULL AND $3::text IS NULL":"t.status='active'"})
    ${auth.operator?"":`JOIN users u ON u.tenant_id=t.id AND u.id=$2 AND u.is_active AND u.token_version=$3
      AND u.role IN ('tenant_admin','manager','viewer')`}
    LEFT JOIN gps_devices d ON d.traccar_device_id=v.traccar_device_id AND d.tenant_id=v.tenant_id
      AND d.lifecycle_status='installed'
    WHERE v.tenant_id=$1 AND ($4::bigint[] IS NULL OR v.id=ANY($4))
      AND ($6::text IS NULL OR strpos(lower(v.name),lower($6))>0 OR strpos(lower(v.registration_number),lower($6))>0)
    ORDER BY v.id LIMIT $5`,[auth.tenantId,auth.operator?null:auth.userId,auth.operator?null:auth.tokenVersion,ids.length?ids:null,limit,search])).rows;
}
function eligible(v) { return v.inventory_id!=null && v.installation!=null; }
function vehicle(v) { return {id:v.id,name:v.name,registration:v.registration,historyAvailable:eligible(v)||v.completed_history===true}; }
async function options(auth,query) {
  if(Object.keys(query).some(key=>key!=="q") ||
      (query.q!=null && (typeof query.q!=="string" || query.q.length>100))) reject(400,"Invalid vehicle search.");
  const rows=await scope(auth,[],101,query.q?.trim()||null);
  return {vehicles:rows.slice(0,100).map(vehicle),more:rows.length>100};
}
function point(raw, window, deviceId) {
  const at=providerTime(raw?.fixTime),received=providerTime(raw?.serverTime);
  if(String(raw?.deviceId)!==deviceId || !(at>=window.from&&at<window.to) ||
      !(received>window.installed&&received<=window.now) || (window.ended!=null && received>=window.ended) || at>window.now+60000 ||
      !validProviderFix(raw)) return null;
  return {id:String(raw.id),at,latitude:raw.latitude,longitude:raw.longitude,
    speed:numeric(raw.speed)?raw.speed*1.852:null,
    course:Number.isFinite(raw.course)&&raw.course>=0&&raw.course<360?raw.course:null,
    ignition:typeof raw.attributes?.ignition==="boolean"?raw.attributes.ignition:null};
}

function distance(a,b) {
  const rad=Math.PI/180;
  const h=Math.sin((b.latitude-a.latitude)*rad/2)**2+
    Math.cos(a.latitude*rad)*Math.cos(b.latitude*rad)*Math.sin((b.longitude-a.longitude)*rad/2)**2;
  return 12742*Math.asin(Math.sqrt(Math.min(1,h)));
}
function routeSample(points) {
  const max=1000;
  const sampled=points.length<=max?points:Array.from({length:max},(_,i)=>points[Math.floor(i*(points.length-1)/(max-1))]);
  return {points:sampled.map(p=>({latitude:p.latitude,longitude:p.longitude,time:iso(p.at),speed:p.speed,course:p.course??null,segment:p.segment})),
    sampled:sampled.length<points.length,pointCount:points.length};
}
function lowerBound(points,target) {
  let start=0,end=points.length;
  while(start<end){const mid=(start+end)>>1;if(points[mid].at<target) start=mid+1;else end=mid;}
  return start;
}
function normalize(v,window,raw,tripRows,stopRows,tripId) {
  if(raw.length>MAX_POINTS || tripRows.length+stopRows.length>MAX_RECORDS) {
    reject(413,"Too much telemetry. Shorten the date range or select fewer vehicles.");
  }
  const observations=raw.filter(p=>String(p?.deviceId)===v.device_id)
    .map(p=>({at:time(p.fixTime),point:point(p,window,v.device_id)}))
    .filter(p=>Number.isFinite(p.at)).sort((a,b)=>a.at-b.at);
  const output={trips:[],stops:[],omitted:0,zeroDurationIntervals:0,route:null};
  // MIG-07: every validated fix inside this installation window, for interoperable history export.
  if(window.positions) output.positions=observations.flatMap(p=>p.point?[p.point]:[]);
  // Utilization evidence (opt-in): validated fix instants and provider trips that could not be verified.
  // An unverified trip leaves movement unknown for the time it spans; unparseable times span the window.
  if(window.collect){
    output.fixTimes=[...new Set(observations.flatMap(p=>p.point?[p.at]:[]))];
    output.unverifiedTrips=[];
  }
  const unverified=(type,start,end)=>{
    if(type==="trips"&&output.unverifiedTrips) output.unverifiedTrips.push(Number.isFinite(start)&&Number.isFinite(end)
      ?{start:Math.min(start,end),end:Math.max(start,end)}:{start:-Infinity,end:Infinity});
  };
  const intervals=[...tripRows.map(row=>({type:"trips",row})),...stopRows.map(row=>({type:"stops",row}))]
    .filter(({row})=>String(row?.deviceId)===v.device_id)
    .map(item=>({...item,start:time(item.row.startTime),end:time(item.row.endTime)}))
    .sort((a,b)=>a.start-b.start || a.end-b.end);
  let previousEnd=-Infinity;
  for(const {row,type,start,end} of intervals){
    if(!(start>=window.from&&end<window.to&&end>=start) || start<previousEnd){output.omitted++;unverified(type,start,end);continue;}
    const startIndex=lowerBound(observations,start);
    const endIndex=lowerBound(observations,end+1);
    const candidates=observations.slice(startIndex,endIndex);
    const points=candidates.map(p=>p.point);
    const startId=type==="trips"?row.startPositionId:row.positionId;
    const first=points.find(p=>p?.at===start&&p.id===String(startId));
    const last=points.findLast(p=>p?.at===end&&(type==="stops"||p.id===String(row.endPositionId)));
    if(!first || !last || points.some(p=>!p)){output.omitted++;unverified(type,start,end);continue;}
    if(start===end){
      if(!(start>window.installed) || filterTime(row.startTime)!==start || filterTime(row.endTime)!==end ||
          !id(first.id) || !id(last.id)) output.omitted++;
      else output.zeroDurationIntervals++;
      unverified(type,start,end);
      continue;
    }
    previousEnd=end;
    // Stable identity persisted by trip classification. Use the normalized installation instant
    // rather than database text output, which depends on the session time zone.
    const reportId=createHash("sha256").update(JSON.stringify([v.id,iso(window.installed),type,first.id,last.id,start,end])).digest("hex");
    const duration=(end-start)/1000;
    const record={id:reportId,vehicleId:v.id,vehicle:v.name,registration:v.registration,
      start:iso(start),end:iso(end),duration,day:window.day(start),
      startLocation:[first.latitude,first.longitude],endLocation:[last.latitude,last.longitude],
      quality:"verified_bounds",gaps:0};
    let km=0,idle=0,off=0,classified=0;
    const routePoints=[];
    let previous=null;
    for(const p of points){
      if(previous?.at===p.at) continue;
      if(previous){
        const seconds=(p.at-previous.at)/1000;
        if(seconds>300) record.gaps++;
        else {
          km+=distance(previous,p);
          if(previous.ignition===p.ignition && p.ignition!==null){
            classified+=seconds;
            if(p.ignition===false)off+=seconds;
            else if(previous.speed!=null&&p.speed!=null&&previous.speed<=1&&p.speed<=1)idle+=seconds;
          }
        }
      }
      routePoints.push({...p,segment:record.gaps});
      previous=p;
    }
    if(type==="trips"){
      const speeds=points.flatMap(p=>p.speed==null?[]:[p.speed]);
      const kmRounded=Number(km.toFixed(6));
      Object.assign(record,{distance: record.gaps===routePoints.length-1?null:kmRounded,
        averageSpeed:record.gaps===0?kmRounded/(duration/3600):null,maxSpeed:speeds.length?Math.max(...speeds):null});
      if(tripId===reportId){
        output.route=routeSample(routePoints);
      }
    } else {
      Object.assign(record,{idle:classified>0&&idle>0?idle:null,ignitionOff:classified>0?off:null,
        ignitionCoverage:classified,duration});
    }
    output[type].push(record);
  }
  return output;
}

let active=0;
async function recheck(auth,rows) {
  if(!rows.length)return;
  const current=await scope(auth,rows.map(v=>v.id));
  if(rows.length!==current.length || rows.some((v,i)=>["id","inventory_id","device_id","installation"].some(k=>v[k]!==current[i][k]))) {
    reject(409,"Vehicle access changed while loading the report. Refresh and try again.");
  }
}
async function fetchDataset(auth,filters,tripId,options={}) {
  if(active>=3) reject(503,"Reporting is busy. Try again in a moment.");
  active++;
  const controller=new AbortController();
  try {
    const rows=await scope(auth,filters.vehicles);
    if(filters.vehicles.length&&rows.length!==filters.vehicles.length) reject(404,"Vehicle not found.");
    if(rows.length>MAX_VEHICLES) reject(400,"Select up to 10 vehicles for each report.");
    const result={trips:[],stops:[],omitted:0,zeroDurationIntervals:0,route:null,vehicles:rows.map(vehicle),access:rows};
    const deadline=AbortSignal.any([controller.signal,AbortSignal.timeout(35000)]);
    const windows = rows.filter(eligible);
    const historicalIds = rows.filter(v=>v.completed_history).map(v=>v.id);
    if (historicalIds.length) {
      const {rows:completed} = await pool.query(
        `SELECT v.id,v.name,v.registration_number AS registration,h.device_id,h.inventory_id,
          h.started_at::text AS installation,extract(epoch FROM h.started_at)*1000 AS installed_ms,
          extract(epoch FROM h.ended_at)*1000 AS ended_ms
          FROM vehicle_completed_installations h
          JOIN vehicles v ON (v.id,v.tenant_id)=(h.vehicle_id,h.tenant_id)
          JOIN gps_devices d ON (d.id,d.traccar_device_id)=(h.inventory_id,h.device_id)
          WHERE h.tenant_id=$1 AND h.vehicle_id=ANY($2::bigint[])
            AND h.started_at<$4::timestamptz AND h.ended_at>$3::timestamptz
          ORDER BY h.started_at,h.vehicle_id LIMIT 21`,
        [auth.tenantId,historicalIds,iso(filters.from),iso(filters.to)]
      );
      if (completed.length>20) reject(413,"Too many historical installations. Narrow the date range.");
      windows.push(...completed);
    }
    if(options.observations) result.windows=[];
    if(options.positions) result.positions=[];
    const captured=[];
    const archived=new Map(rows.map(v=>[v.id,v.archived_ms==null?null:Number(v.archived_ms)]));
    for(const v of windows){
      const installed=Number(v.installed_ms);
      const from=Math.max(filters.from,Math.floor(installed)+1);
      const ended=v.ended_ms==null?null:Number(v.ended_ms);
      const now=Date.now(),to=Math.min(filters.to,now+1,ended==null?Infinity:Math.ceil(ended));
      if(!(from<to))continue;
      // Eligible windows are recorded even when telemetry cannot be requested, so they count as unobserved.
      const evidence=options.observations?{vehicleId:v.id,inventoryId:v.inventory_id==null?null:String(v.inventory_id),
        from,to,archivedAt:archived.get(v.id)??null,fixTimes:[],unverifiedTrips:[],requested:false}:null;
      if(evidence) result.windows.push(evidence);
      if(!/^[1-9]\d*$/.test(v.device_id) || !Number.isSafeInteger(Number(v.device_id))) continue;
      const params={deviceId:v.device_id,from:iso(from),to:iso(to-1)};
      let reports;
      try {
        reports=await Promise.all(["route","trips","stops"].map(kind=>getReport(kind,params,deadline)));
      } catch(error) {
        if(error.code==="ERR_BAD_RESPONSE" && error.message.includes("maxContentLength")) {
          reject(413,"Traccar could not return this volume. Shorten the date range.");
        }
        reject(502,"Historical telemetry is temporarily unavailable.");
      }
      if(!reports.every(Array.isArray)) reject(502,"Traccar returned an invalid report.");
      const normalized=normalize(v,{from,to,now,installed,ended,day:filters.day,collect:Boolean(evidence),positions:Boolean(options.positions)},...reports,tripId);
      if(options.positions){
        result.positions.push({vehicleId:v.id,vehicle:v.name,registration:v.registration,from,to,points:normalized.positions});
        if(result.positions.reduce((total,window)=>total+window.points.length,0)>MAX_POINTS*2.5) reject(413,"Too many positions. Shorten the date range.");
      }
      if(evidence) Object.assign(evidence,{fixTimes:normalized.fixTimes,unverifiedTrips:normalized.unverifiedTrips,requested:true});
      captured.push({window:v,records:[...normalized.trips,...normalized.stops]});
      result.trips.push(...normalized.trips);result.stops.push(...normalized.stops);
      result.omitted+=normalized.omitted;
      result.zeroDurationIntervals+=normalized.zeroDurationIntervals;
      if(normalized.route)result.route=normalized.route;
      if(result.trips.length+result.stops.length>MAX_RECORDS) reject(413,"Too many report rows. Narrow your filters.");
    }
    // Recheck allocation, access, identity and installation after all provider I/O.
    await recheck(auth,rows);
    // WC-09: keep verified trips and stops as 12-month summaries (idempotent; never affects this report).
    await historySummaries.captureFromReport(auth.tenantId,captured);
    return result;
  } finally {controller.abort();active--;}
}

function summary(trips,stops) {
  const sum=(rows,field)=>rows.reduce((total,row)=>total+(row[field]??0),0);
  const known=trips.filter(t=>t.distance!=null);
  const speed=trips.flatMap(t=>t.maxSpeed==null?[]:[t.maxSpeed]);
  return {
    distance:known.length?sum(known,"distance"):null,trips:trips.length,moving:sum(trips,"duration"),
    stopped:sum(stops,"duration"),averageDistance:known.length?sum(known,"distance")/known.length:null,
    averageDuration:trips.length?sum(trips,"duration")/trips.length:null,maxSpeed:speed.length?Math.max(...speed):null,
    activeVehicles:new Set([...trips,...stops].map(row=>row.vehicleId)).size,
    idle:stops.some(s=>s.idle!=null)?sum(stops,"idle"):null,
    partialDistance:trips.some(t=>t.distance==null||t.gaps>0),
  };
}
function assemble(dataset,type,filters,paginate=true) {
  const {trips,stops,vehicles,omitted,zeroDurationIntervals=0}=dataset;
  const byVehicle=new Map(vehicles.map(v=>[v.id,{v,trips:[],stops:[],days:new Map()}]));
  const days=new Map();
  for(const trip of trips){
    const entry=byVehicle.get(trip.vehicleId);
    entry.trips.push(trip);
    if(!entry.days.has(trip.day))entry.days.set(trip.day,[]);
    entry.days.get(trip.day).push(trip);
    if(!days.has(trip.day))days.set(trip.day,[]);
    days.get(trip.day).push(trip);
  }
  for(const stop of stops) byVehicle.get(stop.vehicleId).stops.push(stop);
  const activity=[...byVehicle.values()].map(({v,trips:t,stops:s})=>({vehicleId:v.id,vehicle:v.name,registration:v.registration,
    historyAvailable:v.historyAvailable,...summary(t,s)}));
  const mileage=[...byVehicle.values()].flatMap(({v,days})=>[...days].map(([day,t])=>({
    vehicleId:v.id,vehicle:v.name,registration:v.registration,day,...summary(t,[])})));
  const trend=[...days].sort(([a],[b])=>a.localeCompare(b)).map(([day,t])=>({day,...summary(t,[])}));
  const list={trips,stops,mileage,activity}[type];
  const order={
    newest:(a,b)=>(b.start??b.day??"").localeCompare(a.start??a.day??""),
    oldest:(a,b)=>(a.start??a.day??"").localeCompare(b.start??b.day??""),
    distance:(a,b)=>(b.distance??-1)-(a.distance??-1),
    duration:(a,b)=>(b.duration??b.moving)-(a.duration??a.moving),
    vehicle:(a,b)=>a.vehicle.localeCompare(b.vehicle),
  };
  const sorted=[...list].sort(order[filters.sort]);
  const offset=(filters.page-1)*filters.limit;
  return {type,rows:paginate?sorted.slice(offset,offset+filters.limit):sorted,totalRows:sorted.length,
    page:filters.page,limit:filters.limit,totals:summary(trips,stops),trend,vehicles,omitted,zeroDurationIntervals,
    range:{from:iso(filters.from),to:iso(filters.to),timezone:filters.timezone}};
}

// Local pilot for the current Karachi day. Keep it off the dashboard until provider load is measured.
const FLEET_DAY_LIMIT = 20;
let fleetDayActive = false;

async function fleetDayScope(auth) {
  const {rows} = await pool.query(`
    SELECT v.id, v.traccar_device_id AS device_id, d.id AS inventory_id,
           v.gps_installed_at::text AS installation,
           extract(epoch FROM v.gps_installed_at)*1000 AS installed_ms,
           count(*) OVER()::integer AS fleet_size
    FROM vehicles v JOIN tenants t ON t.id=v.tenant_id AND t.status='active'
    JOIN users u ON u.tenant_id=t.id AND u.id=$2 AND u.is_active AND u.token_version=$3
      AND u.role IN ('tenant_admin','manager','viewer')
    LEFT JOIN gps_devices d ON d.traccar_device_id=v.traccar_device_id AND d.tenant_id=v.tenant_id
      AND d.lifecycle_status='installed'
    WHERE v.tenant_id=$1 AND v.archived_at IS NULL
    ORDER BY (d.id IS NOT NULL AND v.gps_installed_at IS NOT NULL) DESC, v.id
    LIMIT $4`,[auth.tenantId,auth.userId,auth.tokenVersion,FLEET_DAY_LIMIT]);
  return rows;
}

async function prototypeFleetDay(auth) {
  if(fleetDayActive || active>=3) reject(503,"Reporting is busy. Try again in a moment.");
  fleetDayActive=true;
  active++;
  const controller=new AbortController();
  const deadline=AbortSignal.any([controller.signal,AbortSignal.timeout(35000)]);
  try {
    const now=Date.now();
    const karachiOffset=5*3600000;
    const from=Math.floor((now+karachiOffset)/DAY)*DAY-karachiOffset;
    const to=now+1;
    const day=iso(from+karachiOffset).slice(0,10);
    const rows=await fleetDayScope(auth);
    const totalVehicles=rows[0]?.fleet_size ?? 0;
    const coverage={totalVehicles,inspected:rows.length,budgetSkipped:totalVehicles-rows.length,verified:0,noInstallation:0,noValidFix:0,
      providerUnavailable:0,deadlineSkipped:0,omitted:0};
    const trips=[];
    for(const row of rows) {
      const installed=Number(row.installed_ms);
      const start=Math.max(from,Math.floor(installed)+1);
      if(!eligible(row) || !id(row.device_id) || !Number.isSafeInteger(Number(row.device_id)) || !(start<to)) {
        coverage.noInstallation++; continue;
      }
      if(deadline.aborted) { coverage.deadlineSkipped++; continue; }
      const window={from:start,to,now,installed,ended:null,day:()=>day};
      const params={deviceId:row.device_id,from:iso(start),to:iso(to-1)};
      const results=await Promise.allSettled(["route","trips"].map(kind=>getReport(kind,params,deadline)));
      if(results.some(result=>result.status!=="fulfilled" || !Array.isArray(result.value))) {
        coverage.providerUnavailable++; continue;
      }
      const [route,tripRows]=results.map(result=>result.value);
      if(route.length>MAX_POINTS || tripRows.length>MAX_RECORDS) {
        coverage.providerUnavailable++; continue;
      }
      const normalized=normalize(row,window,route,tripRows,[]);
      coverage.omitted+=normalized.omitted;
      if(!route.some(raw=>point(raw,window,row.device_id))) { coverage.noValidFix++; continue; }
      coverage.verified++;
      trips.push(...normalized.trips);
      if(trips.length>MAX_RECORDS) reject(413,"Too many report rows. Narrow your filters.");
    }
    const current=await fleetDayScope(auth);
    if(JSON.stringify(current)!==JSON.stringify(rows)) reject(409,"Vehicle access changed while loading the report. Refresh and try again.");
    const metrics=summary(trips,[]);
    return {
      day,range:{from:iso(from),to:iso(to),timezone:"Asia/Karachi"},coverage,
      // A successful provider response alone does not prove complete observation for the day.
      observedSubtotal:coverage.verified ? {
        trips:metrics.trips,distance:metrics.distance,averageDuration:metrics.averageDuration,
        partialDistance:metrics.partialDistance,
      } : null,
    };
  } finally {
    controller.abort(); active--; fleetDayActive=false;
  }
}

// FLT-01 fleet-wide current-day aggregation in resumable slices. The route is disabled unless
// REPORTS_FLEET_DAY=enabled, because actual Traccar provider load has not been measured.
// Each call processes at most FLEET_SLICE vehicles in id order with bounded provider concurrency,
// per-vehicle and per-slice deadlines, and returns cumulative counts only (bounded payload).
// The continuation is HMAC-signed and bound to tenant, user, token version and the fixed window,
// so a client cannot skip vehicles, alter totals or reuse it in another session. Results are
// labelled complete only when every tracked vehicle was verified and the fleet did not change.
const FLEET_SLICE = 20;
const FLEET_PROVIDER_CONCURRENCY = 2;
const FLEET_SLICE_DEADLINE_MS = 25000;
const FLEET_VEHICLE_TIMEOUT_MS = 10000;
const FLEET_CONTINUATION_MS = 30 * 60000;
const FLEET_MAX_VEHICLES = 10000;
let fleetSliceActive = false;

const fleetScopeSql = `FROM vehicles v JOIN tenants t ON t.id=v.tenant_id AND t.status='active'
    JOIN users u ON u.tenant_id=t.id AND u.id=$2 AND u.is_active AND u.token_version=$3
      AND u.role IN ('tenant_admin','manager','viewer')
    LEFT JOIN gps_devices d ON d.traccar_device_id=v.traccar_device_id AND d.tenant_id=v.tenant_id
      AND d.lifecycle_status='installed'
    WHERE v.tenant_id=$1 AND v.archived_at IS NULL`;
async function fleetCensus(auth) {
  const {rows:[row]}=await pool.query(`SELECT count(*)::integer AS total,
      count(*) FILTER (WHERE d.id IS NOT NULL AND v.gps_installed_at IS NOT NULL)::integer AS tracked,
      coalesce(max(v.id),0)::text AS max_id ${fleetScopeSql}`,[auth.tenantId,auth.userId,auth.tokenVersion]);
  return row;
}
async function fleetSliceRows(auth,after) {
  return (await pool.query(`SELECT v.id,v.traccar_device_id AS device_id,d.id AS inventory_id,
      v.gps_installed_at::text AS installation,extract(epoch FROM v.gps_installed_at)*1000 AS installed_ms
    ${fleetScopeSql} AND v.id>$4::bigint ORDER BY v.id LIMIT $5`,
  [auth.tenantId,auth.userId,auth.tokenVersion,after,FLEET_SLICE])).rows;
}
function continuationKey() {
  const secret=process.env.JWT_SECRET;
  if(!secret || secret.length<32) reject(503,"Fleet reporting is not configured.");
  return createHmac("sha256",secret).update("sna-fleet-day-continuation-v1").digest();
}
function signContinuation(state) {
  const body=Buffer.from(JSON.stringify(state)).toString("base64url");
  return `${body}.${createHmac("sha256",continuationKey()).update(body).digest("base64url")}`;
}
function openContinuation(auth,token,now) {
  const invalid=()=>reject(400,"This fleet report can no longer be continued. Start it again.");
  if(typeof token!=="string" || token.length>4096 || !/^[\w-]+\.[\w-]+$/.test(token)) invalid();
  const [body,signature]=token.split(".");
  const expected=createHmac("sha256",continuationKey()).update(body).digest();
  const given=Buffer.from(signature,"base64url");
  if(given.length!==expected.length || !timingSafeEqual(given,expected)) invalid();
  let state;
  try { state=JSON.parse(Buffer.from(body,"base64url").toString("utf8")); } catch { invalid(); }
  if(state?.v!==1 || state.tenantId!==String(auth.tenantId) || state.userId!==String(auth.userId) ||
    state.tokenVersion!==auth.tokenVersion || !(state.expires>now) || !(state.cursor===0 || id(state.cursor))) invalid();
  return state;
}

async function fleetVehicle(row,window,sliceDeadline) {
  const installed=Number(row.installed_ms);
  const start=Math.max(window.from,Math.floor(installed)+1);
  if(!eligible(row) || !id(row.device_id) || !Number.isSafeInteger(Number(row.device_id)) || !(start<window.to)) return {outcome:"noInstallation"};
  const signal=AbortSignal.any([sliceDeadline,AbortSignal.timeout(FLEET_VEHICLE_TIMEOUT_MS)]);
  const params={deviceId:row.device_id,from:iso(start),to:iso(window.to-1)};
  const results=await Promise.allSettled(["route","trips"].map(kind=>getReport(kind,params,signal)));
  // A failure caused by the slice deadline is not a provider result: the vehicle is retried next slice.
  if(results.some(result=>result.status!=="fulfilled" || !Array.isArray(result.value))) return {outcome:"providerUnavailable",cutOff:sliceDeadline.aborted};
  const [route,tripRows]=results.map(result=>result.value);
  if(route.length>MAX_POINTS || tripRows.length>MAX_RECORDS) return {outcome:"providerUnavailable"};
  const bounds={from:start,to:window.to,now:window.now,installed,ended:null,day:()=>window.day};
  const normalized=normalize(row,bounds,route,tripRows,[]);
  if(!route.some(raw=>point(raw,bounds,row.device_id))) return {outcome:"noValidFix",omitted:normalized.omitted};
  return {outcome:"verified",omitted:normalized.omitted,trips:normalized.trips};
}

async function fleetDaySlice(auth,query) {
  if(Object.keys(query).some(key=>key!=="continuation")) reject(400,"Unsupported fleet report filter.");
  if(fleetSliceActive || active>=3) reject(503,"Reporting is busy. Try again in a moment.");
  fleetSliceActive=true;
  active++;
  const controller=new AbortController();
  try {
    const now=Date.now();
    let state;
    if(query.continuation!=null) state=openContinuation(auth,query.continuation,now);
    else {
      const census=await fleetCensus(auth);
      if(census.total>FLEET_MAX_VEHICLES) reject(413,"This fleet is too large for the current fleet report.");
      const karachiOffset=5*3600000;
      const from=Math.floor((now+karachiOffset)/DAY)*DAY-karachiOffset;
      state={v:1,tenantId:String(auth.tenantId),userId:String(auth.userId),tokenVersion:auth.tokenVersion,
        day:iso(from+karachiOffset).slice(0,10),from,to:now+1,expires:now+FLEET_CONTINUATION_MS,
        census:{total:census.total,tracked:census.tracked,maxId:census.max_id},cursor:0,
        coverage:{processed:0,verified:0,noInstallation:0,noValidFix:0,providerUnavailable:0,omitted:0},
        sums:{trips:0,distance:0,knownDistanceTrips:0,duration:0,partialDistance:false}};
    }
    const rows=await fleetSliceRows(auth,String(state.cursor));
    const sliceDeadline=AbortSignal.any([controller.signal,AbortSignal.timeout(FLEET_SLICE_DEADLINE_MS)]);
    const window={from:state.from,to:state.to,now,day:state.day};
    const outcomes=new Array(rows.length);
    let next=0;
    const worker=async()=>{
      while(next<rows.length && !sliceDeadline.aborted) {
        const index=next++;
        outcomes[index]=await fleetVehicle(rows[index],window,sliceDeadline);
      }
    };
    await Promise.all(Array.from({length:Math.min(FLEET_PROVIDER_CONCURRENCY,rows.length)},worker));
    // Only a contiguous prefix is committed, so the cursor never passes an unprocessed vehicle.
    // A vehicle whose reads were cut off by the slice deadline is retried in the next slice.
    let done=0;
    while(done<rows.length && outcomes[done] && !outcomes[done].cutOff) done++;
    const committed=rows.slice(0,done);
    // Recheck access, identity and installation for the committed vehicles after provider I/O.
    const current=(await fleetSliceRows(auth,String(state.cursor))).slice(0,done);
    if(JSON.stringify(current)!==JSON.stringify(committed)) reject(409,"Vehicle access changed while loading the report. Start it again.");
    for(const result of outcomes.slice(0,done)) {
      state.coverage.processed++;
      state.coverage[result.outcome]++;
      state.coverage.omitted+=result.omitted??0;
      for(const trip of result.trips??[]) {
        state.sums.trips++;
        state.sums.duration+=trip.duration??0;
        if(trip.distance==null) state.sums.partialDistance=true;
        else { state.sums.distance+=trip.distance; state.sums.knownDistanceTrips++; }
        if(trip.gaps>0) state.sums.partialDistance=true;
      }
    }
    if(done) state.cursor=committed[done-1].id;
    const finished=done===rows.length && rows.length<FLEET_SLICE;
    let fleetChanged=false;
    if(finished) {
      const census=await fleetCensus(auth);
      fleetChanged=census.total!==state.census.total || census.tracked!==state.census.tracked || census.max_id!==state.census.maxId;
    }
    const {coverage,sums,census}=state;
    const complete=finished && !fleetChanged && census.tracked>0 && coverage.verified===census.tracked;
    return {
      day:state.day,range:{from:iso(state.from),to:iso(state.to),timezone:"Asia/Karachi"},
      status:finished?"finished":"in_progress",complete,fleetChanged,
      coverage:{totalVehicles:census.total,trackedVehicles:census.tracked,remaining:finished?0:Math.max(0,census.total-coverage.processed),...coverage},
      // An observed subtotal covers verified vehicles only; it is never a fleet total unless complete.
      observedSubtotal:coverage.verified?{trips:sums.trips,distance:sums.knownDistanceTrips?sums.distance:null,
        averageDuration:sums.trips?sums.duration/sums.trips:null,partialDistance:sums.partialDistance}:null,
      continuation:finished?null:signContinuation(state),
    };
  } finally {
    controller.abort(); active--; fleetSliceActive=false;
  }
}

async function recentRoute(auth, id) {
  if (!/^[1-9]\d{0,18}$/.test(id) || BigInt(id) > 9223372036854775807n) reject(400,"Invalid vehicle ID.");
  if (active >= 3) reject(503,"Reporting is busy. Try again in a moment.");
  active++;
  try {
    const rows = await scope(auth,[id]);
    if (!rows.length) reject(404,"Vehicle not found.");
    const [vehicle] = rows;
    if (!eligible(vehicle)) return {installation:null,points:[]};
    const installed = Number(vehicle.installed_ms);
    const now = Date.now();
    const from = Math.max(now-600000,Math.floor(installed)+1);
    if (from > now) return {installation:iso(installed),points:[]};
    let raw;
    try {
      raw = await getReport("route",{deviceId:vehicle.device_id,from:iso(from),to:iso(now)},AbortSignal.timeout(12000));
    } catch {
      reject(502,"Recent GPS history is temporarily unavailable.");
    }
    if (!Array.isArray(raw) || raw.length > MAX_POINTS) reject(502,"Recent GPS history exceeded its processing limit.");
    const byTime = new Map();
    for (const entry of raw) {
      const fix = point(entry,{from,to:now+1,now,installed},vehicle.device_id);
      if (fix) byTime.set(fix.at,{latitude:fix.latitude,longitude:fix.longitude,fixTime:iso(fix.at),valid:true});
    }
    await recheck(auth,rows);
    return {installation:iso(installed),points:[...byTime.values()].sort((a,b)=>time(a.fixTime)-time(b.fixTime)).slice(-40)};
  } finally {
    active--;
  }
}

module.exports={TYPES,ReportError,reject,parseFilters,options,scope,fetchDataset,assemble,normalize,recheck,recentRoute,prototypeFleetDay,
  fleetDaySlice,FLEET_SLICE};
