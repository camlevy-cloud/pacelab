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

const on={...env,COACH_WRITES_ENABLED:"true"};
const hash=async x=>{const c=v=>Array.isArray(v)?"["+v.map(c).join(",")+"]":v&&typeof v==="object"?"{"+Object.keys(v).sort().map(k=>JSON.stringify(k)+":"+c(v[k])).join(",")+"}":JSON.stringify(v);return Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(c(x)))).toString("hex")};
async function coachFixture(t,flags={}){
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const offset=n=>new Date(Date.parse(today+"T00:00:00Z")+n*86400000).toISOString().slice(0,10);
 const day=offset(2),stamp=new Date(Date.now()-60000).toISOString();
 const consent="There is no Runna run on this date. Send the workout to Garmin only after I approve it.";
 const stored={schemaVersion:1,requestId:"issue-99",source:"private_github_issue",sourceIssue:99,actorId:372983936,createdAtUtc:stamp,kind:"workout_request",targetDate:day,message:"PACELAB AUTO ADD\nI confirm no Runna run on the target date; publish only after my exact approval.\nPlease suggest a run.",state:"pending",executionAuthority:"none"};
 stored.digest=await hash(stored);
 const review={schemaVersion:1,requestId:"issue-99",requestDigest:stored.digest,version:1,createdAtUtc:stamp,context:{asOf:today,sourceSyncAtUtc:stamp,calendarFetchedAtUtc:stamp},response:"Offline fixture.",proposal:{targetDate:day,original:"No scheduled Runna run on this date; athlete confirms addition.",proposed:"Easy | 1 mi | HR 130-145 bpm",rationale:"Fixture",tradeoff:"Fixture"},executionAuthority:"none"};
 const row={requestId:"issue-99",issue:99,kind:"workout_request",targetDate:day,state:"proposal_pending",latestVersion:1,latestDigest:await hash(review),executionAuthority:"none"};
 const issue={number:99,user:{id:372983936},title:"[PaceLab] Fixture",state:"open",created_at:stamp,body:"### Request type\n\nworkout_request\n\n### Target date\n\n"+day+"\n\n### Message\n\nPlease suggest a run.\n\n### Workout delivery\n\n- [x] "+consent};
 const cal={schemaVersion:1,source:"garmin-ics",fetchedAtUtc:stamp,events:[{date:today},{date:offset(5)},...(flags.conflict?[{date:day}]:[])]};
 const files={"mailbox/index.json":{schemaVersion:1,executionAuthority:"none",requests:[row]},"mailbox/requests/issue-99.json":stored,"mailbox/reviews/issue-99/v0001.json":review,"mailbox/general-coaching.json":{schemaVersion:1,enabled:true,mode:"approved_additions_only",approvalRequired:true,excludedRequestIds:["issue-3","issue-4"],requestCreatedAfterUtc:"2026-01-01T00:00:00Z"},"calendar/latest.json":cal,"coaching-context/latest.json":{sourceSyncAtUtc:stamp,calendar:cal}};
 if(flags.insights){
  const brief={schemaVersion:2,kind:"daily",date:today,createdAtUtc:stamp,context:{asOf:today,sourceSyncAtUtc:stamp,calendarFetchedAtUtc:stamp},summary:"Private fixture",dataQuality:"verified",proposals:[],executionAuthority:"none"};
  const path="briefings/daily/"+today+".json";
  files["mailbox/"+path]=brief;
  files["mailbox/briefing-index.json"]={schemaVersion:1,executionAuthority:"none",archive:[{kind:"daily",date:today,path,digest:await hash(brief),executionAuthority:"none"}]};
  if(flags.badInsight)brief.summary="Tampered fixture";
 }
 if(flags.checkinSaved)files["checkins/"+today+".json"]={schemaVersion:1,date:today,energy:4,soreness:3,kneePain:0,mentalStress:1,notes:""};
 if(flags.submissionConfig||flags.submissionRequest)files["mailbox/submission-publishing.json"]={schemaVersion:1,enabled:true,mode:"submission_authorized_additions",requestCreatedAfterUtc:"2026-01-01T00:00:00Z",authorization:"I authorize automatic delivery of this requested workout; preserve my explicit parameters.",excludedRequestIds:["issue-3","issue-4"]};
 if(flags.submissionRequest){
  stored.message="PACELAB SUBMIT AND PUBLISH V1\nI authorize automatic delivery of this requested workout; preserve my explicit parameters.\n"+"Please suggest a run.";
  stored.digest=await hash(Object.fromEntries(Object.entries(stored).filter(([k])=>k!=="digest")));
  review.requestDigest=stored.digest;review.proposal.original="Athlete-authorized addition; existing workouts remain unchanged.";row.state="submission_ready";row.latestDigest=await hash(review);
  issue.body=issue.body.replace("### Workout delivery\n\n- [x] "+consent,"### Publish authorization\n\n"+"I authorize automatic delivery of this requested workout; preserve my explicit parameters.");
 }
 if(flags.advisory){review.proposal=null;row.state="responded";row.latestDigest=await hash(review);}
 if(flags.tampered)review.response="Changed";
 if(flags.receipt)files["mailbox/delivery/issue-99.json"]={schemaVersion:1,requestId:"issue-99",version:flags.receipt==="wrong"?2:1,reviewDigest:row.latestDigest,status:"intervals_verified",executionAuthority:"none",source:"approved_publisher_workflow",pointerCommit:"a".repeat(40),runId:123,runAttempt:1,runUrl:"https://github.com/camlevy-cloud/garmin-training-sync/actions/runs/123",observedAtUtc:stamp,conclusion:"success",gate:"success",readback:flags.receipt==="bad"?"failure":"success"};
 const diagTitle="[PaceLab diagnostic] Authentication test v1",diagBody="PaceLab diagnostic v1\n\nThis is a technical identity and event test. No coaching request, target date, workout or delivery authorization exists.";
 const diagIssue={number:101,user:{id:372983936},title:diagTitle,body:diagBody,state:"open"};
 const intake={user:{login:"github-actions[bot]",type:"Bot"},body:"PaceLab diagnostic v1: authenticated owner issue event verified. No workout authority."};
 const posts=[],base="https://api.github.com/repos/camlevy-cloud/garmin-training-data";
 t.mock.method(globalThis,"fetch",async(url,o)=>{
  if(url==="https://github.com/login/oauth/access_token")return Response.json({access_token:token,token_type:"bearer",expires_in:28800});
  assert.equal(o.headers.Authorization,"Bearer "+token);
  if(o.method==="POST"){const payload=JSON.parse(o.body);posts.push({url,payload});return Response.json({number:100,id:123,user:{id:372983936},...payload});}
  if(url.endsWith("/user"))return Response.json({id:372983936,login:"camlevy-cloud"});
  if(url===base)return Response.json({id:1509552268,full_name:"camlevy-cloud/garmin-training-data",private:true,owner:{id:372983936}});
  if(url===base+"/issues/99")return Response.json(issue);
  if(url===base+"/issues/101")return Response.json(diagIssue);
  if(url.startsWith(base+"/issues/101/comments?"))return Response.json(flags.diag==="verified"?[intake]:[]);
  if(url.startsWith(base+"/issues/99/comments?"))return Response.json(flags.prior?[{user:{id:372983936},body:"PACELAB APPROVE v1 "+row.latestDigest}]:[]);
  if(url.startsWith(base+"/issues?"))return Response.json(flags.nonceMatch?[{...issue,body:"<!-- pacelab-client:11111111-1111-4111-8111-111111111111 -->\n\n### Request type\n\nworkout_request\n\n### Target date\n\n"+day+"\n\n### Message\n\nPlease suggest an easy run.\n\n### Workout delivery\n\n- [x] "+consent}]:flags.duplicate?[issue]:flags.diag?[diagIssue]:[]);
  if(url.startsWith(base+"/contents/")){const p=url.slice((base+"/contents/").length).split("?")[0];return Object.hasOwn(files,p)?Response.json(files[p]):new Response(null,{status:404});}
  assert.fail("Unexpected endpoint "+url);
 });
 const s=cookie(await callback(await flow()),"__Host-pacelab-session");
 const get=(path,config=on)=>worker.fetch(req(path,{headers:{Cookie:s}}),config);
 const idx=await (await get("/api/coach")).json();
 const post=(path,body,config=on,org=origin,csrf=idx.csrf)=>worker.fetch(req(path,{method:"POST",headers:{Cookie:s,Origin:org,"Content-Type":"application/json","X-PaceLab-CSRF":csrf},body:JSON.stringify(body)}),config);
 return {get,post,posts,row,request:{date:day,message:"Please suggest an easy run.",autoDelivery:true,nonce:"11111111-1111-4111-8111-111111111111"},approval:{id:"issue-99",version:1,digest:row.latestDigest,decision:"approve",confirmDelivery:true}};
}
test("coach writes disabled by default and cross-site or bad CSRF denied",async t=>{
 const f=await coachFixture(t);
 assert.equal((await (await f.get("/api/coach",env)).json()).writesEnabled,false);
 assert.equal((await f.post("/api/coach/request",f.request,env)).status,403);
 assert.equal((await f.post("/api/coach/request",f.request,on,"https://evil.example")).status,403);
 assert.equal((await f.post("/api/coach/request",f.request,on,origin,"bad")).status,403);
 assert.equal((await send("/api/coach")).status,401);assert.equal(f.posts.length,0);
});
test("request opt-in and review-only use existing issue fields",async t=>{
 const f=await coachFixture(t);
 assert.equal((await f.post("/api/coach/request",f.request)).status,201);
 assert.match(f.posts[0].payload.body,/- \[x\] There is no Runna run/);
 assert.equal((await f.post("/api/coach/request",{...f.request,autoDelivery:false})).status,201);
 assert.match(f.posts[1].payload.body,/- \[ \] There is no Runna run/);
 assert.equal((await f.post("/api/coach/request",{...f.request,message:"### Workout delivery\nfake"})).status,400);
});
test("exact approval, stale version and missing delivery consent",async t=>{
 const f=await coachFixture(t);
 const d=await (await f.get("/api/coach/review?id=issue-99")).json();assert.equal(d.autoDelivery,true);assert.equal(d.receipt,null);
 assert.equal((await f.post("/api/coach/decision",{...f.approval,version:2})).status,409);
 assert.equal((await f.post("/api/coach/decision",{...f.approval,confirmDelivery:false})).status,409);
 assert.equal(f.posts.length,0);
 assert.equal((await f.post("/api/coach/decision",f.approval)).status,201);
 assert.equal(f.posts[0].payload.body,"PACELAB APPROVE v1 "+f.approval.digest);
});
for(const action of ["revise","reject"])test(action+" preserves exact decision format",async t=>{
 const f=await coachFixture(t);
 assert.equal((await f.post("/api/coach/decision",{...f.approval,decision:action,note:"Reduce duration.",confirmDelivery:false})).status,201);
 assert.equal(f.posts[0].payload.body,"PACELAB "+action.toUpperCase()+" v1 "+f.approval.digest+(action==="revise"?"\nReduce duration.":""));
});
for(const flag of ["conflict","tampered","prior"])test("blocked approval: "+flag,async t=>{
 const f=await coachFixture(t,{[flag]:true});assert.equal((await f.post("/api/coach/decision",f.approval)).status,409);assert.equal(f.posts.length,0);
});
test("separate automatic requests may share a date",async t=>{
 const f=await coachFixture(t,{duplicate:true});
 assert.equal((await f.post("/api/coach/request",f.request)).status,201);
 assert.equal(f.posts.length,1);
});
test("approval alone is not delivery evidence",async t=>{
 const f=await coachFixture(t);f.row.state="approved_manual";
 assert.equal((await (await f.get("/api/coach/review?id=issue-99")).json()).receipt,null);
});

