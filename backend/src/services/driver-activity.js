const pool = require("../config/db");
const reports = require("./vehicle-reports");
const { summarizeDriverActivity } = require("./operational-metrics");

async function driverActivity(auth,filters) {
  if (auth.customerType !== "business") reports.reject(403,"Driver activity requires a Business account.");
  const dataset=await reports.fetchDataset(auth,filters);
  const {rows:assignments}=await pool.query(
    `SELECT a.tenant_id AS "tenantId",a.vehicle_id AS "vehicleId",a.driver_id AS "driverId",
            a.started_at AS "startedAt",a.ended_at AS "endedAt",d.full_name AS "driverName"
     FROM driver_assignments a
     JOIN drivers d ON (d.id,d.tenant_id)=(a.driver_id,a.tenant_id)
     WHERE a.tenant_id=$1 AND a.vehicle_id=ANY($2::bigint[])
       AND a.started_at<$4::timestamptz
       AND (a.ended_at IS NULL OR a.ended_at>$3::timestamptz)
     LIMIT 2001`,[auth.tenantId,dataset.vehicles.map(vehicle=>vehicle.id),
      new Date(filters.from).toISOString(),new Date(filters.to).toISOString()]);
  if (assignments.length>2000) reports.reject(413,"Too many driver assignments. Narrow the date range or vehicle selection.");
  await reports.recheck(auth,dataset.access);

  const {rows,coverage}=summarizeDriverActivity(auth.tenantId,dataset,assignments);
  const order={
    newest:(a,b)=>b.last.localeCompare(a.last),
    oldest:(a,b)=>a.first.localeCompare(b.first),
    vehicle:(a,b)=>a.name.localeCompare(b.name),
    distance:(a,b)=>(b.distance ?? -1)-(a.distance ?? -1),
    duration:(a,b)=>b.duration-a.duration,
  };
  rows.sort((a,b)=>order[filters.sort](a,b) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const offset=(filters.page-1)*filters.limit;
  return {type:"drivers",rows:rows.slice(offset,offset+filters.limit),coverage,
    page:filters.page,limit:filters.limit,totalRows:rows.length,vehicles:dataset.vehicles};
}

module.exports={driverActivity};
