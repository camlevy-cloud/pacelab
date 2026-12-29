export type Workout = {date:string; name:string; miles:number; kind:'easy'|'tempo'|'intervals'|'long'|'rest'; context?:string; source?:'baseline'|'calendar'|'pacelab';prescription?:string;receiptUrl?:string;requestId?:string;mileageKnown?:boolean;ambiguous?:boolean};
export type Activity = {id:string;date:string;name:string;sport:'running'|'hockey';meters:number;seconds:number;averageHR:number|null;gainM:number|null};
export type RequestRecord = {id:string;date:string;message:string;status:'queued'|'cancelled';createdAt:string};
export type Decision = 'pending'|'declined'|'approved';
export const metersPerMile=1609.344;
export const miles=(meters:number)=>meters/metersPerMile;
export const round=(x:number,n=2)=>Math.round((x+Number.EPSILON)*10**n)/10**n;
// Display precision only: keep original observations and calculations unchanged.
const displayFormatter = new Intl.NumberFormat('en-US',{maximumFractionDigits:1,minimumFractionDigits:0,useGrouping:false});
export const displayNumber=(value:number|null|undefined)=>value==null||!Number.isFinite(value)?'—':displayFormatter.format(value===0?0:value);
export const pace=(a:Activity)=>{if(a.sport!=='running'||a.meters<=0)return '—';const s=Math.round(a.seconds/miles(a.meters));return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}/mi`};
export const duration=(s:number)=>`${Math.floor(s/3600)}:${String(Math.floor(s%3600/60)).padStart(2,'0')}:${String(Math.round(s%60)).padStart(2,'0')}`;
export const weekProgress=(plan:Workout[],acts:Activity[])=>{const dates=new Set(plan.map(w=>w.date));const completed=acts.filter(a=>a.sport==='running'&&dates.has(a.date));const planned=round(plan.reduce((s,w)=>s+w.miles,0));const actual=round(completed.reduce((s,a)=>s+miles(a.meters),0));return {planned,actual,remaining:round(Math.max(0,planned-actual)),percent:planned?Math.round(actual/planned*100):null,runs:completed.length,plannedRuns:plan.filter(w=>w.miles>0).length}};
export const daysUntil=(from:string,to:string)=>Math.round((Date.parse(to+'T00:00:00Z')-Date.parse(from+'T00:00:00Z'))/86400000);
export function freshness(snapshotDate:string,today:string,ok:boolean){return !ok?'Sync incomplete':snapshotDate!==today?'Older data':'Updated today'}
export function canSubmit(date:string,message:string,today:string){return /^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date+'T00:00:00Z'))&&date>=today&&message.trim().length>=3&&message.length<=2000}
export function cancelRequest(r:RequestRecord):RequestRecord{return r.status==='queued'?{...r,status:'cancelled'}:r}
export function demoDecision(current:Decision,next:Decision):Decision{return current==='pending'&&next!=='pending'?next:current}
