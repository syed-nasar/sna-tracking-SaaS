const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");

test("Step 43 administration over HTTP and disposable PostgreSQL", {skip:process.env.STEP43_TEST_DB!=="1"}, async t=>{
  assert.equal(process.env.DB_HOST,"127.0.0.1");
  assert.match(process.env.DB_PORT??"",/^\d+$/);
  assert.notEqual(process.env.DB_PORT,"5432");
  assert.match(process.env.DB_NAME??"",/^step43_test_[a-z0-9_]+$/);
  process.env.JWT_SECRET="synthetic-step43-signing-fixture-only";
  process.env.ALERT_SMTP_HOST="";
  process.env.ALLOW_MANUAL_INVITATION_TOKEN="true";
  const pool=require("../src/config/db");
  t.after(()=>pool.end());
  const one=async(sql,args)=>(await pool.query(sql,args)).rows[0];
  assert.equal((await one("SELECT to_regclass('public.tenants') AS present")).present,null);
  const migrations=path.join(__dirname,"../database");
  for(const name of fs.readdirSync(migrations).filter(name=>/^\d{3}.*\.sql$/.test(name)&&!name.startsWith("002")).sort()) {
    await pool.query(fs.readFileSync(path.join(migrations,name),"utf8"));
  }
  const bcrypt=require("bcryptjs");
  const jwt=require("jsonwebtoken");
  const traccar=require("../src/services/traccar.service");
  t.mock.method(traccar,"healthProbe",async()=>{throw Error("internal-test-provider-error");});
  t.mock.method(traccar,"getDevices",async()=>{throw Error("Fixture provider unavailable");});
  const app=require("../src/app");
  const server=await new Promise(resolve=>{const s=app.listen(0,"127.0.0.1",()=>resolve(s));});
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin="http://127.0.0.1:"+server.address().port+"/api";
  const admin=await one("INSERT INTO platform_admins(full_name,email,password_hash) VALUES ('Admin','admin@example.test','unused') RETURNING id");
  const disabled=await one("INSERT INTO platform_admins(full_name,email,password_hash,is_active) VALUES ('Disabled','off@example.test','unused',false) RETURNING id");
  const sign=(audience,id=admin.id,claims={})=>jwt.sign(claims,process.env.JWT_SECRET,{
    audience,issuer:"sna-fleet-api",subject:id,expiresIn:"1h",
  });
  const bearer=sign("sna-fleet-platform");
  const call=(route,token=bearer,method="GET",body)=>fetch(origin+route,{
    method,headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},
    body:body===undefined?undefined:JSON.stringify(body),
  });
  const json=async(...args)=>{
    const response=await call(...args);
    const payload=await response.json();
    assert.equal(response.status,200,JSON.stringify(payload));
    return payload;
  };
  const request=async(route,method,body,status)=>{
    const response=await call(route,bearer,method,body);
    assert.equal(response.status,status,route);
    return status===204 ? undefined : response.json();
  };

  const reseller=await one(`INSERT INTO resellers(slug,legal_name,display_name,contact_email)
    VALUES ('fixture-reseller','Fixture reseller','Fixture resale','reseller@example.test') RETURNING id,slug`);
  const resellerAdmin=await one(`INSERT INTO reseller_admins(reseller_id,full_name,email,password_hash)
    VALUES ($1,'Fixture dealer','dealer@example.test','unused') RETURNING *`,[reseller.id]);
  const resellerToken=require("../src/services/resellers").resellerToken({...resellerAdmin,slug:reseller.slug});
  await pool.query(`INSERT INTO tenants(name,slug,customer_type) SELECT 'Account '||n,'acct-'||n,'personal' FROM generate_series(1,58) n`);
  const tenant=await one(`INSERT INTO tenants(name,slug,email,customer_type)
    VALUES ('Later Business','later-business','directory@example.test','business') RETURNING id`);
  const dealerTenant=await one(`INSERT INTO tenants(name,slug,reseller_id)
    VALUES ('Dealer customer','dealer-customer',$1) RETURNING id`,[reseller.id]);
  const password="synthetic-fixture-test-password";
  const customer=await one(`INSERT INTO users(tenant_id,full_name,email,password_hash,role)
    VALUES ($1,'Fixture customer','customer@example.test',$2,'tenant_admin') RETURNING id`,[tenant.id,await bcrypt.hash(password,4)]);

  await t.test("directory searches the full dataset and dashboard totals are independent",async()=>{
    const all=await json("/platform/tenants?limit=50");
    assert.equal(all.data.length,50);
    assert.equal(all.pagination.total,60);
    const next=await json("/platform/tenants?offset=50");
    assert.equal(next.data.length,10);
    assert.equal(next.pagination.hasMore,false);
    assert.equal(new Set([...all.data,...next.data].map(row=>row.id)).size,60);
    const found=await json("/platform/tenants?q=directory%40example.test&type=business&status=active&ownership=direct");
    assert.equal(found.pagination.total,1);
    assert.equal(found.data[0].id,tenant.id);
    const scoped=await json("/platform/tenants?ownership=reseller&resellerId="+reseller.id);
    assert.equal(scoped.data[0].reseller_name,"Fixture resale");
    assert.equal((await json("/platform/tenants?q=does-not-exist")).pagination.total,0);
    assert.equal((await call("/platform/tenants?limit=101")).status,400);
    const summary=await json("/platform/ops/summary");
    assert.equal(summary.customers.total,60);
    assert.equal(summary.customers.reseller_owned,1);
    assert.equal(summary.provisioning.counts.pending,0);
    assert.equal((await json("/platform/tenants/"+tenant.id)).administrators[0].id,customer.id);
  });

  await t.test("all operational reads require an active platform audience",async()=>{
    for(const route of ["summary","health","signals","audit","invitations","provisioning","vehicles"]){
      const endpoint="/platform/ops/"+route;
      for(const token of [null,"invalid",resellerToken,...["tenant_admin","manager","viewer"].map(role=>
        sign("sna-fleet-users",customer.id,{role,tenantId:tenant.id,tokenVersion:0}))]){
        assert.equal((await call(endpoint,token)).status,401,endpoint);
      }
      const expired=jwt.sign({exp:1},process.env.JWT_SECRET,{audience:"sna-fleet-platform",issuer:"sna-fleet-api",subject:admin.id});
      assert.equal((await call(endpoint,expired)).status,401);
      assert.equal((await call(endpoint,sign("sna-fleet-platform",disabled.id))).status,403);
    }
  });

  await t.test("GPS inventory counts share combined filters and exclude unavailable connectivity guesses",async()=>{
    await pool.query(`INSERT INTO gps_devices(unique_identifier,manufacturer,model,tenant_id,reseller_id,status,lifecycle_status)
      VALUES ('filter-asset-1','Queclink','GV300',$1,$2,'assigned','reserved'),
             ('filter-asset-2','Queclink','GV300',$1,$2,'assigned','reserved')`,[dealerTenant.id,reseller.id]);
    const endpoint="/platform/devices/inventory";
    const filters=new URLSearchParams({q:"filter-asset",manufacturer:"queclink",model:"GV300",lifecycle:"reserved",
      provisioningStatus:"legacy",tenantId:dealerTenant.id,resellerId:reseller.id,ownership:"reseller",sim:"unassigned",limit:"1"});
    const first=await json(endpoint+"?"+filters);
    assert.equal(first.pagination.total,2);
    assert.equal(first.pagination.hasMore,true);
    assert.equal(first.traccarAvailable,false);
    filters.set("offset","1");
    const next=await json(endpoint+"?"+filters);
    assert.equal(next.pagination.total,2);
    assert.notEqual(next.data[0].id,first.data[0].id);
    assert.equal(next.pagination.hasMore,false);
    filters.set("offset","9");
    const empty=await json(endpoint+"?"+filters);
    assert.deepEqual(empty.data,[]);
    assert.equal(empty.pagination.total,2);
    filters.set("sim","assigned");
    assert.equal((await json(endpoint+"?"+filters)).pagination.total,0);
    const sim=await one("INSERT INTO sim_cards(label) VALUES ('Inventory filter fixture') RETURNING id");
    const assignment=await one(`INSERT INTO sim_device_assignments(sim_id,device_id,started_at,started_by,start_reason)
      VALUES ($1,$2,now(),$3,'Fixture') RETURNING id`,[sim.id,first.data[0].id,admin.id]);
    filters.delete("offset");
    const assigned=await json(endpoint+"?"+filters);
    assert.equal(assigned.pagination.total,1);
    assert.equal(assigned.data[0].id,first.data[0].id);
    assert.equal(assigned.data[0].simAssigned,true);
    await pool.query(`UPDATE sim_device_assignments SET ended_at=now(),ended_by=$2,end_reason='Fixture complete' WHERE id=$1`,
      [assignment.id,admin.id]);
    assert.equal((await json(endpoint+"?"+filters)).pagination.total,0);
    assert.equal((await call(endpoint+"?ownership=invalid")).status,400);
    assert.equal((await call(endpoint,resellerToken)).status,401);
    assert.equal((await call(endpoint,sign("sna-fleet-users",customer.id,{role:"tenant_admin",tenantId:tenant.id,tokenVersion:0}))).status,401);
    await pool.query("DELETE FROM sim_device_assignments WHERE id=$1",[assignment.id]);
    await pool.query("DELETE FROM sim_cards WHERE id=$1",[sim.id]);
    await pool.query("DELETE FROM gps_devices WHERE unique_identifier IN ('filter-asset-1','filter-asset-2')");
  });

  await t.test("lifecycle revokes existing sessions even after reactivation",async()=>{
    await pool.query(`INSERT INTO gps_devices(traccar_device_id,unique_identifier,tenant_id,status,lifecycle_status)
      VALUES (99,'installed-fixture',$1,'assigned','installed')`,[tenant.id]);
    const vehicle=await one(`INSERT INTO vehicles(tenant_id,traccar_device_id,name,gps_installed_at)
      VALUES ($1,99,'Installed fixture','2026-01-01T00:00:00Z') RETURNING id`,[tenant.id]);
    const login=()=>call("/auth/login",null,"POST",{tenantSlug:"later-business",email:"customer@example.test",password});
    const first=await login();
    assert.equal(first.status,200);
    const old=(await first.json()).accessToken;
    assert.equal((await call("/users/me",old)).status,200);
    const base="/platform/tenants/"+tenant.id;
    const row=await json(base);
    const body={status:"suspended",version:row.version,reason:"Fixture suspension"};
    assert.equal((await call(base,bearer,"PATCH",{status:"suspended"})).status,400);
    assert.equal((await call(base,bearer,"PATCH",{customer_type:"personal"})).status,400);
    assert.equal((await call(base+"/status",resellerToken,"PATCH",body)).status,401);
    assert.equal((await call(base+"/status",bearer,"PATCH",{...body,reason:" "})).status,400);
    const responses=await Promise.all([call(base+"/status",bearer,"PATCH",body),call(base+"/status",bearer,"PATCH",body)]);
    assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
    assert.notEqual((await call("/users/me",old)).status,200);
    assert.notEqual((await login()).status,200);
    const suspended=await json(base);
    assert.equal(suspended.recent_activity[0].action,"tenant.suspended");
    await json(base+"/status",bearer,"PATCH",{status:"active",version:suspended.version,reason:"Fixture restoration"});
    assert.equal((await json(base)).recent_activity[0].action,"tenant.active");
    assert.notEqual((await call("/users/me",old)).status,200);
    const fresh=await login();
    assert.equal(fresh.status,200);
    assert.equal((await call("/users/me",(await fresh.json()).accessToken)).status,200);
    const unchanged=await one("SELECT traccar_device_id,gps_installed_at FROM vehicles WHERE id=$1",[vehicle.id]);
    assert.equal(unchanged.traccar_device_id,"99");
    assert.equal(unchanged.gps_installed_at.toISOString(),"2026-01-01T00:00:00.000Z");

    const scoped=await json("/reseller/customers/"+dealerTenant.id,resellerToken);
    const dealerUser=await one(`INSERT INTO users(tenant_id,full_name,email,password_hash,role)
      VALUES ($1,'Fixture admin','dealer-user@example.test','unused','tenant_admin') RETURNING id,token_version`,[dealerTenant.id]);
    await json("/reseller/customers/"+dealerTenant.id+"/status",resellerToken,"PATCH",
      {status:"suspended",version:scoped.version,reason:"Scoped fixture"});
    const audit=await one("SELECT lifecycle_details FROM reseller_audit WHERE target_id=$1",[dealerTenant.id]);
    assert.equal(audit.lifecycle_details.reason,"Scoped fixture");
    assert.equal((await json("/reseller/customers/"+dealerTenant.id,resellerToken)).recent_activity[0].action,"customer.suspended");
    assert.equal((await one("SELECT token_version FROM users WHERE id=$1",[dealerUser.id])).token_version,dealerUser.token_version+1);
    assert.equal((await call("/reseller/customers/"+tenant.id+"/status",resellerToken,"PATCH",body)).status,404);
  });

  await t.test("worklist uses current inventory and keeps invitation payloads private",async()=>{
    const recovered=await one(`INSERT INTO gps_devices(unique_identifier,traccar_device_id,provisioning_status,provider_verified_at)
      VALUES ('recovered',100,'provisioned',now()) RETURNING id`);
    await pool.query(`INSERT INTO gps_provisioning_attempts(device_id,platform_admin_id,mode,status,completed_at)
      VALUES ($1,$2,'provision','failed',now())`,[recovered.id,admin.id]);
    await pool.query(`INSERT INTO gps_devices(unique_identifier,provisioning_status)
      VALUES ('waiting','pending'),('blocked','failed'),('legacy','legacy'),('conflict','conflict'),('retry','retry')`);
    const result=await json("/platform/ops/provisioning");
    assert.equal(result.data.length,6);
    assert.ok(!result.data.some(x=>x.id===recovered.id));
    const invite=await one(`INSERT INTO user_invitations(tenant_id,user_id,token_hash,expires_at)
      VALUES ($1,$2,repeat('a',64),now()+interval '1 day') RETURNING id`,[tenant.id,customer.id]);
    await pool.query(`INSERT INTO company_invitation_email(invitation_id,status,payload,attempts)
      VALUES ($1,'pending','TEST_SECRET_PAYLOAD',2)`,[invite.id]);
    const deliveries=await json("/platform/ops/invitations?status=retry");
    assert.equal(deliveries.data.length,1);
    assert.ok(!JSON.stringify(deliveries).includes("TEST_SECRET_PAYLOAD"));
    assert.equal((await one("SELECT attempts FROM company_invitation_email WHERE invitation_id=$1",[invite.id])).attempts,2);
    const running=await one("INSERT INTO gps_devices(unique_identifier,provisioning_status) VALUES ('expired-claim','processing') RETURNING id");
    await pool.query(`INSERT INTO gps_provisioning_attempts(device_id,platform_admin_id,mode,status,lease_owner,lease_until)
      VALUES ($1,$2,'provision','processing',gen_random_uuid(),now()-interval '1 minute')`,[running.id,admin.id]);
    const expired=await json("/platform/ops/provisioning?stale=yes");
    assert.equal(expired.data.length,1);
    assert.equal(expired.data[0].id,running.id);
    assert.equal(expired.data[0].stale_claim,true);
    const resellerInvite=await one(`INSERT INTO reseller_invitations(reseller_id,admin_id,token_hash,expires_at,created_by)
      VALUES ($1,$2,repeat('b',64),now()+interval '1 day',$3) RETURNING id`,[reseller.id,resellerAdmin.id,admin.id]);
    await pool.query("INSERT INTO reseller_invitation_email(invitation_id,status) VALUES ($1,'uncertain')",[resellerInvite.id]);
    assert.equal((await json("/platform/ops/invitations?kind=reseller&status=uncertain")).data[0].id,resellerInvite.id);
  });

  await t.test("audit paginates equal timestamps and projects only safe fields",async()=>{
    await pool.query(`INSERT INTO platform_audit_logs(platform_admin_id,action,resource_type,resource_id,details,created_at)
      VALUES ($1,'fixture.updated','tenant',$2,'{"password":"TEST_SECRET_AUDIT"}','2026-01-01'),
        ($1,'fixture.updated','tenant',$2,'{"token":"TEST_SECRET_AUDIT"}','2026-01-01')`,[admin.id,tenant.id]);
    const url="/platform/ops/audit?domain=customers&actorType=platform&action=fixture.updated&limit=1&tenantId="+tenant.id;
    const first=await json(url);
    const second=await json(url+"&cursor="+first.nextCursor);
    assert.equal(first.data.length,1);
    assert.equal(second.data.length,1);
    assert.notEqual(first.data[0].id,second.data[0].id);
    assert.equal(second.nextCursor,null);
    assert.match(first.data[0].id,/^platform:/);
    assert.ok(!JSON.stringify(first).includes("TEST_SECRET_AUDIT"));
    await pool.query(`INSERT INTO platform_audit_logs(platform_admin_id,action,resource_type,resource_id,created_at)
      VALUES ($1,'fixture.timezone','tenant',$2,'2026-12-17T18:59:59.999999Z'),
        ($1,'fixture.timezone','tenant',$2,'2026-12-17T19:00:00Z'),
        ($1,'fixture.timezone','tenant',$2,'2026-12-18T18:59:59.999999Z'),
        ($1,'fixture.timezone','tenant',$2,'2026-12-18T19:00:00Z')`,[admin.id,tenant.id]);
    const scope="/platform/ops/audit?domain=customers&action=fixture.timezone&tenantId="+tenant.id;
    const karachi=await json(scope+"&fromInstant=2026-12-17T19:00:00.000Z&until=2026-12-18T19:00:00.000Z");
    assert.deepEqual(karachi.data.map(row=>row.at),["2026-12-18T18:59:59.999Z","2026-12-17T19:00:00.000Z"]);
    const utc=await json(scope+"&from=2026-12-18&to=2026-12-18");
    assert.deepEqual(utc.data.map(row=>row.at),["2026-12-18T19:00:00.000Z","2026-12-18T18:59:59.999Z"]);
    const tracker=await one("SELECT id FROM gps_devices WHERE unique_identifier='recovered'");
    await pool.query(`INSERT INTO gps_device_events(device_id,action,platform_admin_id,details)
      VALUES ($1,'registered',$2,'{"rawPosition":"TEST_SECRET_AUDIT"}')`,[tracker.id,admin.id]);
    const attempt=await one("SELECT id FROM gps_provisioning_attempts WHERE device_id=$1",[tracker.id]);
    await pool.query(`INSERT INTO gps_provisioning_events(attempt_id,action,outcome_code)
      VALUES ($1,'provisioning_failed','provider_timeout')`,[attempt.id]);
    const sim=await one("INSERT INTO sim_cards(label) VALUES ('Fixture SIM') RETURNING id");
    await pool.query(`INSERT INTO sim_audit_events(sim_id,platform_admin_id,action,details)
      VALUES ($1,$2,'created','{"imsi":"TEST_SECRET_AUDIT"}')`,[sim.id,admin.id]);
    await pool.query(`INSERT INTO billing_events(platform_admin_id,tenant_id,resource,resource_id,action,details)
      VALUES ($1,$2,'subscription',1,'fixture.created','{"payment":"TEST_SECRET_AUDIT"}')`,[admin.id,tenant.id]);
    const invitation=await one("SELECT id FROM user_invitations WHERE user_id=$1",[customer.id]);
    await pool.query(`INSERT INTO platform_audit_logs(platform_admin_id,action,resource_type,resource_id,details)
      VALUES ($1,'tenant.invitation_email_attempt','tenant',$2,jsonb_build_object(
        'invitationId',$3::bigint,'deliveryStatus','failed','token','TEST_SECRET_AUDIT'))`,[admin.id,tenant.id,invitation.id]);
    for(const [domain,source] of [["gps","gps"],["provisioning","provisioning"],["sim","sim"],
      ["subscriptions","billing"],["resellers","reseller"],["invitations","platform"]]){
      const rows=(await json("/platform/ops/audit?domain="+domain)).data;
      assert.ok(rows.some(row=>row.id.startsWith(source+":")),domain);
      assert.ok(!JSON.stringify(rows).includes("TEST_SECRET_AUDIT"));
      if(domain==="invitations"){
        assert.equal(rows[0].resource_id,invitation.id);
        assert.equal(rows[0].executor,"invitation_worker");
        assert.equal(rows[0].outcome,"failed");
      }
      if(domain==="provisioning") assert.equal(rows[0].executor,"provisioning_worker");
    }
  });

  await t.test("health reports independent failures with no raw provider error",async()=>{
    const result=await json("/platform/ops/health");
    assert.equal(result.api.status,"healthy");
    assert.equal(result.postgres.status,"healthy");
    assert.equal(result.traccar.status,"unavailable");
    assert.ok(!JSON.stringify(result).includes("internal-test-provider-error"));
    assert.ok(["disabled","not_configured","unknown"].includes(result.customerEmail.status));
    assert.equal(result.gps.processLocal.running,false);
    assert.equal(result.gps.counts.failed,1);
    assert.equal(result.gps.device_counts.failed,1);
    assert.equal(result.gps.device_counts.provisioned,1);
    assert.equal(result.gps.recovered_devices,1);
    assert.equal(result.gps.expired_claims,1);
    assert.equal(result.gps.outstanding,1);
    assert.ok("forwardingConfigured" in result.alerts);
    assert.ok((await json("/platform/ops/signals")).sim.data);
  });

  await t.test("vehicle directory uses the same definitions as all five dashboard KPIs",async()=>{
    await pool.query(`INSERT INTO vehicles(tenant_id,name,registration_number,status)
      VALUES ($1,'Unlinked trailer','TRAILER-1','inactive')`,[dealerTenant.id]);
    await pool.query(`INSERT INTO gps_devices(traccar_device_id,unique_identifier,tenant_id,reseller_id,status,lifecycle_status)
      VALUES (101,'legacy-vehicle',$1,$2,'assigned','installed')`,[dealerTenant.id,reseller.id]);
    await pool.query(`INSERT INTO vehicles(tenant_id,traccar_device_id,name)
      VALUES ($1,101,'Legacy fleet vehicle')`,[dealerTenant.id]);
    const metrics=(await json("/platform/ops/summary")).vehicles;
    const directory="/platform/ops/vehicles";
    for(const [key,query] of [["total",""],["active","status=active"],["with_gps","gps=installed"],
      ["without_gps","gps=uninstalled"],["unverified_history","gps=unverified"]]){
      assert.equal((await json(directory+"?"+query)).pagination.total,metrics[key],key);
    }
    assert.deepEqual(metrics,{total:3,active:2,with_gps:2,without_gps:1,unverified_history:1});
    const {data:[row],pagination}=await json(directory+
      "?q=trailer-1&ownership=reseller&status=inactive&gps=uninstalled&resellerId="+reseller.id);
    assert.equal(pagination.total,1);
    assert.equal(row.trusted_history,false);
    assert.equal(row.reseller_name,"Fixture resale");
    assert.ok(!Object.hasOwn(row,"traccar_device_id"));
    const first=await json(directory+"?limit=1");
    const next=await json(directory+"?limit=1&offset=1");
    assert.ok(first.pagination.hasMore);
    assert.notEqual(first.data[0].id,next.data[0].id);
    assert.equal((await call(directory+"?gps=unknown")).status,400);
  });

  await t.test("platform onboarding supports Business and Personal customers with manual invitation fallback",async()=>{
    const endpoint="/platform/tenants/onboard";
    for (const type of ["business","personal"]) {
      const body={name:`Completion ${type}`,slug:`completion-${type}`,customer_type:type,
        adminFullName:"Fixture Administrator",adminEmail:`completion-${type}@example.test`};
      await request(endpoint,"POST",{...body,resellerId:"1"},400);
      await request(endpoint,"POST",{...body,adminEmail:"invalid"},400);
      const created=await request(endpoint,"POST",body,201);
      assert.equal(created.tenant.customer_type,type);
      assert.ok(created.invitation.manualToken);
      assert.notEqual(created.invitation.deliveryStatus,"pending");
      assert.equal((await json("/platform/tenants/"+created.tenant.id)).administrators[0].email,body.adminEmail);
      assert.equal((await one("SELECT count(*)::int AS total FROM company_invitation_email WHERE invitation_id=$1",[created.invitation.id])).total,0);
    }
  });

  await t.test("reseller administration updates invitations, branding assets, verified domains and stock",async(t)=>{
    const { PNG }=require("pngjs");
    const {Resolver}=require("node:dns/promises");
    const route="/platform/resellers/"+reseller.id;
    const invited=await request(route+"/admins","POST",{full_name:"Completion Admin",email:"admin-completion@example.test"},201);
    assert.ok(invited.invitation);
    await request(route+"/branding","PUT",{display_name:"Completion Branding"},204);
    const image=PNG.sync.write(new PNG({width:2,height:2}));
    const form=new FormData();
    form.append("asset",new Blob([image],{type:"image/png"}),"fixture.png");
    const uploaded=await fetch(origin+route+"/branding/assets/logo",{method:"PUT",headers:{Authorization:"Bearer "+bearer},body:form});
    assert.equal(uploaded.status,204);
    assert.ok((await json(route)).brand.assets.includes("logo"));
    await request(route+"/branding/assets/logo","DELETE",undefined,204);
    assert.ok(!(await json(route)).brand.assets.includes("logo"));
    await request(route+"/domain","PUT",{hostname:"completion-reseller.example.com"},204);
    const domain=(await json(route)).domain;
    t.mock.method(Resolver.prototype,"resolveTxt",async name=>{
      assert.equal(name,"_sna-fleet-verification."+domain.hostname);
      return [["sna-fleet="+domain.challenge]];
    });
    await request(route+"/domain/verify","POST",{},204);
    assert.equal((await json(route)).domain.status,"verified");
    await request(route+"/domain/revoke","PATCH",{},204);
    assert.equal((await json(route)).domain.status,"disabled");
    const tracker=await one(`INSERT INTO gps_devices(unique_identifier,traccar_device_id,provisioning_status,provider_verified_at)
      VALUES ('completion-reseller-tracker',9010,'provisioned',now()) RETURNING id`);
    await request(route+"/inventory/"+tracker.id,"PUT",{assign:true},204);
    assert.equal((await one("SELECT reseller_id FROM gps_devices WHERE id=$1",[tracker.id])).reseller_id,reseller.id);
    await request(route+"/inventory/"+tracker.id,"PUT",{assign:false},204);
    const {audit}=await json(route);
    for (const action of ["inventory.returned","inventory.assigned","domain.revoked","domain.verified","branding.asset_removed","branding.asset_saved","admin.invited"]) {
      assert.ok(audit.some(event=>event.action===action),action);
    }
  });

  await t.test("SIM assignment restrictions, plan selection, renewal and history over HTTP",async()=>{
    const root="/platform/connectivity";
    const operator=await request(root+"/operators","POST",{name:"Completion Operator",countryCode:"PK"},201);
    const plan=await request(root+"/plans","POST",{name:"Completion Plan",operatorId:operator.id,validityDays:30,billingCycle:"monthly",currency:"PKR"},201);
    const sim=await request(root+"/sims","POST",{label:"Completion SIM",operatorId:operator.id},201);
    const gps=await one(`INSERT INTO gps_devices(unique_identifier,device_name)
      VALUES ('completion-sim-tracker','Completion SIM Tracker') RETURNING id`);
    const route=root+"/sims/"+sim.id;
    const options=await json(root+"/device-options?q=completion-sim-tracker");
    assert.ok(options.data.some(device=>device.id===gps.id));
    await request(route+"/assignment","PUT",{action:"assign",deviceId:gps.id,expectedAssignmentId:null,reason:"Fixture assignment"},200);
    const placed=await json(route);
    assert.equal(placed.deviceId,gps.id);
    await request(route+"/assignment","PUT",{action:"remove",deviceId:gps.id,expectedAssignmentId:null,reason:"Missing expectation"},400);
    await request(route+"/assignment","PUT",{action:"remove",deviceId:gps.id,expectedAssignmentId:placed.assignmentId,reason:"Fixture removal"},200);
    assert.equal((await json(route)).deviceId,null);
    const day=(await one("SELECT (now() AT TIME ZONE 'Asia/Karachi')::date::text AS day")).day;
    await request(route+"/periods","POST",{planId:plan.id,startDate:day,expectedPeriodId:null,requestKey:"fixture-sim-period"},201);
    const current=await json(route);
    await request(route+"/renewals","POST",{expectedPeriodId:current.latestPeriodId,requestKey:"fixture-sim-renewal"},201);
    assert.notEqual((await json(route)).latestPeriodId,current.latestPeriodId);
    assert.equal((await json(root+"/sims?q=Completion%20SIM&assignment=unassigned")).data[0].id,sim.id);
    assert.ok((await json(route+"/audit")).data.some(event=>event.action==="renewed"));
  });

  await t.test("billing plan version, subscription lifecycle, invoice and payment over HTTP",async()=>{
    const root="/platform/billing";
    const day=(await one("SELECT (now() AT TIME ZONE 'Asia/Karachi')::date::text AS day")).day;
    const plan=await request(root+"/plans","POST",{code:"COMPLETION",name:"Completion Plan",audience:"both"},201);
    await request(root+"/plans/"+plan.id,"PATCH",{name:"Completion Updated"},200);
    const version=await request(root+"/plans/"+plan.id+"/versions","POST",{
      effectiveOn:day,intervalMonths:1,currency:"USD",basePrice:"10.00",excessPrice:"2.00",includedDevices:2,
    },201);
    const sub=await request(root+"/subscriptions","POST",{tenantId:tenant.id,startsOn:day,planVersionId:version.id,renewalMode:"manual"},201);
    const path=root+"/subscriptions/"+sub.id;
    await request(path+"/schedule","PATCH",{renewalMode:"automatic",noticeDays:9},200);
    await request(path+"/status","PATCH",{action:"activate",reason:"Completion fixture activation"},200);
    await request(path+"/status","PATCH",{action:"activate",reason:"Invalid repeat activation"},409);
    const draft=await request(path+"/invoices","POST",{periodStart:day},201);
    const invoice=root+"/invoices/"+draft.id;
    await request(invoice+"/finalize","POST",{issuedOn:day},200);
    await request(invoice+"/payments","POST",{amount:"2.00",currency:"PKR",paidOn:day,method:"cash",requestKey:"wrong-currency-fixture"},409);
    await request(invoice+"/payments","POST",{amount:"2.25",currency:"USD",paidOn:day,method:"cash",requestKey:"completion-payment"},201);
    const paid=await json(invoice);
    assert.equal(Number(paid.collected),2.25);
    assert.equal(Number(paid.balance),7.75);
    assert.equal(paid.currency,"USD");
    const login=await json("/auth/login",null,"POST",{tenantSlug:"later-business",email:"customer@example.test",password});
    const customer=login.accessToken;
    const subscriptions=await json("/billing/subscriptions",customer);
    assert.equal(subscriptions.data.find(row=>row.id===sub.id)?.status,"active");
    const issued=await json("/billing/invoices",customer);
    assert.ok(issued.data.some(row=>row.id===draft.id));
    const customerInvoice=await json("/billing/invoices/"+draft.id,customer);
    assert.equal(customerInvoice.currency,"USD");
    assert.equal(Number(customerInvoice.balance),7.75);
    // The installed fixture device of this customer has no tracking subscription, so nothing beyond the base is billed.
    assert.deepEqual((await json("/billing/invoices/"+draft.id,customer)).lines.map(line=>line.kind),["saas_base"]);
  });

  await t.test("PO Decision 1: only explicit active GPS tracking subscriptions are billable",async()=>{
    const root="/platform/billing";
    const day=(await one("SELECT (now() AT TIME ZONE 'Asia/Karachi')::date::text AS day")).day;
    const fleet=await one("INSERT INTO tenants(name,slug,customer_type) VALUES ('Tracking Fleet','tracking-fleet','business') RETURNING id");
    const vehicle=async(n,archived=false)=>one(`INSERT INTO vehicles(tenant_id,traccar_device_id,name,gps_installed_at,archived_at)
      VALUES ($1,$2,$3,now()-interval '1 day',$4) RETURNING id`,[fleet.id,700+n,"Tracked "+n,archived?new Date().toISOString():null]);
    const device=async(n,installed=true)=>one(`INSERT INTO gps_devices(traccar_device_id,unique_identifier,tenant_id,status,lifecycle_status)
      VALUES ($1,$2,$3,$4,$5) RETURNING id`,installed?[700+n,"tracking-"+n,fleet.id,"assigned","installed"]:[null,"tracking-"+n,null,"available","available"]);
    const d1=await device(1),d2=await device(2),spare=await device(3,false),d4=await device(4),d5=await device(5);
    const v1=await vehicle(1),v2=await vehicle(2),v4=await vehicle(4),v5=await vehicle(5);
    // Registration and installation alone never make anything billable.
    assert.equal((await json(root+"/tracking-subscriptions?tenantId="+fleet.id)).data.length,0);
    const tracking=root+"/tracking-subscriptions";
    const activate=(deviceId,expected=201,extra={})=>request(tracking,"POST",{tenantId:fleet.id,deviceId,startsOn:day,reason:"Customer ordered tracking",...extra},expected);
    await activate(spare.id,404);
    await activate(d1.id,400,{reason:""});
    await activate(d1.id,400,{startsOn:"2999-01-01"});
    const s1=await activate(d1.id);
    assert.deepEqual([s1.status,s1.vehicle_id,s1.events[0].action],["active",v1.id,"activated"]);
    await activate(d1.id,409);
    const s2=await activate(d2.id),s4=await activate(d4.id);
    assert.equal((await call(tracking,sign("sna-fleet-users"))).status,401);
    // Suspension excludes from billing; cancellation ends it; both are explicit and audited.
    const status=(id,body,expected=200)=>request(`${tracking}/${id}/status`,"PATCH",body,expected);
    await status(s4.id,{action:"resume",reason:"Not suspended"},409);
    assert.equal((await status(s4.id,{action:"suspend",reason:"Customer paused service"})).status,"suspended");
    await status(s2.id,{action:"cancel",endsOn:"2999-01-01",reason:"Future end"},400);
    assert.equal((await status(s2.id,{action:"cancel",reason:"Customer cancelled on day one"})).status,"cancelled");
    await status(s2.id,{action:"cancel",reason:"Repeat"},409);
    // Archival does not cancel billing.
    await pool.query("UPDATE vehicles SET archived_at=now() WHERE id=$1",[v1.id]);
    assert.equal((await json(`${tracking}/${s1.id}`)).status,"active");
    // Replacement keeps the same subscription on the new device; transfer moves it without duplicating.
    await request(`${tracking}/${s1.id}/replacement`,"POST",{deviceId:d4.id,reason:"Faulty unit swapped"},409);
    const replaced=await request(`${tracking}/${s1.id}/replacement`,"POST",{deviceId:d5.id,reason:"Faulty unit swapped"},200);
    assert.deepEqual([replaced.id,replaced.device_id,replaced.vehicle_id],[s1.id,d5.id,v5.id]);
    await request(`${tracking}/${s1.id}/transfer`,"POST",{vehicleId:v1.id,reason:"Archived vehicle"},409);
    const moved=await request(`${tracking}/${s1.id}/transfer`,"POST",{vehicleId:v2.id,reason:"Tracker moved to the second van"},200);
    assert.equal(moved.vehicle_id,v2.id);
    assert.deepEqual(moved.events.map(event=>event.action),["vehicle_transferred","device_replaced","activated"]);
    await request(`${tracking}/${s2.id}/transfer`,"POST",{vehicleId:v4.id,reason:"Cancelled service"},409);
    // Indicative PKR 3,000 per year is configured in the plan version, not hardcoded.
    const plan=await request(root+"/plans","POST",{code:"TRACKING-ANNUAL",name:"Annual Tracking",audience:"business"},201);
    const version=await request(root+"/plans/"+plan.id+"/versions","POST",{
      effectiveOn:day,intervalMonths:12,currency:"PKR",basePrice:"0.00",excessPrice:"3000.00",includedDevices:0,
    },201);
    const sub=await request(root+"/subscriptions","POST",{tenantId:fleet.id,startsOn:day,planVersionId:version.id,renewalMode:"manual"},201);
    await request(root+"/subscriptions/"+sub.id+"/status","PATCH",{action:"activate",reason:"Tracking fixture"},200);
    const draft=await request(root+"/subscriptions/"+sub.id+"/invoices","POST",{periodStart:day},201);
    const invoice=await json(root+"/invoices/"+draft.id);
    assert.deepEqual(invoice.lines.map(line=>[line.kind,line.quantity,Number(line.unit_price)]),[["saas_base",1,0],["saas_excess",1,3000]]);
    assert.equal(Number(invoice.total),3000);
    assert.deepEqual(invoice.snapshots.map(row=>row.device_id),[d5.id]);
    assert.equal((await one("SELECT tracking_subscription_id FROM billing_device_snapshots WHERE invoice_id=$1",[draft.id])).tracking_subscription_id,s1.id);
    // Customers read only their own subscriptions, without inventory internals; history is immutable.
    const customer=(await json("/auth/login",null,"POST",{tenantSlug:"later-business",email:"customer@example.test",password})).accessToken;
    assert.deepEqual((await json("/billing/tracking-subscriptions",customer)).data,[]);
    assert.equal((await call(`/billing/tracking-subscriptions/${s1.id}`,customer)).status,404);
    assert.ok((await json(`${root}/history/tracking/${s1.id}`)).data.some(event=>event.action==="tracking_device_replaced"));
    await assert.rejects(pool.query("UPDATE tracking_subscription_events SET reason='rewritten' WHERE subscription_id=$1",[s1.id]),{code:"23514"});
  });

  // Batch C C1 (migration 035): service terms, renewal, derived expiry, and the owner-controlled bulk transition.
  await t.test("C1: subscription term, renewal, expiry and bulk transition with preview, idempotency and no backdating",async()=>{
    const root="/platform/billing",tracking=root+"/tracking-subscriptions",transitions=tracking+"/transitions";
    const dates=await one(`SELECT d::text AS day,(d-1)::text AS yesterday,(d+30)::text AS later,(d+367)::text AS far,(d-60)::text AS old
      FROM (SELECT (now() AT TIME ZONE 'Asia/Karachi')::date AS d) x`);
    const fleet=await one("INSERT INTO tenants(name,slug,customer_type) VALUES ('Transition Fleet','transition-fleet','business') RETURNING id");
    const device=async(n,installed=true,owner=fleet.id)=>{
      const row=await one(`INSERT INTO gps_devices(traccar_device_id,unique_identifier,tenant_id,status,lifecycle_status) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
        installed?[7400+n,"transition-"+n,owner,"assigned","installed"]:[null,"transition-"+n,null,"available","available"]);
      if(installed)await one("INSERT INTO vehicles(tenant_id,traccar_device_id,name,gps_installed_at) VALUES ($1,$2,$3,now()) RETURNING id",[owner,7400+n,"Transition "+n]);
      return row;
    };
    const d1=await device(1),d2=await device(2),d3=await device(3),spare=await device(4,false),foreign=await device(5,true,tenant.id);
    const base={tenantId:fleet.id,startsOn:dates.day,reason:"Owner approved transition of installed trackers"};
    // Explicit effective date only: never before today, never further than a year ahead.
    await request(transitions+"/preview","POST",{tenantId:fleet.id,reason:"No date"},400);
    await request(transitions+"/preview","POST",{...base,startsOn:dates.yesterday},400);
    await request(transitions+"/preview","POST",{...base,startsOn:dates.far},400);
    await request(transitions+"/preview","POST",{...base,termEndsOn:dates.yesterday},400);
    const reserved=await one(`INSERT INTO gps_devices(unique_identifier,tenant_id,status,lifecycle_status) VALUES ('transition-reserved',$1,'assigned','reserved') RETURNING id`,[fleet.id]);
    const selected=await request(transitions+"/preview","POST",{...base,deviceIds:[d1.id,d1.id,reserved.id,spare.id,foreign.id]},200);
    assert.deepEqual(selected.eligible.map(row=>row.deviceId),[d1.id]);
    // Unallocated stock and other customers' devices are reported identically, without details.
    assert.deepEqual(selected.rejected.map(row=>row.reason),["duplicate","not_installed","not_found","not_found"]);
    const unpriced=await request(transitions+"/preview","POST",base,200);
    assert.equal(unpriced.eligible.length,3);
    assert.match(unpriced.billing.warning,/no current SNA billing plan/);
    // Previews write nothing.
    assert.equal((await one("SELECT count(*)::int AS n FROM tracking_subscriptions WHERE tenant_id=$1",[fleet.id])).n,0);
    // Configured pricing (not hardcoded): one device included, PKR 3,000 per additional device per year.
    const plan=await request(root+"/plans","POST",{code:"TRANSITION-ANNUAL",name:"Transition Annual",audience:"business"},201);
    const version=await request(root+"/plans/"+plan.id+"/versions","POST",{
      effectiveOn:dates.day,intervalMonths:12,currency:"PKR",basePrice:"1000.00",excessPrice:"3000.00",includedDevices:1,
    },201);
    const sub=await request(root+"/subscriptions","POST",{tenantId:fleet.id,startsOn:dates.day,planVersionId:version.id,renewalMode:"manual"},201);
    await request(root+"/subscriptions/"+sub.id+"/status","PATCH",{action:"activate",reason:"Transition fixture"},200);
    const preview=await request(transitions+"/preview","POST",base,200);
    assert.deepEqual(preview.impact,{activeBefore:0,activeAfter:3,excessBefore:0,excessAfter:2,perPeriodDelta:"6000.00"});
    assert.deepEqual([preview.billing.currency,preview.billing.includedDevices,preview.billing.firstAffectedPeriod.start],["PKR",1,dates.day]);
    assert.match(preview.fingerprint,/^[0-9a-f]{64}$/);
    const key="transition-key-0001";
    await request(transitions,"POST",{...base,idempotencyKey:key},400);
    await request(transitions,"POST",{...base,idempotencyKey:"short",fingerprint:preview.fingerprint},400);
    await request(transitions,"POST",{...base,idempotencyKey:key,fingerprint:"0".repeat(64)},409);
    assert.equal((await one("SELECT count(*)::int AS n FROM tracking_subscription_transitions WHERE tenant_id=$1",[fleet.id])).n,0);
    const done=await request(transitions,"POST",{...base,idempotencyKey:key,fingerprint:preview.fingerprint},201);
    assert.equal(done.replayed,false);
    assert.deepEqual(done.created.map(row=>row.deviceId),[d1.id,d2.id,d3.id]);
    // A retried submission returns the original result; the key cannot be reused for something else.
    const replay=await request(transitions,"POST",{...base,idempotencyKey:key,fingerprint:preview.fingerprint},200);
    assert.deepEqual([replay.replayed,replay.transitionId,replay.created.length],[true,done.transitionId,3]);
    await request(transitions,"POST",{...base,reason:"Different reason",idempotencyKey:key,fingerprint:preview.fingerprint},409);
    // No duplicates: the devices are no longer eligible.
    const after=await request(transitions+"/preview","POST",base,200);
    assert.equal(after.eligible.length,0);
    await request(transitions,"POST",{...base,idempotencyKey:"transition-key-0002",fingerprint:after.fingerprint},409);
    assert.equal((await one("SELECT count(*)::int AS n FROM tracking_subscriptions WHERE tenant_id=$1",[fleet.id])).n,3);
    const events=await one(`SELECT count(*)::int AS n,count(*) FILTER (WHERE transition_id=$2)::int AS linked FROM tracking_subscription_events WHERE tenant_id=$1`,
      [fleet.id,done.transitionId]);
    assert.deepEqual([events.n,events.linked],[3,3]);
    assert.ok((await one("SELECT count(*)::int AS n FROM billing_events WHERE action='tracking_transition_executed' AND resource_id=$1",[done.transitionId])).n===1);
    assert.equal((await json(transitions+"?tenantId="+fleet.id)).data[0].device_count,3);
    await assert.rejects(pool.query("UPDATE tracking_subscription_transitions SET reason='rewritten' WHERE id=$1",[done.transitionId]),{code:"23514"});
    // Terms: renewal extends an unexpired term only; an open-ended subscription has no term to renew.
    const [first]=done.created;
    await request(`${tracking}/${first.subscriptionId}/renewal`,"POST",{termEndsOn:dates.later,reason:"No term"},409);
    const d6=await device(6);
    const termed=await request(tracking,"POST",{tenantId:fleet.id,deviceId:d6.id,startsOn:dates.day,termEndsOn:dates.day,reason:"One-day term"},201);
    assert.deepEqual([termed.term_ends_on,termed.service_status],[dates.day,"active"]);
    await request(`${tracking}/${termed.id}/renewal`,"POST",{termEndsOn:dates.day,reason:"Same day"},400);
    const renewed=await request(`${tracking}/${termed.id}/renewal`,"POST",{termEndsOn:dates.later,reason:"Renewed for a month"},200);
    assert.deepEqual([renewed.term_ends_on,renewed.events[0].action,renewed.events[0].term_ends_on],[dates.later,"renewed",dates.later]);
    // Expiry is derived: after the term the subscription is not billable and can only be cancelled.
    const d7=await device(7);
    const expired=await one(`INSERT INTO tracking_subscriptions(tenant_id,device_id,vehicle_id,status,starts_on,term_ends_on)
      SELECT $1,$2,v.id,'active',$3,$4 FROM vehicles v WHERE v.traccar_device_id=7407 RETURNING id`,[fleet.id,d7.id,dates.old,dates.yesterday]);
    assert.equal((await json(`${tracking}/${expired.id}`)).service_status,"expired");
    await request(`${tracking}/${expired.id}/renewal`,"POST",{termEndsOn:dates.later,reason:"Too late"},409);
    await request(`${tracking}/${expired.id}/status`,"PATCH",{action:"suspend",reason:"Too late"},409);
    const service=require("../src/services/tracking-subscriptions.service");
    const billableToday=(await service.billable(pool,fleet.id,dates.day,dates.later)).map(row=>String(row.id));
    assert.ok(!billableToday.includes(String(expired.id)));
    assert.ok(billableToday.includes(String(termed.id)));
    assert.equal((await request(`${tracking}/${expired.id}/status`,"PATCH",{action:"cancel",endsOn:dates.yesterday,reason:"Term ended"},200)).status,"cancelled");
  });

  // Step 43.5.4.11: the original checklist was not recoverable from the repository. This matrix exercises every
  // billing write route with permitted and forbidden actors and states, and checks resulting state and audit.
  await t.test("Step 43.5.4.11 billing mutation matrix: actors, states, results and audit",async()=>{
    const root="/platform/billing";
    const day=(await one("SELECT (now() AT TIME ZONE 'Asia/Karachi')::date::text AS day")).day;
    const customerToken=(await json("/auth/login",null,"POST",{tenantSlug:"later-business",email:"customer@example.test",password})).accessToken;
    const writes=[["/plans","POST"],["/plans/1","PATCH"],["/plans/1/versions","POST"],["/licenses","POST"],["/licenses/1","PATCH"],
      ["/subscriptions","POST"],["/subscriptions/generate-due","POST"],["/subscriptions/1/status","PATCH"],["/subscriptions/1/schedule","PATCH"],
      ["/subscriptions/1/terms","POST"],["/subscriptions/1/invoices","POST"],["/tracking-subscriptions","POST"],["/tracking-subscriptions/1/status","PATCH"],
      ["/tracking-subscriptions/1/replacement","POST"],["/tracking-subscriptions/1/transfer","POST"],["/tracking-subscriptions/1/renewal","POST"],
      ["/tracking-subscriptions/transitions/preview","POST"],["/tracking-subscriptions/transitions","POST"],["/invoices","POST"],["/invoices/1/lines","PATCH"],
      ["/invoices/1/finalize","POST"],["/invoices/1/void","POST"],["/invoices/1/payments","POST"],["/invoices/1/payments/1/reverse","POST"]];
    const before=(await one("SELECT count(*)::integer AS count FROM billing_events")).count;
    // Forbidden actors: no token, customer and reseller sessions, a tenant-audience token and a disabled Platform administrator.
    for (const [route,method] of writes) {
      for (const token of [null,customerToken,resellerToken,sign("sna-fleet-users")]) {
        assert.equal((await call(root+route,token,method,{})).status,401,`${method} ${route}`);
      }
      assert.equal((await call(root+route,sign("sna-fleet-platform",disabled.id),method,{})).status,403,`${method} ${route} disabled`);
    }
    // The customer billing API is read-only: there are no write routes at all.
    for (const [route,method] of [["/invoices","POST"],["/invoices/1/payments","POST"],["/subscriptions/1/status","PATCH"],["/tracking-subscriptions","POST"]]) {
      assert.equal((await call("/billing"+route,customerToken,method,{})).status,404,`customer ${method} ${route}`);
    }
    assert.equal((await one("SELECT count(*)::integer AS count FROM billing_events")).count,before,"refused requests leave no audit or state");
    // Permitted Platform mutations, state by state.
    const lines=[{kind:"hardware_sale",description:"Tracker unit",quantity:2,unitPrice:"4500.00"}];
    await request(root+"/invoices","POST",{tenantId:tenant.id,currency:"PKR",requestKey:"matrix-key",lines:[]},400);
    const draft=await request(root+"/invoices","POST",{tenantId:tenant.id,currency:"PKR",requestKey:"matrix-invoice-1",lines},201);
    assert.deepEqual(await request(root+"/invoices","POST",{tenantId:tenant.id,currency:"PKR",requestKey:"matrix-invoice-1",lines},200),{id:draft.id,replayed:true});
    await request(root+"/invoices","POST",{tenantId:tenant.id,currency:"PKR",requestKey:"matrix-invoice-1",lines:[{...lines[0],quantity:3}]},409);
    const invoice=root+"/invoices/"+draft.id;
    await request(invoice+"/payments","POST",{amount:"1.00",currency:"PKR",paidOn:day,method:"cash",requestKey:"matrix-draft-pay"},409);
    const edited=await request(invoice+"/lines","PATCH",{lines:[{...lines[0],quantity:1},{kind:"connectivity",description:"Data plan",quantity:1,unitPrice:"500.00"}]},200);
    assert.equal(Number(edited.total),5000);
    await request(invoice+"/finalize","POST",{issuedOn:"2999-01-01"},400);
    const issued=await request(invoice+"/finalize","POST",{issuedOn:day},200);
    assert.match(issued.invoice_number,/^SNA-\d{10}$/);
    assert.equal((await request(invoice+"/finalize","POST",{issuedOn:day},200)).invoice_number,issued.invoice_number,"same finalize replays");
    await request(invoice+"/lines","PATCH",{lines},409);
    // Payments: bounded by the balance, idempotent by request key, reversible once.
    await request(invoice+"/payments","POST",{amount:"5000.01",currency:"PKR",paidOn:day,method:"cash",requestKey:"matrix-over"},409);
    await request(invoice+"/payments","POST",{amount:"10.00",currency:"USD",paidOn:day,method:"cash",requestKey:"matrix-currency"},409);
    await request(invoice+"/payments","POST",{amount:"0",currency:"PKR",paidOn:day,method:"cash",requestKey:"matrix-zero"},409);
    const payment=await request(invoice+"/payments","POST",{amount:"2000.00",currency:"PKR",paidOn:day,method:"bank_transfer",requestKey:"matrix-pay-1"},201);
    assert.equal((await request(invoice+"/payments","POST",{amount:"2000.00",currency:"PKR",paidOn:day,method:"bank_transfer",requestKey:"matrix-pay-1"},200)).replayed,true);
    await request(invoice+"/payments","POST",{amount:"2500.00",currency:"PKR",paidOn:day,method:"bank_transfer",requestKey:"matrix-pay-1"},409);
    assert.deepEqual([Number((await json(invoice)).collected),Number((await json(invoice)).balance)],[2000,3000]);
    await request(invoice+"/void","POST",{reason:"Paid invoice"},409);
    await request(`${invoice}/payments/${payment.id}/reverse`,"POST",{reason:"Bank returned the transfer"},201);
    assert.equal((await request(`${invoice}/payments/${payment.id}/reverse`,"POST",{reason:"Bank returned the transfer"},200)).replayed,true);
    await request(`${invoice}/payments/${payment.id}/reverse`,"POST",{reason:"Different reason"},409);
    await request(`${invoice}/payments/999999999/reverse`,"POST",{reason:"Missing"},404);
    assert.equal(Number((await json(invoice)).balance),5000);
    // Void, then no further issue, payment or edit; a correction must reference a void invoice in the same currency.
    await request(invoice+"/void","POST",{reason:"Wrong unit price"},200);
    await request(invoice+"/void","POST",{reason:"Again"},200);
    await request(invoice+"/payments","POST",{amount:"1.00",currency:"PKR",paidOn:day,method:"cash",requestKey:"matrix-after-void"},409);
    await request(invoice+"/lines","PATCH",{lines},409);
    await request(root+"/invoices","POST",{tenantId:tenant.id,currency:"USD",requestKey:"matrix-correction-usd",lines,correctsInvoiceId:draft.id},409);
    const correction=await request(root+"/invoices","POST",{tenantId:tenant.id,currency:"PKR",requestKey:"matrix-correction",lines,correctsInvoiceId:draft.id},201);
    // The customer sees the issued (now void) invoice; the correction is still a draft and is not visible to them.
    const visible=(await json("/billing/invoices",customerToken)).data.map(row=>row.id);
    assert.deepEqual([visible.includes(draft.id),visible.includes(correction.id)],[true,false]);
    assert.equal((await json("/billing/invoices/"+draft.id,customerToken)).status,"void");
    assert.equal((await call("/billing/invoices/"+correction.id,customerToken)).status,404);
    // Every permitted mutation left exactly one audit event, attributed to the Platform administrator.
    const events=(await pool.query(`SELECT action,platform_admin_id FROM billing_events WHERE resource='invoice' AND resource_id=ANY($1::bigint[]) ORDER BY id`,
      [[draft.id,correction.id]])).rows;
    assert.deepEqual(events.map(row=>row.action),["manual_draft_created","draft_lines_changed","invoice_issued","payment_recorded","payment_reversed",
      "invoice_voided","manual_draft_created"]);
    assert.ok(events.every(row=>row.platform_admin_id===admin.id));
  });

  await t.test("platform global search bounds results, prioritizes identifiers and preserves privacy", async () => {
    const endpoint = "/platform/ops/search";
    const lookup = async query => (await json(endpoint, bearer, "POST", { query })).data;
    const personal = await one("SELECT id FROM tenants WHERE slug='acct-1' AND customer_type='personal'");
    await one(`INSERT INTO users(tenant_id,full_name,email,password_hash,role)
      VALUES ($1,'Search fixture personal','search-personal@example.test',$2,'tenant_admin') RETURNING id`,
    [personal.id, await bcrypt.hash(password,4)]);
    const businessLogin = await json("/auth/login", null, "POST",
      { tenantSlug: "later-business", email: "customer@example.test", password });
    const personalLogin = await json("/auth/login", null, "POST", { email: "search-personal@example.test", password });
    assert.equal(businessLogin.user.customerType, "business");
    assert.equal(personalLogin.user.customerType, "personal");
    for (const token of [null, resellerToken, businessLogin.accessToken, personalLogin.accessToken]) {
      assert.equal((await call(endpoint, token, "POST", { query: "fixture" })).status, 401);
    }
    assert.equal((await call(endpoint, sign("sna-fleet-platform", disabled.id), "POST", { query: "fixture" })).status, 403);
    for (const query of [" ", "x", "a".repeat(121), "ab\u0000", ["ab"]]) {
      assert.equal((await call(endpoint, bearer, "POST", { query })).status, 400);
    }
    const vehicle = await one(`INSERT INTO vehicles(tenant_id,name,registration_number,make,model)
      VALUES ($1,'Search fixture vehicle','FIND-123','FixtureMake','FixtureModel') RETURNING id`, [tenant.id]);
    const gps = await one(`INSERT INTO gps_devices(device_name,unique_identifier)
      VALUES ('Search fixture tracker','000-fixture-exact') RETURNING id`);
    const sim = await one(`INSERT INTO sim_cards(label,iccid,imsi,msisdn)
      VALUES ('Search fixture SIM','99998888777766665555','123451234567890','+441234567890') RETURNING id`);
    const expect = async (term,kind,id) => {
      const row = (await lookup(term)).find(item => item.kind === kind);
      assert.equal(row?.id, id, term);
      assert.deepEqual(Object.keys(row).sort(), ["detail","id","kind","title"]);
      return row;
    };
    await expect("LATER-BUSINESS","customer",tenant.id);
    await expect(tenant.id,"customer",tenant.id);
    for (const term of ["find-123","fixturemake","fixturemodel"]) await expect(term,"vehicle",vehicle.id);
    const focused = await json("/platform/ops/vehicles?vehicleId="+vehicle.id);
    assert.deepEqual(focused.data.map(row => row.id), [vehicle.id]);
    await expect("000-FiXtUrE-eXaCt","gps",gps.id);
    await expect("Fixture reseller","reseller",reseller.id);
    for (const term of ["99998888777766665555","123451234567890","+441234567890"]) {
      assert.equal((await expect(term,"sim",sim.id)).detail,"••••5555");
    }
    assert.equal((await lookup("account 1"))[0].title,"Account 1");
    assert.equal((await lookup("account")).filter(row => row.kind === "customer").length,5);
    for (const term of ["ZZ-no-such-resource","' OR 1=1 --","%_","directory@example.test","441234"]) {
      assert.deepEqual(await lookup(term),[]);
    }
  });

  await t.test("degraded health remains available across slow and failed probes",async(t)=>{
    await new Promise(resolve=>setTimeout(resolve,3050));
    const query=pool.query.bind(pool);
    t.mock.method(pool,"query",(sql,...args)=>{
      if(sql?.text==="SELECT 1") return new Promise(()=>{});
      if(typeof sql==="string"&&sql.includes("SELECT max(received_at)")) throw Error("internal-alert-error");
      if(typeof sql==="string"&&sql.includes("FROM deliveries WHERE kind=$1")&&args[0]?.[0]==="customer") {
        throw Error("internal-email-error");
      }
      return query(sql,...args);
    });
    const start=Date.now();
    const result=await json("/platform/ops/health");
    assert.ok(Date.now()-start<4500,"probe responds within its deadline");
    assert.equal(result.postgres.status,"unavailable");
    assert.equal(result.alerts.status,"unavailable");
    assert.equal(result.customerEmail.status,"unavailable");
    assert.equal(result.gps.status,"unknown");
    assert.ok(!JSON.stringify(result).includes("internal-"));
  });
    await t.test("vehicle capacity serializes creation and archive releases a slot",async()=>{
      const inventory=require("../src/services/gps-inventory.service");
      const account=await one("INSERT INTO tenants(name,slug,status) VALUES ('Capacity fixture','capacity-fixture','active') RETURNING id");
      const admin=await one("SELECT id FROM platform_admins ORDER BY id LIMIT 1");
      const plan=await one("INSERT INTO billing_plans(code,name,audience) VALUES ('CAPACITY_FIXTURE','Capacity fixture','both') RETURNING id");
      const edition=await one(`INSERT INTO billing_plan_versions(plan_id,effective_on,interval_months,currency,base_price,excess_price,
        included_devices,device_limit,trial_days,grace_days,payment_days,published_by)
        VALUES ($1,current_date-1,1,'PKR',10,0,1,1,0,0,0,$2) RETURNING id`,[plan.id,admin.id]);
      const subscription=await one(`INSERT INTO billing_subscriptions(tenant_id,status,starts_on,next_bill_on,anchor_on,renewal_mode)
        VALUES ($1,'active',current_date,current_date,current_date,'manual') RETURNING id`,[account.id]);
      await pool.query(`INSERT INTO billing_subscription_terms(subscription_id,plan_version_id,effective_on,approved_by)
        VALUES ($1,$2,current_date,$3)`,[subscription.id,edition.id,admin.id]);
      const actor={adminId:admin.id};
      const create=(name,device=null)=>inventory.recordVehicleCreation(account.id,device,actor,client=>
        require("../src/repositories/vehicle.repository").createVehicle(account.id,{name,traccarDeviceId:device},client));
      const results=await Promise.allSettled([create("Capacity A"),create("Capacity B")]);
      assert.equal(results.filter(r=>r.status==="fulfilled").length,1);
      assert.equal(results.find(r=>r.status==="rejected").reason.status,409);
      const vehicle=results.find(r=>r.status==="fulfilled").value;
      assert.equal(vehicle.traccar_device_id,null);
      await pool.query(`INSERT INTO gps_devices(tenant_id,traccar_device_id,unique_identifier,status,lifecycle_status,provisioning_status,provider_verified_at)
        VALUES ($1,90001,'capacity-a','assigned','reserved','provisioned',now()),
               ($1,90002,'capacity-b','assigned','reserved','provisioned',now())`,[account.id]);
      assert.deepEqual(await inventory.trackingCapacity(pool,account.id),{authorized:1,utilized:1,available:0});
      await assert.rejects(create("Attached overflow","90002"),{status:409});
      await inventory.setInstallation({tenantId:account.id,vehicleId:vehicle.id,traccarDeviceId:"90001",actor});
      assert.deepEqual(await inventory.trackingCapacity(pool,account.id),{authorized:1,utilized:1,available:0});
      await inventory.archiveVehicle(account.id,vehicle.id,actor);
      assert.equal((await one("SELECT completion_reason FROM vehicle_completed_installations WHERE tenant_id=$1 AND vehicle_id=$2",
        [account.id,vehicle.id])).completion_reason,"vehicle_archived");
      assert.deepEqual(await inventory.trackingCapacity(pool,account.id),{authorized:1,utilized:0,available:1});
      assert.equal((await create("New vehicle","90002")).traccar_device_id,"90002");
      const increased=await one(`INSERT INTO billing_plan_versions(plan_id,effective_on,interval_months,currency,base_price,excess_price,
        included_devices,device_limit,trial_days,grace_days,payment_days,published_by)
        VALUES ($1,current_date,1,'PKR',10,0,1,2,0,0,0,$2) RETURNING id,effective_on::text AS effective_on`,[plan.id,admin.id]);
      const member=await one(`INSERT INTO users(tenant_id,full_name,email,password_hash,role)
        VALUES ($1,'Capacity owner','capacity-owner@example.test','unused','tenant_admin') RETURNING id`,[account.id]);
      const body={planVersionId:increased.id,effectiveOn:increased.effective_on};
      const termsRoute="/platform/billing/subscriptions/"+subscription.id+"/terms";
      const tenantCredential=sign("sna-fleet-users",member.id,{tenantId:account.id,role:"tenant_admin",tokenVersion:0});
      assert.equal((await call(termsRoute,tenantCredential,"POST",body)).status,401);
      await request(termsRoute,"POST",body,201);
      assert.deepEqual(await inventory.trackingCapacity(pool,account.id),{authorized:2,utilized:1,available:1});
      await create("Additional vehicle");
      assert.deepEqual(await inventory.trackingCapacity(pool,account.id),{authorized:2,utilized:2,available:0});
    });


  await t.test("C6: staged CSV and Excel imports with mapping, dependencies, retries, idempotency, isolation and limits",async()=>{
    const {workbook}=require("./fixtures/xlsx-fixture");
    const root="/platform/imports/jobs";
    const key=suffix=>("c6-import-key-"+suffix).padEnd(20,"0");
    const csv=(rows)=>rows.map(row=>row.join(",")).join("\r\n");
    const count=async(table,where="true",args=[])=>(await one(`SELECT count(*)::int AS n FROM ${table} WHERE ${where}`,args)).n;
    // Catalog, dependency order and templates.
    const listed=await request(root,"GET",undefined,200);
    assert.deepEqual(listed.catalog.order.slice(0,5),["customers","sims","gps_devices","sim_assignments","vehicles"]);
    assert.equal(listed.catalog.entities.length,9);
    const template=await call(root+"/templates/sims");
    assert.equal(template.status,200);
    assert.equal(await template.text(),"label,iccid,imsi,msisdn,operator,form_factor,notes\r\n");
    assert.equal((await call(root+"/templates/unknown")).status,404);
    assert.equal((await call(root,null)).status,401);
    // Validation errors block execution and write nothing.
    const badSims={entity:"sims",format:"csv",content:csv([["label","iccid"],["SIM one","8992000000000000001"],["SIM two","123"],["SIM three","8992000000000000001"]])};
    const badPreview=await request(root+"/preview","POST",badSims,200);
    assert.equal(badPreview.canImport,false);
    assert.deepEqual(badPreview.rows.map(row=>row.status),["ready","error","error"]);
    assert.match(badPreview.rows[2].errors[0],/repeats row 2/);
    const sims0=await count("sim_cards"),simAudit0=await count("sim_audit_events","action='created'"),
      assignments0=await count("sim_device_assignments","ended_at IS NULL"),mail0=await count("company_invitation_email");
    const refused=await request(root,"POST",{...badSims,idempotencyKey:key("bad")},422);
    assert.equal(refused.preview.summary.errors,2);
    assert.equal(await count("sim_cards"),sims0);
    assert.equal(await count("import_jobs"),0);
    // Excel with the operator's own column names, mapped to the template.
    const simBook=workbook([["SIM Label","ICCID Number","Form"],["Import SIM A","8992000000000000011","physical"],["Import SIM B","8992000000000000012","esim"]]);
    const simBody={entity:"sims",format:"xlsx",content:simBook,fileName:"sims.xlsx",mapping:{"SIM Label":"label","ICCID Number":"iccid","Form":"form_factor"}};
    const unmapped=await request(root+"/preview","POST",{...simBody,mapping:undefined},400);
    assert.deepEqual(unmapped.detectedColumns,["SIM Label","ICCID Number","Form"]);
    const simPreview=await request(root+"/preview","POST",simBody,200);
    assert.equal(simPreview.canImport,true);
    const simJob=await request(root,"POST",{...simBody,idempotencyKey:key("sims"),fingerprint:simPreview.fingerprint},201);
    assert.deepEqual([simJob.status,simJob.summary.succeeded,simJob.format,simJob.fileName],["completed",2,"xlsx","sims.xlsx"]);
    assert.equal(await count("sim_audit_events","action='created'"),simAudit0+2);
    // Retried submission returns the original job; the same key for other content is refused.
    const replay=await request(root,"POST",{...simBody,idempotencyKey:key("sims")},200);
    assert.deepEqual([replay.id,replay.replayed],[simJob.id,true]);
    await request(root,"POST",{...badSims,content:csv([["label"],["Other"]]),idempotencyKey:key("sims")},409);
    await request(root,"POST",{...simBody,idempotencyKey:key("sims-2"),fingerprint:"0".repeat(64)},409);
    // A file already imported is detected as duplicates.
    assert.match((await request(root+"/preview","POST",simBody,200)).rows[0].errors[0],/already exists/);
    // Associations before their GPS devices exist: preview names the missing dependency.
    const pairs={entity:"sim_assignments",format:"csv",content:csv([["iccid","gps_identifier"],["8992000000000000011","IMPORT-GPS-1"],["8992000000000000012","IMPORT-GPS-2"]])};
    assert.match((await request(root+"/preview","POST",pairs,200)).rows[0].errors[0],/Import the GPS devices first/);
    const devices=await request(root,"POST",{entity:"gps_devices",format:"csv",idempotencyKey:key("gps"),
      content:csv([["unique_identifier","device_name","purchase_date"],["IMPORT-GPS-1","Import one","2026-01-15"],["IMPORT-GPS-2","Import two",""]])},201);
    assert.equal(devices.summary.succeeded,2);
    assert.equal(await count("gps_provisioning_attempts a JOIN gps_devices d ON d.id=a.device_id","d.unique_identifier LIKE 'IMPORT-GPS-%'"),2);
    // Staged processing: a row that fails at execution is kept with its reason and retried later.
    await pool.query("UPDATE sim_cards SET lifecycle='faulty' WHERE iccid='8992000000000000012'");
    const assigned=await request(root,"POST",{...pairs,idempotencyKey:key("pairs")},201);
    assert.deepEqual([assigned.status,assigned.summary.succeeded,assigned.summary.failed],["completed_with_errors",1,1]);
    assert.match(assigned.rows[1].error,/lifecycle does not permit/);
    await request(root+"/"+simJob.id+"/retry","POST",{},409);
    await pool.query("UPDATE sim_cards SET lifecycle='available' WHERE iccid='8992000000000000012'");
    const retried=await request(root+"/"+assigned.id+"/retry","POST",{},200);
    assert.deepEqual([retried.status,retried.runs,retried.rows.map(row=>row.attempts)],["completed",2,[1,2]]);
    assert.equal(await count("sim_device_assignments","ended_at IS NULL"),assignments0+2);
    assert.equal((await one("SELECT count(*)::int AS n FROM import_job_events WHERE job_id=$1",[assigned.id])).n,2);
    // Succeeded rows are final, even for the database owner.
    await assert.rejects(pool.query("UPDATE import_job_rows SET status='failed',error='x',result_id=NULL WHERE job_id=$1 AND row_number=2",[assigned.id]),/cannot be changed/);
    // Customers: the invitation is created but never delivered by the import; no token is returned.
    const customers=await request(root,"POST",{entity:"customers",format:"csv",idempotencyKey:key("customers"),content:csv([
      ["name","slug","customer_type","admin_full_name","admin_email"],["Imported Fleet","imported-fleet","business","Import Admin","import.admin@example.test"]])},201);
    assert.equal(customers.summary.succeeded,1);
    const importedTenant=customers.rows[0].resultId;
    assert.equal(await count("company_invitation_email"),mail0);
    assert.equal(JSON.stringify(customers).includes("Token"),false);
    assert.equal(await count("platform_audit_logs","action='tenant.onboarded' AND resource_id=$1",[importedTenant]),1);
    // Tenant data in dependency order: vehicles exist, then geofences, rules, drivers, users, subscriptions.
    const vehicle=await one("INSERT INTO vehicles(tenant_id,name,registration_number) VALUES ($1,'Import van','IMP-001') RETURNING id",[importedTenant]);
    const tenantImport=(entity,rows,suffix)=>request(root,"POST",{entity,tenantId:importedTenant,format:"csv",idempotencyKey:key(suffix),content:csv(rows)},201);
    const fences=await tenantImport("geofences",[["name","latitude","longitude","radius_m","vehicle_registrations"],["Depot","24.86","67.01","300","imp-001"]],"fences");
    assert.equal(fences.status,"completed");
    assert.equal((await one("SELECT vehicle_id FROM alert_geofence_vehicles WHERE geofence_id=$1",[fences.rows[0].resultId])).vehicle_id,vehicle.id);
    const rules=await tenantImport("alert_rules",[["name","type","severity","threshold","vehicle_registration"],["Fast","overspeed","warning","90","IMP-001"]],"rules");
    assert.equal(rules.summary.succeeded,1);
    assert.equal(await count("alert_config_audit","tenant_id=$1",[importedTenant]),2);
    const drivers=await tenantImport("drivers",[["full_name","phone","license_number"],["Imported Driver","+92 300 0000000","LIC-77"]],"drivers");
    assert.equal(drivers.summary.succeeded,1);
    const users=await tenantImport("users",[["full_name","email","role"],["Imported Viewer","viewer.import@example.test","viewer"]],"users");
    assert.equal((await one("SELECT is_active FROM users WHERE id=$1",[users.rows[0].resultId])).is_active,false);
    assert.equal(await count("user_invitations","user_id=$1 AND created_by_platform_admin_id=$2",[users.rows[0].resultId,admin.id]),1);
    assert.equal(await count("company_invitation_email"),mail0);
    const personal=await one("INSERT INTO tenants(name,slug,customer_type) VALUES ('Import personal','import-personal','personal') RETURNING id");
    assert.match((await request(root+"/preview","POST",{entity:"drivers",tenantId:personal.id,format:"csv",content:"full_name\r\nX"},409)).message,/Business customers only/);
    await request(root+"/preview","POST",{entity:"sims",tenantId:importedTenant,format:"csv",content:"label\r\nX"},400);
    // Reseller: own customers only, no Platform-only imports, no Platform jobs.
    const dealer=(route,method="GET",body)=>call(route,resellerToken,method,body);
    const resellerRoot="/reseller/imports/jobs";
    assert.equal((await dealer(resellerRoot+"/preview","POST",{entity:"sims",format:"csv",content:"label\r\nX"})).status,403);
    assert.equal((await dealer(resellerRoot+"/preview","POST",{entity:"drivers",tenantId:importedTenant,format:"csv",content:"full_name\r\nX"})).status,404);
    assert.equal((await dealer(resellerRoot+"/"+assigned.id)).status,404);
    // An earlier test suspends dealerTenant; imports need an active customer, so use another of the reseller's customers.
    const dealerFleet=await one("INSERT INTO tenants(name,slug,reseller_id,customer_type) VALUES ('Dealer import fleet','dealer-import-fleet',$1,'business') RETURNING id",[reseller.id]);
    assert.equal((await dealer(resellerRoot+"/preview","POST",{entity:"drivers",tenantId:dealerTenant.id,format:"csv",content:"full_name\r\nX"})).status,409);
    const dealerDrivers=await dealer(resellerRoot,"POST",{entity:"drivers",tenantId:dealerFleet.id,format:"csv",idempotencyKey:key("dealer"),content:"full_name\r\nDealer Driver"});
    assert.equal(dealerDrivers.status,201);
    const dealerJob=await dealerDrivers.json();
    assert.equal(await count("reseller_audit","reseller_admin_id=$1 AND action IN ('driver.created','import.created')",[resellerAdmin.id]),2);
    assert.deepEqual((await (await dealer(resellerRoot)).json()).jobs.map(job=>job.id),[dealerJob.id]);
    assert.equal((await request(root+"/"+dealerJob.id,"GET",undefined,200)).summary.succeeded,1);
    // Oversized and malformed input.
    const big="label\r\n"+"x".repeat(300*1024);
    assert.equal((await request(root+"/preview","POST",{entity:"sims",format:"csv",content:big},413)).message.includes("256 KB"),true);
    assert.equal((await call(root+"/preview",bearer,"POST",{entity:"sims",format:"csv",content:"x".repeat(1100*1024)})).status,413);
    assert.equal((await call("/platform/tenants",bearer,"POST",{padding:"x".repeat(40*1024)})).status,413);
    await request(root+"/preview","POST",{entity:"sims",format:"xlsx",content:workbook([["label"],["X"]],{macro:true})},400);
    await request(root+"/preview","POST",{entity:"sims",format:"pdf",content:"x"},400);
    await request(root+"/preview","POST",{entity:"sims",format:"csv",content:"label\r\nX",extra:true},400);
  });

  // WEB-CLOSURE-01 WC-10 (migration 040, decision WC-D09; MIG-01/MIG-04): prepaid entitlements in the conversion
  // preview and billing, polygon geofence import, Excel vehicle import and the combined rollout view. Synthetic only.
  await t.test("WC-10: prepaid protection, polygon import, Excel vehicle import and rollout view",async()=>{
    const {workbook}=require("./fixtures/xlsx-fixture");
    const service=require("../src/services/tracking-subscriptions.service");
    const root="/platform/billing",tracking=root+"/tracking-subscriptions",transitions=tracking+"/transitions";
    const dates=await one(`SELECT d::text AS day,(d+45)::text AS prepaid,(d+30)::text AS later,(d+2000)::text AS far,(d-1)::text AS yesterday
      FROM (SELECT (now() AT TIME ZONE 'Asia/Karachi')::date AS d) x`);
    const fleet=await one("INSERT INTO tenants(name,slug,customer_type) VALUES ('Prepaid Fleet','prepaid-fleet','business') RETURNING id");
    for(const n of [1,2,3]){
      await one(`INSERT INTO gps_devices(traccar_device_id,unique_identifier,tenant_id,status,lifecycle_status) VALUES ($1,$2,$3,'assigned','installed') RETURNING id`,
        [7600+n,"prepaid-"+n,fleet.id]);
      await one("INSERT INTO vehicles(tenant_id,traccar_device_id,name,registration_number,gps_installed_at) VALUES ($1,$2,$3,$4,now()) RETURNING id",
        [fleet.id,7600+n,"Prepaid "+n,"PRE-00"+n]);
    }
    const plan=await request(root+"/plans","POST",{code:"PREPAID-MONTHLY",name:"Prepaid Monthly",audience:"business"},201);
    const version=await request(root+"/plans/"+plan.id+"/versions","POST",{
      effectiveOn:dates.day,intervalMonths:1,currency:"PKR",basePrice:"0.00",excessPrice:"250.00",includedDevices:0},201);
    const billingSub=await request(root+"/subscriptions","POST",{tenantId:fleet.id,startsOn:dates.day,planVersionId:version.id,renewalMode:"manual"},201);
    await request(root+"/subscriptions/"+billingSub.id+"/status","PATCH",{action:"activate",reason:"Prepaid fixture"},200);
    const base={tenantId:fleet.id,startsOn:dates.day,reason:"Owner approved conversion of prepaid customers"};
    const prepaid={...base,prepaidUntil:dates.prepaid,prepaidReference:"Receipt PRE-2026-001"};
    // Both or neither, never before the start, at most five years.
    await request(transitions+"/preview","POST",{...base,prepaidUntil:dates.prepaid},400);
    await request(transitions+"/preview","POST",{...base,prepaidReference:"Receipt only"},400);
    await request(transitions+"/preview","POST",{...prepaid,prepaidReference:"ab"},400);
    await request(transitions+"/preview","POST",{...prepaid,prepaidUntil:dates.yesterday},400);
    await request(transitions+"/preview","POST",{...prepaid,prepaidUntil:dates.far},400);
    await request(transitions+"/preview","POST",{...prepaid,termEndsOn:dates.later},400);
    const plain=await request(transitions+"/preview","POST",base,200);
    const preview=await request(transitions+"/preview","POST",prepaid,200);
    assert.notEqual(preview.fingerprint,plain.fingerprint);
    assert.deepEqual([preview.prepaidUntil,preview.prepaidReference,preview.eligible.length],[dates.prepaid,"Receipt PRE-2026-001",3]);
    // Financial impact: the steady-state change is shown, the first affected period adds nothing, and billing
    // starts with the first period that begins after the paid-through date.
    assert.deepEqual([preview.impact.perPeriodDelta,preview.impact.firstPeriodDelta,plain.impact.firstPeriodDelta],["750.00","0.00",undefined]);
    assert.equal(preview.billing.firstAffectedPeriod.start,dates.day);
    assert.ok(preview.billing.firstBillablePeriod.start>dates.prepaid);
    assert.equal(preview.billing.nextEligibleBillingDate,preview.billing.firstBillablePeriod.start);
    const gap=Math.round((Date.parse(preview.billing.nextEligibleBillingDate)-Date.parse(dates.prepaid))/86400000)-1;
    assert.equal(preview.billing.uncoveredDaysNotCharged,gap);
    assert.equal((await one("SELECT count(*)::int AS n FROM tracking_subscriptions WHERE tenant_id=$1",[fleet.id])).n,0);
    const key="wc10-prepaid-key-0001";
    await request(transitions,"POST",{...prepaid,idempotencyKey:key,fingerprint:plain.fingerprint},409);
    const done=await request(transitions,"POST",{...prepaid,idempotencyKey:key,fingerprint:preview.fingerprint},201);
    assert.deepEqual([done.created.length,done.prepaidUntil],[3,dates.prepaid]);
    // A retry returns the original; the same key with another entitlement is refused.
    assert.equal((await request(transitions,"POST",{...prepaid,idempotencyKey:key,fingerprint:preview.fingerprint},200)).replayed,true);
    await request(transitions,"POST",{...prepaid,prepaidReference:"Receipt PRE-2026-999",idempotencyKey:key,fingerprint:preview.fingerprint},409);
    const stored=await one(`SELECT count(*) FILTER (WHERE prepaid_until=$2 AND prepaid_reference='Receipt PRE-2026-001')::int AS subs,
      (SELECT count(*)::int FROM tracking_subscription_events WHERE tenant_id=$1 AND prepaid_until=$2) AS events,
      (SELECT prepaid_until::text FROM tracking_subscription_transitions WHERE id=$3) AS transition
      FROM tracking_subscriptions WHERE tenant_id=$1`,[fleet.id,dates.prepaid,done.transitionId]);
    assert.deepEqual([stored.subs,stored.events,stored.transition],[3,3,dates.prepaid]);
    const audited=await one("SELECT details FROM billing_events WHERE action='tracking_transition_executed' AND resource_id=$1",[done.transitionId]);
    assert.equal(audited.details.prepaidUntil,dates.prepaid);
    // Billing: nothing in the prepaid periods, every subscription from the first eligible period.
    assert.equal((await service.billable(pool,fleet.id,dates.day,dates.later)).length,0);
    assert.equal((await service.billable(pool,fleet.id,preview.billing.firstBillablePeriod.start,preview.billing.firstBillablePeriod.end)).length,3);
    // Customers see their coverage; the internal reference stays with SNA.
    const customerView=await service.list({},fleet.id);
    assert.equal(customerView.data[0].prepaid_until,dates.prepaid);
    assert.equal(Object.hasOwn(customerView.data[0],"prepaid_reference"),false);
    assert.equal(Object.hasOwn(await service.detail(customerView.data[0].id,fleet.id),"prepaid_reference"),false);
    assert.equal((await request(`${tracking}/${customerView.data[0].id}`,"GET",undefined,200)).prepaid_reference,"Receipt PRE-2026-001");
    // Replacement keeps the entitlement on the same subscription; a reseller cannot record one.
    await assert.rejects(service.activate({tenantId:fleet.id,deviceId:"1",startsOn:dates.day,reason:"Dealer",prepaidUntil:dates.prepaid,prepaidReference:"Dealer receipt"},
      {id:resellerAdmin.id,resellerId:reseller.id,version:0}),{status:403});
    await assert.rejects(pool.query("UPDATE tracking_subscriptions SET prepaid_reference=NULL WHERE tenant_id=$1",[fleet.id]),{code:"23514"});

    // Polygon geofences alongside circles, validated per row.
    const imports="/platform/imports/jobs";
    const owner=await one("INSERT INTO tenants(name,slug,customer_type) VALUES ('Polygon Fleet','polygon-fleet','business') RETURNING id");
    await one("INSERT INTO vehicles(tenant_id,name,registration_number) VALUES ($1,'Polygon van','POL-001') RETURNING id",[owner.id]);
    const quote=value=>/[",]/.test(value)?`"${value.replaceAll('"','""')}"`:value;
    const csv=rows=>rows.map(row=>row.map(quote).join(",")).join("\r\n");
    const header=["name","shape","latitude","longitude","radius_m","polygon","vehicle_registrations"];
    const fences=csv([header,
      ["Yard","","","","","24.80,67.00; 24.80,67.10; 24.90,67.10; 24.80,67.00","POL-001"],
      ["Line","polygon","","","","24.8,67.0;24.8,67.1;24.8,67.2",""],
      ["Two","","","","","24.8,67.0;24.9,67.1",""],
      ["Bad","","","","","24.8 north;24.9,67.1;25,67",""],
      ["Bow","","","","","0,0;1,1;0,1;1,0",""],
      ["Mixed","","24.8","67.0","300","24.8,67.0;24.9,67.1;25,67.2",""],
      ["Empty","","","","","",""],
      ["NoPolygon","polygon","","","","",""],
      ["Circle","circle","24.86","67.01","250","",""]]);
    const fencePreview=await request(imports+"/preview","POST",{entity:"geofences",tenantId:owner.id,format:"csv",content:fences},200);
    const outcome=Object.fromEntries(fencePreview.rows.map(row=>[row.values.name,row.errors.join(" ")]));
    assert.equal(outcome.Yard,"");
    assert.equal(outcome.Circle,"");
    assert.match(outcome.Line,/not a valid area/);
    assert.match(outcome.Two,/at least 3 distinct points/);
    assert.match(outcome.Bad,/invalid coordinate/);
    assert.match(outcome.Bow,/not a valid area/);
    assert.match(outcome.Mixed,/either a circle .* or a polygon, not both/);
    assert.match(outcome.Empty,/Give a circle .* or a polygon/);
    assert.match(outcome.NoPolygon,/polygon is required/);
    const tooMany=Array.from({length:101},(_,i)=>`${(24+Math.sin(i/101*2*Math.PI)/10).toFixed(5)},${(67+Math.cos(i/101*2*Math.PI)/10).toFixed(5)}`).join(";");
    assert.match((await request(imports+"/preview","POST",{entity:"geofences",tenantId:owner.id,format:"csv",content:csv([["name","polygon"],["Big",tooMany]])},200)).rows[0].errors[0],/more than 100 points/);
    const goodFences=csv([header,["Yard","","","","","24.80,67.00; 24.80,67.10; 24.90,67.10; 24.80,67.00","POL-001"],["Circle","circle","24.86","67.01","250","",""]]);
    const fenceJob=await request(imports,"POST",{entity:"geofences",tenantId:owner.id,format:"csv",content:goodFences,idempotencyKey:"wc10-fence-key-0001"},201);
    assert.deepEqual([fenceJob.status,fenceJob.summary.succeeded],["completed",2]);
    const yard=await one("SELECT geometry FROM alert_geofences WHERE tenant_id=$1 AND name='Yard'",[owner.id]);
    assert.deepEqual(yard.geometry,{type:"polygon",vertices:[[24.8,67],[24.8,67.1],[24.9,67.1]]});
    assert.equal((await one("SELECT count(*)::int AS n FROM alert_geofence_vehicles WHERE tenant_id=$1",[owner.id])).n,1);
    // Duplicates against existing records and Excel input for polygons.
    const book=workbook([["name","polygon"],["Yard","1,1;1,2;2,2"],["Excel area","24.7,67.0;24.7,67.2;24.75,67.1"]]);
    const excel=await request(imports+"/preview","POST",{entity:"geofences",tenantId:owner.id,format:"xlsx",content:book},200);
    assert.match(excel.rows[0].errors[0],/already exists/);
    assert.deepEqual(excel.rows[1].errors,[]);
    // Tenant ownership: another reseller's customer is not found.
    assert.equal((await call("/reseller/imports/jobs/preview",resellerToken,"POST",{entity:"geofences",tenantId:owner.id,format:"csv",content:goodFences})).status,404);

    // Vehicle import from Excel: same rows, same fingerprint, one file per request.
    const vehicles="/platform/imports/vehicles";
    const vehicleRows=[["name","registration_number","make"],["Excel Van","XL-001","Generic"],["Excel Truck","XL-002",""]];
    const xlsxPreview=await request(vehicles+"/preview","POST",{tenantId:owner.id,xlsx:workbook(vehicleRows)},200);
    const csvPreview=await request(vehicles+"/preview","POST",{tenantId:owner.id,csv:csv(vehicleRows)},200);
    assert.equal(xlsxPreview.canImport,true);
    assert.equal(xlsxPreview.fingerprint,csvPreview.fingerprint);
    await request(vehicles+"/preview","POST",{tenantId:owner.id,csv:csv(vehicleRows),xlsx:workbook(vehicleRows)},400);
    await request(vehicles+"/preview","POST",{tenantId:owner.id},400);
    await request(vehicles+"/preview","POST",{tenantId:owner.id,xlsx:workbook([["name"],["X"]],{macro:true})},400);
    const vehicleJob=await request(vehicles,"POST",{tenantId:owner.id,xlsx:workbook(vehicleRows),idempotencyKey:"wc10-vehicle-key-0001",fingerprint:xlsxPreview.fingerprint},201);
    assert.equal(vehicleJob.summary.created,2);

    // Combined rollout view: dependency order, states, partial completion, retry eligibility, errors, scope, history.
    const gpsJob=await one(`INSERT INTO import_jobs(entity,source_format,idempotency_key,fingerprint,platform_admin_id,row_count,succeeded_count,failed_count,status)
      VALUES ('gps_devices','csv','wc10-rollout-key-0001',$1,$2,2,0,1,'completed_with_errors') RETURNING id`,["a".repeat(64),admin.id]);
    await pool.query(`INSERT INTO import_job_rows(job_id,row_number,row_values,status,attempts,error) VALUES ($1,2,'{}','failed',1,'Synthetic provider refusal'),($1,3,'{}','pending',0,NULL)`,[gpsJob.id]);
    await request(imports+"/rollout?unknown=1","GET",undefined,400);
    const all=await request(imports+"/rollout","GET",undefined,200);
    assert.deepEqual(all.order,["customers","sims","gps_devices","sim_assignments","vehicles","drivers","geofences","alert_rules","users","tracking_subscriptions"]);
    const stage=(view,entity)=>view.stages.find(item=>item.entity===entity);
    assert.deepEqual([stage(all,"gps_devices").state,stage(all,"gps_devices").failed,stage(all,"gps_devices").pending,stage(all,"gps_devices").retryable],["partial",1,1,1]);
    assert.equal(stage(all,"gps_devices").recentErrors[0].error,"Synthetic provider refusal");
    assert.match(stage(all,"vehicles").dependencyWarning,/GPS devices/);
    assert.match(stage(all,"vehicles").connectivity,/depend on the GPS provider/);
    assert.ok(stage(all,"geofences").succeeded>=2);
    assert.ok(all.history.some(item=>item.kind==="vehicle_import"&&item.id===vehicleJob.id));
    assert.equal(all.summary.rows,all.stages.reduce((sum,item)=>sum+(item.total??0),0));
    const scoped=await request(imports+"/rollout?tenantId="+owner.id,"GET",undefined,200);
    assert.deepEqual([stage(scoped,"sims").state,stage(scoped,"geofences").state,stage(scoped,"vehicles").succeeded],["outside_customer_scope","complete",2]);
    assert.ok(scoped.history.every(item=>item.customer?.id===String(owner.id)));
    // Resellers: their own jobs and customer-scoped types only; another customer is not found.
    const dealerView=await (await call("/reseller/imports/jobs/rollout",resellerToken)).json();
    assert.equal(dealerView.order.includes("sims"),false);
    assert.equal(dealerView.stages.some(item=>item.recentErrors?.some(error=>error.error==="Synthetic provider refusal")),false);
    assert.equal((await call("/reseller/imports/jobs/rollout?tenantId="+owner.id,resellerToken)).status,404);
    assert.equal((await call(imports+"/rollout",null)).status,401);
  });
});
