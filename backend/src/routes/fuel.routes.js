const express = require("express");
const { requireAuth } = require("../middleware/auth.middleware");
const { authorize } = require("../middleware/authorize.middleware");
const { pool, fail, transaction, currency, money, currencyScale, date } = require("../services/billing-common");
const router = express.Router();

router.use(requireAuth, authorize("vehicles:read"), (_req,res,next)=>{
  res.set("Cache-Control","private, no-store");
  next();
});
const write=authorize("vehicles:write");

function run(handler) {
  return async (req,res,next)=>{
    try { await handler(req,res); }
    catch(error) {
      if (Number.isInteger(error.status) && error.status>=400 && error.status<500)
        return res.status(error.status).json({message:error.message});
      next(error);
    }
  };
}
const id = value => typeof value==="string" && /^[1-9]\d{0,18}$/.test(value) && BigInt(value)<=9223372036854775807n;
const dayMs=86400000;

function filters(query, exportMode) {
  const { from, to, vehicleId=null, page="1" }=query;
  const start=date(from), end=date(to);
  const span=Date.parse(end)-Date.parse(start);
  if (span<0 || span>365*dayMs || (vehicleId!==null && !id(vehicleId)) ||
      typeof page!=="string" || !/^[1-9]\d{0,3}$/.test(page) || (exportMode && page!=="1")) {
    fail(400,"Choose a valid vehicle, page and date range of up to 366 days.");
  }
  return {start,end,vehicleId,page:Number(page)};
}

function purchase(body, correction) {
  const { vehicleId, filledOn, litres, cost, currency:code, notes="", revision }=body ?? {};
  if (!id(vehicleId) || typeof litres!=="string" || !/^\d{1,9}(?:\.\d{1,3})?$/.test(litres) || Number(litres)<=0 ||
      typeof notes!=="string" || notes.length>500 || notes.includes("\0") ||
      (correction && (!Number.isInteger(revision) || revision<1 || revision>=2147483647))) {
    fail(400,"Provide a vehicle, positive litres, and no more than 500 characters of notes.");
  }
  const currencyCode=currency(code), amount=money(cost);
  currencyScale(amount,currencyCode);
  return {vehicleId,filledOn:date(filledOn),litres,cost:amount,currency:currencyCode,notes:notes.trim(),revision};
}

const criteria="p.tenant_id=$1 AND ($2::bigint IS NULL OR p.vehicle_id=$2) AND p.filled_on BETWEEN $3::date AND $4::date";
const fields=`p.id::text,p.vehicle_id::text AS "vehicleId",v.name AS vehicle,p.filled_on::text AS "filledOn",
  p.litres::text,p.cost::text,p.currency,round(p.cost/p.litres,4)::text AS "unitPrice",p.notes,p.revision`;
const listing=`SELECT ${fields} FROM fuel_purchases p JOIN vehicles v ON (v.id,v.tenant_id)=(p.vehicle_id,p.tenant_id)
  WHERE ${criteria} ORDER BY p.filled_on DESC,p.id DESC LIMIT $5 OFFSET $6`;
function csvCell(value) {
  const text=String(value ?? "");
  return '"'+(/^[\s]*[=+@-]|^[\t\r\n]/u.test(text)?"'":"")+text.replaceAll('"','""')+'"';
}

router.get("/vehicles",run(async(req,res)=>{
  const {q=""}=req.query;
  if(typeof q!=="string" || q.length>100) fail(400,"Invalid vehicle search.");
  const {rows}=await pool.query(`SELECT id::text,name,archived_at IS NOT NULL AS archived
    FROM vehicles WHERE tenant_id=$1 AND ($2='' OR strpos(lower(name),lower($2))>0 OR
      strpos(lower(COALESCE(registration_number,'')),lower($2))>0)
    ORDER BY archived_at IS NOT NULL,name,id LIMIT 101`,[req.auth.tenantId,q.trim()]);
  res.json({vehicles:rows.slice(0,100),more:rows.length>100});
}));

router.get("/export.csv",run(async(req,res)=>{
  const {start,end,vehicleId}=filters(req.query,true);
  const {rows}=await pool.query(listing,[req.auth.tenantId,vehicleId,start,end,2001,0]);
  if(rows.length>2000) fail(413,"Narrow the date range or select a vehicle to export up to 2,000 purchases.");
  const data=[["Vehicle","Fill date (Asia/Karachi)","Litres purchased","Purchase cost","Currency","Cost per litre","Notes"],
    ...rows.map(r=>[r.vehicle,r.filledOn,r.litres,r.cost,r.currency,r.unitPrice,r.notes])];
  res.attachment("fuel-purchases.csv").type("text/csv").send(data.map(row=>row.map(csvCell).join(",")).join("\r\n")+"\r\n");
}));

