const express = require("express");
const pool = require("../config/db");
const { requireAuth } = require("../middleware/auth.middleware");
const { requirePlatformAuth } = require("../middleware/platform-auth.middleware");
const { authorize } = require("../middleware/authorize.middleware");
const { geometry } = require("../services/alert-geometry");
const { ingest } = require("../services/alert-worker");
const { smtpEnabled } = require("../services/alert-email");
const { nativeEnabled } = require("../services/alert-geofence-sync");
const incidents = require("../services/alert-incidents");
const precedence = require("../services/overspeed-precedence");

const tenant = express.Router();
const platform = express.Router();
const source = express.Router();
const types = ["entry","exit","overspeed","offline","online","ignition_on","ignition_off","low_battery","power_disconnected"];
const severities = ["info","warning","critical"];
const id = value => (typeof value === "string" || Number.isSafeInteger(value)) &&
  /^[1-9]\d{0,18}$/.test(String(value)) && BigInt(value) <= 9223372036854775807n;
const invalid = (res, message = "Invalid alert settings") => res.status(400).json({message});
const missing = res => res.status(404).json({message:"Alert resource not found"});
const name = value => typeof value === "string" && value.trim().length > 0 && value.trim().length <= 100;
const write = authorize("vehicles:write");
tenant.use(requireAuth, authorize("vehicles:read"));
platform.use(requirePlatformAuth);

async function transaction(work) {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const result = await work(db);
    await db.query("COMMIT");
    return result;
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
}
// PO Decision 4: a reseller acting for a customer has no customer user id. The customer's own audit keeps
// the change (actor NULL) and reseller_audit attributes it to the reseller administrator.
async function audit(db, auth, action, target) {
  await db.query("INSERT INTO alert_config_audit(tenant_id,actor_id,action,target_id) VALUES($1,$2,$3,$4)",
    [auth.tenantId,auth.userId??null,action,target]);
  if (auth.reseller) await db.query(`INSERT INTO reseller_audit(reseller_id,reseller_admin_id,action,target_id,lifecycle_details)
    VALUES($1,$2,$3,$4,$5::jsonb)`,[auth.reseller.resellerId,auth.reseller.id,"customer_alerts."+action,target,
    JSON.stringify({tenantId:String(auth.tenantId)})]);
}

tenant.get("/settings", settings);