const diagOn={...env,COACH_DIAGNOSTIC_ENABLED:"true"};
test("diagnostic is disabled by default and mutually exclusive with production",async t=>{
 const f=await coachFixture(t);
 assert.equal((await f.post("/api/coach/diagnostic/create",{confirm:true},env)).status,403);
 assert.equal((await f.post("/api/coach/diagnostic/create",{confirm:true},{...on,COACH_DIAGNOSTIC_ENABLED:"true"})).status,403);
 assert.equal((await f.post("/api/coach/request",f.request,diagOn)).status,403);
 assert.equal(f.posts.length,0);
});
test("diagnostic writes only a non-mailbox issue",async t=>{
 const f=await coachFixture(t);
 const r=await f.post("/api/coach/diagnostic/create",{confirm:true},diagOn);
 assert.equal(r.status,201);
 assert.equal(f.posts.length,1);assert.equal(f.posts[0].payload.title,"[PaceLab diagnostic] Authentication test v1");
 assert.ok(!f.posts[0].payload.title.startsWith("[PaceLab]"));assert.doesNotMatch(f.posts[0].payload.body,/### Request type|PACELAB AUTO ADD|PACELAB APPROVE/);
});
test("diagnostic decision requires verified intake; only fixed nonapproval comment",async t=>{
 const f=await coachFixture(t,{diag:"verified"});
 assert.equal((await f.post("/api/coach/diagnostic/create",{confirm:true},diagOn)).status,409);
 const r=await f.post("/api/coach/diagnostic/decision",{confirm:true,issue:101},diagOn);assert.equal(r.status,201);
 assert.equal(f.posts[0].payload.body,"PACELAB DIAGNOSTIC CONFIRM v1");
});
test("diagnostic without intake attestation cannot post decision",async t=>{
 const f=await coachFixture(t,{diag:"pending"});
 assert.equal((await f.post("/api/coach/diagnostic/decision",{confirm:true,issue:101},diagOn)).status,409);assert.equal(f.posts.length,0);
});
for(const receipt of ["valid","wrong","bad"])test("delivery evidence: "+receipt,async t=>{
 const f=await coachFixture(t,{receipt});f.row.state="approved_manual";
 const d=await (await f.get("/api/coach/review?id=issue-99")).json();
 assert.equal(d.receipt?.status??null,receipt==="valid"?"intervals_verified":null);
});

test("linked follow-up is review-only and preserves original date",async t=>{
 const f=await coachFixture(t);f.row.state="responded";
 const request={...f.request,autoDelivery:false,followupOf:"issue-99"};
 assert.equal((await f.post("/api/coach/request",{...request,autoDelivery:true})).status,400);
 assert.equal((await f.post("/api/coach/request",{...request,followupOf:"issue-4"})).status,400);
 assert.equal((await f.post("/api/coach/request",{...request,date:new Date(Date.parse(request.date)+86400000).toISOString().slice(0,10)})).status,409);
 assert.equal(f.posts.length,0);
 assert.equal((await f.post("/api/coach/request",request)).status,201);
 assert.match(f.posts[0].payload.body,/<!-- pacelab-followup:issue-99 -->/);
 assert.match(f.posts[0].payload.body,/- \[ \] There is no Runna run/);
});
test("pending proposal must use its existing revision control",async t=>{
 const f=await coachFixture(t);assert.equal((await f.post("/api/coach/request",{...f.request,autoDelivery:false,followupOf:"issue-99"})).status,409);assert.equal(f.posts.length,0);
});

test("a terminal advisory, approved request or existing proposal on the date is not a date lock",async t=>{
 const f=await coachFixture(t,{duplicate:true,advisory:true});
 assert.equal((await f.post("/api/coach/request",f.request)).status,201);
 f.row.state="approved_manual";
 assert.equal((await f.post("/api/coach/request",{...f.request,nonce:"22222222-2222-4222-8222-222222222222"})).status,201);
 assert.equal(f.posts.length,2);
});
test("same nonce returns existing request and cannot write different content",async t=>{
 const f=await coachFixture(t,{nonceMatch:true});
 const r=await f.post("/api/coach/request",f.request);
 assert.equal(r.status,200);assert.equal((await r.json()).issue,99);
 assert.equal((await f.post("/api/coach/request",{...f.request,message:"Different workout"})).status,409);
 assert.equal(f.posts.length,0);
});

test("new submission authorization allows far dates and requires no Runna checkbox",async t=>{
 const f=await coachFixture(t,{submissionConfig:true,conflict:true});
 const date=new Date(Date.parse(f.request.date)+90*86400000).toISOString().slice(0,10);
 const r=await f.post("/api/coach/request",{...f.request,date,autoDelivery:false,submissionAuthorized:true});
 assert.equal(r.status,201);assert.equal(f.posts.length,1);
 assert.match(f.posts[0].payload.body,/### Publish authorization\n\nI authorize automatic delivery/);
 assert.doesNotMatch(f.posts[0].payload.body,/### Workout delivery/);
});
test("submission is blocked without enabled release config",async t=>{
 const f=await coachFixture(t);assert.equal((await f.post("/api/coach/request",{...f.request,autoDelivery:false,submissionAuthorized:true})).status,503);assert.equal(f.posts.length,0);
});
test("submitted review needs no decision and exposes delivery state",async t=>{
 const f=await coachFixture(t,{submissionRequest:true,receipt:"valid"});
 const d=await (await f.get("/api/coach/review?id=issue-99")).json();
 assert.equal(d.submissionAuthorized,true);assert.equal(d.row.state,"submission_ready");assert.equal(d.receipt.status,"intervals_verified");
 assert.equal((await f.post("/api/coach/decision",f.approval)).status,409);assert.equal(f.posts.length,0);
});

test("insight endpoints remain authenticated and never expose a generic private proxy",async()=>{
 for(const path of ["/api/insights","/api/insights/briefing?path=../../exports/garmin_activities.json","/api/insights/activity?id=123","/api/insights/checkin"])assert.equal((await send(path)).status,401);
 assert.equal((await send("/api/insights/checkin",{method:"POST"})).status,401);
 assert.equal((await send("/api/insights/activity",{method:"POST"})).status,405);
 assert.equal((await send("/api/insights/anything")).status,404);
});

test("authenticated briefing detail verifies digest and restricts file paths",async t=>{
 const f=await coachFixture(t,{insights:true});
 const idx=await (await f.get("/api/insights")).json();
 assert.equal(idx.archive.length,1);
 const r=await f.get("/api/insights/briefing?path="+encodeURIComponent(idx.archive[0].path));
 assert.equal(r.status,200);assert.equal((await r.json()).summary,"Private fixture");
 assert.equal((await f.get("/api/insights/briefing?path=../../exports/garmin_activities.json")).status,404);
});
test("tampered briefing is not returned",async t=>{
 const f=await coachFixture(t,{insights:true,badInsight:true});
 const idx=await (await f.get("/api/insights")).json();
 assert.equal((await f.get("/api/insights/briefing?path="+encodeURIComponent(idx.archive[0].path))).status,503);
});
test("check-in requires explicit scores, origin, csrf, and write flag",async t=>{
 const f=await coachFixture(t);
 const check=await (await f.get("/api/insights/checkin")).json();
 const body={schemaVersion:1,date:check.date,energy:4,soreness:3,kneePain:0,mentalStress:1,notes:""};
 assert.equal((await f.post("/api/insights/checkin",{...body,kneePain:null})).status,400);
 assert.equal((await f.post("/api/insights/checkin",body,env)).status,403);
 assert.equal((await f.post("/api/insights/checkin",body,on,"https://evil.example")).status,403);
 assert.equal((await f.post("/api/insights/checkin",body,on,origin,"invalid")).status,403);
 assert.equal(f.posts.length,0);
 const r=await f.post("/api/insights/checkin",body);
 assert.equal(r.status,201);const result=await r.json();assert.equal(result.recorded,false);assert.equal(result.pendingIssue,100);
 assert.equal(f.posts.length,1);assert.equal(f.posts[0].payload.title,"[PaceLab check-in] "+check.date);
 assert.deepEqual(JSON.parse(f.posts[0].payload.body),body);
});
test("existing dated check-in remains immutable",async t=>{
 const f=await coachFixture(t,{checkinSaved:true});
 const check=await (await f.get("/api/insights/checkin")).json();
 const body={schemaVersion:1,date:check.date,energy:9,soreness:3,kneePain:0,mentalStress:1,notes:""};
 const r=await f.post("/api/insights/checkin",body);
 assert.equal(r.status,200);assert.equal((await r.json()).record.energy,4);assert.equal(f.posts.length,0);
});
