import type {Workout} from './model.ts';
export type Addition={requestId:string;date:string;kind:'easy'|'tempo'|'intervals'|'long';miles:number|null;prescribedDistanceMiles:number;prescription:string;receiptUrl:string;observedAtUtc:string};
export function projectDay(date:string,base:Workout[],additions:Addition[]):Workout[]{
 const existing=base.filter(w=>w.date===date&&w.miles>0);
 const rows=additions.filter(a=>a.date===date);
 const seen=new Set<string>();
 const pacelab:Workout[]=[];
 for(const a of rows){
  if(seen.has(a.requestId))continue;seen.add(a.requestId);
  // Calendar has no stable event ID. A same-distance calendar record could be
  // this addition or a separate Runna run: show both, do not silently double count.
  const ambiguous=a.miles!==null&&existing.some(w=>w.source==='calendar'&&Math.abs(w.miles-a.miles!)<.05);
  const label=a.kind==='long'?'Long Run':a.kind==='intervals'?'Intervals':a.kind==='tempo'?'Tempo':'Easy Run';
  const name=(a.miles===null?'':Number(a.miles.toFixed(2))+'mi ')+label;
  pacelab.push({date,name,kind:a.kind,miles:a.miles??0,source:'pacelab',requestId:a.requestId,prescription:a.prescription,receiptUrl:a.receiptUrl,mileageKnown:a.miles!==null,ambiguous,context:ambiguous?'Intervals.icu verified earlier; possible calendar overlap, excluded from extra mileage until reconciled.':a.miles===null?'Intervals.icu verified earlier; timed steps make total mileage unknown.':'Intervals.icu verified earlier; current Garmin presence unconfirmed.'});
 }
 return [...existing,...pacelab];
}
export const countableMileage=(w:Workout)=>w.ambiguous||w.mileageKnown===false?0:w.miles;