router.get("/",run(async(req,res)=>{
  const {start,end,vehicleId,page}=filters(req.query,false);
  const params=[req.auth.tenantId,vehicleId,start,end];
  const data=await transaction(async db=>{
    await db.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const {rows}=await db.query(listing,[...params,50,(page-1)*50]);
    const {rows:totals}=await db.query(`SELECT p.currency,count(*)::integer AS purchases,sum(p.litres)::text AS litres,
      sum(p.cost)::text AS cost FROM fuel_purchases p WHERE ${criteria} GROUP BY p.currency ORDER BY p.currency`,params);
    // AUTODEV-02: purchases per vehicle and currency under the same filters. These are purchase totals only; under the
    // approved FLT-03 rule they are never presented as consumption or efficiency. Bounded to 100 groups.
    const {rows:byVehicle}=await db.query(`SELECT p.vehicle_id::text AS "vehicleId",v.name AS vehicle,p.currency,
      count(*)::integer AS purchases,sum(p.litres)::text AS litres,sum(p.cost)::text AS cost,
      max(p.filled_on)::text AS "lastFilledOn"
      FROM fuel_purchases p JOIN vehicles v ON (v.id,v.tenant_id)=(p.vehicle_id,p.tenant_id) WHERE ${criteria}
      GROUP BY p.vehicle_id,v.name,p.currency ORDER BY sum(p.litres) DESC,v.name,p.vehicle_id,p.currency LIMIT 101`,params);
    return {rows,totals,byVehicle:byVehicle.slice(0,100),byVehicleLimited:byVehicle.length>100,
      page,limit:50,totalRows:totals.reduce((n,row)=>n+row.purchases,0)};
  });
  res.json(data);
}));

router.get("/:id/history",run(async(req,res)=>{
  if(!id(req.params.id)) fail(400,"Invalid fuel record.");
  const params=[req.params.id,req.auth.tenantId];
  const record=await pool.query("SELECT 1 FROM fuel_purchases WHERE id=$1 AND tenant_id=$2",params);
  if(!record.rowCount) fail(404,"Fuel record not found.");
  const {rows}=await pool.query(`SELECT revision,actor_id::text AS "actorId",recorded_at AS "recordedAt",
    previous FROM fuel_purchase_audit WHERE purchase_id=$1 AND tenant_id=$2 ORDER BY revision DESC LIMIT 100`,params);
  res.json({rows});
}));

async function save(req,res) {
  const recordId=req.params.id;
  if(recordId && !id(recordId)) fail(400,"Invalid fuel record.");
  const p=purchase(req.body,Boolean(recordId));
  const tenantId=req.auth.tenantId;
  const row=await transaction(async db=>{
    const {rows:[vehicle]}=await db.query(`SELECT archived_at, (now() AT TIME ZONE 'Asia/Karachi')::date::text AS today
      FROM vehicles WHERE id=$1 AND tenant_id=$2 FOR SHARE`,[p.vehicleId,tenantId]);
    if(!vehicle) fail(404,"Vehicle not found.");
    if(p.filledOn>vehicle.today) fail(400,"Fill date cannot be in the future.");
    let previous=null;
    if(recordId) {
      const found=await db.query(`SELECT vehicle_id::text,filled_on::text,litres::text,cost::text,currency,notes,revision
        FROM fuel_purchases WHERE id=$1 AND tenant_id=$2 FOR UPDATE`,[recordId,tenantId]);
      previous=found.rows[0];
      if(!previous) fail(404,"Fuel record not found.");
      if(previous.revision!==p.revision) fail(409,"This purchase changed. Reload before correcting it.");
    }
    if(vehicle.archived_at && previous?.vehicle_id!==p.vehicleId) fail(400,"Select a current vehicle.");
    const values=[tenantId,p.vehicleId,p.filledOn,p.litres,p.cost,p.currency,p.notes];
    const {rows:[saved]}=recordId ? await db.query(`UPDATE fuel_purchases SET vehicle_id=$2,filled_on=$3,
        litres=$4,cost=$5,currency=$6,notes=$7,revision=revision+1 WHERE tenant_id=$1 AND id=$8 RETURNING id,revision`,
      [...values,recordId]) : await db.query(`INSERT INTO fuel_purchases(tenant_id,vehicle_id,filled_on,litres,cost,currency,notes)
        VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,revision`,values);
    await db.query(`INSERT INTO fuel_purchase_audit(purchase_id,tenant_id,revision,actor_id,previous)
      VALUES($1,$2,$3,$4,$5)`,[saved.id,tenantId,saved.revision,req.auth.userId,previous]);
    return saved;
  });
  res.status(recordId?200:201).json(row);
}
router.post("/",write,run(save));
router.patch("/:id",write,run(save));

module.exports=router;
