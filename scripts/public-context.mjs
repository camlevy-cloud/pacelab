import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const timestamp=x=>typeof x==='string'&&Number.isFinite(Date.parse(x));
const n=(x,min=0,max=Infinity)=>typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max?x:null;
const count=x=>Number.isInteger(x)&&x>=0?x:null;
function window(w){
 if(!w||!validDate(w.start)||!validDate(w.end)||w.start>w.end)throw Error('Invalid training window');
 return {start:w.start,end:w.end,coverageComplete:w.coverageComplete===true,recordedRuns:count(w.recordedRuns),miles:w.coverageComplete===true?n(w.miles):null,longestMiles:w.coverageComplete===true?n(w.longestMiles):null,skatingSessions:count(w.skatingSessions),skatingMinutes:n(w.skatingMinutes)};
}
function efficiency(w){
 if(!w||!validDate(w.start)||!validDate(w.end)||w.start>w.end)throw Error('Invalid efficiency window');
 return {start:w.start,end:w.end,n:count(w.n),coverageComplete:w.coverageComplete===true,lowConfidence:w.lowConfidence!==false,medianBeatsPerMile:n(w.medianBeatsPerMile),meanDistanceMiles:n(w.meanDistanceMiles)};
}
export function publicContext(c,cal,garmin){
 if(c.schemaVersion!==1||cal.schemaVersion!==1||!validDate(c.asOf)||!timestamp(c.sourceSyncAtUtc)||!timestamp(c.generatedAtUtc)||c.sourceSyncAtUtc!==garmin.sourceSyncAtUtc||c.asOf!==garmin.asOf)throw Error('Coaching context is not aligned with Garmin export; retain previous deployment');
 if(cal.source!=='garmin-ics'||!timestamp(cal.fetchedAtUtc)||!validDate(cal.retrievedOn)||!Array.isArray(cal.events)||!cal.events.length||JSON.stringify(c.calendar)!==JSON.stringify(cal))throw Error('Private calendar and coaching context not aligned');
 const events=cal.events.map(e=>{
  if(!validDate(e.date)||typeof e.name!=='string'||!e.name.trim()||e.name.length>100||/https?:|www\.|[\x00-\x1f]/i.test(e.name)||!['easy','tempo','intervals','long'].includes(e.kind)||n(e.miles,.001,100)===null)throw Error('Invalid private calendar event');
  return {date:e.date,name:e.name,kind:e.kind,miles:e.miles};
 });
 const windows=Object.fromEntries(['rolling7','rolling28','currentWeek','lastCompletedWeek','previousCompletedWeek'].map(k=>[k,window(c.training[k])]));
 const load=c.trainingLoad;
 const safeLoad=load?{end:validDate(load.end)?load.end:null,coverageComplete:load.coverageComplete===true,missingActivities:count(load.missingActivities),ctlProxy:n(load.ctlProxy),atlProxy:n(load.atlProxy),tsbProxy:n(load.tsbProxy,-Infinity),ratio7dTo28d:n(load.ratio7dTo28d),knownLoadOnly:{ctlProxy:n(load.knownLoadOnly?.ctlProxy),atlProxy:n(load.knownLoadOnly?.atlProxy),tsbProxy:n(load.knownLoadOnly?.tsbProxy,-Infinity),ratio7dTo28d:n(load.knownLoadOnly?.ratio7dTo28d)}}:null;
 const context={schemaVersion:1,asOf:c.asOf,sourceSyncAtUtc:c.sourceSyncAtUtc,generatedAtUtc:c.generatedAtUtc,training:windows,completedWeeks:c.completedWeeks.map(window),trainingLoad:safeLoad,efficiency:Object.fromEntries(['28','56'].map(k=>[k,{current:efficiency(c.efficiency[k].current),previous:efficiency(c.efficiency[k].previous)}]))};
 return {context,calendar:{schemaVersion:1,source:'garmin-ics',retrievedOn:cal.retrievedOn,fetchedAtUtc:cal.fetchedAtUtc,events,referenceComparison:null}};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [root,garminPath,contextPath,calendarPath]=process.argv.slice(2);
 const read=p=>JSON.parse(readFileSync(p,'utf8'));
 const r=publicContext(read(root+'/coaching-context/latest.json'),read(root+'/calendar/latest.json'),read(garminPath));
 writeFileSync(contextPath,JSON.stringify(r.context)+'\n');writeFileSync(calendarPath,JSON.stringify(r.calendar)+'\n');
 console.log('Verified centralized context and calendar:',r.context.asOf,r.calendar.events.length+' events; private narratives and check-ins excluded.');
}
