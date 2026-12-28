import {privateData} from './private-data.ts';
const raw=privateData().context;
import {displayNumber} from './model.ts';
type Window={start:string;end:string;coverageComplete:boolean;recordedRuns:number|null;miles:number|null;longestMiles:number|null;skatingSessions:number|null;skatingMinutes:number|null};
type Eff={start:string;end:string;n:number|null;coverageComplete:boolean;lowConfidence:boolean;medianBeatsPerMile:number|null;meanDistanceMiles:number|null};
type LoadValues={ctlProxy:number|null;atlProxy:number|null;tsbProxy:number|null;ratio7dTo28d:number|null};
type Load=LoadValues&{end:string|null;coverageComplete:boolean;missingActivities:number|null;knownLoadOnly:LoadValues};
type Context={asOf:string|null;sourceSyncAtUtc:string|null;generatedAtUtc:string|null;training:Record<string,Window>|null;completedWeeks:Window[];trainingLoad:Load|null;efficiency:Record<string,{current:Eff;previous:Eff}>|null};
export const context=raw as unknown as Context;
const fmt=(d:string)=>new Date(d+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
const val=(v:number|null|undefined,unit='')=>v==null?'Unavailable':displayNumber(v)+unit;
function Metric({label,value,foot}:{label:string;value:string;foot?:string}){return <div className="metric"><small>{label}</small><strong>{value}</strong>{foot&&<small>{foot}</small>}</div>}
export function CentralAnalytics(){
 const l=context.trainingLoad,e=context.efficiency?.['28'];
 return <><section className="card"><h2>Training load</h2>{l?<><div className="metrics"><Metric label="CTL proxy" value={val(l.ctlProxy)}/><Metric label="ATL proxy" value={val(l.atlProxy)}/><Metric label="TSB proxy" value={val(l.tsbProxy)}/><Metric label="7d / 28d load ratio" value={val(l.ratio7dTo28d)}/></div>{!l.coverageComplete&&<><p className="muted">Incomplete history: {l.missingActivities??'Unknown number of'} activities lack load. Known-load-only estimates:</p><div className="metrics"><Metric label="CTL" value={val(l.knownLoadOnly.ctlProxy)}/><Metric label="ATL" value={val(l.knownLoadOnly.atlProxy)}/><Metric label="TSB" value={val(l.knownLoadOnly.tsbProxy)}/></div></>}<small>Closed days through {l.end?fmt(l.end):'unknown date'}. Mathematical proxies, not injury predictions.</small></>:<p>Load context unavailable.</p>}</section><section className="card"><h2>Aerobic efficiency · T02</h2>{e?<><div className="metrics"><Metric label="Current 28 days" value={val(e.current.medianBeatsPerMile,' beats/mi')} foot={(e.current.n??0)+' eligible runs'}/><Metric label="Previous 28 days" value={val(e.previous.medianBeatsPerMile,' beats/mi')} foot={(e.previous.n??0)+' eligible runs'}/></div><small>{e.current.lowConfidence||e.previous.lowConfidence?'Small sample or incomplete coverage; no firm directional conclusion. ':''}Outdoor cohort; mixed effort, route and wrist-HR limitations apply. Lower is not automatically better.</small></>:<p>Efficiency context unavailable.</p>}</section></>;
}
