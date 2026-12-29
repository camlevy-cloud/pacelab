export type Baseline={date:string;low:number;high:number};
export function validBaseline(value:unknown):value is Baseline{
 if(!value||typeof value!=='object')return false;const r=value as Baseline;
 return typeof r.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(r.date)&&Number.isFinite(r.low)&&Number.isFinite(r.high)&&r.low>0&&r.high>=r.low&&r.high<=300;
}
export function alignedBaseline(dates:string[],raw:unknown){
 const list=Array.isArray(raw)?raw.filter(validBaseline).sort((a,b)=>a.date.localeCompare(b.date)):[];
 return dates.map(date=>list.find(r=>r.date===date)??null);
}
export function recordedPaceBars(splits:unknown){
 if(!Array.isArray(splits))return [];
 let at=0;return splits.flatMap(r=>{
  if(!r||typeof r.meters!=='number'||!Number.isFinite(r.meters)||r.meters<=0||r.meters>1609.344+1||typeof r.seconds!=='number'||!Number.isFinite(r.seconds)||r.seconds<=0)return [];
  const length=Math.min(1,r.meters/1609.344),start=at;at+=length;
  return [{start,end:at,pace:r.seconds/(r.meters/1609.344),partial:r.partial===true}];
 });
}
export function paceLabel(s:number){const v=Math.round(s);return Math.floor(v/60)+':'+String(v%60).padStart(2,'0')}
export function currentBriefReady(b:{date:string;dataQuality?:string;context:{asOf:string}}|null,today:string){return !!b&&b.date===today&&b.dataQuality==='verified'&&b.context.asOf===today}
export function briefExcerpt(s:string){const first=s.trim().split(/\n\s*\n/)[0]??'';if(first.length<=480)return first;const part=first.slice(0,480),end=Math.max(part.lastIndexOf('. '),part.lastIndexOf('! '),part.lastIndexOf('? '));return end>100?part.slice(0,end+1):part.slice(0,part.lastIndexOf(' '))+'…'}
