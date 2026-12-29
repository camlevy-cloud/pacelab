import type {Activity} from './model.ts';
import {detailData} from './activity-detail.tsx';
import {privateData} from './private-data.ts';
import {recordedPaceBars,paceLabel} from './home-chart-model.ts';
type HRPoint={elapsed:number;hr:number|null};
export function LatestActivityChart({activity}:{activity:Activity}){
 const d=detailData.details[activity.id];
 if(activity.sport==='running'){
  const rows=recordedPaceBars(d?.splits);
  if(!rows.length)return <p className="muted">Mile split data not available yet.</p>;
  const total=rows.at(-1)!.end,top=Math.max(180,Math.ceil(Math.max(...rows.map(r=>r.pace))/180)*180),y=(v:number)=>126-v/top*106,x=(v:number)=>34+v/total*288;
  const skip=Math.max(1,Math.ceil(total/7)),ticks=Array.from({length:Math.floor(total/skip)+1},(_,i)=>i*skip);
  return <div className="activityHomeChart"><h3>Pace by mile</h3><svg className="fixedChart" viewBox="0 0 340 155" role="img" aria-label={rows.map((r,i)=>'Split '+(i+1)+': '+paceLabel(r.pace)+' per mile').join(', ')}>{[0,1,2,3].map(i=>{const v=top*i/3;return <g key={i}><line x1="34" x2="322" y1={y(v)} y2={y(v)} stroke="var(--line)"/><text x="29" y={y(v)+3} fontSize="8" textAnchor="end" fill="var(--muted)">{paceLabel(v)}</text></g>})}{rows.map((r,i)=><rect key={i} x={x(r.start)+.7} y={y(r.pace)} width={Math.max(.5,x(r.end)-x(r.start)-1.4)} height={126-y(r.pace)} rx="1.5" fill="var(--green)"><title>{(r.end-r.start).toFixed(2)} mi · {paceLabel(r.pace)}/mi{r.partial?' · recording gap':''}</title></rect>)}{ticks.map(v=><text key={v} x={x(v)} y="139" fontSize="9" textAnchor="middle" fill="var(--muted)">{v}</text>)}<text x="322" y="151" fontSize="8" textAnchor="end" fill="var(--muted)">Miles</text></svg><small>Recorded FIT distance splits; taller bars = slower pace. {d?.splitBasis==='timer'?'Timer-active pace.':'Elapsed sample pace.'}</small></div>
 }
 const raw=privateData().details.nonRunningHr as Record<string,HRPoint[]>|undefined;
 const trace=(raw?.[activity.id]??d?.trace??[]).filter(r=>Number.isFinite(r.elapsed)&&r.elapsed>=0);
 const values=trace.filter(r=>r.hr!==null&&Number.isFinite(r.hr));
 if(values.length<2)return <p className="muted">Heart-rate timeline not available yet.</p>;
 const max=Math.ceil((Math.max(...values.map(r=>r.hr!))+5)/10)*10,min=Math.max(0,Math.floor((Math.min(...values.map(r=>r.hr!))-5)/10)*10),end=Math.max(1,trace.at(-1)!.elapsed),x=(s:number)=>34+s/end*288,y=(v:number)=>126-(v-min)/Math.max(1,max-min)*106;
 let path='',prev=false;for(const r of trace){if(r.hr===null||!Number.isFinite(r.hr)){prev=false;continue}path+=(prev?' L':' M')+x(r.elapsed)+' '+y(r.hr);prev=true}
 return <div className="activityHomeChart"><h3>Heart rate over time</h3><svg className="fixedChart" viewBox="0 0 340 155" role="img" aria-label="Recorded heart rate over elapsed activity time">{[0,.5,1].map(f=><g key={f}><line x1="34" x2="322" y1={y(min+f*(max-min))} y2={y(min+f*(max-min))} stroke="var(--line)"/><text x="29" y={y(min+f*(max-min))+3} fontSize="8" textAnchor="end" fill="var(--muted)">{Math.round(min+f*(max-min))}</text></g>)}<path d={path} fill="none" stroke="var(--green)" strokeWidth="2"/>{[0,.25,.5,.75,1].map(f=><text key={f} x={x(end*f)} y="139" textAnchor="middle" fontSize="8" fill="var(--muted)">{Math.round(end*f/60)}</text>)}<text x="322" y="151" fontSize="8" textAnchor="end" fill="var(--muted)">Minutes</text></svg><small>Garmin wrist HR · recorded samples</small></div>
}
