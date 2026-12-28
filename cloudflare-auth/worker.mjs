// PaceLab read-only authentication prototype. No workout mutation endpoints.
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
  return response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PaceLab | '+escape(title)+'</title><style>:root{color-scheme:light dark;font-family:system-ui,sans-serif}body{margin:0;background:#f1f5f2;color:#18352b}main{max-width:500px;margin:auto;padding:30px 20px}section{border:1px solid #d9e4dc;background:white;border-radius:20px;padding:24px;margin:20px 0}h1{font-size:30px;letter-spacing:-1px}p{line-height:1.55}a,button{display:block;background:#167755;color:white;text-decoration:none;border:0;border-radius:10px;padding:13px 18px;text-align:center;font:inherit;font-weight:650;cursor:pointer}small{color:#52665b}@media(prefers-color-scheme:dark){body{background:#101c18;color:#edf5ef}section{background:#1c2b24;border-color:#38483d}small{color:#a8bbaf}}</style><main><small>PACELAB / AUTHENTICATION PROTOTYPE</small><h1>'+escape(title)+'</h1><section>'+body+'</section><small>Read-only prototype. No training changes, approvals or publishing.</small></main></html>',status,cookies);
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
function configured(env) {
  return typeof env.GITHUB_CLIENT_ID==="string"&&env.GITHUB_CLIENT_ID.length>10&&typeof env.GITHUB_CLIENT_SECRET==="string"&&env.GITHUB_CLIENT_SECRET.length>20&&typeof env.SESSION_SECRET==="string";
}
export default {
  async fetch(req,env) {
    const url=new URL(req.url);
    if(url.origin!==ORIGIN)return response("Not found",404);
    if(req.method!=="GET"&&!(req.method==="POST"&&url.pathname==="/auth/logout"))return response("Method not allowed",405);
    if(req.method==="GET"&&url.pathname!=="/"&&Object.hasOwn(ASSETS,url.pathname))return asset(url.pathname);
    if(!["/","/account","/api/dashboard","/auth/start","/auth/callback","/auth/logout"].includes(url.pathname))return response("Not found",404);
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
        return url.pathname==="/api/dashboard"?apiError(401,"Sign in required."):signin(undefined,200,[clearSession()]);
      const result=await verify(session.token);
      if(url.pathname==="/api/dashboard")return await dashboard(session.token);
      if(url.pathname==="/"&&Object.hasOwn(ASSETS,"/"))return asset("/");
      return page("Connected", "<p>Signed in as <strong>"+escape(result.login)+"</strong></p><p>✓ Authenticated GitHub owner<br>✓ Private training repository accessible<br>✓ Coaching mailbox readable</p><p>Requests in private index: "+result.count+"</p><p><a href=\"/\">Open dashboard</a></p><form method=\"post\" action=\"/auth/logout\"><input type=\"hidden\" name=\"csrf\" value=\""+escape(session.csrf)+"\"><button type=\"submit\">Sign out</button></form>");
    } catch {
      // Never echo provider errors, secrets, token responses, or callback URL.
      if(url.pathname==="/api/dashboard")return apiError(503,"Private connection could not be verified.");
      return signin("Connection could not be verified. Check the app installation, callback and Worker settings, then sign in again.",503,[clearState(),clearSession()]);
    }
  }
};
