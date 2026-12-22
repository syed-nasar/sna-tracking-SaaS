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
    app.use("/api/auth/invitations",require("../src/routes/invitation-acceptance.routes"));
    app.use("/api/auth",require("../src/routes/auth.routes"));
    const routes=require("../src/routes/resellers.routes");
    const operatorRoutes=require("../src/routes/operator-vehicles.routes");
    app.use("/api/platform/vehicles",operatorRoutes.platform);
    app.use("/api/reseller/vehicles",operatorRoutes.reseller);
    app.use("/api/reseller/sims",require("../src/routes/connectivity.routes").reseller);
    app.use("/api/reseller/search",require("../src/routes/workspace-search.routes").reseller);
    app.use("/api/search",require("../src/routes/workspace-search.routes").tenant);
    app.use("/api/reseller/customers/:tenantId/fleet",require("../src/routes/fleet.routes").reseller);
    app.use("/api/reseller",routes.reseller);
    app.use("/api/platform/resellers",routes.platform);
    app.use("/api/platform/auth",require("../src/routes/platform-auth.routes"));
    app.use("/api/platform/devices",require("../src/routes/platform-device.routes"));
    app.use("/api/platform/diagnostics",require("../src/routes/gps-diagnostics.routes"));
    app.use("/api/platform/image-catalog",require("../src/routes/image-catalog.routes"));
    app.use("/api/platform/imports",require("../src/routes/vehicle-import.routes").platform);
    app.use("/api/reseller/imports",require("../src/routes/vehicle-import.routes").reseller);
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
      // AUTODEV-02: the driver list shows each driver's current vehicle assignment.
      assert.deepEqual((await request("/fleet/drivers",viewerAuth)).find(row=>String(row.id)===String(driver.id)).currentVehicles,
        [{vehicleId:String(customerVehicle.id),vehicleName:(await db("SELECT name FROM vehicles WHERE id=$1",[customerVehicle.id])).name}]);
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
      // AUTODEV-02: deactivation ends the assignment; reactivation restores availability only, with its own audit entry.
      await request(fleetVehicle+"/driver",{...managerAuth,method:"PUT",body:{driverId:driver.id},expected:204});
      assert.equal((await request("/fleet/drivers/"+driver.id+"/deactivate",{...managerAuth,method:"PATCH"})).isActive,false);
      await request("/fleet/drivers/"+driver.id+"/deactivate",{...viewerAuth,method:"PATCH",expected:403});
      await request("/fleet/drivers/"+driver.id+"/reactivate",{...viewerAuth,method:"PATCH",expected:403});
      await request("/fleet/drivers/"+driver.id+"/reactivate",{...personalAuth,method:"PATCH",expected:403});
      await request("/fleet/drivers/abc/reactivate",{...managerAuth,method:"PATCH",expected:400});
      await request("/fleet/drivers/999999999/reactivate",{...managerAuth,method:"PATCH",expected:404});
      assert.deepEqual((await request("/fleet/drivers",viewerAuth)).find(row=>String(row.id)===String(driver.id)).currentVehicles,[],"deactivation ends the listed assignment");
      const reactivated=await request("/fleet/drivers/"+driver.id+"/reactivate",{...managerAuth,method:"PATCH"});
      assert.equal(reactivated.isActive,true);
      assert.equal(reactivated.fullName,"Updated driver");
      await request("/fleet/drivers/"+driver.id+"/reactivate",{...managerAuth,method:"PATCH",expected:409});
      assert.deepEqual((await request(assignmentUrl+"?status=current",tenantAuth)).assignments,[],"reactivation does not restore ended assignments");
      assert.equal((await request(assignmentUrl+"?status=completed",tenantAuth)).assignments.length,2);
      await request(fleetVehicle+"/driver",{...managerAuth,method:"PUT",body:{driverId:driver.id},expected:204});
      await request(fleetVehicle+"/driver",{...managerAuth,method:"PUT",body:{driverId:null},expected:204});
      // AUTODEV-02: group counts state deletion consequences. D-11: an enabled group-scoped rule blocks deletion; once it is
      // disabled, deletion removes it with an audit record.
      const scopedRule=await request("/alerts/rules",{...managerAuth,expected:201,body:{name:"Group scoped rule",type:"overspeed",
        severity:"warning",enabled:true,inApp:true,email:false,cooldown:10,threshold:50,groupId:group.id}});
      const counted=(await request("/fleet/groups",viewerAuth)).find(row=>String(row.id)===String(group.id));
      assert.deepEqual([counted.vehicleCount,counted.alertRuleCount],[1,1]);
      await request("/fleet/groups/"+group.id,{...viewerAuth,method:"DELETE",expected:403});
      const blocked=await request("/fleet/groups/"+group.id,{...managerAuth,method:"DELETE",expected:409});
      assert.deepEqual(blocked.rules,[{id:String(scopedRule.id),name:"Group scoped rule"}]);
      assert.equal((await db("SELECT count(*)::int AS n FROM vehicle_groups WHERE id=$1",[group.id])).n,1,"nothing is deleted while a rule depends on the group");
      await request("/alerts/rules/"+scopedRule.id,{...managerAuth,method:"PUT",body:{name:"Group scoped rule",type:"overspeed",
        severity:"warning",enabled:false,inApp:true,email:false,cooldown:10,threshold:50,groupId:group.id}});
      await request("/fleet/groups/"+group.id,{...managerAuth,method:"DELETE",expected:204});
      assert.equal((await db("SELECT count(*)::int AS n FROM alert_rules WHERE id=$1",[scopedRule.id])).n,0);
      assert.equal((await db("SELECT count(*)::int AS n FROM alert_config_audit WHERE action='rules_deleted' AND target_id=$1 AND tenant_id=$2 AND actor_id IS NOT NULL",[scopedRule.id,business.id])).n,1);
      assert.equal((await request("/vehicles",viewerAuth)).find(vehicle=>vehicle.id===customerVehicle.id).groupName ?? null,null);
      await request("/fleet/groups/"+group.id,{...managerAuth,method:"DELETE",expected:404});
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
      // AUTODEV-02: per-vehicle purchase totals use the same filters, one group per currency, with the last fill date.
      assert.deepEqual(list.byVehicle.map(r=>[r.vehicleId,r.currency,r.purchases,r.litres,r.cost,r.lastFilledOn]),
        [[String(customerVehicle.id),"PKR",1,"40.125","10000.2500","2025-01-01"],[String(customerVehicle.id),"USD",1,"40.125","15.2500","2025-01-01"]]);
      assert.equal(list.byVehicleLimited,false);
      const csv=await request("/fuel/export.csv"+range,viewerAuth);
      assert.match(csv.toString(),/"'=1[+]1"/);
      const foreign=await request("/fuel"+range,personalAuth);
      assert.equal(foreign.totalRows,0);
      assert.deepEqual(foreign.byVehicle,[],"another tenant sees no vehicle totals");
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
      // AUTODEV-02: each item carries its vehicle id, and the day's alerts are counted by severity.
      assert.ok(summary.items.every(row=>String(row.vehicle_id)===String(customerVehicle.id)));
      assert.deepEqual(summary.bySeverity,[{severity:"warning",count:2}]);
      assert.deepEqual(await request(daily,personalAuth),{day:"2026-12-18",total:0,bySeverity:[],items:[]});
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
        // C5: a suspended customer exposes nothing through an otherwise valid link; reactivation restores it.
        const c5=await create(tenantAuth,{...valid,label:"C5 suspension"});
        await db("UPDATE tenants SET status='suspended' WHERE id=$1 RETURNING id",[business.id]);
        assert.equal((await view({token:c5.token},410)).message,"This location link has expired or was revoked.");
        await db("UPDATE tenants SET status='active' WHERE id=$1 RETURNING id",[business.id]);
        assert.deepEqual(Object.keys(await view({token:c5.token})).sort(),["expiresAt","label","position","positionStatus","serverTime"]);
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

          // ---- C10: negative, stale, duplicate, timeout and recovery cases for simulated commands.
          const expire=id=>db("UPDATE vehicle_commands SET requested_at=now()-interval '5 minutes' WHERE id=$1 RETURNING id",[id]);
          const latest=async()=>(await request(commandsPath,tenantAuth)).items;
          // The manager's acknowledged command blocks the vehicle until it times out; afterwards it is unknown, not confirmed.
          const blocking=(await latest()).find(item=>item.status==="acknowledged");
          await expire(blocking.id);
          assert.equal((await latest()).find(item=>item.id===blocking.id).status,"unknown");
          // A device result that arrives after the outcome window changes nothing.
          assert.equal(await simulateDeviceResult(blocking.id,"confirmed"),false);
          await assert.rejects(simulateDeviceResult(blocking.id,"exploded"),{status:400});
          // Replaying the identifier of a timed-out command returns its current state and never resends.
          const staleKey=randomUUID();
          const stale=await send("mobilize",{proof,key:staleKey});
          await expire(stale.command.id);
          const staleReplay=await send("mobilize",{proof,key:staleKey,expected:200});
          assert.deepEqual([staleReplay.replayed,staleReplay.command.id,staleReplay.command.status],[true,stale.command.id,"unknown"]);
          assert.equal((await db("SELECT count(*)::int AS n FROM vehicle_command_events WHERE command_id=$1 AND event='sent'",[stale.command.id])).n,1);
          // The provider refusing a command ends it as failed with that reason; nothing is queued.
          simulator.nextOutcome="rejected";
          const refused=await send("mobilize",{proof});
          assert.deepEqual([refused.command.status,refused.command.detail],["failed","Simulated provider rejected the command."]);
          simulator.nextOutcome="acknowledged";
          // Two simultaneous requests for one vehicle: exactly one is accepted.
          const raced=await Promise.allSettled([send("mobilize",{proof}),send("mobilize",{proof})]);
          assert.equal(raced.filter(item=>item.status==="fulfilled").length,1);
          assert.equal((await db("SELECT count(*)::int AS n FROM vehicle_commands WHERE vehicle_id=$1 AND status=ANY(ARRAY['requested','sent','acknowledged'])",[customerVehicle.id])).n,1);
          await expire(raced.find(item=>item.status==="fulfilled").value.command.id);
          // Recovery: only failed or unknown commands, with fresh reauthentication and real evidence, once.
          const resolution=(id,body,options={})=>request(`${commandsPath}/${id}/resolution`,{...tenantAuth,body,
            headers:options.noProof?{}:{"X-Reauthentication":proof},...options});
          const evidence="Technician verified on site that the vehicle starts normally.";
          await resolution(refused.command.id,{resolution:"verified_mobile",evidence},{noProof:true,expected:401});
          await resolution(refused.command.id,{resolution:"verified_mobile",evidence:"too short"},{expected:400});
          await resolution(refused.command.id,{resolution:"verified_parked",evidence},{expected:400});
          await resolution(refused.command.id,{resolution:"verified_mobile",evidence,extra:true},{expected:400});
          await resolution(result.command.id,{resolution:"verified_mobile",evidence},{expected:409});
          await resolution("999999999",{resolution:"verified_mobile",evidence},{expected:404});
          await request(`${commandsPath}/${refused.command.id}/resolution`,{...viewerAuth,body:{resolution:"verified_mobile",evidence},
            headers:{"X-Reauthentication":await reauth(viewerAuth)},expected:403});
          await request(`${commandsPath}/${refused.command.id}/resolution`,{...personalAuth,body:{resolution:"verified_mobile",evidence},
            headers:{"X-Reauthentication":await reauth(personalAuth)},expected:404});
          const resolved=await resolution(refused.command.id,{resolution:"verified_mobile",evidence});
          assert.deepEqual([resolved.command.status,resolved.command.resolution.state],["failed","verified_mobile"]);
          await resolution(refused.command.id,{resolution:"verified_immobilized",evidence},{expected:409});
          assert.equal((await resolution(blocking.id,{resolution:"verified_mobile",evidence})).command.resolution.state,"verified_mobile");
          assert.equal((await db("SELECT count(*)::int AS n FROM vehicle_command_events WHERE tenant_id=$1 AND event='manually_resolved'",[business.id])).n,2);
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

        // ---- FLT-32: a trip-bound link ends after five minutes stopped on live telemetry only.
        const tripRow=async id=>db("SELECT trip_stopped_since,trip_ended_at FROM location_shares WHERE id=$1",[id]);
        const trip=await create(tenantAuth,{...valid,label:"Trip link",endsWithTrip:true});
        assert.equal(trip.share.endsWithTrip,true);
        await create(tenantAuth,{...valid,endsWithTrip:"yes"},400);
        positionFixture=async()=>fresh(10);
        assert.equal((await view({token:trip.token})).endsWithTrip,true);
        positionFixture=async()=>fresh(0,600);
        await view({token:trip.token});
        assert.equal((await tripRow(trip.share.id)).trip_stopped_since,null);
        positionFixture=async()=>fresh(0);
        await view({token:trip.token});
        assert.ok((await tripRow(trip.share.id)).trip_stopped_since);
        positionFixture=async()=>fresh(15);
        await view({token:trip.token});
        assert.equal((await tripRow(trip.share.id)).trip_stopped_since,null);
        positionFixture=async()=>fresh(0);
        await view({token:trip.token});
        await db("UPDATE location_shares SET trip_stopped_since=now()-interval '6 minutes' WHERE id=$1 RETURNING id",[trip.share.id]);
        await view({token:trip.token},410);
        await view({token:trip.token},410);
        const ended=(await request(sharesPath,tenantAuth)).items.find(item=>item.id===trip.share.id);
        assert.deepEqual([ended.status,Boolean(ended.tripEndedAt)],["ended",true]);
        await request(`${sharesPath}/${trip.share.id}/revoke`,{...tenantAuth,body:{},expected:409});
        assert.equal((await db("SELECT count(*)::integer AS count FROM location_share_audit WHERE share_id=$1 AND action='trip_ended'",[trip.share.id])).count,1);

        // ---- Personal customers share their own vehicles.
        const personalVehicle=await request("/vehicles",{...personalAuth,body:{name:"Personal sharing fixture"},expected:201});
        const personalShare=await request(`/vehicles/${personalVehicle.id}/shares`,{...personalAuth,body:{label:"Family",durationMinutes:15},expected:201});
        assert.equal((await view({token:personalShare.token})).positionStatus,"unavailable");
        await request(`/vehicles/${personalVehicle.id}/shares`,{...tenantAuth,expected:404});
        await request(`/vehicles/${personalVehicle.id}/shares/${personalShare.share.id}/revoke`,{...personalAuth,body:{}});

        // ---- PO Decision 4 (VEH-ON-BEHALF-01): Platform and Reseller operators act under their own identity.
        const resellerAuth={token:(await request("/reseller/auth/login",{body:{slug:a.slug,email:admin,password}})).accessToken};
        const otherAdmin=`admin-b-${nonce}@example.test`;
        await db("INSERT INTO reseller_admins(reseller_id,full_name,email,password_hash) VALUES($1,'Other Fixture',$2,$3) RETURNING id",[b.id,otherAdmin,hash]);
        const otherResellerAuth={token:(await request("/reseller/auth/login",{body:{slug:b.slug,email:otherAdmin,password}})).accessToken};
        const platformAuth={token:platform};
        const customerAdminName=(await db("SELECT full_name FROM users WHERE tenant_id=$1 AND email=$2",[business.id,shared])).full_name;
        const op=(kind,suffix="")=>`/${kind}/vehicles/${customerVehicle.id}${suffix}`;
        const inScope=await request("/reseller/vehicles?search="+encodeURIComponent(business.slug),resellerAuth);
        assert.ok(inScope.items.some(item=>item.id===String(customerVehicle.id)&&item.customer.id===String(business.id)));
        assert.equal(inScope.items.every(item=>item.customer.id===String(business.id)),true);
        assert.equal(inScope.items.some(item=>item.customer.id===String(otherBusiness.id)),false);
        assert.equal((await request("/reseller/vehicles",otherResellerAuth)).items.some(item=>item.id===String(customerVehicle.id)),false);
        assert.ok((await request("/platform/vehicles?tenantId="+business.id,platformAuth)).items.some(item=>item.id===String(customerVehicle.id)));
        await request("/platform/vehicles?tenantId=x",{...platformAuth,expected:400});
        await request(op("reseller","/shares"),{...otherResellerAuth,expected:404});
        await request(op("reseller","/shares"),{...tenantAuth,expected:401});
        await request(op("platform","/shares"),{...tenantAuth,expected:401});
        await request(op("platform","/shares"),{...resellerAuth,expected:401});
        await request("/platform/vehicles/abc/shares",{...platformAuth,expected:400});
        positionFixture=async()=>fresh(10);
        const opShare=await request(op("reseller","/shares"),{...resellerAuth,body:{label:"Provider link",durationMinutes:30},expected:201});
        assert.equal(opShare.share.createdBy,"Fixture (Service provider)");
        const platformShare=await request(op("platform","/shares"),{...platformAuth,body:{label:"Platform link",durationMinutes:30},expected:201});
        assert.equal(platformShare.share.createdBy,"Fixture (SNA Platform)");
        assert.equal((await view({token:opShare.token})).positionStatus,"live");
        // The customer can revoke a provider link, and the provider sees the customer's links.
        assert.equal((await request(`${sharesPath}/${opShare.share.id}/revoke`,{...tenantAuth,body:{}})).revokedBy,customerAdminName);
        assert.ok((await request(op("reseller","/shares"),resellerAuth)).items.some(item=>item.id===trip.share.id));
        assert.equal((await request(`${op("platform","/shares")}/${platformShare.share.id}/revoke`,{...platformAuth,body:{}})).revokedBy,"Fixture (SNA Platform)");
        const opRow=await db("SELECT created_by,created_by_reseller FROM location_shares WHERE id=$1",[opShare.share.id]);
        assert.deepEqual([opRow.created_by,Boolean(opRow.created_by_reseller)],[null,true]);
        assert.equal((await db("SELECT count(*)::integer AS count FROM location_share_audit WHERE share_id=$1 AND actor_reseller IS NOT NULL",[opShare.share.id])).count,1);
        // Map icons by an operator, attributed to the operator.
        assert.equal((await request(op("reseller","/map-icon"),{...resellerAuth,method:"PUT",body:{icon:"bus"}})).icon,"bus");
        assert.ok((await db("SELECT updated_by_reseller FROM vehicle_map_icons WHERE vehicle_id=$1",[customerVehicle.id])).updated_by_reseller);
        await request(op("reseller","/map-icon"),{...otherResellerAuth,method:"PUT",body:{icon:"bus"},expected:404});
        await request(op("platform","/map-icon"),{...platformAuth,method:"PUT",body:{icon:"rocket"},expected:400});
        // Operators read the same icon state the customer sees, within their scope only.
        const opIcon=await request(op("reseller","/map-icon"),resellerAuth);
        assert.deepEqual([opIcon.vehicleId,opIcon.override,opIcon.icon],[String(customerVehicle.id),"bus","bus"]);
        assert.equal((await request(op("platform","/map-icon"),platformAuth)).override,"bus");
        assert.equal((await icons(tenantAuth)).icon,"bus");
        await request(op("reseller","/map-icon"),{...otherResellerAuth,expected:404});
        await request(op("reseller","/map-icon"),{...tenantAuth,expected:401});
        await request(iconPath,{...tenantAuth,method:"PUT",body:{}});
        assert.equal((await request(op("platform","/map-icon"),platformAuth)).override,null);

        // ---- WC-03 / WC-D05: the unified operator workspace (photos, history, SIM, alerts, audit, trips, platform writes).
        {
          const {PNG:Png}=require("pngjs");
          const photo=Png.sync.write(new Png({width:4,height:3}));
          const photoForm=()=>{const body=new FormData();body.set("image",new Blob([photo],{type:"image/png"}),"operator.png");body.set("imageType","photo");return body;};
          const opAudit=async(table,action)=>(await db(table==="platform"
            ? "SELECT count(*)::integer AS n FROM platform_audit_logs WHERE action=$1 AND resource_id=$2"
            : "SELECT count(*)::integer AS n FROM reseller_audit WHERE action=$1 AND target_id=$2",[action,customerVehicle.id])).n;
          // Photographs through the customer's own upload rules, attributed to the operator.
          await request(op("reseller","/image"),{...otherResellerAuth,body:photoForm(),expected:404});
          await request(op("reseller","/image"),{...tenantAuth,body:photoForm(),expected:401});
          await request(op("platform","/image"),{...platformAuth,body:(()=>{const body=new FormData();body.set("image",new Blob([Buffer.from("not an image")]),"x.png");return body;})(),expected:400});
          // A separate administrator of the same reseller writes here, so the shared per-operator write limit is not consumed.
          const workspaceEmail=`workspace-${nonce}@example.test`;
          // Its session token is issued directly, so the shared reseller sign-in limit is not consumed either.
          const workspaceAdmin=await db("INSERT INTO reseller_admins(reseller_id,full_name,email,password_hash) VALUES($1,'Workspace Fixture',$2,$3) RETURNING id::text,token_version",[a.id,workspaceEmail,hash]);
          const workspaceAuth={token:require("../src/services/resellers").resellerToken(workspaceAdmin)};
          const placed=await request(op("reseller","/image"),{...workspaceAuth,body:photoForm()});
          assert.ok(placed.imageUrl);
          assert.deepEqual(await request(op("platform","/image"),platformAuth),photo);
          assert.deepEqual(await request(vehiclePath+"/image",viewerAuth),photo);
          assert.equal(await opAudit("reseller","vehicle.image_replaced"),1);
          await request(op("platform","/image"),{...platformAuth,method:"DELETE"});
          assert.equal(await opAudit("platform","vehicle.image_removed"),1);
          await request(op("reseller","/image"),{...resellerAuth,expected:404});
          // Installation history, connectivity and alerts, scoped to the customer.
          const opHistory=await request(op("platform","/installation-history"),platformAuth);
          assert.deepEqual(opHistory,await request(vehiclePath+"/installation-history",tenantAuth));
          await request(op("reseller","/installation-history"),{...otherResellerAuth,expected:404});
          const opConnectivity=await request(op("reseller","/connectivity"),resellerAuth);
          assert.deepEqual(opConnectivity,await request("/connectivity/vehicles/"+customerVehicle.id,tenantAuth));
          await db(`INSERT INTO alert_events(tenant_id,rule_id,vehicle_id,vehicle_name,type,severity,message,occurred_at)
            VALUES($1,1,$2,'Workspace','overspeed','warning','Workspace alert',now())`,[business.id,customerVehicle.id]);
          await db(`INSERT INTO alert_events(tenant_id,rule_id,vehicle_id,vehicle_name,type,severity,message,occurred_at)
            VALUES($1,1,NULL,'Other','overspeed','warning','Other tenant alert',now())`,[otherBusiness.id]);
          const opAlerts=await request(op("reseller","/alerts"),resellerAuth);
          assert.ok(opAlerts.items.some(row=>row.message==="Workspace alert"));
          assert.equal(opAlerts.items.some(row=>row.message==="Other tenant alert"),false);
          await request(op("reseller","/alerts"),{...otherResellerAuth,expected:404});
          // Trips and stops: the operator scope, the path vehicle only, no trip categories; each view is audited.
          const priorReports=reportFixture;
          reportFixture=async()=>[];
          const now=Date.now();
          const window=`from=${new Date(now-3600000).toISOString()}&to=${new Date(now).toISOString()}&timezone=Asia%2FKarachi`;
          assert.deepEqual((await request(op("reseller","/history/trips?"+window),resellerAuth)).rows,[]);
          assert.ok(Array.isArray((await request(op("platform","/history/stops?"+window),platformAuth)).rows));
          await request(op("platform","/history/mileage?"+window),{...platformAuth,expected:400});
          await request(op("platform","/history/trips?"+window+"&category=business"),{...platformAuth,expected:400});
          await request(op("platform","/history/trips?"+window+"&tenantId="+otherBusiness.id),{...platformAuth,expected:400});
          await request(op("reseller","/history/trips?"+window),{...otherResellerAuth,expected:404});
          await request(op("platform","/history/trips/"+"a".repeat(64)+"?"+window),{...platformAuth,expected:404});
          await request(op("platform","/history/trips/not-a-trip?"+window),{...platformAuth,expected:404});
          assert.equal(await opAudit("reseller","vehicle.history_viewed"),1);
          assert.equal(await opAudit("platform","vehicle.history_viewed"),1);
          reportFixture=priorReports;
          // Platform write actions (WC-D05) use the customer's rules and are recorded in the Platform audit log.
          const originalMake=(await request(op("platform"),platformAuth)).make;
          const renamed=await request(op("platform"),{...platformAuth,method:"PATCH",body:{make:"Platform make"}});
          assert.equal(renamed.make,"Platform make");
          await request(op("platform"),{...platformAuth,method:"PATCH",body:{imageUrl:"https://example.test/x.png"},expected:400});
          assert.equal(await opAudit("platform","vehicle.updated"),1);
          const gpsView=await request(op("platform","/gps-device"),platformAuth);
          assert.ok("installed" in gpsView && Array.isArray(gpsView.available));
          await request(op("platform","/gps-device"),{...platformAuth,method:"PUT",body:{traccarDeviceId:"abc"},expected:400});
          await request("/platform/vehicles",{...platformAuth,body:{tenantId:"999999999",name:"Nowhere"},expected:404});
          // The activity trail: Platform sees every source; a reseller never sees Platform entries.
          const platformTrail=await request(op("platform","/audit"),platformAuth);
          assert.ok(platformTrail.items.some(row=>row.source==="platform"&&row.action==="vehicle.updated"));
          assert.ok(platformTrail.items.some(row=>row.source==="reseller"&&row.action==="vehicle.image_replaced"));
          const resellerTrail=await request(op("reseller","/audit"),resellerAuth);
          assert.equal(resellerTrail.items.some(row=>row.source==="platform"),false);
          assert.ok(resellerTrail.items.some(row=>row.action==="vehicle.image_replaced"));
          await request(op("reseller","/audit"),{...otherResellerAuth,expected:404});
          await request(op("platform"),{...platformAuth,method:"PATCH",body:{make:originalMake}});
        }

        // ---- GPS-TRACE-01: bounded, audited diagnostic captures with the mock provider (synthetic data only).
        const diag=op("reseller","/diagnostics");
        const identifier=(await db(`SELECT d.unique_identifier FROM vehicles v JOIN gps_devices d
          ON d.traccar_device_id=v.traccar_device_id AND d.tenant_id=v.tenant_id WHERE v.id=$1`,[customerVehicle.id])).unique_identifier;
        const overviewBefore=await request(diag,resellerAuth);
        assert.deepEqual([overviewBefore.provider.name,overviewBefore.provider.simulated,overviewBefore.limits.maxDurationMinutes],["mock",true,30]);
        assert.equal(overviewBefore.device.identifier,`••••${identifier.slice(-4)}`);
        assert.ok(overviewBefore.dependencies.length>=3);
        // WC-04 / WC-D03: retained communication history without a capture, since the current installation only.
        assert.deepEqual([overviewBefore.retention.rawPacketHours,overviewBefore.retention.eventDays,overviewBefore.retention.captureDays,
          overviewBefore.retention.enforcement,overviewBefore.retention.rawLogging,overviewBefore.history.supported],[72,30,7,"disabled","disabled",true]);
        const installedAt=Date.parse((await db("SELECT gps_installed_at FROM vehicles WHERE id=$1",[customerVehicle.id])).gps_installed_at);
        const historyAudits=async action=>(await db("SELECT count(*)::integer AS n FROM reseller_audit WHERE action=$1 AND target_id=$2",[action,customerVehicle.id])).n;
        const monthAgo=new Date(Date.now()-29*86400000).toISOString();
        const historyView=await request(diag+"/history?from="+encodeURIComponent(monthAgo),resellerAuth);
        assert.equal(historyView.simulated,true);
        assert.equal(historyView.availability.installed,true);
        assert.ok(Date.parse(historyView.availability.events.retainedFrom)>=installedAt && Date.parse(historyView.availability.rawPackets.retainedFrom)>=installedAt);
        assert.ok(historyView.records.every(row=>Date.parse(row.occurredAt)>=installedAt),"nothing from before this installation");
        assert.equal(JSON.stringify(historyView).includes(identifier),false,"identifiers never appear in history");
        assert.equal(await historyAudits("vehicle.diagnostics_history_viewed"),1);
        if(historyView.nextBefore){await request(diag+"/history?from="+encodeURIComponent(monthAgo)+"&before="+encodeURIComponent(historyView.nextBefore),resellerAuth);}
        assert.equal(await historyAudits("vehicle.diagnostics_history_viewed"),1,"paging is not audited again");
        for(const bad of ["kind=raw","direction=none","limit=500","from=yesterday","tenantId="+otherBusiness.id,"from="+encodeURIComponent(new Date(Date.now()-60*86400000).toISOString())]){
          await request(diag+"/history?"+bad,{...resellerAuth,expected:400});
        }
        await request(diag+"/history",{...otherResellerAuth,expected:404});
        await request(diag+"/history",{...tenantAuth,expected:401});
        const historyCsv=String(await request(diag+"/history/export?format=csv",resellerAuth));
        assert.match(historyCsv,/^# Synthetic diagnostic history/);
        assert.equal(historyCsv.includes(identifier),false);
        await request(diag+"/history/export?format=xml",{...resellerAuth,expected:400});
        assert.equal(await historyAudits("vehicle.diagnostics_history_exported"),1);
        assert.ok((await request(op("platform","/diagnostics/history?kind=connection"),platformAuth)).records.every(row=>row.kind==="connection"));
        await request(diag,{...otherResellerAuth,expected:404});
        await request(diag,{...tenantAuth,expected:401});
        const capturePath=diag+"/captures";
        for (const body of [{durationMinutes:0,maxRecords:10,reason:"Valid reason"},{durationMinutes:31,maxRecords:10,reason:"Valid reason"},
          {durationMinutes:1,maxRecords:9,reason:"Valid reason"},{durationMinutes:1,maxRecords:10,reason:"bad"},
          {durationMinutes:1,maxRecords:10,reason:"Valid reason",raw:true},{durationMinutes:"1",maxRecords:10,reason:"Valid reason"}]) {
          await request(capturePath,{...resellerAuth,body,expected:400});
        }
        const capture=await request(capturePath,{...resellerAuth,body:{durationMinutes:1,maxRecords:10,reason:"Intermittent fixes reported"},expected:201});
        assert.deepEqual([capture.status,capture.simulated,capture.maxRecords,capture.startedBy.endsWith("(Service provider)")],["active",true,10,true]);
        await request(op("platform","/diagnostics/captures"),{...platformAuth,body:{durationMinutes:5,maxRecords:50,reason:"Second capture"},expected:409});
        await request(`${capturePath}/${capture.id}/records`,{...otherResellerAuth,expected:404});
        // Time passes: backdate the capture so the record limit is reached.
        await db("UPDATE gps_diagnostic_captures SET started_at=started_at-interval '50 seconds',ends_at=ends_at-interval '50 seconds' WHERE id=$1",[capture.id]);
        const trace=await request(`${capturePath}/${capture.id}/records`,resellerAuth);
        assert.deepEqual([trace.capture.status,trace.capture.recordCount,trace.records.length],["completed",10,10]);
        assert.deepEqual(trace.records.map(row=>row.seq),[1,2,3,4,5,6,7,8,9,10]);
        assert.ok(["connection","packet"].every(kind=>trace.records.some(row=>row.kind===kind)));
        assert.ok(["inbound","outbound"].every(direction=>trace.records.some(row=>row.direction===direction)));
        assert.equal(JSON.stringify(trace).includes(identifier),false,"device identifier never appears in a trace");
        const login=trace.records.find(row=>row.decoded?.type==="login");
        assert.match(login.payloadHex,/^78 78 0D 01 XX XX XX XX XX XX XX XX /);
        assert.equal(login.decoded.identifier,"masked");
        const location=trace.records.find(row=>row.decoded?.type==="location"&&row.kind==="packet");
        assert.equal(location.decoded.synthetic,true);
        const bytes=location.payloadHex.split(" ").map(hex=>parseInt(hex,16));
        const {crcItu}=require("../src/services/gps-diagnostics-mock");
        assert.equal(crcItu(bytes.slice(2,-4)),bytes.at(-4)*256+bytes.at(-3),"synthetic location packet carries a valid CRC-ITU");
        assert.deepEqual((await request(`${capturePath}/${capture.id}/records?after=7`,resellerAuth)).records.map(row=>row.seq),[8,9,10]);
        await request(`${capturePath}/${capture.id}/records?after=-1`,{...resellerAuth,expected:400});
        await request(`${capturePath}/${capture.id}/stop`,{...resellerAuth,method:"POST",body:{},expected:409});
        const exported=await request(`${capturePath}/${capture.id}/export?format=json`,resellerAuth);
        assert.deepEqual([exported.records.length,exported.notice.startsWith("Synthetic")],[10,true]);
        const csv=String(await request(`${capturePath}/${capture.id}/export?format=csv`,resellerAuth));
        assert.match(csv,/^# Synthetic diagnostic data/);
        assert.equal(csv.split("\r\n").length,12);
        assert.equal(csv.includes(identifier),false);
        await request(`${capturePath}/${capture.id}/export?format=xml`,{...resellerAuth,expected:400});
        // A second capture by the Platform, stopped early.
        const platformCapture=await request(op("platform","/diagnostics/captures"),{...platformAuth,body:{durationMinutes:5,maxRecords:50,reason:"Platform check"},expected:201});
        const stopped=await request(op("platform",`/diagnostics/captures/${platformCapture.id}/stop`),{...platformAuth,method:"POST",body:{}});
        assert.equal(stopped.status,"stopped");
        assert.deepEqual((await request(diag,resellerAuth)).captures.map(row=>[row.id,row.status]),[[platformCapture.id,"stopped"],[capture.id,"completed"]]);
        // Every action is attributed; the audit trail is append-only.
        const trail=(await pool.query(`SELECT action,actor_platform IS NOT NULL AS platform,actor_reseller IS NOT NULL AS reseller
          FROM gps_diagnostic_audit WHERE capture_id=ANY($1::bigint[]) ORDER BY id`,[[capture.id,platformCapture.id]])).rows;
        assert.deepEqual(trail.map(row=>[row.action,row.platform,row.reseller]),[["capture_started",false,true],["capture_viewed",false,true],
          ["capture_exported",false,true],["capture_exported",false,true],["capture_started",true,false],["capture_stopped",true,false]]);
        await assert.rejects(pool.query("UPDATE gps_diagnostic_audit SET action='capture_viewed' WHERE capture_id=$1",[capture.id]),{code:"55000"});
        await assert.rejects(pool.query("DELETE FROM gps_diagnostic_audit WHERE capture_id=$1",[capture.id]),{code:"55000"});
        // Retention: captures and records older than seven days are purged; the audit rows remain, detached.
        await db("UPDATE gps_diagnostic_captures SET started_at=started_at-interval '8 days',ends_at=ends_at-interval '8 days',finished_at=finished_at-interval '8 days' WHERE id=$1",[capture.id]);
        assert.deepEqual((await request(diag,resellerAuth)).captures.map(row=>row.id),[platformCapture.id]);
        assert.equal((await db("SELECT count(*)::integer AS count FROM gps_diagnostic_records WHERE capture_id=$1",[capture.id])).count,0);
        assert.equal((await db("SELECT count(*)::integer AS count FROM gps_diagnostic_audit WHERE capture_id IS NULL AND details->>'reason'='Intermittent fixes reported'")).count,1);
        // Unknown identifiers are Platform-only and masked.
        const unknown=await request("/platform/diagnostics/unknown-devices",platformAuth);
        assert.ok(unknown.devices.length>0 && unknown.devices.every(row=>row.identifier.startsWith("••••")));
        await request("/platform/diagnostics/unknown-devices",{...resellerAuth,expected:401});
        // No installed tracker, no capture.
        const bareVehicle=await db("INSERT INTO vehicles(tenant_id,name) VALUES($1,'Diagnostics bare') RETURNING id",[business.id]);
        await request(`/platform/vehicles/${bareVehicle.id}/diagnostics/captures`,{...platformAuth,body:{durationMinutes:1,maxRecords:10,reason:"No tracker"},expected:409});
        assert.equal((await request(`/platform/vehicles/${bareVehicle.id}/diagnostics`,platformAuth)).device,null);
        await db("UPDATE vehicles SET archived_at=now() WHERE id=$1",[bareVehicle.id]);

        // ---- IMG-CATALOG-01 / Decision 8: Platform-only provenance records, PKR 0 budget, audited changes.
        const catalog=await request("/platform/image-catalog",platformAuth);
        assert.equal(catalog.budgetPkr,0);
        const seeded=catalog.data.filter(row=>row.kind==="category_illustration");
        // C8 (migration 038): one original illustration for each of the 20 categories.
        assert.equal(seeded.length,20);
        assert.deepEqual(seeded.map(row=>row.category).sort(),[...require("../src/services/vehicle-categories").CATEGORIES].sort());
        assert.ok(seeded.every(row=>row.sourceType==="original_sna"&&row.costPkr===0&&row.active&&row.assetReference.startsWith("frontend/src/components/vehicle-icon-catalog.js#")));
        await request("/platform/image-catalog",{...resellerAuth,expected:401});
        await request("/platform/image-catalog",{expected:401});
        const entry={kind:"original_illustration",category:"pickup",make:"Toyota",model:"Hilux",title:"Pickup side view",sourceType:"original_sna",
          author:"SNA Technologies",licence:"SNA Technologies original work",acquiredOn:"2026-12-20"};
        for(const body of [{...entry,costPkr:1500},{...entry,category:"spaceship"},{...entry,title:""},{...entry,extra:true},
          {...entry,sourceType:"licensed",licence:"CC BY 4.0"},{...entry,kind:"category_illustration"},{...entry,licenceUrl:"http://example.com/licence"},
          {...entry,acquiredOn:"20-12-2026"},{...entry,kind:"licensed_photo"}])
          await request("/platform/image-catalog",{...platformAuth,body,expected:400});
        await request("/platform/image-catalog",{...resellerAuth,body:entry,expected:401});
        const created=await request("/platform/image-catalog",{...platformAuth,body:{...entry,costPkr:0},expected:201});
        assert.equal(created.make,"Toyota"); assert.equal(created.acquiredOn,"2026-12-20");
        const licensed=await request("/platform/image-catalog",{...platformAuth,expected:201,body:{...entry,kind:"licensed_photo",sourceType:"licensed",
          author:"Example photographer",licence:"CC BY 4.0",licenceUrl:"https://creativecommons.org/licenses/by/4.0/",sourceReference:"Synthetic test reference"}});
        // A second active illustration for a category is refused; a deactivated one can be replaced.
        await request("/platform/image-catalog",{...platformAuth,expected:409,body:{kind:"category_illustration",category:"car",title:"Another car",
          sourceType:"original_sna",author:"SNA Technologies",licence:"SNA Technologies original work",acquiredOn:"2026-12-20"}});
        const car=seeded.find(row=>row.category==="car");
        await request(`/platform/image-catalog/${car.id}`,{...platformAuth,method:"PATCH",body:{active:false}});
        await request(`/platform/image-catalog/${car.id}`,{...platformAuth,method:"PATCH",body:{active:true}});
        await request(`/platform/image-catalog/${created.id}`,{...platformAuth,method:"PATCH",body:{costPkr:500},expected:400});
        await request(`/platform/image-catalog/${created.id}`,{...platformAuth,method:"PATCH",body:{kind:"category_illustration"},expected:400});
        await request(`/platform/image-catalog/${licensed.id}`,{...platformAuth,method:"PATCH",body:{sourceType:"original_sna"},expected:400});
        await request("/platform/image-catalog/999999999",{...platformAuth,method:"PATCH",body:{active:false},expected:404});
        await request("/platform/image-catalog/abc",{...platformAuth,method:"PATCH",body:{active:false},expected:400});
        assert.equal((await request(`/platform/image-catalog/${created.id}`,{...platformAuth,method:"PATCH",body:{title:"Pickup three-quarter view"}})).title,"Pickup three-quarter view");
        await assert.rejects(pool.query("UPDATE vehicle_image_catalog SET cost_pkr=10 WHERE id=$1",[created.id]),{code:"23514"});
        const catalogAudit=(await pool.query("SELECT entry_id::text AS entry,action,platform_admin_id::text AS admin,before->>'title' AS before,after->>'title' AS after FROM vehicle_image_catalog_audit ORDER BY id")).rows;
        assert.deepEqual(catalogAudit.map(row=>[row.entry,row.action]),[[created.id,"created"],[licensed.id,"created"],[car.id,"deactivated"],[car.id,"reactivated"],[created.id,"updated"]]);
        const catalogAdmin=await db("SELECT id::text AS id FROM platform_admins WHERE email=$1",[platformEmail]);
        assert.ok(catalogAudit.every(row=>row.admin===catalogAdmin.id));
        assert.deepEqual([catalogAudit[4].before,catalogAudit[4].after],["Pickup side view","Pickup three-quarter view"]);
        await assert.rejects(pool.query("DELETE FROM vehicle_image_catalog_audit"),{code:"55000"});
        assert.equal((await request("/platform/image-catalog?kind=licensed_photo",platformAuth)).data.length,1);

        // ---- Decision 6 (MIG-01/02/04): vehicle import with preview, idempotent all-or-nothing execution and status.
        const importTracker=String(771000+Number(business.id));
        const importDevice=await db(`INSERT INTO gps_devices(tenant_id,reseller_id,unique_identifier,traccar_device_id,status,lifecycle_status,provisioning_status,provider_verified_at)
          VALUES ($1,$2,$3,$4,'assigned','reserved','provisioned',now()) RETURNING id`,[business.id,a.id,"IMPORT-"+nonce,importTracker]);
        assert.equal((await request("/platform/imports/vehicles/template",platformAuth)).toString(),"name,registration_number,make,model,gps_identifier\r\n");
        const importCsv=["name,registration_number,make,model,gps_identifier",`"Import, van 1",IMP-${nonce}-1,Suzuki,Every,import-${nonce}`,
          `Import truck 2,IMP-${nonce}-2,Hino,"300 ""Dutro""",`,"",`Import car 3,,Toyota,Corolla,`].join("\r\n");
        const preview=await request("/platform/imports/vehicles/preview",{...platformAuth,body:{tenantId:business.id,csv:importCsv}});
        assert.equal(preview.canImport,true);
        assert.deepEqual(preview.summary,{total:3,ready:3,errors:0,trackers:1});
        assert.deepEqual(preview.rows.map(row=>[row.rowNumber,row.name,row.model]),[[2,"Import, van 1","Every"],[3,"Import truck 2","300 \"Dutro\""],[5,"Import car 3","Corolla"]]);
        const vehiclesBefore=(await db("SELECT count(*)::integer AS count FROM vehicles WHERE tenant_id=$1",[business.id])).count;
        // Validation: duplicates in the file, an existing registration, foreign or unknown trackers, bad columns.
        const existingRegistration=(await db("INSERT INTO vehicles(tenant_id,name,registration_number) VALUES($1,'Existing import',$2) RETURNING registration_number",[business.id,`EXIST-${nonce}`])).registration_number;
        const foreignDevice=await db(`INSERT INTO gps_devices(tenant_id,unique_identifier,traccar_device_id,status,lifecycle_status,provisioning_status,provider_verified_at)
          VALUES ($1,$2,$3,'assigned','reserved','provisioned',now()) RETURNING unique_identifier`,[direct.id,"FOREIGN-"+nonce,String(772000+Number(business.id))]);
        const bad=await request("/platform/imports/vehicles/preview",{...platformAuth,body:{tenantId:business.id,csv:["name,registration_number,gps_identifier",
          `A,DUP-${nonce},`,`B,dup-${nonce},`,`C,${existingRegistration.toLowerCase()},`,`D,,${foreignDevice.unique_identifier}`,`E,,missing-${nonce}`,`,,`,"F,x,y,z"].join("\n")}});
        assert.equal(bad.canImport,false);
        assert.deepEqual(bad.rows.map(row=>[row.rowNumber,row.errors.length>0]),[[2,false],[3,true],[4,true],[5,true],[6,true],[8,true]]);
        assert.match(bad.rows[1].errors[0],/repeats row 2/); assert.match(bad.rows[2].errors[0],/already has this registration/);
        assert.equal(bad.rows[3].errors[0],bad.rows[4].errors[0]);
        for(const body of [{tenantId:business.id,csv:"vin,name\nx,y"},{tenantId:business.id,csv:"name\n"},{tenantId:business.id,csv:"name\n\"open"},
          {tenantId:"abc",csv:importCsv},{tenantId:business.id},{tenantId:business.id,csv:importCsv,extra:1}])
          await request("/platform/imports/vehicles/preview",{...platformAuth,body,expected:400});
        await request("/platform/imports/vehicles/preview",{...platformAuth,body:{tenantId:business.id,csv:"name\n"+"x\n".repeat(501)},expected:413});
        await request("/platform/imports/vehicles/preview",{...platformAuth,body:{tenantId:"999999999",csv:importCsv},expected:404});
        // Scope: customers have no import route; another reseller's customer looks missing.
        await request("/platform/imports/vehicles/preview",{...resellerAuth,body:{tenantId:business.id,csv:importCsv},expected:401});
        await request("/reseller/imports/vehicles/preview",{...otherResellerAuth,body:{tenantId:business.id,csv:importCsv},expected:404});
        await request("/reseller/imports/vehicles/preview",{token:"",body:{tenantId:business.id,csv:importCsv},expected:401});
        // A failing row aborts the whole import: nothing is written.
        const failing=await request("/platform/imports/vehicles",{...platformAuth,expected:422,body:{tenantId:business.id,idempotencyKey:"fail-key-"+nonce.slice(0,12).padEnd(12,"x"),
          csv:importCsv+`\r\nBad,${existingRegistration},,,`}});
        assert.equal(failing.preview.summary.errors,1);
        assert.equal((await db("SELECT count(*)::integer AS count FROM vehicles WHERE tenant_id=$1",[business.id])).count,vehiclesBefore+1);
        // Execution: all rows in one transaction; the tracker installs through the shared path with its history.
        const importKey="import-key-"+randomUUID().replaceAll("-","");
        await request("/platform/imports/vehicles",{...platformAuth,expected:409,body:{tenantId:business.id,csv:importCsv,idempotencyKey:importKey,fingerprint:"0".repeat(64)}});
        const done=await request("/platform/imports/vehicles",{...platformAuth,expected:201,body:{tenantId:business.id,csv:importCsv,idempotencyKey:importKey,fingerprint:preview.fingerprint}});
        assert.deepEqual([done.replayed,done.summary],[false,{total:3,created:3,trackersInstalled:1}]);
        const installed=await db("SELECT v.traccar_device_id::text AS device,v.gps_installed_at IS NOT NULL AS installed,d.lifecycle_status FROM vehicles v JOIN gps_devices d ON d.traccar_device_id=v.traccar_device_id WHERE v.id=$1",[done.rows[0].vehicleId]);
        assert.deepEqual(installed,{device:importTracker,installed:true,lifecycle_status:"installed"});
        assert.equal((await db("SELECT count(*)::integer AS count FROM gps_device_events WHERE device_id=$1 AND action='installed' AND platform_admin_id IS NOT NULL",[importDevice.id])).count,1);
        // Replays return the original report; the same key with other content is refused.
        const replay=await request("/platform/imports/vehicles",{...platformAuth,expected:200,body:{tenantId:business.id,csv:importCsv,idempotencyKey:importKey}});
        assert.deepEqual([replay.replayed,replay.id,replay.rows.map(row=>row.vehicleId)],[true,done.id,done.rows.map(row=>row.vehicleId)]);
        await request("/platform/imports/vehicles",{...platformAuth,expected:409,body:{tenantId:business.id,csv:importCsv+"\r\nExtra,,,,",idempotencyKey:importKey}});
        assert.equal((await db("SELECT count(*)::integer AS count FROM vehicles WHERE tenant_id=$1",[business.id])).count,vehiclesBefore+4);
        // Importing the same file again under a new key is a conflict, not a duplicate.
        const again=await request("/platform/imports/vehicles/preview",{...platformAuth,body:{tenantId:business.id,csv:importCsv}});
        assert.equal(again.summary.errors,2);
        // MIG-04 status: the provider is unreachable in tests, so the tracker's connection is unknown, never assumed.
        const positionsBefore=positionFixture;
        positionFixture=async()=>{throw new Error("provider offline");};
        const state=await request(`/platform/imports/vehicles/${done.id}`,platformAuth);
        assert.deepEqual(state.rows.map(row=>row.state),["connection_unknown","imported","imported"]);
        assert.equal(state.provider,"unavailable");
        positionFixture=async()=>[];
        assert.deepEqual((await request(`/platform/imports/vehicles/${done.id}`,platformAuth)).rows.map(row=>row.state),["awaiting_connection","imported","imported"]);
        positionFixture=positionsBefore;
        assert.equal((await request(`/reseller/imports/vehicles/${done.id}`,resellerAuth)).id,done.id);
        await request(`/reseller/imports/vehicles/${done.id}`,{...otherResellerAuth,expected:404});
        assert.deepEqual((await request(`/platform/imports/vehicles?tenantId=${business.id}`,platformAuth)).imports.map(row=>[row.id,row.importedBy]),[[done.id,"platform"]]);
        await assert.rejects(pool.query("DELETE FROM import_batch_rows WHERE batch_id=$1",[done.id]),{code:"55000"});
        // A reseller imports for its own customer under its own identity, audited.
        const resellerCsv=`name,registration_number\nReseller import,RIMP-${nonce}`;
        const resellerImport=await request("/reseller/imports/vehicles",{...resellerAuth,expected:201,body:{tenantId:business.id,csv:resellerCsv,idempotencyKey:"reseller-key-"+nonce.slice(0,10).padEnd(10,"x")}});
        const resellerBatch=await db("SELECT platform_admin_id,reseller_admin_id IS NOT NULL AS reseller FROM import_batches WHERE id=$1",[resellerImport.id]);
        assert.deepEqual(resellerBatch,{platform_admin_id:null,reseller:true});
        assert.equal((await db("SELECT count(*)::integer AS count FROM reseller_audit WHERE action='vehicles.imported' AND target_id=$1",[resellerImport.id])).count,1);
        await request("/reseller/imports/vehicles",{...otherResellerAuth,expected:404,body:{tenantId:business.id,csv:resellerCsv,idempotencyKey:"other-key-"+nonce.slice(0,10).padEnd(10,"x")}});
        await require("../src/services/gps-inventory.service").archiveVehicle(String(business.id),done.rows[0].vehicleId,{adminId:catalogAdmin.id});
        await db("UPDATE vehicles SET archived_at=now() WHERE id = ANY($1::bigint[]) AND archived_at IS NULL",[[...done.rows.map(row=>row.vehicleId),resellerImport.rows[0].vehicleId]]);
        assert.equal((await db("SELECT lifecycle_status FROM gps_devices WHERE id=$1",[importDevice.id])).lifecycle_status,"reserved");
        await db("UPDATE vehicles SET archived_at=now() WHERE tenant_id=$1 AND registration_number=$2",[business.id,existingRegistration]);

        // ---- VEH-ON-BEHALF-01 remainder: drivers, groups, fleet details and archival for a reseller's Business customer.
        const fleetBase=`/reseller/customers/${business.id}/fleet`;
        const auditCount=async action=>(await db("SELECT count(*)::integer AS count FROM reseller_audit WHERE action=$1 AND lifecycle_details->>'tenantId'=$2",[action,String(business.id)])).count;
        const onBehalfGroup=await request(fleetBase+"/groups",{...resellerAuth,body:{name:"Reseller group"},expected:201});
        const onBehalfDriver=await request(fleetBase+"/drivers",{...resellerAuth,body:{fullName:"Reseller driver",phone:"0300-0000000"},expected:201});
        assert.equal((await request(fleetBase+"/drivers/"+onBehalfDriver.id,{...resellerAuth,method:"PATCH",body:{fullName:"Reseller driver two"}})).fullName,"Reseller driver two");
        assert.equal((await request(fleetBase+"/groups/"+onBehalfGroup.id,{...resellerAuth,method:"PATCH",body:{name:"Reseller group two"}})).name,"Reseller group two");
        const fleetVehicle=await db("INSERT INTO vehicles(tenant_id,name) VALUES($1,'On behalf fleet vehicle') RETURNING id::text AS id",[business.id]);
        await request(`${fleetBase}/vehicles/${fleetVehicle.id}/details`,{...resellerAuth,method:"PATCH",body:{groupId:onBehalfGroup.id,fleetNumber:"F-7"},expected:204});
        await request(`${fleetBase}/vehicles/${fleetVehicle.id}/driver`,{...resellerAuth,method:"PUT",body:{driverId:onBehalfDriver.id},expected:204});
        // The customer sees the reseller's changes in its own fleet data.
        assert.ok((await request("/fleet/drivers",tenantAuth)).some(row=>row.id===onBehalfDriver.id&&row.fullName==="Reseller driver two"));
        assert.equal((await db("SELECT group_id::text AS g,fleet_number FROM vehicles WHERE id=$1",[fleetVehicle.id])).fleet_number,"F-7");
        assert.equal((await request(`${fleetBase}/drivers/${onBehalfDriver.id}/assignments`,resellerAuth)).assignments[0].vehicleId,fleetVehicle.id);
        // Scope: another reseller, a Personal customer, a missing customer, customers and Platform tokens.
        await request(fleetBase+"/drivers",{...otherResellerAuth,expected:404});
        await request(`${fleetBase}/drivers`,{...otherResellerAuth,body:{fullName:"Intruder"},expected:404});
        await request(`/reseller/customers/${pa.id}/fleet/drivers`,{...resellerAuth,expected:404});
        await request("/reseller/customers/999999999/fleet/groups",{...resellerAuth,expected:404});
        await request("/reseller/customers/abc/fleet/groups",{...resellerAuth,expected:400});
        await request(fleetBase+"/drivers",{...tenantAuth,expected:401});
        await request(fleetBase+"/drivers",{...platformAuth,expected:401});
        await request(fleetBase+"/drivers",{...resellerAuth,body:{fullName:"x",password:"never"},expected:400});
        // A driver of another customer cannot be assigned through this customer's scope.
        const foreignDriver=await db("INSERT INTO drivers(tenant_id,full_name) VALUES($1,'Foreign driver') RETURNING id::text AS id",[direct.id]);
        await request(`${fleetBase}/vehicles/${fleetVehicle.id}/driver`,{...resellerAuth,method:"PUT",body:{driverId:foreignDriver.id},expected:404});
        await request(`${fleetBase}/drivers/${onBehalfDriver.id}/deactivate`,{...resellerAuth,method:"PATCH"});
        await request(`${fleetBase}/vehicles/${fleetVehicle.id}/driver`,{...resellerAuth,method:"PUT",body:{driverId:onBehalfDriver.id},expected:409});
        await request(`${fleetBase}/drivers/${onBehalfDriver.id}/reactivate`,{...otherResellerAuth,method:"PATCH",expected:404});
        assert.equal((await request(`${fleetBase}/drivers/${onBehalfDriver.id}/reactivate`,{...resellerAuth,method:"PATCH"})).isActive,true);
        await request(`${fleetBase}/groups/${onBehalfGroup.id}`,{...resellerAuth,method:"DELETE",expected:204});
        for(const [action,count] of [["group.created",1],["group.renamed",1],["group.deleted",1],["driver.created",1],["driver.updated",1],
          ["driver.deactivated",1],["driver.reactivated",1],["vehicle.fleet_details_updated",1],["vehicle.driver_assigned",1]]) assert.equal(await auditCount(action),count,action);
        assert.ok((await db("SELECT bool_and(reseller_admin_id IS NOT NULL) AS ok FROM reseller_audit WHERE action LIKE 'driver.%' OR action LIKE 'group.%'")).ok);
        // Archival on behalf: another reseller cannot; the owning reseller archives once, with audit; repeated archival is 404.
        // A second administrator of the same reseller acts here, so the first administrator's write limit is not consumed.
        const archiverEmail=`archiver-${nonce}@example.test`;
        await db("INSERT INTO reseller_admins(reseller_id,full_name,email,password_hash) VALUES($1,'Archive Fixture',$2,$3)",[a.id,archiverEmail,hash]);
        const archiverAuth={token:(await request("/reseller/auth/login",{body:{slug:a.slug,email:archiverEmail,password}})).accessToken};
        await request(`/reseller/vehicles/${fleetVehicle.id}`,{...otherResellerAuth,method:"DELETE",expected:404});
        await request(`/reseller/vehicles/${fleetVehicle.id}`,{...archiverAuth,method:"DELETE",expected:204});
        assert.ok((await db("SELECT archived_at FROM vehicles WHERE id=$1",[fleetVehicle.id])).archived_at);
        assert.equal(await auditCount("vehicle.archived"),1);
        await request(`/reseller/vehicles/${fleetVehicle.id}`,{...archiverAuth,method:"DELETE",expected:404});
        assert.equal(await auditCount("vehicle.archived"),1);

        // ---- Decision 9 completion: operator commands need customer consent; recovery and simulated notifications.
        const previous=process.env.VEHICLE_COMMANDS_MODE;
        process.env.VEHICLE_COMMANDS_MODE="simulated";
        try {
          await db("UPDATE vehicle_commands SET requested_at=now()-interval '5 minutes' WHERE tenant_id=$1 AND status='acknowledged' RETURNING id",[business.id]);
          const opReauth=async(kind,auth)=>(await request(`/${kind}/vehicles/reauthenticate`,{...auth,body:{password}})).proof;
          await request("/reseller/vehicles/reauthenticate",{...resellerAuth,body:{password:"wrong-password"},expected:401});
          const resellerProof=await opReauth("reseller",resellerAuth),platformProof=await opReauth("platform",platformAuth);
          const opSend=(kind,auth,proof,{key=randomUUID(),expected=201,command="mobilize"}={})=>request(op(kind,"/commands"),{...auth,
            body:{command,confirmed:true},expected,headers:{"Idempotency-Key":key,"X-Reauthentication":proof}});
          // Proofs are bound to the person and actor kind.
          await opSend("reseller",resellerAuth,platformProof,{expected:401});
          await opSend("platform",platformAuth,resellerProof,{expected:401});
          await send("mobilize",{proof:resellerProof,expected:401});
          assert.equal((await request(op("reseller","/commands"),resellerAuth)).permission.reason,"customer_consent_required");
          await opSend("reseller",resellerAuth,resellerProof,{expected:403});
          await request("/vehicle-security/provider-consent",{...managerAuth,expected:403});
          await request("/vehicle-security/provider-consent",{...managerAuth,method:"PUT",body:{providerMaySendCommands:true},expected:403});
          await request("/vehicle-security/provider-consent",{...tenantAuth,method:"PUT",body:{providerMaySendCommands:"yes"},expected:400});
          assert.equal((await request("/vehicle-security/provider-consent",tenantAuth)).providerMaySendCommands,false);
          assert.equal((await request("/vehicle-security/provider-consent",{...tenantAuth,method:"PUT",body:{providerMaySendCommands:true}})).providerMaySendCommands,true);
          const opKey=randomUUID();
          const opCommand=await opSend("reseller",resellerAuth,resellerProof,{key:opKey});
          assert.deepEqual([opCommand.command.status,opCommand.command.requestedBy,opCommand.command.requestedByProvider,opCommand.command.physicalExecutionConfirmed],
            ["acknowledged","Fixture (Service provider)",true,false]);
          assert.equal((await opSend("reseller",resellerAuth,resellerProof,{key:opKey,expected:200})).replayed,true);
          await opSend("platform",platformAuth,platformProof,{key:opKey,expected:409});
          await opSend("reseller",otherResellerAuth,await opReauth("reseller",otherResellerAuth),{expected:404});
          assert.equal(await simulateDeviceResult(opCommand.command.id,"confirmed"),true);
          const platformCommand=await opSend("platform",platformAuth,platformProof);
          assert.equal(platformCommand.command.requestedBy,"Fixture (SNA Platform)");
          // Withdrawing consent takes effect immediately.
          await request("/vehicle-security/provider-consent",{...tenantAuth,method:"PUT",body:{providerMaySendCommands:false}});
          await opSend("platform",platformAuth,platformProof,{expected:403});
          // Recovery: an unknown outcome is resolved only with evidence, reauthentication and permission.
          await db("UPDATE vehicle_commands SET requested_at=now()-interval '5 minutes' WHERE id=$1 RETURNING id",[platformCommand.command.id]);
          const evidence="Engine started on site by the driver";
          const resolve=(commandId,body,{auth=tenantAuth,proof,expected=200,base=commandsPath}={})=>request(`${base}/${commandId}/resolution`,
            {...auth,body,expected,headers:proof?{"X-Reauthentication":proof}:{}});
          const tenantProof=await reauth();
          await resolve(platformCommand.command.id,{resolution:"verified_mobile",evidence:"short"},{proof:tenantProof,expected:400});
          await resolve(platformCommand.command.id,{resolution:"started",evidence},{proof:tenantProof,expected:400});
          assert.equal((await resolve(platformCommand.command.id,{resolution:"verified_mobile",evidence},{expected:401})).reauthenticationRequired,true);
          await resolve(platformCommand.command.id,{resolution:"verified_mobile",evidence},{auth:viewerAuth,proof:await reauth(viewerAuth),expected:403});
          await resolve(platformCommand.command.id,{resolution:"verified_mobile",evidence},{auth:resellerAuth,proof:resellerProof,base:op("reseller","/commands"),expected:403});
          await resolve(platformCommand.command.id,{resolution:"verified_mobile",evidence},{auth:personalAuth,proof:await reauth(personalAuth),expected:404});
          await resolve(opCommand.command.id,{resolution:"verified_mobile",evidence},{proof:tenantProof,expected:409});
          const resolved=(await resolve(platformCommand.command.id,{resolution:"verified_mobile",evidence},{proof:tenantProof})).command;
          assert.deepEqual([resolved.status,resolved.resolution.state,resolved.resolution.evidence,resolved.resolution.resolvedBy,resolved.resolvable,resolved.physicalExecutionConfirmed],
            ["unknown","verified_mobile",evidence,customerAdminName,false,false]);
          await resolve(platformCommand.command.id,{resolution:"verified_immobilized",evidence},{proof:tenantProof,expected:409});
          // Simulated notifications for the customer administrator; nothing is delivered externally.
          const inbox=(await request("/vehicle-security/notifications",tenantAuth)).items;
          assert.ok(inbox.some(item=>item.commandId===opCommand.command.id&&item.event==="requested"&&item.delivery==="simulated"));
          assert.ok(inbox.some(item=>item.commandId===opCommand.command.id&&item.event==="confirmed"));
          assert.ok(inbox.some(item=>item.commandId===platformCommand.command.id&&item.event==="manually_resolved"));
          assert.equal(inbox.some(item=>item.vehicleId!==String(customerVehicle.id)),false);
          await request("/vehicle-security/notifications",{...managerAuth,expected:403});
          await request("/vehicle-security/notifications",{...resellerAuth,expected:401});
          const outbox=await db(`SELECT count(*) FILTER (WHERE channel='email')::integer AS email,count(*) FILTER (WHERE delivery<>'simulated')::integer AS real
            FROM vehicle_command_notifications WHERE tenant_id=$1`,[business.id]);
          assert.ok(outbox.email>0);
          assert.equal(outbox.real,0);
          assert.ok((await db("SELECT count(*)::integer AS count FROM vehicle_command_events WHERE command_id=$1 AND actor_reseller IS NOT NULL",[opCommand.command.id])).count>=1);
          assert.equal((await db("SELECT count(*)::integer AS count FROM vehicle_command_events WHERE tenant_id=$1 AND event='consent_changed'",[business.id])).count,2);
        } finally {
          if(previous===undefined) delete process.env.VEHICLE_COMMANDS_MODE; else process.env.VEHICLE_COMMANDS_MODE=previous;
          deviceFixture=[];
        }
      } finally {
        positionFixture=async()=>[];
        await request(vehiclePath+"/gps-device",{...tenantAuth,method:"PUT",body:{traccarDeviceId:null,expectedDeviceId:deviceId},expected:204});
      }
    });
    await t.test("PO Decision 3: scoped SIM read/write for Business administrators and Resellers",async()=>{
      const admin0=await db("SELECT id FROM platform_admins WHERE email=$1",[platformEmail]);
      const simFor=async(tenantId,label,resellerId)=>{
        const device=await db(`INSERT INTO gps_devices(unique_identifier,tenant_id,reseller_id,status,lifecycle_status) VALUES($1,$2,$3,'assigned','reserved') RETURNING id`,
          [`sim-device-${label}-${nonce}`,tenantId,resellerId]);
        const sim=await db("INSERT INTO sim_cards(label,iccid,msisdn,lifecycle) VALUES($1,$2,'+923001234567','active') RETURNING id",
          [`SNA ${label}`,String(8992000000000000000n+BigInt(Math.floor(Math.random()*1e9)))]);
        await db(`INSERT INTO sim_device_assignments(sim_id,device_id,started_at,started_by,start_reason) VALUES($1,$2,now(),$3,'Fixture') RETURNING id`,
          [sim.id,device.id,admin0.id]);
        return {sim:String(sim.id),device:String(device.id)};
      };
      const own=await simFor(business.id,"own",a.id),other=await simFor(otherBusiness.id,"other",b.id);
      const before=await db("SELECT iccid,msisdn,lifecycle,operator_id,label FROM sim_cards WHERE id=$1",[own.sim]);
      const listed=(await request("/connectivity",tenantAuth)).find(row=>row.deviceId===own.device);
      assert.deepEqual([listed.simId,listed.customerLabel,listed.maskedSimReference.startsWith("••••")],[own.sim,null,true]);
      assert.equal(JSON.stringify(listed).includes(before.iccid),false);
      const edit=(id,body,auth,expected=200)=>request("/connectivity/sims/"+id,{...auth,method:"PATCH",body,expected});
      const updated=await edit(own.sim,{customerLabel:"Van 1 SIM",customerNotes:"Spare charger in glovebox"},tenantAuth);
      assert.deepEqual([updated.customerLabel,updated.customerNotes],["Van 1 SIM","Spare charger in glovebox"]);
      await edit(own.sim,{customerLabel:"Manager edit"},managerAuth,403);
      await edit(own.sim,{customerLabel:"Viewer edit"},viewerAuth,403);
      await edit(own.sim,{customerLabel:"Personal edit"},personalAuth,403);
      await edit(own.sim,{iccid:"8992000000000000001"},tenantAuth,400);
      await edit(own.sim,{lifecycle:"retired"},tenantAuth,400);
      await edit(other.sim,{customerLabel:"Cross tenant"},tenantAuth,404);
      // Managers keep read access and see the customer details.
      assert.equal((await request("/connectivity",managerAuth)).find(row=>row.deviceId===own.device).customerLabel,"Van 1 SIM");
      // Resellers: only assigned customers, under their own identity.
      const resellerA={token:(await request("/reseller/auth/login",{body:{slug:a.slug,email:admin,password}})).accessToken};
      const scoped=(await request("/reseller/sims?limit=100",resellerA)).data;
      assert.ok(scoped.some(row=>row.simId===own.sim&&row.customerName.startsWith("business-")));
      assert.equal(scoped.some(row=>row.simId===other.sim),false);
      assert.equal(JSON.stringify(scoped).includes(before.iccid),false);
      await request("/reseller/sims/"+other.sim,{...resellerA,expected:404});
      await request("/reseller/sims/"+other.sim,{...resellerA,method:"PATCH",body:{customerNotes:"x"},expected:404});
      await request("/reseller/sims/"+own.sim,{...resellerA,method:"PATCH",body:{msisdn:"+923000000000"},expected:400});
      assert.equal((await request("/reseller/sims/"+own.sim,{...resellerA,method:"PATCH",body:{customerNotes:"Checked by dealer"}})).customerNotes,"Checked by dealer");
      await request("/reseller/sims",{...tenantAuth,expected:401});
      // Telecom identifiers, lifecycle, operator and the platform label are untouched; every edit is attributed.
      assert.deepEqual(await db("SELECT iccid,msisdn,lifecycle,operator_id,label FROM sim_cards WHERE id=$1",[own.sim]),before);
      const audit=(await pool.query(`SELECT tenant_user_id IS NOT NULL AS tenant,reseller_admin_id IS NOT NULL AS reseller,platform_admin_id
        FROM sim_audit_events WHERE sim_id=$1 AND action='customer_details_updated' ORDER BY id`,[own.sim])).rows;
      assert.deepEqual(audit.map(row=>[row.tenant,row.reseller,row.platform_admin_id]),[[true,false,null],[false,true,null]]);
      await assert.rejects(pool.query(`INSERT INTO sim_audit_events(sim_id,tenant_user_id,action) SELECT $1,id,'lifecycle_changed' FROM users LIMIT 1`,[own.sim]),{code:"23514"});
      // UVW-14: the vehicle workspace resolves the installed tracker's SIM server-side, inside the caller's tenant.
      const traccarId=900000000+Math.floor(Math.random()*90000000);
      await db("UPDATE gps_devices SET traccar_device_id=$1 WHERE id=$2",[traccarId,own.device]);
      const simVehicle=await db("INSERT INTO vehicles(tenant_id,name,traccar_device_id,gps_installed_at) VALUES($1,'SIM workspace van',$2,now()) RETURNING id",[business.id,traccarId]);
      const bare=await db("INSERT INTO vehicles(tenant_id,name) VALUES($1,'SIM workspace bare') RETURNING id",[business.id]);
      const foreignSim=await db("INSERT INTO vehicles(tenant_id,name) VALUES($1,'SIM workspace foreign') RETURNING id",[otherBusiness.id]);
      try {
        const workspace=await request(`/connectivity/vehicles/${simVehicle.id}`,tenantAuth);
        assert.deepEqual([workspace.vehicleId,workspace.device.id,workspace.sim.simId,workspace.sim.customerLabel],[String(simVehicle.id),own.device,own.sim,"Van 1 SIM"]);
        assert.equal(JSON.stringify(workspace).includes(before.iccid),false);
        assert.equal(JSON.stringify(workspace).includes(before.msisdn),false);
        assert.equal((await request(`/connectivity/vehicles/${simVehicle.id}`,managerAuth)).sim.simId,own.sim);
        assert.deepEqual(await request(`/connectivity/vehicles/${bare.id}`,tenantAuth),{vehicleId:String(bare.id),device:null,sim:null});
        await request(`/connectivity/vehicles/${foreignSim.id}`,{...tenantAuth,expected:404});
        await request(`/connectivity/vehicles/${simVehicle.id}`,{...viewerAuth,expected:403});
        await request(`/connectivity/vehicles/${simVehicle.id}`,{...personalAuth,expected:403});
        await request("/connectivity/vehicles/abc",{...tenantAuth,expected:400});
        await db("UPDATE vehicles SET archived_at=now(),traccar_device_id=NULL,gps_installed_at=NULL WHERE id=$1",[simVehicle.id]);
        await request(`/connectivity/vehicles/${simVehicle.id}`,{...tenantAuth,expected:404});
      } finally {
        await db("UPDATE vehicles SET archived_at=COALESCE(archived_at,now()),traccar_device_id=NULL,gps_installed_at=NULL WHERE id=ANY($1::bigint[])",[[simVehicle.id,bare.id,foreignSim.id]]);
      }
    });
    const dealerSessions={};
    await t.test("PO Decision 2: Reseller administrators register GPS identities into their own stock only",async()=>{
      const queue=require("../src/services/gps-provisioning.service");
      const resellerA={token:(await request("/reseller/auth/login",{body:{slug:a.slug,email:admin,password}})).accessToken};
      const dealerB=`dealer-b-${nonce}@example.test`;
      await db("INSERT INTO reseller_admins(reseller_id,full_name,email,password_hash) VALUES($1,'Dealer B',$2,$3) RETURNING id",[b.id,dealerB,hash]);
      const resellerB={token:(await request("/reseller/auth/login",{body:{slug:b.slug,email:dealerB,password}})).accessToken};
      Object.assign(dealerSessions,{resellerA,resellerB});
      const created=[];
      const traccar={
        provisioningDevices:async()=>[...created,{id:78999,uniqueId:`dealer-existing-${nonce}`,attributes:{}}],
        createDevice:async details=>{const row={...details,id:79000+created.length};created.push(row);return row;},
      };
      const register=(body,auth=resellerA,expected=202)=>request("/reseller/inventory",{...auth,body,expected});
      // Tenant users of any role and Personal customers cannot use reseller registration.
      for(const tenant of [tenantAuth,managerAuth,viewerAuth,personalAuth])
        await register({name:"Not permitted",uniqueId:`dealer-denied-${nonce}`},tenant,401);
      await register({name:"Scoped",uniqueId:`dealer-scope-${nonce}`,tenantId:business.id},resellerA,400);
      await register({name:"Bad",uniqueId:"has spaces"},resellerA,400);
      const first=await register({name:"Dealer GPS",uniqueId:`dealer-gps-${nonce}`,manufacturer:"Teltonika",model:"FMB920"});
      assert.equal(first.provisioningStatus,"pending");
      dealerSessions.firstDevice=first.id;
      await register({name:"Duplicate",uniqueId:`DEALER-GPS-${nonce}`},resellerB,409);
      const stored=await db(`SELECT reseller_id,tenant_id,lifecycle_status,provisioning_status,customer_managed FROM gps_devices WHERE id=$1`,[first.id]);
      assert.deepEqual([String(stored.reseller_id),stored.tenant_id,stored.lifecycle_status,stored.provisioning_status,stored.customer_managed],
        [String(a.id),null,"available","pending",false]);
      const attempt=await db(`SELECT platform_admin_id,tenant_user_id,reseller_admin_id IS NOT NULL AS reseller,customer_nonce FROM gps_provisioning_attempts WHERE device_id=$1`,[first.id]);
      assert.deepEqual([attempt.platform_admin_id,attempt.tenant_user_id,attempt.reseller],[null,null,true]);
      assert.equal((await db(`SELECT count(*)::int AS n FROM reseller_audit WHERE reseller_id=$1 AND action='inventory.gps_registered' AND target_id=$2`,[a.id,first.id])).n,1);
      // Another reseller neither lists nor reads its history.
      assert.equal((await request("/reseller/inventory?q=dealer-gps",resellerB)).items.length,0);
      assert.deepEqual((await request(`/reseller/inventory/${first.id}/history`,resellerB)).items,[]);
      await queue.processNext(traccar);
      assert.equal(created.length,1);
      assert.equal(created[0].attributes.snaProvisioningReference,attempt.customer_nonce);
      const listed=(await request("/reseller/inventory?q=dealer-gps",resellerA)).items;
      assert.deepEqual(listed.map(row=>[row.id,row.provisioning_status,row.allocation_ready]),[[first.id,"provisioned",true]]);
      assert.deepEqual((await request(`/reseller/inventory/${first.id}/history`,resellerA)).items.map(row=>row.action).sort(),["linked","registered"]);
      // A provider device that already exists is never claimed by a reseller registration.
      const existing=await register({name:"Existing",uniqueId:`dealer-existing-${nonce}`});
      await queue.processNext(traccar);
      assert.equal((await db("SELECT provisioning_status,traccar_device_id FROM gps_devices WHERE id=$1",[existing.id])).provisioning_status,"conflict");
      assert.equal(created.length,1);
      // Authority is rechecked by the worker: a suspended reseller's pending registration fails closed.
      const pending=await register({name:"Suspended",uniqueId:`dealer-suspended-${nonce}`});
      await db("UPDATE resellers SET status='suspended' WHERE id=$1",[a.id]);
      try { await queue.processNext(traccar); } finally { await db("UPDATE resellers SET status='active' WHERE id=$1",[a.id]); }
      const outcome=await db(`SELECT d.provisioning_status,a.outcome_code FROM gps_devices d JOIN gps_provisioning_attempts a ON a.device_id=d.id WHERE d.id=$1`,[pending.id]);
      assert.deepEqual([outcome.provisioning_status,outcome.outcome_code],["conflict","ineligible"]);
      assert.equal(created.length,1);
      await assert.rejects(pool.query(`INSERT INTO gps_provisioning_attempts(device_id,reseller_admin_id,reseller_actor_version,mode,status)
        SELECT $1,id,0,'provision','pending' FROM reseller_admins LIMIT 1`,[first.id]),{code:"23514"},"a reseller attempt requires a provisioning reference");
    });
    await t.test("PO Decision 4: Reseller customer user administration without passwords or impersonation",async()=>{
      // Reuses the Decision 2 sessions: the reseller login limiter is shared across the whole suite.
      const {resellerA,resellerB}=dealerSessions;
      const users=`/reseller/customers/${business.id}/users`;
      const listed=(await request(users,resellerA)).items;
      assert.ok(listed.length>=1);
      assert.equal(JSON.stringify(listed).includes("password"),false);
      // Out-of-scope customers and tenant tokens are refused.
      await request(`/reseller/customers/${otherBusiness.id}/users`,{...resellerA,expected:404});
      await request(`/reseller/customers/${otherBusiness.id}/users`,{...resellerA,body:{fullName:"X",email:`x-${nonce}@example.test`,role:"viewer"},expected:404});
      await request(users,{...tenantAuth,expected:401});
      // A reseller cannot set or learn a password, and only Business customers have user administration.
      await request(users,{...resellerA,body:{fullName:"Dispatcher",email:`dispatch-${nonce}@example.test`,role:"manager",password:"chosen-by-reseller"},expected:400});
      await request(users,{...resellerA,body:{fullName:"Dispatcher",email:`dispatch-${nonce}@example.test`,role:"owner"},expected:400});
      await request(`/reseller/customers/${pa.id}/users`,{...resellerA,body:{fullName:"Family",email:`family-${nonce}@example.test`,role:"viewer"},expected:409});
      const invited=await request(users,{...resellerA,body:{fullName:"Dispatcher",email:`Dispatch-${nonce}@example.test`,role:"manager"},expected:201});
      assert.deepEqual([invited.user.role,invited.user.isActive,invited.user.invitationPending],["manager",false,true]);
      assert.match(invited.invitation.manualToken,/^[a-f0-9]{64}$/);
      // Activation before acceptance is refused; the invited person activates by choosing a password.
      await request(`${users}/${invited.user.id}`,{...resellerA,method:"PATCH",body:{isActive:true},expected:409});
      await request(`${users}/${invited.user.id}`,{...resellerA,method:"PATCH",body:{password:"x".repeat(12)},expected:400});
      await request("/auth/invitations/accept",{body:{token:invited.invitation.manualToken,password}});
      const dispatcher=await login({email:`dispatch-${nonce}@example.test`,tenantSlug:business.slug});
      assert.equal(dispatcher.user.role,"manager");
      // Role changes and deactivation take effect on the next request; the last administrator is protected.
      await request(`${users}/${invited.user.id}`,{...resellerA,method:"PATCH",body:{role:"viewer",fullName:"Night Dispatcher"}});
      assert.equal((await request("/users/me",{token:dispatcher.accessToken})).role,"viewer");
      await request(`${users}/${invited.user.id}`,{...resellerA,method:"PATCH",body:{isActive:false}});
      await request("/users/me",{token:dispatcher.accessToken,expected:403});
      const admins=(await request(users,resellerA)).items.filter(row=>row.role==="tenant_admin"&&row.isActive);
      if(admins.length===1)await request(`${users}/${admins[0].id}`,{...resellerA,method:"PATCH",body:{role:"viewer"},expected:409});
      // Deactivating a pending invitee revokes the open invitation.
      const pending=await request(users,{...resellerA,body:{fullName:"Pending",email:`pending-${nonce}@example.test`,role:"viewer"},expected:201});
      await request(`${users}/${pending.user.id}`,{...resellerA,method:"PATCH",body:{isActive:false}});
      await request("/auth/invitations/accept",{body:{token:pending.invitation.manualToken,password},expected:400});
      // Other resellers cannot touch these users; every change is attributed to the reseller administrator.
      await request(`${users}/${invited.user.id}`,{...resellerB,method:"PATCH",body:{isActive:true},expected:404});
      const trail=(await pool.query(`SELECT action,lifecycle_details FROM reseller_audit WHERE reseller_id=$1 AND action LIKE 'customer_user.%'
        AND target_id=$2 ORDER BY id`,[a.id,invited.user.id])).rows;
      assert.deepEqual(trail.map(row=>row.action),["customer_user.invited","customer_user.updated","customer_user.updated"]);
      assert.deepEqual([trail[1].lifecycle_details.before.role,trail[1].lifecycle_details.after.role],["manager","viewer"]);
      assert.equal(JSON.stringify(trail).includes(invited.invitation.manualToken),false);
    });
    await t.test("PO Decision 4: Reseller alerts and geofences for assigned customers under its own identity",async()=>{
      const {resellerA,resellerB}=dealerSessions;
      const alerts=`/reseller/customers/${business.id}/alerts`;
      const fence={name:"Dealer depot",description:"Set by the service provider",enabled:true,vehicles:[customerVehicle.id],
        geometry:{type:"circle",center:[24.86,67.01],radius:250}};
      const rule={name:"Dealer overspeed",type:"overspeed",severity:"warning",enabled:true,inApp:true,email:false,cooldown:600,threshold:90,vehicleId:customerVehicle.id};
      const settings=await request(alerts+"/settings",resellerA);
      assert.ok(settings.vehicles.some(row=>String(row.id)===String(customerVehicle.id)));
      // Out-of-scope customers, other resellers and tenant tokens are refused; customer vehicles are validated.
      await request(`/reseller/customers/${otherBusiness.id}/alerts/settings`,{...resellerA,expected:404});
      await request(alerts+"/settings",{...resellerB,expected:404});
      await request(alerts+"/settings",{...tenantAuth,expected:401});
      const foreign=await db("INSERT INTO vehicles(tenant_id,name) VALUES($1,'Foreign alert vehicle') RETURNING id",[otherBusiness.id]);
      await request(alerts+"/geofences",{...resellerA,body:{...fence,vehicles:[String(foreign.id)]},expected:400});
      await request(alerts+"/rules",{...resellerA,body:{...rule,vehicleId:String(foreign.id)},expected:400});
      const createdFence=await request(alerts+"/geofences",{...resellerA,body:fence,expected:201});
      const createdRule=await request(alerts+"/rules",{...resellerA,body:rule,expected:201});
      await request(`${alerts}/rules/${createdRule.id}`,{...resellerA,method:"PUT",body:{...rule,threshold:100}});
      // The customer sees exactly what the reseller configured.
      const customerView=await request("/alerts/settings",tenantAuth);
      assert.ok(customerView.fences.some(row=>String(row.id)===String(createdFence.id)&&row.name==="Dealer depot"));
      assert.equal(customerView.rules.find(row=>String(row.id)===String(createdRule.id)).threshold,100);
      await request(`${alerts}/rules/${createdRule.id}`,{...resellerB,method:"DELETE",expected:404});
      await request(`${alerts}/geofences/${createdFence.id}`,{...resellerA,method:"DELETE",expected:204});
      assert.ok((await request(alerts+"/incidents",resellerA)).items);
      assert.ok((await request(alerts+"/history",resellerA)).items);
      // Attribution: the customer's trail has no user actor; reseller_audit names the reseller administrator.
      // Rules and geofences have separate id sequences, so each target id is matched with its own entity's actions.
      const customerTrail=(await pool.query(`SELECT action,actor_id FROM alert_config_audit WHERE tenant_id=$1
          AND ((target_id=$2 AND action LIKE 'geofence%') OR (target_id=$3 AND action LIKE 'rule%')) ORDER BY id`,
        [business.id,createdFence.id,createdRule.id])).rows;
      assert.deepEqual(customerTrail.map(row=>[row.action,row.actor_id]),
        [["geofence_created",null],["rule_created",null],["rule_updated",null],["geofences_deleted",null]]);
      const resellerTrail=(await pool.query(`SELECT action FROM reseller_audit WHERE reseller_id=$1 AND action LIKE 'customer_alerts.%' ORDER BY id`,[a.id])).rows;
      assert.deepEqual(resellerTrail.map(row=>row.action),["customer_alerts.geofence_created","customer_alerts.rule_created",
        "customer_alerts.rule_updated","customer_alerts.geofences_deleted"]);
      await request(`${alerts}/rules/${createdRule.id}`,{...resellerA,method:"DELETE",expected:204});
      // Subscriptions: read-only for the reseller, scoped to assigned customers, without inventory internals.
      const subscriptions=await request(`/reseller/customers/${business.id}/tracking-subscriptions`,resellerA);
      assert.ok(Array.isArray(subscriptions.data));
      assert.equal(subscriptions.data.some(row=>"device_lifecycle" in row),false);
      await request(`/reseller/customers/${otherBusiness.id}/tracking-subscriptions`,{...resellerA,expected:404});
      // Batch C C2: lifecycle changes for an assigned customer, effective today, no terms or pricing, attributed to the reseller.
      const subDay=(await db("SELECT (now() AT TIME ZONE 'Asia/Karachi')::date::text AS day")).day;
      const subTracker=880000+Math.floor(Math.random()*90000);
      const subDevice=await db(`INSERT INTO gps_devices(traccar_device_id,unique_identifier,tenant_id,reseller_id,status,lifecycle_status)
        VALUES($1,$2,$3,$4,'assigned','installed') RETURNING id::text AS id`,[subTracker,`sub-${nonce}`,business.id,a.id]);
      await db("INSERT INTO vehicles(tenant_id,traccar_device_id,name,gps_installed_at) VALUES($1,$2,'Subscribed van',now()) RETURNING id",[business.id,subTracker]);
      const moveTarget=await db("INSERT INTO vehicles(tenant_id,name) VALUES($1,'Subscription move target') RETURNING id::text AS id",[business.id]);
      const subs=`/reseller/customers/${business.id}/tracking-subscriptions`;
      const subBody={deviceId:subDevice.id,startsOn:subDay,reason:"Dealer activated tracking"};
      assert.ok((await request(`${subs}/eligible-devices`,resellerA)).data.some(row=>String(row.id)===subDevice.id));
      await request(`/reseller/customers/${otherBusiness.id}/tracking-subscriptions/eligible-devices`,{...resellerA,expected:404});
      await request(subs,{...resellerA,method:"POST",body:{},expected:400});
      await request(subs,{...resellerB,method:"POST",body:subBody,expected:404});
      await request(`/reseller/customers/${otherBusiness.id}/tracking-subscriptions`,{...resellerA,method:"POST",body:subBody,expected:404});
      await request(subs,{...resellerA,method:"POST",body:{...subBody,tenantId:String(otherBusiness.id)},expected:400});
      await request(subs,{...resellerA,method:"POST",body:{...subBody,startsOn:"2020-01-01"},expected:400});
      await request(subs,{...resellerA,method:"POST",body:{...subBody,termEndsOn:"2999-01-01"},expected:403});
      await request(subs,{...tenantAuth,method:"POST",body:subBody,expected:401});
      const subCreated=await request(subs,{...resellerA,method:"POST",body:subBody,expected:201});
      assert.deepEqual([subCreated.status,"device_lifecycle" in subCreated,subCreated.events[0].actor_kind,"platform_admin_id" in subCreated.events[0]],
        ["active",false,"reseller",false]);
      await request(subs,{...resellerA,method:"POST",body:subBody,expected:409});
      const subPath=`${subs}/${subCreated.id}`;
      await request(subPath,{...resellerB,expected:404});
      await request(`/reseller/customers/${otherBusiness.id}/tracking-subscriptions/${subCreated.id}`,{...resellerA,expected:404});
      await request(subPath+"/renewal",{...resellerA,method:"POST",body:{termEndsOn:"2999-01-01",reason:"Not permitted"},expected:404});
      await request(subPath+"/status",{...resellerB,method:"PATCH",body:{action:"suspend",reason:"Foreign reseller"},expected:404});
      assert.equal((await request(subPath+"/status",{...resellerA,method:"PATCH",body:{action:"suspend",reason:"Customer asked to pause"}})).status,"suspended");
      assert.equal((await request(subPath+"/status",{...resellerA,method:"PATCH",body:{action:"resume",reason:"Customer resumed"}})).status,"active");
      assert.equal((await request(subPath+"/transfer",{...resellerA,method:"POST",body:{vehicleId:moveTarget.id,reason:"Tracker moved"}})).vehicle_id,moveTarget.id);
      await request(subPath+"/status",{...resellerA,method:"PATCH",body:{action:"cancel",endsOn:"2999-01-01",reason:"Future end"},expected:400});
      assert.equal((await request(subPath+"/status",{...resellerA,method:"PATCH",body:{action:"cancel",reason:"Customer cancelled"}})).status,"cancelled");
      const subTrail=(await pool.query(`SELECT action FROM reseller_audit WHERE reseller_id=$1 AND reseller_admin_id IS NOT NULL
        AND action LIKE 'tracking.%' AND target_id=$2 ORDER BY id`,[a.id,subCreated.id])).rows.map(row=>row.action);
      assert.deepEqual(subTrail,["tracking.activated","tracking.suspended","tracking.resumed","tracking.vehicle_transferred","tracking.cancelled"]);
      const subEvents=await db(`SELECT count(*)::int AS n,count(*) FILTER (WHERE platform_admin_id IS NULL AND reseller_admin_id IS NOT NULL)::int AS reseller
        FROM tracking_subscription_events WHERE subscription_id=$1`,[subCreated.id]);
      assert.deepEqual([subEvents.n,subEvents.reseller],[5,5]);
      assert.equal((await db("SELECT count(*)::int AS n FROM billing_events WHERE resource='tracking' AND resource_id=$1",[subCreated.id])).n,0);

      // Batch C C4 / UVW-13: single-window onboarding for customers and resellers, all-or-nothing.
      const onboard=(path,auth,body,expected=201)=>request(path,{...auth,method:"POST",body,expected});
      const tenantOnboarding="/vehicles/onboarding";
      const onboardingOptions=await request(tenantOnboarding+"/options",tenantAuth);
      assert.deepEqual([onboardingOptions.canRegister,onboardingOptions.canEditSim,Array.isArray(onboardingOptions.trackers)],[true,true,true]);
      await request(tenantOnboarding+"/options",{...viewerAuth,expected:403});
      assert.equal((await request(tenantOnboarding+"/options",managerAuth)).canRegister,false);
      await onboard(tenantOnboarding,tenantAuth,{vehicle:{name:" "},gps:{mode:"none"}},400);
      await onboard(tenantOnboarding,tenantAuth,{vehicle:{name:"Unknown mode"},gps:{mode:"magic"}},400);
      await onboard(tenantOnboarding,tenantAuth,{vehicle:{name:"Stray SIM"},gps:{mode:"none"},sim:{customerLabel:"x"}},400);
      await onboard(tenantOnboarding,tenantAuth,{vehicle:{name:"Forged tenant",tenantId:String(otherBusiness.id)},gps:{mode:"none"}},400);
      await onboard(tenantOnboarding,viewerAuth,{vehicle:{name:"Viewer"},gps:{mode:"none"}},403);
      await onboard(tenantOnboarding,managerAuth,{vehicle:{name:"Manager register"},gps:{mode:"register",uniqueId:`mgr-${nonce}`,name:"Manager"}},403);
      await onboard(tenantOnboarding,personalAuth,{vehicle:{name:"Personal register"},gps:{mode:"register",uniqueId:`per-${nonce}`,name:"Personal"}},403);
      const plain=await onboard(tenantOnboarding,tenantAuth,{vehicle:{name:`Onboard plain ${nonce}`,registrationNumber:`OBP-${nonce}`},
        gps:{mode:"none"},mapIcon:{category:"van"}});
      assert.deepEqual([plain.gps.status,plain.mapIcon.category,plain.subscription.status],["none","van","not_active"]);
      // A duplicate registration number leaves nothing behind.
      await onboard(tenantOnboarding,tenantAuth,{vehicle:{name:`Onboard duplicate ${nonce}`,registrationNumber:`OBP-${nonce}`},gps:{mode:"none"}},409);
      assert.equal((await db("SELECT count(*)::int AS n FROM vehicles WHERE name=$1",[`Onboard duplicate ${nonce}`])).n,0);
      // An existing verified tracker allocated to the customer is installed in the same transaction.
      const trackerBase=960000+Math.floor(Math.random()*20000);
      const verified=(traccarId,identifier,values)=>db(`INSERT INTO gps_devices(traccar_device_id,unique_identifier,tenant_id,reseller_id,status,
          lifecycle_status,provisioning_status,provider_verified_at) VALUES($1,$2,$3,$4,$5,$6,'provisioned',now()) RETURNING id::text AS id`,[traccarId,identifier,...values]);
      const allocated=await verified(trackerBase,`onb-allocated-${nonce}`,[business.id,a.id,"assigned","reserved"]);
      const foreignTracker=await verified(trackerBase+1,`onb-foreign-${nonce}`,[otherBusiness.id,b.id,"assigned","reserved"]);
      const stockTracker=await verified(trackerBase+2,`onb-stock-${nonce}`,[null,a.id,"available","available"]);
      assert.ok((await request(tenantOnboarding+"/options",tenantAuth)).trackers.some(row=>row.traccarDeviceId===String(trackerBase)));
      await onboard(tenantOnboarding,tenantAuth,{vehicle:{name:`Onboard foreign ${nonce}`},gps:{mode:"existing",traccarDeviceId:String(trackerBase+1)}},404);
      await onboard(tenantOnboarding,tenantAuth,{vehicle:{name:`Onboard stock ${nonce}`},gps:{mode:"existing",traccarDeviceId:String(trackerBase+2)}},404);
      await onboard(tenantOnboarding,tenantAuth,{vehicle:{name:`Onboard no SIM ${nonce}`},gps:{mode:"existing",traccarDeviceId:String(trackerBase)},
        sim:{customerLabel:"No SIM"}},409);
      assert.equal((await db("SELECT count(*)::int AS n FROM vehicles WHERE name LIKE $1",[`Onboard % ${nonce}`])).n,1);
      const tracked=await onboard(tenantOnboarding,tenantAuth,{vehicle:{name:`Onboard tracked ${nonce}`},gps:{mode:"existing",traccarDeviceId:String(trackerBase)}});
      assert.equal(tracked.gps.status,"installed");
      assert.deepEqual(Object.values(await db("SELECT lifecycle_status,tenant_id::text AS tenant FROM gps_devices WHERE id=$1",[allocated.id])),["installed",String(business.id)]);
      assert.equal((await db("SELECT traccar_device_id::text AS t FROM vehicles WHERE id=$1",[tracked.vehicle.id])).t,String(trackerBase));
      await onboard(tenantOnboarding,tenantAuth,{vehicle:{name:`Onboard reuse ${nonce}`},gps:{mode:"existing",traccarDeviceId:String(trackerBase)}},409);
      // Installation never starts billing (PO Decision 1).
      assert.equal((await db("SELECT count(*)::int AS n FROM tracking_subscriptions WHERE vehicle_id=ANY($1::bigint[])",[[plain.vehicle.id,tracked.vehicle.id]])).n,0);
      // A new tracker is registered with an installation intent; duplicate identifiers are refused.
      const registered=await onboard(tenantOnboarding,tenantAuth,{vehicle:{name:`Onboard new ${nonce}`},
        gps:{mode:"register",uniqueId:`onb-new-${nonce}`,name:"Onboarding tracker"}});
      assert.equal(registered.gps.status,"pending_verification");
      await onboard(tenantOnboarding,tenantAuth,{vehicle:{name:`Onboard duplicate id ${nonce}`},gps:{mode:"register",uniqueId:`ONB-NEW-${nonce}`,name:"Duplicate"}},409);
      const skipped=await onboard(tenantOnboarding,tenantAuth,{vehicle:{name:`Onboard archived ${nonce}`},
        gps:{mode:"register",uniqueId:`onb-skip-${nonce}`,name:"Skipped tracker"}});
      // Reseller-assisted onboarding: assigned customers only; stock trackers are allocated and installed together.
      const resellerOnboarding=`/reseller/customers/${business.id}/onboarding`;
      await request(`/reseller/customers/${otherBusiness.id}/onboarding/options`,{...resellerA,expected:404});
      assert.ok((await request(resellerOnboarding+"/options",resellerA)).trackers.some(row=>row.traccarDeviceId===String(trackerBase+2)&&row.source==="reseller_stock"));
      await onboard(resellerOnboarding,resellerB,{vehicle:{name:"Foreign reseller"},gps:{mode:"none"}},404);
      await onboard(resellerOnboarding,tenantAuth,{vehicle:{name:"Tenant token"},gps:{mode:"none"}},401);
      const dealerStock=await onboard(resellerOnboarding,resellerA,{vehicle:{name:`Dealer onboard stock ${nonce}`},gps:{mode:"existing",traccarDeviceId:String(trackerBase+2)}});
      assert.equal(dealerStock.gps.status,"installed");
      assert.deepEqual(Object.values(await db("SELECT lifecycle_status,tenant_id::text AS tenant FROM gps_devices WHERE id=$1",[stockTracker.id])),["installed",String(business.id)]);
      const dealerNew=await onboard(resellerOnboarding,resellerA,{vehicle:{name:`Dealer onboard new ${nonce}`},
        gps:{mode:"register",uniqueId:`onb-dealer-${nonce}`,name:"Dealer onboarding tracker"}});
      assert.deepEqual((await pool.query(`SELECT action FROM reseller_audit WHERE reseller_id=$1 AND action='vehicle.onboarded'
        AND target_id=ANY($2::bigint[]) ORDER BY id`,[a.id,[dealerStock.vehicle.id,dealerNew.vehicle.id]])).rows.length,2);
      // The provisioning worker installs verified trackers only on vehicles that are still eligible.
      await db("UPDATE vehicles SET archived_at=now() WHERE id=$1 RETURNING id",[skipped.vehicle.id]);
      const intents=(await pool.query("SELECT id FROM gps_provisioning_attempts WHERE install_vehicle_id=ANY($1::bigint[]) ORDER BY id",
        [[registered.vehicle.id,skipped.vehicle.id,dealerNew.vehicle.id]])).rows.map(row=>row.id);
      assert.equal(intents.length,3);
      const parked=(await pool.query(`UPDATE gps_provisioning_attempts SET next_retry_at=now()+interval '1 day'
        WHERE status IN ('pending','retry') AND NOT (id=ANY($1::bigint[])) RETURNING id`,[intents])).rows.map(row=>row.id);
      let providerId=trackerBase+100;
      const fakeProvider={provisioningDevices:async()=>[],createDevice:async input=>({id:providerId++,uniqueId:input.uniqueId,attributes:input.attributes})};
      try {
        for (let i=0;i<intents.length;i++) assert.equal(await require("../src/services/gps-provisioning.service").processNext(fakeProvider),true);
      } finally {
        await pool.query("UPDATE gps_provisioning_attempts SET next_retry_at=now() WHERE id=ANY($1::bigint[])",[parked]);
      }
      const outcomes=(await pool.query(`SELECT a.install_vehicle_id::text AS vehicle,a.install_outcome,d.lifecycle_status,d.tenant_id::text AS tenant
        FROM gps_provisioning_attempts a JOIN gps_devices d ON d.id=a.device_id WHERE a.id=ANY($1::bigint[]) ORDER BY a.id`,[intents])).rows;
      assert.deepEqual(outcomes.map(row=>[row.vehicle,row.install_outcome,row.lifecycle_status,row.tenant]),[
        [String(registered.vehicle.id),"installed","installed",String(business.id)],
        [String(skipped.vehicle.id),"vehicle_unavailable","reserved",String(business.id)],
        [String(dealerNew.vehicle.id),"installed","installed",String(business.id)]]);
      for (const vehicleId of [registered.vehicle.id,dealerNew.vehicle.id]) {
        assert.ok((await db("SELECT traccar_device_id FROM vehicles WHERE id=$1",[vehicleId])).traccar_device_id);
      }
      assert.equal((await db("SELECT traccar_device_id FROM vehicles WHERE id=$1",[skipped.vehicle.id])).traccar_device_id,null);
      // Tracking access: read-only, scoped, and every view is attributed to the operator.
      const position=await request(`/reseller/vehicles/${customerVehicle.id}/position`,resellerA);
      assert.ok(position.position===null ? ["no_gps","no_fix","provider_unavailable"].includes(position.reason) : Number.isFinite(position.position.latitude));
      await request(`/reseller/vehicles/${customerVehicle.id}/position`,{...resellerB,expected:404});
      await request(`/reseller/vehicles/${customerVehicle.id}/position`,{...tenantAuth,expected:401});
      assert.equal((await db(`SELECT count(*)::int AS n FROM reseller_audit WHERE reseller_id=$1 AND action='vehicle.position_viewed' AND target_id=$2`,
        [a.id,customerVehicle.id])).n,1);
      // GPS installation for an assigned customer: only verified trackers allocated to that customer, with history.
      const gps=`/reseller/vehicles/${customerVehicle.id}/gps-device`;
      await request(`/reseller/inventory/${dealerSessions.firstDevice}/allocation`,{...resellerA,body:{tenantId:business.id},expected:204});
      const before=await request(gps,resellerA);
      const dealerTracker=before.available.find(row=>row.identifier===`dealer-gps-${nonce}`);
      assert.ok(dealerTracker,"the allocated dealer tracker is offered for installation");
      const original=before.installed?.traccarDeviceId??null;
      await request(gps,{...resellerB,expected:404});
      await request(gps,{...resellerA,method:"PUT",body:{traccarDeviceId:dealerTracker.traccarDeviceId,expectedDeviceId:original,tenantId:otherBusiness.id},expected:400});
      await request(gps,{...resellerA,method:"PUT",body:{traccarDeviceId:"999999999",expectedDeviceId:original},expected:404});
      await request(gps,{...resellerA,method:"PUT",body:{traccarDeviceId:dealerTracker.traccarDeviceId,expectedDeviceId:original==null?"1":null},expected:409});
      await request(gps,{...resellerA,method:"PUT",body:{traccarDeviceId:dealerTracker.traccarDeviceId,expectedDeviceId:original},expected:204});
      assert.equal((await request(gps,resellerA)).installed.traccarDeviceId,dealerTracker.traccarDeviceId);
      assert.equal((await db("SELECT traccar_device_id::text AS id FROM vehicles WHERE id=$1",[customerVehicle.id])).id,dealerTracker.traccarDeviceId);
      const installEvent=await db(`SELECT reseller_admin_id IS NOT NULL AS reseller,tenant_user_id,platform_admin_id FROM gps_device_events
        WHERE device_id=$1 AND action IN ('installed','reassigned') ORDER BY id DESC LIMIT 1`,[dealerSessions.firstDevice]);
      assert.deepEqual([installEvent.reseller,installEvent.tenant_user_id,installEvent.platform_admin_id],[true,null,null]);
      // Transfer between the customer's own vehicles: offered, attributed, and never across customers.
      const spare=await db("INSERT INTO vehicles(tenant_id,name) VALUES($1,'Transfer target') RETURNING id::text AS id",[business.id]);
      const foreignVehicle=await db("INSERT INTO vehicles(tenant_id,name) VALUES($1,'Foreign target') RETURNING id::text AS id",[otherBusiness.id]);
      const spareGps=`/reseller/vehicles/${spare.id}/gps-device`;
      const offered=(await request(spareGps,resellerA)).installedElsewhere.find(row=>row.vehicleId===String(customerVehicle.id));
      assert.equal(offered?.traccarDeviceId,dealerTracker.traccarDeviceId);
      await request(`/reseller/vehicles/${foreignVehicle.id}/gps-device`,{...resellerA,method:"PUT",
        body:{traccarDeviceId:dealerTracker.traccarDeviceId,fromVehicleId:String(customerVehicle.id),expectedDeviceId:null},expected:404});
      await request(spareGps,{...resellerA,method:"PUT",body:{traccarDeviceId:"999999999",fromVehicleId:String(customerVehicle.id),expectedDeviceId:null},expected:409});
      await request(spareGps,{...resellerA,method:"PUT",body:{traccarDeviceId:dealerTracker.traccarDeviceId,fromVehicleId:spare.id,expectedDeviceId:null},expected:400});
      await request(spareGps,{...resellerA,method:"PUT",body:{traccarDeviceId:dealerTracker.traccarDeviceId,fromVehicleId:String(customerVehicle.id),expectedDeviceId:null},expected:204});
      assert.equal((await request(spareGps,resellerA)).installed.traccarDeviceId,dealerTracker.traccarDeviceId);
      assert.equal((await request(gps,resellerA)).installed,null);
      const transferEvent=await db(`SELECT action,reseller_admin_id IS NOT NULL AS reseller,details->>'fromVehicleId' AS source FROM gps_device_events
        WHERE device_id=$1 ORDER BY id DESC LIMIT 1`,[dealerSessions.firstDevice]);
      assert.deepEqual([transferEvent.action,transferEvent.reseller,transferEvent.source],["reassigned",true,String(customerVehicle.id)]);
      await request(gps,{...resellerA,method:"PUT",body:{traccarDeviceId:dealerTracker.traccarDeviceId,fromVehicleId:spare.id,expectedDeviceId:null},expected:204});
      await db("UPDATE vehicles SET archived_at=now() WHERE id=ANY($1::bigint[]) RETURNING id",[[spare.id,foreignVehicle.id]]);
      // Restore the original installation for the rest of the suite.
      await request(gps,{...resellerA,method:"PUT",body:{traccarDeviceId:original,expectedDeviceId:dealerTracker.traccarDeviceId},expected:204});
      assert.equal((await request(gps,resellerA)).installed?.traccarDeviceId??null,original);
      assert.equal((await db(`SELECT count(*)::int AS n FROM reseller_audit WHERE reseller_id=$1 AND action='vehicle.gps_installation_changed' AND target_id=$2`,
        [a.id,customerVehicle.id])).n,3);
      // VEH-ON-BEHALF-01: vehicle create and edit for an assigned customer, scoped and attributed.
      const vehicleBody={tenantId:String(business.id),name:`Dealer added ${nonce}`,registrationNumber:`DLR-${nonce}`.slice(0,50),make:"Suzuki",model:"Bolan"};
      await request("/reseller/vehicles",{...resellerB,method:"POST",body:vehicleBody,expected:404});
      await request("/reseller/vehicles",{...resellerA,method:"POST",body:{...vehicleBody,tenantId:String(otherBusiness.id)},expected:404});
      await request("/reseller/vehicles",{...resellerA,method:"POST",body:{...vehicleBody,traccarDeviceId:"1"},expected:400});
      await request("/reseller/vehicles",{...resellerA,method:"POST",body:{...vehicleBody,name:"  "},expected:400});
      await request("/reseller/vehicles",{...tenantAuth,method:"POST",body:vehicleBody,expected:401});
      const added=await request("/reseller/vehicles",{...resellerA,method:"POST",body:vehicleBody,expected:201});
      assert.deepEqual([added.name,added.registrationNumber,added.status],[vehicleBody.name,vehicleBody.registrationNumber,"active"]);
      assert.equal((await db("SELECT tenant_id::text AS t,traccar_device_id,gps_installed_at FROM vehicles WHERE id=$1",[added.id])).t,String(business.id));
      await request("/reseller/vehicles",{...resellerA,method:"POST",body:vehicleBody,expected:409});
      const addedPath=`/reseller/vehicles/${added.id}`;
      await request(addedPath,{...resellerB,method:"PATCH",body:{name:"Taken over"},expected:404});
      await request(addedPath,{...resellerA,method:"PATCH",body:{tenantId:String(otherBusiness.id)},expected:400});
      await request(addedPath,{...resellerA,method:"PATCH",body:{status:"archived"},expected:400});
      const edited=await request(addedPath,{...resellerA,method:"PATCH",body:{name:`Dealer edited ${nonce}`,status:"inactive",make:null}});
      assert.deepEqual([edited.name,edited.status,edited.make,edited.model],[`Dealer edited ${nonce}`,"inactive",null,"Bolan"]);
      assert.equal((await request(addedPath,resellerA)).status,"inactive");
      const vehicleTrail=(await pool.query(`SELECT action,reseller_admin_id IS NOT NULL AS attributed,lifecycle_details FROM reseller_audit
        WHERE reseller_id=$1 AND target_id=$2 AND action LIKE 'vehicle.%' ORDER BY id`,[a.id,added.id])).rows;
      assert.deepEqual(vehicleTrail.map(row=>[row.action,row.attributed]),[["vehicle.created",true],["vehicle.updated",true]]);
      assert.deepEqual([vehicleTrail[1].lifecycle_details.before.status,vehicleTrail[1].lifecycle_details.after.status],["active","inactive"]);
      await db("UPDATE vehicles SET archived_at=now() WHERE id=$1 RETURNING id",[added.id]);
      await request(addedPath,{...resellerA,method:"PATCH",body:{name:"Archived edit"},expected:404});
      // PO Decision 7: role-based search never crosses tenant or reseller scope and hides categories a role cannot open.
      const term=`findme${nonce}`.toLowerCase();
      const own=await db("INSERT INTO vehicles(tenant_id,name) VALUES($1,$2) RETURNING id::text AS id",[business.id,`${term} own van`]);
      const foreignVan=await db("INSERT INTO vehicles(tenant_id,name) VALUES($1,$2) RETURNING id::text AS id",[otherBusiness.id,`${term} foreign van`]);
      const driver=await db("INSERT INTO drivers(tenant_id,full_name) VALUES($1,$2) RETURNING id::text AS id",[business.id,`${term} driver`]);
      await db("INSERT INTO users(tenant_id,full_name,email,password_hash,role) VALUES($1,$2,$3,$4,'viewer') RETURNING id",
        [business.id,`${term} person`,`${term}@example.test`,hash]);
      const found=async(path,auth)=>(await request(path,{...auth,method:"POST",body:{query:term.toUpperCase()}})).data;
      const ids=(rows,kind)=>rows.filter(row=>row.kind===kind).map(row=>row.id);
      const adminRows=await found("/search",tenantAuth);
      assert.deepEqual(ids(adminRows,"vehicle"),[own.id]);
      assert.deepEqual(ids(adminRows,"driver"),[driver.id]);
      assert.equal(ids(adminRows,"user").length,1);
      assert.ok(adminRows.every(row=>["vehicle","archived","subscription","driver","group","geofence","gps","sim","user"].includes(row.kind)));
      const viewerRows=await found("/search",viewerAuth);
      assert.deepEqual(ids(viewerRows,"vehicle"),[own.id]);
      assert.equal(viewerRows.some(row=>["user","sim"].includes(row.kind)),false,"viewers cannot search users or SIMs");
      assert.equal((await found("/search",managerAuth)).some(row=>row.kind==="user"),false,"managers cannot search users");
      const personalRows=await found("/search",personalAuth);
      assert.equal(personalRows.some(row=>row.id===own.id||row.id===foreignVan.id||["driver","user","sim"].includes(row.kind)),false);
      const dealerA=await found("/reseller/search",resellerA);
      assert.deepEqual(ids(dealerA,"vehicle"),[own.id]);
      const dealerB=await found("/reseller/search",resellerB);
      assert.deepEqual(ids(dealerB,"vehicle"),[foreignVan.id]);
      assert.equal(dealerB.some(row=>row.kind==="driver"||row.kind==="user"),false);
      // Step 43.6: GPS and SIM results carry what their destination page needs to open the record, within scope.
      const linkAdmin=await db("SELECT id FROM platform_admins WHERE email=$1",[platformEmail]);
      const linkStock=await db(`INSERT INTO gps_devices(unique_identifier,device_name,tenant_id,reseller_id,status,lifecycle_status)
        VALUES($1,$2,$3,$4,'assigned','reserved') RETURNING id::text AS id`,[`${term}-stock`,`${term} stock tracker`,business.id,a.id]);
      const linkSim=await db("INSERT INTO sim_cards(label,lifecycle) VALUES($1,'active') RETURNING id::text AS id",[`${term} sim`]);
      await db(`INSERT INTO sim_device_assignments(sim_id,device_id,started_at,started_by,start_reason) VALUES($1,$2,now(),$3,'Fixture') RETURNING id`,
        [linkSim.id,linkStock.id,linkAdmin.id]);
      const pick=(rows,kind,id)=>rows.find(row=>row.kind===kind&&row.id===id);
      const tenantLinks=await found("/search",tenantAuth);
      assert.deepEqual([pick(tenantLinks,"gps",linkStock.id)?.lookup,pick(tenantLinks,"gps",linkStock.id)?.parent],[null,null],
        "a tenant GPS result links by its own id");
      assert.equal(pick(tenantLinks,"sim",linkSim.id)?.parent,linkStock.id,"a tenant SIM result names its tracker's device");
      const dealerLinks=await found("/reseller/search",resellerA);
      assert.deepEqual([pick(dealerLinks,"gps",linkStock.id)?.lookup,pick(dealerLinks,"gps",linkStock.id)?.parent],[`${term}-stock`,null],
        "reseller stock opens GPS Inventory filtered by its identifier");
      assert.equal(pick(dealerLinks,"sim",linkSim.id)?.lookup,`${term}-stock`);
      const otherDealerLinks=await found("/reseller/search",resellerB);
      assert.equal(otherDealerLinks.some(row=>[linkStock.id,linkSim.id].includes(row.id)&&["gps","sim"].includes(row.kind)),false);
      await request("/search",{...tenantAuth,method:"POST",body:{query:"x"},expected:400});
      await request("/search",{...tenantAuth,method:"POST",body:{query:"ab\u0000c"},expected:400});
      await request("/search",{method:"POST",body:{query:term},expected:401});
      await request("/reseller/search",{...tenantAuth,method:"POST",body:{query:term},expected:401});
      await db("UPDATE vehicles SET archived_at=now() WHERE id=ANY($1::bigint[]) RETURNING id",[[own.id,foreignVan.id]]);
      // Archived vehicles move to their own authorized category; resellers see them marked as archived.
      const afterArchive=await found("/search",viewerAuth);
      assert.deepEqual([ids(afterArchive,"vehicle"),ids(afterArchive,"archived")],[[],[own.id]]);
      const archivedForDealer=(await found("/reseller/search",resellerA)).find(row=>row.kind==="vehicle"&&row.id===own.id);
      assert.match(archivedForDealer?.detail??"",/Archived/);
      assert.equal((await found("/reseller/search",resellerB)).some(row=>row.id===own.id),false);
      // Subscriptions: billing readers only, and the reseller link names the customer.
      assert.equal((await found("/search",managerAuth)).some(row=>row.kind==="subscription"),false);
      const fixtureSubscription=(await pool.query(`INSERT INTO tracking_subscriptions(tenant_id,device_id,status,starts_on)
        VALUES($1,$2,'active',current_date) ON CONFLICT DO NOTHING RETURNING id::text AS id`,[business.id,dealerSessions.firstDevice])).rows[0];
      const subscriptionQuery={method:"POST",body:{query:`dealer-gps-${nonce}`}};
      const dealerSubscriptions=(await request("/reseller/search",{...resellerA,...subscriptionQuery})).data.filter(row=>row.kind==="subscription");
      assert.ok(dealerSubscriptions.length>=1 && dealerSubscriptions.every(row=>row.parent===String(business.id)),JSON.stringify(dealerSubscriptions));
      assert.ok((await request("/search",{...tenantAuth,...subscriptionQuery})).data.some(row=>row.kind==="subscription"));
      assert.equal((await request("/reseller/search",{...resellerB,...subscriptionQuery})).data.some(row=>row.kind==="subscription"),false);
      if (fixtureSubscription) await db("UPDATE tracking_subscriptions SET status='cancelled',ends_on=current_date WHERE id=$1 RETURNING id",[fixtureSubscription.id]);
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
        // D-04 (owner decision, 23 December 2026): of the overlapping rules only the vehicle rule applies, so a fresh
        // breach of both opens one incident. Before D-04 each overlapping rule opened its own incident.
        await fix(-90,-89,40);
        let incidents=await open();
        assert.deepEqual(incidents.map(row=>[row.ruleId,row.severity,row.status,row.condition]),
          [[critical.id,"critical","active","confirmed"]]);
        assert.equal((await db("SELECT count(*)::integer AS count FROM alert_incidents WHERE rule_id=$1",[warning.id])).count,0,"the superseded tenant rule opens nothing");
        assert.match(incidents[0].detail,/^74 km\/h above the 50 km\/h limit$/);
        assert.deepEqual((await request("/alerts/incidents/attention",viewerAuth)).vehicles.map(row=>[row.vehicleId,row.severity,row.count]),
          [[customerVehicle.id,"critical",1]]);
        // Duplicate and reordered observations neither duplicate nor clear an incident.
        await fix(-90,-89,40);
        await fix(-100,-80,0);
        assert.equal((await open()).length,1);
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
        assert.deepEqual(incidents.map(row=>[row.status,row.condition]),[["acknowledged","confirmed"]]);
        assert.equal(incidents[0].acknowledgedBy,"Disposable user");
        // Fresh evidence below 50 km/h clears the condition. The 30 km/h tenant rule stays superseded for this vehicle.
        await fix(-60,-59,20);
        assert.deepEqual(await open(),[]);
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
        await fix(-45,-44,40);
        assert.deepEqual((await open()).map(row=>row.ruleId),[critical.id]);
        await request("/alerts/rules/"+critical.id,{...managerAuth,method:"PUT",
          body:{...base,name:"Critical speed",type:"overspeed",severity:"critical",threshold:60,vehicleId:customerVehicle.id}});
        assert.deepEqual((await open()).map(row=>[row.condition,row.uncertainReason]),[["uncertain","rule_changed"]]);
        assert.deepEqual((await request("/alerts/incidents/attention",viewerAuth)).vehicles,[]);
        await fix(-30,-29,0);
        assert.deepEqual(await open(),[]);
        assert.equal((await db("SELECT resolution FROM alert_incidents WHERE rule_id=$1 ORDER BY id DESC LIMIT 1",[critical.id])).resolution,"rule_changed");
        // Driver Activity counts each confirmed overspeed incident (two separate breaches); with no attributed trip they stay unattributed.
        const drivers=await request(`/reports/drivers?from=${encodeURIComponent(at(-3000))}&to=${encodeURIComponent(at(0))}&timezone=UTC&vehicleId=${customerVehicle.id}`,managerAuth);
        assert.deepEqual([drivers.coverage.overspeedIncidents,drivers.coverage.unattributedOverspeed],[2,2]);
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