// D-04: which overspeed rule applies to each vehicle, and which rules it supersedes there. Read-only; superseded
// rules stay configured. Same access and tenant scope as the rule settings.
async function overspeedPrecedence(req, res) {
  const tenantId = req.auth.tenantId;
  const [{ rows: rules }, { rows: vehicles }] = await Promise.all([
    pool.query(`SELECT id,tenant_id,name,type,threshold,enabled,vehicle_id,group_id,severity FROM alert_rules
      WHERE tenant_id=$1 AND type='overspeed' AND enabled ORDER BY id`, [tenantId]),
    pool.query(`SELECT id,tenant_id,name,registration_number,group_id FROM vehicles
      WHERE tenant_id=$1 AND archived_at IS NULL ORDER BY name,id LIMIT 2001`, [tenantId]),
  ]);
  const counts = new Map(rules.map(rule => [String(rule.id), { effectiveFor: 0, supersededFor: 0 }]));
  const view = rule => ({ id: String(rule.id), name: rule.name, threshold: rule.threshold, scope: precedence.scopeOf(rule) });
  const rows = [];
  for (const vehicle of vehicles.slice(0, 2000)) {
    const { effective, superseded } = precedence.resolve(precedence.applicable(rules, vehicle));
    if (!effective) continue;
    counts.get(String(effective.id)).effectiveFor += 1;
    for (const entry of superseded) counts.get(String(entry.rule.id)).supersededFor += 1;
    rows.push({ vehicle: { id: String(vehicle.id), name: vehicle.name, registration: vehicle.registration_number }, effective: view(effective),
      superseded: superseded.map(entry => ({ ...view(entry.rule), reason: entry.reason, explanation: precedence.REASONS[entry.reason] })) });
  }
  res.set("Cache-Control", "private, no-store").json({ policy: "Vehicle rule, then group rule, then tenant rule; within the same scope the lower speed limit applies.",
    rules: rules.map(rule => ({ ...view(rule), ...counts.get(String(rule.id)) })), vehicles: rows, truncated: vehicles.length > 2000 });
}
tenant.get("/overspeed-precedence", overspeedPrecedence);
async function settings(req,res) {
  const {tenantId,userId} = req.auth;
  const [fences,rules,vehicles,groups,pref] = await Promise.all([
    pool.query(`SELECT g.id,g.name,g.description,g.geometry,g.enabled,
      CASE WHEN s.status='failed' THEN 'failed'
        WHEN s.revision=g.revision THEN s.status ELSE 'pending' END AS sync_status,
      ARRAY(SELECT vehicle_id FROM alert_geofence_vehicles a WHERE a.geofence_id=g.id ORDER BY vehicle_id) AS vehicles
      FROM alert_geofences g LEFT JOIN alert_geofence_sync s ON s.geofence_id=g.id
      WHERE g.tenant_id=$1 ORDER BY g.id DESC LIMIT 500`,[tenantId]),
    pool.query("SELECT id,name,description,type,severity,enabled,in_app,email,cooldown,threshold,vehicle_id,group_id FROM alert_rules WHERE tenant_id=$1 ORDER BY id DESC LIMIT 500",[tenantId]),
    pool.query("SELECT id,name FROM vehicles WHERE tenant_id=$1 AND archived_at IS NULL ORDER BY name,id",[tenantId]),
    pool.query("SELECT id,name FROM vehicle_groups WHERE tenant_id=$1 ORDER BY name,id",[tenantId]),
    userId ? pool.query("SELECT in_app,email FROM alert_preferences WHERE user_id=$1",[userId]) : {rows:[]},
  ]);
  res.json({fences:fences.rows,rules:rules.rows,vehicles:vehicles.rows,groups:groups.rows,
    inApp:pref.rows[0]?.in_app ?? true,email:pref.rows[0]?.email ?? false,
    smtpEnabled:smtpEnabled(),nativeGeofences:nativeEnabled()});
}
tenant.put("/preferences",async (req,res) => {
  if (typeof req.body?.inApp !== "boolean" || typeof req.body?.email !== "boolean") return invalid(res);
  await transaction(async db => {
    await db.query(`INSERT INTO alert_preferences(user_id,in_app,email) VALUES($1,$2,$3)
      ON CONFLICT(user_id) DO UPDATE SET in_app=excluded.in_app,email=excluded.email`,[req.auth.userId,req.body.inApp,req.body.email]);
    await audit(db,req.auth,"preferences_updated",req.auth.userId);
  });
  res.sendStatus(204);
});
async function saveFence(req,res) {
  const {tenantId} = req.auth;
  const targetId = req.params.id;
  const b = req.body ?? {};
  const shape = geometry(b.geometry);
  if ((targetId && !id(targetId)) || !name(b.name) || !shape ||
      typeof b.description !== "string" || b.description.length>500 ||
      typeof b.enabled !== "boolean" || !Array.isArray(b.vehicles) ||
      b.vehicles.length>2000 || !b.vehicles.every(id)) return invalid(res,"Invalid geofence or geometry");
  const vehicleIds = [...new Set(b.vehicles.map(String))];
  const result = await transaction(async db => {
    const authorized = await db.query("SELECT id FROM vehicles WHERE tenant_id=$1 AND archived_at IS NULL AND id=ANY($2::bigint[]) FOR SHARE",[tenantId,vehicleIds]);
    if(authorized.rowCount!==vehicleIds.length) return "vehicle";
    const values=[tenantId,b.name.trim(),b.description,shape,b.enabled];
    const sql=targetId
      ? `UPDATE alert_geofences SET name=$2,description=$3,geometry=$4,enabled=$5,revision=revision+1,
        updated_at=clock_timestamp() WHERE tenant_id=$1 AND id=$6 RETURNING id`
      : "INSERT INTO alert_geofences(tenant_id,name,description,geometry,enabled) VALUES($1,$2,$3,$4,$5) RETURNING id";
    const row = (await db.query(sql,targetId?[...values,targetId]:values)).rows[0];
    if(!row) return null;
    await db.query("DELETE FROM alert_geofence_vehicles WHERE tenant_id=$1 AND geofence_id=$2",[tenantId,row.id]);
    await db.query(`INSERT INTO alert_geofence_vehicles(tenant_id,geofence_id,vehicle_id)
      SELECT $1,$2,unnest($3::bigint[])`,[tenantId,row.id,vehicleIds]);
    await audit(db,req.auth,targetId?"geofence_updated":"geofence_created",row.id);
    return row;
  });
  if(result==="vehicle") return invalid(res,"One or more vehicles are unavailable");
  if(!result) return missing(res);
  res.status(targetId?200:201).json(result);
}
tenant.post("/geofences",write,saveFence);
tenant.put("/geofences/:id",write,saveFence);
async function saveRule(req,res) {
  const {tenantId} = req.auth;
  const targetId = req.params.id;
  const b = req.body ?? {};
  if ((targetId && !id(targetId)) || !name(b.name) || !types.includes(b.type) ||
      (b.description!=null && (typeof b.description!=="string" || b.description.length>500)) ||
      !severities.includes(b.severity) || typeof b.enabled!=="boolean" || typeof b.inApp!=="boolean" || typeof b.email!=="boolean" ||
      !Number.isInteger(b.cooldown) || b.cooldown<0 || b.cooldown>86400 ||
      !Number.isInteger(b.threshold) || b.threshold<1 ||
      b.threshold>(b.type==="overspeed"?500:b.type==="offline"?10080:100) ||
      (b.vehicleId!=null && !id(b.vehicleId)) || (b.groupId!=null && !id(b.groupId)) ||
      (b.vehicleId!=null && b.groupId!=null)) return invalid(res);
  const result=await transaction(async db=>{
    for(const [table,scopeId] of [["vehicles",b.vehicleId],["vehicle_groups",b.groupId]]){
      if(scopeId!=null && !(await db.query(`SELECT id FROM ${table} WHERE tenant_id=$1 AND id=$2 FOR KEY SHARE`,[tenantId,scopeId])).rowCount) return "scope";
    }
    const values=[tenantId,b.name.trim(),b.type,b.severity,b.enabled,b.inApp,b.cooldown,b.threshold,b.vehicleId??null,b.groupId??null,b.email,b.description??""];
    const sql=targetId
      ? `UPDATE alert_rules SET name=$2,type=$3,severity=$4,enabled=$5,in_app=$6,cooldown=$7,threshold=$8,
        vehicle_id=$9,group_id=$10,email=$11,description=$12,updated_at=clock_timestamp() WHERE tenant_id=$1 AND id=$13 RETURNING id`
      : "INSERT INTO alert_rules(tenant_id,name,type,severity,enabled,in_app,cooldown,threshold,vehicle_id,group_id,email,description) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id";
    const row=(await db.query(sql,targetId?[...values,targetId]:values)).rows[0];
    if(row) await audit(db,req.auth,targetId?"rule_updated":"rule_created",row.id);
    return row;
  });
  if(result==="scope") return invalid(res,"Vehicle or group is unavailable");
  if(!result) return missing(res);
  res.status(targetId?200:201).json(result);
}
tenant.post("/rules",write,saveRule);
tenant.put("/rules/:id",write,saveRule);
const removers={};
for(const [path,table] of [["geofences","alert_geofences"],["rules","alert_rules"]]){
  removers[path]=async(req,res)=>{
    if(!id(req.params.id)) return invalid(res);
    const removed=await transaction(async db=>{
      const out=await db.query(`DELETE FROM ${table} WHERE tenant_id=$1 AND id=$2`,[req.auth.tenantId,req.params.id]);
      if(out.rowCount) await audit(db,req.auth,`${path}_deleted`,req.params.id);
      return out.rowCount;
    });
    if(!removed) return missing(res);
    res.sendStatus(204);
  };
  tenant.delete(`/${path}/:id`,write,removers[path]);
}
function history(notifications){
  return async(req,res)=>{
    const {tenantId,userId}=req.auth;
    const {before,type,severity,vehicle,unread,from,to,until}=req.query;
    if((before!=null&&!id(before)) || (vehicle!=null&&!id(vehicle)) ||
       (type!=null&&!types.includes(type)) || (severity!=null&&!severities.includes(severity)) ||
       (unread!=null&&!["true","false"].includes(unread)) ||
       [from,to,until].some(v=>v!=null&&(typeof v!=="string"||!Number.isFinite(Date.parse(v))||v.length>32)) ||
       (until!=null && (to!=null || new Date(until).toISOString()!==until))) return invalid(res);
    const params=[tenantId];
    const clauses=["e.tenant_id=$1"];
    const add=(sql,value)=>{params.push(value);clauses.push(sql.replace("?",`$${params.length}`));};
    if(notifications) add("n.user_id=?",userId);
    const alias=notifications?"n":"e";
    if(before) add(`${alias}.id < ?`,before);
    if(type) add("e.type=?",type);
    if(severity) add("e.severity=?",severity);
    if(vehicle) add("e.vehicle_id=?",vehicle);
    if(from) add("e.occurred_at>=?",new Date(from));
    if(to) add("e.occurred_at<=?",new Date(to));
    if(until) add("e.occurred_at<?",new Date(until));
    if(notifications && unread!=null) clauses.push(unread==="true"?"n.read_at IS NULL":"n.read_at IS NOT NULL");
    const result=await pool.query(`SELECT ${alias}.id,e.id AS event_id,e.type,e.severity,e.vehicle_id,e.vehicle_name,e.message,e.occurred_at
      ${notifications?",n.read_at":""} FROM alert_events e
      ${notifications?"JOIN alert_notifications n ON n.event_id=e.id AND n.tenant_id=e.tenant_id":""}
      WHERE ${clauses.join(" AND ")} ORDER BY ${alias}.id DESC LIMIT 31`,params);
    const items=result.rows.slice(0,30);
    res.json({items,next:result.rows.length>30?items.at(-1).id:null});
  };
}
tenant.get("/daily-summary",async(req,res)=>{
  const {day}=req.query;
  if (Object.keys(req.query).length!==1 || typeof day!=="string" || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(day)) {
    return invalid(res,"Provide a calendar date in YYYY-MM-DD format.");
  }
  const date=new Date(day+"T00:00:00Z");
  if (!Number.isFinite(+date) || date.toISOString().slice(0,10)!==day) {
    return invalid(res,"Provide a valid calendar date.");
  }
  res.set("Cache-Control","private, no-store");
  const dayWindow=`tenant_id=$1
       AND occurred_at>=($2::date::timestamp AT TIME ZONE 'Asia/Karachi')
       AND occurred_at<(($2::date+1)::timestamp AT TIME ZONE 'Asia/Karachi')`;
  // AUTODEV-02: vehicle_id lets the dashboard link each alert's vehicle (the client already expected it), and the
  // same day's recorded alerts are counted by severity. Both read only existing recorded alert events.
  const [{rows},{rows:severities}]=await Promise.all([
    pool.query(`SELECT id,severity,vehicle_id,vehicle_name,message,occurred_at,count(*) OVER()::integer AS total
     FROM alert_events WHERE ${dayWindow}
     ORDER BY occurred_at DESC,id DESC LIMIT 5`,[req.auth.tenantId,day]),
    pool.query(`SELECT severity,count(*)::integer AS count FROM alert_events WHERE ${dayWindow}
     GROUP BY severity ORDER BY CASE severity WHEN 'critical' THEN 0 WHEN 'warning' THEN 1 ELSE 2 END,severity`,[req.auth.tenantId,day]),
  ]);
  res.json({day,total:rows[0]?.total ?? 0,bySeverity:severities,items:rows.map(({total: _total,...event})=>event)});
});
// FLT-13/26/28 active incidents. Recorded alert history above is unchanged.
const OPEN_INCIDENT_LIMIT = 200;
const INCIDENT_COLUMNS = `i.id,i.vehicle_id,v.name AS vehicle_name,i.rule_id,r.name AS rule_name,i.type,i.severity,i.detail,
  i.status,i.opened_at,i.evidence_at,i.acknowledged_at,u.full_name AS acknowledged_by_name,i.resolved_at,i.resolution,i.revision`;
