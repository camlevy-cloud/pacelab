// PaceLab authenticated coaching interface. Writes disabled unless explicitly configured.
const ORIGIN = "https://pacelab.camlevy.workers.dev";
const CALLBACK = ORIGIN + "/auth/callback";
const REPO = "camlevy-cloud/garmin-training-data";
const REPO_ID = 1509552268;
const OWNER_ID = 372983936;
const STATE = "__Host-pacelab-oauth";
const SESSION = "__Host-pacelab-session";
const TTL = 3600;
const ASSETS = {}; // Filled only by the public-code build; never contains athlete records.
const DASHBOARD_PATH="/repos/"+REPO+"/contents/pacelab/dashboard.json?ref=pacelab-dashboard";
const enc = new TextEncoder();
const dec = new TextDecoder();
const now = () => Math.floor(Date.now()/1000);
const b64 = b => btoa(String.fromCharCode(...b)).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
const unb64 = s => Uint8Array.from(atob(s.replaceAll("-","+").replaceAll("_","/")), c=>c.charCodeAt(0));
const random = () => b64(crypto.getRandomValues(new Uint8Array(32)));
const headers = () => new Headers({
  "Cache-Control":"private, no-store, max-age=0",
  "Pragma":"no-cache",
  "Referrer-Policy":"no-referrer",
  "X-Content-Type-Options":"nosniff",
  "X-Frame-Options":"DENY",
  "Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  "Permissions-Policy":"camera=(), microphone=(), geolocation=()",
  "Strict-Transport-Security":"max-age=31536000"
});
function cookie(name,value,age) {
  return name+"="+value+"; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age="+age;
}
function readCookie(req,name) {
  const matches=(req.headers.get("Cookie")||"").split(";").map(x=>x.trim()).filter(x=>x.startsWith(name+"="));
  return matches.length===1?matches[0].slice(name.length+1):"";
}
async function key(env) {
  const raw=unb64(env.SESSION_SECRET||"");
  if(raw.length!==32) throw Error("bad key");
  return crypto.subtle.importKey("raw",raw,"AES-GCM",false,["encrypt","decrypt"]);
}
async function seal(env,purpose,value) {
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const data=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc.encode(ORIGIN+"|"+purpose+"|v1")},await key(env),enc.encode(JSON.stringify(value))));
  return b64(new Uint8Array([...iv,...data]));
}
async function unseal(env,purpose,value) {
  if(!value||value.length>3500||!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const data=unb64(value);
    const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:data.slice(0,12),additionalData:enc.encode(ORIGIN+"|"+purpose+"|v1")},await key(env),data.slice(12));
    const p=JSON.parse(dec.decode(plain));
    return Number.isInteger(p.exp)&&p.exp>now()?p:null;
  } catch {return null;}
}
function response(body,status=200,cookies=[]) {
  const h=headers();
  h.set("Content-Type","text/html; charset=utf-8");
  for(const c of cookies)h.append("Set-Cookie",c);
  return new Response(body,{status,headers:h});
}
function redirect(location,cookies=[]) {
  const h=headers();h.set("Location",location);
  for(const c of cookies)h.append("Set-Cookie",c);
  return new Response(null,{status:303,headers:h});
}
function asset(path) {
  const entry=Object.hasOwn(ASSETS,path)?ASSETS[path]:null;
  if(!entry)return response("Not found",404);
  const h=headers();
  h.set("Content-Type",entry.type);
  h.set("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
  return new Response(entry.binary?unb64(entry.data):entry.data,{headers:h});
}
function apiError(status,message) {
  const h=headers();h.set("Content-Type","application/json; charset=utf-8");
  return new Response(JSON.stringify({error:message}),{status,headers:h});
}
async function dashboard(token) {
  const r=await fetch("https://api.github.com"+DASHBOARD_PATH,{method:"GET",redirect:"error",cache:"no-store",headers:{
    "Authorization":"Bearer "+token,"Accept":"application/vnd.github.raw+json","User-Agent":"PaceLab-private-dashboard","X-GitHub-Api-Version":"2026-03-10"
  }});
  if(!r.ok||!r.body)return apiError(503,"Validated dashboard snapshot unavailable.");
  const h=headers();h.set("Content-Type","application/json; charset=utf-8");
  return new Response(r.body,{status:200,headers:h});
}
function escape(s) {
  return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
}
function page(title,body,status=200,cookies=[]) {
  return response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PaceLab | '+escape(title)+'</title><style>:root{color-scheme:light dark;font-family:system-ui,sans-serif}body{margin:0;background:#f1f5f2;color:#18352b}main{max-width:500px;margin:auto;padding:30px 20px}section{border:1px solid #d9e4dc;background:white;border-radius:20px;padding:24px;margin:20px 0}h1{font-size:30px;letter-spacing:-1px}p{line-height:1.55}a,button{display:block;background:#167755;color:white;text-decoration:none;border:0;border-radius:10px;padding:13px 18px;text-align:center;font:inherit;font-weight:650;cursor:pointer}small{color:#52665b}@media(prefers-color-scheme:dark){body{background:#101c18;color:#edf5ef}section{background:#1c2b24;border-color:#38483d}small{color:#a8bbaf}}</style><main><small>PACELAB / AUTHENTICATION PROTOTYPE</small><h1>'+escape(title)+'</h1><section>'+body+'</section><small>Private dashboard. No direct Garmin access; coaching controls may be disabled.</small></main></html>',status,cookies);
}
const clearState=()=>cookie(STATE,"",0);
const clearSession=()=>cookie(SESSION,"",0);
function signin(message="Sign in with your GitHub account to verify private repository access.",status=200,cookies=[]) {
  return page("Your private training space", "<p>"+escape(message)+'</p><a href="/auth/start">Sign in with GitHub</a>',status,cookies);
}
async function github(token,path,accept="application/vnd.github+json") {
  // Only hard-coded endpoints are passed here; no user-controlled proxy or redirects.
  const r=await fetch("https://api.github.com"+path,{method:"GET",redirect:"error",cache:"no-store",headers:{
    "Authorization":"Bearer "+token,"Accept":accept,"User-Agent":"PaceLab-auth-prototype","X-GitHub-Api-Version":"2026-03-10"
  }});
  if(!r.ok) throw new Error("GitHub read failed");
  return r.json();
}
async function verify(token) {
  const user=await github(token,"/user");
  if(user.id!==OWNER_ID||user.login!=="camlevy-cloud") throw Error("Account not permitted");
  const repo=await github(token,"/repos/"+REPO);
  if(repo.id!==REPO_ID||repo.full_name!==REPO||repo.private!==true||repo.owner?.id!==OWNER_ID) throw Error("Repository not permitted");
  const index=await github(token,"/repos/"+REPO+"/contents/mailbox/index.json?ref=main","application/vnd.github.raw+json");
  if(index.schemaVersion!==1||index.executionAuthority!=="none"||!Array.isArray(index.requests))throw Error("Mailbox not verified");
  return {login:user.login,count:index.requests.length};
}

const COACH_BASE="/repos/"+REPO;
const MARKER="PACELAB AUTO ADD";
const CONSENT="I confirm no Runna run on the target date; publish only after my exact approval.";
const FORM_CONSENT="There is no Runna run on this date. Send the workout to Garmin only after I approve it.";
const ORIGINAL="No scheduled Runna run on this date; athlete confirms addition.";
const EXCLUDED=new Set(["issue-3","issue-4"]);
const SHA=/^[a-f0-9]{64}$/;
const ID=/^issue-([1-9]\d{0,11})$/;
const enabled=env=>env.COACH_WRITES_ENABLED==="true";
const plain=x=>x&&typeof x==="object"&&!Array.isArray(x);
const dateOK=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+"T00:00:00Z"))&&new Date(x+"T00:00:00Z").toISOString().slice(0,10)===x;
const eastern=()=>{const p=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()).map(x=>[x.type,x.value]));return p.year+"-"+p.month+"-"+p.day;};
const days=(a,b)=>(Date.parse(b+"T00:00:00Z")-Date.parse(a+"T00:00:00Z"))/86400000;
const fresh=x=>typeof x==="string"&&Number.isFinite(Date.parse(x))&&Date.now()-Date.parse(x)>=0&&Date.now()-Date.parse(x)<=86400000;
const canonical=x=>Array.isArray(x)?"["+x.map(canonical).join(",")+"]":plain(x)?"{"+Object.keys(x).sort().map(k=>JSON.stringify(k)+":"+canonical(x[k])).join(",")+"}":JSON.stringify(x);
async function digest(x){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(canonical(x))))).map(v=>v.toString(16).padStart(2,"0")).join("");}
const coachJSON=(value,status=200)=>{const h=headers();h.set("Content-Type","application/json; charset=utf-8");return new Response(JSON.stringify(value),{status,headers:h});};
class CoachError extends Error{constructor(status,message){super(message);this.status=status;}}
function check(ok,message,status=409){if(!ok)throw new CoachError(status,message);}
async function ghCoach(token,path,{method="GET",body,raw=false,missing=false}={}){
  const r=await fetch("https://api.github.com"+COACH_BASE+path,{method,redirect:"error",cache:"no-store",headers:{"Authorization":"Bearer "+token,"Accept":raw?"application/vnd.github.raw+json":"application/vnd.github+json","User-Agent":"PaceLab-coach","X-GitHub-Api-Version":"2026-03-10",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
  if(missing&&r.status===404)return null;
  if(!r.ok)throw new CoachError(503,method==="GET"?"Private coaching records unavailable.":"GitHub did not confirm the write. Check your requests before trying again.");
  return r.json();
}
const record=(token,path,missing=false)=>ghCoach(token,"/contents/"+path+"?ref=main",{raw:true,missing});
const liveIssue=(token,n)=>ghCoach(token,"/issues/"+n);
const rowID=r=>plain(r)&&ID.test(r.requestId)&&r.issue===Number(ID.exec(r.requestId)[1])&&r.executionAuthority==="none";
async function listIndex(token){const idx=await record(token,"mailbox/index.json");check(idx.schemaVersion===1&&idx.executionAuthority==="none"&&Array.isArray(idx.requests),"Mailbox unavailable",503);return idx.requests.filter(rowID);}
function fields(body){
 const out=Object.create(null);
 for(const part of String(body||"").split(/^### /m).slice(1)){
  const i=part.indexOf("\n");const k=(i<0?part:part.slice(0,i)).trim();
  check(!Object.hasOwn(out,k),"Duplicate issue fields");
  out[k]=(i<0?"":part.slice(i+1)).trim();
 }
 return out;
}
const SUBMISSION_CONSENT="I authorize automatic delivery of this requested workout; preserve my explicit parameters.";
const SUBMISSION_PREFIX="PACELAB SUBMIT AND PUBLISH V1\nI authorize automatic delivery of this requested workout; preserve my explicit parameters.\n";
const SUBMISSION_ORIGINAL="Athlete-authorized addition; existing workouts remain unchanged.";
const submitted=m=>typeof m==="string"&&m.startsWith(SUBMISSION_PREFIX);
const submissionConfig=c=>c?.schemaVersion===1&&c.enabled===true&&c.mode==="submission_authorized_additions"&&c.authorization===SUBMISSION_CONSENT&&Array.isArray(c.excludedRequestIds)&&c.excludedRequestIds.join(",")==="issue-3,issue-4"&&Number.isFinite(Date.parse(c.requestCreatedAfterUtc));
const normalized=f=>f["Request type"]==="workout_request"&&f["Publish authorization"]===SUBMISSION_CONSENT&&!Object.hasOwn(f,"Workout delivery")?SUBMISSION_PREFIX+(f.Message||""):f["Request type"]==="workout_request"&&f["Workout delivery"]==="- [x] "+FORM_CONSENT?MARKER+"\n"+CONSENT+"\n"+(f.Message||""):f.Message||"";
const optIn=m=>typeof m==="string"&&m.startsWith(MARKER+"\n"+CONSENT+"\n");
const cleanMessage=m=>optIn(m)||submitted(m)?m.split("\n").slice(2).join("\n"):m;
const synthetic=x=>/\b(synthetic|fictional|imaginary|dry.run|test only)\b/i.test(x||"");
function issueOwner(issue,n){return issue.number===n&&issue.user?.id===OWNER_ID&&!issue.pull_request&&issue.title?.startsWith("[PaceLab]");}
function autoEligible(req,review,cfg){return req.kind==="workout_request"&&optIn(req.message)&&!synthetic(req.message)&&!synthetic(review.response)&&!EXCLUDED.has(req.requestId)&&cfg?.schemaVersion===1&&cfg.enabled===true&&cfg.mode==="approved_additions_only"&&cfg.approvalRequired===true&&Array.isArray(cfg.excludedRequestIds)&&cfg.excludedRequestIds.join(",")==="issue-3,issue-4"&&Date.parse(req.createdAtUtc)>=Date.parse(cfg.requestCreatedAfterUtc)&&review.proposal?.original===ORIGINAL;}
async function loadReview(token,id){
 const match=ID.exec(id);check(match,"Invalid request",400);const n=Number(match[1]);
 const rows=await listIndex(token),row=rows.find(x=>x.requestId===id);check(row,"Request has not reached the mailbox yet.",404);
 const req=await record(token,"mailbox/requests/"+id+".json");
 const {digest:rd,...rest}=req;
 check(req.schemaVersion===1&&req.requestId===id&&req.sourceIssue===n&&req.actorId===OWNER_ID&&req.source==="private_github_issue"&&req.executionAuthority==="none"&&req.state==="pending"&&SHA.test(rd)&&await digest(rest)===rd,"Request integrity could not be verified.");
 const issue=await liveIssue(token,n);
 check(issueOwner(issue,n)&&issue.created_at===req.createdAtUtc,"Request owner mismatch");
 const f=fields(issue.body);
 check(f["Request type"]===req.kind&&(f["Target date"]||null)===req.targetDate&&normalized(f)===req.message,"Request was edited; open GitHub for review.");
 let review=null,decision=null,cfg=null;
 if(row.latestVersion!==null){
  const v=row.latestVersion;check(Number.isInteger(v)&&v>=1&&v<=9999&&SHA.test(row.latestDigest),"Invalid review reference");
  const file="v"+String(v).padStart(4,"0")+".json";
  review=await record(token,"mailbox/reviews/"+id+"/"+file);
  check(review.schemaVersion===1&&review.requestId===id&&review.requestDigest===rd&&review.version===v&&review.executionAuthority==="none"&&await digest(review)===row.latestDigest,"Review integrity could not be verified.");
  decision=await record(token,"mailbox/decisions/"+id+"/"+file,true);
  if(decision)check(decision.requestId===id&&decision.version===v&&decision.reviewDigest===row.latestDigest&&decision.actorId===OWNER_ID&&decision.executionAuthority==="none","Decision integrity could not be verified.");
  cfg=await record(token,"mailbox/general-coaching.json");
 }
 return {row,req,issue,review,decision,cfg};
}
async function eligibleDate(token,date){
 const today=eastern();check(dateOK(date)&&days(today,date)>=1&&days(today,date)<=7,"Automatic delivery is only available tomorrow through seven days ahead.");
 const cal=await record(token,"calendar/latest.json"),ctx=await record(token,"coaching-context/latest.json");
 check(cal.schemaVersion===1&&cal.source==="garmin-ics"&&fresh(cal.fetchedAtUtc)&&fresh(ctx.sourceSyncAtUtc)&&canonical(ctx.calendar)===canonical(cal)&&Array.isArray(cal.events)&&cal.events.length>0,"Current training or calendar data is unavailable. Try review-only.");
 const dates=cal.events.map(e=>e.date).sort();check(dates.every(dateOK)&&date>=dates[0]&&date<=dates.at(-1)&&!dates.includes(date),"Date is outside verified calendar coverage or already has a Runna workout.");
}
async function latestOwnerComments(token,n){
 const out=[];
 for(let p=1;p<=5;p++){
  const rows=await ghCoach(token,"/issues/"+n+"/comments?per_page=100&page="+p);
  check(Array.isArray(rows),"Comments unavailable",503);out.push(...rows);
  if(rows.length<100)return out;
 }
 throw new CoachError(409,"Comment history too large; use the private mailbox.");
}
function textInput(x,max){return typeof x==="string"&&x.trim().length>=3&&Array.from(x.trim()).length<=max&&!/[\u0000-\u0008\u000b-\u001f\u007f]/.test(x)&&!/^### /m.test(x);}
async function bodyJSON(req,session){
 check(req.headers.get("Origin")===ORIGIN&&req.headers.get("X-PaceLab-CSRF")===session.csrf,"Request origin or session confirmation invalid.",403);
 check((req.headers.get("Content-Type")||"").split(";")[0]==="application/json","Expected JSON.",415);
 const len=Number(req.headers.get("Content-Length")||0);check(len<=10000,"Request too large.",413);
 const text=await req.text();check(text.length<=10000,"Request too large.",413);
 let body;try{body=JSON.parse(text);}catch{throw new CoachError(400,"Invalid request.");}check(plain(body),"Invalid request.",400);return body;
}

const DIAG_TITLE="[PaceLab diagnostic] Authentication test v1";
const DIAG_BODY="PaceLab diagnostic v1\n\nThis is a technical identity and event test. No coaching request, target date, workout or delivery authorization exists.";
const DIAG_DECISION="PACELAB DIAGNOSTIC CONFIRM v1";
const diagEnabled=env=>env.COACH_DIAGNOSTIC_ENABLED==="true"&&!enabled(env);
function isDiagnostic(i){return i?.title===DIAG_TITLE&&i.body===DIAG_BODY&&i.user?.id===OWNER_ID&&!i.pull_request&&Number.isSafeInteger(i.number);}
async function diagnostic(token){
 const issues=await ghCoach(token,"/issues?state=all&sort=created&direction=desc&per_page=100");
 check(Array.isArray(issues)&&issues.length<100,"Cannot establish diagnostic uniqueness.",409);
 const matches=issues.filter(isDiagnostic);
 check(matches.length<=1,"Multiple diagnostic issues; inspect manually.");
 const issue=matches[0];
 if(!issue)return {issue:null,created:false,decisionSubmitted:false,intakeVerified:false,decisionVerified:false};
 const comments=await latestOwnerComments(token,issue.number);
 const owner=comments.filter(c=>c.user?.id===OWNER_ID&&c.body===DIAG_DECISION&&c.updated_at===c.created_at);
 const bot=comments.filter(c=>c.user?.login==="github-actions[bot]"&&c.user?.type==="Bot");
 const intake=bot.some(c=>c.body==="PaceLab diagnostic v1: authenticated owner issue event verified. No workout authority.");
 const decision=owner.length===1&&bot.some(c=>c.body==="PaceLab diagnostic v1: authenticated owner decision event verified. No workout authority.");
 return {issue:issue.number,created:true,decisionSubmitted:owner.length>0,intakeVerified:intake,decisionVerified:decision,open:issue.state==="open"};
}
async function diagnosticRoute(req,env,session,url){
 const path=url.pathname,token=session.token;
 if(req.method==="GET"&&path==="/api/coach/diagnostic")return coachJSON({enabled:diagEnabled(env),...(await diagnostic(token))});
 check(diagEnabled(env),"Diagnostic writes are disabled or production writes are enabled.",403);
 const body=await bodyJSON(req,session);
 const status=await diagnostic(token);
 if(path==="/api/coach/diagnostic/create"){
  check(body.confirm===true,"Confirm the harmless identity test.",400);
  check(!status.created,"Diagnostic already exists; refresh.");
  const i=await ghCoach(token,"/issues",{method:"POST",body:{title:DIAG_TITLE,body:DIAG_BODY}});
  check(isDiagnostic(i),"Diagnostic outcome needs manual verification.",503);
  return coachJSON({issue:i.number,submitted:true},201);
 }
 check(path==="/api/coach/diagnostic/decision"&&body.confirm===true&&body.issue===status.issue&&status.open&&status.intakeVerified&&!status.decisionSubmitted,"Diagnostic intake must be verified and no decision may exist.");
 const i=await liveIssue(token,status.issue);check(isDiagnostic(i)&&i.state==="open","Diagnostic issue changed.");
 const posted=await ghCoach(token,"/issues/"+status.issue+"/comments",{method:"POST",body:{body:DIAG_DECISION}});
 check(posted.user?.id===OWNER_ID&&posted.body===DIAG_DECISION,"Diagnostic decision outcome needs manual verification.",503);
 return coachJSON({issue:status.issue,submitted:true},201);
}

async function coachRoute(req,env,session,url){
 if(url.pathname.startsWith('/api/coach/diagnostic'))return diagnosticRoute(req,env,session,url);
 const token=session.token,path=url.pathname;
 if(req.method==="GET"&&path==="/api/coach"){
  const rows=await listIndex(token);
  const sc=await record(token,"mailbox/submission-publishing.json",true);
  return coachJSON({writesEnabled:enabled(env),submissionEnabled:enabled(env)&&submissionConfig(sc)&&Date.now()>=Date.parse(sc.requestCreatedAfterUtc),csrf:session.csrf,requests:rows.slice().sort((a,b)=>b.issue-a.issue).slice(0,50)});
 }
 if(req.method==="GET"&&path==="/api/coach/review"){
  const {row,req:stored,issue,review,decision,cfg}=await loadReview(token,url.searchParams.get("id")||"");
  const auto=!!review&&autoEligible(stored,review,cfg);
  const submission=submitted(stored.message);
  // Status evidence is never inferred from approved_manual, calendar or issue title.
  let receipt=null;
  if((row.state==="approved_manual"&&auto)||(row.state==="submission_ready"&&submission&&review?.proposal?.original===SUBMISSION_ORIGINAL)){
   const observed=await record(token,"mailbox/delivery/"+row.requestId+".json",true);
   if(observed&&observed.schemaVersion===1&&observed.requestId===row.requestId&&observed.version===row.latestVersion&&observed.reviewDigest===row.latestDigest&&["failed","intervals_verified"].includes(observed.status)&&observed.executionAuthority==="none"&&observed.source==="approved_publisher_workflow"&&/^[a-f0-9]{40}$/.test(observed.pointerCommit||"")&&Number.isSafeInteger(observed.runId)&&observed.runId>0&&observed.runAttempt===1&&observed.runUrl==="https://github.com/camlevy-cloud/garmin-training-sync/actions/runs/"+observed.runId&&typeof observed.observedAtUtc==="string"&&Number.isFinite(Date.parse(observed.observedAtUtc))&&Date.parse(observed.observedAtUtc)<=Date.now()&&(observed.status==="intervals_verified"?observed.conclusion==="success"&&observed.gate==="success"&&observed.readback==="success":["failure","cancelled","timed_out"].includes(observed.conclusion)))receipt=observed;
  }
  const followupMatch=/^<!-- pacelab-followup:(issue-[1-9]\d{0,11}) -->$/m.exec(String(issue.body||"").split(/^### /m)[0]);
  return coachJSON({row,message:cleanMessage(stored.message),followupOf:followupMatch?.[1]??null,issueOpen:issue.state==="open",review,decision:decision?{decision:decision.decision,createdAtUtc:decision.createdAtUtc}:null,autoDelivery:auto,submissionAuthorized:submission,receipt,writesEnabled:enabled(env)&&!EXCLUDED.has(row.requestId)});
 }
 check(req.method==="POST"&&["/api/coach/request","/api/coach/decision"].includes(path),"Not found",404);
 check(enabled(env),"In-app writes are disabled until live validation is complete.",403);
 const input=await bodyJSON(req,session);
 if(path==="/api/coach/request"){
  check(dateOK(input.date)&&input.date>=eastern()&&textInput(input.message,1800)&&typeof input.autoDelivery==="boolean"&&/^[a-f0-9-]{36}$/.test(input.nonce||""),"Invalid date or request text.",400);
  const message=input.message.trim();check(!optIn(message)&&!/^PACELAB /m.test(message),"Use ordinary request text and the delivery checkbox.",400);
  const direct=input.submissionAuthorized===true;
  if(Object.hasOwn(input,"submissionAuthorized"))check(typeof input.submissionAuthorized==="boolean","Invalid submission authorization.",400);
  if(direct){
   check(input.autoDelivery===false&&!input.followupOf&&!synthetic(message),"Invalid direct publishing request.",400);
   const sc=await record(token,"mailbox/submission-publishing.json",true);
   check(submissionConfig(sc)&&Date.now()>=Date.parse(sc.requestCreatedAfterUtc),"Automatic submission publishing is not yet enabled.",503);
  }
  const parent=input.followupOf??null;
  if(parent!==null){
   check(typeof parent==="string"&&ID.test(parent)&&!EXCLUDED.has(parent)&&input.autoDelivery===false,"Follow-ups are review-only and must refer to a nonhistorical request.",400);
   const prior=await loadReview(token,parent);
   check(prior.row.state==="responded"||prior.row.state==="rejected","Original request changed; open it and use its available decision controls.");
   check(prior.req.kind==="workout_request"&&prior.req.targetDate===input.date&&prior.review,"Follow-up date must match the reviewed request.");
  }
  if(input.autoDelivery){check(!synthetic(message),"Test requests cannot opt into Garmin delivery.",400);await eligibleDate(token,input.date);}
  // Distinct authenticated submissions may share a date. Deduplicate only the same client nonce.
  // Search the full bounded history; never turn an ambiguous write into a new request.
  const marker="<!-- pacelab-client:"+input.nonce+" -->";
  const body=marker+(parent?"\n<!-- pacelab-followup:"+parent+" -->":"")+"\n\n### Request type\n\nworkout_request\n\n### Target date\n\n"+input.date+"\n\n### Message\n\n"+message+(direct?"\n\n### Publish authorization\n\n"+SUBMISSION_CONSENT:"\n\n### Workout delivery\n\n- ["+(input.autoDelivery?"x":" ")+"] "+FORM_CONSENT);
  let complete=false;
  for(let page=1;page<=20;page++){
   const issues=await ghCoach(token,"/issues?state=all&sort=created&direction=desc&per_page=100&page="+page);
   check(Array.isArray(issues),"Could not check existing request identities.",503);
   const matches=issues.filter(i=>issueOwner(i,i.number)&&String(i.body||"").startsWith(marker+"\n"));
   check(matches.length<=1,"Duplicate request identity; inspect the mailbox.");
   if(matches.length===1){
    check(matches[0].body===body,"This submission identity already belongs to a different request. Refresh before submitting.");
    return coachJSON({issue:matches[0].number,duplicate:true},200);
   }
   if(issues.length<100){complete=true;break;}
  }
  check(complete,"Cannot verify request identity across the mailbox. Inspect before submitting.",503);
  const created=await ghCoach(token,"/issues",{method:"POST",body:{title:"[PaceLab] Workout request — "+input.date,body}});
  check(Number.isSafeInteger(created.number)&&issueOwner(created,created.number)&&created.body===body,"GitHub write outcome needs manual verification.",503);
  return coachJSON({issue:created.number,duplicate:false},201);
 }
 check(ID.test(input.id||"")&&Number.isInteger(input.version)&&SHA.test(input.digest||"")&&["approve","revise","reject"].includes(input.decision),"Invalid decision.",400);
 check(!EXCLUDED.has(input.id),"Historical test requests cannot be changed.");
 const {row,req:stored,issue,review,decision,cfg}=await loadReview(token,input.id);
 check(!submitted(stored.message),"This request was authorized at submission; no separate approval is needed.");
 check(issue.state==="open"&&row.state==="proposal_pending"&&!decision&&review?.proposal&&row.latestVersion===input.version&&row.latestDigest===input.digest,"Proposal changed or has already been decided. Refresh first.");
 const auto=autoEligible(stored,review,cfg);
 // A legacy auto-opt-in without verified eligible proposal must never be approved here.
 if(input.decision==="approve"&&optIn(stored.message)){
  check(auto&&input.confirmDelivery===true,"Automatic delivery needs explicit confirmation of this exact proposal.");
  check(fresh(review.createdAtUtc)&&fresh(review.context?.sourceSyncAtUtc)&&fresh(review.context?.calendarFetchedAtUtc)&&review.proposal.targetDate===stored.targetDate,"Review or supporting data is stale. Request a revision.");
  await eligibleDate(token,stored.targetDate);
 }else if(input.decision==="approve"){check(input.confirmDelivery===false,"Review-only approval cannot authorize delivery.",400);}
 const note=input.decision==="revise"?input.note?.trim():"";
 if(input.decision==="revise")check(textInput(note,2000),"Describe what you want changed.",400);
 const command="PACELAB "+input.decision.toUpperCase()+" v"+input.version+" "+input.digest+(note?"\n"+note:"");
 const comments=await latestOwnerComments(token,row.issue);
 check(!comments.some(c=>c.user?.id===OWNER_ID&&new RegExp("^PACELAB (APPROVE|REJECT|REVISE) v"+input.version+" "+input.digest+"(?:\\s|$)").test(c.body||"")),"A decision was already submitted. Refresh the mailbox.");
 const again=await listIndex(token);const current=again.find(r=>r.requestId===input.id);
 check(current?.state==="proposal_pending"&&current.latestVersion===input.version&&current.latestDigest===input.digest,"Proposal changed. Refresh first.");
 const latest=await liveIssue(token,row.issue);
 check(issueOwner(latest,row.issue)&&latest.state==="open"&&latest.body===issue.body,"Request changed. Refresh first.");
 const posted=await ghCoach(token,"/issues/"+row.issue+"/comments",{method:"POST",body:{body:command}});
 check(posted.user?.id===OWNER_ID&&posted.body===command&&Number.isSafeInteger(posted.id),"Comment outcome needs manual verification.",503);
 return coachJSON({issue:row.issue,commentId:posted.id,decision:input.decision,recorded:false},201);
}


const activityID=/^[1-9]\d{0,19}$/;
const briefingPath=/^briefings\/(daily|weekly)\/(\d{4}-\d{2}-\d{2})(?:--\d{8}T\d{6}Z)?\.json$/;
const insightPath=/^activity-insights\/([1-9]\d{0,19})\/v\d{4}\.json$/;
const safeBriefRow=r=>plain(r)&&["daily","weekly"].includes(r.kind)&&dateOK(r.date)&&SHA.test(r.digest||"")&&r.executionAuthority==="none"&&briefingPath.test(r.path||"")&&r.path.startsWith("briefings/"+r.kind+"/"+r.date);
const safeActivityRow=r=>plain(r)&&activityID.test(r.activityId||"")&&dateOK(r.activityDate)&&SHA.test(r.digest||"")&&r.executionAuthority==="none"&&insightPath.test(r.path||"")&&r.path.startsWith("activity-insights/"+r.activityId+"/");
async function insightRecord(token,row,activity=false){
 check(activity?safeActivityRow(row):safeBriefRow(row),"Invalid private insight reference",404);
 const v=await record(token,"mailbox/"+row.path);
 check(v?.executionAuthority==="none"&&await digest(v)===row.digest,"Insight integrity could not be verified",503);
 if(activity)check(v.schemaVersion===1&&v.activityId===row.activityId&&v.activityDate===row.activityDate&&typeof v.headline==="string"&&typeof v.summary==="string"&&typeof v.recoveryImplications==="string","Invalid activity insight",503);
 else check([1,2].includes(v.schemaVersion)&&v.kind===row.kind&&v.date===row.date&&typeof v.summary==="string","Invalid briefing",503);
 return v;
}
async function optionalRead(token,path){try{return await record(token,path,true)}catch{return null}}
const checkinKeys=["energy","soreness","kneePain","mentalStress"];
const validCheckin=v=>plain(v)&&v.schemaVersion===1&&dateOK(v.date)&&checkinKeys.every(k=>Number.isInteger(v[k])&&v[k]>=0&&v[k]<=10);
async function checkinState(token,day){
 const v=await record(token,"checkins/"+day+".json",true);
 if(v!==null){check(validCheckin(v)&&v.date===day,"Existing check-in requires manual review",503);return {record:v,pendingIssue:null};}
 const title="[PaceLab check-in] "+day;
 // Bounded owner issue scan: do not submit a duplicate if the queue cannot be checked.
 for(let page=1;page<=20;page++){
   const rows=await ghCoach(token,"/issues?state=all&sort=created&direction=desc&per_page=100&page="+page);
   check(Array.isArray(rows),"Check-in queue unavailable",503);
   const existing=rows.find(i=>i.title===title&&i.user?.id===OWNER_ID&&!i.pull_request);
   if(existing)return {record:null,pendingIssue:existing.number};
   if(rows.length<100)return {record:null,pendingIssue:null};
 }
 throw new CoachError(503,"Check-in history exceeds safe scan limit.");
}
async function insightsRoute(req,env,session,url){
 const token=session.token,path=url.pathname;
 if(path==="/api/insights/checkin"){
   const day=eastern();
   if(req.method==="GET")return coachJSON({...await checkinState(token,day),date:day,csrf:session.csrf,writesEnabled:enabled(env)});
   check(req.method==="POST"&&enabled(env),"Check-in writes unavailable",403);
   const v=await bodyJSON(req,session);
   check(Object.keys(v).sort().join(",")==="date,energy,kneePain,mentalStress,notes,schemaVersion,soreness"&&validCheckin(v)&&v.date===day&&typeof v.notes==="string"&&v.notes.length<=1000,"Enter all four scores for today.",400);
   const existing=await checkinState(token,day);
   if(existing.record||existing.pendingIssue)return coachJSON({...existing,date:day,recorded:!!existing.record},200);
   const title="[PaceLab check-in] "+day,body=JSON.stringify(v);
   const issue=await ghCoach(token,"/issues",{method:"POST",body:{title,body}});
   check(issue.user?.id===OWNER_ID&&issue.title===title&&issue.body===body&&Number.isSafeInteger(issue.number),"Check-in outcome needs manual verification",503);
   return coachJSON({record:null,pendingIssue:issue.number,date:day,recorded:false},201);
 }
 check(req.method==="GET","Not found",404);
 if(path==="/api/insights/briefing"){
   const idx=await record(token,"mailbox/briefing-index.json");
   const requested=url.searchParams.get("path")||"",row=idx?.archive?.find(r=>safeBriefRow(r)&&r.path===requested);
   return coachJSON(await insightRecord(token,row));
 }
 if(path==="/api/insights/activity"){
   const idx=await record(token,"mailbox/ai-refresh-index.json");
   const id=url.searchParams.get("id")||"",version=url.searchParams.get("version");
   check(activityID.test(id),"Invalid activity",400);
   const row=idx?.activityArchive?.find(r=>safeActivityRow(r)&&r.activityId===id&&(!version||String(r.version)===version));
   return coachJSON(await insightRecord(token,row,true));
 }
 if(path==="/api/insights"){
   const [briefs,tracker,ctx]=await Promise.all([optionalRead(token,"mailbox/briefing-index.json"),optionalRead(token,"mailbox/ai-refresh-index.json"),optionalRead(token,"coaching-context/latest.json")]);
   const archive=briefs?.executionAuthority==="none"&&Array.isArray(briefs.archive)?briefs.archive.filter(safeBriefRow).slice(0,300):[];
   const activities=tracker?.executionAuthority==="none"&&Array.isArray(tracker.activityArchive)?tracker.activityArchive.filter(safeActivityRow).slice(0,500):[];
   const refs=tracker?.executionAuthority==="none"&&Array.isArray(tracker.activityRefs)?tracker.activityRefs.filter(r=>activityID.test(r.activityId||"")&&dateOK(r.activityDate)&&["running","hockey","other"].includes(r.sport)&&(r.dashboardActivityId===null||/^\d{4}-\d{2}-\d{2}-[1-9]\d*$/.test(r.dashboardActivityId||""))).slice(0,1000):[];
   const load=ctx?.trainingLoad;
   const daily=Array.isArray(load?.daily)?load.daily.slice(-56).filter(r=>dateOK(r.date)).map(r=>({date:r.date,knownLoad:Number.isFinite(r.knownLoad)?r.knownLoad:null,missingActivities:Number.isInteger(r.missingActivities)?r.missingActivities:null,knownCtlProxy:Number.isFinite(r.knownCtlProxy)?r.knownCtlProxy:null,knownAtlProxy:Number.isFinite(r.knownAtlProxy)?r.knownAtlProxy:null})):[];
   const additions=tracker?.executionAuthority==="none"&&Array.isArray(tracker.verifiedAdditions)?tracker.verifiedAdditions.filter(a=>ID.test(a.requestId||"")&&!EXCLUDED.has(a.requestId)&&dateOK(a.date)&&["easy","tempo","intervals","long"].includes(a.kind)&&(a.miles===null||Number.isFinite(a.miles)&&a.miles>0&&a.miles<=12)&&Number.isFinite(a.prescribedDistanceMiles)&&a.prescribedDistanceMiles>=0&&a.prescribedDistanceMiles<=12&&typeof a.prescription==="string"&&a.prescription.length<=3000&&a.executionAuthority==="none"&&/^https:\/\/github\.com\/camlevy-cloud\/garmin-training-sync\/actions\/runs\/[1-9]\d*$/.test(a.receiptUrl||"")).slice(0,300):[];
   return coachJSON({archive,activities,refs,additions,tracker:{available:!!tracker,sourceSyncAtUtc:tracker?.sourceSyncAtUtc??null,asOf:tracker?.asOf??null,pending:Array.isArray(tracker?.activityPending)?tracker.activityPending.length:null,briefingsAvailable:!!briefs},load:{sourceSyncAtUtc:ctx?.sourceSyncAtUtc??null,coverageComplete:load?.coverageComplete===true,daily}});
 }
 throw new CoachError(404,"Not found");
}

function configured(env) {
  return typeof env.GITHUB_CLIENT_ID==="string"&&env.GITHUB_CLIENT_ID.length>10&&typeof env.GITHUB_CLIENT_SECRET==="string"&&env.GITHUB_CLIENT_SECRET.length>20&&typeof env.SESSION_SECRET==="string";
}
export default {
  async fetch(req,env) {
    const url=new URL(req.url);
    if(url.origin!==ORIGIN)return response("Not found",404);
    if(req.method!=="GET"&&!(req.method==="POST"&&["/auth/logout","/api/coach/request","/api/coach/decision","/api/coach/diagnostic/create","/api/coach/diagnostic/decision","/api/insights/checkin"].includes(url.pathname)))return response("Method not allowed",405);
    if(req.method==="GET"&&url.pathname!=="/"&&Object.hasOwn(ASSETS,url.pathname))return asset(url.pathname);
    if(!["/","/account","/api/dashboard","/api/coach","/api/coach/review","/api/coach/request","/api/coach/decision","/api/coach/diagnostic","/api/coach/diagnostic/create","/api/coach/diagnostic/decision","/auth/start","/auth/callback","/auth/logout","/api/insights","/api/insights/briefing","/api/insights/activity","/api/insights/checkin"].includes(url.pathname))return response("Not found",404);
    try {
      if(!configured(env))return page("Setup incomplete","<p>Check the three configured Worker bindings.</p>",503);
      await key(env);
      if(url.pathname==="/auth/logout") {
        const origin=req.headers.get("Origin");
        if(req.method!=="POST"||(origin&&origin!=="null"&&origin!==ORIGIN))return response("Forbidden",403);
        const session=await unseal(env,"session",readCookie(req,SESSION));
        const form=await req.formData();
        if(!session||typeof session.csrf!=="string"||form.get("csrf")!==session.csrf)return response("Forbidden",403);
        return redirect("/",[clearSession(),clearState()]);
      }
      if(url.pathname==="/auth/start") {
        const state=random(),verifier=random(),challenge=b64(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(verifier))));
        const flow=await seal(env,"oauth",{state,verifier,exp:now()+600});
        const params=new URLSearchParams({client_id:env.GITHUB_CLIENT_ID,redirect_uri:CALLBACK,state,code_challenge:challenge,code_challenge_method:"S256",scope:"offline_access",allow_signup:"false"});
        return redirect("https://github.com/login/oauth/authorize?"+params,[cookie(STATE,flow,600),clearSession()]);
      }
      if(url.pathname==="/auth/callback") {
        const flow=await unseal(env,"oauth",readCookie(req,STATE));
        const code=url.searchParams.get("code"),state=url.searchParams.get("state");
        if(url.searchParams.has("error")||url.searchParams.getAll("state").length!==1||url.searchParams.getAll("code").length!==1||!flow||state!==flow.state||!code||code.length>512)
          return signin("Sign-in could not be verified. Please start again.",400,[clearState(),clearSession()]);
        const form=new URLSearchParams({client_id:env.GITHUB_CLIENT_ID,client_secret:env.GITHUB_CLIENT_SECRET,code,redirect_uri:CALLBACK,code_verifier:flow.verifier,repository_id:String(REPO_ID)});
        const r=await fetch("https://github.com/login/oauth/access_token",{method:"POST",redirect:"error",cache:"no-store",headers:{"Accept":"application/json","Content-Type":"application/x-www-form-urlencoded"},body:form});
        if(!r.ok)throw Error("Token exchange failed");
        const t=await r.json();
        if(t.error||!/^ghu_[A-Za-z0-9_]+$/.test(t.access_token||"")||t.token_type!=="bearer"||!Number.isInteger(t.expires_in)||t.expires_in<=60)throw Error("Invalid or non-expiring user token");
        await verify(t.access_token);
        const ttl=Math.min(TTL,t.expires_in-60);
        // Do not retain refresh tokens. The access token is encrypted in an HttpOnly
        // cookie, never exposed in HTML or script. Session expires after <=1 hour.
        const value=await seal(env,"session",{token:t.access_token,exp:now()+ttl,owner:OWNER_ID,csrf:random()});
        if(value.length>3500)throw Error("Session too large");
        return redirect("/",[clearState(),cookie(SESSION,value,ttl)]);
      }
      const session=await unseal(env,"session",readCookie(req,SESSION));
      if(!session||session.owner!==OWNER_ID||typeof session.csrf!=="string"||!/^ghu_[A-Za-z0-9_]+$/.test(session.token||""))
        return url.pathname.startsWith("/api/")?apiError(401,"Sign in required."):signin(undefined,200,[clearSession()]);
      const result=await verify(session.token);
      if(url.pathname==="/api/dashboard")return await dashboard(session.token);
      if(url.pathname.startsWith("/api/coach"))return await coachRoute(req,env,session,url);
      if(url.pathname.startsWith("/api/insights"))return await insightsRoute(req,env,session,url);
      if(url.pathname==="/"&&Object.hasOwn(ASSETS,"/"))return asset("/");
      return page("Connected", "<p>Signed in as <strong>"+escape(result.login)+"</strong></p><p>✓ Authenticated GitHub owner<br>✓ Private training repository accessible<br>✓ Coaching mailbox readable</p><p>Requests in private index: "+result.count+"</p><p><a href=\"/\">Open dashboard</a></p><form method=\"post\" action=\"/auth/logout\"><input type=\"hidden\" name=\"csrf\" value=\""+escape(session.csrf)+"\"><button type=\"submit\">Sign out</button></form>");
    } catch (e) {
      // Never echo provider errors, secrets, token responses, or callback URL.
      if(url.pathname.startsWith("/api/"))return e instanceof CoachError?apiError(e.status,e.message):apiError(503,"Private connection could not be verified. If you submitted a request, check the mailbox before retrying.");
      return signin("Connection could not be verified. Check the app installation, callback and Worker settings, then sign in again.",503,[clearState(),clearSession()]);
    }
  }
};
