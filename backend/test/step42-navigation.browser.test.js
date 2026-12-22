const assert = require("node:assert/strict");
const { test } = require("node:test");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const express = require("express");

// WC-15 consistency gate: the sweep's fixtures (Batch C) are required, exactly as the sweep launcher sets them.
if (process.env.WC15_CONSISTENCY && !process.env.SNA_BATCH_C) process.env.SNA_BATCH_C = path.join(process.env.WC15_CONSISTENCY, "batch-c-unused");

test("Workspace navigation, session isolation and enterprise components in Chrome", {
  skip: !process.env.STEP42_BROWSER_DIST && "Requires a disposable Vite build and headless Chrome",
}, async () => {
  const dist = process.env.STEP42_BROWSER_DIST;
  const storageKey = "sna-fleet.auth";
  const token = expiry => ["fixture",Buffer.from(JSON.stringify({exp:expiry})).toString("base64url"),"fixture"].join(".");
  const valid = () => token(Math.floor(Date.now()/1000)+900);
  const profiles = {
    platform:{id:"1",fullName:"Fixture Platform"},
    tenant:{id:"2",fullName:"Fixture Customer",customerType:"personal",resellerSlug:null},
    reseller:{id:"3",full_name:"Fixture Reseller",slug:"alpha"},
  };
  let rejectRestore=false;
  let submittedReseller;
  let inventoryDevice;
  let provisioningReads = 0;
  let attempts = 0;
  let tenantBrand = null;
  let unreadCount = 0;
  let resellerContrastFixture=false;
  const fixtureBrand = slug => ({ slug,
    display_name: {tracknova:"TrackNova",fleetorbit:"FleetOrbit"}[slug] ?? slug,
    primary_color: slug==="tracknova"?"#184c76":"#79257a",
    ...(resellerContrastFixture&&{primary_color:"#ffffff",accent_color:"#f8fa00"}),
    assets:["logo","dark-logo", ...(slug==="fleetorbit"?["favicon"]:[])] });
  const setProvisioning = (status) => Object.assign(inventoryDevice, {
    provisioningStatus: status,
    allocationReady: status === "provisioned",
    traccarDeviceId: status === "provisioned" ? "65" : null,
  });
  const app=express();
  app.use(express.json());
  const searchRequests = [];
  const searchAnswered = [];
  let searchFails = false;
  app.post("/api/platform/ops/search",(req,res)=>{
    const term=req.body.query;
    searchRequests.push(term);
    if (term==="error" && !searchFails) {
      searchFails=true;
      return res.status(503).json({message:"Fixture search failure"});
    }
    if (term==="slow") return setTimeout(()=>{ res.json({data:[{kind:"vehicle",id:"99",title:"Stale search result"}]}); searchAnswered.push(term); },750);
    return res.json({data:term==="fixture" ? [
      {kind:"vehicle",id:"12",title:"Search fixture vehicle",detail:"FIND-123"},
      {kind:"sim",id:"11",title:"Search fixture SIM",detail:"••••5555"},
    ] : []});
  });
  for (const [type,route] of [["tenant","/api/users/me"],["platform","/api/platform/auth/me"],["reseller","/api/reseller/auth/me"]]) {
    app.get(route,(_req,res)=>rejectRestore?res.sendStatus(401):res.json(profiles[type]));
  }
  app.patch("/api/users/me",(req,res)=>{
    if(req.body.fullName==="Rejected Profile")return res.status(400).json({message:"Profile validation fixture."});
    profiles.tenant={...profiles.tenant,fullName:req.body.fullName};
    res.json(profiles.tenant);
  });
  if (process.env.STEP435_AUTH_VISUAL || process.env.SNA_AUTH_BRANDING) {
    for (const endpoint of ["/api/auth/invitations/accept","/api/reseller/auth/accept"]) {
      app.post(endpoint,(_req,res)=>res.json({accountActivated:true}));
    }
  }
  app.post("/api/auth/login",(req,res)=>{
    if(process.env.STEP435_AUTH_VISUAL&&req.body.email==="auth-error@example.test"){
      return setTimeout(()=>res.status(401).json({message:"Invalid credentials."}),550);
    }
    submittedReseller=req.body.resellerSlug;
    res.json({accessToken:valid(),user:profiles.tenant});
  });
  app.get("/api/tenant-brand",(_req,res)=>res.json({brand:tenantBrand}));
  app.get("/api/brands/:slug",(req,res)=>res.json({brand:{...fixtureBrand(req.params.slug),display_name:req.params.slug,
    ...(process.env.STEP435_AUTH_VISUAL&&req.params.slug.startsWith("auth-asset-")&&{
      display_name:"International Fleet Operations and Logistics Management Test Organization",
      welcome:"Welcome to your organization's fleet and vehicle operations workspace. Use the credentials provided by your administrator to sign in.",
      primary_color:"#ffffff",accent_color:"#ffff00",support_email:"support@example.test",
    })}}));
  let faviconFixture="valid";
  app.get("/api/brands/:slug/assets/:kind",(req,res)=>{
    if(req.params.kind==="favicon" && faviconFixture==="missing")return res.sendStatus(404);
    if(req.params.kind==="favicon" && faviconFixture==="invalid")return res.type("png").send("invalid image");
    return res.type("svg").send(
    req.params.slug==="auth-asset-wide"||req.params.slug==="auth-asset-tall"
      ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${req.params.slug==="auth-asset-wide"?"192 36":"36 192"}"><rect width="100%" height="100%" rx="8" fill="#2057b5"/></svg>`
      : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><circle cx="18" cy="18" r="14" fill="${req.params.kind==="dark-logo"?"#9cbdff":"#2057b5"}"/></svg>`
    );
  });
  let hostLookup="ready";
  app.get("/api/brands/host/:hostname",(_req,res)=>{
    if(hostLookup==="fail")return res.sendStatus(503);
    const respond=()=>res.json({brand:{slug:"alpha",display_name:"Alpha domain"}});
    return hostLookup==="slow"?setTimeout(respond,900):respond();
  });
  app.get("/api/alerts/notifications/unread",(_req,res)=>res.json({count:unreadCount}));
  const notificationQueries=[];
  app.get("/api/alerts/notifications",(req,res)=>{
    notificationQueries.push({...req.query});
    res.json({items:process.env.SNA_RESPONSIVE_A11Y ? Array.from({length:5},(_,index)=>({
      id:String(index+1),event_id:String(index+1),vehicle_name:"Fixture vehicle",
      message:`Notification ${index+1}: ${"longunbrokenidentifier".repeat(5)}`,
    })) : []});
  });
  let cappedTrackingFences=false;
  const createMapFixtureFences=()=>[
    {id:"1",name:"North Depot",description:"Primary dispatch area",enabled:true,vehicles:["1"],
      geometry:{type:"circle",center:[24.855,67.008],radius:250},sync_status:"synced"},
    {id:"2",name:"Harbor Warehouse",description:"Polygon service area",enabled:false,vehicles:["2"],
      geometry:{type:"polygon",vertices:[[24.864,67.002],[24.864,67.008],[24.869,67.008],[24.869,67.002]]},sync_status:"failed"},
    ...Array.from({length:25},(_,index)=>({id:String(index+3),name:`Archive Zone ${index+1}`,
      description:"",enabled:false,vehicles:[],geometry:{type:"circle",center:[24.84+index*.0001,67.02],radius:40},sync_status:"pending"})),
  ];
  const mapFixtureFences={business:createMapFixtureFences(),personal:createMapFixtureFences()};
  const nextMapFenceId={business:28,personal:28};
  const activeMapFences=()=>mapFixtureFences[profiles.tenant.customerType]??[];
  let mappingVisualActive=false;
  let rejectAlertSettings=false;
  app.get("/api/alerts/settings",(_req,res)=>rejectAlertSettings?res.status(503).json({message:"Alert settings temporarily unavailable."}):res.json({vehicles:process.env.STEP435_MAP_VISUAL?[
      {id:"1",name:"Courier Van"},{id:"2",name:"Support Truck"},
    ]:[],groups:[],rules:[],inApp:true,email:false,smtpEnabled:false,
    nativeGeofences:Boolean(process.env.STEP435_MAP_VISUAL&&mappingVisualActive),
    // AUTODEV-03: thirty geofences, so a search link to the 28th must open the second list page.
    fences:globalThis.deepLinkFences ? Array.from({length:30},(_,index)=>({id:String(index+1),name:"Search Fence "+String(index+1).padStart(2,"0"),
      enabled:index%2===0,vehicles:[],geometry:{type:"circle",center:[24.85,67.01],radius:50}})) :
    process.env.STEP435_MAP_VISUAL&&mappingVisualActive ? activeMapFences() : process.env.STEP435_TRACKING_VISUAL ? [
      {id:"1",name:"Fixture Depot",enabled:true,vehicles:["100"],geometry:{type:"circle",center:[24.855,67.008],radius:100}},
      {id:"2",name:"Disabled Depot",enabled:false,vehicles:["100"],geometry:{type:"circle",center:[24.854,67.007],radius:100}}
    ].concat(cappedTrackingFences?Array.from({length:498},(_,index)=>({id:String(index+3),name:"Other Disabled Geofence",enabled:false,vehicles:[],geometry:{type:"circle",center:[24.85,67.01],radius:25}})):[]):[]}));
  app.post("/api/alerts/geofences",(req,res)=>{
    const customerType=profiles.tenant.customerType;
    const row={...req.body,id:String(nextMapFenceId[customerType]++),sync_status:"pending"};
    activeMapFences().unshift(row);res.status(201).json({id:row.id});
  });
  app.put("/api/alerts/geofences/:id",(req,res)=>{
    const fences=activeMapFences();
    const index=fences.findIndex(row=>row.id===req.params.id);
    if(index<0)return res.sendStatus(404);
    fences[index]={...fences[index],...req.body,sync_status:"pending"};
    res.json({id:req.params.id});
  });
  app.put("/api/alerts/preferences",(req,res)=>res.json({inApp:req.body.inApp,email:req.body.email,smtpEnabled:false}));
  app.delete("/api/alerts/geofences/:id",(req,res)=>{
    const fences=activeMapFences();
    const index=fences.findIndex(row=>row.id===req.params.id);
    if(index<0)return res.sendStatus(404);
    fences.splice(index,1);res.sendStatus(204);
  });
  app.get("/api/alerts/daily-summary",(req,res)=>res.json({day:req.query.day,total:2,bySeverity:[{severity:"critical",count:1},{severity:"warning",count:1}],items:[{id:"1",severity:"warning",vehicle_id:"1",vehicle_name:"Courier Van",message:"Daily alert fixture",occurred_at:"2026-12-18T19:00:00.000Z"}]}));
  let attentionOverflow=false;
  app.get("/api/alerts/history",(req,res)=>{
    if (!process.env.SNA_BATCH_B || !req.query.until) return res.json({items:[]});
    return res.json({items:req.query.severity==="critical" ? [{vehicle_id:"101",severity:"critical",
      occurred_at:new Date(Math.max(Date.now()-1000,Date.parse(req.query.from))).toISOString()}] : [],
      next:attentionOverflow ? "1" : null});
  });
  let incidentAttentionMode="ready";
  const incidentRequests=[];
  if(process.env.SNA_INCIDENTS){
    const row=(id,vehicleId,vehicleName,type,severity,detail,extra)=>({id,vehicleId,vehicleName,ruleId:"5"+id,ruleName:"Fixture "+type+" rule",
      type,severity,detail,status:"active",openedAt:"2026-12-19T09:00:00Z",evidenceAt:"2026-12-19T09:01:00Z",acknowledgedAt:null,
      acknowledgedBy:null,resolvedAt:null,resolution:null,revision:1,condition:"confirmed",uncertainReason:null,...extra});
    const openRows=[
      row("21","101","Offline Fixture","overspeed","critical","74 km/h above the 50 km/h limit"),
      row("22","100","Tracking Fixture Van With a Long Display Name","entry","warning","Inside geofence: Fixture Depot",{condition:"uncertain",uncertainReason:"stale_evidence"}),
    ];
    const resolvedRow=row("20","101","Offline Fixture","offline","warning","No communication for at least 5 min",
      {status:"resolved",resolution:"cleared",resolvedAt:"2026-12-19T08:30:00Z",condition:null});
    const history=[{id:"1",action:"opened",actor:null,recordedAt:"2026-12-19T09:00:01Z",evidenceAt:"2026-12-19T09:00:00Z",resolution:null}];
    app.get("/api/alerts/incidents/attention",(_req,res)=>incidentAttentionMode==="error"
      ? res.status(503).json({message:"Incident status unavailable."})
      : res.json({vehicles:[{vehicleId:"101",severity:"critical",openedAt:"2026-12-19T09:00:00Z",count:1,types:["overspeed"]}],limited:false}));
    app.get("/api/alerts/incidents",(req,res)=>{
      incidentRequests.push(req.query);
      res.json(req.query.state==="resolved"?{items:[resolvedRow],next:null}:{items:openRows,limited:false});
    });
    app.post("/api/alerts/incidents/21/acknowledge",(req,res)=>{
      if(req.body.revision!==openRows[0].revision) return res.status(409).json({message:"This incident changed. Reload before acknowledging."});
      Object.assign(openRows[0],{status:"acknowledged",acknowledgedAt:"2026-12-19T09:05:00Z",acknowledgedBy:"Fixture Customer",revision:2});
      history.push({id:"2",action:"acknowledged",actor:"Fixture Customer",recordedAt:"2026-12-19T09:05:00Z",evidenceAt:null,resolution:null});
      res.json({id:"21",status:"acknowledged",revision:2});
    });
    app.get("/api/alerts/incidents/:id/history",(_req,res)=>res.json({rows:history}));
  }
  let rejectAlertDetail=false;
  // AUTODEV-02: alerts with a vehicle, one inside the fixture trip (10:00 to 10:11 UTC) and one outside any trip.
  app.get("/api/alerts/history/2",(_req,res)=>res.json({message:"Route Alert",vehicle_id:"1",vehicle_name:"Courier Van",severity:"warning",occurred_at:"2026-01-01T10:05:00Z"}));
  app.get("/api/alerts/history/3",(_req,res)=>res.json({message:"Parked Alert",vehicle_id:"1",vehicle_name:"Courier Van",severity:"info",occurred_at:"2026-01-01T15:00:00Z"}));
  app.get("/api/alerts/history/1",(_req,res)=>rejectAlertDetail?res.status(503).json({message:"Alert details temporarily unavailable."}):res.json({message:"Fixture Alert",vehicle_name:"Courier Van",severity:"warning",occurred_at:"2026-01-01T00:00:00Z"}));
  app.get("/api/reseller/inventory",(_req,res)=>res.json({items:inventoryDevice ? [
    {id:"10",device_name:"Reseller unverified fixture",lifecycle_status:"available",allocation_ready:false},
  ] : []}));
  app.get("/api/reseller/inventory/10/history",(_req,res)=>res.json({items:[
    {id:"1",action:"allocated",created_at:"2026-01-01T00:00:00Z"},
  ]}));
  app.get("/api/platform/devices/inventory", (_req,res)=>res.json({
    data: inventoryDevice ? [inventoryDevice] : [], pagination:{limit:25,hasMore:false},traccarAvailable:true,
  }));
  app.get("/api/platform/devices/inventory/tenants",(req,res)=>res.json(
    ["legacy-target","9",""].includes(req.query.q)
      ? [{id:"9",name:"Allocation Fixture",slug:"legacy-target",customerType:"business"}] : [],
  ));
  app.post("/api/platform/devices/inventory",(req,res)=>{
    inventoryDevice={id:"10",uniqueId:req.body.uniqueId,lifecycleStatus:"available",provisioningStatus:"pending"};
    attempts++;
    res.status(201).json(inventoryDevice);
  });
  app.get("/api/platform/devices/inventory/10",(req,res)=>{
    provisioningReads++;
    if(provisioningReads===2)setProvisioning("processing");
    if(provisioningReads===3)setProvisioning("failed");
    if(attempts===2)setProvisioning("provisioned");
    res.json(inventoryDevice);
  });
  app.get("/api/platform/devices/inventory/10/history",(_req,res)=>res.json({data:[],nextCursor:null}));
  app.get("/api/platform/devices/inventory/10/provisioning",(_req,res)=>res.json({data:[
    {id:"1",status:attempts===2?"provisioned":inventoryDevice.provisioningStatus,createdAt:"2026-01-01T00:00:00Z",attemptCount:1,
      reason:attempts!==2&&inventoryDevice.provisioningStatus==="failed"?"Traccar is unavailable.":null,
      events:[{id:"1",action:"provider_device_created",createdAt:"2026-01-01T00:00:02Z"}]},
    ...[[0,"failed"],[2,"conflict"],[5,"failed"]].map(([attemptCount,status])=>({
      id:String(attemptCount+2),status,attemptCount,createdAt:"2025-12-31T00:00:00Z",events:[],
    })),
  ]}));
  app.post("/api/platform/devices/inventory/10/provisioning",(_req,res)=>{
    attempts++;
    res.sendStatus(202);
  });
  const cadenceRequests=[];
  if(process.env.SNA_UTILIZATION) app.put("/api/platform/devices/inventory/10/cadence",(req,res)=>{
    cadenceRequests.push(req.body);
    const seconds=req.body.maxReportIntervalSeconds;
    Object.assign(inventoryDevice,{verifiedMaxReportIntervalSeconds:seconds,
      cadenceEffectiveFrom:seconds===null?null:req.body.effectiveFrom,cadenceEvidence:seconds===null?null:req.body.evidence});
    res.json({id:"10",verifiedMaxReportIntervalSeconds:seconds});
  });
  let resellerCustomer={id:"8",name:"Reseller customer fixture",slug:"reseller-customer",status:"active",
    customer_type:"business",version:"31",email:"reseller-customer@example.test",created_at:"2026-01-01T00:00:00Z",recent_activity:[]};
  app.get("/api/reseller/customers",(req,res)=>req.query.q==="failure"?
    res.status(503).json({message:"Customer directory temporarily unavailable."}):res.json({
      items:req.query.q==="missing"?[]:[resellerCustomer],pagination:{limit:50,offset:0,hasMore:false},
    }));
  let emptyResellerDashboard=false;
  let largeResellerDashboard=false;
  let resellerActivityMode="normal";
  const resellerActivityRequests=[];
  const resellerAudit=Array.from({length:28},(_,index)=>({
    id:String(28-index),action:["customer.onboarded","inventory.customer_allocated","branding.edited"][index%3],
    created_at:"2026-01-01T00:00:00Z",
  }));
  const resellerAssets=new Set(["logo","dark-logo"]);
  app.put("/api/reseller/branding/assets/:kind",(req,res)=>{resellerAssets.add(req.params.kind);res.sendStatus(204);});
  app.delete("/api/reseller/branding/assets/:kind",(req,res)=>{resellerAssets.delete(req.params.kind);res.sendStatus(204);});
  app.get("/api/reseller/dashboard",(req,res)=>{
    if(req.query.auditOffset==="50")return res.status(503).json({message:"Reseller summary temporarily unavailable."});
    const slug=profiles.reseller.slug;
    const displayName=slug==="fleetorbit"?"FleetOrbit":"TrackNova";
    const brand={...fixtureBrand(slug),display_name:displayName,assets:[...resellerAssets]};
    const offset=Number(req.query.auditOffset)||0;
    resellerActivityRequests.push(offset);
    if(offset===25&&resellerActivityMode==="error")return res.status(503).json({message:"Activity temporarily unavailable."});
    const audit=resellerActivityMode==="empty"?[]:resellerAudit;
    res.json({
      reseller:{display_name:displayName,legal_name:displayName+" Logistics",slug,status:"active",primary_color:brand.primary_color},
      counts:emptyResellerDashboard?{total:0,business:0,personal:0,active:0,suspended:0,inactive:0}:
        largeResellerDashboard?{total:1_234_567,business:1_234_566,personal:1,active:1_234_566,suspended:1,inactive:0}:
          {total:3,business:2,personal:1,active:2,suspended:1,inactive:0},
      inventory:emptyResellerDashboard?{total:0,allocated:0,installed:0,available:0,ready_available:0,unverified:0}:
        largeResellerDashboard?{total:1_234_567,allocated:0,installed:0,available:1_234_567,ready_available:1_234_567,unverified:0}:
          {total:5,allocated:2,installed:1,available:3,ready_available:2,unverified:1},
      brand,domain:null,audit:audit.slice(offset,offset+25),
      auditPagination:{limit:25,offset,hasMore:offset+25<audit.length},
    });
  });
  app.get("/api/reseller/customers/8",(_req,res)=>res.json(resellerCustomer));
  // PO Decision 4: customer users managed by the reseller (no passwords in any payload).
  const resellerCustomerUsers=[{id:"81",fullName:"Fixture Administrator",email:"admin@fixture.test",role:"tenant_admin",isActive:true,invitationPending:false}];
  const resellerUserWrites=[];
  app.get("/api/reseller/customers/8/users",(_req,res)=>res.json({items:resellerCustomerUsers}));
  // Batch C C2: the reseller changes tracking service for an assigned customer under its own session.
  const resellerTracking={id:"4",tenant_id:"8",device_id:"9",device_identifier:"000101",device_name:"Courier GPS",vehicle_id:"1",
    vehicle_name:"Courier Van",vehicle_archived:false,status:"active",service_status:"active",starts_on:"2026-11-01",ends_on:null,term_ends_on:null};
  const resellerTrackingWrites=[];
  app.get("/api/reseller/customers/8/tracking-subscriptions",(_req,res)=>res.json({data:[resellerTracking],pagination:{limit:50,offset:0,total:1,hasMore:false}}));
  app.patch("/api/reseller/customers/8/tracking-subscriptions/4/status",(req,res)=>{
    resellerTrackingWrites.push({body:req.body,auth:req.get("Authorization")??null});
    Object.assign(resellerTracking,{status:"suspended",service_status:"suspended"});
    res.json({...resellerTracking,events:[]});
  });
  app.post("/api/reseller/customers/8/users",(req,res)=>{
    resellerUserWrites.push({method:"POST",body:req.body});
    const user={id:String(82+resellerCustomerUsers.length),fullName:req.body.fullName,email:req.body.email,role:req.body.role,isActive:false,invitationPending:true};
    resellerCustomerUsers.push(user);
    res.status(201).json({user,invitation:{id:"91",deliveryStatus:"manual",expiresAt:"2026-12-01T00:00:00Z",manualToken:"a".repeat(64)}});
  });
  app.patch("/api/reseller/customers/8/users/:userId",(req,res)=>{
    resellerUserWrites.push({method:"PATCH",id:req.params.userId,body:req.body});
    const user=resellerCustomerUsers.find(row=>row.id===req.params.userId);
    Object.assign(user,req.body);res.json(user);
  });
  // PO Decision 4: alerts and geofences of an assigned customer, under the reseller's own session.
  const resellerAlertWrites=[];
  const resellerAlertRules=[];
  app.get("/api/reseller/customers/8/alerts/settings",(_req,res)=>res.json({fences:[],rules:resellerAlertRules,
    vehicles:[{id:"1",name:"Courier Van"}],groups:[],inApp:true,email:false,smtpEnabled:false,nativeGeofences:false}));
  app.get("/api/reseller/customers/8/alerts/history",(_req,res)=>res.json({items:[{id:"5",event_id:"5",type:"overspeed",severity:"warning",
    vehicle_id:"1",vehicle_name:"Courier Van",message:"Courier Van exceeded 90 km/h",occurred_at:"2026-01-01T00:00:00Z"}],next:null}));
  app.get("/api/reseller/customers/8/alerts/incidents",(_req,res)=>res.json({items:[],limited:false}));
  app.post("/api/reseller/customers/8/alerts/rules",(req,res)=>{
    resellerAlertWrites.push({body:req.body,auth:req.get("Authorization")??null});
    resellerAlertRules.push({id:"71",name:req.body.name,description:"",type:req.body.type,severity:req.body.severity,enabled:true,
      in_app:true,email:false,cooldown:req.body.cooldown,threshold:req.body.threshold,vehicle_id:null,group_id:null});
    res.status(201).json({id:"71"});
  });
  app.get("/api/reseller/customers/8/invitations/status",(_req,res)=>res.json({
    invitation:{state:"pending",deliveryStatus:"disabled",expiresAt:"2026-12-01T00:00:00Z",canResend:true},
  }));
  app.post("/api/reseller/customers",(req,res)=>{
    assert.match(req.body.customer_type,/^(personal|business)$/);
    res.status(201).json({tenant:{id:"8",...req.body},administrator:{full_name:req.body.adminFullName,email:req.body.adminEmail},
      invitation:{manualToken:"reseller-browser-fixture",deliveryStatus:"disabled",expiresAt:"2026-12-01T00:00:00Z"}});
  });
  app.patch("/api/reseller/customers/8/status",(req,res)=>{
    if(req.body.reason==="Rejected lifecycle draft")return res.status(409).json({message:"Fixture lifecycle update rejected."});
    const {status}=req.body;
    resellerCustomer={...resellerCustomer,status,version:String(Number(resellerCustomer.version)+1),
      recent_activity:[{id:status,action:"customer."+status,created_at:"2026-01-01T00:00:00Z"},
        ...resellerCustomer.recent_activity]};
    res.json({status,version:resellerCustomer.version});
  });
  app.get("/api/platform/tenants",(req,res)=>res.json({
    data:[{id:"9",name:"Directory fixture",slug:"directory-fixture",status:"active",customer_type:"business"}],
    pagination:{limit:50,offset:0,total:1,hasMore:false},
  }));
  app.post("/api/platform/tenants/onboard",(req,res)=>{
    assert.equal(req.body.adminFullName,"Browser Fixture Admin");
    assert.match(req.body.adminEmail,/^browser-(business|personal)@example\.test$/);
    res.status(201).json({tenant:{id:"9",...req.body},administrator:{full_name:req.body.adminFullName,email:req.body.adminEmail},
      invitation:{id:"19",manualToken:"browser-fixture-invitation",expiresAt:"2027-01-01T00:00:00Z",deliveryStatus:"smtp_disabled"}});
  });
  app.get("/api/platform/tenants/9/invitations/status",(_req,res)=>res.json({invitation:{
    state:"open",deliveryStatus:"smtp_disabled",expiresAt:"2027-01-01T00:00:00Z",
  }}));
  const resellerFixture={id:"8",display_name:"Fixture Reseller",legal_name:"Fixture Reseller Ltd",slug:"fixture-reseller",status:"active"};
  app.get("/api/platform/resellers",(req,res)=>res.json({items:[resellerFixture],pagination:{
    limit:10,offset:Number(req.query.offset)||0,hasMore:!!process.env.SNA_BATCH_G_CONTINUATION&&!Number(req.query.offset),
  }}));
  app.get("/api/platform/resellers/8",(_req,res)=>res.json({
    reseller:resellerFixture,counts:{total:1,suspended:0},inventory:{total:2,ready_available:1,unverified:1},
    admins:[],audit:[],brand:null,domain:null,
  }));
  app.get("/api/platform/resellers/8/inventory",(_req,res)=>res.json({items:[],pagination:{limit:25,offset:0,hasMore:false}}));
  let lifecycleStatus="active";
  let lifecycleActivity=[];
  app.patch("/api/platform/tenants/9/status",(req,res)=>{
    lifecycleStatus=req.body.status;
    lifecycleActivity=[{id:lifecycleStatus,action:"tenant."+lifecycleStatus,created_at:"2026-01-01T00:00:00Z"},...lifecycleActivity];
    res.json({status:lifecycleStatus,version:lifecycleStatus==="active"?"14":"13"});
  });
  let customerReadCount=0;
  let fixtureCustomerPhone="";
  app.get("/api/platform/tenants/9",(_req,res)=>{customerReadCount++;return res.json({
    id:"9",name:"Directory fixture",slug:"directory-fixture",status:lifecycleStatus,customer_type:"business",version:"12",phone:fixtureCustomerPhone,
    vehicle_count:2,active_vehicle_count:1,allocated_gps_count:1,installed_gps_count:1,
    administrators:[{id:"15",full_name:"Fixture administrator",email:"admin@example.test",is_active:true}],
    recent_activity:lifecycleActivity,
  });});
  let dashboardState="ready";
  let summaryTime="2026-11-28T02:50:00Z";
  let summaryDelay=0;
  app.get("/api/platform/ops/summary",async(_req,res)=>{
    if(summaryDelay) await new Promise(resolve=>setTimeout(resolve,summaryDelay));
    if(dashboardState==="unavailable") return res.status(503).json({message:"Summary temporarily unavailable."});
    return res.json({
    generatedAt:summaryTime,
    customers:dashboardState==="empty"?{total:0,personal:0,business:0,direct:0,reseller_owned:0,active:0,suspended:0}:
      {total:10,personal:3,business:7,direct:8,reseller_owned:2,active:10,suspended:0},
    resellers:{total:2,active:2,suspended:0},
    vehicles:{total:7,active:7,with_gps:6,without_gps:1,unverified_history:2},
    gps:{total:8,available:1,reserved:1,installed:6,faulty:0,retired:0,
      platform_stock:1,reseller_assigned:2,customer_allocated:7},
    provisioning:{counts:{provisioned:5,pending:0,processing:0,retry:0,failed:0,conflict:0,legacy:3},oldest_work_at:null},
    });
  });
  const vehicleDirectoryRequests = [];
  // IMG-CATALOG-01: the Platform image catalog with its seeded category illustrations.
  app.get("/api/platform/image-catalog",(_req,res)=>res.json({budgetPkr:0,categories:["car","van"],data:["car","van"].map((category,index)=>({
    id:String(index+1),kind:"category_illustration",category,make:null,model:null,title:`${category[0].toUpperCase()+category.slice(1)} category illustration`,
    sourceType:"original_sna",author:"SNA Technologies",licence:"SNA Technologies original work; all rights reserved",licenceUrl:null,sourceReference:null,
    assetReference:`frontend/src/components/vehicle-icon-catalog.js#${category}`,acquiredOn:"2026-12-19",costPkr:0,active:true,updatedAt:"2026-12-19T00:00:00.000Z"}))}));
  app.get("/api/platform/ops/vehicles",(req,res)=>{
    vehicleDirectoryRequests.push({...req.query});
    res.json({
      data:[{id:"9",name:"Vehicle fixture",status:"active",customer_name:"Directory fixture",tenant_id:"9",customer_type:"business"}],
      pagination:{limit:50,offset:0,total:1,hasMore:false},
    });
  });
  app.get("/api/platform/ops/provisioning",(_req,res)=>res.json({
    data:[{id:"10",device_name:"Blocked tracker fixture",provisioning_status:"legacy",lifecycle_status:"installed",age_seconds:360}],
    pagination:{limit:25,offset:0,hasMore:false},
  }));
  app.get("/api/platform/ops/invitations",(_req,res)=>res.json({
    data:[{id:"1",kind:"customer",tenant_id:"9",target:"Delivery fixture",status:"uncertain",attempts:1,age_seconds:360}],
    pagination:{limit:25,offset:0,hasMore:false},
  }));
  app.get("/api/platform/ops/signals",(_req,res)=>res.json({
    sim:{status:"unavailable"},billing:{status:"unavailable"},alerts:{status:"unavailable"},
  }));
  app.get("/api/platform/ops/health",(_req,res)=>res.json(Object.fromEntries(
    ["api","postgres","traccar","gps","alerts","customerEmail","resellerEmail"].map(key=>[key,{
      status:key==="traccar"?"unavailable":"healthy",checkedAt:"2026-01-01T00:00:00Z",
    }])
  )));
  let auditFilters;
  app.get("/api/platform/ops/audit",(req,res)=>{
    auditFilters=req.query;
    res.json({
      data:[{id:"platform:1",at:"2026-01-01T00:00:00Z",domain:"customers",action:"fixture.updated",actor_type:"platform"}],
      nextCursor:null,
    });
  });
  app.get("/api/platform/billing/report",(_req,res)=>res.json({
    from:"2026-01-01",to:"2026-01-01",active:0,upcoming:0,currencies:[
      {currency:"USD",invoiced:"100.00",collected:"70.00",outstanding:"30.00",overdue:0},
      {currency:"PKR",invoiced:"900.00",collected:"400.00",outstanding:"500.00",overdue:0},
    ],renewals:[],
  }));
  app.get(["/api/platform/billing/invoices/1","/api/billing/invoices/1"],(_req,res)=>res.json({
    id:"1",invoice_number:"FIXTURE-001",issued_on:"2026-01-01",due_on:"2026-01-31",
    tenant_name:"Directory fixture",currency:"USD",status:"issued",total:"100.00",collected:"70.00",balance:"30.00",
    lines:[{id:"1",description:"Fixture service",quantity:1,kind:"connectivity",unit_price:"100.00",amount:"100.00"}],
  }));
  app.get("/api/billing/invoices/1/payments",(_req,res)=>res.json({data:[],limit:25,offset:0,hasMore:false}));
  app.get("/api/platform/connectivity/summary",(_req,res)=>res.json({active:2,expiringSoon:1,expired:1,suspended:0,faulty:0,warningDays:30}));
  const catalogReads={operators:[],plans:[]};
  app.get("/api/platform/connectivity/plans",(req,res)=>{
    catalogReads.plans.push({...req.query});
    res.json({data:[{id:"4",name:"Fixture Connectivity Plan"}],pagination:{limit:25,offset:0,hasMore:false}});
  });
  app.get("/api/platform/connectivity/operators",(req,res)=>{
    catalogReads.operators.push({...req.query});
    const offset=Number(req.query.offset||0);
    res.json({data:[offset?{id:"2",name:"Second Page Operator"}:{id:"1",name:"First Page Operator"}],
      pagination:{limit:15,offset,hasMore:offset===0&&!req.query.q}});
  });
  app.get("/api/platform/connectivity/sims",(_req,res)=>res.json({data:[{id:"11",label:"Fixture SIM",lifecycle:"active"}],pagination:{limit:25,offset:0,hasMore:false}}));
  app.get("/api/platform/connectivity/sims/11",(_req,res)=>res.json({id:"11",label:"SIM 11 Detail",lifecycle:"available"}));
  app.get("/api/platform/connectivity/sims/11/:history",(_req,res)=>res.json({data:[],pagination:{limit:25,offset:0,hasMore:false}}));
  app.get("/api/platform/alerts",(_req,res)=>res.json({ingestion:[],email:[],geofenceSync:[]}));
  const tenantVehicles=[
    {id:"1",name:"Courier Van",registrationNumber:"SNA-101",make:"Toyota",model:"Hiace",status:"active",traccarDeviceId:"12",gpsStatus:"online",imageUrl:"fixture"},
    {id:"2",name:"Pool Vehicle",registrationNumber:"SNA-102",status:"inactive",gpsStatus:"unknown"},
  ];
  let mapFixtureCount=3;
  let mapPositionFailure=false;
  let mapNoPositions=false;
  let mapPositionReads=0;
  const trackingRows=()=>Array.from({length:mapFixtureCount},(_,i)=>({
    id:String(i+100),name:i===0?"Tracking Fixture Van With a Long Display Name":i===1?"Offline Fixture":"Tracking Vehicle "+i,
    registrationNumber:"MAP-"+i,make:"Fixture",model:"Vehicle",status:"active",traccarDeviceId:i===2?null:String(i+200),
    gpsInstalledAt:process.env.SNA_BATCH_B?new Date(Date.now()-3600000).toISOString():undefined,
    imageUrl:i===0?"/vehicle-images/test.png":null,gpsStatus:i===1?"offline":i===2||i===4?"unknown":"online",groupId:i%2?"1":null,groupName:i%2?"Dispatch":null,
  }));
  app.get("/api/reports/vehicles/1/recent-route",(_req,res)=>{
    const now=Date.now();
    res.json({installation:tenantVehicles[0].gpsInstalledAt,points:[-30,-15].map((seconds,index)=>({valid:true,fixTime:new Date(now+seconds*1000).toISOString(),latitude:24.854+index*.0004,longitude:67.008}))});
  });
  app.get("/api/vehicles/positions",(_req,res)=>{
    mapPositionReads++;
    if(mapPositionFailure)return res.status(502).json({message:"Fixture position outage."});
    if(mapNoPositions)return res.json([]);
    const now=Date.now();
    res.json((process.env.SNA_UVW || process.env.SNA_BATCH_C ? tenantVehicles : trackingRows()).filter(v=>v.traccarDeviceId).map((vehicle,i)=>({vehicleId:vehicle.id,position:{
      deviceId:vehicle.traccarDeviceId,valid:i!==2,latitude:24.855+(i%35)*.0008,longitude:67.008+Math.floor(i/35)*.0008+i%7*.0003,
      speed:i===1?0:18,course:75,fixTime:new Date(now-(i===1?180000:0)).toISOString(),attributes:{motion:i!==1,ignition:i!==1}
    }})));
  });
  // Batch C fixtures: location sharing (Decision 5), simulated vehicle security (Decision 9) and map icons (VEH-ICON-01).
  const batchC={iconPuts:[],shares:[],shareCreates:[],revokes:[],commandRequests:[],policyPuts:[],permissionPuts:[],publicAuth:[],commands:[]};
  // C6 Data Import fixtures (read-only), shared by SNA_BATCH_C and SNA_RESPONSIVE_A11Y.
  batchC.importRetries=[];
  const importReport=(status,failed)=>({id:"91",entity:"sim_assignments",label:"SIM to GPS associations",tenantId:null,customer:null,format:"xlsx",fileName:"pairs.xlsx",
    status,runs:failed?1:2,replayed:false,createdAt:"2026-12-20T10:00:00Z",updatedAt:"2026-12-20T10:00:00Z",summary:{total:2,succeeded:2-failed,failed,pending:0},
    rows:[{rowNumber:2,status:"succeeded",attempts:1,error:null,resultId:"301",values:{iccid:"8992000000000000011",gps_identifier:"IMPORT-GPS-1",reason:null}},
      {rowNumber:3,status:failed?"failed":"succeeded",attempts:failed?1:2,error:failed?"The SIM lifecycle does not permit this assignment.":null,resultId:failed?null:"302",
        values:{iccid:"8992000000000000012",gps_identifier:"IMPORT-GPS-2",reason:null}}]});
  app.get("/api/platform/imports/jobs",(_req,res)=>res.json({catalog:{order:["customers","sims","gps_devices","sim_assignments","vehicles","drivers"],
    limits:{rows:500,csvBytes:262144,xlsxBytes:524288},entities:[
      {key:"sims",label:"SIM cards",scope:"platform",dependsOn:[],businessOnly:false,columns:[{name:"label",required:true},{name:"iccid",required:false}]},
      {key:"sim_assignments",label:"SIM to GPS associations",scope:"platform",dependsOn:["sims","gps_devices"],businessOnly:false,columns:[{name:"iccid",required:true},{name:"gps_identifier",required:true}]},
      {key:"drivers",label:"Drivers",scope:"tenant",dependsOn:[],businessOnly:true,columns:[{name:"full_name",required:true}]}]},
    jobs:[{id:"91",entity:"sim_assignments",label:"SIM to GPS associations",customer:null,format:"xlsx",fileName:"pairs.xlsx",status:"completed_with_errors",
      total:2,succeeded:1,failed:1,runs:1,createdAt:"2026-12-20T10:00:00Z",importedBy:"platform"}]}));
  // WC-10 (MIG-04): combined rollout view; vehicle imports are all-or-nothing, SIM pairs are partly imported.
  app.get("/api/platform/imports/jobs/rollout",(req,res)=>{batchC.rolloutRequests=(batchC.rolloutRequests??[]).concat(req.query.tenantId??"all");res.json({
    scope:{tenantId:req.query.tenantId??null,reseller:false},order:["customers","sims","gps_devices","sim_assignments","vehicles","drivers"],
    summary:{stages:6,started:3,complete:2,partial:1,failedStages:0,rows:7,succeeded:6,failed:1,pending:0,retryableJobs:1,percentComplete:85},
    stages:[
      {entity:"customers",label:"Customers",order:1,dependsOn:[],scope:"platform",jobs:0,total:0,succeeded:0,failed:0,pending:0,retryable:0,state:"not_started",recentErrors:[]},
      {entity:"sims",label:"SIM cards",order:2,dependsOn:[],scope:"platform",jobs:1,total:2,succeeded:2,failed:0,pending:0,retryable:0,state:"complete",recentErrors:[]},
      {entity:"gps_devices",label:"GPS devices",order:3,dependsOn:[],scope:"platform",jobs:0,total:0,succeeded:0,failed:0,pending:0,retryable:0,state:"not_started",recentErrors:[]},
      {entity:"sim_assignments",label:"SIM to GPS associations",order:4,dependsOn:["sims","gps_devices"],scope:"platform",jobs:1,total:2,succeeded:1,failed:1,pending:0,retryable:1,
        state:"partial",recentErrors:[{jobId:"91",rowNumber:3,attempts:1,error:"The SIM lifecycle does not permit this assignment.",customer:null}]},
      {entity:"vehicles",label:"Vehicles (with optional trackers)",order:5,dependsOn:["customers","gps_devices"],scope:"customer",jobs:1,total:3,succeeded:3,failed:0,pending:0,
        retryable:0,trackersInstalled:2,connectivity:"Tracker connection and valid-fix states depend on the GPS provider; see each vehicle import's status.",state:"complete",recentErrors:[]},
      {entity:"drivers",label:"Drivers",order:6,dependsOn:[],scope:"customer",jobs:0,total:0,succeeded:0,failed:0,pending:0,retryable:0,state:"not_started",recentErrors:[]}],
    history:[{kind:"job",id:"91",entity:"sim_assignments",label:"SIM to GPS associations",action:"created",succeeded:1,failed:1,createdAt:"2026-12-20T10:00:00Z",by:"platform",customer:null}]});});
  app.get("/api/platform/imports/jobs/91",(_req,res)=>res.json(importReport("completed_with_errors",1)));
  app.post("/api/platform/imports/jobs/91/retry",(req,res)=>{batchC.importRetries.push(req.headers.authorization);res.json(importReport("completed",0));});
  if (process.env.SNA_BATCH_C) {
    let override=null;
    // Decision 6: reseller vehicle import (preview, all-or-nothing import, status).
    batchC.imports={previews:[],runs:[],list:[]};
    app.get("/api/reseller/imports/vehicles/template",(_req,res)=>res.type("text/csv").send("name,registration_number,make,model,gps_identifier\r\n"));
    app.get("/api/reseller/imports/vehicles",(req,res)=>res.json({imports:req.query.tenantId==="8"?batchC.imports.list:[],limits:{maxRows:500,maxBytes:262144}}));
    app.post("/api/reseller/imports/vehicles/preview",(req,res)=>{batchC.imports.previews.push(req.body);
      const bad=req.body.csv.includes("Duplicate");
      res.json({customer:{id:"8",name:"Reseller customer fixture"},fingerprint:"f".repeat(64),canImport:!bad,problems:[],
        capacity:{authorized:null,utilized:2,available:null},summary:{total:2,ready:bad?1:2,errors:bad?1:0,trackers:1},
        rows:[{rowNumber:2,name:"Import Van",registrationNumber:"IMP-1",make:"Suzuki",model:"Every",gpsIdentifier:"356938035643810",status:"ready",errors:[]},
          {rowNumber:3,name:bad?"Duplicate Van":"Import Truck",registrationNumber:bad?"IMP-1":"IMP-2",make:"Hino",model:"300",gpsIdentifier:null,
            status:bad?"error":"ready",errors:bad?["Registration number repeats row 2."]:[]}]});});
    app.post("/api/reseller/imports/vehicles",(req,res)=>{batchC.imports.runs.push(req.body);
      const report={id:"31",tenantId:"8",replayed:false,createdAt:"2026-12-20T09:00:00.000Z",fingerprint:"f".repeat(64),
        summary:{total:2,created:2,trackersInstalled:1},rows:[{rowNumber:2,vehicleId:"41",name:"Import Van",registrationNumber:"IMP-1",gpsIdentifier:"356938035643810"},
          {rowNumber:3,vehicleId:"42",name:"Import Truck",registrationNumber:"IMP-2",gpsIdentifier:null}]};
      batchC.imports.list=[{id:"31",total:2,created:2,trackersInstalled:1,createdAt:report.createdAt,importedBy:"reseller"}];
      res.status(201).json(report);});
    app.get("/api/reseller/imports/vehicles/31",(_req,res)=>res.json({id:"31",tenantId:"8",replayed:false,provider:"available",
      summary:{total:2,created:2,trackersInstalled:1},states:{awaiting_connection:1,imported:1},
      rows:[{rowNumber:2,vehicleId:"41",name:"Import Van",registrationNumber:"IMP-1",gpsIdentifier:"356938035643810",state:"awaiting_connection"},
        {rowNumber:3,vehicleId:"42",name:"Import Truck",registrationNumber:"IMP-2",gpsIdentifier:null,state:"imported"}]}));
    app.get("/api/vehicles/map-icons",(_req,res)=>res.json({catalog:[],limited:false,vehicles:[
      {vehicleId:"1",category:null,override,suggested:"van",icon:override??"van"},{vehicleId:"2",category:null,override:null,suggested:null,icon:"car"}]}));
    app.put("/api/vehicles/:id/map-icon",(req,res)=>{batchC.iconPuts.push(req.body);override=req.body.icon??null;
      res.json({vehicleId:req.params.id,category:null,override,suggested:"van",icon:override??"van"});});
    batchC.shares.push({id:"5",vehicleId:"1",label:"Courier Van for customer",pinProtected:false,showSpeed:true,showHeading:false,
      createdAt:"2026-12-19T08:00:00Z",createdBy:"Fixture Admin",expiresAt:new Date(Date.now()+3600000).toISOString(),revokedAt:null,revokedBy:null,
      status:"active",viewCount:3,lastViewedAt:"2026-12-19T09:00:00Z",revision:1},
      {id:"4",vehicleId:"1",label:"Old delivery link",pinProtected:true,showSpeed:false,showHeading:false,createdAt:"2026-12-18T08:00:00Z",
      createdBy:"Fixture Admin",expiresAt:"2026-12-18T09:00:00Z",revokedAt:null,revokedBy:null,status:"expired",viewCount:0,lastViewedAt:null,revision:1});
    app.get("/api/vehicles/sharing-policy",(_req,res)=>res.json({managersMayShare:batchC.policyPuts.at(-1)?.managersMayShare??false,canChange:true}));
    app.put("/api/vehicles/sharing-policy",(req,res)=>{batchC.policyPuts.push(req.body);res.json({managersMayShare:req.body.managersMayShare,canChange:true});});
    app.get("/api/vehicles/:id/shares",(_req,res)=>res.json({items:batchC.shares,canShare:true,limits:{minMinutes:5,maxMinutes:10080}}));
    app.post("/api/vehicles/:id/shares",(req,res)=>{batchC.shareCreates.push(req.body);
      const share={...batchC.shares[0],id:String(10+batchC.shareCreates.length),label:req.body.label,pinProtected:Boolean(req.body.pin),viewCount:0,lastViewedAt:null,
        expiresAt:new Date(Date.now()+req.body.durationMinutes*60000).toISOString()};
      batchC.shares.unshift(share);res.status(201).json({share,token:"FixtureShareToken_0123456789abcdefghijklmnop"});});
    app.post("/api/vehicles/:id/shares/:shareId/revoke",(req,res)=>{batchC.revokes.push(req.params.shareId);
      const share=batchC.shares.find(item=>item.id===req.params.shareId);Object.assign(share,{status:"revoked",revokedAt:new Date().toISOString(),revokedBy:"Fixture Admin"});res.json(share);});
    app.get("/api/vehicles/:id/commands",(_req,res)=>res.json({mode:"simulated",permission:{allowed:true,reason:null},compatibility:{verified:true},items:batchC.commands}));
    app.post("/api/vehicle-security/reauthenticate",(req,res)=>req.body.password==="Correct-Password-1"
      ?res.json({proof:"fixture-proof",expiresAt:new Date(Date.now()+300000).toISOString()}):res.status(401).json({message:"Password is incorrect."}));
    app.post("/api/vehicles/:id/commands",(req,res)=>{
      batchC.commandRequests.push({body:req.body,idempotency:req.get("Idempotency-Key"),reauth:req.get("X-Reauthentication")});
      const command={id:String(batchC.commands.length+1),vehicleId:req.params.id,command:req.body.command,
        status:req.body.command==="immobilize"?"rejected":"acknowledged",rejectionReason:req.body.command==="immobilize"?"vehicle_moving":null,
        provider:"simulated",requestedBy:"Fixture Admin",requestedAt:new Date().toISOString(),detail:req.body.command==="immobilize"?null:"Simulated provider accepted the command. Physical execution is not confirmed.",
        physicalExecutionConfirmed:false,simulated:true};
      batchC.commands.unshift(command);res.status(201).json({command,replayed:false});});
    app.get("/api/vehicle-security/manager-permissions",(_req,res)=>res.json({managers:[{userId:"7",name:"Fleet Manager",email:"manager@example.test",
      allowed:batchC.permissionPuts.at(-1)?.allowed??false}]}));
    app.put("/api/vehicle-security/manager-permissions/:userId",(req,res)=>{batchC.permissionPuts.push(req.body);res.json({userId:req.params.userId,allowed:req.body.allowed});});
    // Decisions 4 and 9: customer consent, simulated notifications and recovery.
    batchC.consentPuts=[];batchC.resolutions=[];batchC.operatorRequests=[];
    app.get("/api/vehicle-security/provider-consent",(_req,res)=>res.json({providerMaySendCommands:batchC.consentPuts.at(-1)?.providerMaySendCommands??false}));
    app.put("/api/vehicle-security/provider-consent",(req,res)=>{batchC.consentPuts.push(req.body);res.json(req.body);});
    app.get("/api/vehicle-security/notifications",(_req,res)=>res.json({items:[{id:"1",event:"acknowledged",channel:"in_app",delivery:"simulated",
      createdAt:new Date().toISOString(),commandId:"2",command:"mobilize",vehicleId:"1",vehicleName:"Courier Van"}]}));
    app.post("/api/vehicles/:id/commands/:commandId/resolution",(req,res)=>{
      batchC.resolutions.push({body:req.body,reauth:req.get("X-Reauthentication")});
      const command=batchC.commands.find(item=>item.id===req.params.commandId);
      Object.assign(command,{resolvable:false,resolution:{state:req.body.resolution,evidence:req.body.evidence,resolvedAt:new Date().toISOString(),resolvedBy:"Fixture Admin"}});
      res.json({command});});
    // Operator (Platform) vehicle actions under the operator's own identity.
    const operatorVehicle={id:"1",name:"Courier Van",registrationNumber:"SNA-101",make:"Toyota",model:"Hiace",archived:false,gpsInstalled:true,
      customer:{id:"3",name:"Fixture Logistics",customerType:"business"}};
    app.get("/api/platform/vehicles/:id",(req,res)=>{batchC.operatorRequests.push(req.get("Authorization")??null);res.json(operatorVehicle);});
    // Decision 4: reseller vehicle operations for an assigned customer.
    batchC.resellerVehicleQueries=[];batchC.gpsChanges=[];
    const resellerGps={installed:null,available:[{traccarDeviceId:"501",name:"Dealer Van GPS",identifier:"356938035643809"}],
      installedElsewhere:[{traccarDeviceId:"502",name:"Spare Truck GPS",identifier:"356938035643810",vehicleId:"2",vehicleName:"Spare Truck",registrationNumber:"KHI-502"}]};
    app.get("/api/reseller/vehicles",(req,res)=>{batchC.resellerVehicleQueries.push(req.query);
      res.json({items:[{...operatorVehicle,customer:{...operatorVehicle.customer,id:"8",name:"Reseller customer fixture",status:"active"}}],
        pagination:{limit:50,offset:0,hasMore:false}});});
    app.get("/api/reseller/vehicles/:id",(_req,res)=>res.json({...operatorVehicle,fleet:{groupId:null,fleetNumber:null,driverId:null},
      customer:{id:"8",name:"Reseller customer fixture",customerType:"business"}}));
    // VEH-ON-BEHALF-01: drivers, groups, fleet details and archival for the reseller's Business customer.
    // AUTODEV-03: the shared fleet routes return assignments and group counts to the reseller view too.
    batchC.fleet={drivers:[{id:"61",fullName:"Asif Driver",phone:null,licenseNumber:null,isActive:true,currentVehicles:[{vehicleId:"1",vehicleName:"Courier Van"}]},
      {id:"60",fullName:"Rafiq Former",phone:null,licenseNumber:null,isActive:false,currentVehicles:[]}],
      groups:[{id:"71",name:"North Routes",vehicleCount:2,alertRuleCount:1}],writes:[]};
    const fleetWrite=(req,res,status,body)=>{batchC.fleet.writes.push({method:req.method,path:req.path,body:req.body,auth:req.get("Authorization")??null});
      return body===undefined?res.sendStatus(status):res.status(status).json(body);};
    app.get("/api/reseller/customers/8/fleet/drivers",(_req,res)=>res.json(batchC.fleet.drivers));
    app.get("/api/reseller/customers/8/fleet/groups",(_req,res)=>res.json(batchC.fleet.groups));
    app.post("/api/reseller/customers/8/fleet/drivers",(req,res)=>{const driver={id:String(62+batchC.fleet.drivers.length),fullName:req.body.fullName,
      phone:req.body.phone??null,licenseNumber:null,isActive:true};batchC.fleet.drivers.push(driver);fleetWrite(req,res,201,driver);});
    app.patch("/api/reseller/customers/8/fleet/groups/:id",(req,res)=>{const group=batchC.fleet.groups.find(item=>item.id===req.params.id);
      group.name=req.body.name;fleetWrite(req,res,200,group);});
    for (const action of ["deactivate","reactivate"]) app.patch(`/api/reseller/customers/8/fleet/drivers/:id/${action}`,(req,res)=>{
      const driver=batchC.fleet.drivers.find(item=>item.id===req.params.id);
      if(!driver) return res.status(404).json({message:"Driver not found."});
      driver.isActive=action==="reactivate";driver.currentVehicles=[];fleetWrite(req,res,200,driver);});
    app.patch("/api/reseller/customers/8/fleet/vehicles/:id/details",(req,res)=>fleetWrite(req,res,204));
    app.put("/api/reseller/customers/8/fleet/vehicles/:id/driver",(req,res)=>fleetWrite(req,res,204));
    app.delete("/api/reseller/vehicles/:id",(req,res)=>fleetWrite(req,res,204));
    // Decision 7: role-scoped search results (the server decides the categories).
    batchC.searches=[];
    // Step 43.6: a "tracker" search returns GPS and SIM results with the link data the server now supplies.
    app.post("/api/search",(req,res)=>{batchC.searches.push({scope:"tenant",query:req.body?.query,auth:req.get("Authorization")??null});
      if(req.body?.query==="tracker") return res.json({data:[{kind:"gps",id:"12",title:"Courier GPS",detail:"000101",parent:null,lookup:null},
        {kind:"sim",id:"31",title:"Fixture SIM",detail:"••••4567",parent:"12",lookup:null}]});
      res.json({data:[{kind:"driver",id:"1",title:"Fixture Driver",detail:"LIC-44"},{kind:"vehicle",id:"1",title:"Courier Van",detail:"SNA-101 · Toyota Hiace"}]});});
    app.post("/api/reseller/search",(req,res)=>{batchC.searches.push({scope:"reseller",query:req.body?.query,auth:req.get("Authorization")??null});
      if(req.body?.query==="tracker") return res.json({data:[
        {kind:"gps",id:"40",title:"Dealer GPS",detail:"356938035640040 · Fixture Logistics",parent:null,lookup:"356938035640040"},
        {kind:"sim",id:"32",title:"SNA stock 32",detail:"••••9876 · Fixture Logistics",parent:null,lookup:"356938035640040"}]});
      res.json({data:[{kind:"customer",id:"8",title:"Reseller customer fixture",detail:"Business"},{kind:"vehicle",id:"1",title:"Courier Van",detail:"SNA-101 · Reseller customer fixture"}]});});
    batchC.resellerVehicleWrites=[];
    app.post("/api/reseller/vehicles",(req,res)=>{batchC.resellerVehicleWrites.push({method:"POST",body:req.body});
      res.status(201).json({id:"77",name:req.body.name,registrationNumber:req.body.registrationNumber,make:req.body.make,model:req.body.model,status:"active"});});
    // C6: staged imports (Platform). The catalog, history, report and retry come from the server.
    // UVW-13: reseller-assisted single-window onboarding for an assigned customer.
    app.get("/api/reseller/customers/8/onboarding/options",(_req,res)=>res.json({customer:{id:"8",name:"Reseller customer fixture",customerType:"business",active:true},
      capacity:{authorized:null,utilized:1,available:null},canRegister:true,canEditSim:true,iconCatalog:["car","pickup","van"],
      trackers:[{traccarDeviceId:"55",name:"Dealer stock GPS",identifier:"356938035640055",source:"reseller_stock",hasSim:true}]}));
    app.post("/api/reseller/customers/8/onboarding",(req,res)=>{batchC.resellerVehicleWrites.push({method:"POST",body:req.body});
      res.status(201).json({vehicle:{id:"77",name:req.body.vehicle.name,registrationNumber:req.body.vehicle.registrationNumber},
        gps:{mode:"existing",status:"installed",traccarDeviceId:"55"},mapIcon:null,sim:null,subscription:{status:"not_active"}});});
    app.patch("/api/reseller/vehicles/:id",(req,res)=>{batchC.resellerVehicleWrites.push({method:"PATCH",id:req.params.id,body:req.body});
      res.json({id:req.params.id,name:req.body.name,registrationNumber:req.body.registrationNumber,make:req.body.make,model:req.body.model,status:req.body.status});});
    // VEH-ICON-01 operator override: the reseller reads and sets the icon in its own scope.
    batchC.operatorIconPuts=[];let operatorIcon=null;
    app.get("/api/reseller/vehicles/:id/map-icon",(req,res)=>res.json({vehicleId:req.params.id,category:null,override:operatorIcon,suggested:"van",icon:operatorIcon??"van"}));
    app.put("/api/reseller/vehicles/:id/map-icon",(req,res)=>{batchC.operatorIconPuts.push({id:req.params.id,body:req.body,auth:req.get("Authorization")??null});
      operatorIcon=req.body.icon??null;res.json({vehicleId:req.params.id,category:null,override:operatorIcon,suggested:"van",icon:operatorIcon??"van"});});
    // GPS-TRACE-01: reseller diagnostic capture with the simulated provider.
    batchC.diag={starts:[],stops:[],exports:[],reads:[],captures:[]};
    const diagLimits={maxDurationMinutes:30,minRecords:10,maxRecords:500,retentionDays:7,recordIntervalSeconds:5};
    app.get("/api/reseller/vehicles/:id/diagnostics",(_req,res)=>res.json({provider:{name:"mock",simulated:true,available:true,label:"Simulated provider — synthetic data only"},
      dependencies:["A real provider integration is not implemented."],limits:diagLimits,
      device:{id:"501",name:"Fixture GT06",identifier:"••••1234",protocol:"gt06"},captures:batchC.diag.captures}));
    app.post("/api/reseller/vehicles/:id/diagnostics/captures",(req,res)=>{batchC.diag.starts.push({body:req.body,auth:req.get("Authorization")??null});
      const capture={id:"9",provider:"mock",simulated:true,protocol:"gt06",reason:req.body.reason,status:"active",startedAt:new Date().toISOString(),
        endsAt:new Date(Date.now()+req.body.durationMinutes*60000).toISOString(),finishedAt:null,maxRecords:req.body.maxRecords,recordCount:2,startedBy:"Dealer Admin (Service provider)"};
      batchC.diag.captures.unshift(capture);res.status(201).json(capture);});
    app.get("/api/reseller/vehicles/:id/diagnostics/captures/:captureId/records",(req,res)=>{batchC.diag.reads.push(req.query.after);
      res.json({capture:batchC.diag.captures[0],records:req.query.after==="0"?[
        {seq:1,occurredAt:new Date().toISOString(),direction:"inbound",kind:"packet",summary:"Login packet (0x01) with device identifier (masked)",
          payloadHex:"78 78 0D 01 XX XX XX XX XX XX XX XX 00 01 8C DD 0D 0A",payloadAscii:"xx..********....",decoded:{protocolNumber:"0x01",type:"login",identifier:"masked"},error:null},
        {seq:2,occurredAt:new Date().toISOString(),direction:"inbound",kind:"error",summary:"Location packet discarded: CRC mismatch",
          payloadHex:"78 78 1F 12",payloadAscii:"xx..",decoded:{protocolNumber:"0x12",type:"location"},error:"CRC-ITU check failed; the packet was not decoded."}]:[]});});
    app.post("/api/reseller/vehicles/:id/diagnostics/captures/:captureId/stop",(req,res)=>{batchC.diag.stops.push(req.params.captureId);
      Object.assign(batchC.diag.captures[0],{status:"stopped",finishedAt:new Date().toISOString()});res.json(batchC.diag.captures[0]);});
    app.get("/api/reseller/vehicles/:id/diagnostics/captures/:captureId/export",(req,res)=>{batchC.diag.exports.push(req.query.format);
      res.type("text/csv").send("# Synthetic diagnostic data\r\nseq\r\n1");});
    app.get("/api/reseller/vehicles/:id/shares",(_req,res)=>res.json({items:[],canShare:true,limits:{minMinutes:5,maxMinutes:10080}}));
    app.get("/api/reseller/vehicles/:id/commands",(_req,res)=>res.json({mode:"simulated",permission:{allowed:false,reason:"customer_consent_required"},
      compatibility:{verified:true},actor:"reseller",items:[]}));
    app.get("/api/reseller/vehicles/:id/gps-device",(_req,res)=>res.json(resellerGps));
    app.put("/api/reseller/vehicles/:id/gps-device",(req,res)=>{batchC.gpsChanges.push({id:req.params.id,body:req.body,auth:req.get("Authorization")??null});
      const moved=req.body.fromVehicleId?resellerGps.installedElsewhere.find(row=>row.vehicleId===req.body.fromVehicleId):null;
      const chosen=moved??resellerGps.available.find(row=>row.traccarDeviceId===req.body.traccarDeviceId);
      if (resellerGps.installed&&chosen) resellerGps.available=[...resellerGps.available,resellerGps.installed];
      resellerGps.installed=chosen?{...chosen,installedAt:new Date().toISOString()}:null;
      resellerGps.available=resellerGps.available.filter(row=>row.traccarDeviceId!==chosen?.traccarDeviceId);
      resellerGps.installedElsewhere=resellerGps.installedElsewhere.filter(row=>row!==moved);
      res.sendStatus(204);});
    // Decision 4 tracking access (read-only, audited server-side).
    batchC.positionViews=[];
    for (const scope of ["platform","reseller"]) app.get(`/api/${scope}/vehicles/:id/position`,(req,res)=>{
      batchC.positionViews.push({scope,id:req.params.id,auth:req.get("Authorization")??null});
      res.json({reason:null,position:{latitude:24.8607,longitude:67.0011,speedKmh:42,course:90,
        fixTime:new Date(Date.now()-60000).toISOString(),serverTime:new Date(Date.now()-55000).toISOString()}});
    });
    app.get("/api/platform/vehicles/:id/shares",(req,res)=>{batchC.operatorRequests.push(req.get("Authorization")??null);
      res.json({items:[{...batchC.shares.at(-1),createdBy:"Fixture Admin (SNA Platform)"}],canShare:true,limits:{minMinutes:5,maxMinutes:10080}});});
    app.get("/api/platform/vehicles/:id/commands",(req,res)=>{batchC.operatorRequests.push(req.get("Authorization")??null);
      res.json({mode:"simulated",permission:{allowed:false,reason:"customer_consent_required"},compatibility:{verified:true},actor:"platform",items:[]});});
    // Decision 3: SIM details for Business administrators and Resellers (descriptive fields only).
    batchC.simPatches=[];batchC.resellerSimPatches=[];
    const simRow={deviceId:"12",simId:"31",customerLabel:null,customerNotes:null,lifecycle:"active",operatorName:"Fixture Mobile",
      maskedSimReference:"••••4567",planName:"Fixture Data 1GB",expiresAt:new Date(Date.now()+20*86400000).toISOString(),daysRemaining:20,
      carrierStatus:"not_integrated",usageStatus:"not_integrated"};
    app.get("/api/connectivity",(_req,res)=>res.json([simRow]));
    // UVW-14: the vehicle workspace asks for the installed tracker's SIM by vehicle; the server resolves the device.
    batchC.vehicleConnectivity=[];
    app.get("/api/connectivity/vehicles/:vehicleId",(req,res)=>{batchC.vehicleConnectivity.push({id:req.params.vehicleId,auth:req.get("Authorization")??null});
      res.json({vehicleId:req.params.vehicleId,device:{id:"12",name:"Fixture Workspace GPS"},sim:simRow});});
    app.patch("/api/connectivity/sims/:simId",(req,res)=>{batchC.simPatches.push({id:req.params.simId,body:req.body});Object.assign(simRow,req.body);res.json(simRow);});
    const resellerSim={simId:"32",simLabel:"SNA stock 32",customerLabel:null,customerNotes:null,lifecycle:"active",operatorName:"Fixture Mobile",
      maskedSimReference:"••••9876",deviceId:"40",deviceName:"Dealer GPS",tenantId:"3",customerName:"Fixture Logistics",expiresAt:null};
    batchC.resellerSimQueries=[];
    app.get("/api/reseller/sims",(req,res)=>{batchC.resellerSimQueries.push(req.query.q??"");
      res.json({data:[resellerSim],pagination:{limit:100,offset:0,hasMore:false}});});
    app.patch("/api/reseller/sims/:id",(req,res)=>{batchC.resellerSimPatches.push({id:req.params.id,body:req.body,auth:req.get("Authorization")??null});
      Object.assign(resellerSim,req.body);res.json(resellerSim);});
    // Decision 2: Reseller GPS registration into its own stock.
    batchC.resellerRegistrations=[];
    app.post("/api/reseller/inventory",(req,res)=>{batchC.resellerRegistrations.push({body:req.body,auth:req.get("Authorization")??null});
      res.status(202).json({id:"77",provisioningStatus:"pending"});});
    // Decision 1: explicit GPS tracking subscriptions in Platform billing.
    batchC.trackingChanges=[];
    const trackingRow={id:"4",tenant_id:"3",tenant_name:"Fixture Logistics",customer_type:"business",device_id:"9",device_identifier:"000101",
      device_name:"Courier GPS",device_lifecycle:"installed",vehicle_id:"1",vehicle_name:"Courier Van",vehicle_archived:true,status:"active",
      starts_on:"2026-11-01",ends_on:null,created_at:"2026-11-01T00:00:00Z"};
    app.get("/api/platform/billing/tracking-subscriptions",(_req,res)=>res.json({data:[trackingRow],pagination:{limit:25,offset:0,hasMore:false}}));
    app.get("/api/platform/billing/tracking-subscriptions/4",(_req,res)=>res.json({...trackingRow,events:[{id:"1",action:"activated",
      effective_on:"2026-11-01",reason:"Customer ordered tracking",created_at:"2026-11-01T00:00:00Z"}]}));
    app.patch("/api/platform/billing/tracking-subscriptions/4/status",(req,res)=>{batchC.trackingChanges.push(req.body);
      Object.assign(trackingRow,{status:"suspended"});res.json({...trackingRow,events:[]});});
    app.get("/api/platform/billing/history/tracking/4",(_req,res)=>res.json({data:[],pagination:{limit:25,offset:0,hasMore:false}}));
    const projection=()=>({label:"Courier Van for customer",expiresAt:new Date(Date.now()+3600000).toISOString(),serverTime:new Date().toISOString(),
      positionStatus:"live",position:{latitude:24.86071,longitude:67.00811,fixTime:new Date(Date.now()-20000).toISOString(),ageSeconds:20,speedKmh:19}});
    app.post("/api/public/location-shares/view",(req,res)=>{batchC.publicAuth.push(req.get("Authorization")??null);
      if(req.body.token==="ended-token")return res.status(410).json({message:"This location link has expired or was revoked."});
      if(req.body.token==="pin-token"&&req.body.access!=="fixture-access")return res.status(401).json({message:"Enter the PIN to view this location.",pinRequired:true});
      if(!["pin-token","open-token"].includes(req.body.token))return res.status(404).json({message:"This location link is not valid."});
      res.json(projection());});
    app.post("/api/public/location-shares/unlock",(req,res)=>{batchC.publicAuth.push(req.get("Authorization")??null);
      req.body.pin==="4321"?res.json({access:"fixture-access",accessExpiresAt:new Date(Date.now()+1800000).toISOString()})
        :res.status(401).json({message:"Incorrect PIN.",pinRequired:true});});
  }
  let customerVehicleMode="default";
  let vehicleRequests=0;
  app.get("/api/vehicles",(_req,res)=>{
    vehicleRequests++;
    if(customerVehicleMode==="tracking")return res.json(trackingRows());
    if(customerVehicleMode==="batch-d-images")return res.json([
      ...["Wide","Tall","Square","Failed","Missing"].map((shape,index)=>({
        ...tenantVehicles[0],id:String(81+index),name:shape+" Vehicle",
        imageUrl:shape==="Missing"?null:"local-fixture-"+shape,
      })),
    ]);

    if(customerVehicleMode==="error")return res.status(503).json({message:"Vehicle data temporarily unavailable."});
    if(customerVehicleMode==="empty")return res.json([]);
    if(customerVehicleMode==="unknown")return res.json([{...tenantVehicles[0],gpsStatus:"unknown",
      name:"Courier Van With An Extended Vehicle Name For Layout Verification"}]);
    if(customerVehicleMode==="offline")return res.json([{...tenantVehicles[0],gpsStatus:"offline"}]);
    if(customerVehicleMode==="mixed")return res.json([{...tenantVehicles[0],gpsStatus:"offline"},
      {...tenantVehicles[1],traccarDeviceId:"13",gpsStatus:"unknown"}]);
    if(customerVehicleMode==="large")return res.json(Array.from({length:12345},(_,index)=>({
      ...tenantVehicles[0],id:String(index+10),imageUrl:null,
    })));
    if(customerVehicleMode==="no-gps")return res.json([tenantVehicles[1]]);
    if(customerVehicleMode==="uploaded")return res.json([{...tenantVehicles[0],id:"3",imageUrl:"fixture-photo"},...tenantVehicles]);
    return res.json(tenantVehicles);
  });
  app.get("/api/vehicles/:batchImageId/image",(req,res,next)=>{
    const shape={81:[64,18],82:[18,64],83:[40,40]}[req.params.batchImageId];
    if(req.params.batchImageId==="84")return res.sendStatus(404);
    if(!shape)return next();
    const png=require("pngjs").PNG;
    const fixture=new png({width:shape[0],height:shape[1]});
    fixture.data.fill(210);
    return setTimeout(()=>res.type("image/png").send(png.sync.write(fixture)),450);
  });
  app.get("/api/vehicles/100/image",(_req,res)=>res.type("image/png").send(require("pngjs").PNG.sync.write(new (require("pngjs").PNG)({width:32,height:18}))));
  app.get("/api/vehicles/1/image",(_req,res)=>res.type("image/png").send(Buffer.from("not a valid image")));
  app.get("/api/vehicles/3/image",(_req,res)=>res.type("image/png").send(require("pngjs").PNG.sync.write(new (require("pngjs").PNG)({width:32,height:18}))));
  app.get("/api/vehicles/tracking-capacity",(_req,res)=>res.json({authorized:5,utilized:2,available:3}));
  app.get("/api/vehicles/1/installation-history",(_req,res)=>res.json({id:"1",installations:[{identifier:"000101",installedAt:"2026-01-01T10:00:00Z",endedAt:null,status:"current"}]}));
  app.get("/api/vehicles/devices",(_req,res)=>res.json([{id:"12",deviceName:"Courier GPS",uniqueId:"000101",lifecycleStatus:"installed",gpsStatus:"online",vehicleName:"Courier Van",traccarDeviceId:"12"}]));
  app.get("/api/connectivity",(_req,res)=>res.json([]));
  if(process.env.SNA_FUEL) {
    let purchases=[];
    app.get("/api/fuel/vehicles",(_req,res)=>res.json({vehicles:[{id:"1",name:"Courier Van",archived:false}]}));
    // AUTODEV-03: the per-vehicle list is capped at 100 vehicle/currency groups; the currency totals stay complete.
    const limitedGroups=Array.from({length:100},(_,i)=>({vehicleId:String(100+Math.floor(i/2)),vehicle:"Limit Vehicle "+String(Math.floor(i/2)).padStart(2,"0"),
      currency:i%2?"USD":"PKR",purchases:1,litres:(500-i)+".000",cost:(i%2?"20.0000":"5000.0000"),lastFilledOn:"2025-01-01"}));
    app.get("/api/fuel",(_req,res,next)=>globalThis.fuelLimitedFixture?res.json({rows:[],page:1,limit:50,totalRows:240,
      totals:[{currency:"PKR",litres:"60000.000",cost:"600000.0000",purchases:140},{currency:"USD",litres:"40000.000",cost:"4000.0000",purchases:100}],
      byVehicle:limitedGroups,byVehicleLimited:true}):next());
    app.get("/api/fuel",(_req,res)=>res.json({rows:purchases,page:1,limit:50,totalRows:purchases.length,
      totals:purchases.map(r=>({currency:r.currency,litres:r.litres,cost:r.cost,purchases:1})),
      byVehicle:purchases.length?[{vehicleId:"1",vehicle:"Courier Van",currency:"PKR",purchases:1,litres:purchases[0].litres,cost:purchases[0].cost,lastFilledOn:"2025-01-01"},
        {vehicleId:"2",vehicle:"Pool Vehicle",currency:"PKR",purchases:2,litres:"12.500",cost:"3100.0000",lastFilledOn:"2024-12-30"}]:[],byVehicleLimited:false}));
    app.post("/api/fuel",(req,res)=>{
      purchases=[{...req.body,id:"1",revision:1,vehicle:"Courier Van",unitPrice:"250.0000"}];
      res.status(201).json({id:"1",revision:1});
    });
    app.patch("/api/fuel/1",(req,res)=>{
      purchases=[{...purchases[0],...req.body,revision:2,unitPrice:"243.9024"}];
      res.json({id:"1",revision:2});
    });
    app.get("/api/fuel/1/history",(_req,res)=>res.json({rows:[{revision:2,actorId:"1",recordedAt:"2025-01-01T00:00:00Z",
      previous:{vehicle_id:"1",filled_on:"2025-01-01",litres:"40.000",cost:"10000.0000",currency:"PKR",notes:"Fixture"}}]}));
  }
  const classificationTripId="a".repeat(64);
  const classificationRequests=[];
  if(process.env.SNA_TRIP_CLASSIFICATION) {
    let current={category:"unclassified",reason:"",notes:"",revision:0};
    const history=[];
    app.get("/api/reports/trips/"+classificationTripId+"/classification/history",(_req,res)=>res.json({rows:history}));
    app.put("/api/reports/trips/"+classificationTripId+"/classification",(req,res)=>{
      if(req.query.vehicleId!=="1"||req.query.category) return res.status(400).json({message:"Select the trip vehicle."});
      if(req.body.revision!==current.revision) return res.status(409).json({message:"This trip classification changed. Reload before saving."});
      const {category,reason,notes}=req.body;
      history.unshift({revision:current.revision+1,actorId:"2",actor:"Fixture Customer",recordedAt:"2026-01-01T11:00:00Z",
        category,reason,notes,previous:current.revision?{category:current.category,reason:current.reason,notes:current.notes}:null});
      current={category,reason,notes,revision:current.revision+1};
      res.json({...current,updatedAt:"2026-01-01T11:00:00Z",changed:true});
    });
    app.get("/api/reports/trips",(req,res)=>{
      classificationRequests.push(req.query.category??"all");
      const filter=req.query.category??"all";
      const row={id:classificationTripId,vehicleId:"1",vehicle:"Courier Van",registration:"FIX-101",day:"2026-01-01",
        start:"2026-01-01T10:00:00Z",end:"2026-01-01T10:11:00Z",startLocation:[24.86,67.0],endLocation:[24.865,67.01],
        distance:.9,duration:660,averageSpeed:4.9,maxSpeed:42,gaps:0,category:current.category,categoryReason:current.reason,
        categoryNotes:current.notes,categoryRevision:current.revision};
      const rows=filter==="all"||filter===current.category?[row]:[];
      res.json({type:"trips",rows,totalRows:rows.length,page:1,limit:25,trend:[],omitted:0,zeroDurationIntervals:0,
        vehicles:[{id:"1",historyAvailable:true}],
        totals:{trips:rows.length,distance:rows.length?.9:null,moving:rows.length*660,stopped:0,averageDistance:null,averageDuration:null,
          maxSpeed:null,activeVehicles:rows.length,idle:null,partialDistance:false},
        classification:{filter,unmatched:1,summary:["unclassified","business","personal"].map(category=>({category,
          trips:category===current.category?1:0,distance:category===current.category?.9:null,
          duration:category===current.category?660:0,partialDistance:false}))}});
    });
  }
  app.get("/api/fleet/groups",(_req,res)=>res.json([{id:"1",name:"Deliveries",vehicleCount:3,alertRuleCount:2}]));
  const assignmentReads=[];
  app.get("/api/fleet/drivers/1/assignments",(req,res)=>{
    assignmentReads.push(req.query.before??null);
    if(process.env.SNA_DRIVER_ACTIVITY){
      const assignments=[
        {id:"1",vehicleName:"Current Van",startedAt:"2026-01-01T00:00:00Z",endedAt:null},
        {id:"2",vehicleName:"Historical Van",startedAt:"2025-12-01T00:00:00Z",endedAt:"2025-12-02T00:00:00Z"},
      ];
      return res.json({assignments:assignments.filter(a=>req.query.status==="current"?!a.endedAt:
        req.query.status==="completed"?Boolean(a.endedAt):true),nextCursor:null});
    }
    const older=Boolean(req.query.before);
    res.json({assignments:[{id:older?"2":"1",vehicleName:older?"Historical Van":"Current Van",
      startedAt:"2026-01-01T00:00:00Z",endedAt:older?"2026-01-02T00:00:00Z":null},
      ...(!older ? Array.from({length:25},(_,index)=>({id:String(index+20),vehicleName:"Fixture Fleet Van "+index,
        startedAt:"2025-12-01T00:00:00Z",endedAt:"2025-12-02T00:00:00Z"})) : [])],
      nextCursor:older?null:"opaque-fixture-cursor"});
  });
  // AUTODEV-02: an inactive driver appears only when the reactivation check asks for it, so other captures are unchanged.
  app.get("/api/fleet/drivers",(_req,res)=>res.json([{id:"1",fullName:"Fixture Driver",isActive:true,currentVehicles:[{vehicleId:"1",vehicleName:"Courier Van"}]},
    ...(globalThis.formerDriverFixture?[{id:"3",fullName:"Former Driver",isActive:false}]:[])]));
  app.patch("/api/fleet/drivers/3/reactivate",(_req,res)=>res.json({id:"3",fullName:"Former Driver",isActive:true}));
  app.post("/api/fleet/groups",(req,res)=>res.status(201).json({id:"2",name:req.body.name}));
  app.post("/api/fleet/drivers",(req,res)=>res.status(201).json({id:"2",...req.body,isActive:true}));
  app.get("/api/users",(_req,res)=>res.json([
    {id:profiles.tenant.id,fullName:"Fixture Customer",email:"customer@example.test",role:"tenant_admin",isActive:true},
    {id:"4",fullName:"Fixture Viewer",email:"viewer@example.test",role:"viewer",isActive:false},
  ]));
  let batchCreateAttempts=0;
  app.post("/api/users",async(req,res)=>{
    const {fullName,email,role}=req.body;
    if(email==="batch-c@example.test"){
      batchCreateAttempts++;
      await new Promise(resolve=>setTimeout(resolve,250));
      return res.status(409).json({message:"Fixture rejected the submission."});
    }
    if(email==="taken@example.test")return res.status(409).json({message:"Email already exists."});
    res.status(201).json({id:"3",fullName,email,role,isActive:true});
  });
  let customerBillingMode="empty";
  app.get(["/api/billing/subscriptions","/api/billing/invoices","/api/billing/tracking-subscriptions"],(req,res)=>{
    if(customerBillingMode==="error")return res.status(503).json({message:"Customer billing fixture unavailable."});
    const data=customerBillingMode!=="active"?[]:req.path.endsWith("/tracking-subscriptions")
      ? [{id:"4",vehicle_name:"Courier Van",device_name:"Courier GPS",status:"active",starts_on:"2026-11-01",ends_on:null}]
      : req.path.endsWith("/subscriptions")
      ? [{id:"1",plan_name:"Fixture Active Plan",effective_status:"active",status:"active",next_bill_on:"2026-12-01",
        effective_base:"10.00",currency:"USD",entitlements:{},included_devices:1,user_limit:4}]
      : [{id:"1",invoice_number:"FIXTURE-001",issued_on:"2026-01-01",status:"issued",total:"100.00",currency:"USD"}];
    res.json({data,limit:25,offset:0,hasMore:false});
  });
  app.get("/api/reports/vehicles",(_req,res)=>res.json({vehicles:process.env.STEP435_MAP_VISUAL?[
    {id:"1",name:"Courier Van",registration:"FIX-101",historyAvailable:true},
    {id:"2",name:"Support Truck",registration:"FIX-202",historyAvailable:false},
  ]:[]}));
  let customerReportMode="empty";
  let mapFixtureTripMode="normal";
  const reportRequests=[];
  app.get("/api/reports/drivers",(_req,res)=>res.json({type:"drivers",limit:25,totalRows:1,vehicles:[],
    coverage:{verifiedTrips:2,unattributedTrips:1,verifiedStops:1,unattributedStops:0,omitted:0,overspeedIncidents:3,unattributedOverspeed:1},
    rows:[{id:"1",name:"Historical Driver",trips:1,duration:60,distance:4.5,distanceTrips:1,idle:15,idleObservedSeconds:30,
      overspeedIncidents:2,overspeedPer100Km:44.44}]}));
  let utilizationMode="withheld";
  const utilizationRequests=[];
  if(process.env.SNA_UTILIZATION) app.get("/api/reports/utilization",(req,res)=>{
    utilizationRequests.push(req.query);
    const observed=utilizationMode==="observed";
    // Withheld: 2 of 3 eligible days observed (66.6%). Observed: 5 of 6 observed (83.3%), 2 of 5 utilized (40%).
    const reason=observed?"unverified_cadence":"observation_gap";
    const fleet=observed
      ? {eligible:6,observed:5,utilized:2,nonUtilized:3,insufficient:1,coveragePercent:500/6,utilizationPercent:40,status:"observed"}
      : {eligible:3,observed:2,utilized:1,nonUtilized:1,insufficient:1,coveragePercent:200/3,utilizationPercent:null,status:"insufficient_coverage"};
    Object.assign(fleet,{insufficientWithMovement:1,reasons:{[reason]:1}});
    res.json({type:"utilization",range:{from:req.query.from,to:req.query.to},thresholdPercent:80,
      scope:{vehicles:1,selected:Boolean(req.query.vehicleId)},fleet,omitted:0,
      vehicles:[{vehicleId:"1",vehicle:"Courier Van",registration:"FIX-101",...fleet}],
      rows:[
        {vehicleId:"1",vehicle:"Courier Van",day:"2026-01-01",eligibleSeconds:86400,inProgress:false,partialEligibility:false,status:"utilized",reason:null,verifiedMovement:true},
        {vehicleId:"1",vehicle:"Courier Van",day:"2026-01-02",eligibleSeconds:86400,inProgress:false,partialEligibility:false,status:"not_utilized",reason:null,verifiedMovement:false},
        {vehicleId:"1",vehicle:"Courier Van",day:"2026-01-03",eligibleSeconds:43200,inProgress:false,partialEligibility:true,status:"insufficient",reason,verifiedMovement:true},
      ]});
  });
  app.get("/api/reports/:type",(req,res)=>{
    reportRequests.push({type:req.params.type,query:req.query});
    if(customerReportMode==="error")return res.status(502).json({message:"Historical telemetry is temporarily unavailable."});
    const rows=["active","paged"].includes(customerReportMode)?[{
      vehicle:process.env.STEP435_MAP_VISUAL?"Courier Van":"Fixture Report Vehicle",vehicleId:"1",registration:"FIX-101",
      historyAvailable:true,id:"fixture-trip",day:"2026-01-01",start:"2026-01-01T10:00:00Z",end:"2026-01-01T10:11:00Z",
      startLocation:[24.86,67.0],endLocation:[24.865,67.01],trips:1,distance:.9,duration:660,
      averageSpeed:4.9,maxSpeed:42,gaps:1,
    }]:[];
    const paged=customerReportMode==="paged";
    const pageRows=paged&&req.query.page!=="2"
      ? Array.from({length:25},(_,index)=>({...rows[0],id:"paged-fixture-"+index})) : rows;
    res.json({rows:pageRows,totalRows:paged?26:rows.length,limit:25,totals:{trips:rows.length,distance:.9,moving:660,stopped:0,
      averageDistance:.9,averageDuration:660,maxSpeed:42,activeVehicles:1,idle:null,partialDistance:true},trend:[],
      vehicles:process.env.STEP435_MAP_VISUAL?(customerReportMode==="no-history"
        ? [{id:"2",name:"Support Truck",registration:"FIX-202",historyAvailable:false}]
        : [
        {id:"1",name:"Courier Van",registration:"FIX-101",historyAvailable:true},
        {id:"2",name:"Support Truck",registration:"FIX-202",historyAvailable:false},
      ]):[{id:"1",historyAvailable:true}],type:req.params.type,omitted:0,zeroDurationIntervals:0});
  });
  app.get("/api/reports/trips/fixture-trip",(_req,res)=>{
    const single=[
      {latitude:24.86,longitude:67,time:"2026-01-01T10:00:00.000Z",speed:4.2,segment:0},
    ];
    const normal=[
      {latitude:24.86,longitude:67,time:"2026-01-01T10:00:00.000Z",speed:4.2,segment:0},
      {latitude:24.861,longitude:67.002,time:"2026-01-01T10:01:00.000Z",speed:5.1,course:45,segment:0},
      {latitude:24.864,longitude:67.007,time:"2026-01-01T10:10:00.000Z",speed:3.8,segment:1},
      {latitude:24.865,longitude:67.01,time:"2026-01-01T10:11:00.000Z",speed:4.9,segment:1},
    ];
    const sameEndpoints=[
      normal[0],normal[1],normal[2],
      {latitude:24.86,longitude:67,time:"2026-01-01T10:11:00.000Z",speed:4.9,segment:1},
    ];
    const closeSamples=[
      normal[0],
      {...normal[0],time:"2026-01-01T10:00:02.000Z"},
      {...normal[1],time:"2026-01-01T10:00:05.000Z"},
      {...normal[2],time:"2026-01-01T10:00:20.000Z"},
      {...normal[3],time:"2026-01-01T10:00:25.000Z"},
    ];
    const points=mapFixtureTripMode==="single"?single:mapFixtureTripMode==="same-endpoints"?sameEndpoints:
      mapFixtureTripMode==="close-samples"?closeSamples:normal;
    res.json({
      trip:{id:"fixture-trip",vehicleId:"1",vehicle:"Courier Van",gaps:points.length>1?1:0,distance:.9,duration:660,maxSpeed:42},
      route:{sampled:false,pointCount:points.length,points},
    });
  });
  if (process.env.WC15_SWEEP || process.env.WC15_CONSISTENCY) {
    // WC-15 consistency: Platform Billing list fixtures in the real response shape ({data, pagination}), so the
    // sweep reviews the real forms and lists. Other scenarios keep the catch-all.
    const page=data=>({data,pagination:{limit:25,offset:0,hasMore:false}});
    app.get("/api/platform/billing/plans",(_req,res)=>res.json(page([
      {id:"1",code:"FLEET-STD",name:"Fleet Standard",audience:"business",archived_at:null},
      {id:"2",code:"PERSONAL",name:"Personal Tracking",audience:"personal",archived_at:null}])));
    app.get("/api/platform/billing/subscriptions",(_req,res)=>res.json(page([
      {id:"5",tenant_id:"3",tenant_name:"Fixture Logistics",plan_name:"Fleet Standard",effective_status:"active",next_bill_on:"2027-01-01"}])));
    app.get("/api/platform/billing/invoices",(_req,res)=>res.json(page([
      {id:"1",invoice_number:"FIXTURE-001",tenant_name:"Fixture Logistics",status:"issued",total:"100.00",currency:"USD"},
      {id:"2",invoice_number:null,tenant_name:"Fixture Personal",status:"draft",total:"12.00",currency:"PKR"}])));
    app.get("/api/platform/billing/licenses",(_req,res)=>res.json(page([
      {id:"1",reference:"ENT-2026-01",tenant_id:"3",tenant_name:"Fixture Logistics",deployment:"cloud",starts_on:"2026-01-01",ends_on:null,
        archived:false,device_limit:50,user_limit:10,notes:"Annual enterprise agreement"}])));
  }
  app.use("/api",(_req,res)=>res.json([]));
  if (process.env.STEP435_FIXTURE_DIST) {
    app.use("/__design-system", express.static(process.env.STEP435_FIXTURE_DIST));
  }
  app.use(express.static(dist));
  app.get(/.*/,(_req,res)=>res.sendFile(path.join(dist,"index.html")));
  const server=await new Promise(resolve=>{const s=app.listen(0,"127.0.0.1",()=>resolve(s));});
  const origin=`http://127.0.0.1:${server.address().port}`;
  const chrome=spawn(process.env.STEP42_CHROME||"C:/Program Files/Google/Chrome/Application/chrome.exe",[
    "--headless","--no-sandbox","--disable-gpu","--remote-debugging-port=0",
    "--user-data-dir="+fs.mkdtempSync(path.join(os.tmpdir(),"sna-step42-auth-browser-")),
    "--no-proxy-server","--host-resolver-rules=MAP fleet.example.test 127.0.0.1","about:blank",
  ],{stdio:["ignore","ignore","pipe"],windowsHide:true});
  let ws;
  try {
    const port=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error("Chrome startup timed out")),8000);
      chrome.stderr.on("data",buffer=>{
        const match=buffer.toString().match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/);
        if(match){clearTimeout(timer);resolve(match[1]);}
      });
      chrome.on("error",reject);
    });
    const [page]=await (await fetch("http://127.0.0.1:"+port+"/json/list")).json();
    ws=new WebSocket(page.webSocketDebuggerUrl);
    await new Promise(resolve=>ws.addEventListener("open",resolve,{once:true}));
    let seq=0;
    const pending=new Map();
    const chartWarnings=[];
    const fileChoosers=[];
    const browserErrors=[];
    // WC-15 sweep only: console errors and uncaught exceptions, recorded per capture (no assertion uses this list).
    const consoleErrors=[];
    ws.addEventListener("message",event=>{
      const message=JSON.parse(event.data);
      if(message.method==="Page.fileChooserOpened") fileChoosers.push(message.params);
      if(message.method==="Network.loadingFailed" && !message.params.canceled) {
        browserErrors.push(message.params.type + ": " + message.params.errorText);
      }
      if(message.method==="Runtime.exceptionThrown")consoleErrors.push("exception: "+(message.params.exceptionDetails.exception?.description||message.params.exceptionDetails.text).slice(0,300));
      if(message.method==="Runtime.consoleAPICalled" && ["warning","error"].includes(message.params.type)){
        const messageText=message.params.args.map(arg=>arg.value??arg.description).join(" ");
        if(message.params.type==="error")consoleErrors.push("console: "+messageText.slice(0,300));
        if(/recharts|width.*height.*greater than 0/i.test(messageText)) chartWarnings.push(messageText);
      }
      pending.get(message.id)?.(message);
      pending.delete(message.id);
    });
    const cdp=(method,params={})=>new Promise((resolve,reject)=>{
      const id=++seq;
      const timer=setTimeout(()=>reject(Error(method+" timed out; browser errors: "+browserErrors.slice(-5).join(", "))),8000);
      pending.set(id,message=>{clearTimeout(timer);message.error?reject(Error(method)):resolve(message.result);});
      ws.send(JSON.stringify({id,method,params}));
    });
    const ev=async expression=>(await cdp("Runtime.evaluate",{expression,returnByValue:true})).result?.value;
    const clickPoint=async point=>{
      for(const type of ["mousePressed","mouseReleased"]) await cdp("Input.dispatchMouseEvent",{type,...point,button:"left",clickCount:1});
    };
    const dragPoint=async(start,end)=>{
      await cdp("Input.dispatchMouseEvent",{type:"mouseMoved",...start});
      await cdp("Input.dispatchMouseEvent",{type:"mousePressed",...start,button:"left",clickCount:1});
      await cdp("Input.dispatchMouseEvent",{type:"mouseMoved",...end,button:"left",buttons:1});
      await cdp("Input.dispatchMouseEvent",{type:"mouseReleased",...end,button:"left",clickCount:1});
    };
    await cdp("Runtime.enable");
    await cdp("Network.enable");
    const wait=async (label,expression)=>{
      for(let i=0;i<100;i++){if(await ev(expression))return;await new Promise(r=>setTimeout(r,75));}
      const state=await ev(`({title:document.title,path:location.pathname,body:document.body.innerText.slice(0,180),
        status:[...document.querySelectorAll('main [role=status],main [role=alert]')].map(item=>item.innerText),
        reportTail:document.querySelector('main')?.innerText.slice(-240),
        geofenceItems:document.querySelectorAll('.geofence-list-item').length})`);
      throw Error(label+" timed out: "+JSON.stringify({...state,browserErrors:browserErrors.slice(-5)}));
    };
    const go=route=>cdp("Page.navigate",{url:(route.startsWith("http")?"":origin)+route});
    const keyPress=async(key,windowsVirtualKeyCode,modifiers=0)=>{
      for(const type of ["rawKeyDown","keyUp"]) await cdp("Input.dispatchKeyEvent",{type,key,code:key,windowsVirtualKeyCode,modifiers});
    };
    const at=route=>"location.pathname==="+JSON.stringify(route);
    const seed=async(type,credential=valid(),login)=>{
      await ev(`sessionStorage.setItem(${JSON.stringify(storageKey)},${JSON.stringify(JSON.stringify({type,token:credential,login}))})`);
    };
    const loginPage=async()=>wait("login page","!!document.querySelector('#email')");
    const accountMenu=`document.querySelector('summary[aria-label="Account menu"]')`;
    const clickLogout=async()=>{
      await wait("authenticated shell","!!"+accountMenu);
      await ev(accountMenu+".click()");
      await ev(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Sign Out').click()`);
    };
    const signedOut=async destination=>{
      await wait("login destination "+destination,at(destination)+` && sessionStorage.getItem('${storageKey}')===null`);
      await loginPage();
    };
    // WC-15 Phase 1: before-state capture of every role and screen in Light and Dark at desktop and mobile widths.
    // Capture only, against the synthetic fixtures of this suite; it makes no design assertions and returns before the
    // regression scenarios. Each capture records objective facts that map to the WC-15 audit findings.
    if (process.env.WC15_SWEEP || process.env.WC15_CONSISTENCY) {
      const out=process.env.WC15_SWEEP||process.env.WC15_CONSISTENCY;
      fs.mkdirSync(out,{recursive:true});
      const index=[];
      const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
      const ready=`(()=>{const m=document.querySelector('main')||document.body;const text=(m.innerText||'').trim();
        return text.length>30&&!/^(Loading|Checking)/i.test(text)&&!m.querySelector('[aria-busy="true"]');})()`;
      const facts=`(()=>{
        const main=document.querySelector('main')||document.body;
        const visible=el=>{const r=el.getBoundingClientRect();const s=getComputedStyle(el);return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none';};
        const text=document.body.innerText;
        const count=needle=>text.split(needle).length-1;
        const primaries=[...main.querySelectorAll('.ds-button[data-variant="primary"],button.bg-action,a.bg-action')].filter(visible).map(b=>b.textContent.trim()).slice(0,8);
        const controls=[...document.querySelectorAll('button,input:not([type=hidden]),select,textarea,a[href]')].filter(visible);
        const unnamed=controls.filter(el=>{
          if(el.getAttribute('aria-label')||el.getAttribute('aria-labelledby')||el.getAttribute('title'))return false;
          if(el.labels&&el.labels.length)return false;
          if(['INPUT','SELECT','TEXTAREA'].includes(el.tagName))return !el.closest('label');
          return !(el.textContent||'').trim()&&!el.querySelector('img[alt]:not([alt=""])');
        }).length;
        let small=0;
        for(const el of main.querySelectorAll('p,span,small,dd,dt,td,th,li,label')){
          if(!visible(el)||!(el.childNodes[0]&&el.childNodes[0].nodeType===3&&el.textContent.trim()))continue;
          if(parseFloat(getComputedStyle(el).fontSize)<12)small++;
        }
        // WC-15 rectification: objective quality checks. Each list holds a few examples for the defect register.
        const describe=el=>(el.tagName.toLowerCase()+(el.id?'#'+el.id:'')+(typeof el.className==='string'&&el.className.trim()?'.'+el.className.trim().split(/\\s+/).slice(0,2).join('.'):'')+' "'+(el.innerText||el.value||'').trim().slice(0,40)+'"');
        const rgb=value=>{const m=String(value).match(/rgba?\\(([^)]+)\\)/);if(!m)return null;const p=m[1].split(/[ ,/]+/).filter(Boolean).map(Number);return {r:p[0],g:p[1],b:p[2],a:p.length>3?p[3]:1};};
        const lum=c=>{const t=[c.r,c.g,c.b].map(v=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4);});return 0.2126*t[0]+0.7152*t[1]+0.0722*t[2];};
        const background=el=>{for(let node=el;node&&node.nodeType===1;node=node.parentElement){const st=getComputedStyle(node);
          if(st.backgroundImage&&st.backgroundImage!=='none'){if(!st.backgroundImage.startsWith('linear-gradient'))return null;const g=rgb(st.backgroundImage);if(g&&g.a>=0.9)return g;}
          const c=rgb(st.backgroundColor);if(c&&c.a>=0.9)return c;}return rgb(getComputedStyle(document.body).backgroundColor);};
        const lowContrast=[];
        for(const el of main.querySelectorAll('p,span,small,dd,dt,td,th,li,label,a,button,h1,h2,h3,h4,strong,div')){
          if(lowContrast.length>=6)break;
          if(!visible(el)||![...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()))continue;
          const st=getComputedStyle(el);const fg=rgb(st.color);const bg=background(el);if(!fg||!bg||parseFloat(st.opacity)<1)continue;
          const size=parseFloat(st.fontSize);const large=size>=24||(size>=18.66&&Number(st.fontWeight)>=700);
          const ratio=(Math.max(lum(fg),lum(bg))+0.05)/(Math.min(lum(fg),lum(bg))+0.05);
          if(el.closest('[disabled],[aria-disabled="true"]'))continue;
          if(ratio<(large?3:4.5))lowContrast.push(describe(el)+' '+ratio.toFixed(2));
        }
        const clipped=[...main.querySelectorAll('*')].filter(el=>{if(!visible(el)||el.children.length>3||el.closest('.sr-only,.leaflet-container,thead,caption'))return false;const st=getComputedStyle(el);
          return el.scrollWidth>el.clientWidth+2&&['hidden','clip'].includes(st.overflowX)&&st.textOverflow!=='ellipsis'&&(el.innerText||'').trim().length>0;}).slice(0,5).map(describe);
        const offscreen=[...main.querySelectorAll('button,a,input,select,textarea,h1,h2,h3,p,td,th,img')].filter(el=>{if(!visible(el))return false;
          const r=el.getBoundingClientRect();if(r.right<=innerWidth+1)return false;
          for(let node=el.parentElement;node&&node!==main;node=node.parentElement){const ox=getComputedStyle(node).overflowX;if(ox==='auto'||ox==='scroll'||ox==='hidden')return false;}
          return true;}).slice(0,5).map(describe);
        const smallTargets=innerWidth<768?[...main.querySelectorAll('button,a[href],input:not([type=hidden]):not([type=checkbox]):not([type=radio]),select')].filter(el=>{
          if(!visible(el)||el.closest('.leaflet-control-attribution,.sr-only'))return false;const r=el.getBoundingClientRect();
          const inline=el.tagName==='A'&&getComputedStyle(el).display==='inline'&&el.closest('p,li,td,dd');
          return !inline&&(r.height<24||r.width<24);}).slice(0,5).map(describe):[];
        const leaks=((main.innerText||'').match(/\\bNaN\\b|\\bundefined\\b|\\[object Object\\]|\\bnull\\b|Invalid Date/g)||[]).slice(0,5);
        // WC-15 consistency: shared form alignment. Text inputs and selects side by side in the same form or panel must
        // share their top edge, their height and their label's top edge; all field labels on a page share one style.
        const fieldControls=[...main.querySelectorAll('input,select')].filter(el=>visible(el)&&
          !['checkbox','radio','hidden','file','range','color'].includes(el.type)&&!el.closest('.sr-only,.leaflet-container,.ds-calendar')&&
          // Documented exception: the theme selector is a button-styled header control, not a form field.
          !el.classList.contains('ds-button'));
        const scopeOf=el=>el.closest('form,fieldset,[role=search],.ds-filter-bar,section,article,dialog')||main;
        const labelOf=el=>(el.labels&&el.labels[0])||el.closest('label');
        const misaligned=[];
        for(let i=0;i<fieldControls.length&&misaligned.length<6;i++)for(let j=i+1;j<fieldControls.length&&misaligned.length<6;j++){
          const a=fieldControls[i],b=fieldControls[j];if(scopeOf(a)!==scopeOf(b))continue;
          const ra=a.getBoundingClientRect(),rb=b.getBoundingClientRect();
          const sideBySide=ra.right<=rb.left+1||rb.right<=ra.left+1;const overlap=Math.min(ra.bottom,rb.bottom)-Math.max(ra.top,rb.top);
          if(!sideBySide||overlap<=0)continue;
          const la=labelOf(a),lb=labelOf(b);
          const dl=la&&lb&&la!==lb&&visible(la)&&visible(lb)&&!la.classList.contains('sr-only')&&!lb.classList.contains('sr-only')
            ?Math.abs(la.getBoundingClientRect().top-lb.getBoundingClientRect().top):0;
          if(Math.abs(ra.top-rb.top)>1.5||Math.abs(ra.height-rb.height)>1.5||dl>1.5)
            misaligned.push(describe(a)+' / '+describe(b)+' dy='+Math.round(ra.top-rb.top)+' dh='+Math.round(ra.height-rb.height)+' dl='+Math.round(dl));
        }
        const labelStyles=[...new Set(fieldControls.map(labelOf).filter(l=>l&&visible(l)&&!l.classList.contains('sr-only'))
          .map(l=>{const st=getComputedStyle(l);return st.fontSize+'/'+st.fontWeight;}))];
        const controlHeights=[...new Set(fieldControls.filter(el=>!el.multiple).map(el=>Math.round(el.getBoundingClientRect().height)))];
        // WC-15 consistency: every Refresh action records its pattern signature and whether it sits in a header action group.
        const refresh=[...document.querySelectorAll('button')].filter(b=>visible(b)&&
          /^(refresh|reload)/i.test((b.textContent||b.getAttribute('aria-label')||b.title||'').trim())).map(b=>{
          const r=b.getBoundingClientRect();const st=getComputedStyle(b);const svg=b.querySelector('svg');const label=b.querySelector('.ds-refresh-label');
          return {name:(b.textContent||b.getAttribute('aria-label')||'').trim().slice(0,40),
            sig:[b.classList.contains('ds-refresh')?'shared':'custom',b.dataset.variant||'-',Math.round(r.height),
              svg?Math.round(svg.getBoundingClientRect().width):0,label&&visible(label)?'label':'icon',Math.round(r.width),
              st.backgroundColor,st.color,st.borderTopColor,st.fontWeight].join('|'),
            placed:!!b.closest('.ds-page-actions,.ds-panel-actions,.ds-toolbar')};});
        const audit={leaks,lowContrast,clipped,offscreen,smallTargets,misaligned,labelStyles,controlHeights,refresh,
          nativeFile:[...main.querySelectorAll('input[type=file]')].filter(el=>visible(el)&&!el.closest('.ds-file-zone')&&!el.classList.contains('sr-only')).length,
          nativeDate:[...main.querySelectorAll('input[type=date]')].filter(el=>visible(el)&&!el.closest('.ds-date-field')).length,
          brokenImages:[...main.querySelectorAll('img')].filter(img=>visible(img)&&img.complete&&img.naturalWidth===0).map(img=>img.getAttribute('src')).slice(0,3),
          h1Count:[...main.querySelectorAll('h1')].filter(visible).length};
        return {path:location.pathname+location.search,h1:[...document.querySelectorAll('h1')].map(h=>h.textContent.trim()).slice(0,3),
          theme:document.documentElement.dataset.theme,overflowX:document.documentElement.scrollWidth>innerWidth+1,
          primaries,refreshPrimary:primaries.some(label=>/refresh/i.test(label)),
          gmt5:count('GMT+5'),pkt:count('PKT'),unavailable:count('Unavailable'),unknown:count('Unknown'),
          alerts:[...main.querySelectorAll('[role=alert]')].filter(visible).map(a=>a.innerText.trim().slice(0,120)).slice(0,3),
          unnamedControls:unnamed,smallText:small,images:[...main.querySelectorAll('img')].filter(visible).length,
          audit,
          links:[...main.querySelectorAll('a[href]')].filter(visible).map(a=>[a.textContent.trim().slice(0,60),a.getAttribute('href')]).slice(0,60),
          entities:['Courier Van','SNA-101','Fixture Logistics','Directory fixture','Reseller customer fixture','Fixture Reseller'].map(name=>{
            const all=(main.innerText||'').split(name).length-1;
            const linked=[...main.querySelectorAll('a[href]')].reduce((n,a)=>n+(a.textContent.split(name).length-1),0);
            return [name,all,linked];}).filter(([,all])=>all>0)};})()`;
      const capture=async(role,route,theme,width,height)=>{
        const name=[role,route.replace(/^\/+/,"").replace(/[^a-z0-9]+/gi,"-")||"root",theme,width].join("-").replace(/-+/g,"-");
        const entry={role,route,theme,width,file:name+".png"};
        const errorsBefore=browserErrors.length;
        const consoleBefore=consoleErrors.length;
        try{
          await cdp("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<768});
          await ev(`localStorage.setItem('sna-fleet.theme',${JSON.stringify(theme)});true`);
          await go(route);
          try{await wait("sweep ready "+name,ready);entry.ready=true;}catch{entry.ready=false;}
          await pause(900);
          Object.assign(entry,await ev(facts));
          const metrics=await cdp("Page.getLayoutMetrics");
          const contentHeight=Math.ceil((metrics.cssContentSize||metrics.contentSize).height);
          const {data}=await cdp("Page.captureScreenshot",{format:"png",captureBeyondViewport:true,
            clip:{x:0,y:0,width,height:Math.min(Math.max(contentHeight,height),5200),scale:1}});
          fs.writeFileSync(path.join(out,entry.file),Buffer.from(data,"base64"));
          // WC-15 rectification: where a page has a date field, also capture its calendar open (viewport only).
          if(await ev("!!document.querySelector('main .ds-date-trigger:not(:disabled)')")){
            await ev("document.querySelector('main .ds-date-trigger:not(:disabled)').scrollIntoView({block:'center'});document.querySelector('main .ds-date-trigger:not(:disabled)').click()");
            await pause(400);
            entry.calendar=await ev("(()=>{const c=document.querySelector('.ds-calendar');if(!c)return null;const r=c.getBoundingClientRect();return {open:true,within:r.left>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1,focus:document.activeElement?.classList.contains('ds-calendar-day')};})()");
            const shot=await cdp("Page.captureScreenshot",{format:"png"});
            fs.writeFileSync(path.join(out,name+"-calendar.png"),Buffer.from(shot.data,"base64"));
            await keyPress("Escape",27);
          }
        }catch(error){entry.error=String(error.message||error).slice(0,300);}
        entry.browserErrors=browserErrors.slice(errorsBefore).slice(0,3);
        entry.consoleErrors=consoleErrors.slice(consoleBefore).slice(0,3);
        index.push(entry);
        fs.writeFileSync(path.join(out,"index.json"),JSON.stringify(index,null,1));
      };
      const sweep=async(role,routes,{tablet=[]}={})=>{
        // WC15_LINKS: one Light desktop pass for the entity-navigation inventory (links and entity mentions per screen).
        const variants=process.env.WC15_LINKS?[["light",1440,900]]:process.env.WC15_CONSISTENCY?[["light",1440,900],["dark",820,1180],["light",390,844]]
          :[["light",1440,900],["dark",1440,900],["light",390,844],["dark",390,844]];
        // WC15_ONLY: comma-separated role:route pairs, to re-capture only the representative screens.
        const only=process.env.WC15_ONLY?process.env.WC15_ONLY.split(","):null;
        for(const route of routes){
          if(only&&!only.includes(role+":"+route))continue;
          for(const [theme,width,height] of variants) await capture(role,route,theme,width,height);
          if(tablet.includes(route)&&!process.env.WC15_LINKS&&!process.env.WC15_CONSISTENCY) await capture(role,route,"light",820,1180);
        }
      };
      // Sign-in and activation pages, signed out.
      await go("/login"); await loginPage();
      await ev(`sessionStorage.removeItem('${storageKey}');true`);
      await sweep("signed-out",["/login","/platform/login","/reseller/login","/r/tracknova/login","/r/tracknova/reseller/login","/accept-invitation"]);
      // Platform Administrator.
      await go("/login"); await seed("platform");
      await sweep("platform",["/platform/dashboard","/platform/customers","/platform/customers/9","/platform/resellers","/platform/resellers/8",
        "/platform/resellers/8?section=inventory","/platform/vehicles","/platform/vehicles/1/actions","/platform/devices","/platform/devices?deviceId=10",
        "/platform/connectivity","/platform/operations","/platform/imports","/platform/health","/platform/email","/platform/audit",
        "/platform/alerts","/platform/billing","/platform/billing?tab=plans","/platform/billing?tab=subscriptions","/platform/billing?tab=tracking","/platform/billing?tab=invoices","/platform/billing?tab=licenses","/platform/tenants/new","/platform/not-a-page"],{tablet:["/platform/dashboard","/platform/resellers"]});
      // Reseller Administrator.
      await go("/login"); await seed("reseller");
      await sweep("reseller",["/reseller/dashboard","/reseller/customers","/reseller/customers/8","/reseller/customers/new","/reseller/vehicles",
        "/reseller/inventory","/reseller/sims","/reseller/imports","/reseller/settings","/reseller/customers/8/alerts"],{tablet:["/reseller/dashboard"]});
      // Business Tenant Administrator, Manager and Viewer, and the Personal customer.
      const tenantRoutes={
        "business-admin":["/dashboard","/tracking","/vehicles","/vehicles?vehicle=1","/vehicles?archive=1","/reports","/reports/fuel","/fleet","/devices",
          "/alerts","/notifications","/account","/billing","/users","/no-such-page"],
        "business-manager":["/dashboard","/tracking","/vehicles","/vehicles?vehicle=1","/reports","/fleet","/devices","/alerts","/notifications","/account","/billing","/users"],
        "business-viewer":["/dashboard","/tracking","/vehicles","/vehicles?vehicle=1","/reports","/fleet","/devices","/alerts","/notifications","/account","/billing","/users"],
        personal:["/dashboard","/tracking","/vehicles","/vehicles?vehicle=1","/reports","/devices","/alerts","/notifications","/account","/billing"],
      };
      const tenantProfile={"business-admin":["business","tenant_admin"],"business-manager":["business","manager"],"business-viewer":["business","viewer"],personal:["personal","tenant_admin"]};
      for(const [role,routes] of Object.entries(tenantRoutes)){
        const [customerType,tenantRole]=tenantProfile[role];
        profiles.tenant={...profiles.tenant,customerType,role:tenantRole,resellerSlug:null};
        await go("/login"); await seed("tenant");
        await sweep(role,routes,{tablet:["/dashboard","/tracking"]});
      }
      if (process.env.WC15_CONSISTENCY) {
        // Exceptions documented in WC_15_RECTIFICATION_REGISTER.md: page-crash recovery ("Reload Page") and the per-device
        // provider operation "Refresh Provisioning Status" are not data-refresh actions.
        const exception=name=>/^Reload Page|^Refresh Provisioning Status/.test(name);
        const problems=[];const signatures=new Map();
        for(const entry of index){
          const where=entry.role+":"+entry.route+":"+entry.theme+":"+entry.width;
          if(entry.error||!entry.audit){problems.push(where+" capture failed "+(entry.error||""));continue;}
          const a=entry.audit;
          for(const pair of a.misaligned)problems.push(where+" misaligned "+pair);
          if(a.labelStyles.length>1)problems.push(where+" label styles "+a.labelStyles.join(", "));
          for(const item of a.refresh.filter(item=>!exception(item.name))){
            if(!item.placed)problems.push(where+" refresh outside a header action group: "+item.name);
            // One signature per workspace, theme and width: the Platform workspace has its own typeface ("Inter Platform"),
            // so the same Refresh is a few pixels wider there; reseller branding may change colours.
            const workspace=entry.role==="platform"?"platform":entry.role==="reseller"?"reseller":"customer";
            const key=workspace+":"+entry.theme+":"+entry.width;
            if(!signatures.has(key))signatures.set(key,new Map());
            const set=signatures.get(key);if(!set.has(item.sig))set.set(item.sig,[]);set.get(item.sig).push(entry.route+" "+item.name);
          }
        }
        for(const [key,set] of signatures)if(set.size>1)problems.push(key+" refresh variants: "+JSON.stringify([...set].map(([sig,where])=>[sig,where.slice(0,3)])));
        fs.writeFileSync(path.join(out,"consistency-report.json"),JSON.stringify({captures:index.length,problems},null,1));
        assert.deepEqual(problems,[],"WC-15 shared form and Refresh consistency");
      }
      return;
    }
    if (process.env.SNA_FUEL) {
      profiles.tenant={...profiles.tenant,customerType:"business",role:"tenant_admin",resellerSlug:null};
      await go("/login"); await loginPage(); await seed("tenant");
      await go("/reports");
      await wait("fuel navigation", "Boolean(document.querySelector('main a[href=\"/reports/fuel\"]'))");
      await ev("document.querySelector('main a[href=\"/reports/fuel\"]').click()");
      const button=text=>"[...document.querySelectorAll('main button')].find(b=>b.textContent.trim()==="+JSON.stringify(text)+")";
      const has=text=>"document.body.innerText.includes("+JSON.stringify(text)+")";
      const form="document.querySelector('form[aria-label=\"Fuel purchase form\"]')";
      const fill=(label,value)=>ev("(()=>{const e=[..."+form+".querySelectorAll('label')].find(l=>l.textContent.startsWith("+JSON.stringify(label)+")).querySelector('input,select,textarea');Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set.call(e,"+JSON.stringify(value)+");e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));})()");
      await wait("vehicle data",has("Courier Van"));
      await ev(button("Record Fuel Purchase")+".click()");
      await fill("Purchase vehicle","1");
      await fill("Litres purchased","40");
      await fill("Purchase cost","10000");
      await ev(button("Save Purchase")+".click()");
      await wait("recorded purchase",has("40 L purchased")+" && "+has("Fuel purchase saved"));
      await ev(button("Correct")+".click()");
      await fill("Litres purchased","41");
      await ev(button("Save Purchase")+".click()");
      await wait("corrected purchase",has("41 L purchased"));
      // AUTODEV-02: per-vehicle purchase totals, labelled as purchases and never as consumption.
      await wait("purchases by vehicle","!!document.querySelector('[aria-label=\"Purchases by vehicle\"] table') && "+has("Purchased fuel is not a measure of fuel consumed."));
      assert.deepEqual(await ev("[...document.querySelectorAll('[aria-label=\"Purchases by vehicle\"] tbody th')].map(th=>th.textContent)"),["Courier Van","Pool Vehicle"]);
      await ev(button("History")+".click()");
      await wait("correction history",has("40.000 L"));
      for(const [theme,width,height] of [["light",1440,900],["dark",390,844],["light",768,1024]]) {
        await cdp("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:false});
        await ev("(()=>{const e=document.querySelector('select[aria-label=\"Color theme\"]');e.value="+JSON.stringify(theme)+";e.dispatchEvent(new Event('change',{bubbles:true}));})()");
        await wait("fuel "+theme,"document.documentElement.dataset.theme==="+JSON.stringify(theme)+" && document.documentElement.scrollWidth<="+width);
        const {data}=await cdp("Page.captureScreenshot",{format:"png"});
        fs.writeFileSync(path.join(process.env.SNA_FUEL,"fuel-"+theme+"-"+width+".png"),Buffer.from(data,"base64"));
      }
      profiles.tenant={...profiles.tenant,role:"viewer"};
      await seed("tenant");
      await go("/reports/fuel");
      await wait("viewer sees purchases without correction controls",has("Courier Van")+" && !"+has("Record Fuel Purchase")+" && !Boolean("+button("Correct")+")");
      // AUTODEV-03: at the 100-group cap the notice precedes the rows, says the summary is complete, and currencies stay apart.
      globalThis.fuelLimitedFixture=true;
      await go("/reports/fuel");
      const limited="document.querySelector('[aria-label=\"Purchases by vehicle\"]')";
      await wait("limited vehicle totals",limited+"?.querySelectorAll('tbody tr').length===100");
      assert.equal(await ev(limited+".querySelector('#fuel-by-vehicle-limit').textContent"),
        "Only the 100 vehicle and currency groups with the most litres purchased are listed. The Purchase Summary above includes every matching purchase. Select a vehicle or narrow the dates to review the rest.");
      assert.equal(await ev("Boolean("+limited+".querySelector('#fuel-by-vehicle-limit').compareDocumentPosition("+limited+".querySelector('table'))&Node.DOCUMENT_POSITION_FOLLOWING)"),true);
      assert.equal(await ev(limited+".querySelector('table').getAttribute('aria-describedby')"),"fuel-by-vehicle-limit");
      assert.deepEqual(await ev("[...document.querySelectorAll('[aria-label=\"Fuel purchase results\"] > p')].map(p=>p.textContent).filter(text=>text.includes(' L purchased'))"),
        ["60000.000 L purchased · PKR 600000.0000 · 140 records","40000.000 L purchased · USD 4000.0000 · 100 records"]);
      assert.deepEqual(await ev("[...new Set(["+"..."+limited+".querySelectorAll('tbody td:nth-child(4)')].map(td=>td.textContent.split(' ')[0]))]"),["PKR","USD"]);
      assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth"),true);
      globalThis.fuelLimitedFixture=false;
      return;
    }
    if (process.env.SNA_INCIDENTS) {
      const out=process.env.SNA_INCIDENTS;
      const has=text=>"document.body.innerText.includes("+JSON.stringify(text)+")";
      const button=text=>"[...document.querySelectorAll('main button')].find(b=>b.textContent.trim()==="+JSON.stringify(text)+")";
      const count=text=>ev("[...document.querySelectorAll('main button')].filter(b=>b.textContent.trim()==="+JSON.stringify(text)+").length");
      const theme=async(name,width,height)=>{
        await cdp("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:false});
        await ev("(()=>{const e=document.querySelector('select[aria-label=\"Color theme\"]');e.value="+JSON.stringify(name)+";e.dispatchEvent(new Event('change',{bubbles:true}));})()");
        await wait("theme "+name+" "+width,"document.documentElement.dataset.theme==="+JSON.stringify(name)+" && document.documentElement.scrollWidth<="+width);
      };
      const capture=async(name,target)=>{
        await ev(target+".scrollIntoView({block:'start',behavior:'instant'})");
        await ev("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))");
        const {data}=await cdp("Page.captureScreenshot",{format:"png"});
        fs.writeFileSync(path.join(out,name+".png"),Buffer.from(data,"base64"));
      };
      const openTab=async()=>{
        await go("/alerts");
        await wait("alert tabs","Boolean("+button("Incidents")+")");
        await ev(button("Incidents")+".click()");
        await wait("open incidents",has("Overspeed · Offline Fixture")+" && "+has("Current condition uncertain: No fresh GPS fix confirms this condition"));
      };
      profiles.tenant={...profiles.tenant,customerType:"business",role:"manager",resellerSlug:null};
      await go("/login"); await loginPage(); await seed("tenant");
      await cdp("Emulation.setDeviceMetricsOverride",{width:1440,height:900,deviceScaleFactor:1,mobile:false});
      await openTab();
      assert.deepEqual(await ev("[...document.querySelectorAll('[aria-label=\"Incidents\"] li')].map(li=>li.dataset.incidentCondition)"),["confirmed","uncertain"]);
      assert.equal(await count("Acknowledge"),2);
      await ev(button("Acknowledge")+".click()");
      await wait("acknowledged and still open",has("Incident acknowledged. It stays open until telemetry clears the condition.")+" && "+has("Confirmed active · acknowledged")+" && "+has("Acknowledged by Fixture Customer"));
      assert.equal(await count("Acknowledge"),1);
      await ev(button("Incident History")+".click()");
      await wait("incident history",has("Opened · Alert monitoring")+" && "+has("Acknowledged · Fixture Customer"));
      const panel="document.querySelector('[aria-label=\"Incidents\"]')";
      for(const [name,width,height] of [["light",1440,900],["dark",390,844],["light",768,1024]]){
        await theme(name,width,height);
        await capture("incidents-open-"+name+"-"+width,panel);
      }
      await ev("(()=>{const e=[...document.querySelectorAll('main label')].find(l=>l.textContent.startsWith('Incident State')).querySelector('select');e.value='resolved';e.dispatchEvent(new Event('change',{bubbles:true}));})()");
      await wait("resolved incidents",has("Resolved Incidents")+" && "+has("Cleared by later telemetry")+" && "+has("Offline · Offline Fixture"));
      assert.equal(incidentRequests.at(-1).state,"resolved");
      assert.equal(await count("Acknowledge"),0);
      await theme("dark",1440,900);
      await capture("incidents-resolved-dark-1440",panel);
      profiles.tenant={...profiles.tenant,role:"viewer"};
      await seed("tenant");
      await theme("light",1440,900);
      await openTab();
      assert.equal(await count("Acknowledge"),0,"viewers cannot acknowledge");
      // AUTODEV-02: each incident links to the vehicle route at the time it opened, for every role that can read incidents.
      const routeLinks=await ev("[...document.querySelectorAll('[aria-label=\"Incidents\"] a')].filter(a=>a.textContent==='View Route When Opened').map(a=>new URL(a.href))"+
        ".map(u=>[u.pathname,u.searchParams.get('vehicle'),u.searchParams.get('section'),u.searchParams.get('at')])");
      assert.equal(routeLinks.length,2,"one route link per incident");
      assert.ok(routeLinks.every(([path,vehicle,section,at])=>path==="/vehicles"&&vehicle&&section==="playback"&&Number.isFinite(Date.parse(at))),JSON.stringify(routeLinks));
      assert.equal(await count("Incident History"),2);
      profiles.tenant={...profiles.tenant,role:"manager"};
      customerVehicleMode="tracking";
      await seed("tenant");
      await go("/tracking");
      const roster="document.querySelector('.tracking-roster-scroll')";
      const chooseOrder=value=>ev(`(()=>{const form=document.querySelector(".tracking-roster-filters");form.open=true;
        const select=[...form.querySelectorAll("select")].find(el=>el.querySelector('option[value="alerts"]'));
        select.value='${value}'; select.dispatchEvent(new Event("change",{bubbles:true}));})()`);
      await wait("tracking vehicles ready",roster+"?.innerText.includes('Offline Fixture')");
      assert.equal(await ev("document.querySelector('.tracking-roster-filters option[value=\"alerts\"]').textContent"),"Needs attention first");
      await chooseOrder("alerts");
      await wait("confirmed incident ranks first",roster+"?.innerText.trim().startsWith('Offline Fixture') && "+
        has("Confirmed active incidents first by configured severity")+" && document.querySelector('.tracking-row-incident')?.textContent.trim()==='Critical incident: Overspeed'");
      assert.equal(await ev("document.querySelectorAll('.tracking-row-incident').length"),1,"uncertain incidents carry no confirmed badge");
      for(const [name,width,height] of [["light",1440,900],["dark",390,844]]){
        await theme(name,width,height);
        await capture("incidents-tracking-"+name+"-"+width,roster);
      }
      incidentAttentionMode="error";
      await chooseOrder("default");
      await chooseOrder("alerts");
      await wait("incident outage falls back to recorded alerts",has("Active incidents are unavailable. Ordered by today's recorded critical alerts, then warnings.")+
        " && !document.querySelector('.tracking-row-incident')");
      return;
    }
    if (process.env.SNA_UTILIZATION) {
      const out=process.env.SNA_UTILIZATION;
      const has=text=>"document.body.innerText.includes("+JSON.stringify(text)+")";
      const button=text=>"[...document.querySelectorAll('main button')].find(b=>b.textContent.trim()==="+JSON.stringify(text)+")";
      const shoot=async(name,themes)=>{
        for(const [theme,width,height] of themes) {
          await cdp("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:false});
          await ev("(()=>{const e=document.querySelector('select[aria-label=\"Color theme\"]');e.value="+JSON.stringify(theme)+";e.dispatchEvent(new Event('change',{bubbles:true}));})()");
          await wait(name+" "+theme+" "+width,"document.documentElement.dataset.theme==="+JSON.stringify(theme)+" && document.documentElement.scrollWidth<="+width);
          const {data}=await cdp("Page.captureScreenshot",{format:"png",captureBeyondViewport:true});
          fs.writeFileSync(path.join(out,name+"-"+theme+"-"+width+".png"),Buffer.from(data,"base64"));
        }
      };
      const layouts=[["light",1440,900],["dark",390,844],["light",768,1024]];
      profiles.tenant={...profiles.tenant,customerType:"business",role:"manager",resellerSlug:null};
      await go("/login"); await loginPage(); await seed("tenant");
      await go("/reports");
      await wait("report types","Boolean("+button("Utilization")+")");
      await ev(button("Utilization")+".click()");
      await wait("utilization filters","Boolean("+button("Apply Filters")+") && "+has("Apply filters to load utilization."));
      await ev(button("Apply Filters")+".click()");
      await wait("withheld utilization",has("Utilization withheld")+" && "+has("Observation coverage of 66.6% is below the 80% minimum."));
      const query=utilizationRequests.at(-1);
      assert.equal(query.timezone,"Asia/Karachi");
      assert.match(query.from,/T19:00:00\.000Z$/);
      assert.match(query.to,/T19:00:00\.000Z$/);
      assert.equal(query.category,undefined,"utilization never sends a trip category");
      assert.equal(await ev("Boolean("+button("Export CSV")+")"),false,"utilization has no export");
      assert.equal(await ev("[...document.querySelectorAll('[aria-label=\"Utilization by vehicle\"] td')].some(td=>td.textContent==='Withheld')"),true);
      await wait("gap evidence",has("Observation gaps · verified trip")+" && "+has("1 insufficiently observed day had verified movement but is not counted as utilized."));
      utilizationMode="observed";
      await wait("refresh ready","!"+button("Refresh")+".disabled");
      await ev(button("Refresh")+".click()");
      await wait("observed utilization",has("Observed utilization")+" && "+has("40%")+" && "+has("83.3% of eligible vehicle-days were sufficiently observed."));
      await wait("cadence evidence",has("Reporting cadence not verified · verified trip")+" && "+has("12 h · partial day"));
      await shoot("utilization-report",layouts);
      customerReportMode="active";
      tenantVehicles[0].gpsInstalledAt=new Date(Date.now()-3600000).toISOString();
      await cdp("Emulation.setDeviceMetricsOverride",{width:1440,height:900,deviceScaleFactor:1,mobile:false});
      await go("/dashboard");
      const panel="document.querySelector('[aria-label=\"Daily operations\"]')";
      const load="[..."+panel+".querySelectorAll('button')].find(b=>b.textContent.includes('trip snapshot'))";
      await wait("trip snapshot control","Boolean("+load+")");
      const before=utilizationRequests.length;
      await ev("("+load+").click()");
      await wait("dashboard utilization headline",panel+"?.querySelector('[aria-label=\"Operational utilization\"]')?.innerText.includes('Observed utilization')");
      assert.equal(utilizationRequests.length,before+1);
      assert.equal(utilizationRequests.at(-1).limit,undefined);
      assert.equal(await ev(`document.querySelectorAll('[aria-label="Vehicle capacity"]').length`),1);
      for(const [theme,width,height] of [["dark",1440,900],["light",390,844]]) {
        await cdp("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:false});
        await ev("(()=>{const e=document.querySelector('select[aria-label=\"Color theme\"]');e.value="+JSON.stringify(theme)+";e.dispatchEvent(new Event('change',{bubbles:true}));})()");
        await wait("dashboard "+theme,"document.documentElement.dataset.theme==="+JSON.stringify(theme)+" && document.documentElement.scrollWidth<="+width);
        await ev(panel+".querySelector('[aria-label=\"Operational utilization\"]').scrollIntoView({block:'center',behavior:'instant'})");
        await ev("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))");
        const {data}=await cdp("Page.captureScreenshot",{format:"png"});
        fs.writeFileSync(path.join(out,"utilization-dashboard-"+theme+"-"+width+".png"),Buffer.from(data,"base64"));
      }
      await seed("platform");
      inventoryDevice={id:"10",uniqueId:"utilization-fixture",deviceName:"Cadence Fixture",lifecycleStatus:"installed",
        provisioningStatus:"provisioned",allocationReady:true,identifierVerified:true,traccarDeviceId:"12",
        verifiedMaxReportIntervalSeconds:null,cadenceEffectiveFrom:null,cadenceEvidence:null};
      provisioningReads=10; attempts=2;
      await cdp("Emulation.setDeviceMetricsOverride",{width:1440,height:900,deviceScaleFactor:1,mobile:false});
      await go("/platform/devices?deviceId=10");
      const form="document.querySelector('form[aria-label=\"Reporting cadence evidence\"]')";
      await wait("cadence form",form+"?.innerText.includes('Not verified.')");
      await ev("(()=>{const f="+form+";const set=(name,value)=>{const e=f.querySelector('[name=\"'+name+'\"]');Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set.call(e,value);e.dispatchEvent(new Event('input',{bubbles:true}));};"
        +"set('seconds','120');set('effectiveDay','2026-01-01');set('evidence','Configured 60 s moving, 120 s parked heartbeat; verified on bench.');f.requestSubmit();})()");
      await wait("cadence recorded",has("Reporting cadence evidence recorded.")+" && "+form+"?.innerText.includes('Maximum 120 seconds')");
      assert.deepEqual(cadenceRequests.at(-1),{maxReportIntervalSeconds:120,effectiveFrom:"2025-12-31T19:00:00.000Z",
        evidence:"Configured 60 s moving, 120 s parked heartbeat; verified on bench."});
      assert.equal(await ev(form+".querySelector('[name=\"effectiveDay\"]').value"),"2026-01-01","recorded Karachi effective day is retained");
      assert.equal(await ev("[...document.querySelectorAll('main button')].filter(b=>b.textContent.trim()==='Save device').length"),1,"one device form");
      for(const [theme,width,height] of [["light",1440,900],["dark",390,844]]) {
        await cdp("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:false});
        await ev("(()=>{const e=document.querySelector('select[aria-label=\"Color theme\"]');e.value="+JSON.stringify(theme)+";e.dispatchEvent(new Event('change',{bubbles:true}));})()");
        await wait("cadence "+theme,"document.documentElement.dataset.theme==="+JSON.stringify(theme)+" && document.documentElement.scrollWidth<="+width);
        await ev(form+".scrollIntoView({block:'start',behavior:'instant'})");
        await ev("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))");
        const {data}=await cdp("Page.captureScreenshot",{format:"png"});
        fs.writeFileSync(path.join(out,"utilization-cadence-"+theme+"-"+width+".png"),Buffer.from(data,"base64"));
      }
      await ev("[..."+form+".querySelectorAll('button')].find(b=>b.textContent==='Clear Cadence').click()");
      await wait("cadence cleared",has("Reporting cadence evidence cleared.")+" && "+form+"?.innerText.includes('Not verified.')");
      assert.deepEqual(cadenceRequests.at(-1),{maxReportIntervalSeconds:null});
      return;
    }
    if (process.env.SNA_TRIP_CLASSIFICATION) {
      profiles.tenant={...profiles.tenant,customerType:"business",role:"manager",resellerSlug:null};
      await go("/login"); await loginPage(); await seed("tenant");
      await go("/reports");
      const button=text=>"[...document.querySelectorAll('main button')].find(b=>b.textContent.trim()==="+JSON.stringify(text)+")";
      const has=text=>"document.body.innerText.includes("+JSON.stringify(text)+")";
      const setField=(scope,label,value)=>ev("(()=>{const e=[..."+scope+".querySelectorAll('label')].find(l=>l.textContent.startsWith("+JSON.stringify(label)+")).querySelector('input,select,textarea');Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set.call(e,"+JSON.stringify(value)+");e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));})()");
      const filters="document.querySelector('main form')";
      const classificationForm="document.querySelector('form[aria-label=\"Trip classification form\"]')";
      await wait("apply filters","Boolean("+button("Apply Filters")+")");
      await ev(button("Apply Filters")+".click()");
      await wait("unclassified trip and unmatched disclosure",has("Trip categories")+" && "+has("1 classified trip in this period no longer matches a verified trip"));
      await ev(button("Classify")+".click()");
      await wait("classification form","Boolean("+classificationForm+") && "+has("This trip has not been classified."));
      await setField(classificationForm,"Category","business");
      await setField(classificationForm,"Reason","Client visit");
      await setField(classificationForm,"Notes","Depot delivery");
      await ev(button("Save Classification")+".click()");
      await wait("saved classification",has("Trip classification saved.")+" && "+has("Business · ")+" && "+has("Client visit"));
      await wait("refreshed category column","[...document.querySelectorAll('main tbody td')].some(td=>td.textContent==='Business')");
      await setField(classificationForm,"Category","personal");
      await ev(button("Save Classification")+".click()");
      await wait("corrected classification history",has("Previously Business · Client visit"));
      await setField(filters,"Trip category","business");
      await ev(button("Apply Filters")+".click()");
      await wait("business filter excludes personal trip",has("No trips are available for the selected vehicles and dates."));
      assert.equal(classificationRequests.at(-1),"business");
      await setField(filters,"Trip category","personal");
      await ev(button("Apply Filters")+".click()");
      await wait("personal filter",has("Courier Van")+" && "+has("Stop totals are not filtered by category."));
      await ev(button("Classify")+".click()");
      await wait("classification panel for screenshots","Boolean("+classificationForm+")");
      for(const [theme,width,height] of [["light",1440,900],["dark",390,844],["light",768,1024]]) {
        await cdp("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:false});
        await ev("(()=>{const e=document.querySelector('select[aria-label=\"Color theme\"]');e.value="+JSON.stringify(theme)+";e.dispatchEvent(new Event('change',{bubbles:true}));})()");
        await wait("trip classification "+theme,"document.documentElement.dataset.theme==="+JSON.stringify(theme)+" && document.documentElement.scrollWidth<="+width);
        const {data}=await cdp("Page.captureScreenshot",{format:"png",captureBeyondViewport:true});
        fs.writeFileSync(path.join(process.env.SNA_TRIP_CLASSIFICATION,"trip-classification-"+theme+"-"+width+".png"),Buffer.from(data,"base64"));
      }
      profiles.tenant={...profiles.tenant,role:"viewer"};
      await seed("tenant");
      await go("/reports");
      await wait("viewer filters","Boolean("+button("Apply Filters")+")");
      await ev(button("Apply Filters")+".click()");
      await wait("viewer read-only category controls","Boolean("+button("Category History")+") && !Boolean("+button("Classify")+")");
      await ev(button("Category History")+".click()");
      await wait("viewer classification history",has("Category · Personal")+" && "+has("Previously Business")+" && !Boolean("+classificationForm+")");
      return;
    }
    if (process.env.SNA_DRIVER_ACTIVITY) {
      profiles.tenant={...profiles.tenant,customerType:"business",role:"tenant_admin",resellerSlug:null};
      await go("/login");
      await loginPage();
      await seed("tenant");
      await go("/fleet");
      const button=text=>"[...document.querySelectorAll('main button')].find(b=>b.textContent.trim()==="+JSON.stringify(text)+")";
      const has=text=>"document.body.innerText.includes("+JSON.stringify(text)+")";
      await wait("assignment action","Boolean("+button("Assignment History")+")");
      await ev(button("Assignment History")+".click()");
      await wait("all assignments",has("Current Van")+" && "+has("Historical Van"));
      const change=(label,value)=>ev("(()=>{const select=[...document.querySelectorAll('select')].find(s=>[...s.options].some(o=>o.textContent==="+JSON.stringify(label)+"));select.value="+JSON.stringify(value)+";select.dispatchEvent(new Event('change',{bubbles:true}));})()");
      await change("All assignments","current");
      await wait("current assignments",has("Current Van")+" && !"+has("Historical Van"));
      await change("All assignments","completed");
      await wait("completed assignments",has("Historical Van")+" && !"+has("Current Van"));
      await change("All assignments","all");
      await wait("restored all assignments",has("Current Van")+" && "+has("Historical Van"));
      await go("/reports");
      await wait("driver activity tab","Boolean("+button("Driver activity")+")");
      await ev(button("Driver activity")+".click()");
      await ev(button("Apply Filters")+".click()");
      await wait("driver statistics and coverage",has("Historical Driver")+" && "+has("1 of 2 verified trips attributed"));
      await wait("confirmed overspeed statistics",has("2 confirmed overspeed incidents attributed of 3 in this period; 1 outside attributed trips.")+
        " && [...document.querySelectorAll(\"main td\")].some(td=>td.textContent===\"44.44\")");
      for (const [theme,width] of [["light",1440],["dark",390]]) {
        await cdp("Emulation.setDeviceMetricsOverride",{width,height:900,deviceScaleFactor:1,mobile:false});
        await change("Light",theme);
        await wait("driver activity "+theme,"document.documentElement.dataset.theme==="+JSON.stringify(theme)+" && document.documentElement.scrollWidth<="+width);
        if (fs.existsSync(process.env.SNA_DRIVER_ACTIVITY)) {
          await ev("document.querySelector(\"[aria-label=\\\"Driver attribution coverage\\\"]\").scrollIntoView({block:\"start\",behavior:\"instant\"})");
          const {data}=await cdp("Page.captureScreenshot",{format:"png"});
          fs.writeFileSync(path.join(process.env.SNA_DRIVER_ACTIVITY,"driver-overspeed-"+theme+"-"+width+".png"),Buffer.from(data,"base64"));
        }
      }
      return;
    }
    if (process.env.SNA_BATCH_B) {
      await go("/login");
      await loginPage();
      tenantVehicles[0].gpsInstalledAt=new Date(Date.now()-3600000).toISOString();
      const panel="document.querySelector('[aria-label=\"Daily operations\"]')";
      const load="[..."+panel+".querySelectorAll('button')].find(button=>button.textContent.includes('trip snapshot'))";
      const initialReports=reportRequests.length;
      for (const [role,theme,width,height] of [["business","light",1440,900],["personal","dark",390,844]]) {
        profiles.tenant={...profiles.tenant,customerType:role,role:"tenant_admin",resellerSlug:null};
        customerReportMode=role==="business"?"active":"error";
        await seed("tenant");
        await cdp("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:false});
        await go("/dashboard");
        // WC-15 D-27: plan capacity is shown to business administrators and managers, not on the personal dashboard.
        if(role==="business")await wait("one vehicle capacity percentage",`(()=>{const panels=document.querySelectorAll('[aria-label="Vehicle capacity"]');return panels.length===1&&panels[0].innerText.includes("40%");})()`);
        else await wait("no capacity panel for personal",`!!document.querySelector('.wc15-spotlight') && document.querySelectorAll('[aria-label="Vehicle capacity"]').length===0`);
        await wait("daily alert",panel+"?.innerText.includes('Recorded Alerts (2)')");
        // AUTODEV-02: severity counts for the day and a working vehicle link on each listed alert.
        assert.deepEqual(await ev("[...document.querySelectorAll('[aria-label=\"Recorded alerts by severity\"] li')].map(li=>li.innerText.replace(/\\s+/g,' ').trim())"),["Critical 1","Warning 1"]);
        assert.equal(await ev("[...document.querySelectorAll('[aria-label=\"Daily alert activity\"] a')].some(a=>a.textContent==='Courier Van'&&new URL(a.href).search==='?vehicle=1')"),true);
        await wait("trip snapshot ready",`!!(${load})`);
        // The earlier business snapshot click requested trips and then operational utilization.
        assert.equal(reportRequests.length,initialReports+(role==="personal"?2:0),"dashboard makes no automatic provider report request");
        await ev(`(${load}).click()`);
        if(role==="business"){
          await wait("verified report totals",panel+"?.innerText.includes('0.9 km')");
          const query=reportRequests.at(-1).query;
          assert.equal(query.timezone,"Asia/Karachi");
          assert.equal(query.vehicleId,"1");
          assert.match(query.from,/T19:00:00\.000Z$/);
          assert.equal(Date.parse(query.to)-Date.parse(query.from),86400000);
        } else {
          await wait("independent outage",panel+"?.innerText.includes('Trip telemetry is temporarily unavailable') && "+panel+"?.innerText.includes('Recorded Alerts (2)')");
        }
        await ev(`(()=>{const control=document.querySelector('select[aria-label="Color theme"]'); control.value='${theme}';control.dispatchEvent(new Event('change',{bubbles:true}));})()`);
        await wait("dashboard theme and width",`document.documentElement.dataset.theme==='${theme}' && document.documentElement.scrollWidth<=${width}`);
        await ev(panel+".scrollIntoView({block:'start',behavior:'instant'})");
        await ev("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))");
        const {data}=await cdp("Page.captureScreenshot",{format:"png"});
        fs.writeFileSync(path.join(process.env.SNA_BATCH_B,`daily-operations-${role}-${theme}.png`),Buffer.from(data,"base64"));
      }
      profiles.tenant={...profiles.tenant,customerType:"business"};
      customerVehicleMode="tracking";
      await seed("tenant");
      await cdp("Emulation.setDeviceMetricsOverride",{width:1440,height:900,deviceScaleFactor:1,mobile:false});
      await go("/tracking");
      const chooseOrder = value=>ev(`(()=>{const form=document.querySelector(".tracking-roster-filters");
        form.open=true;
        const select=[...form.querySelectorAll("select")].find(el=>el.querySelector('option[value="alerts"]'));
        select.value='${value}'; select.dispatchEvent(new Event("change",{bubbles:true}));})()`);
      const roster="document.querySelector('.tracking-roster-scroll')";
      await wait("tracking vehicles ready",roster+"?.innerText.includes('Offline Fixture')");
      await chooseOrder("alerts");
      await wait("critical alert ranks before a vehicle without alerts",
        roster+"?.innerText.trim().startsWith('Offline Fixture')");
      await chooseOrder("default");
      attentionOverflow=true;
      await chooseOrder("alerts");
      await wait("partial alert history cannot order roster",
        "document.body.innerText.includes('too many alerts to order the roster') && "+roster+"?.innerText.trim().startsWith('Tracking Fixture Van')");
      return;
    }
    if (process.env.SNA_BATCH_C) {
      const out=process.env.SNA_BATCH_C;
      const shot=async name=>{const {data}=await cdp("Page.captureScreenshot",{format:"png"});fs.writeFileSync(path.join(out,name+".png"),Buffer.from(data,"base64"));};
      const viewport=async(width,height)=>{await cdp("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<768});
        await wait("viewport "+width,`innerWidth===${width}`);};
      const setTheme=async theme=>{await ev(`(()=>{const select=document.querySelector('select[aria-label="Color theme"]');
        select.value='${theme}';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
        await wait("theme "+theme,`document.documentElement.dataset.theme==='${theme}'`);};
      const setField=(selector,value)=>ev(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set.call(e,${JSON.stringify(value)});
        e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));})()`);
      const button=text=>`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)})`;
      const has=text=>`document.body.innerText.includes(${JSON.stringify(text)})`;
      const fits=width=>`document.documentElement.scrollWidth<=${width}`;
      const section=name=>ev(`[...document.querySelectorAll('nav[aria-label="Vehicle workspace sections"] button')].find(b=>b.textContent===${JSON.stringify(name)}).click()`);
      const check=text=>ev(`[...document.querySelectorAll('label')].find(l=>l.innerText.includes(${JSON.stringify(text)})).querySelector('input').click()`);
      const checked=text=>`[...document.querySelectorAll('label')].find(l=>l.innerText.includes(${JSON.stringify(text)}))?.querySelector('input').checked===true`;
      await go("/login"); await loginPage();
      profiles.tenant={...profiles.tenant,customerType:"business",role:"tenant_admin",resellerSlug:null};
      await seed("tenant");
      await viewport(1440,900);
      // PO Decision 7: workspace search opens from the header, shows server-scoped categories and navigates.
      const searchIn=async(dialogLabel,text)=>{
        await wait("search trigger","!!document.querySelector('button[aria-label=\"Global Search\"]')");
        await ev("document.querySelector('button[aria-label=\"Global Search\"]').click()");
        await wait("search dialog open",`document.querySelector('dialog[aria-label="${dialogLabel}"]')?.open===true`);
        await setField(`dialog[aria-label="${dialogLabel}"] input[role=combobox]`,text);
        await wait("search results",`document.querySelectorAll('dialog[aria-label="${dialogLabel}"] [role=option]').length>=2`);
      };
      await go("/dashboard");
      await searchIn("Workspace Search","courier");
      assert.deepEqual(batchC.searches.at(-1).scope,"tenant"); assert.equal(batchC.searches.at(-1).query,"courier");
      assert.match(batchC.searches.at(-1).auth??"",/^Bearer /);
      assert.deepEqual(await ev(`[...document.querySelectorAll('dialog[aria-label="Workspace Search"] [role=group]')].map(g=>g.getAttribute('aria-label'))`),
        ["Vehicles","Drivers"]);
      for (const [width,height,theme] of [[390,844,"dark"],[1440,900,"light"]]) {
        await viewport(width,height); await setTheme(theme); await wait("search fits "+width,fits(width));
        await shot(`tenant-search-${theme}-${width}`);
      }
      await ev(`[...document.querySelectorAll('dialog[aria-label="Workspace Search"] [role=option]')].find(o=>o.textContent.includes('Courier Van')).click()`);
      await wait("search navigates to vehicle",`location.pathname==='/vehicles' && location.search==='?vehicle=1' && !document.querySelector('dialog[aria-label="Workspace Search"]')?.open`);
      // AUTODEV-03: driver, group, user and geofence results open the record itself, not just its page.
      await searchIn("Workspace Search","fixture");
      await ev(`[...document.querySelectorAll('dialog[aria-label="Workspace Search"] [role=option]')].find(o=>o.textContent.includes('Fixture Driver')).click()`);
      await wait("search opens the driver",`location.pathname==='/fleet' && location.search==='?driver=1' && document.getElementById('fleet-driver-1')?.getAttribute('aria-current')==='true'`);
      await wait("requested driver focused",`document.activeElement===document.getElementById('fleet-driver-1')`);
      assert.equal(await ev(`document.querySelectorAll('[aria-current="true"]').length`),1);
      await go("/fleet?group=1");
      await wait("search opens the group",`document.getElementById('fleet-group-1')?.getAttribute('aria-current')==='true' && document.activeElement===document.getElementById('fleet-group-1')`);
      await go("/fleet?driver=999");
      await wait("missing driver reported",has("The requested driver is no longer listed."));
      assert.equal(await ev(`document.querySelector('[aria-current="true"]')`),null);
      await go("/users?user=4");
      await wait("search opens the user",`document.getElementById('company-user-4')?.getAttribute('aria-current')==='true' && document.activeElement===document.getElementById('company-user-4')`);
      await go("/users?user=abc");
      await wait("invalid user parameter ignored",`!!document.getElementById('company-user-4') && !document.querySelector('[aria-current="true"]') && !${has("The requested user is no longer listed.")}`);
      globalThis.deepLinkFences=true;
      await go("/alerts?tab=geofences&geofence=28");
      await wait("search opens the geofence",has("Selected: Search Fence 28")+` && [...document.querySelectorAll('.geofence-list-select[aria-pressed="true"]')].map(b=>b.textContent).join().includes('Search Fence 28')`);
      assert.equal(await ev("[...document.querySelectorAll('.geofence-list-select')].some(b=>b.textContent.includes('Search Fence 01'))"),false,"the geofence list opens on the page that holds the requested geofence");
      await go("/alerts?tab=unknown");
      await wait("unknown tab falls back to history",`[...document.querySelectorAll('button[aria-pressed="true"]')].some(b=>b.textContent==='Alert History')`);
      globalThis.deepLinkFences=false;
      // Step 43.6: GPS and SIM results open the device's own card on Fleet GPS Devices.
      await go("/dashboard");
      await searchIn("Workspace Search","tracker");
      await wait("tenant result Courier GPS",`[...document.querySelectorAll('dialog[aria-label="Workspace Search"] [role=option]')].some(o=>o.textContent.includes('Courier GPS'))`);
      await ev(`[...document.querySelectorAll('dialog[aria-label="Workspace Search"] [role=option]')].find(o=>o.textContent.includes('Courier GPS')).click()`);
      await wait("search opens the GPS device",`location.pathname==='/devices' && location.search==='?device=12' && document.getElementById('gps-device-12')?.getAttribute('aria-current')==='true'`);
      await wait("requested GPS device focused",`document.activeElement===document.getElementById('gps-device-12')`);
      await go("/dashboard");
      await searchIn("Workspace Search","tracker");
      await wait("tenant result Fixture SIM",`[...document.querySelectorAll('dialog[aria-label="Workspace Search"] [role=option]')].some(o=>o.textContent.includes('Fixture SIM'))`);
      await ev(`[...document.querySelectorAll('dialog[aria-label="Workspace Search"] [role=option]')].find(o=>o.textContent.includes('Fixture SIM')).click()`);
      await wait("SIM result opens its tracker's card",`location.pathname==='/devices' && location.search==='?device=12' && document.getElementById('gps-device-12')?.getAttribute('aria-current')==='true'`);
      await go("/devices?device=999");
      await wait("missing GPS device reported",has("The requested GPS device is no longer allocated to this account."));
      assert.equal(await ev(`document.querySelector('[aria-current="true"]')`),null);
      // FLT-24: Live Tracking offers a sharing entry point for the selected vehicle.
      await go("/tracking");
      await wait("tracking roster","!!document.querySelector('.tracking-row[data-vehicle-id=\"1\"] .tracking-row-select')");
      await ev("document.querySelector('.tracking-row[data-vehicle-id=\"1\"] .tracking-row-select').click()");
      const sharingEntry="[...document.querySelectorAll('.tracking-row[data-selected=true] .tracking-row-expanded a')].find(a=>a.textContent.trim()==='Location Sharing')";
      await wait("tracking sharing entry",`!!(${sharingEntry})`);
      assert.equal(await ev(sharingEntry+".getAttribute('href')"),"/vehicles?vehicle=1&section=sharing");
      await ev(sharingEntry+".click()");
      await wait("sharing from tracking",`location.pathname==='/vehicles' && document.querySelector('#vehicle-workspace-title')?.textContent==='Courier Van'`+
        ` && document.querySelectorAll('[aria-label="Location links"] > li').length===2`);
      await go("/vehicles?vehicle=1");
      await wait("vehicle workspace","document.querySelector('#vehicle-workspace-title')?.textContent==='Courier Van'");

      // VEH-ICON-01 / WC-06: automatic suggestion, then an authorized override through the image-based selector.
      const types="document.querySelector('[role=\"radiogroup\"][aria-label=\"Vehicle types\"]')";
      await wait("suggested vehicle type",has("Vehicle type: Van")+" && "+has("Suggested from the make and model")+
        " && !!document.querySelector('[aria-label=\"Vehicle appearance\"] [data-illustration=\"van\"][role=\"img\"]')");
      await ev("[...document.querySelectorAll('main button')].find(b=>b.textContent.trim()==='Change Vehicle Type').click()");
      await wait("vehicle type selector opens on the current choice",`!!${types} && document.activeElement?.dataset.value===''`+
        ` && ${types}.querySelectorAll('[role="radio"]').length===21 && ${types}.querySelector('[role="radio"][aria-checked="true"]')?.dataset.value===''`);
      // Keyboard: arrows move the choice and the preview follows; Escape cancels without saving.
      await ev(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))`);
      await wait("arrow key choice",`document.activeElement?.dataset.value==='car' && !!document.querySelector('[aria-label="Vehicle type preview"] [data-illustration="car"]')`);
      await shot("vehicle-type-selector-light-1440");
      await ev(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
      await wait("selector cancelled",`!${types} && document.activeElement?.textContent==='Change Vehicle Type'`);
      assert.deepEqual(batchC.iconPuts,[]);
      // Plain-word search, then choose and save.
      await ev("document.activeElement.click()");
      await wait("selector reopened","!!"+types);
      await setField('[aria-label="Vehicle appearance"] input[type="search"]',"dropside");
      await wait("search narrows",`[...${types}.querySelectorAll('[role="radio"]')].map(b=>b.dataset.value).join()==='truck' && ${has("1 type shown")}`);
      await ev(`${types}.querySelector('[data-value="truck"]').click()`);
      await wait("truck preview",`!!document.querySelector('[aria-label="Vehicle type preview"] [data-illustration="truck"]') && document.querySelectorAll('[aria-label="Vehicle type preview"] [aria-label^="Map icon heading"]').length===3`);
      await ev("[...document.querySelectorAll('main button')].find(b=>b.textContent.trim()==='Save Vehicle Type').click()");
      await wait("map icon override",has("Vehicle type: Truck")+" && "+has("Chosen for this vehicle."));
      assert.deepEqual(batchC.iconPuts,[{icon:"truck"}]);
      // The same icon identifies the vehicle in lists: the vehicle table and the Live Tracking roster.
      await go("/vehicles");
      await wait("vehicle list icon",`[...document.querySelectorAll('main tbody tr')].find(row=>row.innerText.includes('Courier Van'))?.querySelector('[data-vehicle-icon="truck"][role="img"]')?.getAttribute('aria-label')==='Map icon: Truck (general)'`);
      // IMG-CATALOG-01: without an uploaded photo, the vehicle shows its category illustration rather than the generic symbol.
      await wait("category illustration fallback",`[...document.querySelectorAll('main tbody tr')].find(row=>row.innerText.includes('Pool Vehicle'))?.querySelector('.customer-vehicle-fallback[data-fallback="category"] [data-vehicle-illustration="car"] svg')!=null`);
      await go("/tracking");
      await wait("tracking roster icon",`document.querySelector('.tracking-row[data-vehicle-id="1"] [data-vehicle-icon="truck"]')?.getAttribute('aria-hidden')==='true'`);
      assert.equal(await ev(`document.querySelector('.tracking-row[data-vehicle-id="1"] .tracking-row-select strong').textContent`),"Courier Van","roster name is unchanged");
      await go("/vehicles?vehicle=1");
      await wait("vehicle workspace again","document.querySelector('#vehicle-workspace-title')?.textContent==='Courier Van'");

      // Decision 5: create, copy-once token in the fragment, list states and revoke.
      await section("Location Sharing");
      await wait("location links","document.querySelectorAll('[aria-label=\"Location links\"] > li').length===2");
      assert.ok(await ev(has("Expired")));
      await ev(button("Create Link")+".click()");
      await wait("share form","!!document.querySelector('form[aria-label=\"Create location link\"]')");
      await setField('form[aria-label="Create location link"] input[name="pin"]',"12345");
      await setField('form[aria-label="Create location link"] select[name="duration"]',"1440");
      await ev(`document.querySelector('form[aria-label="Create location link"] input[name="showSpeed"]').click()`);
      await ev(`document.querySelector('form[aria-label="Create location link"]').requestSubmit()`);
      await wait("token shown once",`document.querySelector('input[aria-label="Location link"]')?.value===location.origin+'/share#FixtureShareToken_0123456789abcdefghijklmnop'`);
      assert.deepEqual(batchC.shareCreates,[{label:"Courier Van",durationMinutes:1440,pin:"12345",showSpeed:true,showHeading:false,endsWithTrip:false}]);
      for (const theme of ["light","dark"]) { await setTheme(theme); await wait("sharing fits",fits(1440)); await shot(`sharing-${theme}-1440`); }
      await ev(button("Done")+".click()");
      await wait("token no longer displayed","!document.querySelector('input[aria-label=\"Location link\"]')");
      await ev(`[...document.querySelectorAll('[aria-label="Location links"] > li')].find(li=>li.innerText.includes('Courier Van for customer')).querySelector('button').click()`);
      await wait("revoke confirmation","!!document.querySelector('dialog[open]')");
      await ev(`[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent==='Revoke Link').click()`);
      await wait("link revoked",`[...document.querySelectorAll('[aria-label="Location links"] > li')].find(li=>li.innerText.includes('Courier Van for customer'))?.innerText.includes('Revoked')`);
      assert.deepEqual(batchC.revokes,["5"]);
      // Decision 5: configurable custom duration, bounded on the client and the server.
      await ev(button("Create Link")+".click()");
      await wait("share form again","!!document.querySelector('form[aria-label=\"Create location link\"]')");
      await setField('form[aria-label="Create location link"] select[name="duration"]',"custom");
      await wait("custom duration fields","!!document.querySelector('input[name=\"customAmount\"]')");
      await setField('form[aria-label="Create location link"] input[name="label"]',"Custom window");
      await setField('input[name="customAmount"]',"8");
      await setField('select[name="customUnit"]',"days");
      await ev(`document.querySelector('form[aria-label="Create location link"]').requestSubmit()`);
      await wait("custom duration bounded",has("between 5 minutes and 7 days"));
      assert.equal(batchC.shareCreates.length,1);
      await setField('input[name="customAmount"]',"36");
      await setField('select[name="customUnit"]',"hours");
      // FLT-32: the link may also end with the trip.
      await ev(`document.querySelector('form[aria-label="Create location link"] input[name="endsWithTrip"]').click()`);
      await ev(`document.querySelector('form[aria-label="Create location link"]').requestSubmit()`);
      await wait("custom link created",`document.querySelector('input[aria-label="Location link"]')?.value.includes('/share#')`);
      assert.deepEqual(batchC.shareCreates[1],{label:"Custom window",durationMinutes:2160,showSpeed:false,showHeading:false,endsWithTrip:true});
      await ev(button("Done")+".click()");

      // Decision 9: typed confirmation, reauthentication, idempotency, and honest statuses (simulation only).
      await section("Vehicle Security");
      await wait("vehicle security",has("Simulation.")+" && "+has("No commands have been requested"));
      await ev(button("Immobilize")+".click()");
      await wait("command dialog","!!document.querySelector('dialog[open] form')");
      await setField('dialog[open] input[name="confirmation"]',"Wrong Vehicle");
      await setField('dialog[open] input[name="password"]',"Correct-Password-1");
      await ev("document.querySelector('dialog[open] form').requestSubmit()");
      await wait("typed confirmation enforced","document.querySelector('dialog[open] [role=alert]')?.innerText.includes('Type the vehicle name exactly')");
      assert.equal(batchC.commandRequests.length,0);
      await setField('dialog[open] input[name="password"]',"Wrong-Password-1");
      await setField('dialog[open] input[name="confirmation"]',"Courier Van");
      await ev("document.querySelector('dialog[open] form').requestSubmit()");
      await wait("reauthentication enforced","document.querySelector('dialog[open] [role=alert]')?.innerText.includes('Password is incorrect')");
      assert.equal(batchC.commandRequests.length,0);
      await setField('dialog[open] input[name="password"]',"Correct-Password-1");
      await shot("security-dialog-dark-1440");
      await ev("document.querySelector('dialog[open] form').requestSubmit()");
      await wait("safety rejection",has("Rejected before sending")+" && "+has("It is never immobilized while moving")+" && !document.querySelector('dialog[open]')");
      const [immobilize]=batchC.commandRequests;
      assert.deepEqual(immobilize.body,{command:"immobilize",confirmed:true});
      assert.match(immobilize.idempotency,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      assert.equal(immobilize.reauth,"fixture-proof");
      await ev(button("Mobilize")+".click()");
      await wait("mobilize dialog","!!document.querySelector('dialog[open] form')");
      await setField('dialog[open] input[name="confirmation"]',"Courier Van");
      await setField('dialog[open] input[name="password"]',"Correct-Password-1");
      await ev("document.querySelector('dialog[open] form').requestSubmit()");
      await wait("acknowledged is not confirmed",has("Accepted by provider · not confirmed")+" && "+has("Physical execution is not confirmed"));
      assert.equal(await ev(has("Confirmed by device")),false);
      assert.notEqual(batchC.commandRequests[1].idempotency,immobilize.idempotency);
      for (const [width,height,theme] of [[1440,900,"light"],[390,844,"dark"],[768,1024,"light"]]) {
        await viewport(width,height); await setTheme(theme); await wait("security fits "+width,fits(width)); await shot(`security-${theme}-${width}`);
      }
      await section("Location Sharing");
      await wait("sharing on mobile","document.querySelectorAll('[aria-label=\"Location links\"] > li').length===4");
      await setTheme("dark"); await viewport(390,844); await wait("sharing fits mobile",fits(390)); await shot("sharing-dark-390");
      await viewport(1440,900);

      // Decision 9 recovery: an unknown outcome can be resolved with evidence and reauthentication; the status is kept.
      Object.assign(batchC.commands[0],{status:"unknown",resolvable:true,detail:"No confirmation within the outcome window. Physical state is unknown."});
      await section("Vehicle Security");
      await wait("resolvable command",button("Record Verified State")+"!==undefined");
      await ev(button("Record Verified State")+".click()");
      await wait("resolution dialog","!!document.querySelector('dialog[open] textarea[name=\"evidence\"]')");
      await setField('dialog[open] textarea[name="evidence"]',"short");
      await setField('dialog[open] input[name="password"]',"Correct-Password-1");
      await ev("document.querySelector('dialog[open] form').requestSubmit()");
      await wait("evidence required","document.querySelector('dialog[open] [role=alert]')?.innerText.includes('at least 10 characters')");
      assert.equal(batchC.resolutions.length,0);
      await setField('dialog[open] select[name="resolution"]',"verified_immobilized");
      await setField('dialog[open] textarea[name="evidence"]',"Checked on site with the driver; engine does not start");
      await ev("document.querySelector('dialog[open] form').requestSubmit()");
      await wait("resolution recorded",has("Verified state:")+" && "+has("Vehicle cannot start (immobilized)")+" && "+has("Outcome unknown")+" && !document.querySelector('dialog[open]')");
      assert.deepEqual(batchC.resolutions,[{body:{resolution:"verified_immobilized",evidence:"Checked on site with the driver; engine does not start"},reauth:"fixture-proof"}]);
      await shot("security-resolution-dark-1440");

      // Live tracking uses the effective icon for the marker.
      await go("/tracking");
      await wait("vehicle map icon marker","!!document.querySelector('.tracking-marker[data-icon=\"truck\"] .tracking-vehicle-icon svg')");
      await shot("tracking-icons-dark-1440");

      // Company administrator controls.
      await go("/users");
      await wait("safety permissions",has("Vehicle Safety Permissions")+" && "+has("Fleet Manager"));
      await check("Managers may create"); await wait("sharing policy saved",checked("Managers may create"));
      await check("Fleet Manager"); await wait("manager command grant saved",checked("Fleet Manager"));
      assert.deepEqual(batchC.policyPuts,[{managersMayShare:true}]);
      assert.deepEqual(batchC.permissionPuts,[{allowed:true}]);
      await setTheme("light"); await shot("safety-permissions-light-1440");

      // Customer consent for provider commands and the simulated notification record.
      await go("/account");
      await wait("provider consent",has("Service Provider Vehicle Security")+" && "+has("not sent by email or SMS")+" && "+has("accepted by provider, not confirmed"));
      await check("Allow my service provider"); await wait("consent saved",checked("Allow my service provider"));
      assert.deepEqual(batchC.consentPuts,[{providerMaySendCommands:true}]);
      for (const [width,height,theme] of [[1440,900,"light"],[390,844,"dark"]]) {
        await viewport(width,height); await setTheme(theme); await wait("consent fits "+width,fits(width)); await shot(`provider-consent-${theme}-${width}`);
      }
      await viewport(1440,900);

      // Decision 1: customers see their GPS tracking subscriptions; none are implied by installed trackers.
      await go("/billing");
      await wait("customer tracking subscriptions",has("GPS Tracking Subscriptions")+" && "+has("No GPS tracking subscriptions are active."));

      // Decision 3: a Business administrator names a SIM; the service itself is not editable.
      await go("/devices");
      await wait("SIM details",has("Fixture Mobile")+" && "+has("Not named")+" && "+button("Edit SIM Details")+"!==undefined");
      await ev(button("Edit SIM Details")+".click()");
      await wait("SIM edit form","!!document.querySelector('form[aria-label=\"Edit SIM details\"]')");
      assert.equal(await ev(`document.querySelectorAll('form[aria-label="Edit SIM details"] input,form[aria-label="Edit SIM details"] textarea').length`),2);
      await setField('form[aria-label="Edit SIM details"] input[name="customerLabel"]',"Van 1 SIM");
      await setField('form[aria-label="Edit SIM details"] textarea[name="customerNotes"]',"Spare charger in glovebox");
      await ev(`document.querySelector('form[aria-label="Edit SIM details"]').requestSubmit()`);
      await wait("SIM details saved",has("Van 1 SIM")+" && !document.querySelector('form[aria-label=\"Edit SIM details\"]')");
      assert.deepEqual(batchC.simPatches,[{id:"31",body:{customerLabel:"Van 1 SIM",customerNotes:"Spare charger in glovebox"}}]);
      // UVW-14: the same SIM details inside the vehicle workspace, with GPS connectivity, for the Business administrator.
      await go("/vehicles?vehicle=1&section=connectivity");
      await wait("workspace connectivity",has("GPS and SIM Connectivity")+" && "+has("Fixture Workspace GPS")+" && "+has("Van 1 SIM")+" && "+has("••••4567"));
      assert.equal(await ev(`[...document.querySelectorAll('[aria-label="Vehicle workspace sections"] button')].find(b=>b.textContent==="Connectivity")?.getAttribute("aria-current")`),"page");
      assert.equal(batchC.vehicleConnectivity.at(-1).id,"1");
      assert.match(batchC.vehicleConnectivity.at(-1).auth??"",/^Bearer /);
      assert.equal(await ev(`Boolean(${button("Edit SIM Details")})`),true);
      assert.equal(await ev(`document.querySelector('[aria-label="SIM connectivity"] a')?.getAttribute("href")`),"/devices");
      for (const [width,height,theme] of [[1440,900,"light"],[390,844,"dark"]]) {
        await viewport(width,height); await setTheme(theme); await wait("workspace connectivity fits "+width,fits(width)); await shot(`workspace-connectivity-${theme}-${width}`);
      }
      await viewport(1440,900); await setTheme("light");
      await go("/devices");
      await wait("SIM details after workspace",has("Van 1 SIM"));
      // UVW-13: the guided setup for a vehicle without a tracker, kept open across workspace sections.
      const guide="document.querySelector('[aria-label=\"Vehicle setup guide\"]')";
      await go("/vehicles?vehicle=2");
      await wait("setup guide offered",`document.querySelector('#vehicle-workspace-title')?.textContent==='Pool Vehicle' && ${button("Setup Guide")}!==undefined && !${guide}`);
      await ev(button("Setup Guide")+".click()");
      await wait("setup guide open",`${guide} && new URLSearchParams(location.search).get('setup')==='1'`);
      assert.deepEqual(await ev(`[...${guide}.querySelectorAll('li')].map(li=>li.dataset.stepState)`),["done","todo","todo","optional"]);
      assert.ok(await ev(`${guide}.innerText.includes('register a new tracker')`),"administrators are offered registration");
      for (const [width,height,theme] of [[1440,900,"light"],[390,844,"dark"]]) {
        await viewport(width,height); await setTheme(theme); await wait("setup guide fits "+width,fits(width)); await shot(`vehicle-setup-guide-${theme}-${width}`);
      }
      await viewport(1440,900); await setTheme("light");
      await ev(button("Install or Register Tracker")+".click()");
      await wait("guide kept on GPS section",`location.search.includes('section=gps') && location.search.includes('setup=1') && !!${guide}`+
        ` && document.querySelector('[aria-label="Vehicle workspace sections"] [aria-current="page"]')?.textContent==='GPS Device'`);
      await ev(`[...document.querySelectorAll('[aria-label="Vehicle workspace sections"] button')].find(b=>b.textContent==='Alerts').click()`);
      await wait("guide kept across sections",`location.search.includes('section=alerts') && !!${guide}`);
      await ev(button("Close Guide")+".click()");
      await wait("guide closed",`!${guide} && !location.search.includes('setup') && location.search.includes('section=alerts')`);
      await go("/devices");
      await wait("SIM details again",has("Van 1 SIM"));
      for (const [width,height,theme] of [[1440,900,"light"],[390,844,"dark"]]) {
        await viewport(width,height); await setTheme(theme); await wait("SIM fits "+width,fits(width)); await shot(`sim-details-${theme}-${width}`);
      }
      await viewport(1440,900);

      // Decision 4: a Platform administrator acts on the vehicle under its own identity.
      await seed("platform");
      // WC-03: the workspace is tabbed; sharing and security sit on their own tab.
      await go("/platform/vehicles/1/actions?section=sharing");
      await wait("operator vehicle actions",has("Vehicle Workspace")+" && "+has("Fixture Logistics")+" && "+has("You are acting for this customer under your own name")
        +" && "+has("has not allowed its service provider")+" && "+has("Fixture Admin (SNA Platform)"));
      assert.ok(batchC.operatorRequests.length>=3 && batchC.operatorRequests.every(value=>/^Bearer /.test(value??"")),JSON.stringify(batchC.operatorRequests));
      assert.equal(await ev(button("Immobilize")+".disabled"),true);
      // Decision 4 tracking access: the operator sees the latest position, labelled as an audited view.
      await ev("document.getElementById('vehicle-tab-tracking').click()");
      await wait("operator position",has("Current Location")+" && "+has("Speed: 42 km/h")+" && "+has("recorded under your identity")
        +" && document.querySelector('section[aria-label=\"Current vehicle location\"] .leaflet-marker-icon')!==null");
      assert.ok(batchC.positionViews.some(view=>view.scope==="platform"&&view.id==="1"&&/^Bearer /.test(view.auth??"")));
      // AUTODEV-03: operator vehicle-position map layers. Same providers as every other map; no new provider.
      {
        const scope='section[aria-label="Current vehicle location"]';
        const tiles=`[...document.querySelectorAll('${scope} .leaflet-tile')].map(t=>t.src)`;
        const attribution=`document.querySelector('${scope} .leaflet-control-attribution').textContent`;
        const pressed=`[...document.querySelectorAll('${scope} [aria-label="Map layer"] button[aria-pressed="true"]')].map(b=>b.textContent.trim())`;
        const pick=label=>ev(`[...document.querySelectorAll('${scope} [aria-label="Map layer"] button')].find(b=>b.textContent.trim()===${JSON.stringify(label)}).click()`);
        // The layer menu must sit inside the map and clear of the zoom buttons and the attribution.
        const layout=`(()=>{const r=e=>e.getBoundingClientRect();const map=r(document.querySelector('${scope} .leaflet-container'));
          const menu=r(document.querySelector('${scope} [aria-label="Map layer"]'));
          const apart=(a,b)=>a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top;
          return menu.left>=map.left&&menu.right<=map.right&&menu.top>=map.top&&menu.bottom<=map.bottom
            &&apart(menu,r(document.querySelector('${scope} .leaflet-control-zoom')))&&apart(menu,r(document.querySelector('${scope} .leaflet-control-attribution')));})()`;
        assert.deepEqual(await ev(`[...document.querySelectorAll('${scope} [aria-label="Map layer"] button')].map(b=>b.textContent.trim())`),["Street","Satellite","Hybrid","Terrain"]);
        assert.deepEqual(await ev(pressed),["Street"]);
        await wait("operator street tiles",`${tiles}.length>0 && ${tiles}.every(src=>src.startsWith('https://tile.openstreetmap.org/'))`);
        assert.match(await ev(attribution),/OpenStreetMap/);
        assert.equal(await ev(layout),true,"layer menu inside the map and clear of map controls at 1440 px");
        await pick("Satellite");
        await wait("operator satellite tiles",`${tiles}.length>0 && ${tiles}.every(src=>src.includes('/World_Imagery/MapServer/tile/'))`);
        assert.match(await ev(attribution),/Esri, Vantor, Earthstar Geographics/);
        assert.doesNotMatch(await ev(attribution),/OpenStreetMap/);
        await pick("Hybrid");
        await wait("operator hybrid tiles",`${tiles}.some(src=>src.includes('/World_Imagery/MapServer/tile/')) && ${tiles}.some(src=>src.includes('/Reference/World_Boundaries_and_Places/MapServer/tile/'))`);
        assert.match(await ev(attribution),/Labels: Esri/);
        assert.deepEqual(await ev(pressed),["Hybrid"]);
        await pick("Terrain");
        await wait("operator terrain tiles",`${tiles}.length>0 && ${tiles}.every(src=>src.includes('/World_Topo_Map/MapServer/tile/'))`);
        assert.doesNotMatch(await ev(attribution),/Labels: Esri/);
        assert.equal(await ev(`document.querySelector('${scope} .leaflet-marker-icon')!==null`),true,"the vehicle marker survives layer changes");
        await viewport(390,844);
        await wait("operator map fits 390",fits(390));
        assert.equal(await ev(layout),true,"layer menu inside the map and clear of map controls at 390 px");
        await pick("Street");
        await wait("operator street restored",`${tiles}.length>0 && ${tiles}.every(src=>src.startsWith('https://tile.openstreetmap.org/'))`);
        assert.deepEqual(await ev(pressed),["Street"]);
        await viewport(1440,900);
      }
      for (const [width,height,theme] of [[1440,900,"dark"],[768,1024,"light"],[390,844,"light"]]) {
        await viewport(width,height); await setTheme(theme); await wait("operator actions fit "+width,fits(width)); await shot(`operator-actions-${theme}-${width}`);
      }
      await viewport(1440,900);
      // UVW-14 / WC-03: the Platform opens the vehicle details in the same workspace, with links to the customer and subscriptions.
      await ev("document.getElementById('vehicle-tab-overview').click()");
      // WC-15 Phase 3: the customer and subscription links moved to the entity header above the tabs.
      await wait("platform vehicle details",`!!document.querySelector('section[aria-label="Vehicle details"]')`+" && "+has("Tracking Subscriptions")
        +` && [...document.querySelectorAll('.wc15-entity-header a')].some(a=>a.getAttribute('href').startsWith('/platform/customers/'))`
        +` && [...document.querySelectorAll('.wc15-entity-header a')].some(a=>/^\\/platform\\/billing\\?tab=tracking&tenantId=\\d+$/.test(a.getAttribute('href')))`);
      // WC-D05 (21 December 2026): SNA Platform may now edit, archive and manage the tracker, under its own audited identity.
      assert.equal(await ev(button("Edit Vehicle")+"!==undefined"),true);

      // C6: Data Import shows the dependency order, history and a report whose failed rows can be retried.
      // WC-10 (MIG-04): the order is now the combined rollout view with per-stage states and failed rows.
      await go("/platform/imports");
      await wait("data import page",has("Data Import")+" && "+has("Migration Rollout")+" && "+has("Vehicles (with optional trackers)")+" && "+has("pairs.xlsx"));
      await wait("rollout stages",`document.querySelector('[data-rollout-stage="sim_assignments"]')?.dataset.rolloutState==="partial"`
        +` && document.querySelector('[data-rollout-stage="vehicles"]')?.innerText.includes("depend on the GPS provider")`+" && "+has("85%"));
      await ev(`document.querySelector('button[aria-label="Open import report 91"]').click()`);
      await wait("import report",has("Import Report: SIM to GPS associations")+" && "+has("The SIM lifecycle does not permit this assignment."));
      await ev(button("Retry Failed Rows")+".click()");
      await wait("import retried",has("All rows are now imported.")+" && "+has("Record 302 after 2 attempts"));
      assert.equal(batchC.importRetries.length,1);
      assert.match(batchC.importRetries[0]??"",/^Bearer /);
      // The rollout view links a failed row to its import report.
      await go("/platform/imports");
      await wait("rollout reloaded",`!!document.querySelector('button[aria-label="Open import report 91 for row 3"]')`);
      await ev(`document.querySelector('button[aria-label="Open import report 91 for row 3"]').click()`);
      await wait("rollout opens report",has("Import Report: SIM to GPS associations")+" && "+has("Retry Failed Rows"));
      for (const [width,height,theme] of [[1440,900,"light"],[390,844,"dark"]]) {
        await viewport(width,height); await setTheme(theme); await wait("data import fits "+width,fits(width)); await shot(`data-import-${theme}-${width}`);
      }
      await viewport(1440,900);

      // Decision 1: explicit, audited tracking subscription changes in Platform billing.
      await go("/platform/billing?tab=tracking");
      await wait("tracking subscriptions tab",has("GPS Tracking Subscriptions")+" && "+has("Installing a tracker does not start billing"));
      // The list loads after the static description: wait for the row itself before selecting it.
      const trackingRow=`[...document.querySelectorAll('[aria-label="Tracking subscriptions"] button')].find(b=>b.innerText.includes('Courier Van'))`;
      await wait("tracking subscription row",trackingRow+"!==undefined");
      await ev(trackingRow+".click()");
      await wait("tracking details",has("Service history")+" && "+has("archived, still billed until cancelled")+" && "+has("Customer ordered tracking"));
      await ev(button("Suspend")+".click()");
      await wait("suspend form","!!document.querySelector('input[name=\"reason\"][minlength=\"3\"]')");
      await setField('input[name="reason"][minlength="3"]',"Customer paused service");
      await ev(`document.querySelector('input[name="reason"][minlength="3"]').form.requestSubmit()`);
      await wait("suspended",`[...document.querySelectorAll('[aria-label="Tracking subscriptions"] li')].some(li=>li.innerText.includes('Suspended'))`);
      assert.deepEqual(batchC.trackingChanges,[{action:"suspend",reason:"Customer paused service"}]);
      // Batch C C1: the bulk transition starts from an explicit customer, date and reason; nothing is previewed or changed before that.
      await wait("transition panel",has("Transition Installed Trackers")+" && "+`!!document.querySelector('form[aria-label="Preview subscription transition"] input[name="startsOn"][min]')`);
      assert.equal(await ev(`[...document.querySelectorAll('form[aria-label="Preview subscription transition"] button')].find(b=>b.textContent.includes('Preview Transition')).disabled`),true);
      // WC-10 (WC-D09): an existing prepaid period is recorded with its paid-through date and receipt reference.
      assert.equal(await ev(`!!document.querySelector('form[aria-label="Preview subscription transition"] input[name="prepaidUntil"][type="date"][min]')`
        +` && !!document.querySelector('form[aria-label="Preview subscription transition"] input[name="prepaidReference"][maxlength="200"]')`),true);
      for (const [width,height,theme] of [[1440,900,"light"],[390,844,"dark"]]) {
        await viewport(width,height); await setTheme(theme); await wait("tracking fits "+width,fits(width)); await shot(`billing-tracking-${theme}-${width}`);
      }
      await viewport(1440,900);

      // Decision 3: a Reseller edits SIM details for an assigned customer under its own session.
      await seed("reseller");
      await go("/reseller/sims");
      await wait("reseller SIM cards",has("SIM Cards")+" && "+has("Fixture Logistics")+" && "+has("••••9876"));
      await ev(button("Edit SIM Details")+".click()");
      await setField('form[aria-label="Edit SIM details"] textarea[name="customerNotes"]',"Checked by dealer");
      await ev(`document.querySelector('form[aria-label="Edit SIM details"]').requestSubmit()`);
      await wait("reseller SIM saved",has("Checked by dealer")+" && !document.querySelector('form[aria-label=\"Edit SIM details\"]')");
      assert.deepEqual(batchC.resellerSimPatches.map(({id,body})=>({id,body})),[{id:"32",body:{customerLabel:"",customerNotes:"Checked by dealer"}}]);
      assert.match(batchC.resellerSimPatches[0].auth??"",/^Bearer /);
      for (const [width,height,theme] of [[1440,900,"dark"],[390,844,"light"]]) {
        await viewport(width,height); await setTheme(theme); await wait("reseller SIM fits "+width,fits(width)); await shot(`reseller-sims-${theme}-${width}`);
      }
      await viewport(1440,900);

      // Decision 2: a Reseller registers a new GPS identity into its own stock.
      await go("/reseller/inventory");
      await wait("reseller registration entry",button("Register GPS Device")+"!==undefined");
      await ev(button("Register GPS Device")+".click()");
      await wait("registration dialog",has("SNA verifies it with the tracking provider"));
      await setField('dialog input[name="name"]',"Dealer Van GPS");
      await setField('dialog input[name="uniqueId"]',"356938035643809");
      await setField('dialog input[name="manufacturer"]',"Teltonika");
      for (const [width,height,theme] of [[1440,900,"light"],[390,844,"dark"]]) {
        await viewport(width,height); await setTheme(theme); await wait("registration fits "+width,fits(width)); await shot(`reseller-gps-register-${theme}-${width}`);
      }
      await viewport(1440,900);
      await ev(`document.querySelector('dialog form').requestSubmit()`);
      await wait("reseller registration accepted",has("Provider verification is pending")+" && !document.querySelector('dialog input[name=\"uniqueId\"]')");
      assert.deepEqual(batchC.resellerRegistrations.map(({body})=>body),[{name:"Dealer Van GPS",uniqueId:"356938035643809",manufacturer:"Teltonika"}]);
      assert.match(batchC.resellerRegistrations[0].auth??"",/^Bearer /);

      // Decision 4: a Reseller invites and edits customer users; no password is ever entered or shown.
      await go("/reseller/customers/8");
      await wait("customer users",has("Customer Users")+" && "+has("admin@fixture.test")
        +" && "+has("GPS Tracking Subscriptions")+" && "+has("Courier GPS")+" && "+has("2026-11-01 – ongoing"));
      // Batch C C2: reseller subscription actions are explicit, take effect today and never offer prices, terms or renewal.
      assert.equal(await ev(`[...document.querySelectorAll('main button')].some(b=>/Renew|Price|Term/.test(b.textContent))`),false);
      await ev(`document.querySelector('button[aria-label="Suspend tracking for Courier Van"]').click()`);
      await wait("reseller suspend dialog",`!!document.querySelector('form[aria-label="Suspend Tracking Service"] input[name="reason"]')`);
      await setField('form[aria-label="Suspend Tracking Service"] input[name="reason"]',"Customer paused service");
      await ev(`document.querySelector('form[aria-label="Suspend Tracking Service"]').requestSubmit()`);
      await wait("reseller suspended",has("Suspend Tracking Service: done.")+" && "+`!!document.querySelector('button[aria-label="Resume tracking for Courier Van"]')`);
      assert.deepEqual(resellerTrackingWrites.map(({body})=>body),[{action:"suspend",reason:"Customer paused service"}]);
      assert.match(resellerTrackingWrites[0].auth??"",/^Bearer /);
      await ev(button("Invite User")+".click()");
      await wait("invite dialog",has("You never see or set it"));
      assert.equal(await ev("document.querySelector('dialog input[type=\"password\"]')===null"),true);
      await setField('form[aria-label="Invite customer user"] input[name="fullName"]',"Night Dispatcher");
      await setField('form[aria-label="Invite customer user"] input[name="email"]',"dispatch@fixture.test");
      await ev(`(()=>{const s=document.querySelector('form[aria-label="Invite customer user"] select[name="role"]');s.value="manager";s.dispatchEvent(new Event("change",{bubbles:true}));})()`);
      for (const [width,height,theme] of [[1440,900,"dark"],[390,844,"light"]]) {
        await viewport(width,height); await setTheme(theme); await wait("invite fits "+width,fits(width)); await shot(`reseller-customer-invite-${theme}-${width}`);
      }
      await viewport(1440,900);
      await ev(`document.querySelector('form[aria-label="Invite customer user"]').requestSubmit()`);
      await wait("invited user listed",has("dispatch@fixture.test")+" && "+has("Invitation pending")+" && !document.querySelector('form[aria-label=\"Invite customer user\"]')");
      await ev(`document.querySelector('button[aria-label="Edit Fixture Administrator"]').click()`);
      await wait("edit dialog",`document.querySelector('form[aria-label="Edit customer user"]')!==null`);
      await setField('form[aria-label="Edit customer user"] input[name="fullName"]',"Fleet Owner");
      await ev(`document.querySelector('form[aria-label="Edit customer user"]').requestSubmit()`);
      await wait("user updated",has("Fleet Owner")+" && !document.querySelector('form[aria-label=\"Edit customer user\"]')");
      assert.deepEqual(resellerUserWrites,[
        {method:"POST",body:{fullName:"Night Dispatcher",email:"dispatch@fixture.test",role:"manager"}},
        {method:"PATCH",id:"81",body:{fullName:"Fleet Owner",role:"tenant_admin",isActive:true}},
      ]);
      assert.equal(JSON.stringify(resellerUserWrites).includes("password"),false);
      for (const [width,height,theme] of [[1440,900,"light"],[768,1024,"dark"]]) {
        await viewport(width,height); await setTheme(theme); await wait("customer users fit "+width,fits(width));
        await ev(`[...document.querySelectorAll('main h2,main h3')].find(h=>h.textContent.trim()==="Customer Users")?.scrollIntoView({block:"start"})`);
        await shot(`reseller-customer-users-${theme}-${width}`);
      }
      await viewport(1440,900);

      // Decision 6: the Reseller previews an import, sees row errors, then imports a clean file once and checks its status.
      const importArea='section[aria-label="Vehicle import"] textarea';
      await wait("vehicle import",`document.querySelector(${JSON.stringify(importArea)})!==null && `+has("No imports for this customer."));
      await setField(importArea,"name,registration_number\nImport Van,IMP-1\nDuplicate Van,IMP-1");
      await ev(button("Preview Import")+".click()");
      await wait("preview errors",has("Registration number repeats row 2.")+" && "+button("Import 2 Vehicles")+"?.disabled===true");
      await setField(importArea,"name,registration_number\nImport Van,IMP-1\nImport Truck,IMP-2");
      await wait("preview cleared",`document.querySelector('[aria-label="Import preview"]')===null`);
      await ev(button("Preview Import")+".click()");
      await wait("preview ready",has("2 rows: 2 ready, 0 with errors, 1 with trackers.")+" && "+button("Import 2 Vehicles")+"?.disabled===false");
      for (const [width,height,theme] of [[1440,900,"dark"],[390,844,"light"]]) {
        await viewport(width,height); await setTheme(theme); await wait("import preview fits "+width,fits(width));
        await ev(`document.querySelector('[aria-label="Import preview"]').scrollIntoView({block:"start"})`);
        await shot(`reseller-vehicle-import-${theme}-${width}`);
      }
      await viewport(1440,900);
      await ev(button("Import 2 Vehicles")+".click()");
      await wait("import done",has("2 vehicles imported, 1 with trackers installed.")+" && "+has("2 of 2 vehicles created"));
      assert.equal(batchC.imports.runs.length,1);
      assert.equal(batchC.imports.runs[0].tenantId,"8");
      assert.equal(batchC.imports.runs[0].fingerprint,"f".repeat(64));
      assert.match(batchC.imports.runs[0].idempotencyKey,/^import-[0-9a-f]{32}$/);
      assert.deepEqual(batchC.imports.previews.map(body=>body.tenantId),["8","8"]);
      await wait("import history",`document.querySelector('[aria-label="Recent imports"]')!==null`);
      await ev(`document.querySelector('button[aria-label="View status of import 31"]').click()`);
      await wait("import status",has("Awaiting first connection")+" && "+has("Imported, no tracker"));

      // VEH-ON-BEHALF-01: the Reseller adds a driver and renames a group for the Business customer.
      const fleetPanel="document.querySelector('section[aria-label=\"Drivers and groups\"]')";
      await wait("drivers and groups",fleetPanel+"?.innerText.includes('Asif Driver') && "+fleetPanel+".innerText.includes('North Routes')");
      await setField('form[aria-label="Add driver"] input[required]',"Bilal Driver");
      await ev(`document.querySelector('form[aria-label="Add driver"]').requestSubmit()`);
      await wait("driver added",has("Driver added.")+" && "+fleetPanel+".innerText.includes('Bilal Driver')");
      await ev(`document.querySelector('button[aria-label="Rename North Routes"]').click()`);
      await wait("group rename form",`document.querySelector('form[aria-label="Rename North Routes"] input')!==null`);
      await setField('form[aria-label="Rename North Routes"] input',"North and Coastal Routes");
      await ev(`document.querySelector('form[aria-label="Rename North Routes"]').requestSubmit()`);
      await wait("group renamed",fleetPanel+".innerText.includes('North and Coastal Routes') && !document.querySelector('form[aria-label=\"Rename North Routes\"]')");
      for (const [width,height,theme] of [[1440,900,"dark"],[390,844,"light"]]) {
        await viewport(width,height); await setTheme(theme); await wait("drivers and groups fit "+width,fits(width));
        await ev(fleetPanel+".scrollIntoView({block:'start'})"); await shot(`reseller-drivers-groups-${theme}-${width}`);
      }
      await viewport(1440,900);
      assert.deepEqual(batchC.fleet.writes.map(({method,path,body})=>({method,path,body})),[
        {method:"POST",path:"/api/reseller/customers/8/fleet/drivers",body:{fullName:"Bilal Driver"}},
        {method:"PATCH",path:"/api/reseller/customers/8/fleet/groups/71",body:{name:"North and Coastal Routes"}}]);
      assert.ok(batchC.fleet.writes.every(write=>/^Bearer /.test(write.auth??"")));
      // AUTODEV-03: the reseller view states assignments, confirms deactivation, offers reactivation and states what group deletion removes.
      await wait("reseller driver assignments",fleetPanel+".innerText.includes('Assigned to Courier Van') && "+fleetPanel+".innerText.includes('No current vehicle assignment')");
      await ev(`document.querySelector('button[aria-label="Deactivate Asif Driver"]').click()`);
      await wait("reseller deactivation confirmation",`document.querySelector('dialog[open] [data-variant="danger"]')?.textContent==='Deactivate Driver'`);
      assert.match(await ev("document.querySelector('dialog[open]').innerText"),/Their current vehicle assignments will end\. The change is recorded under your name\./);
      assert.equal(batchC.fleet.writes.length,2,"opening the confirmation writes nothing");
      await ev(`document.querySelector('dialog[open] [data-variant="danger"]').click()`);
      await wait("reseller driver deactivated",has("Asif Driver deactivated.")+" && !document.querySelector('dialog[open]') && !!document.querySelector('button[aria-label=\"Reactivate Asif Driver\"]')");
      await ev(`document.querySelector('button[aria-label="Reactivate Rafiq Former"]').click()`);
      await wait("reseller driver reactivated",has("Rafiq Former reactivated. Earlier vehicle assignments stay ended")+" && !!document.querySelector('button[aria-label=\"Deactivate Rafiq Former\"]')");
      assert.deepEqual(batchC.fleet.writes.slice(2).map(({method,path})=>({method,path})),[
        {method:"PATCH",path:"/api/reseller/customers/8/fleet/drivers/61/deactivate"},
        {method:"PATCH",path:"/api/reseller/customers/8/fleet/drivers/60/reactivate"}]);
      await ev(`document.querySelector('button[aria-label="Delete North and Coastal Routes"]').click()`);
      await wait("reseller group deletion confirmation",`document.querySelector('dialog[open] [data-variant="danger"]')?.textContent==='Delete Group'`);
      assert.equal(await ev("document.querySelector('dialog[open] p').textContent"),
        "Delete the group North and Coastal Routes? 2 current vehicles will become ungrouped. 1 alert rule scoped to this group. Enabled rules block deletion until they are reassigned, disabled or deleted; disabled rules are deleted with the group. The change is recorded under your name.");
      await keyPress("Escape",27);
      await wait("reseller group confirmation closed","!document.querySelector('dialog[open]')");
      assert.equal(batchC.fleet.writes.length,4,"cancelling group deletion writes nothing");
      // Restore Asif, so the vehicle driver assignment below can choose an active driver.
      await ev(`document.querySelector('button[aria-label="Reactivate Asif Driver"]').click()`);
      await wait("reseller driver restored","!!document.querySelector('button[aria-label=\"Deactivate Asif Driver\"]')");
      assert.equal(batchC.fleet.writes.length,5);

      // Decision 4: from the customer, the Reseller opens that customer's vehicles, sees the location and installs a tracker.
      await ev(`[...document.querySelectorAll('main a')].find(a=>a.textContent.trim()==="Customer Vehicles").click()`);
      await wait("reseller customer vehicles",at("/reseller/vehicles")+` && [...document.querySelectorAll('[aria-label="Customer vehicles"] a')].some(a=>a.textContent.trim()==="Courier Van")`+
        ` && document.querySelector('[aria-label="Customer vehicles"]').textContent.includes("Reseller customer fixture")`);
      assert.ok(batchC.resellerVehicleQueries.some(query=>query.tenantId==="8"),JSON.stringify({queries:batchC.resellerVehicleQueries}));
      await ev(`[...document.querySelectorAll('[aria-label="Customer vehicles"] a')].find(a=>a.textContent.trim()==="Courier Van").click()`);
      await wait("reseller vehicle workspace",at("/reseller/vehicles/1")+" && "+has("Vehicle Details"));
      await ev("document.getElementById('vehicle-tab-tracking').click()");
      await wait("reseller vehicle position",has("Current Location"));
      await ev("document.getElementById('vehicle-tab-gps').click()");
      await wait("reseller vehicle actions",has("GPS Tracker")+" && "+has("No tracker is installed."));
      assert.ok(batchC.positionViews.some(view=>view.scope==="reseller"&&view.id==="1"&&/^Bearer /.test(view.auth??"")));
      await ev(`(()=>{const s=document.querySelector('section[aria-label="GPS tracker installation"] select');s.value="501";s.dispatchEvent(new Event("change",{bubbles:true}));})()`);
      await wait("install enabled",button("Install Tracker")+"?.disabled===false");
      await ev(button("Install Tracker")+".click()");
      await wait("tracker installed",has("Tracker installed.")+" && "+has("Installed: Dealer Van GPS"));
      assert.deepEqual(batchC.gpsChanges.map(({id,body})=>({id,body})),[{id:"1",body:{traccarDeviceId:"501",expectedDeviceId:null}}]);
      assert.match(batchC.gpsChanges[0].auth??"",/^Bearer /);
      // Transfer a tracker from another vehicle of the same customer, after an explicit confirmation.
      await wait("transfer offered",has("Transfer from another vehicle")+" && "+button("Transfer Tracker")+"?.disabled===true");
      await ev(`(()=>{const s=document.querySelector('form[aria-label="Transfer tracker"] select');s.value="2";s.dispatchEvent(new Event("change",{bubbles:true}));})()`);
      await wait("transfer enabled",button("Transfer Tracker")+"?.disabled===false");
      await ev(button("Transfer Tracker")+".click()");
      // UI-IMP-09a: the transfer asks in the themed confirmation dialog, which names the vehicle that loses tracking.
      await wait("transfer confirmation",`[...document.querySelectorAll('dialog[open]')].some(d=>d.innerText.includes('Spare Truck will no longer be tracked'))`);
      assert.equal(batchC.gpsChanges.length,1,"nothing is transferred before confirmation");
      await ev(`[...[...document.querySelectorAll('dialog[open]')].at(-1).querySelectorAll('button')].find(b=>b.textContent.trim()==='Transfer Tracker').click()`);
      await wait("tracker transferred",has("Tracker transferred.")+" && "+has("Installed: Spare Truck GPS")+" && !document.querySelector('dialog[open]')");
      assert.deepEqual(batchC.gpsChanges[1].body,{traccarDeviceId:"502",expectedDeviceId:"501",fromVehicleId:"2"});
      for (const [width,height,theme] of [[1440,900,"light"],[390,844,"dark"]]) {
        await viewport(width,height); await setTheme(theme); await wait("reseller vehicle fits "+width,fits(width));
        await ev(`document.querySelector('section[aria-label="GPS tracker installation"]').scrollIntoView({block:"start"})`);
        // The scrolled-away location map must never paint over the sticky workspace header.
        assert.equal(await ev(`document.elementFromPoint(${Math.round(width/2)},12)?.closest('.leaflet-container')===null`),true,"map overlaps header at "+width);
        await shot(`reseller-vehicle-gps-${theme}-${width}`);
      }
      await viewport(1440,900);
      // VEH-ON-BEHALF-01: edit the vehicle's details, then add a vehicle for the customer.
      await ev("document.getElementById('vehicle-tab-overview').click()");
      await wait("edit vehicle offered",button("Edit Vehicle")+"!==undefined && "+has("Vehicle Details"));
      await ev(button("Edit Vehicle")+".click()");
      await wait("vehicle edit dialog","!!document.querySelector('dialog form[aria-label=\"Edit customer vehicle\"]')");
      await setField('dialog input[name="name"]',"Courier Van North");
      await setField('dialog select[name="status"]',"inactive");
      await ev(`document.querySelector('dialog form[aria-label="Edit customer vehicle"]').requestSubmit()`);
      await wait("vehicle saved",has("Vehicle details saved.")+" && "+has("Courier Van North")+" && !document.querySelector('dialog[open]')");
      assert.deepEqual(batchC.resellerVehicleWrites[0],{method:"PATCH",id:"1",
        body:{name:"Courier Van North",registrationNumber:"SNA-101",make:"Toyota",model:"Hiace",status:"inactive"}});
      await wait("operator map icon",has("Vehicle type: Van")+" && "+has("Suggested from the make and model"));
      await ev("[...document.querySelectorAll('[aria-label=\"Vehicle appearance\"] button')].find(b=>b.textContent.trim()==='Change Vehicle Type').click()");
      await wait("operator vehicle types","!!document.querySelector('[aria-label=\"Vehicle types\"] [data-value=\"pickup\"]')");
      await ev("document.querySelector('[aria-label=\"Vehicle types\"] [data-value=\"pickup\"]').click()");
      await ev("[...document.querySelectorAll('[aria-label=\"Vehicle appearance\"] button')].find(b=>b.textContent.trim()==='Save Vehicle Type').click()");
      await wait("operator map icon override",has("Vehicle type: Pickup")+" && "+has("Chosen for this vehicle."));
      assert.deepEqual(batchC.operatorIconPuts.map(({id,body})=>({id,body})),[{id:"1",body:{icon:"pickup"}}]);
      assert.match(batchC.operatorIconPuts[0].auth??"",/^Bearer /);
      // VEH-ON-BEHALF-01: group, fleet number and driver for the vehicle.
      await wait("fleet details",`document.querySelector('section[aria-label="Fleet details"] form')!==null`);
      await setField('section[aria-label="Fleet details"] select',"71");
      await setField('section[aria-label="Fleet details"] input',"F-12");
      await ev(`(()=>{const s=document.querySelectorAll('section[aria-label="Fleet details"] select')[1];s.value="61";s.dispatchEvent(new Event("change",{bubbles:true}));})()`);
      await ev(`document.querySelector('section[aria-label="Fleet details"] form').requestSubmit()`);
      await wait("fleet details saved",has("Fleet details saved."));
      assert.deepEqual(batchC.fleet.writes.slice(-2).map(({method,path,body})=>({method,path,body})),[
        {method:"PATCH",path:"/api/reseller/customers/8/fleet/vehicles/1/details",body:{groupId:"71",fleetNumber:"F-12"}},
        {method:"PUT",path:"/api/reseller/customers/8/fleet/vehicles/1/driver",body:{driverId:"61"}}]);
      // GPS-TRACE-01: a bounded, simulated diagnostic capture of the installed tracker.
      await ev("document.getElementById('vehicle-tab-diagnostics').click()");
      const diagPanel="document.querySelector('[aria-label=\"GPS diagnostics\"]')";
      await wait("diagnostics panel",diagPanel+"?.innerText.includes('Simulated — synthetic data') && "+diagPanel+".innerText.includes('••••1234')");
      await setField('form[aria-label="Start diagnostic capture"] select[name="durationMinutes"]',"15");
      await setField('form[aria-label="Start diagnostic capture"] select[name="maxRecords"]',"250");
      await setField('form[aria-label="Start diagnostic capture"] input[name="reason"]',"Customer reports missing fixes");
      await ev(`document.querySelector('form[aria-label="Start diagnostic capture"]').requestSubmit()`);
      await wait("diagnostic trace",`document.querySelectorAll('[aria-label="Diagnostic records"] > li').length===2`);
      assert.deepEqual(batchC.diag.starts.map(({body})=>body),[{durationMinutes:15,maxRecords:250,reason:"Customer reports missing fixes"}]);
      assert.match(batchC.diag.starts[0].auth??"",/^Bearer /);
      assert.equal(await ev("!document.querySelector('form[aria-label=\"Start diagnostic capture\"]')"),true,"one capture at a time");
      await ev(`[...document.querySelectorAll('[aria-label="Trace view"] button')].find(b=>b.textContent==='HEX').click()`);
      await wait("HEX view",`[...document.querySelectorAll('[aria-label="Diagnostic records"] pre')].some(pre=>pre.textContent.startsWith('78 78 0D 01 XX XX'))`);
      assert.equal(await ev(`document.querySelector('[aria-label="Diagnostic records"] li[data-kind="error"]').innerText.includes('CRC-ITU check failed')`),true);
      for (const [width,height,theme] of [[1440,900,"dark"],[390,844,"light"]]) {
        await viewport(width,height); await setTheme(theme); await wait("diagnostics fits "+width,fits(width));
        await ev(diagPanel+".scrollIntoView({block:'start'})"); await shot(`reseller-diagnostics-${theme}-${width}`);
      }
      await viewport(1440,900); await setTheme("light");
      await ev(button("Stop Capture")+".click()");
      await wait("capture stopped",`${diagPanel}.innerText.includes('Stopped') && !${button("Stop Capture")}`);
      assert.deepEqual(batchC.diag.stops,["9"]);
      await ev(button("Export CSV")+".click()");
      for (let attempt=0; attempt<100 && !batchC.diag.exports.length; attempt++) await new Promise(resolve=>setTimeout(resolve,75));
      assert.deepEqual(batchC.diag.exports,["csv"]);
      assert.equal(await ev("!document.querySelector('[aria-label=\"GPS diagnostics\"] [role=alert]')"),true,"export completed without an error");
      // VEH-ON-BEHALF-01: archival on behalf needs explicit confirmation.
      await ev("document.getElementById('vehicle-tab-overview').click()");
      await wait("archive offered",button("Archive Vehicle")+"!==undefined");
      await ev(button("Archive Vehicle")+".click()");
      await wait("archive confirmation",`document.querySelector('dialog[open]')?.innerText.includes("Its tracker is removed with its history kept")`);
      await shot("reseller-vehicle-archive-light-1440");
      await ev(`[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent.trim()==="Archive Vehicle").click()`);
      await wait("vehicle archived",`!document.querySelector('dialog[open]') && document.querySelector('section[aria-label="Vehicle details"]').innerText.includes("Archived") && !`+button("Archive Vehicle"));
      assert.deepEqual(batchC.fleet.writes.at(-1).method+" "+batchC.fleet.writes.at(-1).path,"DELETE /api/reseller/vehicles/1");
      await go("/reseller/vehicles?tenantId=8");
      await wait("add vehicle offered",button("Add Vehicle")+"!==undefined");
      await ev(button("Add Vehicle")+".click()");
      await wait("vehicle add dialog","!!document.querySelector('dialog form[aria-label=\"Add customer vehicle\"]')");
      for (const [width,height,theme] of [[1440,900,"light"],[390,844,"dark"]]) {
        await viewport(width,height); await setTheme(theme); await wait("add vehicle dialog fits "+width,fits(width));
        await shot(`reseller-vehicle-add-${theme}-${width}`);
      }
      await viewport(1440,900);
      await setField('dialog input[name="name"]',"Dealer Pickup");
      await setField('dialog input[name="registrationNumber"]',"KHI-777");
      // UVW-13: the tracker, its SIM details and the map category are set in the same submission.
      await wait("onboarding tracker choices",`!!document.querySelector('dialog input[name="gpsMode"][value="existing"]:not([disabled])')`);
      await ev(`document.querySelector('dialog input[name="gpsMode"][value="existing"]').click()`);
      await wait("tracker select",`!!document.querySelector('dialog select[name="traccarDeviceId"]')`);
      await ev(`(()=>{const s=document.querySelector('dialog select[name="traccarDeviceId"]');s.value="55";s.dispatchEvent(new Event("change",{bubbles:true}));})()`);
      await wait("SIM fields for a tracker with a SIM",`!!document.querySelector('dialog input[name="simLabel"]')`);
      await setField('dialog input[name="simLabel"]',"Dealer SIM");
      await ev(`(()=>{const s=document.querySelector('dialog select[name="iconCategory"]');s.value="pickup";s.dispatchEvent(new Event("change",{bubbles:true}));})()`);
      await ev(`document.querySelector('dialog form[aria-label="Add customer vehicle"]').requestSubmit()`);
      await wait("added vehicle opened",at("/reseller/vehicles/77"));
      assert.deepEqual(batchC.resellerVehicleWrites[1],{method:"POST",body:{vehicle:{name:"Dealer Pickup",registrationNumber:"KHI-777",make:null,model:null},
        gps:{mode:"existing",traccarDeviceId:"55"},mapIcon:{category:"pickup"},sim:{customerLabel:"Dealer SIM"}}});
      // PO Decision 7: reseller search is scoped by the server to the reseller's customers and stock.
      await searchIn("Reseller Search","fixture");
      assert.equal(batchC.searches.at(-1).scope,"reseller");
      assert.deepEqual(await ev(`[...document.querySelectorAll('dialog[aria-label="Reseller Search"] [role=group]')].map(g=>g.getAttribute('aria-label'))`),
        ["Customers","Customer Vehicles"]);
      await shot("reseller-search-dark-1440");
      await ev(`[...document.querySelectorAll('dialog[aria-label="Reseller Search"] [role=option]')].find(o=>o.textContent.includes('Reseller customer fixture')).click()`);
      await wait("reseller search navigates",at("/reseller/customers/8")+` && !document.querySelector('dialog[aria-label="Reseller Search"]')?.open`);
      // Step 43.6: reseller GPS and SIM results open their list filtered by the tracker identifier.
      await wait("customer page loaded before searching",has("Customer Operations"));
      const resellerResult=async title=>{await searchIn("Reseller Search","tracker");
        await wait("reseller result "+title,`[...document.querySelectorAll('dialog[aria-label="Reseller Search"] [role=option]')].some(o=>o.textContent.includes(${JSON.stringify(title)}))`);
        await ev(`[...document.querySelectorAll('dialog[aria-label="Reseller Search"] [role=option]')].find(o=>o.textContent.includes(${JSON.stringify(title)})).click()`);};
      await resellerResult("Dealer GPS");
      await wait("GPS result filters GPS Inventory",`location.pathname==='/reseller/inventory' && new URLSearchParams(location.search).get('q')==='356938035640040'
        && [...document.querySelectorAll('main input')].some(i=>i.value==='356938035640040')`);
      await resellerResult("SNA stock 32");
      await wait("SIM result filters SIM Cards",`location.pathname==='/reseller/sims' && [...document.querySelectorAll('main input')].some(i=>i.value==='356938035640040')`);
      for (let tries=0; tries<40 && !batchC.resellerSimQueries.includes("356938035640040"); tries++) await new Promise(resolve=>setTimeout(resolve,100));
      assert.ok(batchC.resellerSimQueries.includes("356938035640040"),"the SIM list is requested with the identifier");
      await go("/reseller/customers/8");
      await wait("customer page again",has("Customer Operations"));

      // Decision 4: from the customer, the Reseller opens alerts and adds a rule; personal preferences are not offered.
      await ev(`[...document.querySelectorAll('main a')].find(a=>a.textContent.trim()==="Alerts & Geofences").click()`);
      await wait("reseller alerts",at("/reseller/customers/8/alerts")+" && "+has("Courier Van exceeded 90 km/h")+" && "+has("reseller administrator identity"));
      assert.equal(await ev(`[...document.querySelectorAll('nav[aria-label="Alert settings"] button')].map(b=>b.textContent.trim()).join("|")`),
        "Alert History|Incidents|Rules|Geofences");
      assert.equal(await ev(`document.querySelector('main a[href^="/alerts/events/"]')===null`),true);
      await ev(`[...document.querySelectorAll('nav[aria-label="Alert settings"] button')].find(b=>b.textContent.trim()==="Rules").click()`);
      await wait("rules tab",button("Add Rule")+"!==undefined");
      await ev(button("Add Rule")+".click()");
      await wait("rule form","document.querySelector('form fieldset input[required][maxlength=\"100\"]')!==null");
      await setField('form fieldset input[required][maxlength="100"]',"Dealer overspeed");
      await ev(`(()=>{const s=[...document.querySelectorAll('form fieldset select')][0];s.value="overspeed";s.dispatchEvent(new Event("change",{bubbles:true}));})()`);
      await wait("threshold field","document.querySelector('form fieldset input[max=\"500\"]')!==null");
      await ev(`document.querySelector('form fieldset').closest('form').requestSubmit()`);
      await wait("rule created",has("Alert rule created.")+" && "+has("Dealer overspeed"));
      assert.equal(resellerAlertWrites.length,1);
      assert.deepEqual([resellerAlertWrites[0].body.name,resellerAlertWrites[0].body.type],["Dealer overspeed","overspeed"]);
      assert.match(resellerAlertWrites[0].auth??"",/^Bearer /);
      for (const [width,height,theme] of [[1440,900,"light"],[390,844,"dark"]]) {
        await viewport(width,height); await setTheme(theme); await wait("reseller alerts fit "+width,fits(width)); await shot(`reseller-customer-alerts-${theme}-${width}`);
      }
      await viewport(1440,900);

      // Public, account-less share page: PIN, restricted projection, freshness and terminal states.
      for (const [route,expected] of [["/share#ended-token","expired or was revoked"],["/share#unknown-token","not valid"],["/share","not valid"]]) {
        await cdp("Page.navigate",{url:"about:blank"}); await go(route); await wait("public share state "+route,has(expected));
      }
      await cdp("Page.navigate",{url:"about:blank"});
      await go("/share#pin-token");
      await wait("PIN required","!!document.querySelector('form[aria-label=\"Enter PIN\"]')");
      await setField('form[aria-label="Enter PIN"] input[name="pin"]',"1111");
      await ev(`document.querySelector('form[aria-label="Enter PIN"]').requestSubmit()`);
      await wait("incorrect PIN","document.querySelector('[role=alert]')?.innerText.includes('Incorrect PIN')");
      await setField('form[aria-label="Enter PIN"] input[name="pin"]',"4321");
      await ev(`document.querySelector('form[aria-label="Enter PIN"]').requestSubmit()`);
      await wait("shared location",has("Live · updated 20 seconds ago")+" && "+has("19 km/h")+" && !!document.querySelector('.leaflet-marker-icon')");
      const publicText=await ev("document.body.innerText");
      for (const hidden of ["000101","SNA-101","Courier GPS","Fixture Admin","Sign Out"]) assert.ok(!publicText.includes(hidden),hidden);
      // FLT-35: the public share map offers the same four layers, with no credential involved.
      assert.deepEqual(await ev("[...document.querySelectorAll('[aria-label=\"Map layer\"] button')].map(b=>b.textContent)"),["Street","Satellite","Hybrid","Terrain"]);
      await ev(button("Satellite")+".click()");
      await wait("public share satellite","!!document.querySelector('.leaflet-tile[src*=\"/World_Imagery/MapServer/tile/\"]')");
      await ev(button("Street")+".click()");
      assert.ok(batchC.publicAuth.length>=4 && batchC.publicAuth.every(value=>value===null),JSON.stringify(batchC.publicAuth));
      for (const [width,height,theme] of [[1440,900,"light"],[390,844,"dark"]]) {
        await viewport(width,height);
        await ev(`document.documentElement.dataset.theme='${theme}'`);
        await wait("public share fits "+width,fits(width)); await shot(`public-share-${theme}-${width}`);
      }
      return;
    }
    if (process.env.SNA_UVW) {
      await go("/login");
      await loginPage();
      profiles.tenant={...profiles.tenant,customerType:"business",role:"tenant_admin",resellerSlug:null};
      await seed("tenant");
      await cdp("Emulation.setDeviceMetricsOverride",{width:1440,height:900,deviceScaleFactor:1,mobile:false});
      await go("/vehicles?vehicle=1");
      const clickSection = name => ev("[...document.querySelectorAll('nav[aria-label=\"Vehicle workspace sections\"] button')].find(button=>button.textContent===" + JSON.stringify(name) + ").click()");
      await wait("selected vehicle","document.querySelector('#vehicle-workspace-title')?.textContent==='Courier Van'");
      for (const theme of ["light","dark"]) {
        await ev(`(()=>{const select=document.querySelector('select[aria-label="Color theme"]');
          select.value='${theme}';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
        await wait("workspace theme",`document.documentElement.dataset.theme==='${theme}'`);
        const {data}=await cdp("Page.captureScreenshot",{format:"png"});
        fs.writeFileSync(path.join(process.env.SNA_UVW,`workspace-${theme}.png`),Buffer.from(data,"base64"));
      }
      tenantVehicles[0].gpsInstalledAt=new Date(Date.now()-600000).toISOString();
      customerReportMode="active";
      await clickSection("Trips & Playback");
      await wait("scoped report","document.querySelector('main tbody tr')?.innerText.includes('PKT')");
      assert.equal(reportRequests.at(-1).query.vehicleId,"1");
      assert.equal(reportRequests.at(-1).query.timezone,"Asia/Karachi");
      await ev("[...document.querySelectorAll('main button')].find(button=>button.textContent.trim()==='View Route').click()");
      const follow = "document.querySelector('.trip-playback-controls input[type=checkbox]')";
      await wait("playback default following",follow+".checked");
      await ev("document.querySelector('.leaflet-control-zoom-in').click()");
      await wait("manual zoom pauses follow","!"+follow+".checked");
      await ev(follow+".click()");
      await wait("follow enabled again",follow+".checked");
      // VEH-ICON-01 / WC-02: the vehicle icon is the playback marker, drawn above the start and end markers and rotated
      // only with a reliable recorded heading or the bearing of travel between two bridgeable fixes.
      const playbackIcon="document.querySelector('.trip-playback-icon')";
      const seekTo=value=>ev(`(()=>{const timeline=document.querySelector('[aria-label="Playback timeline"]');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(timeline,${value});
        timeline.dispatchEvent(new Event('input',{bubbles:true}));})()`);
      assert.equal(await ev(playbackIcon+".dataset.interpolated"),"false","the marker starts on the first recorded fix");
      await seekTo("Number(timeline.min)+60000");
      await wait("playback icon at a moving fix","document.querySelector('.trip-playback-readout').innerText.includes('2 of 4') && "+playbackIcon+"?.dataset.heading==='45'");
      assert.equal(await ev(playbackIcon+".dataset.icon"),"car","generic icon when no map icon is available");
      assert.equal(await ev(playbackIcon+".firstElementChild.style.transform"),"rotate(45deg)");
      assert.equal(await ev("getComputedStyle("+playbackIcon+".closest('.leaflet-marker-icon')).pointerEvents"),"none");
      await seekTo("timeline.max");
      await wait("seek reaches actual last fix","document.querySelector('.trip-playback-readout').innerText.includes('4 of 4') && "+playbackIcon+"?.dataset.interpolated==='false'");
      await clickSection("Installation History");
      await wait("installation history in Karachi","document.querySelector('[aria-label=\"Installation history\"]')?.innerText.includes('PKT')");
      await clickSection("Live Tracking");
      await wait("scoped tracking","document.querySelectorAll('.tracking-leaflet-marker').length===1");
      await wait("historical live trail","!!document.querySelector('.tracking-map path[stroke=\"#0891b2\"]')");
      await ev("document.querySelector('.tracking-map-caption .tracking-selection-notice button').click()");
      await wait("primary contact timestamps","document.querySelector('.tracking-vehicle-dialog[open]')?.innerText.includes('Last Updated') && document.querySelector('.tracking-vehicle-dialog[open]')?.innerText.includes('Last GPS Fix')");
      assert.equal(await ev("document.querySelector('.tracking-vehicle-dialog[open] details')?.open"),false);
      await ev("document.querySelector('.tracking-vehicle-dialog[open] summary').click()");
      await wait("expanded technical timing","document.querySelector('.tracking-vehicle-dialog[open] details[open]')?.innerText.includes('Server Receipt Time')");
      await ev("document.querySelector('.tracking-vehicle-dialog[open]').close()");

      for (const [width,height,theme] of [[768,1024,"light"],[390,844,"light"],[360,800,"dark"]]) {
        await cdp("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:false});
        await wait("responsive workspace width",`innerWidth===${width} && document.documentElement.scrollWidth<=${width}`);
        await ev(`(()=>{const select=document.querySelector('select[aria-label="Color theme"]');
          select.value='${theme}';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
        await wait("responsive workspace theme",`document.documentElement.dataset.theme==='${theme}'`);
        if(width<768){
          const {data}=await cdp("Page.captureScreenshot",{format:"png"});
          fs.writeFileSync(path.join(process.env.SNA_UVW,`workspace-mobile-${theme}.png`),Buffer.from(data,"base64"));
        }
      }
      await clickSection("Alerts");
      await wait("scoped alerts","document.querySelector('main').innerText.includes('Alert History')");
      await go("/tracking");
      await wait("fleet tracking ready","document.querySelectorAll('.tracking-leaflet-marker').length===1");
      await ev("document.querySelector('.tracking-roster-filters summary').click()");
      await ev(`(()=>{const input=document.querySelector('.tracking-filters input[type=number]');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'100');
        input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
      await wait("fresh speed range excludes roster rows","document.querySelector('.tracking-roster').innerText.includes('No vehicles match')");
      assert.equal(await ev("document.querySelectorAll('.tracking-leaflet-marker').length"),1,"roster speed filter preserves the map markers");
      await go("/vehicles?vehicle=999999&section=playback");
      await wait("unavailable vehicle","document.querySelector('main').innerText.includes('This vehicle is unavailable')");
      profiles.tenant={...profiles.tenant,customerType:"personal"};
      await seed("tenant");
      await go("/vehicles?vehicle=1&section=gps");
      await wait("personal GPS workspace","!!document.querySelector('#vehicle-workspace-title') && !!document.querySelector('[aria-label=\"GPS device details\"]')");
      return;
    }
    if (process.env.SNA_TZ01) {
      await go("/login");
      await loginPage();
      const auditRoute="/platform/audit?from=2026-12-18&to=2026-12-18";
      const auditDisplays=[];
      const reportDisplays=[];
      for (const [index, timezone] of ["UTC","Asia/Karachi","America/New_York","Asia/Dubai"].entries()) {
        await cdp("Emulation.setTimezoneOverride",{timezoneId:timezone});
        assert.equal(await ev("Intl.DateTimeFormat().resolvedOptions().timeZone"), timezone);
        await seed("platform");
        await go(auditRoute);
        await wait("Karachi audit fixture", "document.querySelector('.ds-audit-table tbody tr')?.innerText.includes('PKT')");
        assert.equal(auditFilters.fromInstant,"2026-12-17T19:00:00.000Z");
        assert.equal(auditFilters.until,"2026-12-18T19:00:00.000Z");
        auditDisplays.push(await ev("document.querySelector('.ds-audit-table tbody td').innerText"));
        const theme=index%2===0?"light":"dark";
        await ev(`(()=>{const select=document.querySelector('select[aria-label="Color theme"]');
          select.value='${theme}';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
        await wait("audit theme",`document.documentElement.dataset.theme==='${theme}'`);
        if(index<2){
          const {data}=await cdp("Page.captureScreenshot",{format:"png"});
          fs.writeFileSync(path.join(process.env.SNA_TZ01,`audit-${theme}.png`),Buffer.from(data,"base64"));
        }
        profiles.tenant={...profiles.tenant,customerType:"business",role:"tenant_admin",resellerSlug:null};
        await seed("tenant");
        customerReportMode="active";
        await go("/reports");
        const applyReports="[...document.querySelectorAll('main button')].find(button=>button.textContent.trim()==='Apply Filters')";
        await wait("report filters ready",`!!(${applyReports})`);
        await ev(`(${applyReports}).click()`);
        await wait("Karachi report fixture","document.querySelector('main tbody tr')?.innerText.includes('PKT')");
        assert.equal(reportRequests.at(-1).query.timezone,"Asia/Karachi");
        reportDisplays.push(await ev("document.querySelector('main tbody tr').innerText"));
      }
      assert.equal(new Set(auditDisplays).size,1);
      assert.equal(new Set(reportDisplays).size,1);
      return;
    }
    if(process.env.SNA_RESPONSIVE_A11Y){
      const directory=process.env.SNA_RESPONSIVE_A11Y;
      const results=[];
      const view=async(width,height)=>{
        await cdp("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:false});
        await wait("viewport",`innerWidth===${width} && innerHeight===${height}`);
      };
      const capture=async name=>{
        const {data}=await cdp("Page.captureScreenshot",{format:"png"});
        fs.writeFileSync(path.join(directory,name+".png"),Buffer.from(data,"base64"));
      };
      const theme=async value=>{
        await ev(`(()=>{const select=document.querySelector('select[aria-label="Color theme"]');
          select.value='${value}';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
        await wait("theme",`document.documentElement.dataset.theme==='${value}'`);
      };
      const keyboard=async(selector,key,code)=>{
        const control=`document.querySelector(${JSON.stringify(selector)})`;
        await wait("keyboard control visible",`!!${control}?.getClientRects().length`);
        await ev(control+".focus()");
        assert.ok(await ev(`document.activeElement===${control}`),selector);
        await cdp("Input.dispatchKeyEvent",{type:"keyDown",key,code:key,windowsVirtualKeyCode:code,
          text:key==="Enter"?"\r":undefined});
        await cdp("Input.dispatchKeyEvent",{type:"keyUp",key,code:key,windowsVirtualKeyCode:code});
      };
      const geometry=async(label,width,height,mode)=>{
        await cdp("Runtime.evaluate",{awaitPromise:true,expression:"new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))"});
        const metrics=await ev(`(()=>{
          const root=document.documentElement;
          const main=document.querySelector('.workspace-page main, main.auth-layout');
          const footer=document.querySelector('.workspace-page footer, .auth-footer');
          const overflow=root.scrollWidth>root.clientWidth+1
            ? [...document.querySelectorAll('body *')].filter(el=>el.getBoundingClientRect().right>root.clientWidth+1 &&
              !el.closest('.ds-table-frame,.overflow-x-auto,.leaflet-container')).slice(0,12).map(el=>[el.tagName,String(el.className)])
            : [];
          const title=document.querySelector('header nav [aria-current="page"]');
          return {viewport:root.clientWidth,document:root.scrollWidth,heading:!!main?.querySelector('h1'),overflow,
            titleFits:!title||title.scrollWidth<=title.clientWidth+1,
            footerFits:!footer||footer.getBoundingClientRect().right<=root.clientWidth+1};
        })()`);
        assert.ok(metrics.document<=metrics.viewport+1 && metrics.heading && metrics.footerFits,
          JSON.stringify({label,width,height,mode,metrics}));
        if(width<=360)assert.ok(metrics.titleFits,JSON.stringify({label,width,mode,metrics}));
        results.push({label,width,height,mode,...metrics});
      };
      const contrast=async label=>{
        const ratios=await ev(`(()=>{
          const shell=document.querySelector('.workspace-shell');
          const probe=document.createElement('span');
          shell.append(probe);
          const canvas=document.createElement('canvas');
          canvas.width=canvas.height=1;
          const context=canvas.getContext('2d');
          function luminance(color){
            probe.style.color=color;
            context.fillStyle=getComputedStyle(probe).color;
            context.fillRect(0,0,1,1);
            const [r,g,b]=[...context.getImageData(0,0,1,1).data].map(value=>{
              const s=value/255;
              return s<=.04045?s/12.92:((s+.055)/1.055)**2.4;
            });
            return .2126*r+.7152*g+.0722*b;
          }
          const ratio=(a,b)=>{
            const values=[a,b].map(luminance).sort((first,second)=>second-first);
            return (values[0]+.05)/(values[1]+.05);
          };
          const result={
            text:ratio('var(--ui-ink)','var(--ui-canvas)'),
            muted:ratio('var(--ui-muted)','var(--ui-panel)'),
            primary:ratio('white','var(--ui-action)'),
            focus:ratio('var(--ui-focus)','var(--ui-panel)')
          };
          probe.remove();
          return result;
        })()`);
        assert.ok(ratios.text>=4.5 && ratios.muted>=4.5 && ratios.primary>=4.5 && ratios.focus>=3,
          JSON.stringify({label,ratios}));
        results.push({label,contrast:ratios});
      };
      const layoutMatrix=[[320,480],[360,640],[390,844],[768,800],[1024,680],[1280,600],[1366,641],[1920,1080]];
      const roles=[
        ["platform","platform","/platform/resellers"],
        ["reseller","reseller","/reseller/customers"],
        ["business-admin","tenant","/vehicles","tenant_admin"],
        ["business-manager","tenant","/vehicles","manager"],
        ["business-viewer","tenant","/vehicles","viewer"],
        ["personal","tenant","/vehicles","tenant_admin"],
      ];
      await go("/login"); await loginPage();
      unreadCount=124;
      profiles.reseller={...profiles.reseller,slug:"fleetorbit"};
      for(const [label,type,route,role] of roles){
        if(role)profiles.tenant={...profiles.tenant,role,
          customerType:label==="personal"?"personal":"business",
          resellerSlug:label==="business-manager"?"fleetorbit":null};
        tenantBrand=label==="business-manager"?fixtureBrand("fleetorbit"):null;
        await seed(type); await go(route);
        await wait("workspace "+label,at(route)+" && !!document.querySelector('.workspace-page main h1')");
        for(const [width,height] of layoutMatrix)for(const mode of ["light","dark"]){
          await view(width,height); await theme(mode); await geometry(label,width,height,mode);
          if(width===390)await contrast(label+"-"+mode);
          if((width===390&&mode==="dark")||(width===1366&&mode==="light"))
            await capture(`${label}-${mode}-${width}`);
        }
        await view(320,480);
        await keyboard('[aria-label="Open sidebar"]',"Enter",13);
        await wait("drawer and initial focus","document.querySelector('.workspace-drawer').matches(':modal') && document.activeElement.getAttribute('aria-label')==='Close navigation'");
        await keyPress("Tab",9);
        await wait("tab stays in drawer","document.querySelector('.workspace-drawer').contains(document.activeElement)");
        await keyPress("Escape",27);
        await wait("drawer Escape focus return","!document.querySelector('.workspace-drawer').open && document.activeElement.getAttribute('aria-label')==='Open sidebar'");
        await keyboard('a[href="#workspace-content"]',"Enter",13);
        await wait("skip target focus","document.activeElement.id==='workspace-content'");
        if(type==="platform"){
          await go("/platform/connectivity");
          const lookup="document.querySelector('main form input[role=combobox]')";
          await wait("operator filter ready",`!!${lookup}`);
          await ev(`${lookup}.focus();${lookup}.click()`);
          await wait("operator results page","!![...document.querySelectorAll('[role=option]')].find(option=>option.textContent==='First Page Operator')");
          await ev("[...document.querySelectorAll('button')].find(b=>b.textContent==='Next Results').focus()");
          await keyPress("Escape",27);
          await wait("Escape from lookup pager restores focus",`document.activeElement===${lookup} && ${lookup}.getAttribute('aria-expanded')==='false'`);
          await geometry("platform-connectivity",320,480,"dark");
          // Batch D: the Data Import page (Batch C) is contained in both themes from 320 px to desktop,
          // and every control in it has an accessible name.
          await go("/platform/imports");
          await wait("data import page",at("/platform/imports")+" && !!document.querySelector('main h1') && !!document.querySelector('main select')");
          for(const [width,height] of [[320,480],[390,844],[768,800],[1366,641]])for(const mode of ["light","dark"]){
            await view(width,height); await theme(mode); await geometry("platform-data-import",width,height,mode);
          }
          await capture("platform-data-import-dark-1366");
          const unnamed=await ev(`[...document.querySelectorAll('main button, main select, main input:not([type=hidden]), main textarea, main a[href]')]
            .filter(el=>el.getClientRects().length)
            .filter(el=>!(el.getAttribute('aria-label')||el.getAttribute('aria-labelledby')||el.labels?.length||el.textContent.trim()||el.title))
            .map(el=>el.outerHTML.slice(0,120))`);
          assert.deepEqual(unnamed,[],"Data Import controls without an accessible name");
        }
        if(type==="tenant"){
          const bell='summary[aria-label^="Notifications"]';
          await wait("unread capped notification badge",`document.querySelector('${bell}')?.textContent.includes('99+')`);
          await keyboard(bell,"Enter",13);
          await wait("notification panel open","!!document.querySelector('details[open] .workspace-notification-panel')");
          await wait("notification content","document.querySelectorAll('.workspace-notification-panel li').length===5");
          assert.ok(await ev(`(()=>{const element=document.querySelector('.workspace-notification-panel'),panel=element.getBoundingClientRect();
            return panel.left>=0 && panel.right<=document.documentElement.clientWidth && panel.height>0 && panel.bottom<=innerHeight &&
              element.scrollWidth<=element.clientWidth && element.scrollHeight>element.clientHeight;})()`));
          await keyPress("Tab",9);
          await wait("notification history receives focus","document.activeElement.getAttribute('href')==='/notifications'");
          if(label==="business-manager")await capture("branded-manager-notifications-320");
          await keyPress("Escape",27);
          await wait("notification Escape focus return",`document.activeElement===document.querySelector('${bell}') && !document.activeElement.parentElement.open`);
        }
        if(label==="business-viewer"){
          assert.equal(await ev("[...document.querySelectorAll('main button')].some(b=>b.textContent.includes('Add Vehicle'))"),false);
        }
        if(label==="business-admin" || label==="personal"){
          await go("/tracking");
          await wait("tracking workspace",at("/tracking")+" && !!document.querySelector('.tracking-workspace h1')");
          await geometry(label+"-tracking",320,480,"dark");
          await capture(label+"-tracking-dark-320");
        }
        await clickLogout(); await loginPage();
      }
      await go("/accept-invitation"); await wait("invitation form","!!document.querySelector('#token')");
      for(const [width,height] of [[320,480],[360,640],[390,844],[1366,641]]){
        await view(width,height);
        for(const mode of ["light","dark"]){
          await ev(`[...document.querySelectorAll('.auth-theme button')].find(b=>b.textContent.trim().toLowerCase()==='${mode}').click()`);
          await wait("invitation theme",`document.documentElement.dataset.theme==='${mode}'`);
          await geometry("invitation",width,height,mode);
        }
      }
      await view(360,640);
      await ev(`(()=>{for(const [id,value] of [["token","invalid"],["password","fixture-password"],["confirmPassword","fixture-password"]]){
        const field=document.getElementById(id),proto=Object.getPrototypeOf(field);
        Object.getOwnPropertyDescriptor(proto,'value').set.call(field,value);
        field.dispatchEvent(new Event('input',{bubbles:true}));
      }})()`);
      await ev("document.querySelector('.auth-form').requestSubmit()");
      await wait("invalid invitation field is focused and described",`document.activeElement.id==='token' &&
        document.activeElement.getAttribute('aria-invalid')==='true' &&
        document.activeElement.getAttribute('aria-describedby').includes('invitation-error') &&
        document.querySelector('#invitation-error').textContent.includes('64-character')`);
      await capture("invitation-field-error-360");
      await view(390,844);
      await go("/r/fleetorbit/activate-admin");
      await wait("branded activation",at("/r/fleetorbit/activate-admin")+" && document.title==='fleetorbit | SNA Fleet Management' && !!document.querySelector('main h1')");
      await geometry("branded-activation",390,844,"dark");
      await capture("branded-activation-dark-390");
      fs.writeFileSync(path.join(directory,"viewport-metrics.json"),JSON.stringify(results,null,2));
      return;
    }
    if(process.env.SNA_BATCH_G_CONTINUATION){
      const directory=process.env.SNA_BATCH_G_CONTINUATION;
      const defaultIcons="document.querySelectorAll('link[data-default-favicon][rel=icon]').length===4";
      const brandedIcon="document.querySelector('link[rel=icon]')?.href.includes('/brands/fleetorbit/assets/favicon')";
      const capture=async name=>{
        const {data}=await cdp("Page.captureScreenshot",{format:"png"});
        fs.writeFileSync(path.join(directory,name+".png"),Buffer.from(data,"base64"));
      };
      await go("/login"); await loginPage();
      assert.ok(await ev(defaultIcons));
      const assets=await cdp("Runtime.evaluate",{awaitPromise:true,returnByValue:true,expression:`Promise.all(
        [...document.querySelectorAll('link[data-default-favicon],link[rel=apple-touch-icon]')].map(async link=>{
          const response=await fetch(link.href);
          const bitmap=await createImageBitmap(await response.blob());
          return [response.status,bitmap.width,bitmap.height,link.sizes.value];
        }))`});
      assert.deepEqual(assets.result.value,[[200,32,32,"32x32"],[200,16,16,"16x16"],[200,48,48,"48x48"],[200,192,192,"192x192"],[200,180,180,"180x180"]]);
      for(const mode of ["missing","invalid","valid"]){
        faviconFixture=mode;
        await go("/r/fleetorbit/login?favicon="+mode);
        await wait("branded login",`location.search==='?favicon=${mode}' && document.title==='fleetorbit | SNA Fleet Management'`);
        if(mode==="valid")await wait("decoded branded favicon",brandedIcon);
        else{
          await wait("custom favicon requested","performance.getEntriesByType('resource').some(entry=>entry.name.includes('/assets/favicon'))");
          assert.ok(await ev(defaultIcons));
        }
      }
      await go("/r/fleetorbit/activate-admin");
      await wait("branded activation favicon",at("/r/fleetorbit/activate-admin")+" && "+brandedIcon);
      await go("/login"); await wait("default branding",at("/login")+" && "+defaultIcons);
      tenantBrand={...fixtureBrand("fleetorbit"),display_name:"FleetOrbit"};
      profiles.tenant={...profiles.tenant,customerType:"business",resellerSlug:"fleetorbit",role:"tenant_admin"};
      await seed("tenant"); await go("/vehicles"); await wait("associated customer favicon",brandedIcon);
      await clickLogout(); await signedOut("/r/fleetorbit/login"); await wait("branded logout destination",brandedIcon);
      tenantBrand=null;
      profiles.tenant={...profiles.tenant,resellerSlug:null};
      await seed("tenant"); await go("/vehicles"); await wait("direct customer branding",at("/vehicles")+" && "+defaultIcons);
      await clickLogout(); await signedOut("/login");
      inventoryDevice={id:"10"};
      const routes=[
        ["platform","platform","/platform/resellers"],
        ["reseller","reseller","/reseller/inventory"],
        ["business","tenant","/vehicles"],
        ["personal","tenant","/vehicles"],
      ];
      for(const [workspace,kind,route] of routes){
        if(kind==="tenant")profiles.tenant={...profiles.tenant,customerType:workspace};
        await seed(kind); await go(route);
        await wait("workspace "+workspace,at(route)+" && !!document.querySelector('.workspace-content .ds-button')");
        if(workspace==="platform")await wait("reseller results","!!document.querySelector('.ds-results-stack .ds-pagination')");
        for(const [width,height] of [[1366,768],[390,844]])for(const theme of ["light","dark"]){
          await cdp("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:false});
          await ev(`(()=>{const select=document.querySelector('select[aria-label="Color theme"]');
            select.value='${theme}';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
          await wait("viewport and theme",`innerWidth===${width} && document.documentElement.dataset.theme==='${theme}'`);
          const metrics=await ev(`(()=>{
            const content=document.querySelector('.workspace-content');
            const nav=document.querySelector('.ds-results-stack .ds-pagination');
            if(!nav)return {fits:content.scrollWidth<=content.clientWidth};
            const table=document.querySelector('.ds-results-stack .ds-table-frame');
            const [previous,next]=[...nav.querySelectorAll('button')].filter(button=>/^(Previous|Next)$/.test(button.textContent));
            const create=[...document.querySelectorAll('button')].find(button=>button.textContent==='Add Reseller');
            return {fits:content.scrollWidth<=content.clientWidth, gap:nav.getBoundingClientRect().top-table.getBoundingClientRect().bottom,
              previousDisabled:previous.disabled,nextEnabled:!next.disabled,border:getComputedStyle(next).borderTopWidth,
              primary:create.dataset.variant, sameHeight:previous.offsetHeight===next.offsetHeight};
          })()`);
          assert.ok(metrics.fits,JSON.stringify({workspace,width,theme,metrics}));
          if(workspace==="platform")assert.deepEqual(metrics,{fits:true,gap:16,previousDisabled:true,nextEnabled:true,border:"1px",primary:"primary",sameHeight:true});
          await ev("window.scrollTo(0,0)");
          await capture(`${workspace}-${theme}-${width}x${height}`);
          if(workspace==="platform"){
            await ev("document.querySelector('.ds-results-stack .ds-pagination').scrollIntoView({block:'end'})");
            await capture(`platform-results-${theme}-${width}x${height}`);
          }
        }
        if(workspace==="platform"){
          await ev("[...document.querySelectorAll('.ds-pagination button')].find(button=>button.textContent==='Next').click()");
          await wait("pagination advanced","document.querySelector('.ds-pagination').textContent.includes('Page 2')");
        }
        await clickLogout(); await loginPage();
      }
      return;
    }
    if(process.env.SNA_SIDEBAR_REGRESSION){
      await go("/login");
      await loginPage();
      assert.equal(await ev("document.title"),"SNA Fleet Management","Generic login uses the SNA Fleet title");
      assert.equal(await ev("document.querySelector('link[rel=icon]').href.endsWith('/brand/sna-icon-32.png')"),true,"Generic login uses the SNA Fleet favicon");
      const faviconLoaded=await cdp("Runtime.evaluate",{expression:"new Promise(resolve=>{const image=new Image();image.onload=()=>resolve(true);image.onerror=()=>resolve(false);image.src='/brand/sna-icon-32.png';})",awaitPromise:true,returnByValue:true});
      assert.equal(faviconLoaded.result.value,true,"Default SNA favicon resource loads");
      const setTheme=async theme=>ev(`(()=>{const select=document.querySelector('select[aria-label="Color theme"]');
        if(select){select.value=${JSON.stringify(theme)};select.dispatchEvent(new Event('change',{bubbles:true}));}})()`);
      const view=(width,height=900)=>cdp("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:false});
      const exceptions=[];
      ws.addEventListener("message",event=>{
        const message=JSON.parse(event.data);
        if(message.method==="Runtime.exceptionThrown")exceptions.push(message.params.exceptionDetails.text);
      });
      const sidebar="document.querySelector('.workspace-sidebar')";
      const content="document.querySelector('.workspace-content')";
      const art=`getComputedStyle(${sidebar},'::before')`;
      const scenarios=[
        ["platform","platform","/platform/dashboard","/platform/vehicles"],
        ["reseller","reseller","/reseller/dashboard","/reseller/inventory"],
        ["business-admin","tenant","/dashboard","/vehicles","tenant_admin"],
        ["business-manager","tenant","/dashboard","/vehicles","manager"],
        ["business-viewer","tenant","/dashboard","/vehicles","viewer"],
        ["personal","tenant","/dashboard","/vehicles","tenant_admin"],
      ];
      const failures=[];
      for(const [label,kind,home,target,role] of scenarios){
        if(role)profiles.tenant={...profiles.tenant,role,customerType:label==="personal"?"personal":"business",resellerSlug:null};
        const storageType=kind==="tenant"?"tenant":kind;
        await view(1366,641);
        await seed(kind);
        await go(home);
        await wait(label+" sidebar ready",`!!${sidebar} && !!${sidebar}.querySelector('a[aria-current=page]')`);
        if(role){
          assert.equal(await ev(`!!${sidebar}.querySelector('a[href="/users"]')`),label==="business-admin");
          assert.equal(await ev(`!!${sidebar}.querySelector('a[href="/fleet"]')`),label!=="personal");
          assert.equal(await ev(`!!${sidebar}.querySelector('a[href="/billing"]')`),role==="tenant_admin");
        }
        for(const [width,height] of [[1366,641],[1092,512],[1024,480]]){
          await view(width,height);
          for(const theme of ["light","dark"]){
            await setTheme(theme);
            const result=await ev(`(()=>{const a=${sidebar},p=${art},r=a.getBoundingClientRect();
              return {width:r.width,paint:p.backgroundImage,content:p.content,pointer:p.pointerEvents,
                aligned:Math.abs(r.right-${content}.getBoundingClientRect().left)<=1,
                footer:a.querySelector('.workspace-sidebar-footer').getBoundingClientRect().bottom<=innerHeight+1};})()`);
            if(!result.paint.includes("fleet-highway")||result.content==="none")failures.push({label,theme,width,height,result});
            assert.ok(result.width>0 && result.aligned && result.footer,JSON.stringify({label,theme,width,height,result}));
            assert.equal(result.pointer,"none");
          }
          if(width===1092&&process.env.STEP435_SHELL_SCREENSHOTS){
            const shot=await cdp("Page.captureScreenshot",{format:"png"});
            fs.writeFileSync(path.join(process.env.STEP435_SHELL_SCREENSHOTS,`sidebar-${label}-compact-dark.png`),Buffer.from(shot.data,"base64"));
          }
        }
        assert.equal(await ev(`(()=>{const a=${sidebar},nav=a.querySelector('nav');
          const footer=a.querySelector('.workspace-sidebar-footer'),top=footer.getBoundingClientRect().top;
          if(nav.scrollHeight<=nav.clientHeight)return true;
          nav.scrollTop=nav.scrollHeight;
          const result=nav.scrollTop>0 && footer.getBoundingClientRect().top===top;
          nav.scrollTop=0;
          return result;})()`),true,label+" sidebar navigation scrolls independently");
        const toggle=label=>`document.querySelector('button[aria-label="${label} sidebar"]')`;
        await ev(toggle("Collapse")+".click()");
        await wait(label+" collapsed",`${sidebar}.closest('.workspace-shell').dataset.collapsed==='true'`);
        await ev(toggle("Expand")+".click()");
        await ev(`${sidebar}.querySelector('a[href="${target}"]').click()`);
        await wait(label+" module selection",at(target)+` && ${sidebar}.querySelector('a[aria-current=page]')?.getAttribute('href')===${JSON.stringify(target)}`);
        await view(390,844);
        await wait(label+" mobile navigation",`!!document.querySelector('button[aria-label="Open sidebar"]')?.getClientRects().length`);
        await ev("document.querySelector('button[aria-label=\"Open sidebar\"]').click()");
        await wait(label+" drawer open","!!document.querySelector('.workspace-drawer[open]')");
        await keyPress("Escape",27);
        await wait(label+" drawer closes","!document.querySelector('.workspace-drawer[open]') && document.activeElement?.getAttribute('aria-label')==='Open sidebar'");
      }
      assert.deepEqual(failures,[],"Expanded desktop sidebar artwork must survive short desktop layouts");
      assert.deepEqual(exceptions,[],"No uncaught browser exceptions during dedicated sidebar verification");
      return;
    }
    const protectedPaths={tenant:"/reports",reseller:"/reseller/inventory",platform:"/platform/alerts"};
    await go("/login");await loginPage();
    if(process.env.STEP435_AUTH_VISUAL){
      const directory=process.env.STEP435_AUTH_VISUAL;
      const captures=[];
      const queryButton=text=>`[...document.querySelectorAll('.auth-layout button')].find(button=>button.textContent.trim()===${JSON.stringify(text)})`;
      const selectTheme=async name=>{
        await ev(queryButton(name)+".click()");
        if(name!=="System")await wait("theme applied",`document.documentElement.dataset.theme==='${name.toLowerCase()}'`);
      };
      const capture=async name=>{
        await cdp("Runtime.evaluate",{expression:"new Promise(resolve=>setTimeout(resolve,125))",awaitPromise:true});
        const {data}=await cdp("Page.captureScreenshot",{format:"png"});
        fs.writeFileSync(path.join(directory,`${name}.png`),Buffer.from(data,"base64"));
      };
      const setField=(id,value)=>ev(`(()=>{const input=document.getElementById('${id}');
        const proto=input instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto,'value').set.call(input,${JSON.stringify(value)});
        input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
      const viewport=async(width,height)=>{
        await cdp("Emulation.setDeviceMetricsOverride",{width,height,mobile:false,deviceScaleFactor:1});
        await wait("viewport applied",`innerWidth===${width} && innerHeight===${height}`);
      };
      const canvas="document.querySelector('.auth-globe canvas')";
      // Compare canvas pixels in Chrome instead of transferring full PNG data over CDP.
      const frame=`(() => {
        const pixels = ${canvas}.getContext("2d").getImageData(0, 0, ${canvas}.width, ${canvas}.height).data;
        let hash = 0;
        for (let i = 0; i < pixels.length; i += 17) hash = (Math.imul(hash, 31) + pixels[i]) | 0;
        return hash;
      })()`;
      await viewport(1366,641);
      await wait("globe canvas",`!!${canvas} && ${canvas}.width>300`);
      const startingFrame=await ev(frame);
      await capture("globe-frame-1");
      await wait("globe animation",`${frame}!==${JSON.stringify(startingFrame)}`);
      await capture("globe-frame-2");
      const drawTiming=await cdp("Runtime.evaluate",{awaitPromise:true,returnByValue:true,expression:`new Promise(resolve=>{
        const ctx=${canvas}.getContext('2d'),original=ctx.clearRect,frames=[];
        ctx.clearRect=function(...args){frames.push(performance.now());return original.apply(this,args);};
        setTimeout(()=>{ctx.clearRect=original;resolve({frames:frames.length,elapsedMs:Math.round(frames.at(-1)-frames[0])});},1100);
      })`});
      assert.ok(drawTiming.result.value.frames>=10);
      await cdp("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]});
      await new Promise(resolve=>setTimeout(resolve,150));
      const still=await ev(frame);
      await new Promise(resolve=>setTimeout(resolve,160));
      assert.equal(await ev(frame),still);
      await capture("reduced-motion");
      await cdp("Emulation.setEmulatedMedia",{features:[]});
      await wait("motion restored",`!matchMedia("(prefers-reduced-motion: reduce)").matches`);
      const globePoint=await ev(`(()=>{const r=${canvas}.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
      await cdp("Input.dispatchMouseEvent",{type:"mouseMoved",...globePoint});
      await cdp("Input.dispatchMouseEvent",{type:"mousePressed",...globePoint,button:"left",buttons:1,clickCount:1});
      await wait("native globe pointer capture",`${canvas}.hasPointerCapture(1)`);
      const beforeDrag=await ev(frame);
      await cdp("Input.dispatchMouseEvent",{type:"mouseMoved",x:globePoint.x+120,y:globePoint.y+20,buttons:1});
      await wait("globe redraws during native drag",`${frame}!==${beforeDrag}`);
      const afterDrag=await ev(frame);
      await cdp("Input.dispatchMouseEvent",{type:"mouseReleased",x:globePoint.x+120,y:globePoint.y+20,button:"left",clickCount:1});
      await wait("globe resumes",`${frame}!==${JSON.stringify(afterDrag)}`);
      await ev(`Object.defineProperty(document,"hidden",{configurable:true,value:true});
        document.dispatchEvent(new Event("visibilitychange"));`);
      const hiddenFrame = await ev(frame);
      await new Promise(resolve => setTimeout(resolve, 220));
      assert.equal(await ev(frame), hiddenFrame);
      await ev(`delete document.hidden; document.dispatchEvent(new Event("visibilitychange"));`);
      await wait("globe resumes after visibility change", `${frame}!==${hiddenFrame}`);
      const routes=[
        ["personal","/login"],["business","/login"],["platform","/platform/login"],["reseller","/reseller/login"],
        ["branded-personal","/r/tracknova/login"],["branded-business","/r/tracknova/login"],["branded-reseller","/r/tracknova/reseller/login"],
        ["hostname",origin.replace("127.0.0.1","fleet.example.test")+"/login"],
        ["invitation","/accept-invitation"],["branded-invitation","/r/tracknova/accept-invitation"],
        ["activation","/r/tracknova/activate-admin"]
      ];
      await cdp("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]});
      for(const [name,route] of routes){
        await go(route);
        const activation=/invitation|activation/.test(name);
        await wait("auth form "+name,`!!document.querySelector('#${activation?"token":"email"}')`);
        if(name.startsWith("branded")||name==="activation")await wait("branded", "document.title==='tracknova | SNA Fleet Management'");
        if(name==="hostname")await wait("hostname branding","document.title==='Alpha domain | SNA Fleet Management'");
        if(name.endsWith("business"))await ev(queryButton("Business")+".click()");
        assert.equal(await ev("!!document.querySelector('#tenantSlug')"),/business|reseller/.test(name));
        assert.equal(await ev("document.querySelector('#password').type"),"password");
        const sizes=name==="business"||name==="activation"?
          [[360,800],[390,844],[768,1024],[1024,768],[1280,720],[1366,641],[1366,768],[1440,900],[1672,941],[1920,1080]]:[[390,844],[1366,641]];
        for(const [width,height] of sizes)for(const theme of ["Light","Dark"]){
          await viewport(width,height);await selectTheme(theme);
          await wait("canvas rendered",`!!${canvas} && ${canvas}.width>0`);
          const metrics=await ev(`(()=>{const box=document.querySelector('button[type=submit]').getBoundingClientRect();
            return {width:innerWidth,height:innerHeight,clientWidth:document.documentElement.clientWidth,docWidth:document.documentElement.scrollWidth,
              docHeight:document.documentElement.scrollHeight,submitBottom:Math.round(box.bottom)};})()`);
          assert.ok(metrics.docWidth<=metrics.clientWidth,JSON.stringify({name,theme,...metrics}));
          if(width===1366&&name==="business")assert.ok(metrics.submitBottom<=height,JSON.stringify(metrics));
          captures.push({name,theme,...metrics});
          if (width === 390 || width === 1366 && height === 641 ||
            name === "business" && [360,768,1366,1440,1672,1920].includes(width)) {
            await capture(`${name}-${theme.toLowerCase()}-${width}x${height}`);
          }
        }
      }
      await viewport(1366,641);
      for (const theme of ["Light", "Dark"]) {
        for (const [name, longitude, vertical] of [
          ["africa-europe", 24, 0], ["asia", 100, 0], ["americas", -86, 0],
          ["pacific", 170, 0], ["atlantic", -42, 0], ["indian", 75, 0],
          ["upper", 35, 200], ["lower", 35, -200],
        ]) {
          await cdp("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]});
          const view = `${name}-${theme.toLowerCase()}`;
          await go(`/login?globe-view=${view}`);
          await wait("orientation page", `location.search === "?globe-view=${view}" && !!document.querySelector("#email")`);
          await selectTheme(theme);
          await wait("orientation canvas",`!!${canvas} && ${canvas}.width>300`);
          await cdp("Emulation.setEmulatedMedia",{features:[]});
          const before = await ev(frame);
          // Seed the viewing angle in the fixture. The hardware-style drag above
          // separately checks native pointer capture and animation resumption.
          await ev(`(() => {
            const element = ${canvas};
            element.setPointerCapture = () => {};
            const pointer = {pointerId: 42, isPrimary: true, button: 0};
            element.dispatchEvent(new PointerEvent("pointerdown", pointer));
            element.dispatchEvent(new PointerEvent("pointermove", {
              ...pointer, clientX: ${(46 - longitude) * Math.PI / 180 / .009}, clientY: ${vertical},
            }));
          })()`);
          assert.notEqual(await ev(frame), before, name);
          await capture(`globe-${view}`);
        }
      }
      for(const shape of ["wide","tall"]){
        await viewport(390,844);
        await go("/r/auth-asset-"+shape+"/login");await loginPage();
        await wait("long brand and logo resolved","document.title.startsWith('International Fleet') && document.querySelector('.auth-reseller-logo img')?.naturalWidth>0");
        await wait("brand globe rendered",`!!${canvas} && ${canvas}.width>0`);
        for(const theme of ["Light","Dark"]){
          await selectTheme(theme);
          assert.ok(await ev("document.documentElement.scrollWidth<=innerWidth"));
          await capture(`logo-${shape}-${theme.toLowerCase()}-390x844`);
        }
      }
      await viewport(1366,641);
      await go("/login");await loginPage();
      await setField("password","synthetic-password");
      await ev("document.querySelector('#password').focus()");
      await keyPress("Tab",9);
      assert.equal(await ev("document.activeElement.getAttribute('aria-label')"),"Show Password");
      assert.equal(await ev("document.activeElement.matches(':focus-visible')"),true);
      await cdp("Input.dispatchKeyEvent",{type:"keyDown",key:" ",code:"Space",text:" ",windowsVirtualKeyCode:32});
      await cdp("Input.dispatchKeyEvent",{type:"keyUp",key:" ",code:"Space",windowsVirtualKeyCode:32});
      await wait("keyboard password reveal","document.querySelector('#password').type==='text'");
      await selectTheme("Light");
      assert.equal(await ev("document.querySelector('#password').value"),"synthetic-password");
      await cdp("Page.reload");await loginPage();
      assert.equal(await ev("document.documentElement.dataset.theme"),"light");
      await setField("email","auth-error@example.test");
      await setField("password","synthetic-password");
      await ev("document.querySelector('.auth-form').requestSubmit()");
      await wait("login busy","document.querySelector('.auth-form').getAttribute('aria-busy')==='true' && document.querySelector('.auth-primary').disabled");
      await capture("login-loading-light");
      await wait("login error","document.querySelector('.auth-error')?.textContent==='Invalid credentials.'");
      await capture("login-error-light");
      await selectTheme("Dark");await capture("login-error-dark");
      await ev(`(()=>{const ctx=${canvas}.getContext('2d'),original=ctx.clearRect;
        window.__authOldDraws=0;ctx.clearRect=function(...args){window.__authOldDraws++;return original.apply(this,args);};})()`);
      await ev("document.querySelector('.auth-links a[href=\"/platform/login\"]').click()");
      await wait("old globe unmounted",at("/platform/login")+" && !!document.querySelector('#email')");
      const detachedDrawCount=await ev("window.__authOldDraws");
      await new Promise(resolve=>setTimeout(resolve,180));
      assert.equal(await ev("window.__authOldDraws"),detachedDrawCount);
      await go("/r/tracknova/activate-admin#token="+"a".repeat(64));
      await wait("token consumed into form","document.querySelector('#token')?.value.length===64 && !location.hash");
      await setField("password","synthetic-activation-password");
      await setField("confirmPassword","synthetic-mismatched-password");
      await ev("document.querySelector('.auth-form').requestSubmit()");
      await wait("password validation","document.querySelector('.auth-error')?.textContent==='Passwords do not match.'");
      await ev("document.querySelector('#token').style.color='transparent'");
      await capture("activation-validation-dark");
      await setField("confirmPassword","synthetic-activation-password");
      await ev("document.querySelector('.auth-form').requestSubmit()");
      await wait("activation success","document.querySelector('#auth-heading')?.textContent==='Account Activated'");
      await capture("activation-success-dark");await selectTheme("Light");await capture("activation-success-light");
      await ev("window.__authGetContext=HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext=function(){return null;}");
      await ev(queryButton("Continue to Reseller Login")+".click()");await loginPage();
      await wait("globe context fallback","!!document.querySelector('.auth-globe[data-fallback]') && !document.querySelector('.auth-globe canvas')");
      await capture("context-fallback");
      await ev("HTMLCanvasElement.prototype.getContext=window.__authGetContext; delete window.__authGetContext;");
      await selectTheme("System");
      await cdp("Emulation.setEmulatedMedia",{features:[{name:"prefers-color-scheme",value:"dark"}]});
      await wait("system theme","document.documentElement.dataset.theme==='dark'");
      await cdp("Emulation.setEmulatedMedia",{features:[]});
      await go("/accept-invitation#token="+"b".repeat(64));
      await wait("customer invitation token consumed","document.querySelector('#token')?.value.length===64 && !location.hash");
      await setField("password","synthetic-invitation-password");
      await setField("confirmPassword","synthetic-invitation-password");
      await ev("document.querySelector('.auth-form').requestSubmit()");
      await wait("customer invitation success","document.querySelector('#auth-heading')?.textContent==='Account Activated'");
      for (const theme of ["Light","Dark"]) {
        await selectTheme(theme);
        await capture(`invitation-success-${theme.toLowerCase()}`);
      }
      await cdp("Emulation.clearDeviceMetricsOverride");
      await go("/login");await loginPage();
      fs.writeFileSync(path.join(directory,"metrics.json"),JSON.stringify({captures,drawTiming:drawTiming.result.value},null,2));
    }
    const platformLoginLink="Boolean(document.querySelector('main a[href=\"/platform/login\"]'))";
    assert.equal(await ev(platformLoginLink),true);
    if(process.env.SNA_AUTH_BRANDING){
      const custom="http://fleet.example.test:"+server.address().port;
      const submit="document.querySelector('.auth-primary')";
      for(const path of ["/login/","/LOGIN","/Reseller/Login/"]){
        await go(custom+path);await loginPage();
        await wait("alias keeps verified brand","document.title==='Alpha domain | SNA Fleet Management' && !"+submit+".disabled");
        assert.equal(await ev(platformLoginLink),false);
      }
      for(const path of ["/r/unknown-brand/login","/r/invalid_slug/login"]){
        await go(custom+path);await loginPage();
        await wait("invalid branded address","document.querySelector('.auth-error')?.textContent.includes('unavailable')");
        assert.equal(await ev(submit+".disabled && !"+platformLoginLink),true);
      }
      hostLookup="slow";
      await go(custom+"/login");await loginPage();
      await wait("pending context blocks sign in",submit+".disabled && "+`document.querySelector('[role=status]')?.textContent.includes('Checking sign-in context')`);
      await ev("document.querySelector('.auth-form').dispatchEvent(new SubmitEvent('submit',{bubbles:true,cancelable:true}))");
      assert.equal(await ev(`sessionStorage.getItem('${storageKey}')`),null);
      await wait("resolved context enables sign in","document.title==='Alpha domain | SNA Fleet Management' && !"+submit+".disabled");
      hostLookup="fail";
      await cdp("Page.reload");
      await wait("lookup error is recoverable",submit+".disabled && document.querySelector('[role=alert]')?.textContent.includes('Unable to verify')");
      hostLookup="ready";
      await ev(`[...document.querySelectorAll('button')].find(b=>b.textContent==='Retry Branding Lookup').click()`);
      await wait("context retry succeeds","document.title==='Alpha domain | SNA Fleet Management' && !"+submit+".disabled");
      hostLookup="slow";
      await go(custom+"/r/unknown-brand/login");await loginPage();
      await wait("branded lookup pending",submit+".disabled");
      await ev("document.querySelector('.auth-links a').click()");
      await wait("SPA route ignores obsolete reseller lookup",at("/login")+" && document.title==='Alpha domain | SNA Fleet Management' && !"+submit+".disabled");
      await go(custom+"/platform/login");await loginPage();
      await new Promise(resolve=>setTimeout(resolve,1050));
      assert.equal(await ev("document.title==='SNA Fleet Management' && !"+submit+".disabled"),true);
      hostLookup="ready";
      await go("/r/tracknova/activate-admin#token="+"a".repeat(64));
      await wait("activation context ready",`document.querySelector('#token')?.value.length===64 && !location.hash && !${submit}.disabled`);
      await ev(`(()=>{for(const id of ['password','confirmPassword']){
        const input=document.getElementById(id);
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'synthetic-activation-password');
        input.dispatchEvent(new Event('input',{bubbles:true}));}})()`);
      await ev("document.querySelector('.auth-form').requestSubmit()");
      await wait("activation confirmation","document.querySelector('#auth-heading')?.textContent==='Account Activated'");
      await ev(submit+".click()");
      await wait("branded reseller continuation",at("/r/tracknova/reseller/login")+" && document.querySelector('#tenantSlug')?.value==='tracknova'");
      await cdp("Page.reload");
      await wait("branded continuation on reload","document.querySelector('#tenantSlug')?.value==='tracknova' && document.title==='tracknova | SNA Fleet Management'");
      await go("/login");await loginPage();
    }
    await go("/platform/alerts");await wait("platform guard",at("/platform/login"));
    await go("/reseller/inventory");await wait("reseller guard",at("/reseller/login"));
    await loginPage();
    assert.equal(await ev("document.querySelector('#tenantSlug').value"),"");
    await go("/reports");await signedOut("/login");
    const clickLoginLink=label=>ev(`[...document.querySelectorAll('a')].find(a=>a.textContent.trim()===${JSON.stringify(label)}).click()`);
    for(const slug of ["tracknova","fleetorbit"]){
      const customerPath=`/r/${slug}/login`,adminPath=`/r/${slug}/reseller/login`;
      await go(customerPath);
      await wait("customer branding "+slug,`document.title===${JSON.stringify(slug+" | SNA Fleet Management")}`);
      await wait("favicon for "+slug,slug==="fleetorbit"
        ? "document.querySelector('link[rel=icon]').href.includes('/brands/fleetorbit/assets/favicon')"
        : "document.querySelector('link[rel=icon]').href.endsWith('/brand/sna-icon-32.png')");
      assert.equal(await ev(platformLoginLink),false);
      await wait("branded administrator link "+slug,`!!document.querySelector('a[href="${adminPath}"]')`);
      await clickLoginLink("Reseller Administrator Login");
      const brandedAdmin=at(adminPath)+` && document.title===${JSON.stringify(slug+" | SNA Fleet Management")} &&
        document.querySelector('#tenantSlug')?.value===${JSON.stringify(slug)}`;
      await wait("branded reseller login "+slug,brandedAdmin);
      await cdp("Page.reload");
      await wait("branded reseller login after reload "+slug,brandedAdmin);
      assert.equal(await ev(platformLoginLink),false);
      for(const [theme,expected] of [["light","light"],["dark","dark"],["system","dark"]]){
        await cdp("Emulation.setEmulatedMedia",{features:[{name:"prefers-color-scheme",value:"dark"}]});
        await ev(`[...document.querySelectorAll('.auth-theme-options button')].find(
          button=>button.textContent.trim().toLowerCase()===${JSON.stringify(theme)}).click()`);
        assert.equal(await ev("document.documentElement.dataset.theme"),expected);
        assert.equal(await ev("document.querySelector('.reseller-branded').style.getPropertyValue('--brand-primary')"),
          slug==="tracknova"?"#184c76":"#79257a");
        const logo=expected==="dark"?"dark-logo":"logo";
        assert.equal(await ev(`[...document.images].some(img=>img.getAttribute('src').endsWith(${JSON.stringify(`/brands/${slug}/assets/${logo}`)}) &&
          getComputedStyle(img).display!=='none')`),true);
      }
      await ev("history.back()");
      await wait("back to fleet login "+slug,at(customerPath));
      await ev("history.forward()");
      await wait("forward to reseller login "+slug,brandedAdmin);
      await clickLoginLink("Switch to Fleet Login");
      await wait("switch to fleet login "+slug,at(customerPath));
    }
    for(const [type,slug,customerType,destination] of [
      ["tenant",null,"personal","/login"],["tenant",null,"business","/login"],["platform",null,null,"/login"],
      ["tenant","alpha","personal","/r/alpha/login"],["tenant","alpha","business","/r/alpha/login"],
      ["reseller","alpha",null,"/r/alpha/login"],["tenant","beta","personal","/r/beta/login"],
    ]){
      if(type==="tenant")Object.assign(profiles.tenant,{resellerSlug:slug,customerType});
      await seed(type);await go(protectedPaths[type]);await clickLogout();await signedOut(destination);
      if(type==="reseller"){
        assert.equal(await ev("document.querySelector('#tenantSlug').value"),"alpha");
        await cdp("Page.reload");await loginPage();
        assert.equal(await ev("document.querySelector('#tenantSlug').value"),"alpha");
      }
    }
    // AUTODEV-03 root cause of the intermittent "authenticated shell" failure above: the stored-session cleanup re-ran on
    // every in-app navigation and could delete a session stored just after sign-out. An in-app navigation from the
    // signed-out login page must leave stored data alone; this reproduces that deterministically.
    await go("/login");await loginPage();
    await seed("tenant");
    const seeded=await ev(`sessionStorage.getItem('${storageKey}')`);
    await ev(`[...document.querySelectorAll('a')].find(a=>a.textContent.trim()==='Platform Administrator Login').click()`);
    await wait("in-app navigation to platform login",at("/platform/login"));
    await ev("new Promise(resolve=>setTimeout(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)),50))");
    assert.equal(await ev(`sessionStorage.getItem('${storageKey}')`),seeded,"an in-app navigation deleted the stored session");
    await ev(`sessionStorage.removeItem('${storageKey}')`);
    Object.assign(profiles.tenant,{resellerSlug:"alpha",customerType:"business"});
    await go("/login");await loginPage();
    await ev(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Business').click()`);
    const submitBusiness=async()=>{
      for (const [selector,value] of [["#tenantSlug","fixture-business"],["#email","fixture@example.test"],["#password","fixture-password"]]){
        await ev(`(()=>{const el=document.querySelector('${selector}');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));})()`);
      }
      await ev("document.querySelector('form button[type=submit]').click()");
    };
    await submitBusiness();
    await clickLogout();await signedOut("/r/alpha/login");
    assert.equal(submittedReseller,undefined);
    for (const credential of [token(1),"invalid-token",valid()]){
      rejectRestore=credential!=="invalid-token";
      await seed("tenant",credential,{resellerSlug:"alpha"});
      await go("/reports");await signedOut("/r/alpha/login");
    }
    rejectRestore=false;
    await seed("tenant",token(Math.floor(Date.now()/1000)+3),{resellerSlug:"alpha"});
    await go("/reports");await wait("session restored before expiration","!!"+accountMenu);
    await signedOut("/r/alpha/login");
    await seed("tenant",token(1),{resellerSlug:"//outside.example"});
    await go("/reports");await signedOut("/login");
    await seed("reseller");await go("/reseller/inventory");
    await wait("reseller shell","!!"+accountMenu);
    rejectRestore=true;
    await ev("window.dispatchEvent(new Event('focus'))");
    await signedOut("/r/alpha/login");
    await cdp("Page.reload");await loginPage();
    assert.equal(await ev(`sessionStorage.getItem('${storageKey}')`),null);
    rejectRestore=false;
    const domainOrigin="http://fleet.example.test:"+server.address().port;
    await go(domainOrigin+"/reseller/login");
    await wait("custom domain reseller context","document.title==='Alpha domain | SNA Fleet Management' && document.querySelector('#tenantSlug')?.value==='alpha'");
    await go(domainOrigin+"/login");
    await wait("domain context",at("/login")+" && document.title==='Alpha domain | SNA Fleet Management' && !!document.querySelector('.auth-account-types')");
    assert.equal(await ev(platformLoginLink),false);
    await ev(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Business').click()`);
    await submitBusiness();
    await clickLogout();await signedOut("/r/alpha/login");
    assert.equal(submittedReseller,"alpha");
    assert.equal(await ev("location.hostname"),"fleet.example.test");
    await go("/login");
    await loginPage();
    await seed("platform");
    await go("/platform/customers");
    await wait("platform customer directory",`!![...document.querySelectorAll('main a')].find(a=>a.textContent.trim()==='Create Customer')`);
    assert.equal(await ev("!!document.querySelector('aside a[href=\"/platform/tenants/new\"]')"),false,"Create Customer is not a separate Platform sidebar destination");
    await ev(`[...document.querySelectorAll('main a')].find(a=>a.textContent.trim()==='Create Customer').click()`);
    await wait("platform customer creation route","location.pathname==='/platform/tenants/new'");
    await wait("platform customer creation back link","!!document.querySelector('main a[href=\"/platform/customers\"]')");
    const customerBackHref=await ev(`document.querySelector('main a[href="/platform/customers"]')?.getAttribute('href')`);
    assert.equal(customerBackHref,"/platform/customers","Customer creation Back link uses the canonical directory");
    await ev(`[...document.querySelectorAll('main a')].find(a=>a.textContent.includes('Back to Customer Directory')).click()`);
    await wait("platform customer directory after back","location.pathname==='/platform/customers'");
    assert.equal(await ev("!!document.querySelector('aside a[href=\"/platform/customers\"][aria-current=\"page\"]')"),true,"Customers remains the active Platform parent module");
    await go("/platform/devices");
    const button = (label) => `[...document.querySelectorAll('button')].find(b=>b.textContent.trim().toLowerCase()===${JSON.stringify(label.toLowerCase())})`;
    await wait("inventory loaded", "!!" + button("New device"));
    assert.equal(await ev("!!document.querySelector('main a[href=\"/platform/dashboard\"]')"),false,"Device inventory must not show a redundant dashboard back link");
    assert.equal(await ev("!!document.querySelector('.device-inventory-filters')"),true,"Device inventory filters use the responsive inventory filter region");
    assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth"),true,"Device inventory page is contained at its initial desktop width");
    await ev(button("New device") + ".click()");
    await ev(`(()=>{const el=document.querySelector('input[name="uniqueId"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'000-browser-fixture');el.dispatchEvent(new Event('input',{bubbles:true}));el.form.requestSubmit();})()`);
    const has = (label) => "document.body.innerText.includes(" + JSON.stringify(label) + ")";
    await wait("registration pending", `[...document.querySelectorAll('dd[role=status]')].some(d=>d.textContent==='Pending')`);
    assert.equal(await ev(button("Allocate to Customer")+"?.disabled"),true);
    await wait("registration processing", `[...document.querySelectorAll('dd[role=status]')].some(d=>d.textContent==='Processing')`);
    await wait("registration failure", has("Traccar is unavailable."));
    await ev(button("Retry provisioning")+".click()");
    await wait("provisioned after retry", has("Provisioned"));
    await wait("mapping verification control", "!!"+button("Verify existing mapping"));
    await wait("adaptive inventory master table","!!document.querySelector('.ds-device-table')");
    assert.equal(await ev("!!document.querySelector('.ds-device-table')"),true,"GPS inventory uses the shared structured desktop table");
    assert.equal(await ev('[...document.querySelectorAll("th")].some(th=>th.textContent==="Device")'),true,"GPS inventory exposes structured device heading");
    await ev(`[...document.querySelectorAll('summary')].find(summary=>summary.textContent==='Provisioning Attempt History')?.click()`);
    await wait("provisioning history open","!![...document.querySelectorAll('details[open]')].find(d=>d.querySelector('summary')?.textContent==='Provisioning Attempt History')");
    for (const [theme, expected] of [["light","light"],["dark","dark"],["system","dark"]]) {
      await cdp("Emulation.setEmulatedMedia",{features:[{name:"prefers-color-scheme",value:"dark"}]});
      await ev(`(()=>{const control=document.querySelector('select[aria-label="Color theme"]');if(!control){
        localStorage.setItem('sna-fleet.theme',${JSON.stringify(theme)});window.dispatchEvent(new StorageEvent('storage',{key:'sna-fleet.theme'}));return;}
        control.value=${JSON.stringify(theme)};control.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      assert.equal(await ev("document.documentElement.dataset.theme"),expected);
      const history=await ev("[...document.querySelectorAll('details[open]')].find(d=>d.querySelector('summary')?.textContent==='Provisioning Attempt History').innerText");
      for (const line of ["Provisioned \u00B7 1 Run","Failed \u00B7 0 Runs","Conflict Requires Review \u00B7 2 Runs",
        "Failed \u00B7 5 Runs","\u00B7 Provider Device Created"]) {
        assert.ok(history.split("\n").some(row=>row.endsWith(line)),theme+": "+line);
      }
      assert.doesNotMatch(history,/ \? |\b1 Runs\b/i);
    }
    await cdp("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:true});
    assert.equal(await ev("document.documentElement.scrollWidth <= 390"),true);
    await seed("reseller");
    await go("/reseller/inventory");
    await wait("reseller readiness",has("Platform provisioning required"));
    assert.equal(await ev(has("Reseller unverified fixture")+" && "+has("Available")),true);
    await ev(button("History")+".click()");
    await wait("reseller history",has("Customer Allocation History")+" && "+has("5:00 AM PKT"));
    assert.equal(await ev("document.querySelector('dialog[open]').innerText.includes('Reseller unverified fixture')"),true);
    await keyPress("Escape",27);
    await wait("reseller history closes","!document.querySelector('dialog[open]')");
    assert.equal(await ev("Boolean("+button("Retry provisioning")+")"),false);
    await go("/reseller/customers/8");
    await wait("reseller customer details",has("Reseller customer fixture"));
    await wait("lifecycle action available","Boolean("+button("Suspend Customer")+")");
    await ev(button("Suspend Customer")+".focus();"+button("Suspend Customer")+".click()");
    await wait("lifecycle draft initially focused","document.activeElement?.tagName==='TEXTAREA'");
    await ev("document.activeElement.value='Rejected lifecycle draft';document.activeElement.form.requestSubmit()");
    await wait("reseller lifecycle rejection stays in dialog",`!!document.querySelector('dialog[open] [role=alert]') && ${has("Fixture lifecycle update rejected.")}`);
    assert.equal(await ev("document.querySelector('dialog[open] textarea').value"),"Rejected lifecycle draft");
    await keyPress("Escape",27);
    await wait("lifecycle cancellation restores focus",`!document.querySelector('dialog[open]') && document.activeElement===${button("Suspend Customer")}`);

    for(const [action,event] of [["Suspend Customer","Customer Suspended"],["Reactivate Customer","Customer Activated"]]){
      await wait(action,`!!${button(action)} && !${button(action)}.disabled`);
      await ev(button(action)+".click()");
      await wait("reseller lifecycle form","!!document.querySelector('dialog[open] textarea')");
      await ev("document.querySelector('dialog[open] textarea').value='Browser reseller lifecycle fixture'; document.querySelector('dialog[open] form').requestSubmit()");
      await wait("reseller activity refreshed "+event,has(event));
    }
    assert.equal(await ev("Boolean(document.querySelector('nav a[href=\"/platform/vehicles\"]'))"),false);
    await go("/platform/vehicles");
    await wait("reseller cannot open platform vehicle directory",at("/platform/login"));
    await seed("platform");
    for(const [route,contents] of [
      ["/platform/dashboard",process.env.SNA_VISUAL_PHASE==="before"?"Summary generated":"Summary Generated"],
      ["/platform/customers","Directory fixture"],
      ["/platform/customers/9","Fixture administrator"],
      ["/platform/operations","Blocked tracker fixture"],
      ["/platform/operations?queue=invitations","Delivery fixture"],
      ["/platform/health","PostgreSQL"],
      ["/platform/audit","Fixture Updated"],
    ]){
      await go(route);
      await wait(route,has(contents));
      assert.equal(await ev("document.documentElement.scrollWidth <= 390"),true,route);
    }
    await go("/platform/dashboard");
    await wait("vehicle KPI links", "document.querySelectorAll('main a[href^=\"/platform/vehicles\"]').length === 5");
    for(const filter of ["","?status=active","?gps=installed","?gps=uninstalled","?gps=unverified"]){
      const path="/platform/vehicles"+filter;
      await go("/platform/dashboard");
      const link=`[...document.querySelectorAll('main a')].find(a=>a.getAttribute('href')===${JSON.stringify(path)})`;
      await wait("KPI link "+path,"!!"+link);
      await ev(link+".click()");
      await wait("directory navigation "+path,`location.pathname+location.search===${JSON.stringify(path)} && ${has("Vehicle fixture")}`);
      assert.equal(await ev("document.querySelector('aside a[aria-current=page]').getAttribute('href')"),"/platform/vehicles");
    }
    await wait("image catalog",`document.querySelectorAll('section[aria-label="Vehicle image catalog"] tr[data-catalog-entry]').length===2 && ${has("Budget PKR 0")} && ${has("Van category illustration")}`);
    await cdp("Emulation.setDeviceMetricsOverride",{width:1350,height:900,deviceScaleFactor:1,mobile:false});
    await go("/platform/dashboard");
    const vehicleNav="document.querySelector('aside nav a[href=\"/platform/vehicles\"]')";
    const vehicleHeader="document.querySelector('.workspace-topbar [title=\"Vehicle Directory\"]')?.textContent==='Vehicle Directory'";
    const directoryActive=`${at("/platform/vehicles")} && ${vehicleHeader} &&
      [...document.querySelectorAll('aside nav a[aria-current="page"]')].map(a=>a.textContent.trim()).join(',')==='Vehicles'`;
    await wait("sidebar Vehicles",`!!${vehicleNav}`);
    assert.equal(await ev(vehicleNav+".previousElementSibling.textContent.trim()"),"Resellers");
    await ev(vehicleNav+".click()");
    await wait("vehicle navigation and header",directoryActive);
    await ev("history.back()");
    await wait("back to dashboard",at("/platform/dashboard"));
    await ev("history.forward()");
    await wait("forward to vehicle directory",directoryActive);
    await ev("document.querySelector('[aria-label=\"Collapse sidebar\"]').click()");
    await wait("collapsed Vehicles active label",vehicleNav+".getAttribute('aria-label')==='Vehicles' && "+
      vehicleNav+".getAttribute('aria-current')==='page'");
    await cdp("Page.reload");
    await wait("direct directory reload with collapsed sidebar",vehicleHeader+" && "+
      vehicleNav+"?.getAttribute('aria-current')==='page' && "+vehicleNav+"?.getAttribute('aria-label')==='Vehicles'");
    await ev("document.querySelector('[aria-label=\"Expand sidebar\"]').click()");
    await wait("expanded Vehicle Directory",directoryActive);
    for(const [theme,expected] of [["light","light"],["dark","dark"],["system","dark"]]){
      await cdp("Emulation.setEmulatedMedia",{features:[{name:"prefers-color-scheme",value:"dark"}]});
      await ev(`(()=>{const select=document.querySelector('select[aria-label="Color theme"]');
        select.value=${JSON.stringify(theme)};select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      await wait("vehicle directory "+theme,directoryActive+` && document.documentElement.dataset.theme==='${expected}'`);
    }
    await go("/platform/customers/9");
    await wait("customer details",has("Fixture administrator"));
    await ev("window.confirm=()=>true; window.prompt=()=> 'Browser lifecycle fixture';");
    for(const [action,event] of [["Suspend Customer","Customer Suspended"],["Activate Customer","Customer Activated"]]){
      const control=`[...document.querySelectorAll('button')].find(b=>b.textContent.trim().toLowerCase()===${JSON.stringify(action.toLowerCase())})`;
      await wait(action,`!!${control} && !${control}.disabled`);
      await ev(control+".click()");
      await wait("lifecycle reason dialog","!!document.querySelector('dialog[open] textarea')");
      await ev(`(() => {
        const reason=document.querySelector('dialog[open] textarea');
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(reason,'Browser lifecycle fixture');
        reason.dispatchEvent(new Event('input',{bubbles:true}));
      })()`);
      await wait("lifecycle submit enabled","!document.querySelector('dialog[open] [type=submit]').disabled");
      await ev("document.querySelector('dialog[open] [type=submit]').click()");
      await wait("activity refreshed "+event,has(event));
      // WC-15 D-25: tracker counts are a labelled value in the Ownership and Fleet facts.
      assert.equal(await ev(`[...document.querySelectorAll('main .wc15-facts > div')].some(row=>row.querySelector('dt')?.textContent==='Trackers'&&row.querySelector('dd')?.textContent==='1 allocated, 1 installed')`),true);
    }
    const breadcrumb = "document.querySelector('.workspace-topbar nav[aria-label=Breadcrumb]')";
    const activeHref = "[...document.querySelectorAll('aside nav a[aria-current=page]')].map(a=>a.getAttribute('href')).join(',')";
    const verifyPage = (title,href) => wait(title,
      `${breadcrumb}?.querySelector('[aria-current=page]').textContent===${JSON.stringify(title)} && ${activeHref}===${JSON.stringify(href)}`);
    const setTheme=async theme=>ev(`(()=>{const select=document.querySelector('select[aria-label="Color theme"]');
      select.value=${JSON.stringify(theme)};select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    const view=(width,height=900)=>cdp("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:false});
    const screenshot=async name=>{
      if(!process.env.STEP435_SHELL_SCREENSHOTS)return;
      const {data}=await cdp("Page.captureScreenshot",{format:"png"});
      fs.writeFileSync(path.join(process.env.STEP435_SHELL_SCREENSHOTS,name+".png"),Buffer.from(data,"base64"));
    };
    if(process.env.SNA_SIDEBAR_REGRESSION){
      const exceptions=[];
      ws.addEventListener("message",event=>{
        const message=JSON.parse(event.data);
        if(message.method==="Runtime.exceptionThrown")exceptions.push(message.params.exceptionDetails.text);
      });
      const sidebar="document.querySelector('.workspace-sidebar')";
      const content="document.querySelector('.workspace-content')";
      const art=`getComputedStyle(${sidebar},'::before')`;
      const scenarios=[
        ["platform","platform","/platform/dashboard","/platform/vehicles"],
        ["reseller","reseller","/reseller/dashboard","/reseller/inventory"],
        ["business-admin","tenant","/dashboard","/vehicles","tenant_admin"],
        ["business-manager","tenant","/dashboard","/vehicles","manager"],
        ["business-viewer","tenant","/dashboard","/vehicles","viewer"],
        ["personal","tenant","/dashboard","/vehicles","tenant_admin"],
      ];
      const failures=[];
      for(const [label,kind,home,target,role] of scenarios){
        if(role)profiles.tenant={...profiles.tenant,role,customerType:label==="personal"?"personal":"business",resellerSlug:null};
        const storageType=kind==="tenant"?"tenant":kind;
        await view(1366,641);
        await seed(kind);
        await go(home);
        await wait(label+" sidebar ready",`!!${sidebar} && !!${sidebar}.querySelector('a[aria-current=page]')`);
        if(role){
          assert.equal(await ev(`!!${sidebar}.querySelector('a[href="/users"]')`),label==="business-admin");
          assert.equal(await ev(`!!${sidebar}.querySelector('a[href="/fleet"]')`),label!=="personal");
          assert.equal(await ev(`!!${sidebar}.querySelector('a[href="/billing"]')`),role==="tenant_admin");
        }
        for(const [width,height] of [[1366,641],[1092,512],[1024,480]]){
          await view(width,height);
          for(const theme of ["light","dark"]){
            await setTheme(theme);
            const result=await ev(`(()=>{const a=${sidebar},p=${art},r=a.getBoundingClientRect();
              return {width:r.width,paint:p.backgroundImage,content:p.content,pointer:p.pointerEvents,
                aligned:Math.abs(r.right-${content}.getBoundingClientRect().left)<=1,
                footer:a.querySelector('.workspace-sidebar-footer').getBoundingClientRect().bottom<=innerHeight+1};})()`);
            if(!result.paint.includes("fleet-highway")||result.content==="none")failures.push({label,theme,width,height,result});
            assert.ok(result.width>0 && result.aligned && result.footer,JSON.stringify({label,theme,width,height,result}));
            if(result.paint!=="none"){
              assert.equal(result.pointer,"none");
              const url=result.paint.match(/https?:[^"')]+/)?.[0];
              assert.ok(url);
              const image=await cdp("Runtime.evaluate",{expression:`(()=>{const image=new Image();image.src=${JSON.stringify(url)};return image.decode().then(()=>image.naturalWidth>0);})()`,awaitPromise:true,returnByValue:true});
              assert.equal(image.result.value,true);
            }
          }
          if(width===1092)await screenshot("sidebar-"+label+"-compact-dark");
        }
        assert.equal(await ev(`(()=>{const a=${sidebar},nav=a.querySelector('nav');
          const footer=a.querySelector('.workspace-sidebar-footer'),top=footer.getBoundingClientRect().top;
          if(nav.scrollHeight<=nav.clientHeight)return true;
          nav.scrollTop=nav.scrollHeight;
          const result=nav.scrollTop>0 && footer.getBoundingClientRect().top===top;
          nav.scrollTop=0;
          return result;})()`),true,label+" sidebar navigation scrolls independently");
        const toggle=label=>`document.querySelector('button[aria-label="${label} sidebar"]')`;
        await ev(toggle("Collapse")+".click()");
        await wait(label+" collapsed",`${sidebar}.closest('.workspace-shell').dataset.collapsed==='true'`);
        assert.equal(await ev(`${art}.backgroundImage`),"none");
        assert.ok(await ev(`!!${sidebar}.querySelector('nav a[title][aria-label] svg')`));
        await cdp("Page.reload");
        await wait(label+" collapse persisted",`!!${toggle("Expand")} && sessionStorage.getItem('sna-fleet.${storageType}-sidebar')==='collapsed'`);
        await ev(toggle("Expand")+".click()");
        await ev(`${sidebar}.querySelector('a[href="${target}"]').click()`);
        await wait(label+" module selection",at(target)+` && ${sidebar}.querySelector('a[aria-current=page]')?.getAttribute('href')===${JSON.stringify(target)}`);
        await view(390,844);
        await wait(label+" mobile navigation",`!!document.querySelector('button[aria-label="Open sidebar"]')?.getClientRects().length`);
        await ev("document.querySelector('button[aria-label=\"Open sidebar\"]').click()");
        await wait(label+" drawer open","!!document.querySelector('.workspace-drawer[open]')");
        assert.equal(await ev(`!!${sidebar}.getClientRects().length`),false);
        await keyPress("Escape",27);
        await wait(label+" drawer closes","!document.querySelector('.workspace-drawer[open]') && document.activeElement?.getAttribute('aria-label')==='Open sidebar'");
        await clickLogout();await signedOut(kind==="reseller"?"/r/alpha/login":"/login");
      }
      assert.deepEqual(failures,[],"Expanded desktop sidebar artwork must survive short desktop layouts");
      assert.deepEqual(exceptions,[],"No uncaught browser exceptions during sidebar verification");
      return;
    }
    if(process.env.STEP435_TRACKING_VISUAL){
      const priorTenantProfile=profiles.tenant, priorTenantBrand=tenantBrand;
      const {PNG}=require("pngjs");
      const tile=new PNG({width:256,height:256});
      for(let y=0;y<256;y++)for(let x=0;x<256;x++){
        const index=(y*256+x)*4,line=x%64===0||y%64===0;
        tile.data[index]=line?187:224;tile.data[index+1]=line?199:232;tile.data[index+2]=line?208:238;tile.data[index+3]=255;
      }
      const tileBody=PNG.sync.write(tile).toString("base64");
      let failTiles=false;
      const handleTrackingTileRequest=event=>{
        const msg=JSON.parse(event.data);
        if(msg.method!=="Fetch.requestPaused")return;
        const requestId=msg.params.requestId;
        void (failTiles?cdp("Fetch.failRequest",{requestId,errorReason:"Failed"}):
          cdp("Fetch.fulfillRequest",{requestId,responseCode:200,responseHeaders:[{name:"Content-Type",value:"image/png"}],body:tileBody})).catch(()=>{});
      };
      ws.addEventListener("message",handleTrackingTileRequest);
      await cdp("Fetch.enable",{patterns:[{urlPattern:"*tile.openstreetmap.org/*"},{urlPattern:"*server.arcgisonline.com/*"}]});
      await view(1366,641);
      customerVehicleMode="tracking";
      const canvasMetrics=[];
      const drawerMetrics=[];
      const dimensions="(()=>{const map=document.querySelector('.tracking-map .leaflet-container').getBoundingClientRect();const row=document.querySelector('.tracking-row[data-selected=true]')?.getBoundingClientRect();const roster=document.querySelector('.tracking-roster').getBoundingClientRect();const scroll=document.querySelector('.tracking-roster-scroll').getBoundingClientRect();return {width:Math.round(map.width),height:Math.round(map.height),mapTop:Math.round(map.top),rosterWidth:Math.round(roster.width),rosterHeight:Math.round(roster.height),rosterScrollHeight:Math.round(scroll.height),selectedRowHeight:row?Math.round(row.height):null};})()";
      const summaryChecks=async()=>{
        const cards=await ev(`(()=>[...document.querySelectorAll('.tracking-metric')].map(card=>{
          const label=card.querySelector('span'),value=card.querySelector('strong'),box=card.getBoundingClientRect();
          const range=document.createRange();range.selectNodeContents(label);
          return {label:label.textContent,cardHeight:box.height,labelFits:[...range.getClientRects()].every(rect=>rect.left>=box.left-1&&rect.right<=box.right+1),
            valueFits:value.scrollWidth<=value.clientWidth+1};
        }))()`);
        assert.equal(cards.length,7);
        assert.ok(cards.some(card=>card.label==="Unknown Connectivity"));
        assert.ok(cards.every(card=>card.labelFits&&card.valueFits),JSON.stringify(cards));
        assert.ok(Math.max(...cards.map(card=>card.cardHeight))-Math.min(...cards.map(card=>card.cardHeight))<=1,JSON.stringify(cards));
        const large=await ev(`(()=>{const value=document.querySelector('.tracking-metric strong'),previous=value.textContent;
          value.textContent='123,456,789';const fits=value.scrollWidth<=value.clientWidth+1;value.textContent=previous;return fits;})()`);
        assert.equal(large,true,"Large KPI count must remain on one line inside its card");
      };
      const assertDrawerContained=async(label)=>{
        const drawer=await ev(`(()=>{const dialog=document.querySelector('.tracking-vehicle-dialog'),box=dialog.getBoundingClientRect();
          const body=dialog.querySelector('.tracking-details-body'),bodyBox=body.getBoundingClientRect();
          return {left:box.left,right:box.right,top:box.top,bottom:box.bottom,width:box.width,viewportWidth:innerWidth,viewportHeight:innerHeight,
            bodyWidth:body.clientWidth,bodyScrollWidth:body.scrollWidth,cards:[...dialog.querySelectorAll('.tracking-detail-fields>div')].map(card=>{
              const rect=card.getBoundingClientRect();return {left:rect.left,right:rect.right};
            }),bodyBox:{left:bodyBox.left,right:bodyBox.right}};})()`);
        assert.ok(drawer.left>=0&&drawer.top>=0&&drawer.right<=drawer.viewportWidth+1&&drawer.bottom<=drawer.viewportHeight+1,
          label+" drawer outside viewport "+JSON.stringify(drawer));
        assert.ok(drawer.bodyScrollWidth<=drawer.bodyWidth+1,label+" drawer content overflows horizontally "+JSON.stringify(drawer));
        assert.ok(drawer.cards.every(card=>card.left>=drawer.bodyBox.left-1&&card.right<=drawer.bodyBox.right+1),
          label+" detail card clipped "+JSON.stringify(drawer));
        drawerMetrics.push({label,...drawer});
      };
      for(const type of ["business","personal"]){
        profiles.tenant={...profiles.tenant,customerType:type,role:"tenant_admin",resellerSlug:type==="personal"?"tracknova":null};
        tenantBrand=type==="personal"?fixtureBrand("tracknova"):null;
        // WC-01 groups nearby vehicles by default; this layout baseline measures the two individual markers.
        await seed("tenant");await ev("localStorage.setItem('sna.tracking.cluster','off')");await go("/tracking");
        await wait("tracking markers","document.querySelectorAll('.tracking-leaflet-marker').length===2");
        const unselected=await ev(dimensions);
        if(process.env.STEP435_TRACKING_BASELINE){
          await ev("document.querySelector('.tracking-row-select').click()");
          await wait("baseline selection","!!document.querySelector('.tracking-row[data-selected=true]')");
          canvasMetrics.push({type,unselected,selected:await ev(dimensions)});
          continue;
        }
        cappedTrackingFences=true;
        await ev("document.querySelector('.tracking-row-select').click()");
        await wait("tracking selected","!!document.querySelector('.tracking-row[data-selected=true]') && "+has("Geofences (1)"));
        await screenshot("tracking-layout-"+type);
        const selected=await ev(dimensions);
        canvasMetrics.push({type,unselected,selected});
        const boxes=await ev(`Object.fromEntries(['.tracking-workspace','.ds-page-heading','.tracking-summary','.tracking-scope','.tracking-grid','.tracking-surface','.tracking-toolbar','.tracking-row[data-selected=true]'].map(selector=>[selector,document.querySelector(selector).getBoundingClientRect().height]))`);
        assert.ok(Math.abs(unselected.height-selected.height)<=2 && selected.height>=350,JSON.stringify({unselected,selected,boxes}));
        // UVW playback entry point lives inside the selected card (never below the canvas) and targets that vehicle.
        assert.equal(await ev(`[...document.querySelectorAll('.tracking-workspace a')].filter(a=>a.textContent.trim()==="Open Vehicle Playback")
          .map(a=>(a.closest('.tracking-row[data-selected=true] .tracking-row-expanded')?'card:':'outside:')+a.getAttribute('href')).join()`),
          "card:/vehicles?vehicle=100&section=playback");
        assert.equal(selected.mapTop,unselected.mapTop);
        assert.equal(await ev("document.querySelectorAll('.tracking-selected').length"),0,"Standalone selected vehicle card must not render");
        assert.equal(await ev("document.querySelectorAll('.tracking-row[data-vehicle-id=\"100\"]').length"),1,"Selected vehicle must appear once in roster");
        assert.equal(await ev("document.querySelector('.tracking-row[data-selected=true] .tracking-row-select strong').textContent"),
          "Tracking Fixture Van With a Long Display Name","Selected vehicle identity remains fully available");
        const expandedFits=await ev(`(()=>{const row=document.querySelector('.tracking-row[data-selected=true]').getBoundingClientRect();
          const roster=document.querySelector('.tracking-roster-scroll').getBoundingClientRect();
          return row.top>=roster.top-1&&row.bottom<=roster.bottom+1;})()`);
        assert.equal(expandedFits,true,"Expanded standard vehicle card must fit in the roster viewport");
        await summaryChecks();
        await wait("authenticated tracking image","document.querySelector('.tracking-row img')?.naturalWidth>0");

        await ev("document.querySelector('.tracking-row[data-vehicle-id=\"101\"] .tracking-row-select').click()");
        await wait("switch selected vehicle","document.querySelector('.tracking-row[data-selected=true]')?.dataset.vehicleId==='101'");
        assert.equal(await ev("document.querySelector('.tracking-row[data-vehicle-id=\"100\"] .tracking-row-expanded')===null"),true);
        await ev(`(()=>{const marker=document.querySelector('.tracking-leaflet-marker[aria-label^="Select Tracking Fixture Van"]');
          marker.focus();marker.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));})()`);
        await wait("marker selection updates roster","document.querySelector('.tracking-row[data-selected=true]')?.dataset.vehicleId==='100'");
        await ev("document.querySelector('.tracking-row[data-vehicle-id=\"100\"] .tracking-row-select').click()");
        assert.equal(await ev("document.querySelector('.tracking-row[data-selected=true]')===null"),true,"Selected roster card can collapse");
        await ev("document.querySelector('.tracking-row[data-vehicle-id=\"100\"] .tracking-row-select').click()");
        await wait("selected roster card expands","document.querySelector('.tracking-row[data-selected=true]')?.dataset.vehicleId==='100'");
        assert.ok(Math.abs((await ev(dimensions)).height-selected.height)<=2,"Selection expansion must not resize the map");

        const refreshBeforeSelection=await ev("document.querySelector('.tracking-refresh time').dateTime");
        await ev(button("Refresh")+".click()");
        await wait("selection survives refresh",`document.querySelector('.tracking-refresh time').dateTime!==${JSON.stringify(refreshBeforeSelection)} && document.querySelector('.tracking-row[data-selected=true]')?.dataset.vehicleId==='100'`);
        const searchInput="document.querySelector('input[type=search]')";
        await ev(`(()=>{const input=${searchInput};Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Offline Fixture');input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
        await wait("selected vehicle outside search results",has("Selected: Tracking Fixture Van With a Long Display Name"));
        assert.equal(await ev("document.querySelectorAll('.tracking-row[data-vehicle-id=\"100\"]').length"),0);
        assert.equal(await ev("document.querySelectorAll('.tracking-leaflet-marker').length"),2,"Search must not hide map markers");
        await ev("document.querySelector('.tracking-roster .tracking-selection-notice button').click()");
        await wait("selected details available outside search","!!document.querySelector('.tracking-vehicle-dialog[open]')");
        await keyPress("Escape",27);
        await wait("compact selection focus restored",
          "document.querySelector('.tracking-roster .tracking-selection-notice button')===document.activeElement");
        await ev(button("Clear Filters")+".click()");
        await wait("selected row restored after search","document.querySelector('.tracking-row[data-selected=true]')?.dataset.vehicleId==='100'");
        if(type==="business"){
          await ev("document.querySelector('.tracking-roster-filters summary').click()");
          await ev(`(()=>{const select=document.querySelector('select[aria-label="GPS status"]');select.value='offline';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
          await wait("selected vehicle outside active filters",has("Selected: Tracking Fixture Van With a Long Display Name"));
          assert.equal(await ev("document.querySelectorAll('.tracking-row[data-vehicle-id=\"100\"]').length"),0);
          // Its marker left the map with the keyboard-opened popup; once Leaflet's 200 ms fade ends, no empty popup shell may remain.
          await wait("filtered vehicle popup closed",
            "[...document.querySelectorAll('.tracking-map .leaflet-popup')].filter(popup=>!popup.querySelector('.tracking-popup strong')).length===0");
          await ev(button("Clear Filters")+".click()");
          await wait("selected row restored after filter","document.querySelector('.tracking-row[data-selected=true]')?.dataset.vehicleId==='100'");
        }

        await ev("document.querySelector('.tracking-geofence-control summary').click()");
        await wait("capped geofences are identified",has("Additional geofences may exist"));
        await ev("document.querySelector('.tracking-geofence-control input').click()");
        await wait("disabled selected-vehicle geofences can be shown",has("Geofences (2)"));
        await ev("document.querySelector('.tracking-geofence-control input').click()");
        await ev("document.querySelector('.tracking-geofence-control summary').click()");
        await ev(button("Collapse Vehicle List")+".click()");
        assert.equal(await ev("document.querySelector('#tracking-vehicle-panel').hidden && document.querySelectorAll('.tracking-leaflet-marker').length===2"),true);
        assert.equal(await ev("!!document.querySelector('.tracking-map-caption .tracking-selection-notice')"),true,
          "Selected vehicle remains accessible while the roster is collapsed");
        await screenshot("tracking-collapsed-"+type);
        await ev(button("Expand Vehicle List")+".click()");
        for(const theme of ["light","dark"]){
          await setTheme(theme);
          await wait("tracking theme "+theme,`document.documentElement.dataset.theme==='${theme}'`);
          await summaryChecks();
          await screenshot("tracking-"+type+"-"+theme);
          await ev(button("Vehicle Details")+".click()");
          await wait("tracking details open","!!document.querySelector('.tracking-vehicle-dialog[open]') && "+has("GPS Device ID"));
          await assertDrawerContained(type+" "+theme+" desktop");
          await screenshot("tracking-details-"+type+"-"+theme);
          await keyPress("Escape",27);
          await wait("details focus restored",button("Vehicle Details")+"===document.activeElement");
          // Start from a map without popups: clicking a marker whose popup is already open toggles it closed (Leaflet).
          await ev("document.querySelectorAll('.tracking-map .leaflet-popup-close-button').forEach(button=>button.click())");
          await wait("no vehicle popup before marker click","!document.querySelector('.tracking-map .leaflet-popup')");
          const popupTarget=await ev(`(()=>{const markers=[...document.querySelectorAll('.tracking-leaflet-marker')];
            const first=markers[0].getBoundingClientRect(),x=first.left+first.width/2,y=first.top+first.height/2;
            const marker=document.elementFromPoint(x,y)?.closest('.tracking-leaflet-marker')||markers[0];
            const label=marker.getAttribute('aria-label');
            return {x,y,name:label.slice(7,label.indexOf(' on map.'))};})()`);
          await clickPoint(popupTarget);
          await wait("vehicle popup","!!document.querySelector('.tracking-popup strong')");
          await wait("vehicle popup fade completed",
            "Number.parseFloat(getComputedStyle(document.querySelector('.tracking-map .leaflet-popup')).opacity)>=0.99");
          // Auto-pan may still be animating after the fade; measure only once the popup has held its position.
          await ev("window.__popupStable=null");
          await wait("vehicle popup position settled",`(()=>{const popup=document.querySelector('.tracking-map .leaflet-popup');if(!popup)return false;const r=popup.getBoundingClientRect();
            const key=[r.left,r.top].map(Math.round).join(),previous=window.__popupStable;
            window.__popupStable={key,count:previous?.key===key?previous.count+1:0};return window.__popupStable.count>=4;})()`);
          const popupBounds=await ev(`(()=>{const popup=document.querySelector('.tracking-map .leaflet-popup').getBoundingClientRect();
            const map=document.querySelector('.tracking-map .leaflet-container').getBoundingClientRect();
            return {left:popup.left,top:popup.top,right:popup.right,bottom:popup.bottom,
              mapLeft:map.left,mapTop:map.top,mapRight:map.right,mapBottom:map.bottom};})()`);
          assert.ok(popupBounds.left>=popupBounds.mapLeft-1&&popupBounds.top>=popupBounds.mapTop-1&&
            popupBounds.right<=popupBounds.mapRight+1&&popupBounds.bottom<=popupBounds.mapBottom+1,
          "Vehicle popup remains fully visible inside the map "+JSON.stringify(popupBounds));
          assert.equal(await ev("document.querySelector('.tracking-popup strong').textContent"),popupTarget.name,
            "Popup identity must match the vehicle marker selected at the clicked map point");
          await screenshot("tracking-popup-"+type+"-"+theme);
          await ev("document.querySelector('.leaflet-popup-close-button').click()");
          // Leaflet fades the closed popup out before removing it; a fading popup would intercept the next marker click.
          await wait("vehicle popup removed","!document.querySelector('.tracking-map .leaflet-popup')");
          await ev(`(()=>{if(document.querySelector('.tracking-row[data-selected=true]')?.dataset.vehicleId!=='100')
            document.querySelector('.tracking-row[data-vehicle-id="100"] .tracking-row-select').click();})()`);
          await wait("fresh selected vehicle restored","document.querySelector('.tracking-row[data-selected=true]')?.dataset.vehicleId==='100'");
        }
        await ev(button("Follow Vehicle")+".click()");
        await wait("tracking follow",has("Following Vehicle"));
        await screenshot("tracking-follow-"+type);
        await ev(button("Show All Vehicles")+".click()");
        await wait("tracking follow disengaged","!"+has("Following Vehicle"));
        await ev("document.querySelector('button[aria-label=Fullscreen]').click()");
        await wait("tracking fullscreen","document.querySelector('.tracking-grid').dataset.expanded==='true'");
        await wait("tracking fullscreen native or fallback",
          "document.fullscreenElement===document.querySelector('.tracking-grid') || !document.fullscreenElement");
        await wait("fullscreen tiles cover the map",`(()=>{
          const map=document.querySelector('.tracking-map .leaflet-container');
          const bounds=map.getBoundingClientRect();
          return !map.querySelector('.leaflet-zoom-anim') && [...map.querySelectorAll('.leaflet-tile-loaded')].some(tile=>{
            const rect=tile.getBoundingClientRect();
            return rect.right>=bounds.right-2 && rect.bottom>=bounds.bottom-2;
          });
        })()`);
        await screenshot("tracking-fullscreen-"+type);
        await ev("document.querySelector('button[aria-label=\"Exit Fullscreen\"]').click()");
        await wait("tracking fullscreen closed","document.querySelector('.tracking-grid').dataset.expanded==='false'");
        await ev("document.querySelector('.tracking-grid').requestFullscreen = () => Promise.reject(new Error('Fixture fallback'));");
        await ev("document.querySelector('button[aria-label=Fullscreen]').click()");
        await wait("tracking fallback","document.querySelector('.tracking-grid').dataset.expanded==='true' && !document.fullscreenElement");
        await ev(button("Collapse Vehicle List")+".click()");
        await wait("fullscreen can collapse list","document.querySelector('#tracking-vehicle-panel').hidden");
        await ev(button("Expand Vehicle List")+".click()");
        await keyPress("Escape",27);
        await wait("fallback closes on Escape","document.querySelector('.tracking-grid').dataset.expanded==='false' && document.activeElement?.getAttribute('aria-label')==='Fullscreen'");
        const timestamp="document.querySelector('.tracking-refresh time').dateTime";
        const successful=await ev(timestamp);
        const before=mapPositionReads;
        mapPositionFailure=true;
        await ev(`(()=>{const control=${button("Refresh")};control.click();control.click();})()`);
        await wait("tracking degraded",has("Any displayed positions are last known."));
        assert.equal(await ev(timestamp),successful);
        assert.equal(mapPositionReads-before,1);
        assert.equal(await ev("document.querySelectorAll('.tracking-leaflet-marker').length"),2);
        mapPositionFailure=false;
        await ev(button("Refresh")+".click()");
        await wait("tracking recovered",`${timestamp}!==${JSON.stringify(successful)}`);
        await setTheme("light");
        failTiles=true;
        await ev(button("Satellite")+".click()");
        await wait("tile failure separate",has("Map tiles could not load."));
        await screenshot(`tracking-tile-failure-${type}-light`);
        await setTheme("dark");
        await wait(type+" tile failure dark theme","document.documentElement.dataset.theme==='dark'");
        await screenshot(`tracking-tile-failure-${type}-dark`);
        failTiles=false;
        await ev(button("Retry Tiles")+".click()");
        await wait("tile recovery","!!document.querySelector('.leaflet-tile-loaded') && !"+has("Map tiles could not load."));
        await screenshot(`tracking-tile-recovery-${type}-dark`);
        await setTheme("light");
        await wait(type+" tile recovery light theme","document.documentElement.dataset.theme==='light'");
        await screenshot(`tracking-tile-recovery-${type}-light`);
        await ev("document.querySelector('.tracking-row[data-vehicle-id=\"102\"] .tracking-row-select').click()");
        await wait("tracking missing position",has("GPS is not installed on this vehicle."));
        assert.equal(await ev(button("Recenter")+".disabled && "+button("Follow Vehicle")+".disabled"),true);
        const unavailableSpeed=await ev(`(()=>{const value=document.querySelector('.tracking-row[data-vehicle-id="102"] .tracking-row-speed strong');
          const range=document.createRange();range.selectNodeContents(value);
          return {text:value.textContent,whiteSpace:getComputedStyle(value).whiteSpace,scrollWidth:value.scrollWidth,clientWidth:value.clientWidth,
            lineCount:range.getClientRects().length};})()`);
        assert.equal(unavailableSpeed.text,"Unavailable");
        assert.equal(unavailableSpeed.whiteSpace,"nowrap");
        assert.ok(unavailableSpeed.scrollWidth<=unavailableSpeed.clientWidth+1&&unavailableSpeed.lineCount===1,JSON.stringify(unavailableSpeed));
        await screenshot("tracking-missing-"+type);
        mapNoPositions=true;
        await ev(button("Refresh")+".click()");
        await wait("map position notice","!!document.querySelector('.tracking-map-empty')");
        for(const theme of ["light","dark"]){
          await setTheme(theme);
          await wait(type+" missing-position "+theme+" theme",`document.documentElement.dataset.theme===${JSON.stringify(theme)}`);
          const noticeOverlap=await ev(`(()=>{const notice=document.querySelector('.tracking-map-empty').getBoundingClientRect();
            const zoom=document.querySelector('.leaflet-control-zoom').getBoundingClientRect();
            const attribution=document.querySelector('.leaflet-control-attribution').getBoundingClientRect();
            const overlap=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
            return {zoom:overlap(notice,zoom),attribution:overlap(notice,attribution),text:document.querySelector('.tracking-map-empty').innerText};})()`);
          assert.equal(noticeOverlap.zoom,false,JSON.stringify(noticeOverlap));
          assert.equal(noticeOverlap.attribution,false,JSON.stringify(noticeOverlap));
          assert.match(noticeOverlap.text,/Default map view/);
          await ev("document.querySelector('.tracking-map').scrollIntoView({block:'center'})");
          await wait("desktop missing-position notice visible","(()=>{const notice=document.querySelector('.tracking-map-empty').getBoundingClientRect(),map=document.querySelector('.tracking-map').getBoundingClientRect();return notice.left>=map.left&&notice.right<=map.right&&notice.top>=map.top&&notice.bottom<=map.bottom&&notice.top>=0&&notice.bottom<=innerHeight;})()");
          await screenshot(`tracking-missing-position-${type}-${theme}`);
          await ev("document.querySelector('button[aria-label=Fullscreen]').click()");
          await wait("fullscreen missing-position notice","document.querySelector('.tracking-grid').dataset.expanded==='true' && !!document.querySelector('.tracking-map-empty')");
          const fullscreenOverlap=await ev(`(()=>{const notice=document.querySelector('.tracking-map-empty').getBoundingClientRect();
            const zoom=document.querySelector('.leaflet-control-zoom').getBoundingClientRect();
            const attribution=document.querySelector('.leaflet-control-attribution').getBoundingClientRect();
            const overlap=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
            return {zoom:overlap(notice,zoom),attribution:overlap(notice,attribution)};})()`);
          assert.equal(fullscreenOverlap.zoom,false,JSON.stringify(fullscreenOverlap));
          assert.equal(fullscreenOverlap.attribution,false,JSON.stringify(fullscreenOverlap));
          await screenshot(`tracking-missing-fullscreen-${type}-${theme}`);
          await ev("document.querySelector('button[aria-label=\"Exit Fullscreen\"]').click()");
          await wait("missing-position fullscreen closed","document.querySelector('.tracking-grid').dataset.expanded==='false'");
        }
        mapNoPositions=false;
        await ev(button("Refresh")+".click()");
        await wait("map positions restored","document.querySelectorAll('.tracking-leaflet-marker').length===2 && !document.querySelector('.tracking-map-empty')");
        cappedTrackingFences=false;
        for(const [width,height] of [[390,844],[768,1024],[1024,768],[1280,720],[1366,768],[1440,900],[1920,1080]]){
          await view(width,height);
          assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth"),true,type+" at "+width);
          if(width===390){
            const mobileKpis=await ev(`(()=>[...document.querySelectorAll('.tracking-metric')].map(card=>{
              const label=card.querySelector('span'),box=card.getBoundingClientRect(),range=document.createRange();
              range.selectNodeContents(label);return [...range.getClientRects()].every(rect=>rect.left>=box.left-1&&rect.right<=box.right+1);
            }))()`);
            assert.equal(mobileKpis.every(Boolean),true,type+" KPI label overflow at mobile width");
            mapNoPositions=true;
            await ev(button("Refresh")+".click()");
            await wait("mobile map position notice","!!document.querySelector('.tracking-map-empty')");
            for(const theme of ["light","dark"]){
              await setTheme(theme);
              await wait(type+" mobile missing-position "+theme+" theme",`document.documentElement.dataset.theme===${JSON.stringify(theme)}`);
              const mobileNotice=await ev(`(()=>{const notice=document.querySelector('.tracking-map-empty');return notice?(()=>{
                const a=notice.getBoundingClientRect(),z=document.querySelector('.leaflet-control-zoom').getBoundingClientRect(),
                  t=document.querySelector('.leaflet-control-attribution').getBoundingClientRect(),overlap=(x,y)=>x.left<y.right&&x.right>y.left&&x.top<y.bottom&&x.bottom>y.top;
                const rect=value=>({left:value.left,top:value.top,right:value.right,bottom:value.bottom});
                return {zoom:overlap(a,z),attribution:overlap(a,t),notice:rect(a),zoomBounds:rect(z),attributionBounds:rect(t)};})():null;})()`);
              assert.ok(mobileNotice&&!mobileNotice.zoom&&!mobileNotice.attribution,
                type+" mobile missing-position message overlap "+JSON.stringify(mobileNotice));
              await ev("document.querySelector('.tracking-map').scrollIntoView({block:'center'})");
              await wait("mobile map position notice visible","(()=>{const notice=document.querySelector('.tracking-map-empty').getBoundingClientRect(),map=document.querySelector('.tracking-map').getBoundingClientRect(),attribution=document.querySelector('.leaflet-control-attribution').getBoundingClientRect();return notice.left>=map.left&&notice.right<=map.right&&notice.top>=map.top&&notice.bottom<=map.bottom&&map.top>=0&&map.bottom<=innerHeight&&attribution.top>=0&&attribution.bottom<=innerHeight;})()");
              await screenshot(`tracking-mobile-missing-${type}-${theme}`);
            }
            mapNoPositions=false;
            await ev(button("Refresh")+".click()");
            await wait("mobile map positions restored","document.querySelectorAll('.tracking-leaflet-marker').length===2");
            await ev("document.querySelector('.tracking-row[data-vehicle-id=\"102\"]').scrollIntoView()");
            await ev(button("Vehicle Details")+".click()");
            await wait("mobile details drawer", "!!document.querySelector('.tracking-vehicle-dialog[open]')");
            await assertDrawerContained(type+" mobile");
            await screenshot("tracking-details-mobile-"+type);
            await keyPress("Escape",27);
            await wait("mobile drawer escape closes","!document.querySelector('.tracking-vehicle-dialog[open]')");
          }
          if(width===390)await screenshot("tracking-mobile-"+type);
        }
        await view(1366,641);
      }
      if(!process.env.STEP435_TRACKING_BASELINE){
        profiles.tenant={...profiles.tenant,customerType:"business",role:"tenant_admin",resellerSlug:null};
        tenantBrand=null;
        mapFixtureCount=27;
        await seed("tenant");
        await go("/dashboard");
        await go("/tracking");
        await wait("tracking pagination fixture","!!document.querySelector('nav[aria-label=\"Vehicle Results\"] button:not(:disabled)')");
        const pageOne=await ev(dimensions);
        await ev("document.querySelector('.tracking-row[data-vehicle-id=\"100\"] .tracking-row-select').click()");
        await wait("page-one selection","document.querySelector('.tracking-row[data-selected=true]')?.dataset.vehicleId==='100'");
        await ev(`document.querySelector('nav[aria-label="Vehicle Results"] button').closest('nav').querySelectorAll('button')[2].click()`);
        await wait("selected vehicle moves outside current page",
          "document.querySelector('.tracking-row[data-vehicle-id=\"100\"]')===null && "+has("Selected: Tracking Fixture Van With a Long Display Name"));
        assert.equal(await ev("document.querySelectorAll('.tracking-row[data-selected=true]').length"),0);
        assert.equal(await ev("document.querySelectorAll('.tracking-leaflet-marker').length"),25);
        assert.ok(Math.abs((await ev(dimensions)).height-pageOne.height)<=2,"Pagination must not resize the map");
        await screenshot("tracking-pagination-selection-outside");
        await ev(`document.querySelector('nav[aria-label="Vehicle Results"]').querySelectorAll('button')[1].click()`);
        await wait("selected vehicle restored on previous page",
          "document.querySelector('.tracking-row[data-selected=true]')?.dataset.vehicleId==='100'");
        assert.equal(await ev("document.querySelector('.tracking-row[data-selected=true] .tracking-row-expanded')!==null"),true);
        await screenshot("tracking-pagination-selection-restored");
      }
      if(process.env.STEP435_SHELL_SCREENSHOTS){
        fs.writeFileSync(path.join(process.env.STEP435_SHELL_SCREENSHOTS,"tracking-canvas.json"),JSON.stringify(canvasMetrics,null,2));
        fs.writeFileSync(path.join(process.env.STEP435_SHELL_SCREENSHOTS,"tracking-drawers.json"),JSON.stringify(drawerMetrics,null,2));
      }
      if(process.env.STEP435_TRACKING_BASELINE)return;
      profiles.tenant={...profiles.tenant,customerType:"business",role:"tenant_admin",resellerSlug:null};
      tenantBrand=null;
      const benchmark=[];
      await cdp("Performance.enable");
      for(const count of [10,50,100,500,1000]){
        mapFixtureCount=count;
        await seed("tenant");
        const initial=performance.now();
        await go("/tracking");
        await wait("benchmark marker render "+count,`document.querySelectorAll('.tracking-leaflet-marker').length===${count-2}`);
        const rendered=Math.round(performance.now()-initial);
        const selection=performance.now();
        await ev("document.querySelector('.tracking-row-select').click()");
        await wait("benchmark selection","!!document.querySelector('.tracking-row[data-selected=true]')");
        const selected=Math.round(performance.now()-selection);
        const searched=performance.now();
        await ev(`(()=>{const input=document.querySelector('input[type=search]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'MAP-${count-1}');input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
        await wait("benchmark search","document.querySelectorAll('.tracking-row').length===1");
        const searchMs=Math.round(performance.now()-searched);
        const mapInteraction=performance.now();
        await ev(button("Show All Vehicles")+".click()");
        await cdp("Runtime.evaluate",{expression:"new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))",awaitPromise:true});
        const fitFrameMs=Math.round(performance.now()-mapInteraction);
        const refreshStart=performance.now(), timestamp=await ev("document.querySelector('.tracking-refresh time').dateTime");
        await ev(button("Refresh")+".click()");
        await wait("benchmark refresh",`document.querySelector('.tracking-refresh time').dateTime!==${JSON.stringify(timestamp)}`);
        const refreshMs=Math.round(performance.now()-refreshStart);
        const {metrics}=await cdp("Performance.getMetrics");
        const heap=metrics.find(metric=>metric.name==="JSHeapUsedSize")?.value;
        benchmark.push({vehicles:count,markers:count-2,renderedMs:rendered,selectedMs:selected,searchMs,fitFrameMs,refreshMs,
          heapMiB:heap===undefined?null:Math.round(heap/104857.6)/10});
      }
      if(process.env.STEP435_SHELL_SCREENSHOTS)fs.writeFileSync(path.join(process.env.STEP435_SHELL_SCREENSHOTS,"tracking-benchmark.json"),JSON.stringify(benchmark,null,2));
      await cdp("Fetch.disable");
      ws.removeEventListener("message",handleTrackingTileRequest);
      if(process.env.STEP435_TRACKING_ONLY)return;
      customerVehicleMode="default"; tenantBrand=priorTenantBrand; mapFixtureCount=3;
      profiles.tenant=priorTenantProfile;
      await seed("platform");await go("/platform/customers/9");
    }
    if(process.env.STEP435_MAP_VISUAL){
      mappingVisualActive=true;
      const {PNG}=require("pngjs");
      const tile=new PNG({width:256,height:256});
      for(let y=0;y<256;y++)for(let x=0;x<256;x++){
        const index=(y*256+x)*4,line=x%64===0||y%64===0;
        tile.data[index]=line?187:224;tile.data[index+1]=line?199:232;tile.data[index+2]=line?208:238;tile.data[index+3]=255;
      }
      const tileBody=PNG.sync.write(tile).toString("base64");
      let failMapTiles=false;
      const handleMappingTileRequest=event=>{
        const msg=JSON.parse(event.data);
        if(msg.method!=="Fetch.requestPaused")return;
        const requestId=msg.params.requestId;
        void (failMapTiles?cdp("Fetch.failRequest",{requestId,errorReason:"Failed"}):
          cdp("Fetch.fulfillRequest",{requestId,responseCode:200,responseHeaders:[{name:"Content-Type",value:"image/png"}],body:tileBody})).catch(()=>{});
      };
      ws.addEventListener("message",handleMappingTileRequest);
      await cdp("Fetch.enable",{patterns:[{urlPattern:"*tile.openstreetmap.org/*"},{urlPattern:"*server.arcgisonline.com/*"}]});
      await view(1366,641);
      customerReportMode="active";
      profiles.tenant={...profiles.tenant,role:"tenant_admin",resellerSlug:null};
      const typeScreenshots=[];
      const mapMetrics=[];
      const fullscreenAttempts=[];
      const visibleTileCount=selector=>`(()=>{const box=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
        return [...document.querySelectorAll(${JSON.stringify(selector.replace(".leaflet-container"," .leaflet-tile-loaded"))})]
          .filter(tile=>{const rect=tile.getBoundingClientRect();return rect.right>box.left&&rect.left<box.right&&
            rect.bottom>box.top&&rect.top<box.bottom;}).length;})()`;
      const selectedBoundary=selector=>`(()=>{const path=[...document.querySelectorAll(${JSON.stringify(selector+" .leaflet-overlay-pane path[stroke]")})]
        .find(item=>item.getAttribute('stroke')==='#2563eb');if(!path)return null;
        const rect=path.getBoundingClientRect();return {width:rect.width,height:rect.height};})()`;
      const containedMap=selector=>`(()=>{const map=document.querySelector(${JSON.stringify(selector+" .leaflet-container")});
        const view=map.closest('.enterprise-map-view'),toolbar=map.closest('.enterprise-map-frame').querySelector('.enterprise-map-toolbar');
        const box=map.getBoundingClientRect(),viewBox=view.getBoundingClientRect(),toolbarBox=toolbar.getBoundingClientRect();
        return getComputedStyle(map).overflow==='hidden'&&box.left>=viewBox.left&&box.right<=viewBox.right&&
          box.top>=viewBox.top&&box.bottom<=viewBox.bottom&&box.top>=toolbarBox.bottom-1;})()`;
      for(const type of ["business","personal"]){
        await view(1366,641);
        await ev("scrollTo(0,0)");
        profiles.tenant={...profiles.tenant,customerType:type};
        await seed("tenant");
        await go("/alerts");
        await wait(type+" alert workspace","!!document.querySelector('.customer-page-header h1')");
        await ev(button("Geofences")+".click()");
        await wait(type+" geofence map","!!document.querySelector('.geofence-workspace .leaflet-container')");
        await wait(type+" geofence boundaries","!!document.querySelector('.geofence-map-panel .leaflet-overlay-pane path[stroke]')");
        await wait(type+" geofence tiles","document.querySelectorAll('.geofence-map-panel .leaflet-tile-loaded').length>=4");
        assert.equal(await ev(`document.querySelector('.geofence-map-panel .leaflet-tile').src.startsWith('https://tile.openstreetmap.org/')`),
          true,"Street tiles use the canonical OpenStreetMap tile URL");
        assert.match(await ev("document.querySelector('.geofence-map-panel .leaflet-control-attribution').textContent"),
          /OpenStreetMap/,"Street map displays OpenStreetMap attribution");
        await ev(button("Satellite")+".click()");
        await wait(type+" satellite tiles","document.querySelector('.geofence-map-panel .leaflet-tile')?.src.includes('/World_Imagery/MapServer/tile/')");
        assert.match(await ev("document.querySelector('.geofence-map-panel .leaflet-control-attribution').textContent"),
          /Esri, Vantor, Earthstar Geographics, and the GIS User Community/,"Satellite map displays service attribution");
        // FLT-35: Hybrid is the same imagery plus the Esri reference labels overlay; Terrain is the Esri topographic basemap.
        await ev(button("Hybrid")+".click()");
        await wait(type+" hybrid tiles",`(()=>{const srcs=[...document.querySelectorAll('.geofence-map-panel .leaflet-tile')].map(t=>t.src);
          return srcs.some(src=>src.includes('/World_Imagery/MapServer/tile/'))&&srcs.some(src=>src.includes('/Reference/World_Boundaries_and_Places/MapServer/tile/'));})()`);
        assert.equal(await ev(`document.querySelector('.geofence-map-panel [aria-label="Map layer"] button[aria-pressed="true"]').textContent.trim()`),"Hybrid");
        assert.match(await ev("document.querySelector('.geofence-map-panel .leaflet-control-attribution').textContent"),
          /Labels: Esri/,"Hybrid map attributes the labels overlay");
        await ev(button("Terrain")+".click()");
        await wait(type+" terrain tiles",`[...document.querySelectorAll('.geofence-map-panel .leaflet-tile')].every(t=>t.src.includes('/World_Topo_Map/MapServer/tile/'))&&
          !!document.querySelector('.geofence-map-panel .leaflet-tile')`);
        assert.doesNotMatch(await ev("document.querySelector('.geofence-map-panel .leaflet-control-attribution').textContent"),
          /Labels: Esri/,"Terrain removes the hybrid labels attribution");
        await ev(button("Street")+".click()");
        await wait(type+" street layer restored","document.querySelector('.geofence-map-panel .leaflet-tile')?.src.startsWith('https://tile.openstreetmap.org/')");
        await wait(type+" visible geofence tiles",`${visibleTileCount(".geofence-map-panel .leaflet-container")}>=3`);
        const initialCircle=await ev(selectedBoundary(".geofence-map-panel"));
        assert.ok(initialCircle&&initialCircle.width>=80&&initialCircle.height>=80,
          `${type} selected circle is clearly visible at 1366px: ${JSON.stringify(initialCircle)}`);
        assert.equal(await ev(containedMap(".geofence-map-panel")),true,`${type} desktop geofence tiles are clipped to the map viewport`);
        if(type==="personal")assert.equal(await ev("!"+has("Synthetic Circle")+" && !"+has("Synthetic Polygon")),true,
          "Business geofence changes are not exposed in the personal workspace");
        for(const theme of ["light","dark"]){
          await setTheme(theme);
          await wait(type+" geofence "+theme,`document.documentElement.dataset.theme===${JSON.stringify(theme)}`);
          const boundary=await ev(selectedBoundary(".geofence-map-panel"));
          assert.ok(boundary&&boundary.width>=80&&boundary.height>=80,`${type} ${theme} selected boundary fits the map`);
          assert.equal(await ev(containedMap(".geofence-map-panel")),true,`${type} ${theme} map tiles stay inside the map viewport`);
          assert.equal(await ev("document.querySelector('.enterprise-map-toolbar button[aria-pressed=true]')?.textContent==='Street'"),true);
          if(theme==="light"){
            assert.equal(await ev("document.querySelector('.geofence-result-count').textContent.trim()==='27 matching records · 27 loaded records'"),true);
            const pageLayout=await ev(`(()=>{const nav=document.querySelector('nav[aria-label="Geofence Results"]');
              const buttons=[...nav.querySelectorAll('button')];return {labels:buttons.map(button=>button.textContent.trim()),
                tops:buttons.map(button=>Math.round(button.getBoundingClientRect().top)),text:nav.innerText};})()`);
            assert.deepEqual(pageLayout.labels,["First","Previous","Next","Last"],`${type} pagination follows logical order`);
            assert.ok(Math.max(...pageLayout.tops)-Math.min(...pageLayout.tops)<=1,`${type} pagination controls share one aligned row`);
            assert.match(pageLayout.text,/Records 1–25/);
            assert.match(pageLayout.text,/27 Matching Records/);
          }
          await ev("document.querySelector('.geofence-map-panel').scrollIntoView({block:'center'})");
          mapMetrics.push(await ev(`(()=>{const box=document.querySelector('.geofence-map-panel .leaflet-container').getBoundingClientRect();
            const tiles=[...document.querySelectorAll('.geofence-map-panel .leaflet-tile-loaded')];
            return {workspace:${JSON.stringify(type)},surface:'geofence',theme:${JSON.stringify(theme)},
              viewport:{width:innerWidth,height:innerHeight},map:{width:Math.round(box.width),height:Math.round(box.height)},
              loadedTiles:tiles.length,visibleTiles:${visibleTileCount(".geofence-map-panel .leaflet-container")},
              selectedBoundary:${selectedBoundary(".geofence-map-panel")},
              ...(${JSON.stringify(theme)}==='light'?{tileBoxes:tiles.map(tile=>{const rect=tile.getBoundingClientRect();return {
                url:tile.src.split('/').slice(-3),opacity:getComputedStyle(tile).opacity,
                left:Math.round(rect.left-box.left),top:Math.round(rect.top-box.top),width:Math.round(rect.width),height:Math.round(rect.height)};}),
                panes:[...document.querySelectorAll('.geofence-map-panel .leaflet-map-pane,.geofence-map-panel .leaflet-tile-pane,.geofence-map-panel .leaflet-tile-container')]
                  .map(pane=>{const rect=pane.getBoundingClientRect();return {class:pane.className,left:Math.round(rect.left-box.left),
                    top:Math.round(rect.top-box.top),width:Math.round(rect.width),height:Math.round(rect.height)};})}: {})};})()`));
          await screenshot(`${type}-geofence-${theme}-1366x641`);
          typeScreenshots.push(`${type}-geofence-${theme}-1366x641.png`);
          await view(390,844);
          await wait(type+" "+theme+" mobile geofence map","document.querySelector('.geofence-map-panel .leaflet-container').getBoundingClientRect().width>250");
          await wait(type+" "+theme+" mobile circle fit",`${visibleTileCount(".geofence-map-panel .leaflet-container")}>=3`);
          const mobileBoundary=await ev(selectedBoundary(".geofence-map-panel"));
          assert.ok(mobileBoundary&&mobileBoundary.width>=80&&mobileBoundary.height>=80,
            `${type} ${theme} mobile circle remains visible: ${JSON.stringify(mobileBoundary)}`);
          assert.equal(await ev(containedMap(".geofence-map-panel")),true,`${type} ${theme} mobile tiles stay in the map viewport`);
          mapMetrics.push(await ev(`(()=>{const box=document.querySelector('.geofence-map-panel .leaflet-container').getBoundingClientRect();
            const tiles=[...document.querySelectorAll('.geofence-map-panel .leaflet-tile-loaded')];
            return {workspace:${JSON.stringify(type)},surface:'geofence',theme:${JSON.stringify(theme)},
              viewport:{width:innerWidth,height:innerHeight},map:{width:Math.round(box.width),height:Math.round(box.height)},
              loadedTiles:tiles.length,visibleTiles:${visibleTileCount(".geofence-map-panel .leaflet-container")},
              selectedBoundary:${selectedBoundary(".geofence-map-panel")}};})()`));
          await ev("document.querySelector('.geofence-map-panel').scrollIntoView({block:'center'})");
          await screenshot(`${type}-geofence-${theme}-390x844`);
          typeScreenshots.push(`${type}-geofence-${theme}-390x844.png`);
          await view(1366,641);
          await wait(type+" desktop geofence restored","document.querySelector('.geofence-map-panel .leaflet-container').getBoundingClientRect().width>500");
        }
        await ev("document.querySelector('.geofence-map-panel .enterprise-map-frame').scrollIntoView({block:'center'})");
        const geofenceScrollBefore=await ev("({x:scrollX,y:scrollY})");
        const geofenceFullscreenButton=await ev(`(()=>{const rect=document.querySelector('.geofence-map-panel button[aria-label="Fullscreen Map"]').getBoundingClientRect();
          return {x:rect.left+rect.width/2,y:rect.top+rect.height/2};})()`);
        await clickPoint(geofenceFullscreenButton);
        await wait(type+" geofence real fullscreen API attempt",
          "document.querySelector('.geofence-map-panel .enterprise-map-frame').dataset.fullscreen==='true'");
        const geofenceNativeFullscreen=await ev(
          "document.fullscreenElement===document.querySelector('.geofence-map-panel .enterprise-map-frame')");
        const expandedGeofence=await ev(`(()=>{const frame=document.querySelector('.geofence-map-panel .enterprise-map-frame').getBoundingClientRect();
          const map=document.querySelector('.geofence-map-panel .leaflet-container').getBoundingClientRect();
          const path=[...document.querySelectorAll('.geofence-map-panel .leaflet-overlay-pane path[stroke]')]
            .find(item=>item.getAttribute('stroke')==='#2563eb');
          const boundary=path?.getBoundingClientRect();
          return {frame:{left:frame.left,top:frame.top,right:frame.right,bottom:frame.bottom},
            map:{left:map.left,top:map.top,right:map.right,bottom:map.bottom},
            boundary:boundary?{left:boundary.left,top:boundary.top,right:boundary.right,bottom:boundary.bottom}:null};})()`);
        assert.ok(expandedGeofence.boundary&&expandedGeofence.boundary.left>=expandedGeofence.map.left-1&&
          expandedGeofence.boundary.top>=expandedGeofence.map.top-1&&expandedGeofence.boundary.right<=expandedGeofence.map.right+1&&
          expandedGeofence.boundary.bottom<=expandedGeofence.map.bottom+1,
          `${type} expanded circle boundary stays in the map: ${JSON.stringify(expandedGeofence)}`);
        assert.equal(await ev(containedMap(".geofence-map-panel")),true,
          `${type} expanded geofence tiles stay inside the map viewport`);
        fullscreenAttempts.push({workspace:type,surface:"geofence",native:geofenceNativeFullscreen});
        await screenshot(`${type}-geofence-fullscreen-entry`);
        await keyPress("Escape",27);
        await wait(type+" geofence fullscreen Escape exit",
          "document.querySelector('.geofence-map-panel .enterprise-map-frame').dataset.fullscreen==='false' && !document.fullscreenElement");
        await wait(type+" geofence fullscreen focus restoration",
          "document.activeElement?.getAttribute('aria-label')==='Fullscreen Map'");
        await wait(type+" geofence fullscreen scroll restoration",
          `scrollY===${geofenceScrollBefore.y}`);
        assert.deepEqual(await ev("({x:scrollX,y:scrollY})"),geofenceScrollBefore,
          `${type} geofence fullscreen restores page scroll`);
        await ev("scrollTo(0,0)");

        assert.equal(await ev("document.querySelectorAll('.geofence-list-item').length"),25);
        assert.equal(await ev("!!document.querySelector('nav[aria-label=\"Geofence Results\"]')"),true);
        await ev(`(()=>{const input=document.querySelector('.geofence-filter-bar input[type=search]');
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Harbor');
          input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
        await wait("geofence search filter",has("Harbor Warehouse")+" && !"+has("Archive Zone 1"));
        assert.equal(await ev("document.querySelector('.geofence-result-count').textContent.trim()==='1 matching record · 27 loaded records'"),true);
        await ev(`(()=>{const select=document.querySelector('.geofence-filter-bar select');select.value='false';
          select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
        await wait("geofence disabled status filter","document.querySelectorAll('.geofence-list-item').length===1");
        await ev(`(()=>{const input=document.querySelector('.geofence-filter-bar input[type=search]');
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'');
          input.dispatchEvent(new Event('input',{bubbles:true}));
          const select=document.querySelector('.geofence-filter-bar select');select.value='';
          select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
        await wait("geofence filters reset","document.querySelectorAll('.geofence-list-item').length===25");
        await ev(button("Next")+".click()");
        await wait("geofence next page","document.querySelectorAll('.geofence-list-item').length===2");
        await ev(button("Previous")+".click()");
        await wait("geofence first page restored","document.querySelectorAll('.geofence-list-item').length===25");
        assert.equal(await ev("document.querySelector('.geofence-limit-notice')===null"),true);

        for(const editorTheme of ["light","dark"]){
          await setTheme(editorTheme);
          await wait(type+" "+editorTheme+" editor theme",`document.documentElement.dataset.theme===${JSON.stringify(editorTheme)}`);
          const circleName=`Synthetic ${type} ${editorTheme} Circle`;
          await ev(button("Create Geofence")+".click()");
          await wait(type+" "+editorTheme+" circle editor","!!document.querySelector('.geofence-editor')");
          await ev("document.querySelector('.geofence-editor').scrollIntoView({block:'start'});window.scrollBy(0,-64)");
          await cdp("Input.dispatchMouseEvent",{type:"mouseMoved",x:10,y:10});
          const editorViewport=await ev(`(()=>{const editor=document.querySelector('.geofence-editor').getBoundingClientRect();
            const heading=document.querySelector('.geofence-editor-heading').getBoundingClientRect();
            const map=document.querySelector('.geofence-editor-map .leaflet-container').getBoundingClientRect();
            return {editor:{left:editor.left,right:editor.right,width:editor.width},heading:{top:heading.top,bottom:heading.bottom},
              map:{left:map.left,right:map.right,top:map.top,bottom:map.bottom,width:map.width},
              viewport:{width:innerWidth,height:innerHeight},scrollWidth:document.documentElement.scrollWidth};})()`);
          assert.ok(editorViewport.map.width>250&&editorViewport.scrollWidth<=editorViewport.viewport.width,
            `${type} ${editorTheme} circle editor fits desktop viewport ${JSON.stringify(editorViewport)}`);
          assert.ok(editorViewport.heading.top>=0&&editorViewport.heading.bottom<=editorViewport.viewport.height&&
            editorViewport.map.top>=0&&editorViewport.map.bottom<=editorViewport.viewport.height,
            `${type} ${editorTheme} circle editor heading and map are visible in the capture ${JSON.stringify(editorViewport)}`);
          await screenshot(`${type}-${editorTheme}-circle-editor-1366x641`);
          await view(390,844);
          await ev("document.querySelector('.geofence-editor').scrollIntoView({block:'start'});window.scrollBy(0,-64)");
          await cdp("Input.dispatchMouseEvent",{type:"mouseMoved",x:10,y:10});
          const mobileEditor=await ev(`(()=>{const editor=document.querySelector('.geofence-editor').getBoundingClientRect();
            const heading=document.querySelector('.geofence-editor-heading').getBoundingClientRect();
            const map=document.querySelector('.geofence-editor-map .leaflet-container').getBoundingClientRect();
            return {editor:{left:editor.left,right:editor.right},heading:{top:heading.top,bottom:heading.bottom},
              map:{left:map.left,right:map.right,top:map.top,bottom:map.bottom,width:map.width},
              viewport:{width:innerWidth,height:innerHeight},scrollWidth:document.documentElement.scrollWidth};})()`);
          assert.ok(mobileEditor.map.width>250&&mobileEditor.scrollWidth<=mobileEditor.viewport.width,
            `${type} ${editorTheme} circle editor fits mobile viewport ${JSON.stringify(mobileEditor)}`);
          assert.ok(mobileEditor.heading.top>=0&&mobileEditor.heading.bottom<=mobileEditor.viewport.height&&
            mobileEditor.map.top>=0&&mobileEditor.map.bottom<=mobileEditor.viewport.height,
            `${type} ${editorTheme} circle editor heading and map are visible in the mobile capture ${JSON.stringify(mobileEditor)}`);
          await screenshot(`${type}-${editorTheme}-circle-editor-390x844`);
          await view(1366,641);
          await ev("document.querySelector('.geofence-editor-map').scrollIntoView({block:'center'})");
          const circleInputs='document.querySelectorAll(".geofence-editor input[type=number]")';
          await ev(`(()=>{const inputs=${circleInputs};Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(inputs[2],'9');
            inputs[2].dispatchEvent(new Event('input',{bubbles:true}));})()`);
          await wait(type+" "+editorTheme+" circle radius validation",has("Radius must be an integer"));
          assert.equal(await ev(button("Save Geofence")+".disabled"),true);
          await ev(`(()=>{const inputs=${circleInputs};Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(inputs[2],'350');
            inputs[2].dispatchEvent(new Event('input',{bubbles:true}));
            const select=document.querySelector('.geofence-vehicle-select');select.options[0].selected=true;
            select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
          await wait(type+" "+editorTheme+" circle geometry valid","!"+has("Radius must be an integer"));
          const circleMap=await ev(`(()=>{const r=document.querySelector('.geofence-editor-map .leaflet-container').getBoundingClientRect();
            return {x:r.left+r.width*.68,y:r.top+r.height*.56};})()`);
          await clickPoint(circleMap);
          const circleCenterBefore=await ev(`(()=>[...document.querySelectorAll('.geofence-editor input[type=number]')].slice(0,2).map(input=>input.value))()`);
          const circleHandle=await ev(`(()=>{const r=document.querySelector('.geofence-editor-map .leaflet-marker-icon.geofence-vertex').getBoundingClientRect();
            return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
          await dragPoint(circleHandle,{x:circleHandle.x+14,y:circleHandle.y+12});
          await wait(type+" "+editorTheme+" circle center drag",
            `JSON.stringify([...document.querySelectorAll('.geofence-editor input[type=number]')].slice(0,2).map(input=>input.value))!==${JSON.stringify(JSON.stringify(circleCenterBefore))}`);
          await ev(`(()=>{const input=document.querySelector('.geofence-editor input[required]');
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(circleName)});
            input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
          await wait(type+" "+editorTheme+" circle ready",`!${button("Save Geofence")}.disabled`);
          await ev(button("Save Geofence")+".click()");
          await wait(type+" "+editorTheme+" circle saved",has(circleName)+" && !document.querySelector('.geofence-editor')");
          const circleRow=`[...document.querySelectorAll('.geofence-list-item')].find(item=>item.innerText.includes(${JSON.stringify(circleName)}))`;
          assert.equal(await ev(`${circleRow}?.querySelector('.geofence-list-assignment')?.textContent.includes('Courier Van')`),true,
            `${type} ${editorTheme} circle assignment remains visible`);
          await ev(`(()=>{const row=${circleRow};[...row.querySelectorAll('button')].find(control=>control.textContent.trim()==='Disable').click();})()`);
          await wait(type+" "+editorTheme+" geofence disable",`${circleRow}?.innerText.includes('Disabled')`);
          await ev(`(()=>{const row=${circleRow};[...row.querySelectorAll('button')].find(control=>control.textContent.trim()==='Enable').click();})()`);
          await wait(type+" "+editorTheme+" geofence enable",`${circleRow}?.innerText.includes('Enabled')`);
          await ev(`(()=>{const row=${circleRow};[...row.querySelectorAll('button')].find(control=>control.textContent.trim()==='Edit').click();})()`);
          await wait(type+" "+editorTheme+" edit existing circle","!!document.querySelector('.geofence-editor input[type=number]')");
          assert.equal(await ev(`document.querySelectorAll('.geofence-editor input[type=number]')[2].value`),"350",
            `${type} ${editorTheme} edit preserves circle radius`);
          await ev(`(()=>{const input=document.querySelector('.geofence-editor textarea');
            Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(input,${JSON.stringify(type+" "+editorTheme+" edited")});
            input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
          await ev(button("Save Geofence")+".click()");
          await wait(type+" "+editorTheme+" circle edit saved","!document.querySelector('.geofence-editor')");
          const confirmIn=async(text,action)=>{
            await wait(`${type} ${editorTheme} confirmation: ${text}`,`[...document.querySelectorAll('dialog[open]')].some(d=>d.innerText.includes(${JSON.stringify(text)}))`);
            await ev(`[...[...document.querySelectorAll('dialog[open]')].at(-1).querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(action)}).click()`);
          };
          await ev(`(()=>{const row=${circleRow};row.querySelector('button[aria-label^="Delete"]').click();})()`);
          // UI-IMP-09a: deletion asks in the themed confirmation dialog first.
          await confirmIn(`Delete ${circleName}?`,"Delete Geofence");
          await wait(type+" "+editorTheme+" circle deletion",`![...document.querySelectorAll('.geofence-list-item')].some(item=>item.innerText.includes(${JSON.stringify(circleName)})) && !document.querySelector('dialog[open]')`);
          await ev(button("Create Geofence")+".click()");
          await ev(`(()=>{const input=document.querySelector('.geofence-editor input[required]');
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Discard this draft');
            input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
          await ev(button("Cancel")+".click()");
          await confirmIn("Discard unsaved geofence changes?","Discard Changes");
          await wait(type+" "+editorTheme+" unsaved draft cancellation","!document.querySelector('.geofence-editor')");

          await ev(button("Create Geofence")+".click()");
          await wait(type+" "+editorTheme+" polygon editor","!!document.querySelector('.geofence-editor')");
          const polygonName=`Synthetic ${type} ${editorTheme} Polygon`;
          await ev(`(()=>{const input=document.querySelector('.geofence-editor input[maxlength="100"]');
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(polygonName)});
            input.dispatchEvent(new Event('input',{bubbles:true}));
            const shape=document.querySelector('.geofence-editor select:not([multiple])');shape.value='polygon';
            shape.dispatchEvent(new Event('change',{bubbles:true}));})()`);
          await wait(type+" "+editorTheme+" polygon drawing",has("Drawing polygon"));
          await ev("document.querySelector('.geofence-editor-map').scrollIntoView({block:'center'})");
          const drawingMap=await ev(`(()=>{const r=document.querySelector('.geofence-editor-map .leaflet-container').getBoundingClientRect();
            return {left:r.left,top:r.top,width:r.width,height:r.height};})()`);
          for(const [x,y] of [[.28,.32],[.68,.37],[.49,.72]]){
            await clickPoint({x:drawingMap.left+drawingMap.width*x,y:drawingMap.top+drawingMap.height*y});
          }
          await wait(type+" "+editorTheme+" polygon vertices","document.querySelectorAll('.geofence-vertex-list li').length===3");
          assert.equal(await ev(button("Save Geofence")+".disabled"),true,"An unfinished polygon cannot be saved");
          await ev(button("Add Vertex at Map Center")+".click()");
          await wait(type+" "+editorTheme+" vertex addition","document.querySelectorAll('.geofence-vertex-list li').length===4");
          await ev(button("Undo")+".click()");
          await wait(type+" "+editorTheme+" vertex undo","document.querySelectorAll('.geofence-vertex-list li').length===3");
          const vertexBefore=await ev(`document.querySelector('[aria-label="Vertex 2 Latitude"]').value`);
          const editedLatitude=String(Number(vertexBefore)+0.00005);
          await ev(`(()=>{const input=document.querySelector('[aria-label="Vertex 2 Latitude"]');
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(editedLatitude)});
            input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
          await wait(type+" "+editorTheme+" vertex coordinate edit",
            `document.querySelector('[aria-label="Vertex 2 Latitude"]').value===${JSON.stringify(editedLatitude)}`);
          const vertexHandle=await ev(`(()=>{const r=document.querySelectorAll('.geofence-editor-map .leaflet-marker-icon.geofence-vertex')[1].getBoundingClientRect();
            return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
          const draggedVertex=await ev(`document.querySelector('[aria-label="Vertex 2 Latitude"]').value`);
          await dragPoint(vertexHandle,{x:vertexHandle.x+12,y:vertexHandle.y+9});
          await wait(type+" "+editorTheme+" vertex drag",
            `document.querySelector('[aria-label="Vertex 2 Latitude"]').value!==${JSON.stringify(draggedVertex)}`);
          await ev(button("Undo")+".click()");
          await wait(type+" "+editorTheme+" vertex drag undo",
            `document.querySelector('[aria-label="Vertex 2 Latitude"]').value===${JSON.stringify(draggedVertex)}`);
          await ev(`document.querySelector('button[aria-label="Remove vertex 2"]').click()`);
          await wait(type+" "+editorTheme+" vertex removal","document.querySelectorAll('.geofence-vertex-list li').length===2");
          assert.equal(await ev(button("Finish Polygon")+".disabled"),true,"A polygon with fewer than three vertices cannot be completed");
          await ev(button("Undo")+".click()");
          await wait(type+" "+editorTheme+" vertex removal undo","document.querySelectorAll('.geofence-vertex-list li').length===3");
          await ev(button("Finish Polygon")+".click()");
          await wait(type+" "+editorTheme+" polygon completion",has("Polygon complete"));
          await cdp("Input.dispatchMouseEvent",{type:"mouseMoved",x:10,y:10});
          await screenshot(`${type}-${editorTheme}-polygon-editor-1366x641`);
          await ev(`document.querySelector('button[aria-label="Remove vertex 2"]').click()`);
          await wait(type+" "+editorTheme+" remove completed vertex","document.querySelectorAll('.geofence-vertex-list li').length===2");
          await ev(button("Undo")+".click()");
          await wait(type+" "+editorTheme+" undo restores polygon completion",
            "document.querySelectorAll('.geofence-vertex-list li').length===3 && "+has("Polygon complete"));
          await ev(button("Continue Editing")+".click()");
          await wait(type+" "+editorTheme+" polygon continuation",has("Drawing polygon"));
          await ev(button("Add Vertex at Map Center")+".click()");
          await wait(type+" "+editorTheme+" continued vertex","document.querySelectorAll('.geofence-vertex-list li').length===4");
          await ev(button("Undo")+".click()");
          await wait(type+" "+editorTheme+" continued vertex undo","document.querySelectorAll('.geofence-vertex-list li').length===3");
          await ev(button("Clear and Restart")+".click()");
          await wait(type+" "+editorTheme+" polygon clear","document.querySelectorAll('.geofence-vertex-list li').length===0");
          assert.equal(await ev(button("Save Geofence")+".disabled"),true,"Cleared polygon cannot be saved");
          const restartedMap=await ev(`(()=>{const r=document.querySelector('.geofence-editor-map .leaflet-container').getBoundingClientRect();
            return {left:r.left,top:r.top,width:r.width,height:r.height};})()`);
          for(const [x,y] of [[.31,.3],[.7,.35],[.52,.72]]){
            await clickPoint({x:restartedMap.left+restartedMap.width*x,y:restartedMap.top+restartedMap.height*y});
          }
          await wait(type+" "+editorTheme+" restarted polygon","document.querySelectorAll('.geofence-vertex-list li').length===3");
          await ev(button("Finish Polygon")+".click()");
          await wait(type+" "+editorTheme+" restarted polygon complete",has("Polygon complete"));
          await ev(button("Save Geofence")+".click()");
          await wait(type+" "+editorTheme+" polygon saved",has(polygonName)+" && !document.querySelector('.geofence-editor')");
          await screenshot(`${type}-${editorTheme}-polygon-saved-1366x641`);
        }

        for(const role of ["tenant_admin","manager","viewer"]){
          profiles.tenant={...profiles.tenant,role};
          await seed("tenant");
          await go("/alerts");
          await wait(type+" geofence permission "+role,"!!document.querySelector('.customer-page-header h1')");
          await ev(button("Geofences")+".click()");
          await wait(type+" geofence editor permission "+role,"!!document.querySelector('.geofence-workspace')");
          assert.equal(await ev(`Boolean(${button("Create Geofence")})`),role!=="viewer",
            `${type} ${role} create permission matches the workspace role`);
        }
        profiles.tenant={...profiles.tenant,role:"tenant_admin"};

        for(const width of [390,768,1024,1280,1366,1440,1920]){
          await view(width,width===390?844:width===768?1024:641);
          assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth"),true,`${type} geofences at ${width}px`);
          if(width===390){
            await wait(type+" mobile geofence tiles","document.querySelectorAll('.geofence-map-panel .leaflet-tile-loaded').length>=4");
            await wait(type+" visible mobile geofence tiles",`${visibleTileCount(".geofence-map-panel .leaflet-container")}>=1`);
            await ev("document.querySelector('.geofence-map-panel').scrollIntoView({block:'center'})");
            mapMetrics.push(await ev(`(()=>{const box=document.querySelector('.geofence-map-panel .leaflet-container').getBoundingClientRect();
              const tiles=[...document.querySelectorAll('.geofence-map-panel .leaflet-tile-loaded')];
              return {workspace:${JSON.stringify(type)},surface:'geofence',theme:document.documentElement.dataset.theme,
                viewport:{width:innerWidth,height:innerHeight},map:{width:Math.round(box.width),height:Math.round(box.height)},
                loadedTiles:tiles.length,visibleTiles:tiles.filter(tile=>{const rect=tile.getBoundingClientRect();
                  return rect.right>box.left&&rect.left<box.right&&rect.bottom>box.top&&rect.top<box.bottom;}).length,
                selectedBoundary:${selectedBoundary(".geofence-map-panel")}};})()`));
            await screenshot(`${type}-geofence-mobile-390`);
          }
        }

        await view(1366,641);
        await go("/reports");
        await wait(type+" report workspace",`Boolean(${button("Apply Filters")})`);
        await ev(`(()=>{const dates=document.querySelectorAll('input[type="date"]');
          const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
          for(const input of dates){setter.call(input,'2026-11-01');input.dispatchEvent(new Event('input',{bubbles:true}));
            input.dispatchEvent(new Event('change',{bubbles:true}));}})()`);
        const browserTimezone=await ev("Intl.DateTimeFormat().resolvedOptions().timeZone");
        await wait(type+" local report dates",`document.querySelector('input[type="date"]')?.value==='2026-11-01' && `+
          has("Dates use PKT")); // WC-15: the application time label is PKT (owner instruction section 5)
        const expectedReportRange=await ev(`(()=>{const from=new Date('2026-11-01T00:00:00'),to=new Date('2026-11-01T00:00:00');
          to.setDate(to.getDate()+1);return [from.toISOString(),to.toISOString()];})()`);
        await ev(button("Apply Filters")+".click()");
        await wait(type+" report results",`Boolean(${button("View route")})`);
        const reportRequest=reportRequests.at(-1);
        assert.equal(reportRequest.query.timezone,browserTimezone,`${type} report request identifies the configured browser timezone`);
        assert.deepEqual([reportRequest.query.from,reportRequest.query.to],expectedReportRange,
          `${type} report date bounds represent local midnight across the DST transition`);
        assert.equal(Date.parse(reportRequest.query.to)-Date.parse(reportRequest.query.from),
          Date.parse(expectedReportRange[1])-Date.parse(expectedReportRange[0]),
          `${type} report day respects the browser timezone's local calendar boundaries`);
        await ev(button("View route")+".click()");
        await wait(type+" trip route","!!document.querySelector('.trip-playback-controls') && document.querySelectorAll('.leaflet-overlay-pane path[stroke=\"#2563eb\"]').length===2");
        const reportZoneName=await ev(`new Intl.DateTimeFormat(undefined,{timeZone:${JSON.stringify(browserTimezone)},
          timeZoneName:"short"}).formatToParts(new Date("2026-01-01T10:00:00Z")).find(part=>part.type==="timeZoneName").value`);
        // WC-15 (owner section 5): the application labels Asia/Karachi timestamps "PKT" instead of the Intl short name "GMT+5"; a clock time must carry the label.
        assert.equal(await ev("/\\d{1,2}:\\d{2}(:\\d{2})?\\s?(AM|PM)?\\s?PKT/.test(document.body.innerText)"),true,`${type} recorded timestamps identify the rendered timezone`);
        const routeMarkers=await ev(`(()=>[...document.querySelectorAll('.trip-route-marker')].map(marker=>({
          role:marker.getAttribute('role'),tabIndex:marker.getAttribute('tabindex'),label:marker.getAttribute('aria-label'),
        })))()`);
        assert.equal(routeMarkers.length,3,`${type} start, end and playback markers remain visible`);
        assert.ok(routeMarkers.every(marker=>marker.role==="img"&&marker.tabIndex==="0"&&marker.label),
          `${type} route markers have keyboard-accessible descriptions ${JSON.stringify(routeMarkers)}`);
        assert.equal(await ev("document.querySelectorAll('.trip-marker-legend li').length"),3,
          `${type} route legend identifies start, end and playback markers`);
        await wait(type+" route tiles","document.querySelectorAll('.trip-route-workspace .leaflet-tile-loaded').length>=4");
        await wait(type+" visible route tiles",`${visibleTileCount(".trip-route-workspace .leaflet-container")}>=4`);
        const routeGeometry=`(()=>{const paths=[...document.querySelectorAll('.trip-route-workspace .leaflet-overlay-pane path[stroke="#2563eb"]')];
          const rects=paths.map(path=>path.getBoundingClientRect());return {width:Math.max(...rects.map(rect=>rect.right))-Math.min(...rects.map(rect=>rect.left)),
            height:Math.max(...rects.map(rect=>rect.bottom))-Math.min(...rects.map(rect=>rect.top))};})()`;
        let routeBounds=await ev(routeGeometry);
        assert.ok(routeBounds.width>=250&&routeBounds.height>=120,
          `${type} historical route is fitted across the map: ${JSON.stringify(routeBounds)}`);
        assert.equal(await ev(containedMap(".trip-route-workspace")),true,`${type} route tiles are clipped to the map viewport`);
        assert.equal(await ev("document.querySelectorAll('.leaflet-overlay-pane path[stroke=\"#2563eb\"]').length"),2,"Known GPS gaps remain separate paths");
        for(const theme of ["light","dark"]){
          await setTheme(theme);
          await wait(type+" trip route "+theme,`document.documentElement.dataset.theme===${JSON.stringify(theme)}`);
          await ev("document.querySelector('.trip-route-workspace .leaflet-container').scrollIntoView({block:'center'})");
          mapMetrics.push(await ev(`(()=>{const box=document.querySelector('.trip-route-workspace .leaflet-container').getBoundingClientRect();
            const tiles=[...document.querySelectorAll('.trip-route-workspace .leaflet-tile-loaded')];
            return {workspace:${JSON.stringify(type)},surface:'trip-route',theme:${JSON.stringify(theme)},
              viewport:{width:innerWidth,height:innerHeight},map:{width:Math.round(box.width),height:Math.round(box.height)},
              loadedTiles:tiles.length,visibleTiles:tiles.filter(tile=>{const rect=tile.getBoundingClientRect();
                return rect.right>box.left&&rect.left<box.right&&rect.bottom>box.top&&rect.top<box.bottom;}).length,
              geometry:${routeGeometry}};})()`));
          await screenshot(`${type}-route-${theme}-1366x641`);
          typeScreenshots.push(`${type}-route-${theme}-1366x641.png`);
        }
        {
          await ev(button("Close route")+".click()");
          mapFixtureTripMode="single";
          await ev(button("View route")+".click()");
          await wait(type+" single-position history",has("Playback unavailable — only one recorded position."));
          assert.equal(await ev(`(()=>{const controls=document.querySelector('.trip-playback-controls');
            return controls.querySelector('button[aria-label="Play trip playback"]').disabled&&
              controls.querySelector('button[aria-label="Restart trip playback"]').disabled&&
              controls.querySelector('select[aria-label="Playback speed"]').disabled&&
              controls.querySelector('input[aria-label="Playback timeline"]').disabled&&
              controls.querySelector('.trip-playback-state').textContent==='Playback unavailable — only one recorded position.';})()`),true);
          assert.equal(await ev(`(()=>{const times=[...document.querySelectorAll('.trip-playback-readout time')].map(time=>time.dateTime);
            return times[0]==='2026-01-01T10:00:00.000Z'&&times[1]==='2026-01-01T10:00:00.000Z';})()`),true,
            "Single-position route retains distinct playback and recorded timestamps");
          for(const theme of ["light","dark"]){
            await setTheme(theme);
            await wait(type+" single-position "+theme+" theme",`document.documentElement.dataset.theme===${JSON.stringify(theme)}`);
            await screenshot(`${type}-route-single-position-${theme}`);
          }
          await ev(button("Close route")+".click()");
          mapFixtureTripMode="normal";
          await ev(button("View route")+".click()");
          await wait(type+" multi-position route restored","document.querySelectorAll('.leaflet-overlay-pane path[stroke=\"#2563eb\"]').length===2");
        }
        await ev(button("Close route")+".click()");
        mapFixtureTripMode="same-endpoints";
        await ev(button("View route")+".click()");
        await wait(type+" coincident route markers","document.querySelectorAll('.trip-route-marker').length===3");
        assert.equal(await ev(has("Start and end markers share the same recorded coordinates.")),true,
          `${type} coincident endpoints are called out without moving either marker`);
        assert.ok(await ev("document.querySelector('.trip-route-marker-start').getAttribute('aria-label').includes('coordinates 24.86000, 67.00000')&&"+
          "document.querySelector('.trip-route-marker-end').getAttribute('aria-label').includes('coordinates 24.86000, 67.00000')"),
          `${type} endpoint marker descriptions preserve exact overlapping coordinates`);
        await screenshot(`${type}-route-coincident-markers`);
        const markerShape="document.querySelector('.trip-route-marker-playback')?.getAttribute('d')";
        const markerLocation="document.querySelector('.trip-route-marker-playback')?.getAttribute('aria-label')";
        const clock="Date.parse(document.querySelector('.trip-playback-readout time').dateTime)";
        const recorded="document.querySelectorAll('.trip-playback-readout time')[1]?.dateTime";
        const seekTo=iso=>ev(`(()=>{const slider=document.querySelector('input[aria-label="Playback timeline"]');
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(slider,String(Date.parse(${JSON.stringify(iso)})));
          slider.dispatchEvent(new Event('input',{bubbles:true}));})()`);
        const changeSpeed=value=>ev(`(()=>{const control=document.querySelector('select[aria-label="Playback speed"]');
          control.value='${value}';control.dispatchEvent(new Event('change',{bubbles:true}));})()`);
        const advance=ms=>cdp("Runtime.evaluate",{expression:`new Promise(resolve=>setTimeout(resolve,${ms}))`,awaitPromise:true});
        await ev(button("Close route")+".click()");
        mapFixtureTripMode="close-samples";
        await ev(button("View route")+".click()");
        await wait(type+" close samples",has("1 of 5")+" && !!"+markerShape);
        const firstShape=await ev(markerShape);
        await ev(button("Play")+".click()");
        await wait(type+" repeated fix is explained",has("The next fix has the same coordinates."));
        await wait(type+" clock starts promptly",`${clock}>Date.parse('2026-01-01T10:00:00Z')+150`);
        const beforePause=await ev(clock);
        await ev(button("Pause")+".click()");
        const pausedAt=await ev(clock);
        await advance(250);
        assert.equal(await ev(clock),pausedAt);
        assert.ok(pausedAt>=beforePause);
        await changeSpeed(4);
        await ev(button("Play")+".click()");
        await wait(type+" clock and repeated fix advance",`${recorded}==='2026-01-01T10:00:02.000Z'`);
        assert.equal(await ev(markerShape),firstShape,"Identical fixes retain the same rendered marker geometry");
        await wait(type+" actual marker moves",`${recorded}==='2026-01-01T10:00:05.000Z' &&
          ${markerShape}!==${JSON.stringify(firstShape)} && ${markerLocation}?.includes('coordinates 24.86100, 67.00200')`);
        assert.equal(await ev(`Number(document.querySelector('input[aria-label="Playback timeline"]').value)===${clock}`),true);
        for(const speed of [1,8]){
          await seekTo("2026-01-01T10:00:05Z");
          await changeSpeed(speed);
          const elapsed=await ev(clock);
          await ev(button("Play")+".click()");
          await advance(500);
          const delta=await ev(clock)-elapsed;
          assert.ok(delta>=speed*250&&delta<=speed*1300,`${type} ${speed}x advanced ${delta} ms in the 500 ms window`);
          assert.match(await ev(markerLocation),/coordinates 24.86100, 67.00200/,"Known gap does not synthesize movement");
          await ev(button("Pause")+".click()");
        }
        await ev(button("Close route")+".click()");
        mapFixtureTripMode="normal";
        await ev(button("View route")+".click()");
        await wait(type+" regular route restored","document.querySelectorAll('.leaflet-overlay-pane path[stroke=\"#2563eb\"]').length===2");
        await ev(`(()=>{const slider=document.querySelector('input[aria-label="Playback timeline"]');
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(slider,String(Date.parse('2026-01-01T10:05:00Z')));
          slider.dispatchEvent(new Event('input',{bubbles:true}));})()`);
        await wait(type+" scrubbing holds the last recorded fix",has("2 of 4")+" && "+has("No GPS position was recorded"));
        assert.equal(await ev(`(()=>{const times=[...document.querySelectorAll('.trip-playback-readout time')].map(time=>time.dateTime);
          return times[0]==='2026-01-01T10:05:00.000Z'&&times[1]==='2026-01-01T10:01:00.000Z';})()`),true,
          "Playback time differs from the last recorded fix while the timeline is inside a GPS gap");
        await ev(`(()=>{const slider=document.querySelector('input[aria-label="Playback timeline"]');
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(slider,String(Date.parse('2026-01-01T10:10:00Z')));
          slider.dispatchEvent(new Event('input',{bubbles:true}));})()`);
        await wait(type+" gap boundary has a recorded fix",has("3 of 4")+" && !"+has("No GPS position was recorded"));
        await ev(`(()=>{const slider=document.querySelector('input[aria-label="Playback timeline"]');
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(slider,String(Date.parse('2026-01-01T10:05:00Z')));
          slider.dispatchEvent(new Event('input',{bubbles:true}));})()`);
        await wait(type+" reverse scrub reenters GPS gap",has("2 of 4")+" && "+has("No GPS position was recorded"));
        await ev("document.querySelector('button[aria-label=\"Restart trip playback\"]').click()");
        await wait(type+" restart returns to first recorded fix",has("1 of 4")+" && !"+has("No GPS position was recorded"));
        assert.equal(await ev(`document.querySelector('.trip-playback-readout time')?.dateTime==='2026-01-01T10:00:00.000Z'`),true);
        const wideStartShape=await ev(markerShape);
        await ev(button("Play")+".click()");
        await wait(type+" playback active before route switch",has("Playing recorded positions"));
        // WC-02: between two bridgeable recorded fixes the vehicle moves (interpolated, labelled as such) while the
        // last recorded fix and the recorded-fix marker stay on the actual telemetry.
        await wait(type+" wide interval advances the clock and interpolates between recorded fixes",
          `${clock}>Date.parse('2026-01-01T10:00:00Z')+150 && ${recorded}==='2026-01-01T10:00:00.000Z'`);
        assert.equal(await ev(markerShape),wideStartShape);
        await wait(type+" interpolation is labelled",has("Interpolated between recorded fixes"));
        assert.equal(await ev(has("Holding the last recorded fix until")),false);
        await ev(button("Mileage")+".click()");
        await wait(type+" route playback unmounted","!document.querySelector('.trip-route-workspace') && "+`document.querySelector('button[aria-pressed="true"]')?.textContent.trim()==='Mileage'`);
        await cdp("Runtime.evaluate",{expression:"new Promise(resolve=>setTimeout(resolve,150))",awaitPromise:true});
        assert.equal(await ev("!document.querySelector('.trip-route-workspace')"),true,
          `${type} route switch cleans up the active animation timer`);
        await ev(button("Trip history")+".click()");
        await wait(type+" trip history restored",`Boolean(${button("View route")})`);
        await ev(button("View route")+".click()");
        await wait(type+" route remounted","!!document.querySelector('.trip-playback-controls') && "+has("Paused"));
        await ev(`(()=>{const slider=document.querySelector('input[aria-label="Playback timeline"]');
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(slider,String(Date.parse('2026-01-01T10:05:00Z')));
          slider.dispatchEvent(new Event('input',{bubbles:true}));})()`);
        await ev(button("Play")+".click()");
        await wait("playback active",has("Playing recorded positions"));
        await screenshot(`${type}-playback-active`);
        await ev("window.scrollTo(0,Math.max(0,document.querySelector('.enterprise-map-frame').getBoundingClientRect().top+scrollY-80))");
        const fullscreenButtonBounds=await ev(`(()=>{const rect=document.querySelector('button[aria-label="Fullscreen Map"]').getBoundingClientRect();
          return {x:rect.left+rect.width/2,y:rect.top+rect.height/2};})()`);
        await clickPoint(fullscreenButtonBounds);
        await wait(type+" real fullscreen API attempt","document.querySelector('.enterprise-map-frame').dataset.fullscreen==='true'");
        const nativeFullscreenUsed=await ev("document.fullscreenElement===document.querySelector('.enterprise-map-frame')");
        fullscreenAttempts.push({workspace:type,native:nativeFullscreenUsed,playbackState:await ev(
          "document.querySelector('.trip-playback-state').textContent.trim()")});
        assert.match(await ev("document.querySelector('.trip-playback-state').textContent"),/Playing|Paused/);
        await wait(type+" playback advances across fullscreen entry",`${clock}>Date.parse('2026-01-01T10:05:00Z')+150`);
        await seekTo("2026-01-01T10:09:58Z");
        const gapShape=await ev(markerShape);
        await ev(button("Play")+".click()");
        await wait(type+" rendered marker advances inside expanded map",`${recorded}==='2026-01-01T10:10:00.000Z' &&
          ${markerShape}!==${JSON.stringify(gapShape)} && ${markerLocation}?.includes('coordinates 24.86400, 67.00700')`);
        const expandedAt=await ev(clock);
        if(nativeFullscreenUsed){
          await ev(`document.querySelector('button[aria-label="Exit Fullscreen Map"]').click()`);
          await wait(type+" real fullscreen API exit","document.querySelector('.enterprise-map-frame').dataset.fullscreen==='false'");
        }else{
          await keyPress("Escape",27);
          await wait(type+" real fullscreen fallback exit","document.querySelector('.enterprise-map-frame').dataset.fullscreen==='false'");
        }
        await wait(type+" playback advances across fullscreen exit",`${clock}>${expandedAt} && ${recorded}==='2026-01-01T10:10:00.000Z'`);
        const nativeScrollBefore=await ev("({x:scrollX,y:scrollY})");
        const routeWidthBeforeFullscreen=routeBounds.width;
        const installNativeFullscreenShim=`(()=>{const frame=document.querySelector('.enterprise-map-frame');
          const state={frame,active:false,documentDescriptor:Object.getOwnPropertyDescriptor(document,'fullscreenElement'),
            exitDescriptor:Object.getOwnPropertyDescriptor(document,'exitFullscreen'),
            requestDescriptor:Object.getOwnPropertyDescriptor(frame,'requestFullscreen')};
          window.__mapFullscreenFixture=state;
          Object.defineProperty(document,'fullscreenElement',{configurable:true,get:()=>state.active?frame:null});
          document.exitFullscreen=()=>{state.active=false;frame.classList.remove('is-expanded');
            document.dispatchEvent(new Event('fullscreenchange'));return Promise.resolve();};
          frame.requestFullscreen=()=>{state.active=true;frame.classList.add('is-expanded');
            document.dispatchEvent(new Event('fullscreenchange'));return Promise.resolve();};})()`;
        await seekTo("2026-01-01T10:00:58Z");
        await ev(button("Play")+".click()");
        await ev(installNativeFullscreenShim);
        await ev(`document.querySelector('button[aria-label="Fullscreen Map"]').click()`);
        await wait("native fullscreen playback continuity","document.querySelector('.enterprise-map-frame').dataset.fullscreen==='true' && "+has("Playing recorded positions"));
        assert.equal(await ev("document.documentElement.style.overflow"),"hidden","Native fullscreen locks background scrolling");
        await wait(type+" native fullscreen tile coverage",`${visibleTileCount(".trip-route-workspace .leaflet-container")}>=4`);
        await wait(type+" recorded marker advances through simulated native fullscreen",
          `${recorded}==='2026-01-01T10:01:00.000Z' && ${markerLocation}?.includes('coordinates 24.86100, 67.00200')`);
        assert.equal(await ev(`(()=>{const frame=document.querySelector('.enterprise-map-frame');
          return frame.querySelectorAll('.trip-playback-controls').length===1&&
            frame.querySelector('button[aria-label="Pause trip playback"]')&&frame.querySelector('input[aria-label="Playback timeline"]')&&
            frame.querySelector('select[aria-label="Playback speed"]')&&frame.innerText.includes('Follow playback marker');})()`),true,
          "Expanded native map keeps the same playback controls accessible");
        routeBounds=await ev(routeGeometry);
        await screenshot(`${type}-route-native-fullscreen-active`);
        assert.ok(routeBounds.width>=300,`${type} route refits for expanded dimensions: ${JSON.stringify({before:routeWidthBeforeFullscreen,after:routeBounds})}`);
        await ev(`document.querySelector('button[aria-label="Exit Fullscreen Map"]').click()`);
        await wait("native fullscreen exit preserves playback","document.querySelector('.enterprise-map-frame').dataset.fullscreen==='false' && "+has("Playing recorded positions"));
        await wait("native fullscreen scroll restoration",`scrollY===${nativeScrollBefore.y}`);
        const nativeScrollAfter=await ev(`({position:{x:scrollX,y:scrollY},documentHeight:document.documentElement.scrollHeight,
          bodyHeight:document.body.scrollHeight,overflow:document.documentElement.style.overflow,
          expanded:document.querySelector('.enterprise-map-frame').classList.contains('is-expanded')})`);
        assert.deepEqual(nativeScrollAfter.position,nativeScrollBefore,
          `${type} native fullscreen restores page scroll position: ${JSON.stringify(nativeScrollAfter)}`);
        assert.equal(await ev("document.activeElement?.getAttribute('aria-label')"),"Fullscreen Map",
          `${type} native fullscreen restores focus to its entry control`);
        await ev(`(()=>{const state=window.__mapFullscreenFixture,frame=state.frame;
          state.documentDescriptor?Object.defineProperty(document,'fullscreenElement',state.documentDescriptor):delete document.fullscreenElement;
          state.exitDescriptor?Object.defineProperty(document,'exitFullscreen',state.exitDescriptor):delete document.exitFullscreen;
          state.requestDescriptor?Object.defineProperty(frame,'requestFullscreen',state.requestDescriptor):delete frame.requestFullscreen;
          delete window.__mapFullscreenFixture;frame.requestFullscreen=()=>Promise.reject(new Error('Fixture fallback'));})()`);
        await ev(`document.querySelector('button[aria-label="Pause trip playback"]').click()`);
        await wait("playback paused",has("Paused"));
        await seekTo("2026-01-01T10:09:57Z");
        await ev(button("Play")+".click()");
        await ev(`document.querySelector('button[aria-label="Fullscreen Map"]').click()`);
        await wait(type+" active fallback fullscreen","document.querySelector('.enterprise-map-frame').dataset.fullscreen==='true' && !document.fullscreenElement");
        const fallbackAt=await ev(clock);
        await changeSpeed(4);
        const fallbackShape=await ev(markerShape);
        await wait(type+" marker advances in forced fallback",`${clock}>${fallbackAt} &&
          ${recorded}==='2026-01-01T10:10:00.000Z' && ${markerShape}!==${JSON.stringify(fallbackShape)} &&
          ${markerLocation}?.includes('coordinates 24.86400, 67.00700')`);
        await keyPress("Escape",27);
        await wait(type+" active fallback exits","document.querySelector('.enterprise-map-frame').dataset.fullscreen==='false' && "+has("Playing recorded positions"));
        await ev(button("Pause")+".click()");
        for(const playbackSpeed of [1,2,4,8]){
          await ev(`(()=>{const select=document.querySelector('select[aria-label="Playback speed"]');select.value=${JSON.stringify(String(playbackSpeed))};
            select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
          assert.equal(await ev("document.querySelector('select[aria-label=\"Playback speed\"]').value"),
            String(playbackSpeed),`${type} playback speed ${playbackSpeed}× is selectable`);
        }
        await screenshot(`${type}-playback-paused`);
        for(const theme of ["light","dark"]){
          await setTheme(theme);
          await ev("window.scrollTo(0,Math.max(0,document.querySelector('.enterprise-map-frame').getBoundingClientRect().top+scrollY-80))");
          const fallbackScrollBefore=await ev("({x:scrollX,y:scrollY})");
          await ev(`document.querySelector('button[aria-label="Fullscreen Map"]').click()`);
          await wait(type+" "+theme+" fallback fullscreen","document.querySelector('.enterprise-map-frame').dataset.fullscreen==='true' && !document.fullscreenElement");
          assert.equal(await ev(`(()=>{const frame=document.querySelector('.enterprise-map-frame');
            return frame.querySelectorAll('.trip-playback-controls').length===1&&
              frame.querySelector('.trip-playback-state').textContent==='Paused'&&
              frame.querySelector('select[aria-label="Playback speed"]').value==='8';})()`),true,
            `${type} ${theme} fallback fullscreen preserves paused playback state`);
          assert.equal(await ev("document.documentElement.style.overflow"),"hidden",
            `${type} ${theme} fallback fullscreen locks background scrolling`);
          await ev(`(()=>{const frame=document.querySelector('.enterprise-map-frame'),items=[...frame.querySelectorAll(
            'button:not(:disabled),input:not(:disabled),select:not(:disabled),a[href],[tabindex="0"]')].filter(item=>item.getClientRects().length);
            window.__mapFocusCycle={first:items[0],last:items.at(-1)};window.__mapFocusCycle.last.focus();})()`);
          await keyPress("Tab",9);
          assert.equal(await ev("document.activeElement===window.__mapFocusCycle.first"),true,
            `${type} ${theme} fullscreen Tab wraps from the last map control`);
          await keyPress("Tab",9,8);
          assert.equal(await ev("document.activeElement===window.__mapFocusCycle.last"),true,
            `${type} ${theme} fullscreen Shift+Tab wraps from the first map control`);
          const fullscreenBounds=await ev(`(()=>{const frame=document.querySelector('.enterprise-map-frame').getBoundingClientRect();
            const map=document.querySelector('.trip-route-workspace .leaflet-container').getBoundingClientRect();
            const toolbar=document.querySelector('.enterprise-map-toolbar').getBoundingClientRect();
            const zoom=document.querySelector('.leaflet-control-zoom').getBoundingClientRect();
            const attribution=document.querySelector('.leaflet-control-attribution').getBoundingClientRect();
            return {frame:{left:frame.left,top:frame.top,right:frame.right,bottom:frame.bottom},
              map:{left:map.left,top:map.top,right:map.right,bottom:map.bottom},
              toolbar:{bottom:toolbar.bottom},zoom:{right:zoom.right,bottom:zoom.bottom},
              attribution:{left:attribution.left,top:attribution.top},viewport:{width:innerWidth,height:innerHeight},
              scrollHeight:document.querySelector('.enterprise-map-frame').scrollHeight,
              clientHeight:document.querySelector('.enterprise-map-frame').clientHeight,
              overflow:getComputedStyle(document.querySelector('.enterprise-map-frame')).overflowY};})()`);
          await screenshot(`${type}-route-fallback-${theme}-1366x641`);
          assert.ok(fullscreenBounds.frame.left>=0&&fullscreenBounds.frame.top>=0&&
            fullscreenBounds.frame.right<=fullscreenBounds.viewport.width+1&&fullscreenBounds.frame.bottom<=fullscreenBounds.viewport.height+1);
          assert.ok(fullscreenBounds.map.top>=fullscreenBounds.toolbar.bottom-1&&
            fullscreenBounds.map.bottom<=fullscreenBounds.frame.bottom+1,
            `${type} expanded map remains inside its controls and viewport ${JSON.stringify(fullscreenBounds)}`);
          assert.ok(fullscreenBounds.scrollHeight<=fullscreenBounds.clientHeight+1,
            `${type} ${theme} desktop fallback keeps the route map and controls within the viewport ${JSON.stringify(fullscreenBounds)}`);
          assert.equal(fullscreenBounds.overflow,"auto","Expanded map keeps internal scrolling available when content requires it");
          assert.equal(await ev(containedMap(".trip-route-workspace")),true,`${type} expanded tiles remain clipped to the map viewport`);
          typeScreenshots.push(`${type}-route-fallback-${theme}-1366x641.png`);
          await ev(`document.querySelector('button[aria-label="Exit Fullscreen Map"]').click()`);
          await wait(type+" "+theme+" fallback exit preserves state","document.querySelector('.enterprise-map-frame').dataset.fullscreen==='false' && "+has("Paused"));
          await wait(type+" "+theme+" fallback scroll restoration",`scrollY===${fallbackScrollBefore.y}`);
          await ev("delete window.__mapFocusCycle");
          assert.deepEqual(await ev("({x:scrollX,y:scrollY})"),fallbackScrollBefore,
            `${type} ${theme} fallback fullscreen restores page scroll position`);
          assert.equal(await ev("document.activeElement?.getAttribute('aria-label')"),"Fullscreen Map",
            `${type} ${theme} fallback fullscreen restores entry focus`);
          assert.equal(await ev("document.querySelector('select[aria-label=\"Playback speed\"]').value"),"8");
          await screenshot(`${type}-route-after-fullscreen-${theme}-1366x641`);
          typeScreenshots.push(`${type}-route-after-fullscreen-${theme}-1366x641.png`);
        }
        await ev(`(()=>{const frame=document.querySelector('.enterprise-map-frame');delete frame.requestFullscreen;})()`);
        const satelliteActive=await ev(`document.querySelector('[aria-label="Map layer"] button[aria-pressed="true"]')?.textContent.trim()==='Satellite'`);
        if(satelliteActive){
          await ev(button("Street")+".click()");
          await wait("historical street layer reset",`document.querySelector('[aria-label="Map layer"] button[aria-pressed="true"]')?.textContent.trim()==='Street' &&
            document.querySelectorAll('.trip-route-workspace .leaflet-tile-loaded').length>=4`);
        }
        failMapTiles=true;
        await ev(button("Satellite")+".click()");
        await wait("historical tile error independent","!!document.querySelector('.enterprise-map-tile-warning') && !!document.querySelector('.trip-playback-controls')");
        failMapTiles=false;
        await ev(button("Retry Tiles")+".click()");
        await wait("historical map tile retry","!!document.querySelector('.leaflet-tile-loaded') && !document.querySelector('.enterprise-map-tile-warning')");
        for(const theme of ["light","dark"]){
          await setTheme(theme);
          await view(390,844);
          await wait(type+" "+theme+" responsive route map","document.querySelector('.trip-route-workspace .leaflet-container').getBoundingClientRect().width>290");
          const mobileRoute=await ev(routeGeometry);
          assert.ok(mobileRoute.width>=180&&mobileRoute.height>=90,
            `${type} ${theme} route fits the 390px viewport: ${JSON.stringify(mobileRoute)}`);
          const routeSegmentsContained=`(()=>{const map=document.querySelector('.trip-route-workspace .leaflet-container').getBoundingClientRect();
            return [...document.querySelectorAll('.trip-route-workspace .leaflet-overlay-pane path[stroke="#2563eb"]')]
              .every(path=>{const route=path.getBoundingClientRect();return route.left>=map.left&&route.right<=map.right&&
                route.top>=map.top&&route.bottom<=map.bottom;});})()`;
          await wait(type+" "+theme+" responsive route fit",routeSegmentsContained);
          assert.equal(await ev(routeSegmentsContained),true,
            `${type} ${theme} mobile resize keeps every recorded route segment inside the map`);
          assert.equal(await ev(containedMap(".trip-route-workspace")),true,`${type} ${theme} mobile route tiles stay contained`);
          mapMetrics.push(await ev(`(()=>{const box=document.querySelector('.trip-route-workspace .leaflet-container').getBoundingClientRect();
            const tiles=[...document.querySelectorAll('.trip-route-workspace .leaflet-tile-loaded')];
            return {workspace:${JSON.stringify(type)},surface:'trip-route',theme:${JSON.stringify(theme)},
              viewport:{width:innerWidth,height:innerHeight},map:{width:Math.round(box.width),height:Math.round(box.height)},
              loadedTiles:tiles.length,visibleTiles:tiles.filter(tile=>{const rect=tile.getBoundingClientRect();
                return rect.right>box.left&&rect.left<box.right&&rect.bottom>box.top&&rect.top<box.bottom;}).length,
              geometry:${routeGeometry}};})()`));
          await ev("document.querySelector('.trip-route-workspace .leaflet-container').scrollIntoView({block:'center'})");
          await screenshot(`${type}-route-${theme}-390x844`);
          typeScreenshots.push(`${type}-route-${theme}-390x844.png`);
          await ev("window.scrollTo(0,Math.max(0,document.querySelector('.enterprise-map-frame').getBoundingClientRect().top+scrollY-80))");
          const mobileScrollBefore=await ev("({x:scrollX,y:scrollY})");
          await ev(`document.querySelector('button[aria-label="Fullscreen Map"]').click()`);
          await wait(type+" "+theme+" mobile map expanded","document.querySelector('.enterprise-map-frame').dataset.fullscreen==='true'");
          const mobileFullscreen=await ev(`(()=>{const frame=document.querySelector('.enterprise-map-frame'),map=document.querySelector('.trip-route-workspace .leaflet-container');
            const box=frame.getBoundingClientRect(),mapBox=map.getBoundingClientRect();
            return {frame:{left:box.left,right:box.right,top:box.top,bottom:box.bottom},map:{left:mapBox.left,right:mapBox.right,
              top:mapBox.top,bottom:mapBox.bottom},scrollHeight:frame.scrollHeight,clientHeight:frame.clientHeight,
              overflowY:getComputedStyle(frame).overflowY};})()`);
          assert.ok(mobileFullscreen.frame.left>=0&&mobileFullscreen.frame.right<=390&&
            mobileFullscreen.frame.top>=0&&mobileFullscreen.frame.bottom<=844,`${type} ${theme} mobile fullscreen stays in viewport`);
          assert.ok(mobileFullscreen.map.left>=0&&mobileFullscreen.map.right<=390&&
            mobileFullscreen.map.top>=0&&mobileFullscreen.map.bottom<=844,`${type} ${theme} mobile fullscreen map stays visible`);
          assert.equal(mobileFullscreen.overflowY,"auto","Mobile expanded map preserves internal scroll access");
          assert.equal(await ev("document.documentElement.style.overflow"),"hidden");
          await screenshot(`${type}-route-mobile-fullscreen-${theme}-390x844`);
          await keyPress("Escape",27);
          await wait(type+" "+theme+" mobile Escape closes fullscreen","document.querySelector('.enterprise-map-frame').dataset.fullscreen==='false'");
          await wait(type+" "+theme+" mobile fullscreen scroll restoration",`scrollY===${mobileScrollBefore.y}`);
          assert.deepEqual(await ev("({x:scrollX,y:scrollY})"),mobileScrollBefore,
            `${type} ${theme} mobile fullscreen restores page scroll`);
          assert.equal(await ev("document.activeElement?.getAttribute('aria-label')"),"Fullscreen Map",
            `${type} ${theme} mobile Escape restores fullscreen control focus`);
        }
        await view(1366,641);
        await wait(type+" desktop route restored","document.querySelector('.trip-route-workspace .leaflet-container').getBoundingClientRect().width>1000");
        for(const width of [390,768,1024,1280,1366,1440,1920]){
          await view(width,width===390?844:width===768?1024:641);
          assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth"),true,`${type} report at ${width}px`);
          if(width===390){
            await wait(type+" mobile route tiles","document.querySelectorAll('.trip-route-workspace .leaflet-tile-loaded').length>=4");
            await wait(type+" visible mobile route tiles",`${visibleTileCount(".trip-route-workspace .leaflet-container")}>=2`);
            assert.equal(await ev(containedMap(".trip-route-workspace")),true,`${type} mobile route tiles remain inside the map`);
            await ev("document.querySelector('.trip-route-workspace .leaflet-container').scrollIntoView({block:'center'})");
            mapMetrics.push(await ev(`(()=>{const box=document.querySelector('.trip-route-workspace .leaflet-container').getBoundingClientRect();
              const tiles=[...document.querySelectorAll('.trip-route-workspace .leaflet-tile-loaded')];
              return {workspace:${JSON.stringify(type)},surface:'trip-route',theme:document.documentElement.dataset.theme,
                viewport:{width:innerWidth,height:innerHeight},map:{width:Math.round(box.width),height:Math.round(box.height)},
                loadedTiles:tiles.length,visibleTiles:tiles.filter(tile=>{const rect=tile.getBoundingClientRect();
                  return rect.right>box.left&&rect.left<box.right&&rect.bottom>box.top&&rect.top<box.bottom;}).length};})()`));
            await screenshot(`${type}-route-mobile-390`);
          }
        }
        await view(1366,641);
        await wait(type+" desktop route restored for explicit Fit","document.querySelector('.trip-route-workspace .leaflet-container').getBoundingClientRect().width>1000");
        await ev(`document.querySelector('.trip-route-workspace button[aria-label="Fit map to features"]').click()`);
        await wait(type+" explicit route fit",`(${routeGeometry}).width>=250 && (${routeGeometry}).height>=120`);
        routeBounds=await ev(routeGeometry);
        assert.ok(routeBounds.width>=250&&routeBounds.height>=120,`${type} explicit Fit restores full route bounds`);
        if(type==="business"){
          customerReportMode="no-history";
          await go("/alerts");
          await wait("leave report route before empty history",`!!document.querySelector('.customer-page-header h1')`);
          await go("/reports");
          await wait("fresh no-history report form",`!!document.querySelector('input[type="date"]') && !!${button("Apply Filters")}`);
          await ev(button("Apply Filters")+".click()");
          await wait("unauthorized history empty state",has("No authorized historical positions are available"));
          customerReportMode="error";
          await wait("report refresh ready before error","!"+button("Refresh")+".disabled");
          await ev(button("Refresh")+".click()");
          await wait("historical data request error",has("Historical telemetry is temporarily unavailable."));
          customerReportMode="active";
          await wait("report refresh ready after error","!"+button("Refresh")+".disabled");
          await ev(button("Refresh")+".click()");
          await wait("historical data retry recovers",`Boolean(${button("View route")})`);
        }
      }
      for(const type of ["business","personal"]){
        profiles.tenant={...profiles.tenant,customerType:type,role:"viewer",resellerSlug:null};
        await seed("tenant");
        await go("/alerts");
        await wait(type+" viewer alerts","!!document.querySelector('.customer-page-header h1')");
        await ev(button("Geofences")+".click()");
        await wait(type+" viewer geofence map","!!document.querySelector('.geofence-workspace .leaflet-container')");
        assert.equal(await ev(`!${button("Create Geofence")}`),true);
        assert.equal(await ev("document.querySelectorAll('.geofence-row-actions').length===0"),true,
          `${type} viewers cannot see geofence mutations`);
      }
      await cdp("Fetch.disable");
      ws.removeEventListener("message",handleMappingTileRequest);
      if(process.env.STEP435_SHELL_SCREENSHOTS){
        fs.writeFileSync(path.join(process.env.STEP435_SHELL_SCREENSHOTS,"map-visual-screenshots.json"),JSON.stringify(typeScreenshots,null,2));
        fs.writeFileSync(path.join(process.env.STEP435_SHELL_SCREENSHOTS,"map-visual-metrics.json"),JSON.stringify({maps:mapMetrics,fullscreenAttempts},null,2));
      }
      return;
    }
    if(process.env.SNA_VISUAL_PHASE){
      await go("/platform/dashboard");
      const phase=process.env.SNA_VISUAL_PHASE;
      await wait("platform summary ready",has(phase==="before"?"Summary generated":"Summary Generated"));
      const viewports=phase==="before"?[[1366,641]]:[[390,800],[768,900],[1024,768],[1280,720],[1366,641],
        [1366,768],[1440,900],[1648,928],[1920,1080]];
      for(const [width,height] of viewports){
        await view(width,height);
        for(const theme of ["light","dark"]){
          await ev("scrollTo(0,0)");
          await setTheme(theme);
          await wait("theme ready",`document.documentElement.dataset.theme==='${theme}'`);
          if(phase==="after") {
            await wait("dashboard charts rendered",`document.querySelectorAll('[data-platform-chart] svg.recharts-surface').length===3 &&
              [...document.querySelectorAll('[data-platform-chart] svg.recharts-surface')].every(surface=>surface.getBoundingClientRect().width>0)`);
            assert.equal(await ev(has("85.7%")+" && "+has("70%")+" && "+has("Unverified Legacy Mapping")),true);
            await wait("decorative WebP artwork loaded",`[...document.querySelectorAll('.ds-metric-artwork,.dashboard-network-art,.workspace-fleet-art')]
              .filter(image=>image.getClientRects().length>0)
              .every(image=>image.complete&&image.naturalWidth>0&&image.currentSrc.endsWith('.webp')&&image.alt==="")`);
            await cdp("Runtime.evaluate",{expression:"document.fonts.load('650 16px Inter Platform')",awaitPromise:true});
            assert.equal(await ev("[...document.fonts].some(font=>font.family.includes('Inter Platform')&&font.status==='loaded')"),true);
          }
          const capture=`${phase}-dashboard-${theme}-${width}x${height}`;
          await screenshot(capture);
          const overflow=await ev(`document.documentElement.scrollWidth > innerWidth &&
            [...document.querySelectorAll('body *')].filter(node=>node.getBoundingClientRect().right > innerWidth)
              .slice(0,15).map(node=>[node.tagName,node.getAttribute('class'),Math.round(node.getBoundingClientRect().right)])`);
          assert.equal(overflow,false,`Dashboard overflow at ${width} / ${theme}: ${JSON.stringify(overflow)}`);
          if(phase==="after" && width===1648 && theme==="light" && process.env.STEP435_SHELL_SCREENSHOTS){
            const artwork=await ev(`Array.from(document.querySelectorAll('.ds-metric-artwork,.dashboard-network-art,.workspace-fleet-art'), image=>{
              const canvas=document.createElement('canvas');
              canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
              const context=canvas.getContext('2d',{willReadFrequently:true});
              context.drawImage(image,0,0);
              const pixels=context.getImageData(0,0,canvas.width,canvas.height).data;
              let transparent=false,partial=false,opaque=false;
              for(let index=3;index<pixels.length;index+=4){
                transparent ||= pixels[index]===0;
                partial ||= pixels[index]>0&&pixels[index]<255;
                opaque ||= pixels[index]===255;
                if(transparent&&partial&&opaque) break;
              }
              return {file:image.currentSrc.split('/').at(-1),width:canvas.width,height:canvas.height,transparent,partial,opaque};
            })`);
            assert.equal(artwork.length,5);
            fs.writeFileSync(path.join(process.env.STEP435_SHELL_SCREENSHOTS,"artwork-audit.json"),JSON.stringify(artwork,null,2));
            assert.ok(artwork.every(image=>image.transparent||image.partial),JSON.stringify(artwork));
          }
          if(process.env.STEP435_SHELL_SCREENSHOTS){
            const {cssContentSize}=await cdp("Page.getLayoutMetrics");
            const {data}=await cdp("Page.captureScreenshot",{format:"png",captureBeyondViewport:true,
              clip:{x:0,y:0,width,height:Math.ceil(cssContentSize.height),scale:1}});
            fs.writeFileSync(path.join(process.env.STEP435_SHELL_SCREENSHOTS,`${capture}-full.png`),Buffer.from(data,"base64"));
          }
          if(phase==="before"){
            await wait("baseline donut","!!document.querySelector('[data-platform-chart=donut] path.recharts-sector')");
            const point=await ev(`(()=>{
              const shape=document.querySelector('[data-platform-chart=donut] path.recharts-sector');
              const r=shape.getBoundingClientRect();
              for(let y=r.top+3;y<r.bottom;y+=3) for(let x=r.left+3;x<r.right;x+=3)
                if(document.elementFromPoint(x,y)===shape) return {x,y};
            })()`);
            if(point){
              await cdp("Input.dispatchMouseEvent",{type:"mouseMoved",...point});
              await wait("baseline Business tooltip","document.querySelector('.analysis-customers .analysis-tooltip')?.innerText.includes('Business')");
              await screenshot(`${capture}-hover-business`);
              await cdp("Input.dispatchMouseEvent",{type:"mouseMoved",x:270,y:80});
            }
          }
          if(width===1366 && height===641 && phase==="after"){
            const sidebar=await ev(`(()=>{
              const nav=document.querySelector('.workspace-sidebar nav'), sidebar=nav.closest('aside');
              const geometry=sidebar.getBoundingClientRect();
              const bg=getComputedStyle(sidebar,'::before');
              nav.scrollTop=nav.scrollHeight;
              return [bg.backgroundImage.includes('.webp'),bg.position,bg.pointerEvents,nav.scrollTop>0,
                sidebar.getBoundingClientRect().y===geometry.y, !sidebar.querySelector('.workspace-fleet-scene')];
            })()`);
            assert.deepEqual(sidebar,[true,"absolute","none",true,true,true]);
            const groups=await ev(`[...document.querySelectorAll('.workspace-sidebar nav > div')].map(group=>
              [group.querySelector('p').textContent.trim(),[...group.querySelectorAll('a')].map(link=>link.textContent.trim())])`);
            assert.deepEqual(groups,[
              ["Platform",["Platform Dashboard","Customers","Resellers","Vehicles"]],
              ["Operations",["GPS Device Inventory","SIM & Connectivity","Operations Center","System Health","Alert Diagnostics"]],
              ["Finance",["Subscriptions & Billing"]],
              ["Compliance",["Audit Logs"]],
            ]);
            await screenshot(`${capture}-sidebar-scrolled`);
            await ev("document.querySelector('.workspace-sidebar nav').scrollTop=0");
            const badges=await ev(`[...document.querySelectorAll('.analysis-primary-grid .ds-metric')].map(card=>{
              const badge=card.querySelector('.ds-metric-description'), artwork=card.querySelector('img');
              const text=badge.textContent;
              const clearance=()=>artwork.getBoundingClientRect().left-badge.getBoundingClientRect().right;
              const normal=clearance();
              const normalHeight=badge.getBoundingClientRect().height;
              badge.textContent=text.split(':')[0]+': 1,234,567,890';
              const expanded=clearance();
              const containsText=badge.scrollWidth<=badge.clientWidth && badge.scrollHeight<=badge.clientHeight;
              badge.textContent=text;
              return {normal,normalHeight,expanded,containsText};
            })`);
            assert.equal(badges.length,4);
            assert.ok(badges.every(badge=>badge.normal>=8 && badge.normalHeight<=22 &&
              badge.expanded>=8 && badge.containsText),JSON.stringify(badges));
            const refreshPoint=await ev(`(()=>{
              const r=document.querySelector('.platform-dashboard-hero .ds-refresh').getBoundingClientRect();
              return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)};
            })()`);
            await cdp("Input.dispatchMouseEvent",{type:"mouseMoved",...refreshPoint});
            const restBackground=await ev("getComputedStyle(document.querySelector('.platform-dashboard-hero .ds-refresh')).backgroundColor");
            await wait("refresh hover uses the shared secondary hover",`(()=>{const b=document.querySelector('.platform-dashboard-hero .ds-refresh');
              const probe=document.createElement('span');probe.style.background='var(--ui-hover)';document.body.append(probe);
              const hover=getComputedStyle(probe).backgroundColor;probe.remove();
              return b.matches(':hover') && getComputedStyle(b).backgroundColor===hover && hover!==${JSON.stringify(restBackground)};})()`);
            await screenshot(`${capture}-refresh-hover`);
            await cdp("Input.dispatchMouseEvent",{type:"mouseMoved",x:270,y:80});
            const heights=await ev(`Array.from(document.querySelectorAll('.analysis-lifecycle,.analysis-customers,.analysis-fleet'),
              e=>Math.round(e.getBoundingClientRect().height))`);
            assert.equal(new Set(heights).size,1);
            await wait("summary timestamp includes PKT",`document.querySelector('.analysis-freshness time').innerText.includes('PKT')`);
            const charts=[["Business","Personal"],["Direct SNA","Reseller-Owned"]];
            const amounts=[["7 (70%)","3 (30%)"],["8 (80%)","2 (20%)"]];
            for(const [chart,labels] of charts.entries()){
              for(const [index,label] of labels.entries()){
                const point=await ev(`(()=>{
                  const path=document.querySelectorAll('[data-platform-chart=donut]')[${chart}]
                    .querySelectorAll('path.recharts-sector')[${index}];
                  const r=path.getBoundingClientRect();
                  for(let y=r.top+3;y<r.bottom;y+=3) for(let x=r.left+3;x<r.right;x+=3)
                    if(document.elementFromPoint(x,y)===path) return {x,y};
                })()`);
                assert.ok(point,label);
                await cdp("Input.dispatchMouseEvent",{type:"mouseMoved",...point});
                const tooltip=`document.querySelectorAll('.analysis-donut-tooltip-slot')[${chart}]?.querySelector('.analysis-tooltip')`;
                await wait(label+" hover",`${tooltip}?.innerText.includes(${JSON.stringify(amounts[chart][index])}) &&
                  ${tooltip}.innerText.includes(${JSON.stringify(label)})`);
                assert.equal(await ev(`(()=>{
                  const t=${tooltip}.getBoundingClientRect(),p=document.querySelector('.analysis-customers').getBoundingClientRect();
                  return t.left>=p.left && t.right<=p.right && [...document.querySelectorAll('.analysis-donut-total')]
                    .every(node=>t.top>=node.getBoundingClientRect().bottom);
                })()`),true);
                await screenshot(`${capture}-hover-${chart}-${index}`);
                await cdp("Input.dispatchMouseEvent",{type:"mouseMoved",x:270,y:80});
                await wait(label+" tooltip dismissed",`!${tooltip}`);
              }
            }
            const bar=await ev(`(()=>{
              const r=document.querySelector('.recharts-bar-rectangle path').getBoundingClientRect();
              return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)};
            })()`);
            await cdp("Input.dispatchMouseEvent",{type:"mouseMoved",...bar});
            await wait("inventory bar tooltip","!!document.querySelector('.analysis-lifecycle .analysis-tooltip')");
            await screenshot(`${capture}-inventory-hover`);
            await cdp("Input.dispatchMouseEvent",{type:"mouseMoved",x:270,y:80});
            await ev("scrollTo(0,document.documentElement.scrollHeight/3)");
            await screenshot(`${capture}-middle`);
            await ev("scrollTo(0,document.documentElement.scrollHeight)");
            await screenshot(`${capture}-lower`);
          }
        }
      }
      if(phase==="before") return;
      await ev("document.querySelector('.workspace-sidebar a[href=\"/platform/audit\"]').click()");
      await verifyPage("Audit Logs","/platform/audit");
      await go("/platform/dashboard");
      await wait("dashboard restored for refresh",has("Summary Generated"));
      summaryTime="2026-11-28T03:10:00Z";
      summaryDelay=850;
      await ev(button("Refresh Summary")+".focus()");
      await keyPress("Tab",9,8);
      await keyPress("Tab",9);
      await wait("refresh focus visible",button("Refresh Summary")+".matches(':focus:focus-visible')");
      for(const type of ["keyDown","keyUp"]) await cdp("Input.dispatchKeyEvent",{
        type,key:" ",code:"Space",windowsVirtualKeyCode:32,
      });
      await wait("refresh disabled while loading",button("Refresh Summary")+".disabled");
      await wait("refreshed metadata",`document.querySelector('.analysis-freshness time')?.getAttribute('datetime')==='2026-11-28T03:10:00Z'`);
      summaryDelay=0;
      await wait("refresh enabled after loading","!"+button("Refresh Summary")+".disabled");
      await view(1366,641);
      for(const theme of ["light","dark"]){
        await setTheme(theme);
        await wait("refreshed screenshot theme",`document.documentElement.dataset.theme==='${theme}'`);
        await screenshot(`summary-refreshed-${theme}-1366x641`);
      }
      await setTheme("system");
      for(const theme of ["light","dark"]){
        await cdp("Emulation.setEmulatedMedia",{features:[{name:"prefers-color-scheme",value:theme}]});
        await wait("dashboard system theme",`document.documentElement.dataset.theme==='${theme}' && !!document.querySelector('[data-platform-chart=columns] svg')`);
      }
      await cdp("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]});
      assert.equal(await ev("matchMedia('(prefers-reduced-motion: reduce)').matches"),true);
      dashboardState="empty";
      await ev(button("Refresh Summary")+".click()");
      await wait("empty distribution uses visible fallback",has("No records in this distribution."));
      assert.equal(await ev("document.querySelectorAll('[data-platform-chart=donut]').length"),0);
      dashboardState="unavailable";
      await ev(button("Refresh Summary")+".click()");
      await wait("summary error",has("Summary temporarily unavailable."));
      assert.equal(await ev(has("Unavailable")+" && "+has("SIM Expiry and Lifecycle")+" && "+has("Billing Overview")),true);
      dashboardState="ready";
      await ev(button("Refresh Summary")+".click()");
      await wait("dashboard recovers",has("Summary Generated"));
      assert.deepEqual(chartWarnings,[]);
      await cdp("Emulation.setEmulatedMedia",{features:[]});
      await go("/platform/customers/9");
    }
    await verifyPage("Customer Details","/platform/customers");
    await wait("customer profile loaded","!!document.querySelector('main input[name=name]')");
    await ev(`(()=>{const input=document.querySelector('main input[name=name]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Unsaved customer name');input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    fixtureCustomerPhone="555-0101";
    const beforeCustomerRefresh=customerReadCount;
    await ev(`(()=>{const refresh=document.querySelector('main .ds-refresh');refresh.click();refresh.click();})()`);
    await wait("customer refresh updates untouched field",`document.querySelector('main input[name=phone]').value==='555-0101'`);
    assert.equal(customerReadCount,beforeCustomerRefresh+1);
    assert.equal(await ev("document.querySelector('main input[name=name]').value"),"Unsaved customer name");
    fixtureCustomerPhone="";

    assert.equal(await ev(breadcrumb+".querySelector('a[href=\"/platform/customers\"]').textContent"),"Customers");
    await ev(breadcrumb+".querySelector('a[href=\"/platform/customers\"]').click()");
    await verifyPage("Customers","/platform/customers");
    await go("/platform/resellers/8");
    await verifyPage("Reseller Details","/platform/resellers");
    for(const width of [390,768,1024,1280,1920]){
      await view(width);
      assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth"),true,`Platform width ${width}`);
      const mobile=width<1024;
      assert.equal(await ev("!!document.querySelector('aside.workspace-sidebar').getClientRects().length"),!mobile);
    }
    await view(1280);
    await setTheme("light");
    await go("/platform/vehicles?gps=installed");
    await verifyPage("Vehicle Directory","/platform/vehicles");
    await wait("vehicle rows for screenshot",has("Vehicle fixture"));
    const beforeRefresh = vehicleDirectoryRequests.length;
    const refreshControl = "document.querySelector('main .ds-refresh')";
    await ev(`(()=>{const control=${refreshControl};control.click();control.click();})()`);
    await wait("vehicle directory refresh busy",refreshControl+".disabled");
    await wait("vehicle directory refresh completed",has("Vehicle fixture")+" && !"+refreshControl+".disabled");
    assert.equal(vehicleDirectoryRequests.length,beforeRefresh+1);
    assert.equal(vehicleDirectoryRequests.at(-1).gps,"installed");
    assert.equal(await ev("location.search"),"?gps=installed");

    await screenshot("shell-platform-light-1280");
    await view(390);
    const drawer = "document.querySelector('#workspace-navigation-drawer')";
    const openSidebar = "document.querySelector('[aria-label=\"Open sidebar\"]')";
    await wait("mobile sidebar trigger",`${openSidebar}.getClientRects().length>0`);
    await ev(openSidebar+".focus()");
    assert.equal(await ev(`document.activeElement===${openSidebar}`),true);
    await ev(openSidebar+".click()");
    await wait("drawer modal and initial focus",`${drawer}.matches(':modal') && document.activeElement.getAttribute('aria-label')==='Close navigation'`);
    assert.equal(await ev("getComputedStyle(document.documentElement).overflow"),"hidden");
    await ev(accountMenu+".focus()");
    assert.equal(await ev(`${drawer}.contains(document.activeElement)`),true);
    await screenshot("shell-platform-drawer-light-390");
    await keyPress("Escape",27);
    await wait("drawer Escape and focus restoration",`!${drawer}.open && document.activeElement===${openSidebar}`);
    await ev(openSidebar+".click()");
    await view(1024);
    await wait("drawer resize clears modal and scroll lock",`!${drawer}.open && getComputedStyle(document.documentElement).overflow!=='hidden'`);
    await view(768);
    await ev(openSidebar+".click()");
    await ev(drawer+".querySelector('a[href=\"/platform/customers\"]').click()");
    await verifyPage("Customers","/platform/customers");
    await wait("navigation closes drawer",`!${drawer}.open`);
    await view(1280);
    await ev(accountMenu+".focus()");
    await ev(accountMenu+".click()");
    await wait("keyboard account disclosure",accountMenu+".parentElement.open");
    await keyPress("Escape",27);
    await wait("account focus restoration",`!${accountMenu}.parentElement.open && document.activeElement===${accountMenu}`);
    await ev(accountMenu+".click()");
    await ev("document.querySelector('header').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))");
    await wait("outside dismisses account",`!${accountMenu}.parentElement.open`);
    await ev("document.querySelector('a[href=\"#workspace-content\"]').focus()");
    await ev("document.querySelector('a[href=\"#workspace-content\"]').click()");
    await wait("skip focuses content","document.activeElement.id==='workspace-content'");

    for(const slug of ["tracknova","fleetorbit"]){
      profiles.reseller = {...profiles.reseller,slug};
      await seed("reseller");
      await go("/reseller/customers?status=active");
      await verifyPage("Customers","/reseller/customers");
      assert.equal(await ev("document.querySelector('.platform-search-trigger')?.getAttribute('aria-label')"),"Global Search","Reseller shell exposes Decision 7 search");
      assert.equal(await ev("document.querySelector('.platform-search-dialog')?.getAttribute('aria-label')"),"Reseller Search","Reseller search is workspace-scoped, not Platform search");
      assert.equal(await ev("!!document.querySelector('aside a[href=\"/reseller/customers/new\"]')"),false,"Create Customer is not a separate Reseller sidebar destination");
      await ev("[...document.querySelectorAll('main a')].find(a=>a.textContent.trim()==='Create Customer').click()");
      await verifyPage("Create Customer","/reseller/customers");
      assert.equal(await ev(breadcrumb+".querySelector('a[href=\"/reseller/customers\"]').textContent"),"Customers");
      await cdp("Page.reload");
      await verifyPage("Create Customer","/reseller/customers");
      await ev("history.back()");
      await wait("reseller Back restores query","location.search==='?status=active'");
      await verifyPage("Customers","/reseller/customers");
      await ev("history.forward()");
      await verifyPage("Create Customer","/reseller/customers");
      await go("/reseller/customers/8");
      await verifyPage("Customer Details","/reseller/customers");
      await wait("authenticated reseller logo",`document.querySelector('aside img[src*="/${slug}/assets/logo"]')?.naturalWidth>0`);
      await setTheme("dark");
      await wait("dark reseller logo",`document.querySelector('aside .brand-logo-dark')?.getClientRects().length>0`);
      await screenshot(`shell-reseller-${slug}-dark-1280`);
    }

    if(process.env.STEP435_SHELL_SCREENSHOTS){
      await go("/reseller/dashboard");
      await wait("reseller dashboard analytics",has("Ready and Available GPS Devices")+" && "+has("Customer Type"));
      assert.equal(await ev("document.querySelector('.reseller-kpis .ds-metric-value').textContent"),"3");
      assert.equal(await ev("document.querySelector('.reseller-kpis a[href=\"/reseller/inventory?lifecycle=available&readiness=ready\"]')!==null"),true);
      for(const [width,height] of [[390,800],[768,900],[1024,768],[1280,720],[1366,641],[1440,900],[1920,1080]]){
        await view(width,height);
        for(const theme of ["light","dark"]){
          await setTheme(theme);
          await wait("reseller capture theme",`document.documentElement.dataset.theme==='${theme}'`);
          assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth"),true,`Reseller dashboard overflow at ${width}`);
          await screenshot(`reseller-dashboard-${theme}-${width}x${height}`);
          if(width===1366){
            const {cssContentSize}=await cdp("Page.getLayoutMetrics");
            const {data}=await cdp("Page.captureScreenshot",{format:"png",captureBeyondViewport:true,
              clip:{x:0,y:0,width,height:Math.ceil(cssContentSize.height),scale:1}});
            fs.writeFileSync(path.join(process.env.STEP435_SHELL_SCREENSHOTS,`reseller-dashboard-${theme}-full.png`),Buffer.from(data,"base64"));
            console.log("Reseller dashboard height",theme,cssContentSize.height);
            assert.deepEqual(await ev(`(()=>{
              const row=[...document.querySelectorAll('.reseller-analytics .analysis-panel')].map(e=>Math.round(e.getBoundingClientRect().height));
              const art=[...document.querySelectorAll('.reseller-kpis img')];
              const sidebar=getComputedStyle(document.querySelector('.workspace-sidebar'),'::before');
              const clearance=art.every(img=>{
                const bounds=new Range();bounds.selectNodeContents(img.parentElement.querySelector('.ds-metric-value'));
                const r=bounds.getBoundingClientRect(), artwork=img.getBoundingClientRect();
                return r.right<=artwork.left+.5 && r.bottom<=img.parentElement.getBoundingClientRect().bottom;
              });
              return [new Set(row).size,art.length,art.every(img=>img.naturalWidth>0),
                sidebar.backgroundImage.includes('fleet-highway'),sidebar.pointerEvents,document.querySelectorAll('.reseller-stock-track').length,clearance];
            })()`),[1,4,true,true,"none",4,true]);
          }
        }
      }
      await view(1366,641);
      await wait("reseller donut visible","!!document.querySelector('path.recharts-sector')");
      const point=await ev(`(()=>{
        const path=document.querySelector('path.recharts-sector'), r=path.getBoundingClientRect();
        for(let y=r.top+3;y<r.bottom;y+=3) for(let x=r.left+3;x<r.right;x+=3)
          if(document.elementFromPoint(x,y)===path) return {x,y};
      })()`);
      assert.ok(point);
      await cdp("Input.dispatchMouseEvent",{type:"mouseMoved",...point});
      await wait("reseller donut tooltip",`document.querySelector('.analysis-donut-tooltip-slot .analysis-tooltip')?.innerText.includes('Business')`);
      assert.equal(await ev("document.querySelector('.analysis-tooltip').getBoundingClientRect().top>=document.querySelector('.analysis-donut-total').getBoundingClientRect().bottom"),true);
      await screenshot("reseller-chart-hover-dark");
      await cdp("Input.dispatchMouseEvent",{type:"mouseMoved",x:270,y:80});
      for(const theme of ["light","dark"]){
        await setTheme(theme);
        for(const [index,label] of ["Business","Active"].entries()){
          const target=await ev(`(()=>{
            const shape=document.querySelectorAll('[data-platform-chart=donut]')[${index}].querySelector('path.recharts-sector');
            const r=shape.getBoundingClientRect();
            for(let y=r.top+3;y<r.bottom;y+=3) for(let x=r.left+3;x<r.right;x+=3)
              if(document.elementFromPoint(x,y)===shape) return {x,y};
          })()`);
          assert.ok(target,label);
          await cdp("Input.dispatchMouseEvent",{type:"mouseMoved",...target});
          const tooltip=`document.querySelectorAll('.analysis-donut-tooltip-slot')[${index}]?.querySelector('.analysis-tooltip')`;
          await wait(label+" reseller tooltip",`${tooltip}?.innerText.includes(${JSON.stringify(label)}) &&
            ${tooltip}.innerText.includes('2 (66.7%)')`);
          assert.equal(await ev(`${tooltip}.getBoundingClientRect().top >= document.querySelectorAll('.analysis-donut-total')[${index}].getBoundingClientRect().bottom`),true);
          await screenshot(`reseller-donut-${index}-hover-${theme}`);
          await cdp("Input.dispatchMouseEvent",{type:"mouseMoved",x:270,y:80});
        }
      }
      assert.equal(await ev("document.querySelectorAll('[aria-label=\"Recent Activity\"] li').length"),5);
      const dashboardActivity=await ev("document.querySelector('[aria-label=\"Recent Activity\"] ul').innerText");
      await ev("document.querySelector('[aria-label=\"Recent Activity\"]').scrollIntoView({block:'end'})");
      await screenshot("reseller-activity-preview");
      await ev(button("View All Activity")+".click()");
      await wait("reseller activity page one","document.querySelectorAll('dialog[open] li').length===25");
      await screenshot("reseller-activity-drawer");
      await ev("[...document.querySelectorAll('dialog[open] button')].find(button=>button.textContent==='Next').click()");
      await wait("reseller activity page two","document.querySelectorAll('dialog[open] li').length===3");
      await keyPress("Escape",27);
      await wait("reseller activity drawer closes","!document.querySelector('dialog[open]')");
      emptyResellerDashboard=true;
      await go("/reseller/dashboard");
      await wait("reseller zero stock",has("No GPS devices in reseller stock."));
      assert.equal(await ev("document.querySelectorAll('[data-platform-chart=donut], .reseller-stock-track').length"),0);
      await screenshot("reseller-dashboard-zero");
      emptyResellerDashboard=false;
      largeResellerDashboard=true;
      await go("/reseller/dashboard");
      await wait("reseller larger counts","document.querySelectorAll('.reseller-large-metric').length===4");
      assert.equal(await ev(`[...document.querySelectorAll('.reseller-large-metric')].every(value=>{
        const bounds=new Range();bounds.selectNodeContents(value);
        const r=bounds.getBoundingClientRect(), card=value.closest('.ds-metric');
        return r.right<=card.querySelector('img').getBoundingClientRect().left+.5 && r.bottom<=card.getBoundingClientRect().bottom;
      })`),true);
      await screenshot("reseller-dashboard-large-counts");
      largeResellerDashboard=false;
      for(const [name,route,text] of [
        ["customers","customers","Reseller customer fixture"],["onboarding","customers/new","Customer Type"],
        ["customer-detail","customers/8","Customer Overview"],["inventory","inventory","Search Devices"],
        ["settings","settings","Brand Identity"],["customers-empty","customers?q=missing","No customers match your filters."],
        ["customers-error","customers?q=failure","Customer directory temporarily unavailable."],
      ]){
        await go("/reseller/"+route);
        await wait("reseller "+name,has(text));
        for(const theme of ["light","dark"]){
          await setTheme(theme);
          await wait("reseller capture theme",`document.documentElement.dataset.theme==='${theme}'`);
          assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth"),true,name);
          await screenshot(`reseller-${name}-${theme}-1366x641`);
        }
        if(name==="inventory"){
          await wait("history button",`!!${button("History")}`);
          await ev(button("History")+".click()");
          await wait("history drawer data",has("Customer Allocation History")+" && "+has("PKT"));
          await screenshot("reseller-inventory-history-dark");
          await keyPress("Escape",27);
        }
        if(name==="settings"){
          const activity='document.querySelector(\'[aria-label="Recent Activity"]\')';
          const drawer="document.querySelector('dialog[open]')";
          const historyNext="[...document.querySelectorAll('dialog[open] button')].find(button=>button.textContent==='Next')";
          assert.equal(await ev(activity+".querySelectorAll('li').length"),5);
          assert.equal(await ev(activity+".querySelector('ul').innerText"),dashboardActivity);
          assert.deepEqual(await ev(`[...${activity}.querySelectorAll('time')].map(time=>[time.dateTime,time.textContent.includes('PKT')])`),
            Array.from({length:5},()=>["2026-01-01T00:00:00Z",true]));
          for(const theme of ["light","dark"]){
            await setTheme(theme);
            await ev(activity+".scrollIntoView({block:'end'})");
            assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth"),true);
            await screenshot("reseller-settings-activity-"+theme);
          }
          const requestCount=resellerActivityRequests.length;
          await ev(button("View All Activity")+".focus()");
          await ev(button("View All Activity")+".click()");
          await wait("settings first activity page",drawer+"?.querySelectorAll('li').length===25");
          assert.equal(resellerActivityRequests.length,requestCount);
          await screenshot("reseller-settings-activity-drawer");
          resellerActivityMode="error";
          await ev(historyNext+".click()");
          await wait("settings activity error",has("Activity temporarily unavailable."));
          resellerActivityMode="normal";
          await ev(button("Retry")+".click()");
          await wait("settings second activity page",drawer+"?.querySelectorAll('li').length===3");
          await keyPress("Escape",27);
          await wait("settings history closed and focus restored",`!${drawer} && document.activeElement===${button("View All Activity")}`);
          resellerActivityMode="empty";
          await go("/reseller/settings");
          await wait("settings empty activity",has("No activity recorded."));
          await ev(button("View All Activity")+".click()");
          await wait("settings empty history",drawer+"?.innerText.includes('No activity recorded.')");
          await keyPress("Escape",27);
          resellerActivityMode="normal";
          await go("/reseller/settings");
          await wait("settings activity restored",activity+"?.querySelectorAll('li').length===5");
          await cdp("Page.enable");
          await cdp("Page.setInterceptFileChooserDialog",{enabled:true});
          const hit=async expression=>{
            const point=await ev(`(()=>{
              const element=${expression};element.scrollIntoView({block:'center'});
              const rect=element.getBoundingClientRect();
              return {x:Math.round(rect.x+rect.width/2),y:Math.round(rect.y+rect.height/2)};
            })()`);
            await clickPoint(point);
          };
          const expectPicker=async(label,activate)=>{
            const before=fileChoosers.length;
            await activate();
            for(let attempt=0;attempt<20&&fileChoosers.length===before;attempt++) await new Promise(resolve=>setTimeout(resolve,20));
            assert.equal(fileChoosers.length,before+1,label);
          };
          for(const theme of ["light","dark"]){
            await setTheme(theme);
            await ev("document.querySelector('.reseller-file-row').parentElement.scrollIntoView({block:'center'})");
            assert.equal(await ev("document.querySelectorAll('.reseller-file-row input[type=file]').length"),3);
            assert.equal(await ev("document.querySelectorAll('.reseller-file-row [aria-live=polite]').length"),3);
            await screenshot(`reseller-brand-images-${theme}`);
            if(theme==="light"){
              for(let index=0;index<3;index++){
                const row=`document.querySelectorAll('.reseller-file-row')[${index}]`;
                const before=fileChoosers.length;
                await hit(row+".querySelector(':scope > span')");
                await hit(row+".querySelector('[aria-live=polite]')");
                assert.equal(fileChoosers.length,before,"Light theme field heading and placeholder");
                await expectPicker("Light theme Choose File",()=>hit(row+".querySelector('.reseller-file-trigger')"));
              }
            }
          }
          for(const [index,kind] of ["logo","dark-logo","favicon"].entries()){
            await wait("brand file controls available","document.querySelectorAll('.reseller-file-row input[type=file]').length===3");
            const row=`document.querySelectorAll('.reseller-file-row')[${index}]`;
            const choose=row+".querySelector('.reseller-file-trigger')";
            const before=fileChoosers.length;
            await hit(row+".querySelector(':scope > span')");
            await hit(row+".querySelector('[aria-live=polite]')");
            const blank=await ev(`(()=>{
              const form=${row}, rect=form.getBoundingClientRect();
              const point={x:Math.round(rect.x+2),y:Math.round(rect.y+2)};
              return document.elementFromPoint(point.x,point.y)===form?point:null;
            })()`);
            assert.ok(blank,"Blank point belongs to the form padding");
            await clickPoint(blank);
            assert.equal(fileChoosers.length,before,kind+" heading, placeholder and padding");
            await expectPicker(kind+" pointer activation",()=>hit(choose));
            assert.equal(await ev(row+".querySelector('[aria-live=polite]').textContent"),"No file chosen");
            await ev(choose+".focus()");
            await keyPress("Tab",9,8);
            await keyPress("Tab",9);
            await wait("brand file keyboard focus",choose+".matches(':focus:focus-visible')");
            for(const [key,code,keyCode,text] of [["Enter","Enter",13,"\r"],[" ","Space",32," "]]){
              await expectPicker(kind+" "+code,async()=>{
                await cdp("Input.dispatchKeyEvent",{type:"keyDown",key,code,windowsVirtualKeyCode:keyCode,text});
                await cdp("Input.dispatchKeyEvent",{type:"keyUp",key,code,windowsVirtualKeyCode:keyCode});
              });
            }
            await ev(`(()=>{
              const input=document.querySelectorAll('.reseller-file-row input[type=file]')[${index}];
              const files=new DataTransfer();
              files.items.add(new File([new Uint8Array([137,80,78,71])], 'fixture-${kind}.png', {type:'image/png'}));
              input.files=files.files;input.dispatchEvent(new Event('change',{bubbles:true}));
            })()`);
            await wait("selected filename "+kind,has("fixture-"+kind+".png"));
            if(index===0) await screenshot("reseller-brand-images-selected");
            const afterSelection=fileChoosers.length;
            await hit(row+".querySelector('[aria-live=polite]')");
            await hit(row+".querySelector('button[type=submit]')");
            await wait("brand upload feedback",has("Brand asset uploaded successfully."));
            assert.equal(resellerAssets.has(kind),true);
            const remove=`[...${row}.querySelectorAll('button')].find(button=>button.textContent==='Remove')`;
            await wait("remove brand asset control","!!"+remove);
            await hit(remove);
            // UI-IMP-09a: removal asks in the themed confirmation dialog.
            await wait("brand removal confirmation",`[...document.querySelectorAll('dialog[open]')].some(d=>d.innerText.includes('Remove this image?'))`);
            await ev(`[...[...document.querySelectorAll('dialog[open]')].at(-1).querySelectorAll('button')].find(b=>b.textContent.trim()==='Confirm').click()`);
            await wait("brand removal feedback",has("Brand asset removed successfully."));
            assert.equal(resellerAssets.has(kind),false);
            assert.equal(fileChoosers.length,afterSelection,kind+" filename, Upload and Remove");
          }
          await cdp("Page.setInterceptFileChooserDialog",{enabled:false});
        }
        await view(390,800);
        assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth"),true,`Reseller mobile overflow on ${name}`);
        await view(1366,641);
      }
      await go("/reseller/dashboard");
      await wait("reseller dashboard returned",has("Ready and Available GPS Devices"));
      await ev("document.querySelector('[aria-label=\"Collapse sidebar\"]').click()");
      await screenshot("reseller-sidebar-collapsed");
      await ev("document.querySelector('[aria-label=\"Expand sidebar\"]').click()");
      await view(390,800);
      await ev("document.querySelector('[aria-label=\"Open sidebar\"]').click()");
      await wait("reseller mobile drawer","document.querySelector('#workspace-navigation-drawer').open");
      await screenshot("reseller-mobile-navigation");
      await keyPress("Escape",27);
      await view(1280);
      for(const type of ["business","personal"]){
        await go("/reseller/customers/new");
        await wait("reseller onboarding form",has("Customer Type"));
        if(type==="personal") await ev("[...document.querySelectorAll('button[aria-pressed]')].find(b=>b.textContent.trim().startsWith('Personal')).click()");
        for(const [name,value] of Object.entries({name:"Browser "+type,adminFullName:"Browser Fixture Admin",
          adminEmail:`browser-${type}@example.test`})){
          await ev(`(()=>{
            const input=document.querySelector('input[name=${JSON.stringify(name)}]');
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)});
            input.dispatchEvent(new Event('input',{bubbles:true}));
          })()`);
        }
        await ev(button("Create Customer")+".click()");
        await wait("reseller "+type+" onboarding completion",has(type==="personal"?"Personal Customer Created":"Business Customer Created"));
        await wait("reseller manual invitation fallback",has("Copy Invitation Token"));
        await screenshot(`reseller-onboarding-${type}-complete`);
        await ev(button("View Customer")+".click()");
        await verifyPage("Customer Details","/reseller/customers");
      }
      resellerContrastFixture=true;
      await go("/reseller/dashboard");
      await wait("bright reseller fixture uploaded","getComputedStyle(document.querySelector('.reseller-branded')).getPropertyValue('--brand-highlight').trim()==='#f8fa00'");
      await wait("bright reseller dashboard loaded",has("Ready and Available GPS Devices"));
      await view(1366,641);
      await setTheme("light");
      await wait("reseller light theme","document.documentElement.dataset.theme==='light'");
      assert.equal(await ev("getComputedStyle(document.querySelector('.workspace-brand-row')).backgroundColor"),"rgba(0, 0, 0, 0)");
      const contrast=await ev(`(()=>{
        const sidebar=document.querySelector('.workspace-sidebar'), active=sidebar.querySelector('[aria-current=page]');
        const context=document.createElement('canvas').getContext('2d');
        const swatch=sidebar.appendChild(document.createElement('span'));
        const lum=color=>{
          context.fillStyle=color;context.fillRect(0,0,1,1);
          const [r,g,b]=[...context.getImageData(0,0,1,1).data].slice(0,3).map(byte=>{
            const c=byte/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;
          });
          return .2126*r+.7152*g+.0722*b;
        };
        const foreground=lum(getComputedStyle(active).color);
        const ratios=['--reseller-nav-active','--reseller-nav-base'].map(token=>{
          swatch.style.backgroundColor='var('+token+')';
          return (foreground+.05)/(lum(getComputedStyle(swatch).backgroundColor)+.05);
        });
        swatch.remove();return Math.min(...ratios);
      })()`);
      assert.ok(contrast>=4.5,`Reseller bright-brand navigation contrast: ${contrast}`);
      await screenshot("reseller-light-sidebar-bright-brand");
      await view(390,800);
      await ev("document.querySelector('[aria-label=\"Open sidebar\"]').click()");
      await wait("light reseller navigation drawer","document.querySelector('#workspace-navigation-drawer').open");
      assert.equal(await ev("getComputedStyle(document.querySelector('#workspace-navigation-drawer > div')).backgroundColor"),"rgba(0, 0, 0, 0)");
      await screenshot("reseller-light-sidebar-mobile");
      await keyPress("Escape",27);
      resellerContrastFixture=false;
      await view(1280);
    }

    unreadCount=3;
    if(process.env.STEP435_CUSTOMER_VISUAL){
      const baseline=process.env.STEP435_CUSTOMER_VISUAL==="before";
      for(const type of ["business","personal"]){
        const personal=type==="personal";
        for(const slug of [null,personal?"fleetorbit":"tracknova"]){
          tenantBrand=slug?fixtureBrand(slug):null;
          profiles.tenant={...profiles.tenant,customerType:type,role:"tenant_admin",resellerSlug:slug};
          await seed("tenant");
          const routes=["dashboard","vehicles","devices","reports","alerts","notifications","account","billing",...(!personal?["fleet","users"]:[])];
          await view(1366,641);
          for(const route of slug?["dashboard"]:routes){
            await go("/"+route);
            await wait("customer page "+route,"!!document.querySelector('main h1')");
            for(const theme of ["light","dark"]){
              await setTheme(theme);
              await wait("customer theme "+theme,`document.documentElement.dataset.theme==='${theme}'`);
              if(route==="vehicles")await wait("fixture vehicle",has("Courier Van"));
              if(route==="devices")await wait("fixture device",has("Courier GPS"));
              if(!baseline){
                assert.equal(await ev("!!document.querySelector('.customer-page-header h1')"),true);
                assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth"),true,route);
              }
              await screenshot(`${type}-${slug??"sna"}-${route}-${theme}-1366x641`);
            }
          }
          if(!baseline&&!slug){
            const fill=(selector,value)=>ev(`(()=>{const field=document.querySelector(${JSON.stringify(selector)});
              Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(field,${JSON.stringify(value)});
              field.dispatchEvent(new Event("input",{bubbles:true}));})()`);
            await go("/dashboard");
            const gpsMetric="document.querySelector('.customer-dashboard-kpis > :last-child .ds-metric-value')";
            const freshness="document.querySelector('.customer-dashboard-actions time')";
            const refresh=button("Refresh");
            await wait("completed dashboard refresh",`Boolean(${freshness}) && ${gpsMetric}?.textContent==='1'`);
            const successfulAt=await ev(freshness+".dateTime");
            customerVehicleMode="error";
            const beforeRefresh=vehicleRequests;
            await ev(`(()=>{const button=${refresh};button.click();button.click();})()`);
            await wait("failed dashboard refresh",has("Vehicle data temporarily unavailable."));
            assert.equal(vehicleRequests-beforeRefresh,1);
            assert.equal(await ev(freshness+".dateTime"),successfulAt);
            for(const theme of ["light","dark"]){
              await setTheme(theme);
              await wait("dashboard error theme",`document.documentElement.dataset.theme==='${theme}'`);
              assert.equal(await ev(`${gpsMetric}.textContent==='Unavailable' && ${gpsMetric}.dataset.valueKind==='text'`),true);
              const fits=await ev(`(()=>{const value=${gpsMetric};const range=new Range();range.selectNodeContents(value);
                return range.getBoundingClientRect().right < value.parentElement.querySelector('.ds-metric-artwork').getBoundingClientRect().left;})()`);
              assert.equal(fits,true);
              await screenshot(type+"-gps-unavailable-"+theme);
            }
            for(const [mode,label] of [["unknown","Unknown"],["mixed","Unknown"],["offline","0"],["no-gps","No GPS"],["empty","0"],["large","12345"],["uploaded","2"]]){
              customerVehicleMode=mode;
              await ev(refresh+".click()");
              await wait("dashboard connectivity "+mode,`${gpsMetric}?.textContent===${JSON.stringify(label)} && ${freshness}?.dateTime!==${JSON.stringify(successfulAt)}`);
              if(mode==="large"){
                await screenshot(type+"-large-kpi");
                const panel="document.querySelector('[aria-label=\"Vehicle shortcuts\"]').parentElement.parentElement";
                const pageSize=personal?3:5;
                assert.equal(await ev(panel+".querySelectorAll('li').length"),pageSize);
                await ev(`${panel}.querySelector('[aria-label="Dashboard Vehicles Pagination"] button:last-child').click()`);
                await wait("last dashboard record",`${panel}.innerText.includes('Vehicle ID #12354')`);
                const search='input[type="search"]';
                for(const query of ["SNA-101","hiace","12354"]){
                  await fill(search,query);
                  await wait("dashboard search "+query,`${panel}.innerText.includes(${JSON.stringify(query==="hiace"?"Courier Van":query)})`);
                }
                assert.equal(await ev(panel+".querySelectorAll('li').length"),1);
                assert.match(await ev(panel+".innerText"),/Showing 1 of 12,345 vehicles/);
                await fill(search,"missing fixture");
                await wait("dashboard search no results",has("No vehicles match your search."));
                await fill(search,"");
                await wait("dashboard search reset",`${panel}.innerText.includes('Vehicle ID #10')`);
              }
              if(mode==="uploaded"){
                await wait("dashboard authenticated image","document.querySelector('.customer-vehicle-photo')?.naturalWidth===32");
                await screenshot(type+"-dashboard-imagery");
                await go("/vehicles");
                await wait("directory authenticated image","document.querySelector('.customer-vehicle-photo')?.naturalWidth===32");
                await screenshot(type+"-directory-imagery");
              }
            }
            customerVehicleMode="default";
            customerReportMode="error";
            await go("/reports");
            await wait("report filters",`Boolean(${button("Apply Filters")})`);
            await ev(button("Apply Filters")+".click()");
            await wait("report error",has("Historical telemetry is temporarily unavailable."));
            customerReportMode="active";
            // Refresh stays disabled until the debounced vehicle list has loaded; clicking earlier is ignored.
            await wait("report refresh ready after error","!"+button("Refresh")+".disabled");
            await ev(button("Refresh")+".click()");
            await wait("report retry populated",has("Fixture Report Vehicle"));
            for(const label of ["Stops","Mileage","Fleet activity"]){
              await ev(button(label)+".click()");
              await wait("report populated "+label,has("Fixture Report Vehicle"));
            }
            customerReportMode="empty";
            await wait("report refresh ready before empty","!"+button("Refresh")+".disabled");
            await ev(button("Refresh")+".click()");
            // Empty-state copy is type-specific since the enterprise redesign (2b3ae85); the Fleet activity tab is active here.
            await wait("empty report",has("No fleet activity records are available for the selected vehicles and dates."));
            customerBillingMode="error";
            await go("/billing");
            await wait("billing failure",has("Customer billing fixture unavailable."));
            customerBillingMode="active";
            await ev(button("Retry Subscription")+".click()");
            await ev(button("Retry Invoices")+".click()");
            await wait("billing retries recover",has("Fixture Active Plan")+" && "+has("USD 100.00"));
            await ev(button("FIXTURE-001")+".click()");
            await wait("customer invoice detail",has("Fixture service"));
            await screenshot(type+"-populated-billing");
            customerBillingMode="empty";
            await go("/alerts/events/1");
            await wait("alert detail data",has("Fixture Alert")+" && "+has("PKT"));
            await screenshot(type+"-alert-details");
            await go("/billing/invoices/1/print");
            await wait("canonical customer invoice",has("FIXTURE-001")+" && "+has("Print Invoice"));
            await screenshot(type+"-invoice-print");
            await go("/account");
            const profileField='input[autocomplete="name"]';
            await wait("profile form ready",`Boolean(document.querySelector(${JSON.stringify(profileField)}))`);
            await fill(profileField,"Rejected Profile");
            await ev(button("Save Profile")+".click()");
            await wait("profile validation feedback",has("Profile validation fixture."));
            await fill(profileField,"Updated Fixture Customer");
            await ev(button("Save Profile")+".click()");
            await wait("profile saved",has("Profile saved."));
            await go("/account");
            await wait("profile value survived refresh",`document.querySelector(${JSON.stringify(profileField)})?.value==='Updated Fixture Customer'`);
            if(!personal){
              await go("/fleet");
              await wait("fleet directory loaded",has("Deliveries")+" && "+has("Fixture Driver"));
              await ev(button("Create Group")+".click()");
              await wait("group form open","!!document.querySelector('dialog[open] input[name=name]')");
              await fill('dialog[open] input[name=name]',"Airport Routes");
              await ev("document.querySelector('dialog[open] form').requestSubmit()");
              await wait("group creation feedback",has("Vehicle group created.")+" && "+has("Airport Routes"));
              await ev(button("Add Driver")+".click()");
              await wait("driver form open","!!document.querySelector('dialog[open] input[name=fullName]')");
              await fill("dialog[open] input[name=fullName]","Fixture Relief Driver");
              await ev("document.querySelector('dialog[open] form').requestSubmit()");
              await wait("driver creation feedback",has("Driver added.")+" && "+has("Fixture Relief Driver"));
              await go("/users");
              await wait("user directory loaded",has("Company Users"));
              await ev(button("Add User")+".click()");
              await wait("user form open","!!document.querySelector('dialog[open] input[type=email]')");
              await fill("dialog[open] input[name=fullName]","Fixture New Viewer");
              await fill("dialog[open] input[name=email]","taken@example.test");
              await fill("dialog[open] input[name=password]","disposable-browser-only");
              await ev("document.querySelector('dialog[open] form').requestSubmit()");
              await wait("duplicate user validation",has("Email already exists."));
              await fill("dialog[open] input[name=email]","new-viewer@example.test");
              await ev("document.querySelector('dialog[open] form').requestSubmit()");
              await wait("user creation feedback",has("Fixture New Viewer was added."));
            }
            await go("/vehicles");
            await wait("vehicle directory",has("Courier Van"));
            assert.equal(await ev("!!document.querySelector('main ul img, main table') || document.querySelectorAll('main li').length===2"),true);
            await ev(button("Add Vehicle")+".click()");
            await wait("vehicle editor","!!document.querySelector('dialog[open] input[type=file]')");
            assert.equal(await ev("document.querySelector('dialog[open] input[type=file]').hidden"),true);
            await cdp("Page.enable");
            await cdp("Page.setInterceptFileChooserDialog",{enabled:true});
            const chooserCount=fileChoosers.length;
            await ev("[...document.querySelectorAll('dialog[open] p')].find(p=>p.textContent==='Upload Image').click()");
            assert.equal(fileChoosers.length,chooserCount);
            await clickPoint(await ev(`(()=>{const target=${button("Choose File")};target.scrollIntoView({block:"center"});
              const {x,y,width,height}=target.getBoundingClientRect();return {x:x+width/2,y:y+height/2};})()`));
            for(let attempt=0;attempt<20&&fileChoosers.length===chooserCount;attempt++) await new Promise(resolve=>setTimeout(resolve,20));
            assert.equal(fileChoosers.length,chooserCount+1);
            await cdp("Page.setInterceptFileChooserDialog",{enabled:false});
            await keyPress("Escape",27);
            await wait("vehicle editor dismissed","!document.querySelector('dialog[open]')");
            for(const [width,height] of [[390,844],[768,900],[1024,768],[1280,720],[1366,768],[1440,900],[1648,928],[1920,1080]]){
              await view(width,height);
              await go(width<=768?"/vehicles":"/dashboard");
              await wait("customer responsive page","!!document.querySelector('.customer-page-header h1')");
              assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth"),true,type+" "+width);
              await screenshot(`${type}-${width}x${height}-responsive`);
            }
          }
        }
      }
      await view(1280);
    }
    for(const [type,role,slug] of [
      ["business","tenant_admin","tracknova"],["business","manager","fleetorbit"],
      ["business","viewer",null],["personal","tenant_admin","tracknova"],
    ]){
      const personal=type==="personal";
      tenantBrand=slug?fixtureBrand(slug):null;
      profiles.tenant={...profiles.tenant,customerType:type,role,resellerSlug:slug,tenantName:personal?"Fixture Personal":"Fixture Logistics"};
      await seed("tenant");
      await go("/dashboard");
      await verifyPage(personal?"My Dashboard":"Fleet Dashboard","/dashboard");
      assert.equal(await ev("document.querySelector('.platform-search-trigger')?.getAttribute('aria-label')"),"Global Search","Tenant shell exposes Decision 7 search");
      assert.equal(await ev("document.querySelector('.platform-search-dialog')?.getAttribute('aria-label')"),"Workspace Search","Tenant search is workspace-scoped, not Platform search");
      const destinations=await ev("[...document.querySelectorAll('aside nav a')].map(a=>a.pathname)");
      assert.equal(destinations.includes("/fleet"),!personal);
      assert.equal(destinations.includes("/users"),!personal&&role==="tenant_admin");
      assert.equal(destinations.includes("/billing"),role==="tenant_admin");
      await go("/users");
      if (!personal && role === "tenant_admin") {
        await wait("user directory loaded",has("Company Users"));
        await ev(button("Add User")+".focus();"+button("Add User")+".click()");
        await wait("add user dialog", "!!document.querySelector('dialog[open] form')");
        await ev("document.querySelector('dialog[open] form').requestSubmit()");
        assert.equal(batchCreateAttempts,0);
        await ev(`(()=>{const form=document.querySelector('dialog[open] form');
          form.elements.fullName.value='Fixture User';form.elements.email.value='batch-c@example.test';
          form.elements.password.value='fixture-only-password';
          form.requestSubmit();form.requestSubmit();})()`);
        await wait("create user busy disables fields","!!document.querySelector('dialog[open] fieldset:disabled')");
        await wait("user server validation result",has("Fixture rejected the submission."));
        assert.equal(batchCreateAttempts,1);
        assert.equal(await ev(`document.querySelector('dialog[open]').getAttribute('aria-describedby')`),"add-user-error");
        assert.equal(await ev(`document.querySelector('dialog[open] input[type=email]').value`),"batch-c@example.test");
        await keyPress("Escape",27);
        await wait("add user focus restored",`!document.querySelector('dialog[open]') && document.activeElement===${button("Add User")}`);
        for (const theme of ["light", "dark"]) {
          await setTheme(theme);
          assert.equal(await ev("!!Array.from(document.querySelectorAll('main li')).find(row=>row.textContent.includes('You cannot change your own role.') && row.textContent.includes('Company Administrator') && !row.querySelector('select, button'))"),true);
          assert.equal(await ev(`!!document.querySelector('select[aria-label="Role for viewer@example.test"]:enabled')`),true);
          assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth"),true);
          await screenshot(`user-management-protected-role-${theme}`);
        }
      } else {
        // WC-15 D-22: the restriction is shown as an access notice on /users instead of a silent redirect.
        await wait("user management remains restricted",at("/users")+" && document.querySelector('.ds-page-notice[data-kind=access] h1')!==null");
        assert.equal(await ev("document.body.innerText.includes('Company Users') || document.body.innerText.includes('viewer@example.test') || [...document.querySelectorAll('main button')].some(b=>/Add User|Invite/.test(b.textContent))"),false);
        assert.equal(await ev("!!document.querySelector('.ds-page-notice a[href=\"/dashboard\"]')"),true);
      }

      for(const href of ["/vehicles","/tracking","/devices","/reports","/alerts","/notifications","/account"]) assert.ok(destinations.includes(href),href);
      await wait("tenant unread count",`!!document.querySelector('summary[aria-label="Notifications, 3 unread"]')`);
      await ev("document.querySelector('summary[aria-label=\"Notifications, 3 unread\"]').focus()");
      await ev("document.querySelector('summary[aria-label=\"Notifications, 3 unread\"]').click()");
      await wait("notification history opens",has("No notifications yet."));
      await keyPress("Escape",27);
      await wait("notification escape closes panel",`!document.querySelector('summary[aria-label="Notifications, 3 unread"]').parentElement.open`);
      if(slug) await wait("authenticated tenant brand",`document.querySelector('aside img[src*="/${slug}/assets/logo"]')?.naturalWidth>0`);
      if (!personal && role==="tenant_admin") {
        // AUTODEV-02: an alert opens the vehicle route on its PKT day and the trip that covers the alert time.
        const priorReportMode=customerReportMode;customerReportMode="active";
        await go("/alerts/events/2");
        await wait("alert route link",has("Route Alert")+" && Boolean([...document.querySelectorAll('main a')].find(a=>a.textContent==='View Route at Alert Time'))");
        await ev("[...document.querySelectorAll('main a')].find(a=>a.textContent==='View Route at Alert Time').click()");
        await wait("route at alert time","location.pathname==='/vehicles' && new URLSearchParams(location.search).get('section')==='playback' && !!document.querySelector('section[aria-label=\"Trip route\"]')");
        assert.equal(new URL(await ev("location.href")).searchParams.get("at"),"2026-01-01T10:05:00Z");
        const tripRequest=reportRequests.filter(entry=>entry.type==="trips").at(-1);
        assert.equal(tripRequest.query.from,"2025-12-31T19:00:00.000Z","the report opens on the alert's PKT day");
        assert.equal(tripRequest.query.to,"2026-01-01T19:00:00.000Z");
        await go("/alerts/events/3");
        await wait("parked alert route link",has("Parked Alert"));
        await ev("[...document.querySelectorAll('main a')].find(a=>a.textContent==='View Route at Alert Time').click()");
        await wait("no covering trip notice",has("No verified trip on this page covers"));
        assert.equal(await ev("!document.querySelector('section[aria-label=\"Trip route\"]')"),true,"no route is opened when no trip covers the alert");
        customerReportMode=priorReportMode;
        rejectAlertDetail=true;
        await go("/alerts/events/1");
        await wait("alert detail read error",has("Alert details temporarily unavailable."));
        rejectAlertDetail=false;
        await ev(button("Retry")+".click()");
        await wait("alert detail recovered",has("Fixture Alert"));
        for (const theme of ["light","dark"]) {
          await setTheme(theme);
          await wait("severity badge theme",`document.documentElement.dataset.theme===${JSON.stringify(theme)}`);
          assert.ok(await ev(`(()=>{
            const badge=[...document.querySelectorAll('main article .rounded-full')].find(node=>node.textContent==="Warning");
            if(!badge)return 0;
            const style=getComputedStyle(badge);
            const luminance=color=>{
              const channels=color.match(/[0-9.]+/g).slice(0,3).map(Number).map(v=>v/255);
              return channels.reduce((sum,v,i)=>sum+[.2126,.7152,.0722][i]*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4),0);
            };
            const values=[luminance(style.color),luminance(style.backgroundColor)];
            return (Math.max(...values)+.05)/(Math.min(...values)+.05);
          })()`)>=4.5,"Warning badge contrast in "+theme);
        }

        await ev(button("Refresh")+".click()");
        await wait("alert detail refresh settled",has("Fixture Alert")+" && !document.querySelector('main .ds-refresh').disabled");
        rejectAlertSettings=true;
        await go("/alerts");
        await wait("alert settings read error",has("Alert settings temporarily unavailable."));
        rejectAlertSettings=false;
        await ev(button("Retry")+".click()");
        await wait("alert settings recovered",has("No matching alerts."));
        await ev(button("Preferences")+".click()");
        await wait("alert preferences mounted",has("Receive in-app alerts"));
        rejectAlertSettings=true;
        await ev(`(()=>{const checkbox=[...document.querySelectorAll('input[type="checkbox"]')].find(input=>input.parentElement.textContent.includes("Receive in-app alerts"));checkbox.click();})()`);
        await wait("mutation success and reload warning distinguished",has("Alert delivery preferences updated.")+" && "+has("The latest settings could not be loaded."));
        assert.equal(await ev(`!![...document.querySelectorAll('[role="alert"]')].find(node=>node.textContent.includes("latest settings"))`),false,"A successful mutation is not reported as a failed mutation");
        rejectAlertSettings=false;
      }
      await go("/notifications");
      await wait("notification filter available","!!document.querySelector('main select option[value=true]')");
      await ev(`(()=>{const select=document.querySelector('main select option[value=true]').parentElement;select.value='true';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      await wait("filtered notifications settled",has("No matching notifications.")+" && !document.querySelector('main .ds-refresh').disabled");
      const beforeNotifications=notificationQueries.length;
      await ev(`(()=>{const control=document.querySelector('main .ds-refresh');control.click();control.click();})()`);
      await wait("notification refresh settled",has("No matching notifications.")+" && !document.querySelector('main .ds-refresh').disabled");
      assert.equal(notificationQueries.length,beforeNotifications+1);
      assert.equal(notificationQueries.at(-1).unread,"true");
      if(personal){
        customerVehicleMode="batch-d-images";
        for(const [width,theme] of [[390,"light"],[1280,"dark"]]){
          await view(width,641);
          await go("/vehicles?fixtureImages="+theme);
          await wait("vehicle image placeholder",`!!document.querySelector('main [data-image-state="loading"]')`);
          const imageSlot=`document.querySelector('main .customer-vehicle-image')`;
          const initial=await ev(`[${imageSlot}.clientWidth,${imageSlot}.clientHeight]`);
          await setTheme(theme);
          await wait("vehicle fixture images settle",`document.querySelectorAll('main [data-image-state="loaded"]').length===3 &&
            !!document.querySelector('main [data-image-state="failed"] .customer-vehicle-fallback') &&
            !!document.querySelector('main [data-image-state="missing"] .customer-vehicle-fallback')`);
          assert.deepEqual(await ev(`[${imageSlot}.clientWidth,${imageSlot}.clientHeight]`),initial);
          assert.deepEqual(await ev(`[...document.querySelectorAll('main .customer-vehicle-photo')].map(img=>[
            img.naturalWidth,img.naturalHeight,getComputedStyle(img).objectFit
          ]).sort((a,b)=>a[0]-b[0])`),[[18,64,"cover"],[40,40,"cover"],[64,18,"cover"]]);
          assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth"),true);
          await screenshot("batch-d-vehicle-images-"+theme);
        }
        customerVehicleMode="tracking";
        mapFixtureCount=8;
        await view(390,520);
        await go("/tracking?fixtureRoster=long");
        const rosterScroll=`document.querySelector('[aria-label="Scrollable Vehicle Roster"]')`;
        await wait("scrollable tracking roster",`!!${rosterScroll} && ${rosterScroll}.scrollHeight>${rosterScroll}.clientHeight`);
        await ev(rosterScroll+".focus()");
        await keyPress("ArrowDown",40);
        await wait("tracking roster keyboard scroll",rosterScroll+".scrollTop>0");
        assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth"),true);
        await screenshot("batch-d-tracking-roster");
        customerVehicleMode="normal";
        mapFixtureCount=3;
        await view(1280);
      }
      await go("/vehicles");
      await wait("vehicle controls ready",has("Courier Van")+" && !!document.querySelector('main input[type=search]')");
      assert.equal(await ev(`Boolean(${button("Add Vehicle")})`),role!=="viewer");
      for(const [width,theme] of [[390,"light"],[1280,"dark"]]){
        await view(width);
        await setTheme(theme);
        assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth"),true);
      }
      await ev(`(()=>{const field=document.querySelector('main input[type=search]');field.focus();
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,'Pool');
        field.dispatchEvent(new Event('input',{bubbles:true}));})()`);
      await wait("vehicle search applies",has("Pool Vehicle")+" && !"+has("Courier Van"));
      await ev(button("Clear Filters")+".click()");
      await wait("vehicle filter reset",has("Courier Van")+" && "+has("Pool Vehicle"));
      // AUTODEV-02: GPS status filter (a vehicle without a tracker is Not Installed) and its reset by Clear Filters.
      await ev(`(()=>{const e=document.querySelector('select[aria-label="Filter by GPS status"]');e.value="none";e.dispatchEvent(new Event("change",{bubbles:true}));})()`);
      await wait("not installed filter",has("Pool Vehicle")+" && !"+has("Courier Van"));
      await ev(`(()=>{const e=document.querySelector('select[aria-label="Filter by GPS status"]');e.value="online";e.dispatchEvent(new Event("change",{bubbles:true}));})()`);
      await wait("online filter",has("Courier Van")+" && !"+has("Pool Vehicle"));
      await ev(`(()=>{const e=document.querySelector('select[aria-label="Filter by GPS status"]');e.value="offline";e.dispatchEvent(new Event("change",{bubbles:true}));})()`);
      await wait("no offline vehicles",has("No vehicles match your filters."));
      await ev(button("Clear Filters")+".click()");
      await wait("gps filter reset",has("Courier Van")+" && "+has("Pool Vehicle")+" && document.querySelector('select[aria-label=\"Filter by GPS status\"]').value===''");
      if (!personal && role==="tenant_admin") {
        globalThis.formerDriverFixture=true;
        await go("/fleet");
        await wait("fleet group actions",has("Deliveries")+" && Boolean("+button("Delete")+")");
        await ev(button("Delete")+".click()");
        await wait("destructive group confirmation",`document.querySelector('dialog[open] [data-variant="danger"]')?.textContent==='Delete Group'`);
        // AUTODEV-02 and D-11: the confirmation states both consequences: enabled scoped rules block deletion, disabled ones go with it.
        assert.equal(await ev("document.querySelector('dialog[open]').innerText.includes('3 current vehicles will become ungrouped.') && document.querySelector('dialog[open]').innerText.includes('2 alert rules scoped to this group. Enabled rules block deletion until they are reassigned, disabled or deleted in Alerts; disabled rules are deleted with the group.')"),true);
        await keyPress("Escape",27);
        await wait("group confirmation closed","!document.querySelector('dialog[open]')");
        assert.equal(await ev(has("Deliveries")),true);
        await wait("driver action ready",has("Fixture Driver")+" && Boolean("+button("Deactivate")+")");
        // AUTODEV-02: each driver card names the current vehicle assignment.
        assert.equal(await ev(has("Assigned to Courier Van")),true);
        await keyPress("Tab",9);
        await ev(button("Deactivate")+".focus()");
        assert.equal(await ev(`getComputedStyle(document.activeElement).outlineStyle !== 'none'`),true);
        await ev(button("Deactivate")+".click()");
        await wait("driver destructive confirmation",`document.querySelector('dialog[open] [data-variant="danger"]')?.textContent==='Deactivate Driver'`);
        await keyPress("Escape",27);
        await wait("driver confirmation restores focus",`!document.querySelector('dialog[open]') && document.activeElement===${button("Deactivate")}`);
        assert.equal(await ev(has("Fixture Driver")),true);
        const driverFilter=`document.querySelector('select[aria-label="Driver status"]')`;
        await ev(driverFilter+".focus()");
        await keyPress("End",35);
        await wait("inactive driver filter hides active driver", "!"+has("Fixture Driver"));
        // AUTODEV-02: an inactive driver offers Reactivate (not Deactivate); reactivation explains that assignments stay ended.
        await wait("inactive driver offers reactivation",has("Former Driver")+" && Boolean("+button("Reactivate")+") && !"+button("Deactivate"));
        assert.equal(await ev(has("No current vehicle assignment")),true);
        await ev(button("Reactivate")+".click()");
        await wait("driver reactivated",has("Former Driver reactivated. Earlier vehicle assignments stay ended"));
        await wait("reactivated driver leaves the inactive filter","!"+has("Former Driver")+" || !"+button("Reactivate"));
        await ev(driverFilter+".focus()");
        globalThis.formerDriverFixture=false;
        await keyPress("Home",36);
        await wait("clearing driver filter restores driver",has("Fixture Driver"));
        await ev(button("Assignment History")+".focus();"+button("Assignment History")+".click()");
        await wait("assignment drawer receives focus",`document.querySelector('dialog[open]')?.contains(document.activeElement) && ${has("Current Van")}`);
        assert.equal(await ev(`!!document.querySelector('dialog[open] [role=region][tabindex="0"][aria-label="Vehicle Assignments"]')`),true);
        await view(390,520);
        // Assignment filters precede the paging action, so tab forward until it is reached.
        for(let step=0;step<8&&!(await ev(`document.activeElement===${button("Load More Assignments")}`));step++) await keyPress("Tab",9);
        await wait("drawer scrolls to keyboard focused paging action",`document.activeElement===${button("Load More Assignments")} && document.querySelector('dialog[open]').scrollTop>0`);
        await screenshot("batch-d-assignment-drawer");
        await ev(button("Load More Assignments")+".click();"+button("Load More Assignments")+".click()");
        await wait("assignment cursor appended",has("Historical Van")+" && "+has("Current Van"));
        assert.deepEqual(assignmentReads.slice(-2),[null,"opaque-fixture-cursor"]);
        assert.equal(await ev("Boolean("+button("Load More Assignments")+")"),false);
        await keyPress("Escape",27);
        await wait("assignment drawer restores focus",`!document.querySelector('dialog[open]') && document.activeElement===${button("Assignment History")}`);
        await view(1280);
        customerReportMode="paged";
        await go("/reports");
        await wait("report filter",`Boolean(${button("Apply Filters")})`);
        await ev(button("Apply Filters")+".click()");
        await wait("report first counted page",has("Page 1 of 2")+" && "+has("26 Matching Records"));
        await view(390);
        const reportTable=`document.querySelector('main [role="region"][tabindex="0"]')`;
        await ev(reportTable+".focus()");
        assert.equal(await ev(`${reportTable}.scrollWidth>${reportTable}.clientWidth && document.documentElement.scrollWidth<=innerWidth`),true);
        await keyPress("ArrowRight",39);
        await wait("report table scrolls by keyboard",reportTable+".scrollLeft>0");
        await view(1280);

        await ev("document.querySelector('nav[aria-label=\"Report Results Pagination\"] button:last-child').click()");
        await wait("report last counted page",has("Page 2 of 2"));
        assert.equal(reportRequests.at(-1).query.page,"2");
        customerReportMode="empty";



      }
      await go("/devices");
      await verifyPage(personal?"My GPS Devices":"Fleet GPS Devices","/devices");
      await wait("GPS device visible",has("Courier GPS")+" && !document.querySelector('main .ds-refresh').disabled");
      for (const [width, theme] of [[390, "light"], [1280, "dark"]]) {
        await view(width);
        await setTheme(theme);
        await wait("device page theme",`document.documentElement.dataset.theme===${JSON.stringify(theme)}`);
        assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth"),true,`${type} ${role} device page at ${width}`);
        if(role==="tenant_admin") await screenshot(`gs-device-${type}-${theme}-${width}`);
      }
      await go("/tracking");
      await verifyPage(personal?"My Tracking":"Live Fleet Tracking","/tracking");
      assert.equal(await ev(`!!document.querySelector('main button[aria-label="Fullscreen"][title="Fullscreen"]')`),true);

      assert.equal(await ev("document.querySelector('#workspace-content').dataset.layout"),"map");
      assert.equal(await ev("document.querySelectorAll('main').length"),1);
      if(role==="tenant_admin") await screenshot(`shell-${type}-tracking-1280`);
      if(process.env.STEP435_CUSTOMER_VISUAL==="after"){
        await go("/dashboard");
        await wait("dashboard shortcuts ready",has("View All Vehicles"));
        const shortcuts="[...document.querySelectorAll('[aria-label=\"Vehicle shortcuts\"] a')].map(a=>a.pathname)";
        assert.deepEqual(await ev(shortcuts),["/tracking","/vehicles","/devices",...(role==="tenant_admin"?["/billing"]:[])]);
        await go("/vehicles");
        await wait("role vehicle directory loaded",has("Courier Van"));
        assert.equal(await ev(`Boolean(${button("Add Vehicle")})`),role!=="viewer");
      }
    }
    await go("/platform/vehicles");
    await wait("tenant cannot open platform vehicle directory",at("/platform/login"));
    assert.equal(await ev("!!document.querySelector('.platform-search-trigger')"),false);
    await seed("platform");
    await view(1280);
    await go("/platform/dashboard");
    const searchTrigger="document.querySelector('.platform-search-trigger')";
    const searchDialog="document.querySelector('.platform-search-dialog')";
    const searchField=searchDialog+"?.querySelector('input')";
    const typeSearch=async query=>{
      await ev(`${searchField}.focus(); ${searchField}.select();`);
      await cdp("Input.insertText",{text:query});
    };
    await wait("platform search header","!!"+searchTrigger);
    for(const theme of ["light","dark"]){
      await setTheme(theme);
      await ev(searchTrigger+".click()");
      await wait("search modal focus",`${searchDialog}.matches(':modal') && document.activeElement===${searchField}`);
      await wait("empty query guidance",has("Enter at least two characters"));
      await screenshot(`search-${theme}-empty`);
      await typeSearch("fixture");
      await wait("search is loading",has("Searching records"));
      await wait("grouped results",has("Search fixture vehicle")+" && "+has("Search fixture SIM"));
      await screenshot(`search-${theme}-results`);
      await keyPress("Escape",27);
      await wait("focus restored to search trigger",`!${searchDialog}.open && document.activeElement===${searchTrigger}`);
    }
    await keyPress("k",75,2);
    await wait("shortcut opens search",searchDialog+".open");
    // AUTODEV-03 root cause of the "slow search in flight" flake: a dialog's close event is dispatched as a later task.
    // Closing and reopening within one task delivers that stale event after the reopen; it must not mark the open
    // search closed (aria-expanded false, no requests sent). This reproduces the race deterministically.
    await ev(`${searchDialog}.close(); ${searchTrigger}.click();`);
    await ev("new Promise(resolve=>setTimeout(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)),50))");
    assert.equal(await ev(`${searchDialog}.open && ${searchField}.getAttribute('aria-expanded')`),"true","a stale close event left the reopened search marked closed");
    const before=searchRequests.length;
    await typeSearch("slow");
    await wait("waiting for slow search",has("Searching records"));
    // WC-15: deterministic. The slow request must have reached the server (debounce elapsed) before the next query
    // is typed, and the stale answer must have been sent before checking that it was ignored.
    const until=async (label,test,limit=10000)=>{ const end=Date.now()+limit;
      while(!test()){ if(Date.now()>end) throw new Error("Timed out: "+label+" "+JSON.stringify({requests:searchRequests.slice(before),answered:searchAnswered,
        page:await ev(`JSON.stringify({open:${searchDialog}?.open,value:${searchField}?.value,active:document.activeElement?.outerHTML.slice(0,120),focus:document.hasFocus(),path:location.pathname,status:${searchDialog}?.querySelector('[role=status],[role=alert]')?.textContent})`)}));
        await new Promise(resolve=>setTimeout(resolve,25)); } };
    await until("slow search in flight",()=>searchRequests.slice(before).includes("slow"));
    const answeredBefore=searchAnswered.length;
    await typeSearch("fi");
    await typeSearch("fixture");
    await wait("new search wins",has("Search fixture vehicle"));
    await until("stale answer delivered",()=>searchAnswered.length>answeredBefore);
    await ev("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))");
    assert.deepEqual(searchRequests.slice(before),["slow","fixture"]);
    assert.equal(await ev(has("Stale search result")),false);
    await keyPress("ArrowDown",40);
    await wait("keyboard selects first result",`!!${searchField}.getAttribute('aria-activedescendant')`);
    await keyPress("Enter",13);
    await wait("vehicle search opens exact record filter",`location.pathname==='/platform/vehicles' && location.search==='?vehicleId=12'`);
    await keyPress("k",75,4);
    await wait("Meta shortcut opens search",searchDialog+".open");
    await typeSearch("error");
    await wait("search error",has("Search is temporarily unavailable"));
    await screenshot("search-dark-error");
    await ev(button("Retry")+".click()");
    await wait("no result after retry",has("No matching records."));
    await ev(searchDialog+".click()");
    await wait("outside click closes search","!"+searchDialog+".open");
    await view(390);
    await setTheme("light");
    await ev(searchTrigger+".click()");
    await typeSearch("fixture");
    await wait("mobile search results",has("Search fixture SIM"));
    await screenshot("search-light-mobile-390");
    await ev(`${searchDialog}.querySelector('[aria-label="Clear search"]').click()`);
    await wait("clear restores search guidance",has("Enter at least two characters"));
    await typeSearch("fixture");
    await wait("mobile search repopulates",has("Search fixture SIM"));
    await ev(`${searchDialog}.querySelector('a[href="/platform/connectivity?simId=11"]').click()`);
    await wait("SIM search opens the exact SIM",`location.pathname==='/platform/connectivity' && location.search==='?simId=11'`);
    await wait("selected SIM details loaded",has("SIM 11 Detail"));
    assert.equal(await ev(button("Assign SIM")+"?.disabled"),true);
    assert.equal(await ev(button("Assign SIM")+"?.dataset.variant"),"primary");

    await view(1280);
    if(process.env.SNA_VISUAL_PHASE==="after"&&process.env.STEP435_SHELL_SCREENSHOTS){
      await go("/platform/dashboard");
      await wait("dashboard for collapsed sidebar capture",has("Current Provisioning Distribution"));
      await setTheme("dark");
      await ev("document.querySelector('[aria-label=\"Collapse sidebar\"]').click()");
      await wait("collapsed sidebar for capture","!!document.querySelector('[aria-label=\"Expand sidebar\"]')");
      await screenshot("shell-platform-collapsed-dark-1280");
      await ev("document.querySelector('[aria-label=\"Expand sidebar\"]').click()");
    }
    const platformViews = [
      ["dashboard","Current Provisioning Distribution"],["customers","Directory fixture"],["customers/9","Ownership and Fleet"],
      ["vehicles?gps=installed","Vehicle fixture"],["resellers","Fixture Reseller"],["resellers/8?section=inventory","GPS Inventory Assignment"],
      ["devices","000-browser-fixture"],["devices?deviceId=10","Device Details"],["connectivity","Fixture SIM"],["operations","Unverified Legacy Mapping"],
      ["health","GPS Provisioning Worker"],["audit","Event Time (PKT)"],["billing","PKR 900.00"],
      ["alerts","Geofence Synchronization"],["tenants/new","Customer Type"],
    ];
    for(const [route,marker] of platformViews) {
      await go("/platform/"+route);
      await wait("redesigned platform "+route,has(marker));
      if(route==="audit") {
        assert.equal(await ev("!!document.querySelector('.ds-audit-table')"),true,"Audit table uses compact optimized table presentation");
      }
      const name=route.replace(/[^a-z0-9]+/gi,"-");
      for(const [width,theme] of [[390,"light"],[768,"system"],[1024,"light"],[1280,"light"],[1280,"dark"],[1920,"dark"]]){
        await view(width);
        await setTheme(theme);
        assert.equal(await ev("document.documentElement.scrollWidth<=innerWidth"),true,`${route} at ${width}`);
        if(width===1280 || (width===390&&["dashboard","customers","operations"].includes(route))) {
          await screenshot(`platform-${name}-${theme}-${width}`);
        }
      }
    }
    await go("/platform/customers?resellerId=8");
    const mainCombobox="document.querySelector('main [role=combobox]')";
    await wait("reseller name restored",`${mainCombobox}.value==='Fixture Reseller'`);
    await ev(`${mainCombobox}.focus(); ${mainCombobox}.click()`);
    await wait("reseller search results","!!document.querySelector('main [role=listbox] [role=option]')");
    await screenshot("platform-searchable-reseller-selector");
    await keyPress("ArrowDown",40);
    await keyPress("Enter",13);
    await wait("reseller filter value preserved","new URLSearchParams(location.search).get('resellerId')==='8'");
    await go("/platform/audit");
    const typeCombobox=async(index,value)=>ev(`(()=>{const el=document.querySelectorAll('main [role=combobox]')[${index}];
      el.focus();Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(value)});
      el.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await wait("audit directory filters","document.querySelectorAll('main [role=combobox]').length===2");
    // WC-15 Phase 3: the directory selectors live under More Filters, which a user opens first.
    await ev("document.querySelector('main .wc15-more-filters > summary').click()");
    await wait("more filters open","document.querySelector('main .wc15-more-filters').open");
    await typeCombobox(0,"9087");
    await wait("exact historical customer lookup",has("Customer ID #9087"));
    await keyPress("ArrowDown",40);
    await keyPress("Enter",13);
    await wait("exact audit customer selected","document.querySelector('input[name=tenantId]').value==='9087'");
    await typeCombobox(1,"903");
    await wait("exact historical reseller lookup",has("Reseller ID #903"));
    await keyPress("ArrowDown",40);
    await keyPress("Enter",13);
    await wait("exact audit reseller selected","document.querySelector('input[name=resellerId]').value==='903'");
    await ev(button("Apply Filters")+".click()");
    for(let attempt=0;attempt<30&&auditFilters?.tenantId!=="9087";attempt++) await new Promise(resolve=>setTimeout(resolve,20));
    assert.equal(auditFilters?.tenantId,"9087");
    assert.equal(auditFilters?.resellerId,"903");
    for(const theme of ["light","dark"]){
      await view(1366,641);
      await setTheme(theme);
      await wait("audit rendered theme",`document.documentElement.dataset.theme==='${theme}'`);
      await screenshot("feature-preservation-audit-"+theme);
    }
    await go("/platform/devices?deviceId=10");
    const allocationLookup=`${button("Allocate to Customer")}?.closest("section").querySelector("[role=combobox]")`;
    await wait("allocation selector ready",`Boolean(${allocationLookup} && !${allocationLookup}.disabled)`);
    await ev(`(()=>{const el=${allocationLookup};el.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'legacy-target');
      el.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await wait("allocation lookup returns slug and type",has("Allocation Fixture (Business, legacy-target)"));
    await keyPress("ArrowDown",40);
    await keyPress("Enter",13);
    await wait("eligible customer enables allocation",`Boolean(${button("Allocate to Customer")} && !${button("Allocate to Customer")}.disabled)`);
    for(const theme of ["light","dark"]){
      await setTheme(theme);
      await wait("device allocation theme",`document.documentElement.dataset.theme==='${theme}'`);
      await ev(button("Allocate to Customer")+".scrollIntoView({block:'center'})");
      await screenshot("feature-preservation-allocation-"+theme);
    }
    await go("/platform/connectivity");
    const operatorLookup="document.querySelector('main form input[role=combobox]')";
    await wait("operator filter ready",`Boolean(${operatorLookup})`);
    await ev(`${operatorLookup}.focus();${operatorLookup}.click()`);
    await wait("operator results opened",`${operatorLookup}.getAttribute('aria-expanded')==='true'`);
    await wait("first lookup page",has("First Page Operator"));
    await ev(button("Next Results")+".click()");
    await wait("second lookup page",has("Second Page Operator"));
    for(const theme of ["light","dark"]){
      await setTheme(theme);
      await wait("lookup rendered theme",`document.documentElement.dataset.theme==='${theme}'`);
      await screenshot("feature-preservation-lookup-"+theme);
    }
    await ev(button("Previous Results")+".click()");
    await wait("previous lookup page",has("First Page Operator"));
    await ev(button("Next Results")+".click()");
    await wait("return to second lookup page",has("Second Page Operator"));
    await typeCombobox(0,"first");
    await wait("query resets lookup offset",has("First Page Operator")+" && !"+has("Second Page Operator"));
    for (const [type,tab,row,other] of [
      ["operators","Mobile Operators","First Page Operator","plans"],
      ["plans","Connectivity Plans","Fixture Connectivity Plan","operators"],
    ]) {
      await ev(button(tab)+".click()");
      await wait("catalog ready "+type,has(row));
      await ev(`(()=>{const field=document.querySelector('main input[name=q]');field.value='fixture';field.form.requestSubmit();})()`);
      await wait("catalog filtered "+type,`!!document.querySelector('main .ds-refresh:not(:disabled)') && ${has(row)}`);
      assert.equal(catalogReads[type].at(-1).q,"fixture");
      await ev(`document.querySelector(${JSON.stringify('button[aria-label="Edit '+row+'"]')}).click()`);
      const editField="document.querySelector('main input[name=name]')";
      await wait("catalog editor ready "+type,"!!"+editField);
      await ev(editField+".value='Unsaved catalog draft'");
      const before=catalogReads[type].length;
      const beforeOther=catalogReads[other].length;
      await ev(`(()=>{const refresh=document.querySelector('main .ds-refresh');refresh.click();refresh.click();})()`);
      await wait("catalog refresh settled "+type,has(row)+" && !document.querySelector('main .ds-refresh').disabled");
      assert.equal(catalogReads[type].length,before+1);
      assert.equal(catalogReads[other].length,beforeOther);
      assert.equal(catalogReads[type].at(-1).q,"fixture");
      assert.equal(await ev(editField+".value"),"Unsaved catalog draft");
    }

    await view(1280);
    if(process.env.SNA_VISUAL_PHASE==="after"){
      await go("/platform/customers/9");
      await wait("customer lifecycle action",`!!${button("Suspend Customer")}`);
      await ev(button("Suspend Customer")+".click()");
      await wait("customer lifecycle dialog","!!document.querySelector('dialog[open] textarea')");
      await screenshot("platform-customer-lifecycle-dialog");
      await keyPress("Escape",27);
      await wait("customer dialog closed","!document.querySelector('dialog[open]')");
    }
    await go("/platform/resellers/8?section=branding");
    await wait("branding direct link",has("Brand images"));
    const sectionLink=section=>`[...document.querySelectorAll('nav[aria-label="Reseller Details Sections"] a')]
      .find(link=>new URL(link.href).searchParams.get('section')===${JSON.stringify(section)})`;
    await ev(sectionLink("domains")+".click()");
    await wait("domain section",has("Custom Domain")+" && !"+has("Brand images"));
    await ev("history.back()");
    await wait("back restores branding",has("Brand images"));
    await cdp("Page.reload");
    await wait("refresh preserves branding",has("Brand images"));
    await screenshot("platform-reseller-branding-1280");
    for(const type of ["business","personal"]){
      await go("/platform/tenants/new");
      await wait("onboarding form",has("Customer Type"));
      if(type==="personal") await ev("[...document.querySelectorAll('button[aria-pressed]')].find(b=>b.textContent.trim().startsWith('Personal')).click()");
      for(const [name,value] of Object.entries({name:"Browser "+type,adminFullName:"Browser Fixture Admin",
        adminEmail:`browser-${type}@example.test`})){
        await ev(`(()=>{const input=document.querySelector('input[name="${name}"]');
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)});
          input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
      }
      await ev(button("Create Customer")+".click()");
      await wait(type+" onboarding completion",has(type==="personal"?"Personal Customer Created":"Business Customer Created"));
      await wait("SMTP disabled invitation fallback",has("SMTP is disabled")+" && "+has("Copy Invitation Token"));
      await screenshot(`platform-onboarding-${type}-complete`);
      await ev(button("View Customer")+".click()");
      await verifyPage("Customer Details","/platform/customers");
    }
    await go("/platform/billing/invoices/1/print");
    await wait("print route uses issued invoice and exact amounts",has("FIXTURE-001")+" && "+has("USD 30.00"));
    await cdp("Emulation.setEmulatedMedia",{media:"print"});
    assert.equal(await ev("[...document.querySelectorAll('.invoice-print div')].find(e=>e.classList.contains('print:hidden')).getClientRects().length===0"),true);
    await cdp("Emulation.setEmulatedMedia",{media:""});
    if (process.env.STEP435_FIXTURE_DIST) {
      await go("/__design-system/test/design-system.html");
      await wait("design system fixture", has("Unverified Legacy Mapping"));
      const click = label => ev(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(label)}).click()`);
      const key = async (key, windowsVirtualKeyCode) => {
        for (const type of ["keyDown","keyUp"]) await cdp("Input.dispatchKeyEvent",{type,key,windowsVirtualKeyCode});
      };
      for (const [width,theme] of [[390,"light"],[768,"dark"],[1280,"light"],[1920,"dark"]]) {
        await cdp("Emulation.setDeviceMetricsOverride",{width,height:1000,deviceScaleFactor:1,mobile:false});
        await ev(`(()=>{const select=document.querySelector('select[aria-label="Color theme"]');
          select.value=${JSON.stringify(theme)};select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
        await wait("fixture theme "+width,`document.documentElement.dataset.theme==='${theme}'`);
        assert.equal(await ev("document.documentElement.scrollWidth <= innerWidth"),true);
        assert.equal(await ev(has("Unavailable")+" && "+has("Loading Provisioning Requests")),true);
        if (width===1920) await click("Switch Brand");
        if (process.env.STEP435_SCREENSHOTS && width!==768) {
          const shot=await cdp("Page.captureScreenshot",{format:"png"});
          fs.writeFileSync(path.join(process.env.STEP435_SCREENSHOTS,`design-system-${theme}-${width}.png`),Buffer.from(shot.data,"base64"));
        }
      }
      await wait("reseller demo branding",has("TrackNova"));
      await ev(`document.querySelector('select[aria-label="Color theme"]').value='system';
        document.querySelector('select[aria-label="Color theme"]').dispatchEvent(new Event('change',{bubbles:true}))`);
      for (const theme of ["light","dark"]) {
        await cdp("Emulation.setEmulatedMedia",{features:[{name:"prefers-color-scheme",value:theme}]});
        await wait("fixture system "+theme,`document.documentElement.dataset.theme==='${theme}'`);
        const contrast = await ev(`(() => {
          const context = document.createElement('canvas').getContext('2d');
          const luminance = color => {
            context.fillStyle = color;
            context.fillRect(0,0,1,1);
            const rgb = [...context.getImageData(0,0,1,1).data].slice(0,3).map(value => {
              const channel = value/255;
              return channel <= .04045 ? channel/12.92 : ((channel+.055)/1.055)**2.4;
            });
            return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
          };
          return [...document.querySelectorAll('main [data-variant="primary"], main .bg-positive-soft, main .bg-negative-soft')].map(element => {
            const style = getComputedStyle(element);
            const foreground = luminance(style.color), background = luminance(style.backgroundColor);
            return (Math.max(foreground,background)+.05)/(Math.min(foreground,background)+.05);
          });
        })()`);
        assert.ok(contrast.length >= 3 && contrast.every(ratio=>ratio >= 4.5),`Fixture text contrast in ${theme}: ${contrast}`);
      }
      for (const label of ["Counted Results","Bounded Results","Cursor Results"]) {
        const nav=`document.querySelector('nav[aria-label="${label}"]')`;
        await ev(`[...${nav}.querySelectorAll('button')].find(b=>b.textContent==='Next').click()`);
        if (label==="Cursor Results") assert.equal(await ev(`${nav}.textContent.trim()`),"PreviousNext");
        else await wait(label,`${nav}.textContent.includes('Page 2')`);
      }
      await ev("document.querySelector('[role=combobox]').focus(); document.querySelector('[role=combobox]').click()");
      await wait("async options","document.querySelector('[role=listbox]')?.querySelectorAll('[role=option]').length===2");
      await key("ArrowDown",40);
      await key("Enter",13);
      await wait("combobox keyboard selection",`document.querySelector('[role=combobox]').value==='TrackNova Logistics'`);
      await ev(`(() => {
        const input = document.querySelector('[role=combobox]');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'error');
        input.dispatchEvent(new Event('input',{bubbles:true}));
      })()`);
      await wait("combobox error",has("Search is unavailable. Try again."));
      await key("Escape",27);
      await wait("selection restored after escape",`!document.querySelector('[role=listbox]') &&
        document.querySelector('[role=combobox]').value==='TrackNova Logistics'`);
      await ev("document.querySelector('[role=tab]').focus()");
      await key("ArrowRight",39);
      await wait("keyboard tabs",has("Unable to load history."));
      await ev(`[...document.querySelectorAll('button')].find(b=>b.textContent==='Open Confirmation').focus()`);
      await click("Open Confirmation");
      await wait("dialog initial focus",`document.querySelector('dialog[open]') && document.activeElement.textContent==='Cancel'`);
      await key("Escape",27);
      await wait("dialog restored focus",`!document.querySelector('dialog') && document.activeElement.textContent==='Open Confirmation'`);
      await click("Open Confirmation");
      await wait("dialog reopened","!!document.querySelector('dialog[open]')");
      await click("Confirm");
      await wait("action feedback",has("GPS device installed successfully."));
      await ev(`document.querySelector('[aria-label="Dismiss Feedback"]').click()`);
      await wait("feedback dismissed",`!document.querySelector('[aria-label="Dismiss Feedback"]') && document.activeElement.textContent==='Open Confirmation'`);
    }
  } finally {
    ws?.close();
    chrome.kill();
    await new Promise(resolve=>server.close(resolve));
  }
});