const INCIDENT_JOINS = `FROM alert_incidents i JOIN vehicles v ON v.id=i.vehicle_id AND v.tenant_id=i.tenant_id
  LEFT JOIN alert_rules r ON r.id=i.rule_id AND r.tenant_id=i.tenant_id
  LEFT JOIN users u ON u.id=i.acknowledged_by AND u.tenant_id=i.tenant_id`;
const presentIncident = (row, current = {}) => ({
  id:String(row.id), vehicleId:String(row.vehicle_id), vehicleName:row.vehicle_name, ruleId:String(row.rule_id),
  ruleName:row.rule_name ?? null, type:row.type, severity:row.severity, detail:row.detail, status:row.status,
  openedAt:row.opened_at, evidenceAt:row.evidence_at, acknowledgedAt:row.acknowledged_at,
  acknowledgedBy:row.acknowledged_by_name ?? null, resolvedAt:row.resolved_at, resolution:row.resolution,
  revision:row.revision, condition:current.condition ?? null, uncertainReason:current.reason ?? null,
});
async function openIncidents(tenantId, vehicleId) {
  const params=[tenantId];
  if(vehicleId) params.push(vehicleId);
  const [result,health]=await Promise.all([
    pool.query(`SELECT ${INCIDENT_COLUMNS},
        (v.archived_at IS NULL AND v.gps_installed_at=i.installed_at AND d.lifecycle_status='installed') AS installation_current,
        (r.id IS NOT NULL AND r.enabled AND r.updated_at<=i.opened_at AND (r.vehicle_id IS NULL OR r.vehicle_id=i.vehicle_id)
          AND (r.group_id IS NULL OR r.group_id=v.group_id)) AS rule_current,
        CASE WHEN i.condition_key LIKE 'native-fence:%' THEN GREATEST(i.evidence_at,s.observed_at) ELSE i.evidence_at END AS freshness_at,
        d.verified_max_report_interval_seconds AS cadence_seconds,d.cadence_effective_from
      ${INCIDENT_JOINS}
      LEFT JOIN gps_devices d ON d.traccar_device_id=v.traccar_device_id AND d.tenant_id=v.tenant_id
      LEFT JOIN alert_state s ON s.vehicle_id=i.vehicle_id AND s.state_key='position' AND s.installed_at=i.installed_at
      WHERE i.tenant_id=$1 AND i.status<>'resolved'${vehicleId?" AND i.vehicle_id=$2":""}
      ORDER BY i.id LIMIT ${OPEN_INCIDENT_LIMIT+1}`,params),
    pool.query("SELECT last_success_at FROM alert_worker_health WHERE worker='ingestion'"),
  ]);
  const now=Date.now();
  const workerAt=health.rows[0]?.last_success_at;
  const items=result.rows.slice(0,OPEN_INCIDENT_LIMIT)
    .map(row=>presentIncident(row,incidents.currentCondition(row,now,workerAt))).sort(incidents.compareIncidents);
  return {items,limited:result.rows.length>OPEN_INCIDENT_LIMIT};
}
tenant.get("/incidents",listIncidents);
async function listIncidents(req,res){
  const {state="open",vehicle,before}=req.query;
  if(!["open","resolved"].includes(state) || (vehicle!=null&&!id(vehicle)) || (before!=null&&(state!=="resolved"||!id(before)))) return invalid(res);
  res.set("Cache-Control","private, no-store");
  if(state==="open") return res.json(await openIncidents(req.auth.tenantId,vehicle));
  const params=[req.auth.tenantId];
  const clauses=["i.tenant_id=$1","i.status='resolved'"];
  if(vehicle){params.push(vehicle);clauses.push(`i.vehicle_id=$${params.length}`);}
  if(before){params.push(before);clauses.push(`i.id<$${params.length}`);}
  const {rows}=await pool.query(`SELECT ${INCIDENT_COLUMNS} ${INCIDENT_JOINS} WHERE ${clauses.join(" AND ")}
    ORDER BY i.id DESC LIMIT 31`,params);
  const items=rows.slice(0,30).map(row=>presentIncident(row));
  res.json({items,next:rows.length>30?items.at(-1).id:null});
}
tenant.get("/incidents/attention",async(req,res)=>{
  if(Object.keys(req.query).length) return invalid(res);
  res.set("Cache-Control","private, no-store");
  const {items,limited}=await openIncidents(req.auth.tenantId);
  res.json({vehicles:incidents.attention(items),limited});
});
tenant.get("/incidents/:id/history",incidentHistory);
async function incidentHistory(req,res){
  if(!id(req.params.id)) return invalid(res);
  const found=await pool.query("SELECT 1 FROM alert_incidents WHERE tenant_id=$1 AND id=$2",[req.auth.tenantId,req.params.id]);
  if(!found.rowCount) return missing(res);
  const {rows}=await pool.query(`SELECT a.id,a.action,a.evidence_at,a.resolution,a.recorded_at,a.actor_id,u.full_name AS actor
    FROM alert_incident_audit a LEFT JOIN users u ON u.id=a.actor_id AND u.tenant_id=a.tenant_id
    WHERE a.tenant_id=$1 AND a.incident_id=$2 ORDER BY a.id`,[req.auth.tenantId,req.params.id]);
  res.json({rows:rows.map(row=>({id:String(row.id),action:row.action,evidenceAt:row.evidence_at,resolution:row.resolution,
    recordedAt:row.recorded_at,actor:row.actor_id==null?null:row.actor ?? "Former user"}))});
}
// Acknowledgement records awareness only; the condition stays open until evidence clears it.
tenant.post("/incidents/:id/acknowledge",write,async(req,res)=>{
  const revision=req.body?.revision;
  if(!id(req.params.id) || !Number.isSafeInteger(revision) || revision<1 || Object.keys(req.body).length!==1) return invalid(res);
  const outcome=await transaction(async db=>{
    const current=(await db.query("SELECT status,revision FROM alert_incidents WHERE tenant_id=$1 AND id=$2 FOR UPDATE",
      [req.auth.tenantId,req.params.id])).rows[0];
    if(!current) return "missing";
    if(current.status==="resolved") return "This incident has already been resolved.";
    if(current.status==="acknowledged") return "This incident has already been acknowledged.";
    if(current.revision!==revision) return "This incident changed. Reload before acknowledging.";
    const row=(await db.query(`UPDATE alert_incidents SET status='acknowledged',acknowledged_at=clock_timestamp(),
      acknowledged_by=$3,revision=revision+1 WHERE tenant_id=$1 AND id=$2 RETURNING id,tenant_id,revision`,
    [req.auth.tenantId,req.params.id,req.auth.userId])).rows[0];
    await db.query(`INSERT INTO alert_incident_audit(tenant_id,incident_id,action,actor_id) VALUES($1,$2,'acknowledged',$3)`,
      [req.auth.tenantId,row.id,req.auth.userId]);
    return row;
  });
  if(outcome==="missing") return missing(res);
  if(typeof outcome==="string") return res.status(409).json({message:outcome});
  res.json({id:String(outcome.id),status:"acknowledged",revision:outcome.revision});
});
tenant.get("/history",history(false));
tenant.get("/history/:id",async(req,res)=>{
  if(!id(req.params.id)) return invalid(res);
  const result=await pool.query(`SELECT e.id,e.type,e.severity,e.vehicle_name,e.message,e.occurred_at,v.id AS vehicle_id
    FROM alert_events e LEFT JOIN vehicles v ON v.id=e.vehicle_id AND v.tenant_id=e.tenant_id
    WHERE e.tenant_id=$1 AND e.id=$2`,[req.auth.tenantId,req.params.id]);
  if(!result.rowCount) return missing(res);
  res.json(result.rows[0]);
});
tenant.get("/notifications",history(true));
tenant.get("/notifications/unread",async(req,res)=>{
  const result=await pool.query("SELECT count(*)::integer AS count FROM alert_notifications WHERE tenant_id=$1 AND user_id=$2 AND read_at IS NULL",[req.auth.tenantId,req.auth.userId]);
  res.json(result.rows[0]);
});
tenant.patch("/notifications/read-all",async(req,res)=>{
  await pool.query("UPDATE alert_notifications SET read_at=clock_timestamp() WHERE tenant_id=$1 AND user_id=$2 AND read_at IS NULL",[req.auth.tenantId,req.auth.userId]);
  res.sendStatus(204);
});
tenant.patch("/notifications/:id",async(req,res)=>{
  if(!id(req.params.id)||typeof req.body?.read!=="boolean") return invalid(res);
  const result=await pool.query("UPDATE alert_notifications SET read_at=CASE WHEN $4 THEN COALESCE(read_at,clock_timestamp()) ELSE NULL END WHERE tenant_id=$1 AND user_id=$2 AND id=$3",[req.auth.tenantId,req.auth.userId,req.params.id,req.body.read]);
  if(!result.rowCount) return missing(res);
  res.sendStatus(204);
});
platform.get("/",async(_req,res)=>{
  const [result,email,worker,sync]=await Promise.all([
    pool.query(`SELECT status,count(*)::integer AS count,max(received_at) AS latest,
      count(*) FILTER(WHERE status='pending' AND attempts>0)::integer AS retrying
      FROM alert_ingestion GROUP BY status`),
    pool.query("SELECT status,count(*)::integer AS count FROM alert_email_delivery GROUP BY status"),
    pool.query("SELECT last_success_at FROM alert_worker_health WHERE worker='ingestion'"),
    pool.query("SELECT status,count(*)::integer AS count FROM alert_geofence_sync GROUP BY status"),
  ]);
  res.json({ingestion:result.rows,email:email.rows,lastWorkerSuccess:worker.rows[0]?.last_success_at??null,
    geofenceSync:sync.rows,nativeGeofences:nativeEnabled(),
    smtpEnabled:smtpEnabled(),workerEnabled:Boolean(process.env.ALERT_FORWARD_TOKEN?.length>=32)});
});
source.post("/",ingest);

