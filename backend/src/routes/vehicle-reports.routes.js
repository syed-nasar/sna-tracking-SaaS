const express = require("express");
const rateLimit = require("express-rate-limit");
const { requireAuth } = require("../middleware/auth.middleware");
const { authorize } = require("../middleware/authorize.middleware");
const { driverActivity } = require("../services/driver-activity");
const reports = require("../services/vehicle-reports");
const classification = require("../services/trip-classification");
const utilization = require("../services/operational-utilization");
const { exportReport, types } = require("../services/report-export");
const pool = require("../config/db");
const { publicBrand } = require("../services/resellers");
const historySummaries = require("../services/history-summaries");
const historyExport = require("../services/history-export");

const router=express.Router();
router.use(requireAuth,authorize("vehicles:read"));
router.use((req,res,next)=>{res.set("Cache-Control","private, no-store");next();});
router.use(rateLimit({
  windowMs:60000,limit:30,standardHeaders:"draft-7",legacyHeaders:false,
  keyGenerator:req=>`${req.auth.tenantId}:${req.auth.userId}`,
  message:{message:"Too many report requests. Wait a minute and try again."},
}));

const run = handler => async (req,res,next) => {
  try { await handler(req,res); }
  catch(error) {
    if(error instanceof reports.ReportError || error instanceof classification.ClassificationError ||
        error instanceof utilization.UtilizationError || error instanceof historySummaries.SummaryError) {
      return res.status(error.status).json({message:error.message});
    }
    next(error);
  }
};
const type = value => reports.TYPES.includes(value)?value:reports.reject(400,"Unsupported report type.");
const classified = async (req,filters,reportType) =>
  classification.apply(req.auth,await reports.fetchDataset(req.auth,filters),filters,reportType);
const withClassification = (report,dataset) => ({...report,classification:dataset.classification});

router.get("/vehicles/:id/recent-route",run(async(req,res)=>res.json(await reports.recentRoute(req.auth,req.params.id))));
// WC-09: monthly totals from stored summaries for up to 12 months (detailed routes stay limited to 30 days).
router.get("/history-summary",run(async(req,res)=>{
  const requested=req.query.vehicleId==null?[]:Array.isArray(req.query.vehicleId)?req.query.vehicleId:[req.query.vehicleId];
  if(requested.length>10||requested.some(value=>typeof value!=="string"||!/^[1-9]\d{0,17}$/.test(value))) reports.reject(400,"Select up to 10 valid vehicle IDs.");
  const rows=await reports.scope(req.auth,requested,201);
  if(requested.length&&rows.length!==requested.length) reports.reject(404,"Vehicle not found.");
  res.json(await historySummaries.monthlySummary(req.auth.tenantId,rows.slice(0,200).map(row=>String(row.id)),req.query));
}));
router.get("/vehicles",run(async(req,res)=>res.json(await reports.options(req.auth,req.query))));
router.get("/trips/:id",run(async(req,res)=>{
  if(!/^[a-f0-9]{64}$/.test(req.params.id)) reports.reject(404,"Trip not found.");
  const filters=reports.parseFilters(req.query);
  if(filters.vehicles.length!==1) reports.reject(400,"Select the trip vehicle.");
  const dataset=await reports.fetchDataset(req.auth,filters,req.params.id);
  const trip=dataset.trips.find(row=>row.id===req.params.id);
  if(!trip) reports.reject(404,"Trip not found in this vehicle and date range.");
  res.json({trip,route:dataset.route});
}));
router.get("/trips/:id/classification/history",run(async(req,res)=>res.json(await classification.history(req.auth,req.params.id))));
// Classification writes re-verify the trip against the authorized provider dataset, so a
// client-supplied identifier is never accepted without a matching verified trip.
router.put("/trips/:id/classification",authorize("vehicles:write"),run(async(req,res)=>{
  if(!classification.TRIP_ID.test(req.params.id)) reports.reject(404,"Trip not found.");
  const input=classification.parseClassification(req.body);
  const filters=reports.parseFilters(req.query);
  if(filters.vehicles.length!==1) reports.reject(400,"Select the trip vehicle.");
  const dataset=await reports.fetchDataset(req.auth,filters);
  const trip=dataset.trips.find(row=>row.id===req.params.id);
  if(!trip) reports.reject(404,"Trip not found in this vehicle and date range.");
  res.json(await classification.save(req.auth,trip,input));
}));
// MIG-07: interoperable position history (CSV or GPX 1.1) for one vehicle, inside its installation windows.
router.get("/exports/positions/:format",run(async(req,res)=>{
  if(!Object.hasOwn(historyExport.FORMATS,req.params.format)) reports.reject(400,"Unsupported history format.");
  const filters=reports.parseFilters(req.query);
  if(filters.vehicles.length!==1) reports.reject(400,"Select one vehicle.");
  if(filters.category!=="all") reports.reject(400,"Trip categories do not apply to position history.");
  const dataset=await reports.fetchDataset(req.auth,filters,undefined,{positions:true});
  const output=historyExport.render(dataset.positions,req.params.format);
  await reports.recheck(req.auth,dataset.access);
  res.attachment(`sna-position-history.${req.params.format}`).type(output.type).send(output.body);
}));
router.get("/exports/:type/:format",run(async(req,res)=>{
  const reportType=type(req.params.type);
  if(!Object.hasOwn(types,req.params.format)) reports.reject(400,"Unsupported export format.");
  const filters=reports.parseFilters(req.query);
  const dataset=await classified(req,filters,reportType);
  const report=withClassification(reports.assemble(dataset,reportType,filters,false),dataset);
  const brand=await publicBrand(pool,"tenant",req.auth.tenantId);
  if(brand&&req.params.format==="pdf") {
    const {rows:[asset]}=await pool.query(`SELECT a.png FROM reseller_brand_assets a JOIN tenants t ON t.reseller_id=a.reseller_id
      WHERE t.id=$1 AND a.kind='logo'`,[req.auth.tenantId]);
    brand.logo=asset?.png;
  }
  const output=await exportReport(report,req.params.format,brand);
  await reports.recheck(req.auth,dataset.access);
  res.attachment(`sna-${reportType}.${req.params.format}`).type(output.type).send(output.body);
}));
// Operational (vehicle-day) utilization. Distinct from tracking capacity utilization.
router.get("/utilization",run(async(req,res)=>{
  const filters=reports.parseFilters(req.query);
  utilization.checkFilters(filters);
  const dataset=await reports.fetchDataset(req.auth,filters,undefined,{observations:true});
  res.json(await utilization.report(dataset,filters));
}));
// FLT-01 fleet-wide current-day aggregation. Disabled by default: actual provider load is unmeasured,
// and the dashboard keeps its ten-vehicle snapshot until this is verified against a real provider.
router.get("/fleet-day",run(async(req,res)=>{
  if(process.env.REPORTS_FLEET_DAY!=="enabled") reports.reject(404,"Endpoint not found");
  res.json(await reports.fleetDaySlice(req.auth,req.query));
}));
router.get("/drivers",run(async(req,res)=>{
  const filters=reports.parseFilters(req.query);
  if(filters.category!=="all") reports.reject(400,"Trip categories do not apply to driver activity.");
  res.json(await driverActivity(req.auth,filters));
}));
router.get("/:type",run(async(req,res)=>{
  const reportType=type(req.params.type);
  const filters=reports.parseFilters(req.query);
  const dataset=await classified(req,filters,reportType);
  res.json(withClassification(reports.assemble(dataset,reportType,filters),dataset));
}));

module.exports=router;
