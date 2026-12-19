const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createHash, randomBytes, randomUUID } = require("node:crypto");
const bcrypt = require("bcryptjs");
const express = require("express");

test("Step 42 customer login, suspension and domain isolation over HTTP", {
  skip: process.env.STEP42_INTEGRATION !== "1" && "Requires an explicitly enabled disposable database",
}, async (t) => {
  assert.match(process.env.DB_NAME || "", /^step42_auth_test[A-Za-z0-9_]*$/);
  assert.equal(process.env.DB_HOST, "127.0.0.1");
  assert.notEqual(process.env.DB_PORT, "5432");
  process.env.JWT_SECRET = "disposable-step42-auth-test-fixture-only";
  process.env.ALERT_SMTP_HOST = "";
  process.env.ALLOW_MANUAL_INVITATION_TOKEN = "true";
  process.env.VEHICLE_COMMAND_RATE_LIMIT = "100";
  const pool = require("../src/config/db");
  const imageService = require("../src/services/vehicle-image.service");
  const images = new Map();
  const provider = require("../src/services/traccar.service");
  let deviceFixture = [];
  t.mock.method(provider, "getDevices", async () => deviceFixture);
  let positionFixture = async () => [];
  t.mock.method(provider, "getPositions", () => positionFixture());
  let reportFixture = async () => [];
  t.mock.method(provider, "getReport", (...args) => reportFixture(...args));
  t.mock.method(imageService, "saveImage", async buffer => {
    const imageUrl = `/vehicle-images/${randomUUID()}.png`;
    images.set(imageUrl,buffer);
    return {imageUrl,mimeType:"image/png"};
  });
  t.mock.method(imageService, "readImage", async url => images.get(url));
  t.mock.method(imageService, "deleteImage", async url => images.delete(url));
  const db = async (sql, values) => (await pool.query(sql,values)).rows[0];
  const servers = [];
  const nonce = randomUUID().slice(0,8);
  const password = "synthetic-test-only-password";
  const hash = await bcrypt.hash(password,4);
  const shared = `shared-${nonce}@example.test`;
  const host = `fleet-${nonce}.example.com`;
  const org = async label => db(
    "INSERT INTO resellers(slug,legal_name,display_name,contact_email) VALUES($1,$1,$1,$2) RETURNING id,slug",
    [`${label}-${nonce}`,shared]);
  const account = async (label,reseller,type,email=shared,status="active",active=true) => {
    const tenant=await db("INSERT INTO tenants(name,slug,customer_type,reseller_id,status) VALUES($1,$1,$2,$3,$4) RETURNING id,slug",
      [`${label}-${nonce}`,type,reseller?.id??null,status]);
    await db("INSERT INTO users(tenant_id,full_name,email,password_hash,role,is_active) VALUES($1,'Fixture',$2,$3,'tenant_admin',$4)",
      [tenant.id,email,hash,active]);
    return tenant;
  };
  const start = async () => {
    // Each server gets its own real login limiter.
    delete require.cache[require.resolve("../src/routes/auth.routes")];
    const app=express();
    app.use(express.json());
    app.use("/api/auth",require("../src/routes/auth.routes"));
    const routes=require("../src/routes/resellers.routes");
    app.use("/api/reseller",routes.reseller);
    app.use("/api/platform/resellers",routes.platform);
    app.use("/api/platform/auth",require("../src/routes/platform-auth.routes"));
    app.use("/api/platform/devices",require("../src/routes/platform-device.routes"));
    app.use("/api/brands",routes.publicApi);
    app.use("/api/users",require("../src/routes/user.routes"));
    app.use("/api/vehicles",require("../src/routes/vehicle-image.routes"));
    const sharingRoutes=require("../src/routes/location-sharing.routes");
    const commandRoutes=require("../src/routes/vehicle-commands.routes");
    app.use("/api/vehicles",sharingRoutes.tenant);
    app.use("/api/public/location-shares",sharingRoutes.publicApi);
    app.use("/api/vehicles",commandRoutes.vehicles);
    app.use("/api/vehicle-security",commandRoutes.security);
    app.use("/api/vehicles",require("../src/routes/vehicle-map-icons.routes").router);
    app.use("/api/connectivity",require("../src/routes/connectivity.routes").tenant);
    app.use("/api/vehicles",require("../src/routes/vehicle.routes"));
    app.use("/api/fleet",require("../src/routes/fleet.routes"));
    app.use("/api/fuel",require("../src/routes/fuel.routes"));
    app.use("/api/alerts",require("../src/routes/alerts.routes").tenant);
    app.use("/api/telemetry/traccar",require("../src/routes/alerts.routes").source);
    app.use("/api/billing",require("../src/routes/billing.routes").tenant);
    app.use("/api/reports",require("../src/routes/vehicle-reports.routes"));
    const server=await new Promise(resolve=>{const s=app.listen(0,"127.0.0.1",()=>resolve(s));});
    servers.push(server);
    return async (path,{body,token,expected=200,method=body?"POST":"GET",headers={}}={})=>{
      const multipart=body instanceof FormData;
      const res=await fetch(`http://127.0.0.1:${server.address().port}/api${path}`,{
        method,headers:{...(body&&!multipart?{"Content-Type":"application/json"}:{}),
          ...(token?{Authorization:`Bearer ${token}`}:{}),...headers},body:multipart?body:body?JSON.stringify(body):undefined,
      });
      assert.equal(res.status,expected,path);
      return res.status===204?null:res.headers.get("content-type")?.includes("application/json")
        ? res.json():Buffer.from(await res.arrayBuffer());
    };
  };
  try {
    assert.equal((await db("SELECT current_database() AS db")).db,process.env.DB_NAME);
    const a=await org("alpha"),b=await org("beta");
    const direct=await account("direct",null,"personal");
    const pa=await account("pa",a,"personal"),pb=await account("pb",b,"personal");
    const unique=`unique-${nonce}@example.test`;
    const onlyA=await account("only-a",a,"personal",unique);
    const business=await account("business",a,"business");
    const otherBusiness=await account("other-business",b,"business");
    const admin=`admin-${nonce}@example.test`;
    await db("INSERT INTO reseller_admins(reseller_id,full_name,email,password_hash) VALUES($1,'Fixture',$2,$3)",[a.id,admin,hash]);
    let request=await start();
    const login=(fields,expected=200)=>request("/auth/login",{body:{email:shared,password,...fields},expected});
    assert.equal((await login({})).user.tenantId,direct.id);
    await login({email:unique},401);
    assert.equal((await login({resellerSlug:a.slug})).user.tenantId,pa.id);
    assert.equal((await login({resellerSlug:b.slug})).user.tenantId,pb.id);
    assert.equal((await login({email:unique,resellerSlug:a.slug})).user.tenantId,onlyA.id);
    await login({email:unique,resellerSlug:b.slug},401);
    const businessLogin=await login({tenantSlug:business.slug});
    assert.equal(businessLogin.user.resellerSlug,a.slug);
    assert.equal((await request("/users/me",{token:businessLogin.accessToken})).resellerSlug,a.slug);
    assert.equal((await login({tenantSlug:business.slug,resellerSlug:a.slug})).user.tenantId,business.id);
    await login({tenantSlug:business.slug,resellerSlug:b.slug},401);
    await account("ambiguous",a,"personal");
    await login({resellerSlug:a.slug},401);
    request=await start();
    const platformEmail=`platform-${nonce}@example.test`;
    await db("INSERT INTO platform_admins(full_name,email,password_hash) VALUES('Fixture',$1,$2)",[platformEmail,hash]);
    const platform=(await request("/platform/auth/login",{body:{email:platformEmail,password}})).accessToken;
    await t.test("reseller activation rejects wrong scope, expired and reused invitations",async()=>{
      const platformAdmin=await db("SELECT id FROM platform_admins WHERE email=$1",[platformEmail]);
      const invite=async(expired)=>{
        const email=`activate-${randomUUID()}@example.test`;
        const admin=await db("INSERT INTO reseller_admins(reseller_id,full_name,email) VALUES($1,'Activation Fixture',$2) RETURNING id",[a.id,email]);
        const token=randomBytes(32).toString("hex");
        const digest=createHash("sha256").update(token).digest("hex");
        await db("INSERT INTO reseller_invitations(reseller_id,admin_id,token_hash,expires_at,created_by) VALUES($1,$2,$3,$4,$5)",
          [a.id,admin.id,digest,new Date(Date.now()+(expired?-60_000:60_000)),platformAdmin.id]);
        return {email,token};
      };
      const accept=(token,brandSlug,expected)=>request("/reseller/auth/accept",{body:{token,password,brandSlug},expected});
      await accept("f".repeat(64),a.slug,400);
      await accept((await invite(true)).token,a.slug,400);
      const valid=await invite(false);
      await accept(valid.token,b.slug,400);
      assert.equal((await accept(valid.token,a.slug,200)).accountActivated,true);
      await accept(valid.token,a.slug,400);
      await request("/reseller/auth/login",{body:{slug:a.slug,email:valid.email,password}});
    });
    const status=next=>request("/platform/resellers/"+a.id,{method:"PATCH",token:platform,expected:204,
      body:{legal_name:"Fixture",contact_email:shared,status:next}});
    const dormant=`dormant-${nonce}@example.test`,disabled=`disabled-${nonce}@example.test`;
    await account("inactive-tenant",a,"personal",dormant,"inactive");
    await account("inactive-user",a,"personal",disabled,"active",false);
    await login({email:dormant,resellerSlug:a.slug},401);
    await login({email:disabled,resellerSlug:a.slug},401);
    const adminLogin=(expected=200)=>request("/reseller/auth/login",{body:{slug:a.slug,email:admin,password},expected});
    const {accessToken}=await adminLogin();
    await request("/reseller/auth/me",{token:accessToken});
    const {PNG}=require("pngjs");
    for(const kind of ["logo","dark-logo","favicon"]){
      const asset="/reseller/branding/assets/"+kind;
      const invalid=new FormData();
      invalid.set("asset",new Blob(["not a PNG"],{type:"image/png"}),"invalid.png");
      await request(asset,{token:accessToken,method:"PUT",body:invalid,expected:400});
      const valid=new FormData();
      valid.set("asset",new Blob([PNG.sync.write(new PNG({width:2,height:2}))],{type:"image/png"}),"valid.png");
      await request(asset,{token:accessToken,method:"PUT",body:valid,expected:204});
      assert.ok((await request("/brands/"+a.slug)).brand.assets.includes(kind));
      assert.ok(!(await request("/brands/"+b.slug)).brand.assets.includes(kind));
      await request(asset,{token:accessToken,method:"DELETE",expected:204});
      assert.ok(!(await request("/brands/"+a.slug)).brand.assets.includes(kind));
    }
    await pool.query(`INSERT INTO reseller_audit(reseller_id,reseller_admin_id,action,created_at)
      SELECT $1,ra.id,'branding.edited','2025-01-01T00:00:00Z'::timestamptz
      FROM reseller_admins ra CROSS JOIN generate_series(1,26) WHERE ra.reseller_id=$1`,[a.id]);
    const firstActivity=await request("/reseller/dashboard",{token:accessToken});
    const nextActivity=await request("/reseller/dashboard?auditOffset=25",{token:accessToken});
    assert.equal(firstActivity.auditPagination.hasMore,true);
    const activity=[...firstActivity.audit,...nextActivity.audit];
    assert.equal(new Set(activity.map(row=>row.id)).size,activity.length);
    assert.deepEqual(activity,activity.toSorted((left,right)=>
      Date.parse(right.created_at)-Date.parse(left.created_at)||Number(BigInt(right.id)-BigInt(left.id))));
    await request("/reports/vehicles",{token:accessToken,expected:401});
    const auth={token:accessToken};
    const filtered=await request("/reseller/customers?type=business&status=active&limit=1",auth);
    assert.deepEqual(filtered.items.map(row=>row.id),[business.id]);
    assert.equal(filtered.pagination.hasMore,false);
    const first=await request("/reseller/customers?type=personal&limit=1",auth);
    const second=await request("/reseller/customers?type=personal&limit=1&offset=1",auth);
    assert.equal(first.pagination.hasMore,true);
    assert.notEqual(first.items[0].id,second.items[0].id);
    assert.deepEqual((await request("/reseller/customers?q="+otherBusiness.slug,auth)).items,[]);
    await request("/reseller/customers/"+otherBusiness.id,{...auth,expected:404});
    const personalLogin=await login({email:unique,resellerSlug:a.slug});
    const tenantAuth={token:businessLogin.accessToken};
    const personalAuth={token:personalLogin.accessToken};
    const customerVehicle=await request("/vehicles",{...tenantAuth,body:{name:"Customer fixture vehicle"},expected:201});
    const vehiclePath="/vehicles/"+customerVehicle.id;
    const viewerEmail=`viewer-${nonce}@example.test`;
    const managerEmail=`manager-${nonce}@example.test`;
    await t.test("customer user and account mutations retain role and reseller scope",async()=>{
      const actor=await request("/users/me",tenantAuth);
      for(const body of [{role:"viewer"},{isActive:false}]){
        await request("/users/"+actor.id,{...tenantAuth,method:"PATCH",body,expected:403});
      }
      const activeAdmins=(await request("/users",tenantAuth)).filter(user=>user.isActive&&user.role==="tenant_admin");
      assert.deepEqual(activeAdmins.map(user=>String(user.id)),[String(actor.id)]);
      for(const [email,role] of [[viewerEmail,"viewer"],[managerEmail,"manager"]]){
        const user=await request("/users",{...tenantAuth,body:{fullName:"Disposable user",email,password,role},expected:201});
        assert.equal(user.role,role);
      }
      await request("/users",{...tenantAuth,body:{fullName:"Invalid user",email:"invalid",password,role:"viewer"},expected:400});
      const viewer=(await request("/users",tenantAuth)).find(user=>user.email===viewerEmail);
      const updated=await request("/users/"+viewer.id,{...tenantAuth,method:"PATCH",body:{isActive:true}});
      assert.equal(updated.role,"viewer");
      for(const context of [tenantAuth,personalAuth]){
        await request("/users/me",{...context,method:"PATCH",body:{fullName:""},expected:400});
        await request("/users/me",{...context,method:"PATCH",body:{fullName:"Updated Fixture Customer"}});
        const profile=await request("/users/me",context);
        assert.equal(profile.fullName,"Updated Fixture Customer");
        assert.equal(profile.resellerSlug,a.slug);
      }
      await request("/users", {...personalAuth,expected:403});
    });
    const viewerAuth={token:(await login({email:viewerEmail,tenantSlug:business.slug})).accessToken};
    const managerAuth={token:(await login({email:managerEmail,tenantSlug:business.slug})).accessToken};
    const deviceId=String(655421+Number(customerVehicle.id));
    await t.test("customer vehicle images validate, persist across edits, replace and remove",async()=>{
      const form=(buffer)=>{
        const payload=new FormData();
        payload.set("image",new Blob([buffer],{type:"image/png"}),"sample.png");
        payload.set("imageType","photo");
        return payload;
      };
      const first=PNG.sync.write(new PNG({width:2,height:2}));
      const second=PNG.sync.write(new PNG({width:3,height:2}));
      const imagePath=vehiclePath+"/image";
      await request(imagePath,{...tenantAuth,body:form(Buffer.from("invalid")),expected:400});
      await request(imagePath,{...viewerAuth,body:form(first),expected:403});
      const uploaded=await request(imagePath,{...tenantAuth,body:form(first)});
      assert.deepEqual(await request(imagePath,viewerAuth),first);
      await request(imagePath,{...personalAuth,expected:404});
      await request("/vehicles",{...personalAuth,body:{name:"Untrusted reference",imageUrl:uploaded.imageUrl,imageType:"photo"},expected:400});
      await request(vehiclePath,{...tenantAuth,method:"PATCH",body:{imageUrl:null,imageType:null},expected:400});
      await request(vehiclePath,{...tenantAuth,method:"PATCH",body:{imageUrl:"https://example.test/vehicle.png",imageType:"photo"},expected:400});
      const alias=await db(`INSERT INTO vehicles(tenant_id,name,image_url,image_type)
        SELECT tenant_id,'Ambiguous legacy image',$2,'photo' FROM users WHERE email=$1 RETURNING id`,
        [unique,uploaded.imageUrl]);
      const aliasPath="/vehicles/"+alias.id+"/image";
      await request(aliasPath,{...personalAuth,expected:404});
      await request(imagePath,{...tenantAuth,expected:404});
      await request(aliasPath,{...personalAuth,method:"DELETE"});
      assert.equal(images.has(uploaded.imageUrl),true);
      assert.deepEqual(await request(imagePath,viewerAuth),first);
      const edited=await request(vehiclePath,{...managerAuth,method:"PATCH",body:{name:"Updated vehicle name"}});
      assert.equal(edited.imageUrl,uploaded.imageUrl);
      assert.deepEqual(await request(imagePath,tenantAuth),first);
      await request(imagePath,{...tenantAuth,body:form(second)});
      assert.deepEqual(await request(imagePath,tenantAuth),second);
      assert.equal(images.has(uploaded.imageUrl),false);
      await request(imagePath,{...tenantAuth,method:"DELETE"});
      await request(imagePath,{...tenantAuth,expected:404});
      assert.equal((await request("/vehicles",tenantAuth)).find(vehicle=>vehicle.id===customerVehicle.id).imageUrl,null);
      await request("/vehicles",{...viewerAuth,body:{name:"Forbidden"},expected:403});
      await db(`INSERT INTO gps_devices(tenant_id,reseller_id,unique_identifier,traccar_device_id,status,lifecycle_status,provisioning_status,provider_verified_at)
        VALUES ($1,$2,$3,$4,'assigned','reserved','provisioned',now()) RETURNING id`,[business.id,a.id,"closure-"+nonce,deviceId]);
      const install={method:"PUT",body:{traccarDeviceId:deviceId,expectedDeviceId:null}};
      await request(vehiclePath+"/gps-device",{...viewerAuth,...install,expected:403});
      await request(vehiclePath+"/gps-device",{...tenantAuth,...install,expected:204});
      assert.ok((await db("SELECT gps_installed_at FROM vehicles WHERE id=$1",[customerVehicle.id])).gps_installed_at);
      await request(vehiclePath+"/gps-device",{...tenantAuth,method:"PUT",body:{traccarDeviceId:null,expectedDeviceId:deviceId},expected:204});
      assert.equal((await db("SELECT gps_installed_at FROM vehicles WHERE id=$1",[customerVehicle.id])).gps_installed_at,null);
    });
    await t.test("fleet manager assignments persist and remain inaccessible to viewers and Personal accounts",async()=>{
      const group=await request("/fleet/groups",{...tenantAuth,body:{name:"Fixture group"},expected:201});
      const driver=await request("/fleet/drivers",{...managerAuth,body:{fullName:"Fixture driver"},expected:201});
      await request("/fleet/groups/"+group.id,{...managerAuth,method:"PATCH",body:{name:"Updated group"}});
      await request("/fleet/drivers/"+driver.id,{...managerAuth,method:"PATCH",body:{fullName:"Updated driver"}});
      await request("/fleet/groups",{...viewerAuth,body:{name:"Forbidden"},expected:403});
      await request("/fleet/groups",{...managerAuth,body:{name:""},expected:400});
      await request("/fleet/groups",{...personalAuth,expected:403});
      const fleetVehicle="/fleet/vehicles/"+customerVehicle.id;
      await request(fleetVehicle+"/details",{...managerAuth,method:"PATCH",body:{groupId:group.id},expected:204});
      await request(fleetVehicle+"/driver",{...managerAuth,method:"PUT",body:{driverId:driver.id},expected:204});
      const currentAssignments=await request("/fleet/drivers/"+driver.id+"/assignments?status=current",managerAuth);
      assert.equal(currentAssignments.assignments.length,1);
      assert.equal(currentAssignments.assignments[0].endedAt,null);
      const current=(await request("/vehicles",viewerAuth)).find(vehicle=>vehicle.id===customerVehicle.id);
      assert.equal(current.groupName,"Updated group");
      assert.equal(current.driverName,"Updated driver");
      await request(fleetVehicle+"/driver",{...managerAuth,method:"PUT",body:{driverId:null},expected:204});
      const history=await request("/fleet/drivers/"+driver.id+"/assignments",tenantAuth);
      assert.equal(history.assignments.length,1);
      const assignmentUrl="/fleet/drivers/"+driver.id+"/assignments";
      assert.deepEqual((await request(assignmentUrl+"?status=completed",tenantAuth)).assignments,history.assignments);
      assert.deepEqual((await request(assignmentUrl+"?status=current",tenantAuth)).assignments,[]);
      assert.deepEqual((await request(assignmentUrl+"?status=completed&before="+history.assignments[0].id,tenantAuth)).assignments,[]);
      await request(assignmentUrl+"?status=unknown", {...tenantAuth,expected:400});
      assert.equal(String(history.assignments[0].vehicleId),String(customerVehicle.id));
      assert.ok(Date.parse(history.assignments[0].endedAt)>=Date.parse(history.assignments[0].startedAt));
      await request("/fleet/drivers/"+driver.id+"/assignments",{...personalAuth,expected:403});
      await request(fleetVehicle+"/details",{...managerAuth,method:"PATCH",body:{groupId:null},expected:204});
    });
    await t.test("manual fuel purchases are scoped, exact, audited and safely exported",async()=>{
      const payload={vehicleId:customerVehicle.id,filledOn:"2025-01-01",litres:"40.125",cost:"10000.25",currency:"PKR",notes:"=1+1"};
      await request("/fuel",{...viewerAuth,body:payload,expected:403});
      await request("/fuel",{...personalAuth,body:payload,expected:404});
      await request("/fuel",{...managerAuth,body:{...payload,cost:"1.001"},expected:400});
      await request("/fuel",{...managerAuth,body:{...payload,litres:"0"},expected:400});
      const saved=await request("/fuel",{...managerAuth,body:payload,expected:201});
      await request("/fuel",{...tenantAuth,body:{...payload,currency:"USD",cost:"15.25"},expected:201});
      const range="?from=2025-01-01&to=2025-01-01&vehicleId="+customerVehicle.id;
      const list=await request("/fuel"+range,viewerAuth);
      assert.equal(list.totalRows,2);
      assert.deepEqual(list.totals.map(r=>[r.currency,r.litres,r.cost]),[["PKR","40.125","10000.2500"],["USD","40.125","15.2500"]]);
      assert.equal(list.rows.find(r=>r.id===saved.id).unitPrice,"249.2274");
      const csv=await request("/fuel/export.csv"+range,viewerAuth);
      assert.match(csv.toString(),/"'=1[+]1"/);
      assert.equal((await request("/fuel"+range,personalAuth)).totalRows,0);
      await request("/fuel/"+saved.id+"/history",{...personalAuth,expected:404});
      const corrected=await request("/fuel/"+saved.id,{...tenantAuth,method:"PATCH",
        body:{...payload,litres:"41.000",revision:1}});
      assert.equal(corrected.revision,2);
      await request("/fuel/"+saved.id,{...tenantAuth,method:"PATCH",body:{...payload,revision:1},expected:409});
      const history=await request("/fuel/"+saved.id+"/history",viewerAuth);
      assert.equal(history.rows[0].previous.litres,"40.125");
      assert.equal(history.rows[1].previous,null);
      await request("/fuel?from=2025-01-01&to=2026-12-31",{...tenantAuth,expected:400});
    });
    await t.test("the fleet-day pilot scopes current vehicles to active tenant sessions",async()=>{
      const {prototypeFleetDay}=require("../src/services/vehicle-reports");
      const fixture=await account("fleet-pilot",a,"business");
      const foreign=await account("fleet-foreign",b,"business");
      await db("INSERT INTO vehicles(tenant_id,name) VALUES($1,'Current'),($2,'Foreign')",[fixture.id,foreign.id]);
      await db("INSERT INTO vehicles(tenant_id,name,archived_at) VALUES($1,'Archived',now())",[fixture.id]);
      const user=await db("SELECT id,token_version FROM users WHERE tenant_id=$1",[fixture.id]);
      const auth={tenantId:fixture.id,userId:user.id,tokenVersion:user.token_version};
      const scoped=await prototypeFleetDay(auth);
      assert.equal(scoped.coverage.totalVehicles,1);
      assert.equal(scoped.coverage.noInstallation,1);
      assert.equal(scoped.observedSubtotal,null);
      const unauthorized=await prototypeFleetDay({...auth,tenantId:foreign.id});
      assert.equal(unauthorized.coverage.totalVehicles,0);
      assert.equal(unauthorized.observedSubtotal,null);
      // FLT-01 fleet-wide slices use the same tenant and session scope on the real schema.
      const {fleetDaySlice}=require("../src/services/vehicle-reports");
      const slice=await fleetDaySlice(auth,{});
      assert.deepEqual([slice.status,slice.complete,slice.continuation,slice.coverage.totalVehicles,slice.coverage.trackedVehicles,slice.coverage.noInstallation],
        ["finished",false,null,1,0,1]);
      assert.equal((await fleetDaySlice({...auth,tenantId:foreign.id},{})).coverage.totalVehicles,0);
      // The route stays disabled until provider load is measured.
      const previous=process.env.REPORTS_FLEET_DAY;
      try {
        delete process.env.REPORTS_FLEET_DAY;
        await request("/reports/fleet-day",{...viewerAuth,expected:404});
        process.env.REPORTS_FLEET_DAY="enabled";
        const enabled=await request("/reports/fleet-day",viewerAuth);
        assert.equal(enabled.status,"finished");
        await request("/reports/fleet-day?continuation=forged.value",{...viewerAuth,expected:400});
        await request("/reports/fleet-day",{expected:401});
      } finally {
        if(previous===undefined) delete process.env.REPORTS_FLEET_DAY; else process.env.REPORTS_FLEET_DAY=previous;
      }
    });
    await t.test("customer alert writes, report eligibility and billing permission boundaries",async()=>{
      const payload={name:"Fixture alert",type:"overspeed",severity:"warning",enabled:true,inApp:true,email:false,cooldown:10,threshold:50,vehicleId:customerVehicle.id};
      const rule=await request("/alerts/rules",{...managerAuth,body:payload,expected:201});
      await request("/alerts/rules/"+rule.id,{...managerAuth,method:"PUT",body:{...payload,enabled:false}});
      await request("/alerts/rules",{...viewerAuth,body:payload,expected:403});
      await request("/alerts/rules",{...personalAuth,body:payload,expected:400});
      assert.equal((await request("/alerts/settings",tenantAuth)).rules.find(row=>row.id===rule.id).enabled,false);
      await request("/alerts/rules/"+rule.id,{...tenantAuth,method:"DELETE",expected:204});
      const fence={name:"Fixture geofence",description:"",enabled:true,vehicles:[customerVehicle.id],
        geometry:{type:"circle",center:[24.9,67.1],radius:200}};
      const created=await request("/alerts/geofences",{...tenantAuth,body:fence,expected:201});
      const fencePath="/alerts/geofences/"+created.id;
      await request(fencePath,{...tenantAuth,method:"PUT",body:{...fence,geometry:{type:"polygon",vertices:[[24.9,67.1],[24.91,67.1],[24.91,67.11]]}}});
      await request(fencePath,{...tenantAuth,method:"PUT",body:{...fence,geometry:{...fence.geometry,radius:1}},expected:400});
      const savedFence=(await request("/alerts/settings",tenantAuth)).fences.find(row=>row.id===created.id);
      assert.equal(savedFence.geometry.type,"polygon");
      assert.deepEqual(savedFence.vehicles,[customerVehicle.id]);
      await request(fencePath,{...tenantAuth,method:"DELETE",expected:204});
      const event=await db(`INSERT INTO alert_events(tenant_id,rule_id,vehicle_id,vehicle_name,type,severity,message,occurred_at)
        VALUES ($1,$2,$3,'Fixture vehicle','overspeed','warning','Fixture event','2026-12-16T10:00:00Z') RETURNING id`,[business.id,rule.id,customerVehicle.id]);
      const notification=await db(`INSERT INTO alert_notifications(tenant_id,user_id,event_id)
        VALUES ($1,(SELECT id FROM users WHERE tenant_id=$1 AND email=$2),$3) RETURNING id`,[business.id,viewerEmail,event.id]);
      assert.equal((await request("/alerts/history",viewerAuth)).items[0].id,event.id);
      assert.equal((await request("/alerts/history/"+event.id,viewerAuth)).message,"Fixture event");
      await request("/alerts/history/"+event.id,{...personalAuth,expected:404});
      for (const [at,message] of [
        ["2026-12-17T18:59:59.999999Z","before"],["2026-12-17T19:00:00Z","start"],
        ["2026-12-18T18:59:59.999999Z","last"],["2026-12-18T19:00:00Z","end"],
      ]) {
        await db(`INSERT INTO alert_events(tenant_id,rule_id,vehicle_id,vehicle_name,type,severity,message,occurred_at)
          VALUES ($1,$2,$3,'Fixture vehicle','overspeed','warning',$4,$5)`,[business.id,rule.id,customerVehicle.id,message,at]);
      }
      const window="/alerts/history?from=2026-12-17T19:00:00.000Z&until=2026-12-18T19:00:00.000Z";
      assert.deepEqual((await request(window,viewerAuth)).items.filter(row=>row.message!=="Fixture event").map(row=>row.message),["last","start"]);
      assert.deepEqual((await request(window,personalAuth)).items,[]);
      const daily="/alerts/daily-summary?day=2026-12-18";
      const summary=await request(daily,viewerAuth);
      assert.equal(summary.total,2);
      assert.deepEqual(summary.items.map(row=>row.message),["last","start"]);
      assert.deepEqual(await request(daily,personalAuth),{day:"2026-12-18",total:0,items:[]});
      await request(daily,{expected:401});
      await request("/alerts/daily-summary?day=2026-02-30",{...viewerAuth,expected:400});
      await db(`INSERT INTO alert_events(tenant_id,rule_id,vehicle_id,vehicle_name,type,severity,message,occurred_at)
        SELECT $1,$2,$3,'Fixture vehicle','overspeed','warning','Daily alert '||n,'2026-12-18T12:00:00Z'
        FROM generate_series(1,5) n`,[business.id,rule.id,customerVehicle.id]);
      const boundedSummary=await request(daily,viewerAuth);
      assert.equal(boundedSummary.total,7);
      assert.equal(boundedSummary.items.length,5);
      assert.equal(boundedSummary.items[0].message,"last");
      const previousForwardToken=process.env.ALERT_FORWARD_TOKEN;
      process.env.ALERT_FORWARD_TOKEN="disposable-test-forwarding-fixture-only";
      const fix="2026-01-01T12:00:00.000Z";
      const envelope={position:{id:0,deviceId:Number(deviceId),latitude:24.86,longitude:67.01,
        fixTime:fix,serverTime:fix,valid:true,speed:0}};
      try {
        const forwarding={token:process.env.ALERT_FORWARD_TOKEN,body:envelope,expected:202};
        await request("/telemetry/traccar",forwarding);
        await request("/telemetry/traccar",forwarding);
        const queue=await db("SELECT count(*)::integer AS count FROM alert_ingestion WHERE device_id=$1",[deviceId]);
        assert.equal(queue.count,1);
        await request("/telemetry/traccar",{...forwarding,expected:400,
          body:{position:{...envelope.position,fixTime:undefined,deviceTime:fix}}});
      } finally {
        if (previousForwardToken===undefined) delete process.env.ALERT_FORWARD_TOKEN;
        else process.env.ALERT_FORWARD_TOKEN=previousForwardToken;
      }
      assert.equal((await request("/alerts/notifications/unread",viewerAuth)).count,1);
      await request("/alerts/notifications/"+notification.id,{...viewerAuth,method:"PATCH",body:{read:true},expected:204});
      assert.equal((await request("/alerts/notifications/unread",viewerAuth)).count,0);
      const candidates=await request("/reports/vehicles",viewerAuth);
      assert.equal(candidates.vehicles.find(vehicle=>vehicle.id===customerVehicle.id).historyAvailable,true);
      assert.equal((await request("/reports/vehicles",personalAuth)).vehicles.some(vehicle=>vehicle.id===customerVehicle.id),false);
      const range="from=2025-01-01T00:00:00Z&to=2025-01-02T00:00:00Z&timezone=UTC&vehicleId="+customerVehicle.id;
      for(const kind of ["trips","stops","mileage","activity"]){
        const report=await request("/reports/"+kind+"?"+range,viewerAuth);
        assert.ok(Array.isArray(report.rows));
        await request("/reports/"+kind+"?"+range,{...personalAuth,expected:404});
      }
      for(const [format,signature] of [["pdf","%PDF"],["xlsx","PK"]]){
        const file=await request("/reports/exports/trips/"+format+"?"+range,viewerAuth);
        assert.equal(file.subarray(0,signature.length).toString(),signature);
      }
      assert.deepEqual((await request("/billing/subscriptions",tenantAuth)).data,[]);
      assert.deepEqual((await request("/billing/invoices",personalAuth)).data,[]);
      await request("/billing/invoices",{...viewerAuth,expected:403});
      await request("/billing/subscriptions",{...managerAuth,expected:403});
    });
    await t.test("customer report routes return populated trusted history from a controlled provider",async()=>{
      await request(vehiclePath+"/gps-device",{...tenantAuth,method:"PUT",body:{traccarDeviceId:deviceId,expectedDeviceId:null},expected:204});
      await db("UPDATE vehicles SET gps_installed_at='2025-01-01T00:00:00Z' WHERE id=$1 RETURNING id",[customerVehicle.id]);
      const point=(id,minute,speed)=>({id,deviceId:Number(deviceId),valid:true,
        fixTime:`2025-01-01T01:${minute}:00Z`,serverTime:`2025-01-01T01:${minute}:00Z`,
        latitude:24.9+id/1000,longitude:67.1,speed});
      const points=[point(1,"00",4),point(2,"01",4),point(3,"02",0),point(4,"03",0)];
      const recent = new Date(Date.now()-15000).toISOString();
      positionFixture=async()=>[
        {...points[0],fixTime:recent,serverTime:recent},
        {...points[1],fixTime:"2024-12-31T23:00:00Z",serverTime:new Date().toISOString()},
        {...points[2],deviceId:Number(deviceId)+1,fixTime:recent,serverTime:recent},
      ];
      const live=await request("/vehicles/positions",viewerAuth);
      assert.equal(live.length,1);
      assert.equal(live[0].vehicleId,customerVehicle.id);
      assert.equal(live[0].position.fixTime,recent);
      assert.equal(live[0].gpsInstalledAt,"2025-01-01T00:00:00.000Z");
      assert.equal((await request(vehiclePath+"/position",viewerAuth)).position.fixTime,recent);
      await request(vehiclePath+"/position",{...personalAuth,expected:404});
      positionFixture=async()=>{throw Object.assign(Error("Synthetic provider offline"),{code:"ECONNREFUSED"});};
      await request("/vehicles/positions",{...viewerAuth,expected:502});
      positionFixture=async()=>[];
      const heartbeat = new Date(Date.now()-5000).toISOString();
      reportFixture=async()=>[
        {...points[0],fixTime:recent,serverTime:recent},
        {...points[1],deviceId:Number(deviceId)+1,fixTime:recent,serverTime:recent},
        points[2],
      ];
      deviceFixture=[{id:Number(deviceId),status:"online",lastUpdate:heartbeat}];
      const trail=await request("/reports/vehicles/"+customerVehicle.id+"/recent-route",viewerAuth);
      assert.deepEqual(trail.points.map(fix=>fix.fixTime),[recent]);
      const current=(await request("/vehicles",viewerAuth)).find(vehicle=>vehicle.id===customerVehicle.id);
      assert.equal(current.lastUpdate,heartbeat);
      await request("/reports/vehicles/"+customerVehicle.id+"/recent-route",{...personalAuth,expected:404});
      deviceFixture=[];
      const intervals={
        route:points,
        trips:[{deviceId:Number(deviceId),startPositionId:1,endPositionId:2,startTime:points[0].fixTime,endTime:points[1].fixTime}],
        stops:[{deviceId:Number(deviceId),positionId:3,startTime:points[2].fixTime,endTime:points[3].fixTime}],
      };
      reportFixture=async(kind,query)=>{
        assert.equal(query.deviceId,deviceId);
        assert.ok(Date.parse(query.from)>Date.parse("2025-01-01T00:00:00Z"));
        return intervals[kind];
      };
      const range="from=2025-01-01T00:00:00Z&to=2025-01-02T00:00:00Z&timezone=Asia%2FKarachi&vehicleId="+customerVehicle.id;
      for(const [kind,context] of [["trips",viewerAuth],["stops",managerAuth],["mileage",tenantAuth],["activity",viewerAuth]]){
        const report=await request("/reports/"+kind+"?"+range,context);
        assert.ok(report.rows.length>0,kind);
      }
      const driverReport="/reports/drivers?"+range;
      const driver=await db("INSERT INTO drivers(tenant_id,full_name) VALUES($1,'Historical driver') RETURNING id",[business.id]);
      const assignment=await db(`INSERT INTO driver_assignments(tenant_id,vehicle_id,driver_id,started_at,ended_at)
        VALUES($1,$2,$3,'2025-01-01T00:30:00Z','2025-01-01T02:00:00Z') RETURNING id`,[business.id,customerVehicle.id,driver.id]);
      const observed=await request(driverReport,viewerAuth);
      assert.equal(observed.rows[0].name,"Historical driver");
      assert.equal(observed.rows[0].trips,1);
      assert.equal(observed.rows[0].duration,60);
      assert.ok(observed.rows[0].distance>0);
      assert.equal(observed.coverage.unattributedTrips,0);
      await request(driverReport,{...personalAuth,expected:403});
      await request(driverReport,{expected:401});
      await db("UPDATE driver_assignments SET ended_at='2025-01-01T01:00:30Z' WHERE id=$1 RETURNING id",[assignment.id]);
      assert.equal((await request(driverReport,managerAuth)).coverage.unattributedTrips,1);
      const csv=await request("/reports/exports/trips/csv?"+range,viewerAuth);
      assert.match(csv.toString(),/Updated vehicle name/);
      const verifiedTrips=await request("/reports/trips?"+range,managerAuth);
      const trip=verifiedTrips.rows[0];
      assert.deepEqual([trip.category,trip.categoryRevision],["unclassified",0]);
      assert.deepEqual(verifiedTrips.classification.summary.map(row=>[row.category,row.trips]),
        [["unclassified",1],["business",0],["personal",0]]);
      const classify=(context,body,expected=200,id=trip.id)=>request("/reports/trips/"+id+"/classification?"+range,
        {...context,method:"PUT",body,expected});
      const label={category:"business",reason:"Client visit",notes:"Depot delivery",revision:0};
      await classify(viewerAuth,label,403);
      await classify(personalAuth,label,404);
      await classify({},label,401);
      await classify(managerAuth,{...label,category:"commute"},400);
      await classify(managerAuth,{...label,reason:"x".repeat(201)},400);
      await classify(managerAuth,{...label,revision:1},409);
      await classify(managerAuth,label,404,"0".repeat(64));
      await classify(managerAuth,label,404,"not-a-verified-trip");
      const first=await classify(managerAuth,label);
      assert.deepEqual([first.category,first.revision,first.changed],["business",1,true]);
      assert.equal((await classify(managerAuth,{...label,revision:1})).changed,false);
      await classify(tenantAuth,{...label,category:"personal"},409);
      const second=await classify(tenantAuth,{category:"personal",reason:"Weekend errand",notes:"+danger",revision:1});
      assert.equal(second.revision,2);
      const audit=await request("/reports/trips/"+trip.id+"/classification/history",viewerAuth);
      assert.deepEqual(audit.rows.map(row=>[row.revision,row.category,row.previous?.category??null]),
        [[2,"personal","business"],[1,"business",null]]);
      assert.equal(audit.rows[1].actor,"Disposable user");
      assert.deepEqual((await request("/reports/trips/"+trip.id+"/classification/history",personalAuth)).rows,[]);
      const stored=await db("SELECT vehicle_id::text,trip_start,trip_end FROM trip_classifications WHERE tenant_id=$1 AND trip_id=$2",[business.id,trip.id]);
      assert.deepEqual([stored.vehicle_id,stored.trip_start.toISOString(),stored.trip_end.toISOString()],[customerVehicle.id,trip.start,trip.end]);
      const personalTrips=await request("/reports/trips?"+range+"&category=personal",managerAuth);
      assert.deepEqual(personalTrips.rows.map(row=>[row.id,row.category,row.categoryReason,row.categoryRevision]),
        [[trip.id,"personal","Weekend errand",2]]);
      assert.equal((await request("/reports/trips?"+range+"&category=business",managerAuth)).rows.length,0);
      const businessMileage=await request("/reports/mileage?"+range+"&category=business",tenantAuth);
      assert.deepEqual([businessMileage.rows.length,businessMileage.totals.trips],[0,0]);
      assert.equal(businessMileage.classification.summary.find(row=>row.category==="personal").trips,1);
      await request("/reports/stops?"+range+"&category=business",{...tenantAuth,expected:400});
      await request("/reports/trips?"+range+"&category=commute",{...tenantAuth,expected:400});
      await request(driverReport+"&category=business",{...managerAuth,expected:400});
      const classifiedCsv=(await request("/reports/exports/trips/csv?"+range,tenantAuth)).toString();
      assert.match(classifiedCsv,/"Personal","Weekend errand","'\+danger"/);
      assert.match(classifiedCsv,/Trips by manual category/);
      // Operational utilization: whole Karachi days; a verified trip alone does not prove observation.
      const karachiDay="from=2024-12-31T19:00:00Z&to=2025-01-01T19:00:00Z&timezone=Asia%2FKarachi&vehicleId="+customerVehicle.id;
      const unproven=await request("/reports/utilization?"+karachiDay,viewerAuth);
      assert.deepEqual(unproven.rows.map(row=>[row.day,row.status,row.reason,row.verifiedMovement,row.partialEligibility,row.eligibleSeconds]),
        [["2025-01-01","insufficient","unverified_cadence",true,true,68399.999]]);
      assert.deepEqual([unproven.fleet.utilizationPercent,unproven.fleet.coveragePercent,unproven.fleet.insufficientWithMovement,
        unproven.thresholdPercent,unproven.fleet.status],[null,0,1,80,"no_observed_days"]);
      await request("/reports/utilization?"+range,{...viewerAuth,expected:400});
      await request("/reports/utilization?"+karachiDay+"&category=business",{...viewerAuth,expected:400});
      await request("/reports/utilization?"+karachiDay,{...personalAuth,expected:404});
      await request("/reports/utilization?"+karachiDay,{expected:401});
      const inventory=await db("SELECT id FROM gps_devices WHERE traccar_device_id=$1",[deviceId]);
      const cadencePath="/platform/devices/inventory/"+inventory.id+"/cadence";
      const cadenceBody={maxReportIntervalSeconds:120,effectiveFrom:"2024-12-01T00:00:00Z",evidence:"Fixture tracker configuration export reviewed"};
      await request(cadencePath,{token:tenantAuth.token,method:"PUT",body:cadenceBody,expected:401});
      for(const invalid of [{maxReportIntervalSeconds:5},{effectiveFrom:new Date(Date.now()+3600000).toISOString()},{evidence:"short"}]){
        await request(cadencePath,{token:platform,method:"PUT",body:{...cadenceBody,...invalid},expected:400});
      }
      assert.equal((await request(cadencePath,{token:platform,method:"PUT",body:cadenceBody})).verifiedMaxReportIntervalSeconds,120);
      // The sparse four-fix route leaves gaps longer than the verified interval.
      assert.equal((await request("/reports/utilization?"+karachiDay,managerAuth)).rows[0].reason,"observation_gap");
      // A continuous simulated stream within the verified interval proves observation.
      const filler=Array.from({length:1139},(_,index)=>{
        const at=new Date(Date.parse("2025-01-01T00:01:00Z")+index*60000).toISOString();
        return {id:5000+index,deviceId:Number(deviceId),valid:true,fixTime:at,serverTime:at,latitude:24.9,longitude:67.1,speed:0};
      }).filter(fix=>!points.some(point=>Date.parse(point.fixTime)===Date.parse(fix.fixTime)));
      const dense=[...points,...filler].sort((x,y)=>x.fixTime.localeCompare(y.fixTime));
      reportFixture=async kind=>kind==="route"?dense:intervals[kind];
      const proven=await request("/reports/utilization?"+karachiDay,managerAuth);
      assert.deepEqual([proven.rows[0].status,proven.fleet.utilizationPercent,proven.fleet.coveragePercent,proven.fleet.status],
        ["utilized",100,100,"complete"]);
      reportFixture=async kind=>kind==="route"?dense.filter(fix=>fix.fixTime<"2025-01-01T10:00:00Z"||fix.fixTime>"2025-01-01T10:05:00Z"):intervals[kind];
      assert.equal((await request("/reports/utilization?"+karachiDay,managerAuth)).rows[0].reason,"observation_gap");
      reportFixture=async kind=>intervals[kind];
      assert.equal((await request(cadencePath,{token:platform,method:"PUT",body:{maxReportIntervalSeconds:null}})).verifiedMaxReportIntervalSeconds,null);
      const cadenceEvents=(await pool.query(`SELECT details FROM gps_device_events WHERE device_id=$1 AND action='edited'
        AND details->'fields' ? 'reportingCadence' ORDER BY id`,[inventory.id])).rows;
      assert.deepEqual(cadenceEvents.map(row=>[row.details.previous?.seconds??null,row.details.next?.seconds??null]),[[null,120],[120,null]]);
      reportFixture=async()=>{throw Error("Disposable provider outage");};
      await request("/reports/trips?"+range,{...viewerAuth,expected:502});
      await request(vehiclePath+"/gps-device",{...tenantAuth,method:"PUT",body:{traccarDeviceId:null,expectedDeviceId:deviceId},expected:204});
      reportFixture=async kind=>intervals[kind];
      // The completed installation serves the same verified trip identity and classification.
      const historical=await request("/reports/trips?"+range,viewerAuth);
      assert.deepEqual(historical.rows.map(row=>[row.id,row.category]),[[trip.id,"personal"]]);
      // Archived vehicles keep classified history in report scope (device already detached, as archival does).
      await db("UPDATE vehicles SET archived_at=clock_timestamp() WHERE id=$1 RETURNING id",[customerVehicle.id]);
      const archived=await request("/reports/trips?"+range,managerAuth);
      assert.deepEqual(archived.rows.map(row=>[row.id,row.category]),[[trip.id,"personal"]]);
      assert.equal((await classify(managerAuth,{category:"personal",reason:"Weekend errand",notes:"+danger",revision:2})).changed,false);
      await db("UPDATE vehicles SET archived_at=NULL WHERE id=$1 RETURNING id",[customerVehicle.id]);
      // A provider boundary change yields a new identity. The prior label is preserved, not transferred,
      // and is disclosed as unmatched rather than counted in category totals.
      reportFixture=async kind=>kind==="trips"?[{...intervals.trips[0],endPositionId:3,endTime:points[2].fixTime}]:intervals[kind];
      const redrawn=await request("/reports/trips?"+range,managerAuth);
      assert.equal(redrawn.rows.length,1);
      assert.notEqual(redrawn.rows[0].id,trip.id);
      assert.deepEqual([redrawn.rows[0].category,redrawn.classification.unmatched],["unclassified",1]);
      assert.equal(redrawn.classification.summary.find(row=>row.category==="personal").trips,0);
      assert.equal((await db("SELECT category FROM trip_classifications WHERE tenant_id=$1 AND trip_id=$2",[business.id,trip.id])).category,"personal");
      reportFixture=async kind=>intervals[kind];
      await request("/reports/trips?"+range,{...personalAuth,expected:404});
      reportFixture=async()=>[];
      const unmatched=await request("/reports/trips?"+range,viewerAuth);
      assert.deepEqual(unmatched.rows,[]);
      assert.equal(unmatched.classification.unmatched,1);
    });
    await t.test("Batch C location sharing, simulated vehicle commands and map icons enforce scope and safety",async()=>{
      const sha=value=>createHash("sha256").update(value).digest();
      const fresh=(knots=0,ageSeconds=5,attributes={})=>{
        const at=new Date(Date.now()-ageSeconds*1000).toISOString();
        return [{id:1,deviceId:Number(deviceId),latitude:24.8607123,longitude:67.0011456,fixTime:at,serverTime:at,valid:true,
          speed:knots,course:90,attributes:{ignition:false,...attributes}}];
      };
      // PO Decision 3: tenant SIM details for company administrators and managers only.
      for (const [auth,expected] of [[tenantAuth,200],[managerAuth,200],[viewerAuth,403],[personalAuth,403],[{token:null},401]]) {
        const body=await request("/connectivity",{...auth,expected});
        if(expected===200) assert.ok(Array.isArray(body));
      }
      const sharesPath=vehiclePath+"/shares";
      await request(vehiclePath+"/gps-device",{...tenantAuth,method:"PUT",body:{traccarDeviceId:deviceId,expectedDeviceId:null},expected:204});
      await db("UPDATE vehicles SET gps_installed_at=now()-interval '1 hour' WHERE id=$1 RETURNING id",[customerVehicle.id]);
      try {
        // ---- PO Decision 5: secure live location sharing.
        positionFixture=async()=>fresh(10);
        assert.equal((await request(sharesPath,viewerAuth)).canShare,false);
        const create=(auth,body,expected=201)=>request(sharesPath,{...auth,body,expected});
        const valid={label:"Delivery to Clifton",durationMinutes:60,showSpeed:true,showHeading:false};
        await create(viewerAuth,valid,403);
        await create(managerAuth,valid,403);
        await request("/vehicles/sharing-policy",{...managerAuth,method:"PUT",body:{managersMayShare:true},expected:403});
        assert.equal((await request("/vehicles/sharing-policy",{...tenantAuth,method:"PUT",body:{managersMayShare:true}})).managersMayShare,true);
        const managerShare=await create(managerAuth,{...valid,label:"Manager link"});
        await request("/vehicles/sharing-policy",{...tenantAuth,method:"PUT",body:{managersMayShare:false}});
        await request(`${sharesPath}/${managerShare.share.id}/revoke`,{...managerAuth,body:{},expected:403});
        for(const body of [{...valid,durationMinutes:4},{...valid,durationMinutes:10081},{...valid,extra:true},{...valid,pin:"12a"},{...valid,label:" "}]) {
          await create(tenantAuth,body,400);
        }
        const first=await create(tenantAuth,valid);
        assert.match(first.token,/^[A-Za-z0-9_-]{43}$/);
        assert.equal((await db("SELECT token_hash FROM location_shares WHERE id=$1",[first.share.id])).token_hash.equals(sha(first.token)),true);
        assert.equal((await request(sharesPath,tenantAuth)).items.some(item=>"token" in item || "tokenHash" in item),false);
        const view=(body,expected=200)=>request("/public/location-shares/view",{body,expected});
        let seen=await view({token:first.token});
        // The public projection is minimal: no identifiers, SIM, driver, history or controls.
        assert.deepEqual(Object.keys(seen).sort(),["expiresAt","label","position","positionStatus","serverTime"]);
        assert.deepEqual(Object.keys(seen.position).sort(),["ageSeconds","fixTime","latitude","longitude","speedKmh"]);
        assert.deepEqual([seen.positionStatus,seen.position.speedKmh,seen.position.latitude],["live",19,24.86071]);
        positionFixture=async()=>fresh(10,600);
        seen=await view({token:first.token});
        assert.equal(seen.positionStatus,"last_known");
        assert.equal("speedKmh" in seen.position,false);
        await view({token:"x".repeat(43)},404);
        await view({token:first.token,extra:1},400);
        // PIN protection with lockout.
        const pinned=await create(tenantAuth,{...valid,label:"PIN link",pin:"4821",showHeading:true});
        assert.equal((await view({token:pinned.token},401)).pinRequired,true);
        const unlock=(pin,expected)=>request("/public/location-shares/unlock",{body:{token:pinned.token,pin},expected});
        for(let attempt=0;attempt<4;attempt++) await unlock("0000",401);
        await unlock("0000",429);
        await unlock("4821",429);
        assert.equal((await db("SELECT count(*)::integer AS count FROM location_share_audit WHERE share_id=$1 AND action='pin_locked'",[pinned.share.id])).count,1);
        await db("UPDATE location_shares SET locked_until=NULL WHERE id=$1 RETURNING id",[pinned.share.id]);
        const granted=await unlock("4821",200);
        await view({token:pinned.token,access:granted.access+"x"},401);
        positionFixture=async()=>fresh(10);
        assert.equal((await view({token:pinned.token,access:granted.access})).position.course,90);
        // Revocation is immediate and also invalidates PIN access grants.
        await request(`${sharesPath}/${pinned.share.id}/revoke`,{...tenantAuth,body:{}});
        await view({token:pinned.token,access:granted.access},410);
        await request(`${sharesPath}/${pinned.share.id}/revoke`,{...tenantAuth,body:{},expected:409});
        // Expiry is enforced on the server.
        await db("UPDATE location_shares SET created_at=now()-interval '2 hours',expires_at=now()-interval '1 hour' WHERE id=$1 RETURNING id",[first.share.id]);
        await view({token:first.token},410);
        assert.equal((await request(sharesPath,tenantAuth)).items.find(item=>item.id===first.share.id).status,"expired");
        // Tenant isolation.
        await request(sharesPath,{...personalAuth,expected:404});
        await request(sharesPath,{...personalAuth,body:valid,expected:404});
        await request(`${sharesPath}/${managerShare.share.id}/revoke`,{...personalAuth,body:{},expected:404});
        await request(sharesPath,{expected:401});
        // Bounded number of active links per vehicle.
        let active=(await request(sharesPath,tenantAuth)).items.filter(item=>item.status==="active").length;
        while(active<10){ await create(tenantAuth,{...valid,label:`Bulk ${active}`}); active++; }
        await create(tenantAuth,{...valid,label:"Too many"},409);
        const actions=(await pool.query("SELECT DISTINCT action FROM location_share_audit WHERE tenant_id=$1 ORDER BY action",[business.id])).rows.map(row=>row.action);
        assert.deepEqual(actions,["created","pin_locked","policy_changed","revoked"]);
        await db("UPDATE location_shares SET revoked_at=now(),revoked_by=created_by WHERE tenant_id=$1 AND revoked_at IS NULL RETURNING id",[business.id]);

        // ---- PO Decision 9: simulated remote command lifecycle. No real command is ever transmitted.
        const commandsPath=vehiclePath+"/commands";
        const reauth=async(auth=tenantAuth)=>(await request("/vehicle-security/reauthenticate",{...auth,body:{password}})).proof;
        const send=async(command,{auth=tenantAuth,proof,key=randomUUID(),expected=201,body}={})=>request(commandsPath,{...auth,
          body:body??{command,confirmed:true},expected,headers:{"Idempotency-Key":key,...(proof?{"X-Reauthentication":proof}:{})}});
        const previousMode=process.env.VEHICLE_COMMANDS_MODE;
        const {simulateDeviceResult,simulator}=require("../src/services/vehicle-commands");
        try {
          delete process.env.VEHICLE_COMMANDS_MODE;
          await send("immobilize",{proof:await reauth(),expected:503});
          process.env.VEHICLE_COMMANDS_MODE="traccar";
          await send("immobilize",{proof:await reauth(),expected:503});
          process.env.VEHICLE_COMMANDS_MODE="simulated";
          assert.deepEqual((await request(commandsPath,tenantAuth)).compatibility,{verified:false});
          await request("/vehicle-security/reauthenticate",{...tenantAuth,body:{password:"wrong-password"},expected:401});
          const proof=await reauth();
          assert.equal((await send("immobilize",{expected:401})).reauthenticationRequired,true);
          await request(commandsPath,{...tenantAuth,body:{command:"immobilize",confirmed:true},expected:400,headers:{"X-Reauthentication":proof}});
          await send("immobilize",{proof,body:{command:"immobilize",confirmed:false},expected:400});
          await send("immobilize",{proof,body:{command:"start-engine",confirmed:true},expected:400});
          let result=await send("immobilize",{proof});
          assert.deepEqual([result.command.status,result.command.rejectionReason],["rejected","compatibility_unverified"]);
          const inventory=await db("SELECT id FROM gps_devices WHERE traccar_device_id=$1",[deviceId]);
          await request(`/platform/devices/inventory/${inventory.id}/immobilizer`,{token:platform,method:"PUT",body:{evidence:"short"},expected:400});
          await request(`/platform/devices/inventory/${inventory.id}/immobilizer`,{token:tenantAuth.token,method:"PUT",body:{evidence:"Relay wiring inspected"},expected:401});
          assert.ok((await request(`/platform/devices/inventory/${inventory.id}/immobilizer`,{token:platform,method:"PUT",
            body:{evidence:"Synthetic fixture: relay compatibility recorded for automated tests only"}})).compatibility.verifiedAt);
          // 9C: fail closed on movement, stale, unavailable, offline and contradictory telemetry.
          const reject=async(reason)=>{
            const {command}=await send("immobilize",{proof});
            assert.deepEqual([command.status,command.rejectionReason],["rejected",reason]);
          };
          deviceFixture=[{id:Number(deviceId),status:"online",lastUpdate:new Date().toISOString()}];
          positionFixture=async()=>fresh(20);
          await reject("vehicle_moving");
          positionFixture=async()=>fresh(0,300);
          await reject("telemetry_stale");
          positionFixture=async()=>fresh(0,5,{motion:true});
          await reject("telemetry_contradictory");
          positionFixture=async()=>[];
          await reject("telemetry_unavailable");
          positionFixture=async()=>{throw Error("synthetic provider outage");};
          await reject("device_offline");
          deviceFixture=[{id:Number(deviceId),status:"offline",lastUpdate:new Date().toISOString()}];
          positionFixture=async()=>fresh(0);
          await reject("device_offline");
          deviceFixture=[{id:Number(deviceId),status:"online",lastUpdate:new Date().toISOString()}];
          // A safe request is acknowledged by the simulated provider; it is never shown as confirmed.
          const key=randomUUID();
          result=await send("immobilize",{proof,key});
          assert.deepEqual([result.command.status,result.command.physicalExecutionConfirmed,result.command.simulated],["acknowledged",false,true]);
          // Duplicate prevention: the same identifier replays without resending; another request is refused.
          const replay=await send("immobilize",{proof,key,expected:200});
          assert.deepEqual([replay.replayed,replay.command.id],[true,result.command.id]);
          await send("mobilize",{proof,key,expected:409});
          await send("mobilize",{proof,expected:409});
          assert.equal(await simulateDeviceResult(result.command.id,"confirmed"),true);
          let listed=(await request(commandsPath,viewerAuth)).items.find(item=>item.id===result.command.id);
          assert.deepEqual([listed.status,listed.physicalExecutionConfirmed],["confirmed",true]);
          // An unconfirmed command past its outcome window becomes unknown, never confirmed.
          const pending=await send("mobilize",{proof});
          assert.equal(pending.command.status,"acknowledged");
          await db("UPDATE vehicle_commands SET requested_at=now()-interval '5 minutes' WHERE id=$1 RETURNING id",[pending.command.id]);
          listed=(await request(commandsPath,tenantAuth)).items.find(item=>item.id===pending.command.id);
          assert.equal(listed.status,"unknown");
          assert.equal((await db("SELECT status FROM vehicle_commands WHERE id=$1",[pending.command.id])).status,"unknown");
          // Provider failure ends the command as failed; nothing is queued for later.
          simulator.nextOutcome="error";
          assert.equal((await send("mobilize",{proof})).command.status,"failed");
          simulator.nextOutcome="acknowledged";
          // 9A permissions: viewers never; managers only with an explicit grant.
          await send("mobilize",{auth:viewerAuth,proof:await reauth(viewerAuth),expected:403});
          const managerProof=await reauth(managerAuth);
          await send("mobilize",{auth:managerAuth,proof:managerProof,expected:403});
          await send("mobilize",{auth:managerAuth,proof,expected:401});
          const managers=(await request("/vehicle-security/manager-permissions",tenantAuth)).managers;
          const manager=managers.find(entry=>entry.email===managerEmail);
          await request("/vehicle-security/manager-permissions/"+manager.userId,{...managerAuth,method:"PUT",body:{allowed:true},expected:403});
          await request("/vehicle-security/manager-permissions/"+manager.userId,{...tenantAuth,method:"PUT",body:{allowed:true}});
          assert.equal((await send("mobilize",{auth:managerAuth,proof:managerProof})).command.status,"acknowledged");
          await request("/vehicle-security/manager-permissions/"+manager.userId,{...tenantAuth,method:"PUT",body:{allowed:false}});
          // Tenant isolation and audit.
          await request(commandsPath,{...personalAuth,expected:404});
          await send("mobilize",{auth:personalAuth,proof:await reauth(personalAuth),expected:404});
          const events=(await pool.query("SELECT event,count(*)::integer AS count FROM vehicle_command_events WHERE tenant_id=$1 GROUP BY event",[business.id])).rows;
          const count=name=>events.find(row=>row.event===name)?.count??0;
          assert.deepEqual(["requested","rejected","acknowledged","confirmed","unknown","failed"].map(count),[11,7,3,1,1,1]);
          assert.equal(count("permission_changed"),2);
        } finally {
          if(previousMode===undefined) delete process.env.VEHICLE_COMMANDS_MODE; else process.env.VEHICLE_COMMANDS_MODE=previousMode;
          simulator.nextOutcome="acknowledged";
          deviceFixture=[];
        }

        // ---- VEH-ICON-01: suggestion, authorized override and tenant scope.
        await db("UPDATE vehicles SET make='Toyota',model='Hilux Revo' WHERE id=$1 RETURNING id",[customerVehicle.id]);
        const icons=async(auth=viewerAuth)=>(await request("/vehicles/map-icons",auth)).vehicles.find(row=>row.vehicleId===String(customerVehicle.id));
        assert.deepEqual(await icons(),{vehicleId:String(customerVehicle.id),category:null,override:null,suggested:"pickup",icon:"pickup"});
        const iconPath=vehiclePath+"/map-icon";
        await request(iconPath,{...viewerAuth,method:"PUT",body:{category:"truck"},expected:403});
        await request(iconPath,{...tenantAuth,method:"PUT",body:{category:"spaceship"},expected:400});
        await request(iconPath,{...personalAuth,method:"PUT",body:{category:"truck"},expected:404});
        assert.equal((await request(iconPath,{...managerAuth,method:"PUT",body:{category:"truck"}})).icon,"truck");
        assert.equal((await request(iconPath,{...tenantAuth,method:"PUT",body:{category:"truck",icon:"van"}})).icon,"van");
        assert.equal((await icons()).icon,"van");
        assert.equal((await request("/vehicles/map-icons",personalAuth)).vehicles.some(row=>row.vehicleId===String(customerVehicle.id)),false);
        assert.equal((await request(iconPath,{...tenantAuth,method:"PUT",body:{}})).icon,"pickup");
      } finally {
        positionFixture=async()=>[];
        await request(vehiclePath+"/gps-device",{...tenantAuth,method:"PUT",body:{traccarDeviceId:null,expectedDeviceId:deviceId},expected:204});
      }
    });
    await t.test("active incidents open on fresh evidence, survive acknowledgement and clear on corresponding evidence",async()=>{
      const {runBatch}=require("../src/services/alert-worker");
      const previousForwardToken=process.env.ALERT_FORWARD_TOKEN;
      process.env.ALERT_FORWARD_TOKEN="disposable-test-forwarding-fixture-only";
      const forward=body=>request("/telemetry/traccar",{token:process.env.ALERT_FORWARD_TOKEN,body,expected:202});
      const now=Date.now();
      const at=seconds=>new Date(now+seconds*1000).toISOString();
      const fix=async(fixSeconds,receivedSeconds,knots)=>{
        await forward({position:{id:0,deviceId:Number(deviceId),latitude:24.86,longitude:67.01,
          fixTime:at(fixSeconds),serverTime:at(receivedSeconds),valid:true,speed:knots}});
        await runBatch();
      };
      const open=async(auth=viewerAuth)=>(await request("/alerts/incidents",auth)).items;
      try {
        await request(vehiclePath+"/gps-device",{...tenantAuth,method:"PUT",body:{traccarDeviceId:deviceId,expectedDeviceId:null},expected:204});
        await db("UPDATE vehicles SET gps_installed_at=$2 WHERE id=$1 RETURNING id",[customerVehicle.id,at(-3600)]);
        const base={enabled:true,inApp:true,email:false,cooldown:0};
        const critical=await request("/alerts/rules",{...managerAuth,expected:201,
          body:{...base,name:"Critical speed",type:"overspeed",severity:"critical",threshold:50,vehicleId:customerVehicle.id}});
        const warning=await request("/alerts/rules",{...managerAuth,expected:201,
          body:{...base,name:"Fleet speed",type:"overspeed",severity:"warning",threshold:30}});
        const offline=await request("/alerts/rules",{...managerAuth,expected:201,
          body:{...base,name:"Offline",type:"offline",severity:"warning",threshold:1,vehicleId:customerVehicle.id}});
        await db("UPDATE alert_rules SET updated_at=$2 WHERE tenant_id=$1 RETURNING id",[business.id,at(-7200)]);
        // A buffered fix received five minutes late is recorded as an alert but cannot confirm a current breach.
        await fix(-600,-300,40);
        assert.deepEqual(await open(),[]);
        assert.ok((await db("SELECT count(*)::integer AS count FROM alert_events WHERE rule_id=$1",[critical.id])).count>=1);
        // A fresh breach of both overlapping rules opens one incident each, ordered by configured severity.
        await fix(-90,-89,40);
        let incidents=await open();
        assert.deepEqual(incidents.map(row=>[row.ruleId,row.severity,row.status,row.condition]),
          [[critical.id,"critical","active","confirmed"],[warning.id,"warning","active","confirmed"]]);
        assert.match(incidents[0].detail,/^74 km\/h above the 50 km\/h limit$/);
        assert.deepEqual((await request("/alerts/incidents/attention",viewerAuth)).vehicles.map(row=>[row.vehicleId,row.severity,row.count]),
          [[customerVehicle.id,"critical",2]]);
        // Duplicate and reordered observations neither duplicate nor clear an incident.
        await fix(-90,-89,40);
        await fix(-100,-80,0);
        assert.equal((await open()).length,2);
        // Acknowledgement is permissioned, revision-checked and leaves the condition open.
        const target=incidents[0];
        const acknowledge=(auth,revision,expected=200)=>request(`/alerts/incidents/${target.id}/acknowledge`,{...auth,body:{revision},expected});
        await acknowledge(viewerAuth,target.revision,403);
        await acknowledge(personalAuth,target.revision,404);
        await acknowledge(managerAuth,target.revision+1,409);
        await request(`/alerts/incidents/${target.id}/acknowledge`,{...managerAuth,body:{revision:target.revision,extra:true},expected:400});
        assert.equal((await acknowledge(managerAuth,target.revision)).status,"acknowledged");
        await acknowledge(managerAuth,target.revision+1,409);
        incidents=await open();
        assert.deepEqual(incidents.map(row=>[row.status,row.condition]),[["acknowledged","confirmed"],["active","confirmed"]]);
        assert.equal(incidents[0].acknowledgedBy,"Disposable user");
        // Fresh evidence below 50 km/h but above 30 km/h clears only the critical condition.
        await fix(-60,-59,20);
        incidents=await open();
        assert.deepEqual(incidents.map(row=>row.ruleId),[warning.id]);
        assert.equal(Date.parse(incidents[0].evidenceAt),Date.parse(at(-60)));
        const resolved=(await request("/alerts/incidents?state=resolved",viewerAuth)).items.find(row=>row.id===target.id);
        assert.deepEqual([resolved.status,resolved.resolution,Date.parse(resolved.resolvedAt)],["resolved","cleared",Date.parse(at(-60))]);
        const history=(await request(`/alerts/incidents/${target.id}/history`,viewerAuth)).rows;
        assert.deepEqual(history.map(row=>[row.action,row.actor,row.resolution]),
          [["opened",null,null],["acknowledged","Disposable user",null],["resolved",null,"cleared"]]);
        // Tenant isolation.
        assert.deepEqual(await open(personalAuth),[]);
        assert.deepEqual((await request("/alerts/incidents/attention",personalAuth)).vehicles,[]);
        await request(`/alerts/incidents/${target.id}/history`,{...personalAuth,expected:404});
        await request("/alerts/incidents",{expected:401});
        await request("/alerts/incidents?state=current",{...viewerAuth,expected:400});
        // Editing a rule makes its open condition uncertain until the worker retires it.
        await request("/alerts/rules/"+warning.id,{...managerAuth,method:"PUT",
          body:{...base,name:"Fleet speed",type:"overspeed",severity:"warning",threshold:40}});
        assert.deepEqual((await open()).map(row=>[row.condition,row.uncertainReason]),[["uncertain","rule_changed"]]);
        assert.deepEqual((await request("/alerts/incidents/attention",viewerAuth)).vehicles,[]);
        await fix(-30,-29,0);
        assert.deepEqual(await open(),[]);
        assert.equal((await db("SELECT resolution FROM alert_incidents WHERE rule_id=$1",[warning.id])).resolution,"rule_changed");
        // Driver Activity counts overlapping rules opened by one fresh fix once; with no attributed trip it stays unattributed.
        const drivers=await request(`/reports/drivers?from=${encodeURIComponent(at(-3000))}&to=${encodeURIComponent(at(0))}&timezone=UTC&vehicleId=${customerVehicle.id}`,managerAuth);
        assert.deepEqual([drivers.coverage.overspeedIncidents,drivers.coverage.unattributedOverspeed],[1,1]);
        // A confirmed outage opens an offline incident; the corresponding online event clears it.
        await forward({event:{id:9100001,deviceId:Number(deviceId),type:"deviceOffline",eventTime:at(-20)},
          device:{id:Number(deviceId),lastUpdate:at(-200)}});
        await runBatch();
        assert.deepEqual((await open()).map(row=>[row.ruleId,row.type,row.condition]),[[offline.id,"offline","confirmed"]]);
        await forward({event:{id:9100002,deviceId:Number(deviceId),type:"deviceOnline",eventTime:at(-10)},
          device:{id:Number(deviceId),lastUpdate:at(-10)}});
        await runBatch();
        assert.deepEqual(await open(),[]);
        assert.equal((await db("SELECT resolution FROM alert_incidents WHERE rule_id=$1",[offline.id])).resolution,"cleared");
        // A later outage whose online event is lost: a buffered position received before the outage
        // evidence cannot clear it, while any position received afterwards proves communication.
        await forward({event:{id:9100003,deviceId:Number(deviceId),type:"deviceOffline",eventTime:at(-8)},
          device:{id:Number(deviceId),lastUpdate:at(-200)}});
        await runBatch();
        assert.deepEqual((await open()).map(row=>[row.type,row.condition]),[["offline","confirmed"]]);
        await fix(-12,-9,0);
        assert.deepEqual((await open()).map(row=>row.type),["offline"]);
        await fix(-6,-5,0);
        assert.deepEqual(await open(),[]);
        const outage=await db("SELECT resolution,resolved_at FROM alert_incidents WHERE rule_id=$1 ORDER BY id DESC LIMIT 1",[offline.id]);
        // Provider receipt times are kept at whole-second precision.
        assert.deepEqual([outage.resolution,Math.floor(Date.parse(outage.resolved_at)/1000)],["cleared",Math.floor(Date.parse(at(-5))/1000)]);
        // Recorded alert history and cooldown-governed notifications are unchanged by incidents.
        assert.ok((await request("/alerts/history?type=overspeed",viewerAuth)).items.length>=1);
      } finally {
        if (previousForwardToken===undefined) delete process.env.ALERT_FORWARD_TOKEN;
        else process.env.ALERT_FORWARD_TOKEN=previousForwardToken;
        await request(vehiclePath+"/gps-device",{...tenantAuth,method:"PUT",body:{traccarDeviceId:null,expectedDeviceId:deviceId},expected:204});
      }
    });
    await t.test("tenant self-service registration, correction and protected identifier isolation",async()=>{
      const queue=require("../src/services/gps-provisioning.service");
      const registered=[];
      let loseResponse=false;
      const traccar={
        provisioningDevices:async()=>[...registered,{id:79999,uniqueId:"external-protected"}],
        createDevice:async details=>{
          const created={...details,id:80000+registered.length};
          registered.push(created);
          if(loseResponse)throw Object.assign(new Error("synthetic connection loss"),{code:"ECONNRESET"});
          return created;
        },
      };
      const register=body=>request("/vehicles/devices/register",{...tenantAuth,body,expected:202});
      await request("/vehicles/devices/register",{...viewerAuth,body:{name:"Read only",uniqueId:"never-created"},expected:403});
      const first=await register({name:"Customer GPS",uniqueId:"customer-gps-1"});
      // PO Decision 2: managers, viewers and Personal Customers cannot register new GPS identities.
      for(const auth of [personalAuth,managerAuth]) {
        await request("/vehicles/devices/register",{...auth,body:{name:"Not permitted",uniqueId:"never-created-2"},expected:403});
        await request(vehiclePath+"/gps-identifier",{...auth,body:{name:"Not permitted",uniqueId:"never-created-3"},expected:403});
        await request(`/vehicles/devices/${first.id}/retry`,{...auth,body:{},expected:403});
      }
      assert.equal((await db("SELECT count(*)::integer AS count FROM gps_devices WHERE unique_identifier LIKE 'never-created%'")).count,0);
      await request("/vehicles/devices/register",{...tenantAuth,body:{name:"Duplicate",uniqueId:"CUSTOMER-GPS-1"},expected:409});
      await queue.processNext(traccar);
      const ready=await db("SELECT traccar_device_id,provisioning_status FROM gps_devices WHERE id=$1",[first.id]);
      assert.equal(ready.provisioning_status,"provisioned");
      await request(vehiclePath+"/gps-device",{...tenantAuth,method:"PUT",
        body:{traccarDeviceId:ready.traccar_device_id,expectedDeviceId:null},expected:204});
      const duplicate=await register({name:"Existing provider GPS",uniqueId:"external-protected"});
      await queue.processNext(traccar);
      assert.equal((await db("SELECT provisioning_status FROM gps_devices WHERE id=$1",[duplicate.id])).provisioning_status,"conflict");
      assert.equal(registered.length,1);

      loseResponse=true;
      const corrected=await request(vehiclePath+"/gps-identifier",{...tenantAuth,body:{name:"Corrected",uniqueId:"customer-gps-2"},expected:202});
      await queue.processNext(traccar);
      assert.equal((await db("SELECT traccar_device_id FROM vehicles WHERE id=$1",[customerVehicle.id])).traccar_device_id,ready.traccar_device_id);
      await db("UPDATE gps_provisioning_attempts SET next_retry_at=clock_timestamp() WHERE device_id=$1",[corrected.id]);
      await queue.processNext(traccar);
      assert.equal(registered.length,2,"no duplicate provider POST after uncertain response");
      const history=await request(vehiclePath+"/installation-history",tenantAuth);
      assert.ok(history.installations.some(entry=>entry.identifier==="customer-gps-1" && entry.reason==="identifier_corrected"));
      assert.ok(history.installations.some(entry=>entry.identifier==="customer-gps-2" && entry.status==="current"));
      await request(vehiclePath+"/installation-history",{...personalAuth,expected:404});
      await request(vehiclePath,{...tenantAuth,method:"DELETE",expected:204});
      assert.equal((await request(vehiclePath+"/installation-history",tenantAuth)).installations[0].reason,"vehicle_archived");
      assert.ok((await request("/vehicles?archive=1",tenantAuth)).some(vehicle=>vehicle.id===customerVehicle.id));
    });
    for(const token of [businessLogin.accessToken,personalLogin.accessToken])
      await request("/reseller/inventory",{token,expected:401});
    await request("/platform/resellers/"+a.id,{...auth,expected:401});
    const ownDevice=await db(`INSERT INTO gps_devices(reseller_id,device_name,unique_identifier)
      VALUES($1,'Reseller locator',$2) RETURNING id`,[a.id,"own-"+nonce]);
    const otherDevice=await db(`INSERT INTO gps_devices(reseller_id,device_name,unique_identifier)
      VALUES($1,'Reseller locator',$2) RETURNING id`,[b.id,"other-"+nonce]);
    const stock=await request("/reseller/inventory?q=locator&lifecycle=available&readiness=unverified",auth);
    assert.deepEqual(stock.items.map(row=>row.id),[ownDevice.id]);
    assert.equal(stock.items[0].provisioning_status,"legacy");
    assert.deepEqual((await request("/reseller/inventory/"+otherDevice.id+"/history",auth)).items,[]);
    await request("/reseller/inventory?readiness=invalid",{...auth,expected:400});
    await request("/reseller/branding",{...auth,method:"PUT",body:{display_name:"Updated Fixture Brand",primary_color:"#3175b2"},expected:204});
    assert.equal((await request("/brands/"+a.slug)).brand.display_name,"Updated Fixture Brand");
    assert.equal((await request("/brands/"+b.slug)).brand.display_name,b.slug);
    for(const customer_type of ["business","personal"]){
      const payload={customer_type,name:"Reseller onboarding fixture",slug:`resell-${customer_type}-${nonce}`,
        adminFullName:"Fixture Administrator",adminEmail:`resell-${customer_type}-${nonce}@example.test`};
      await request("/reseller/customers",{...auth,body:{...payload,adminEmail:"invalid"},expected:400});
      const created=await request("/reseller/customers",{...auth,body:payload,expected:201});
      assert.equal(created.tenant.customer_type,customer_type);
      assert.ok(created.invitation.manualToken||created.invitation.developmentToken);
      assert.equal((await request("/reseller/customers/"+created.tenant.id,auth)).id,created.tenant.id);
    }
    await db("INSERT INTO reseller_domains(hostname,reseller_id,challenge) VALUES($1,$2,repeat('a',64))",[host,a.id]);
    const getHost=()=>request("/brands/host/"+host);
    assert.equal((await getHost()).brand,null);
    assert.equal((await request("/brands/host/unknown-"+host)).brand,null);
    assert.equal((await request("/brands/host/sna-fleet.local")).brand,null);
    const reservedOrigin=process.env.PUBLIC_FRONTEND_URL;
    process.env.PUBLIC_FRONTEND_URL="https://reserved.example.com";
    try {
      assert.equal((await request("/brands/host/reserved.example.com")).brand,null);
    } finally {
      if(reservedOrigin===undefined)delete process.env.PUBLIC_FRONTEND_URL;
      else process.env.PUBLIC_FRONTEND_URL=reservedOrigin;
    }
    await db("UPDATE reseller_domains SET status='verified' WHERE hostname=$1",[host]);
    await status("suspended");
    await adminLogin(401);
    await request("/reseller/auth/me",{token:accessToken,expected:401});
    await request("/reseller/customers",{token:accessToken,body:{},expected:401});
    assert.equal((await request("/brands/"+a.slug)).brand.slug,a.slug);
    const {brand}=await getHost();
    assert.equal(brand.slug,a.slug);
    await login({resellerSlug:brand.slug,email:unique});
    await login({resellerSlug:brand.slug,tenantSlug:business.slug});
    await login({resellerSlug:brand.slug,tenantSlug:otherBusiness.slug},401);
    await db("UPDATE reseller_domains SET status='disabled' WHERE hostname=$1",[host]);
    assert.equal((await getHost()).brand,null);
    await status("active");
    await request("/reseller/auth/me",{token:accessToken,expected:401});
    await request("/reseller/auth/me",{token:(await adminLogin()).accessToken});
    await db("UPDATE users SET token_version=token_version+1 WHERE tenant_id=$1",[business.id]);
    await request("/users/me",{token:businessLogin.accessToken,expected:401});
  } finally {
    await Promise.all(servers.map(server=>new Promise(resolve=>server.close(resolve))));
    await pool.end();
  }
});
