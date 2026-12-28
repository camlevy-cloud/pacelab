// In-memory only: fetched after authenticated access, never bundled or persisted.
type Bundle={schemaVersion:1;sourceCommit:string;garmin:Record<string,unknown>;context:Record<string,unknown>;calendar:Record<string,unknown>;details:Record<string,unknown>};
let data:Bundle|undefined;
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
export function validateBundle(v:unknown):Bundle{
 if(!record(v)||v.schemaVersion!==1||typeof v.sourceCommit!=='string'||!(/^[a-f0-9]{40}$/.test(v.sourceCommit))||!record(v.garmin)||!record(v.context)||!record(v.calendar)||!record(v.details))throw Error('Invalid private snapshot');
 const {garmin:g,context:c,calendar:cal,details:d}=v;
 if(g.schemaVersion!==1||c.schemaVersion!==1||cal.schemaVersion!==1||d.schemaVersion!==1||typeof g.sourceSyncAtUtc!=='string'||!Number.isFinite(Date.parse(g.sourceSyncAtUtc))||g.sourceSyncAtUtc!==c.sourceSyncAtUtc||g.sourceSyncAtUtc!==d.sourceSyncAtUtc||g.asOf!==c.asOf||!record(g.sourceCoverage)||!Array.isArray(g.activities)||!Array.isArray(g.wellness)||!Array.isArray(g.vo2max)||!Array.isArray(cal.events)||!record(d.details)||!record(d.counts)||!Array.isArray(c.completedWeeks)||!record(c.training)||typeof cal.fetchedAtUtc!=='string'||!Number.isFinite(Date.parse(cal.fetchedAtUtc)))throw Error('Incomplete or inconsistent private snapshot');
 return v as Bundle;
}
export function setPrivateData(v:unknown){data=validateBundle(v);}
export function privateData(){if(!data)throw Error('Private data not loaded');return data;}
