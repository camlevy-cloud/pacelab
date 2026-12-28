// Decode only the FIT messages and scalar fields needed for activity summaries.
// All absolute positions, timestamps and Garmin identifiers stay in the runner.
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const MI=1609.344;
const round=(n,p=1)=>Math.round(n*10**p)/10**p;
const number=(v,min=0,max=Infinity)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max?v:null;
function crc(bytes){let c=0;for(const b of bytes){c^=b;for(let i=0;i<8;i++)c=(c&1)?(c>>>1)^0xa001:c>>>1}return c}
function scalar(d,pos,size,type,le){
 const t=type&31;let v,invalid;
 if([0,2,10,13].includes(t)&&size===1){v=d.getUint8(pos);invalid=t===10?0:255}
 else if(t===1&&size===1){v=d.getInt8(pos);invalid=127}
 else if([4,11].includes(t)&&size===2){v=d.getUint16(pos,le);invalid=t===11?0:65535}
 else if(t===3&&size===2){v=d.getInt16(pos,le);invalid=32767}
 else if([6,12].includes(t)&&size===4){v=d.getUint32(pos,le);invalid=t===12?0:4294967295}
 else if(t===5&&size===4){v=d.getInt32(pos,le);invalid=2147483647}
 else if(t===8&&size===4)v=d.getFloat32(pos,le);
 else if(t===9&&size===8)v=d.getFloat64(pos,le);
 else return null;
 return v===invalid||!Number.isFinite(v)?null:v;
}
export function decodeFit(bytes){
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(bytes.length<14||![12,14].includes(bytes[0])||String.fromCharCode(...bytes.slice(8,12))!=='.FIT')throw Error('Invalid FIT header');
 const end=bytes[0]+d.getUint32(4,true);
 if(end+2!==bytes.length)throw Error('FIT length mismatch');
 if(bytes[0]===14&&d.getUint16(12,true)!==0&&crc(bytes.slice(0,12))!==d.getUint16(12,true))throw Error('FIT header CRC mismatch');
 if(crc(bytes.slice(0,end))!==d.getUint16(end,true))throw Error('FIT CRC mismatch');
 const defs=new Map(),records=[],laps=[],sessions=[],events=[];let pos=bytes[0],lastTimestamp=null;
 const need=n=>{if(pos+n>end)throw Error('Truncated FIT message')};
 while(pos<end){
  need(1);const h=bytes[pos++],compressed=!!(h&128),local=compressed?(h>>5)&3:h&15;
  if(!compressed&&(h&64)){
   need(5);pos++;const architecture=bytes[pos++];if(architecture>1)throw Error('Invalid FIT architecture');
   const le=architecture===0,g=d.getUint16(pos,le);pos+=2;const count=bytes[pos++],fields=[];need(count*3);
   for(let i=0;i<count;i++)fields.push([bytes[pos++],bytes[pos++],bytes[pos++]]);
   let dev=0;if(h&32){need(1);const c=bytes[pos++];need(c*3);for(let i=0;i<c;i++){pos++;dev+=bytes[pos++];pos++}}
   defs.set(local,{g,le,fields,dev});continue;
  }
  const def=defs.get(local);if(!def)throw Error('Missing FIT definition');
  const values={};if(compressed){if(lastTimestamp===null)throw Error('Compressed FIT timestamp lacks reference');const offset=h&31;let ts=(lastTimestamp&~31)+offset;if(ts<lastTimestamp)ts+=32;values[253]=ts}
  for(const [field,size,type] of def.fields){if(compressed&&field===253)continue;need(size);if([18,19,20,21].includes(def.g)||field===253)values[field]=scalar(d,pos,size,type,def.le);pos+=size}
  need(def.dev);pos+=def.dev;
  if(values[253]!=null)lastTimestamp=values[253];
  if(def.g===20)records.push(values);else if(def.g===19)laps.push(values);else if(def.g===18)sessions.push(values);else if(def.g===21)events.push(values);
 }
 return {records,laps,sessions,events};
}
export function readZones(raw){
 const list=Array.isArray(raw)?raw:raw?.data;
 if(!Array.isArray(list))return null;
 const z=list.find(x=>String(x.sport).toUpperCase()==='RUNNING')??list.find(x=>String(x.sport).toUpperCase()==='DEFAULT');
 const floors=z&&[1,2,3,4,5].map(i=>number(z['zone'+i+'Floor'],1,250));
 if(!floors||floors.some(x=>x===null)||floors.some((x,i)=>i>0&&x<=floors[i-1]))return null;
 return {floors,maximum:number(z.maxHeartRateUsed,1,250),sport:String(z.sport).toUpperCase()==='RUNNING'?'running':'default'};
}
function samplesOf(records){
 const map=new Map();
 for(const r of records){
  const t=number(r[253],1);if(t===null)continue;
  const alt=number(r[78])??number(r[2]);const speed=number(r[73])??number(r[6]);
  map.set(t,{t,meters:r[5]==null?null:r[5]/100,hr:number(r[3],30,250),speed:speed===null?null:speed/1000,cadence:r[4]==null?null:r[4]*2,power:number(r[7],0,2000),alt:alt===null?null:alt/5-500,lat:r[0]==null?null:r[0]*180/2147483648,lon:r[1]==null?null:r[1]*180/2147483648});
 }
 return [...map.values()].sort((a,b)=>a.t-b.t);
}
function timerIntervals(events,samples){
 const timers=events.filter(e=>e[0]===0&&Number.isFinite(e[253])&&[0,1,4,8,9].includes(e[1])).sort((a,b)=>a[253]-b[253]);
 const intervals=[];let start=null;
 for(const e of timers){if(e[1]===0){if(start===null)start=e[253]}else if(start!==null){if(e[253]>start)intervals.push([start,e[253]]);start=null}}
 if(start!==null&&samples.at(-1)?.t>start)intervals.push([start,samples.at(-1).t]);
 return intervals;
}
function activeBetween(a,b,intervals){return intervals.length?intervals.reduce((sum,[s,e])=>sum+Math.max(0,Math.min(b,e)-Math.max(a,s)),0):Math.max(0,b-a)}
export function zoneTimes(samples,intervals,zones){
 if(!zones)return null;
 const seconds=Array(6).fill(0);let observed=0,unknown=0;
 for(let i=1;i<samples.length;i++){
  const a=samples[i-1],b=samples[i],dt=b.t-a.t,active=activeBetween(a.t,b.t,intervals);
  if(active<=0)continue;
  if(dt>15||a.hr===null||b.hr===null){unknown+=active;continue}
  const zone=zones.floors.reduce((n,f)=>n+(a.hr>=f?1:0),0);
  seconds[zone]+=active;observed+=active;
 }
 return {seconds:seconds.map(x=>round(x,2)),observed:round(observed,2),unknown:round(unknown,2),basis:intervals.length?'timer':'elapsed samples'};
}
export function mileSplits(samples,intervals){
 const points=samples.filter(s=>s.meters!==null);if(points.length<2)return [];
 if(points[0].meters>100||points.at(-1).meters<100)return [];
 let current=0,elapsed=0,covered=0,hrSum=0,hrTime=0,partialGap=false;const out=[];
 function close(end){const meters=end-current;if(meters<1)return;out.push({meters:round(meters,2),seconds:round(elapsed,2),averageHR:hrTime>0?round(hrSum/hrTime):null,partial:partialGap});current=end;elapsed=0;covered=0;hrSum=0;hrTime=0;partialGap=false}
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],dist=b.meters-a.meters;
  if(dist<-.5)return [];
  const dt=activeBetween(a.t,b.t,intervals);
  if(dist<=0){elapsed+=dt;if(a.hr!==null&&b.t-a.t<=15){hrSum+=a.hr*dt;hrTime+=dt}continue}
  let at=a.meters;
  while(at<b.meters-1e-6){
   const edge=Math.min(b.meters,(Math.floor((at+1e-6)/MI)+1)*MI),fraction=(edge-at)/dist,time=dt*fraction;
   elapsed+=time;covered+=edge-at;if(b.t-a.t>15)partialGap=true;
   if(a.hr!==null&&b.t-a.t<=15){hrSum+=a.hr*time;hrTime+=time}
   at=edge;if(Math.abs(at-Math.round(at/MI)*MI)<1e-5)close(at);
  }
 }
 const last=points.at(-1).meters;if(last-current>1)close(last);
 return out;
}
export function privateRoute(samples,total){
 // Publish only a trimmed, rotated, normalized schematic. No latitude/longitude,
 // bearings, absolute timestamps, endpoint locations or geographic basemap.
 if(total<1200)return [];
 const valid=samples.filter(s=>s.meters!==null&&s.meters>=500&&s.meters<=total-500&&s.lat!==null&&s.lon!==null&&Math.abs(s.lat)<=90&&Math.abs(s.lon)<=180&&!(s.lat===0&&s.lon===0));
 if(valid.length<5)return [];
 const first=valid[0],angle=Math.PI/3;
 const pts=valid.map(s=>{const x=(s.lon-first.lon)*Math.cos(first.lat*Math.PI/180),y=s.lat-first.lat;return [x*Math.cos(angle)-y*Math.sin(angle),x*Math.sin(angle)+y*Math.cos(angle)]});
 const minX=Math.min(...pts.map(p=>p[0])),minY=Math.min(...pts.map(p=>p[1])),span=Math.max(Math.max(...pts.map(p=>p[0]))-minX,Math.max(...pts.map(p=>p[1]))-minY);
 if(!Number.isFinite(span)||span<=0)return [];
 const stride=Math.max(1,Math.ceil(pts.length/180));
 return pts.filter((_,i)=>i%stride===0||i===pts.length-1).map(([x,y])=>[round((x-minX)/span*1000,0),round((y-minY)/span*1000,0)]);
}
function trace(samples){
 if(samples.length<2)return [];
 const start=samples[0].t,span=Math.max(1,samples.at(-1).t-start),stride=Math.max(1,Math.ceil(samples.length/180));
 return samples.filter((_,i)=>i%stride===0||i===samples.length-1).map(s=>({elapsed:s.t-start,hr:s.hr,pace:s.speed&&s.speed>.5?round(MI/s.speed,1):null,elevation:s.alt===null?null:round(s.alt,1),cadence:s.cadence,power:s.power}));
}
export function summarize(decoded,summary,zones,activity){
 const {records,laps,sessions,events}=decoded;
 const session=sessions.find(s=>s[5]===1)??sessions[0];
 if(!session||session[9]==null||session[8]==null)throw Error('FIT session lacks totals');
 const meters=session[9]/100,seconds=session[8]/1000;
 if(Math.abs(meters-activity.meters)>Math.max(50,activity.meters*.015)||Math.abs(seconds-activity.seconds)>Math.max(30,activity.seconds*.025))throw Error('FIT totals do not match activity');
 const samples=samplesOf(records),intervals=timerIntervals(events,samples);
 if(samples.length<2)throw Error('FIT record samples unavailable');
 const recordedLaps=laps.filter(l=>l[8]!=null&&l[9]!=null&&l[8]>0).map(l=>({meters:l[9]/100,seconds:l[8]/1000,averageHR:number(l[15],1,250),maxHR:number(l[16],1,250),cadence:l[17]==null?null:l[17]*2,power:number(l[19],0,2000)}));
 const info={
  averageHR:number(summary.averageHR,1,250),maxHR:number(summary.maxHR,1,250),averagePower:number(summary.averagePower,1,2000),averageCadence:number(summary.averageRunCadence,1,300),aerobicEffect:number(summary.trainingEffect,0,5),anaerobicEffect:number(summary.anaerobicTrainingEffect,0,5),load:number(summary.activityTrainingLoad),compliance:number(summary.directWorkoutComplianceScore,0,100),groundContactMs:number(summary.groundContactTime,1,1000),verticalOscillationCm:number(summary.verticalOscillation,0,100)
 };
 if(info.averageHR===null)info.averageHR=number(session[16],1,250);
 if(info.maxHR===null)info.maxHR=number(session[17],1,250);
 if(activity.averageHR!==null&&info.averageHR!==null&&Math.abs(activity.averageHR-info.averageHR)>5)throw Error('Heart rate summary mismatch');
 return {meters,seconds,sampleCount:samples.length,info,laps:recordedLaps,splits:mileSplits(samples,intervals),splitBasis:intervals.length?'timer':'elapsed samples',zones:zoneTimes(samples,intervals,zones),route:privateRoute(samples,meters),trace:trace(samples)};
}
function main(){
 const [root,snapshotPath,out]=process.argv.slice(2);
 const snapshot=JSON.parse(readFileSync(snapshotPath,'utf8'));
 const src=JSON.parse(readFileSync(join(root,'exports/garmin_activities.json'),'utf8'));
 const zonePath=join(root,'exports/garmin_heart_rate_zones.json');
 const zones=existsSync(zonePath)?readZones(JSON.parse(readFileSync(zonePath,'utf8'))):null;
 const details={},dates={},seen=new Set(),counts={eligible:0,decoded:0,missing:0,invalid:0,routes:0,zoned:0};
 const publicById=new Map(snapshot.activities.map(a=>[a.id,a]));
 const types=new Set(['running','treadmill_running','trail_running','skating_ws']);
 for(const a of [...src.activities].sort((a,b)=>String(b.startTimeLocal).localeCompare(String(a.startTimeLocal)))){
  if(!types.has(a.activityType?.typeKey)||a.isParent)continue;
  if(a.activityId!=null){if(seen.has(a.activityId))continue;seen.add(a.activityId)}
  const date=String(a.startTimeLocal).slice(0,10),id=date+'-'+(dates[date]=(dates[date]??0)+1),activity=publicById.get(id);
  if(!activity||activity.sport!=='running')continue;
  counts.eligible++;
  const rawId=String(a.activityId);if(!/^\d+$/.test(rawId)){counts.missing++;continue}
  const path=join(root,'fit/run_'+rawId+'.fit'),meta=join(root,'activities/run_'+rawId+'.json');
  if(!existsSync(path)){counts.missing++;continue}
  try{
   let summary={};if(existsSync(meta))summary=JSON.parse(readFileSync(meta,'utf8')).details?.summaryDTO??{};
   const item=summarize(decodeFit(readFileSync(path)),summary,zones,activity);
   details[id]=item;counts.decoded++;if(item.route.length)counts.routes++;if(item.zones?.observed>0)counts.zoned++;
  }catch{counts.invalid++}
 }
 if(!counts.decoded)throw Error('No valid detailed running activities; preserve previous deployment');
 const result={schemaVersion:1,sourceSyncAtUtc:snapshot.sourceSyncAtUtc,zoneConfiguration:zones,counts,details};
 writeFileSync(out,JSON.stringify(result)+'\n');
 console.log('FIT audit: '+JSON.stringify(counts)+'; current zone configuration '+(zones?'available':'unavailable'));
 if(process.env.GITHUB_OUTPUT){const fs=process.env.GITHUB_OUTPUT;import('node:fs').then(({appendFileSync})=>appendFileSync(fs,'decoded='+counts.decoded+'\nmissing='+counts.missing+'\ninvalid='+counts.invalid+'\nroutes='+counts.routes+'\nzoned='+counts.zoned+'\n'))}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main();
