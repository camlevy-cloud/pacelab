import test from "node:test";
import assert from "node:assert/strict";
import worker from "./worker.mjs";
const origin="https://pacelab.camlevy.workers.dev";
const env={GITHUB_CLIENT_ID:"fixture_client_id",GITHUB_CLIENT_SECRET:"fixture_secret_not_real_12345",SESSION_SECRET:Buffer.alloc(32,7).toString("base64")};
const req=(path,options={})=>new Request(origin+path,options);
const token="ghu_fixture_not_real";
const cookie=(r,name)=>r.headers.getSetCookie().find(v=>v.startsWith(name+"="))?.split(";")[0];
const send=(path,opts)=>worker.fetch(req(path,opts),env);
async function flow(){
 const r=await send("/auth/start");
 assert.equal(r.status,303);
 const u=new URL(r.headers.get("location"));
 assert.equal(u.origin,"https://github.com");
 assert.equal(u.searchParams.get("code_challenge_method"),"S256");
 assert.equal(u.searchParams.get("redirect_uri"),origin+"/auth/callback");
 return {state:u.searchParams.get("state"),oauth:cookie(r,"__Host-pacelab-oauth"),challenge:u.searchParams.get("code_challenge")};
}
const callback=(f,state=f.state)=>send("/auth/callback?code=fixture&state="+state,{headers:{Cookie:f.oauth}});
function mock(t,{wrongUser=false,publicRepo=false,nonExpiring=false,readFail=false}={}){
 const calls=[];
 t.mock.method(globalThis,"fetch",async(url,opts)=>{
  calls.push([url,opts]);
  if(url==="https://github.com/login/oauth/access_token"){
   assert.equal(opts.method,"POST");assert.equal(opts.body.get("repository_id"),"1509552268");
   assert.ok(opts.body.get("code_verifier"));
   return Response.json({access_token:token,token_type:"bearer",...(nonExpiring?{}:{expires_in:28800}),refresh_token:"never-retain-fixture"});
  }
  assert.equal(opts.method,"GET");assert.equal(opts.headers.Authorization,"Bearer "+token);
  if(url.endsWith("/user"))return Response.json({id:wrongUser?1:372983936,login:"camlevy-cloud"});
  if(url.endsWith("/repos/camlevy-cloud/garmin-training-data"))return Response.json({id:1509552268,full_name:"camlevy-cloud/garmin-training-data",private:!publicRepo,owner:{id:372983936}});
  if(url.endsWith("/contents/pacelab/dashboard.json?ref=pacelab-dashboard"))return Response.json({schemaVersion:1,privateFixture:true});
  if(url.endsWith("/contents/mailbox/index.json?ref=main"))return readFail?new Response(null,{status:403}):Response.json({schemaVersion:1,executionAuthority:"none",requests:[{private:"DO NOT DISPLAY"}]});
  assert.fail("Unexpected endpoint");
 });
 return calls;
}
test("anonymous page is private and rejects unknown and write routes",async()=>{
 const r=await send("/");assert.match(await r.text(),/Sign in with GitHub/);
 assert.match(r.headers.get("cache-control"),/no-store/);
 assert.equal((await send("/api/approve",{method:"POST"})).status,405);
 assert.equal((await send("/api/data")).status,404);
 assert.equal((await send("/api/dashboard")).status,401);
 assert.equal((await worker.fetch(new Request("https://wrong.example/"),env)).status,404);
});
test("valid OAuth, owner and private mailbox; protected session and logout",async t=>{
 const calls=mock(t),f=await flow(),r=await callback(f);
 assert.equal(r.status,303);assert.equal(r.headers.get("location"),"/");
 const verifier=calls[0][1].body.get("code_verifier");
 assert.equal(Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier))).toString("base64url"),f.challenge);
 const s=cookie(r,"__Host-pacelab-session");
 assert.ok(s);assert.ok(!s.includes(token));assert.ok(!s.includes("never-retain"));
 assert.match(r.headers.getSetCookie().join(";"),/HttpOnly/);
 const p=await send("/",{headers:{Cookie:s}}),html=await p.text();
 assert.match(html,/Requests in private index: 1/);assert.ok(!html.includes(token));assert.ok(!html.includes("DO NOT DISPLAY"));
 const data=await send("/api/dashboard",{headers:{Cookie:s}});assert.equal(data.status,200);assert.match(data.headers.get("cache-control"),/no-store/);assert.deepEqual(await data.json(),{schemaVersion:1,privateFixture:true});
 const tampered=s.slice(0,-4)+"ABCD";
 const bad=await send("/",{headers:{Cookie:tampered}});assert.match(await bad.text(),/Sign in with GitHub/);
 assert.equal((await send("/auth/logout",{method:"POST",headers:{Origin:"https://evil.example",Cookie:s}})).status,403);
 const csrf=html.match(/name="csrf" value="([^"]+)"/)[1];
 assert.equal((await send("/auth/logout",{method:"POST",headers:{Origin:origin,Cookie:s},body:new URLSearchParams({csrf:"wrong"})})).status,403);
 const out=await send("/auth/logout",{method:"POST",headers:{Origin:origin,Cookie:s},body:new URLSearchParams({csrf})});
 assert.equal(out.status,303);assert.match(out.headers.getSetCookie().join(";"),/Max-Age=0/);
});
test("mismatched or absent OAuth state never contacts GitHub",async t=>{
 const calls=mock(t),f=await flow();assert.equal((await callback(f,"bad")).status,400);
 assert.equal((await send("/auth/callback?code=x&state=y")).status,400);assert.equal(calls.length,0);
});
for(const [label,flags] of [["wrong owner",{wrongUser:true}],["public repository",{publicRepo:true}],["non-expiring token",{nonExpiring:true}],["missing mailbox access",{readFail:true}]]){
 test(label+" fails closed",async t=>{
  mock(t,flags);const r=await callback(await flow());
  assert.equal(r.status,503);assert.ok(!r.headers.getSetCookie().some(v=>v.startsWith("__Host-pacelab-session=")&&!v.startsWith("__Host-pacelab-session=;")));
  assert.ok(!(await r.text()).includes(token));
 });
}
test("missing or malformed secret fails closed",async()=>{
 assert.equal((await worker.fetch(req("/"),{})).status,503);
 assert.equal((await worker.fetch(req("/"),{...env,SESSION_SECRET:"bad"})).status,503);
});

test("expired flow cannot exchange code",async t=>{
 const calls=mock(t),f=await flow();
 const future=Date.now()+601000;t.mock.method(Date,"now",()=>future);
 assert.equal((await callback(f)).status,400);assert.equal(calls.length,0);
});
