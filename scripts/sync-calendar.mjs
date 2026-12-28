import {readFileSync,writeFileSync,renameSync,appendFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const easternDate=d=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
function validDate(date){
  return /^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date+'T00:00:00Z'))&&new Date(date+'T00:00:00Z').toISOString().slice(0,10)===date;
}
function eventDate(raw){
  if(!/^\d{8}(?:T\d{6}Z?)?$/.test(raw))throw Error('Unsupported workout start date');
  const date=raw.slice(0,4)+'-'+raw.slice(4,6)+'-'+raw.slice(6,8);
  if(!validDate(date))throw Error('Invalid workout date');
  if(raw.endsWith('Z')){
    const time=date+'T'+raw.slice(9,11)+':'+raw.slice(11,13)+':'+raw.slice(13,15)+'Z';
    if(!Number.isFinite(Date.parse(time)))throw Error('Invalid UTC workout time');
    return easternDate(new Date(time));
  }
  return date;
}
function decodeText(s){return s.replace(/\\([nN,;\\])/g,(_,c)=>/[nN]/.test(c)?' ':c).replace(/\s+/g,' ').trim()}
function workout(summary){
  const s=decodeText(summary);
  // Only Runna-formatted workout titles are eligible. Never expose other calendar events.
  const prefix=/\bW\d{1,2}\s+(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*\s+(.+?)\s*[-–—]\s*(.+)$/i.exec(s);
  if(!prefix)return null;
  const type=prefix[1].toLowerCase();
  const kind=/long/.test(type)?'long':/easy|recovery/.test(type)?'easy':/tempo|threshold/.test(type)?'tempo':/interval|speed|hill|fartlek|repeat|race|time trial|progression/.test(type)?'intervals':null;
  if(!kind)return null;
  const match=/^(.+?)\s*\(\s*(\d+(?:\.\d+)?)\s*(mi|km)\s*\)\s*$/i.exec(prefix[2]);
  if(!match)throw Error('Recognized running workout missing a supported distance');
  const name=match[1].trim();
  if(!name||name.length>100||/https?:|www\.|[\x00-\x1f]/i.test(name))throw Error('Unsupported workout title');
  const miles=Number(match[2])/(match[3].toLowerCase()==='km'?1.609344:1);
  if(!Number.isFinite(miles)||miles<=0||miles>100)throw Error('Invalid workout distance');
  return {name,kind,miles:Math.round(miles*1000)/1000};
}
export function parseCalendar(ics){
  if(typeof ics!=='string'||ics.length>2_000_000)throw Error('Invalid calendar payload');
  const lines=ics.replace(/^\uFEFF/,'').replace(/\r\n[ \t]|\n[ \t]|\r[ \t]/g,'').split(/\r\n|\n|\r/);
  if(!lines.some(l=>l.trim()==='BEGIN:VCALENDAR')||!lines.some(l=>l.trim()==='END:VCALENDAR'))throw Error('Calendar response is not iCalendar');
  let event=null,alarmDepth=0;const output=new Map();
  for(const line of lines){
    if(line==='BEGIN:VEVENT'){if(event)throw Error('Nested events');event={};alarmDepth=0;continue}
    if(!event)continue;
    if(line==='BEGIN:VALARM'){alarmDepth++;continue}
    if(line==='END:VALARM'){alarmDepth--;continue}
    if(alarmDepth)continue;
    if(line==='END:VEVENT'){
      if(event.STATUS?.toUpperCase()!=='CANCELLED'){
        const w=workout(event.SUMMARY??'');
        if(w){
          if(!event.DTSTART||event.RRULE||event.RDATE||event['RECURRENCE-ID'])throw Error('Unsupported recurring or undated workout');
          const row={date:eventDate(event.DTSTART),...w};
          const key=event.UID??JSON.stringify(row);
          if(output.has(key)&&JSON.stringify(output.get(key))!==JSON.stringify(row))throw Error('Conflicting workout revisions');
          output.set(key,row);
        }
      }
      event=null;continue;
    }
    const idx=line.indexOf(':');if(idx<0)continue;
    const key=line.slice(0,idx).split(';')[0].toUpperCase();
    if(['SUMMARY','DTSTART','UID','STATUS','RRULE','RDATE','RECURRENCE-ID'].includes(key))event[key]=line.slice(idx+1);
  }
  if(event)throw Error('Unterminated event');
  return [...output.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.name.localeCompare(b.name));
}
const signature=e=>[e.date,e.kind,Math.round(e.miles*1000),e.name.toLowerCase().replace(/\s+/g,' ').trim()].join('|');
export function compareReference(events,reference){
  const eligible=events.filter(e=>e.date>=reference.windowStart&&e.date<reference.windowEndExclusive);
  const count=arr=>{const m=new Map();for(const e of arr){const k=signature(e);m.set(k,(m.get(k)??0)+1)}return m};
  const a=count(eligible),b=count(reference.events);let matched=0;
  for(const [k,n] of b)matched+=Math.min(n,a.get(k)??0);
  return {referenceDate:reference.retrievedOn,expected:reference.events.length,matched,additional:eligible.length-matched,missing:reference.events.length-matched,status:matched===reference.events.length&&eligible.length===matched?'matched':'different'};
}
async function main(){
  const [out,ref]=process.argv.slice(2);
  const reference=JSON.parse(readFileSync(ref,'utf8'));
  const input=process.env.GARMIN_CALENDAR_URL;
  if(!input)throw Error('Calendar secret is missing');
  let url;try{url=new URL(input.trim().replace(/^webcal:/i,'https:'))}catch{throw Error('Invalid calendar secret URL')}
  const permitted=u=>u.protocol==='https:'&&u.hostname==='connect.garmin.com'&&!u.username&&!u.password&&!u.port;
  if(!permitted(url))throw Error('Calendar secret must be an HTTPS Garmin Connect subscription URL');
  let response;
  try{
    for(let i=0;i<4;i++){
      response=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(20000),headers:{Accept:'text/calendar, text/plain;q=0.8'}});
      if(![301,302,303,307,308].includes(response.status))break;
      const location=response.headers.get('location');
      if(!location)throw Error('redirect');
      url=new URL(location,url);if(!permitted(url))throw Error('redirect');
    }
  }catch{throw Error('Garmin calendar network or redirect failure')}
  if(!response?.ok)throw Error('Garmin calendar returned HTTP '+(response?.status??'unknown'));
  if(Number(response.headers.get('content-length'))>2_000_000)throw Error('Calendar response too large');
  const reader=response.body?.getReader();if(!reader)throw Error('Empty calendar response');
  const decoder=new TextDecoder();let text='',size=0;
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>2_000_000){await reader.cancel();throw Error('Calendar response too large')}text+=decoder.decode(value,{stream:true})}
  text+=decoder.decode();
  const events=parseCalendar(text);
  if(!events.length)throw Error('No recognized Runna workouts in direct feed; preserve previous deployment');
  const now=new Date(),comparison=compareReference(events,reference);
  const snapshot={schemaVersion:1,source:'garmin-ics',retrievedOn:easternDate(now),fetchedAtUtc:now.toISOString(),events,referenceComparison:comparison};
  writeFileSync(out+'.tmp',JSON.stringify(snapshot,null,2)+'\n');renameSync(out+'.tmp',out);
  console.log('Calendar validated: '+events.length+' Runna workouts; Google reference '+comparison.matched+'/'+comparison.expected+' matched, '+comparison.additional+' additional, '+comparison.missing+' missing.');
  if(process.env.GITHUB_OUTPUT)appendFileSync(process.env.GITHUB_OUTPUT,'reference_status='+comparison.status+'\n');
  if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,'## Garmin calendar\nRecognized workouts: '+events.length+'\n\nGoogle Calendar reference ('+comparison.referenceDate+'): '+comparison.matched+'/'+comparison.expected+' matched; '+comparison.additional+' additional; '+comparison.missing+' missing.\n');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error('Calendar sync failed: '+(e instanceof Error&&/^(Calendar |Garmin calendar |No recognized |Invalid calendar |Recognized running |Unsupported |Conflicting |Nested |Unterminated )/.test(e.message)?e.message:'Unexpected calendar processing error'));process.exitCode=1});
