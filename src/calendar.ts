import type {Workout} from './model.ts';
export type CalendarWorkout=Pick<Workout,'date'|'name'|'kind'|'miles'>;
export type CalendarSnapshot={schemaVersion:number;source:string;retrievedOn:string;fetchedAtUtc:string|null;events:CalendarWorkout[];referenceComparison:{referenceDate:string;expected:number;matched:number;additional:number;missing:number;status:string}|null};
const monday=(date:string)=>{const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));return d.toISOString().slice(0,10)};
const key=(w:CalendarWorkout)=>w.kind+':'+Math.round(w.miles*1000);
// Match by week, type and exact prescribed distance, never assume absence means cancellation.
// A complete uniquely reconciled week can move original sessions without counting them twice.
export function mergeCalendar(baseline:Workout[],events:CalendarWorkout[]):Workout[]{
 const result=new Map(baseline.map(w=>[w.date,{...w,source:'baseline' as const} as Workout]));
 const groups=new Map<string,CalendarWorkout[]>();
 for(const e of events){const k=monday(e.date);groups.set(k,[...(groups.get(k)??[]),e])}
 for(const [week,rows] of groups){
  const original=baseline.filter(w=>monday(w.date)===week&&w.miles>0);
  const available=new Set(original);
  const matches=new Map<CalendarWorkout,Workout>();
  for(const e of rows){const match=[...available].filter(w=>key(w)===key(e)&&w.date===e.date);if(match.length===1){matches.set(e,match[0]);available.delete(match[0])}}
  for(const e of rows){if(matches.has(e))continue;const match=[...available].filter(w=>key(w)===key(e));const candidates=rows.filter(x=>!matches.has(x)&&key(x)===key(e));if(match.length===1&&candidates.length===1){matches.set(e,match[0]);available.delete(match[0])}}
  for(const [e,w] of matches){if(e.date!==w.date)result.set(w.date,{date:w.date,name:'Moved to '+e.date,miles:0,kind:'rest',source:'calendar',context:'Matching workout appears on '+e.date+' in the synchronized calendar; not an independently confirmed rest day.'})}
  const byDay=new Map<string,CalendarWorkout[]>();
  for(const e of rows)byDay.set(e.date,[...(byDay.get(e.date)??[]),e]);
  for(const [date,day] of byDay){
   const e=day[0],old=matches.get(e),sameDay=baseline.find(w=>w.date===date&&w.miles>0);
   const context=day.length>1?'Multiple synchronized running sessions. '+day.map(x=>x.name).join(' / '):old&&old.date!==date?'Matched original workout on '+old.date:!old&&sameDay?'Calendar differs from baseline; review original plan.':'Calendar workout; detailed targets not provided.';
   result.set(date,{...e,name:day.map(x=>x.name).join(' + '),miles:day.reduce((s,x)=>s+x.miles,0),source:'calendar',context});
  }
 }
 return [...result.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
