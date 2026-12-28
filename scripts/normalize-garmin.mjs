import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
export function normalize(raw){
  const get=p=>{if(!raw[p])throw new Error("Missing required source: "+p);return raw[p]};
  const status=get("exports/sync_status.json"), activity=get("exports/garmin_activities.json");
  if(status.status!=="ok"||!Number.isFinite(Date.parse(status.runAtUtc)))throw new Error("Garmin sync not successful; retain previous published snapshot");
  const day=s=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}/.test(s)?s.slice(0,10):null;
  const num=(n,min=0,max=Infinity)=>typeof n==="number"&&Number.isFinite(n)&&n>=min&&n<=max?n:null;
  const utcDay=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(status.runAtUtc));
  const parts=Object.fromEntries(utcDay.map(x=>[x.type,x.value]));const asOf=parts.year+"-"+parts.month+"-"+parts.day;
  const rounding=(n,d=2)=>Math.round(n*10**d)/10**d;
  const sources=["garmin_activities","garmin_hrv","garmin_sleep","garmin_daily_wellness","garmin_body_battery","garmin_vo2max"];
  for(const p of sources){const v=get("exports/"+p+".json");if(!Number.isFinite(Date.parse(v.lastUpdated)))throw new Error("Invalid source freshness: "+p);if(p!=="garmin_activities"&&v.currentRangeRefreshed!==true)throw new Error("Source refresh incomplete: "+p)}
  if(!Array.isArray(activity.activities)||activity.activities.length!==status.activityCount)throw new Error("Activity count mismatch");
  const sportMap={running:["running","Run"],treadmill_running:["running","Treadmill run"],trail_running:["running","Trail run"],skating_ws:["hockey","Skating / hockey"]};
  const acts=[];const seen=new Set();const dates={};
  for(const a of [...activity.activities].sort((a,b)=>String(b.startTimeLocal).localeCompare(String(a.startTimeLocal)))){
    const kind=sportMap[a.activityType?.typeKey];if(!kind||a.isParent)continue;
    if(a.activityId!=null){if(seen.has(a.activityId))continue;seen.add(a.activityId)}
    const date=day(a.startTimeLocal),sec=num(a.duration,0.001),distance=num(a.distance);
    if(!date||date>asOf||sec===null||(kind[0]==="running"&&(distance===null||distance===0)))throw new Error("Invalid activity observation");
    const id=date+"-"+(dates[date]=(dates[date]??0)+1);
    acts.push({id,date,name:kind[1],sport:kind[0],meters:kind[0]==="running"?rounding(distance,3):0,seconds:rounding(sec,3),averageHR:num(a.averageHR,1,250),gainM:num(a.elevationGain)});
  }
  const rows=new Map();const ensure=date=>{if(!date||date>asOf)return null;if(!rows.has(date))rows.set(date,{date,sleep:null,nap:null,hrv:null,restingHR:null,battery:null,sleepScore:null});return rows.get(date)};
  const readChunks=(file,extract)=>{const f=get("exports/"+file+".json");if(!Array.isArray(f.chunks))throw new Error("Invalid chunks: "+file);return f.chunks.flatMap(c=>{const a=extract(c.data);if(!Array.isArray(a))throw new Error("Invalid chunk: "+file);return a})};
  for(const x of readChunks("garmin_hrv",v=>v?.hrvSummaries)){const r=ensure(day(x.calendarDate));if(r)r.hrv=num(x.lastNightAvg,1,300)}
  for(const x of readChunks("garmin_sleep",v=>v)){const r=ensure(day(x.calendarDate));if(r){const sec=num(x.sleepTimeSeconds,1,86400),nap=num(x.napTimeSeconds,0,86400);r.sleep=sec===null?null:rounding(sec/3600);r.nap=nap===null?null:rounding(nap/3600);r.sleepScore=num(x.sleepScores?.overall?.value,0,100)}}
  for(const x of readChunks("garmin_daily_wellness",v=>v?.data)){const r=ensure(day(x.calendarDate));if(r){r.restingHR=num(x.heartRate?.restingValue,1,250);r.battery=num(x.bodyBattery?.latestValue,0,100)}}
  for(const x of readChunks("garmin_body_battery",v=>v)){const r=ensure(day(x.date));if(!r)continue;const desc=x.bodyBatteryValueDescriptorDTOList;if(!Array.isArray(desc)||!Array.isArray(x.bodyBatteryValuesArray))continue;const bi=desc.find(d=>d.bodyBatteryValueDescriptorKey==="bodyBatteryLevel")?.bodyBatteryValueDescriptorIndex;const ti=desc.find(d=>d.bodyBatteryValueDescriptorKey==="timestamp")?.bodyBatteryValueDescriptorIndex;if(!Number.isInteger(bi)||!Number.isInteger(ti))continue;const valid=x.bodyBatteryValuesArray.filter(v=>Array.isArray(v)&&num(v[bi],0,100)!==null&&num(v[ti],1)!==null).sort((a,b)=>b[ti]-a[ti]);if(valid.length)r.battery=valid[0][bi]}
  const vo=new Map();for(const x of readChunks("garmin_vo2max",v=>v)){const v=x.generic;const date=day(v?.calendarDate),value=num(v?.vo2MaxPreciseValue,1,100)??num(v?.vo2MaxValue,1,100);if(date&&date<=asOf&&value!==null&&v.sport==="RUNNING")vo.set(date,{date,value})}
  const wellness=[...rows.values()].sort((a,b)=>a.date.localeCompare(b.date));
  const vo2max=[...vo.values()].sort((a,b)=>a.date.localeCompare(b.date));
  if(!acts.length||!wellness.length||!vo2max.length)throw new Error("Unexpected empty normalized export");
  const readiness=get("readiness/latest.json");
  const ref=readiness.dataQuality?.syncRunAtUtc===status.runAtUtc&&readiness.date===asOf?readiness.training?.running7d:null;
  const start=new Date(asOf+"T00:00:00Z");start.setUTCDate(start.getUTCDate()-6);const startDate=start.toISOString().slice(0,10);
  const r=acts.filter(a=>a.sport==="running"&&a.date>=startDate&&a.date<=asOf);const total=rounding(r.reduce((s,a)=>s+a.meters,0)/1609.344);
  if(ref&&(Math.abs(total-ref.miles)>0.02||r.length!==ref.runs))throw new Error("Running seven-day cross-check failed");
  return {schemaVersion:1,asOf,sourceSyncAtUtc:status.runAtUtc,sourceCoverage:{start:day(activity.startDate),end:day(activity.endDate)},sources:Object.fromEntries(sources.map(k=>[k,get("exports/"+k+".json").lastUpdated])),activities:acts,wellness,vo2max};
}
const paths=["exports/sync_status.json","exports/garmin_activities.json","exports/garmin_hrv.json","exports/garmin_sleep.json","exports/garmin_daily_wellness.json","exports/garmin_body_battery.json","exports/garmin_vo2max.json","readiness/latest.json"];
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const [root,output]=process.argv.slice(2);if(!root||!output)throw new Error('Usage: node scripts/normalize-garmin.mjs SOURCE OUTPUT');const raw=Object.fromEntries(paths.map(p=>[p,JSON.parse(readFileSync(join(root,p),'utf8'))]));const snapshot=normalize(raw);mkdirSync(dirname(output),{recursive:true});writeFileSync(output,JSON.stringify(snapshot,null,2)+'\n');console.log('Validated sanitized Garmin snapshot: '+snapshot.asOf+'; '+snapshot.activities.length+' run/skate records');}