// PO Decision 4: a reseller reviews and maintains alerts and geofences of an assigned customer under its own
// identity, mounted behind requireReseller at /api/reseller/customers/:tenantId/alerts. Validation, tenant-scoped
// SQL and geofence sync are the customer's own; personal notification preferences are never touched.
const operator = express.Router({mergeParams:true});
operator.use(async (req,res,next) => {
  if (!id(req.params.tenantId)) return invalid(res,"Invalid customer ID");
  const {rows:[customer]} = await pool.query("SELECT id,status FROM tenants WHERE id=$1 AND reseller_id=$2",
    [req.params.tenantId,req.resellerAuth.resellerId]);
  if (!customer) return res.status(404).json({message:"Customer not found."});
  if (req.method!=="GET" && customer.status!=="active") return res.status(409).json({message:"The customer account must be active."});
  res.set("Cache-Control","private, no-store");
  req.auth = {tenantId:String(customer.id),reseller:req.resellerAuth};
  next();
});
operator.get("/settings",settings);
operator.get("/overspeed-precedence",overspeedPrecedence);
operator.post("/geofences",saveFence);
operator.put("/geofences/:id",saveFence);
operator.post("/rules",saveRule);
operator.put("/rules/:id",saveRule);
operator.delete("/geofences/:id",removers.geofences);
operator.delete("/rules/:id",removers.rules);
operator.get("/history",history(false));
operator.get("/incidents",listIncidents);
operator.get("/incidents/:id/history",incidentHistory);
module.exports={tenant,platform,source,operator};
