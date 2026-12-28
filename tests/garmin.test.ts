import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalize} from '../scripts/normalize-garmin.mjs';
const snap=JSON.parse(readFileSync(new URL('../src/data/garmin.json',import.meta.url),'utf8'));
test('normalized snapshot has only allowlisted fields and valid numeric observations',()=>{
 assert.deepEqual(Object.keys(snap).sort(),['activities','asOf','schemaVersion','sourceCoverage','sourceSyncAtUtc','sources','vo2max','wellness'].sort());
 assert.ok(Number.isFinite(Date.parse(snap.sourceSyncAtUtc)));
 for(const a of snap.activities){assert.deepEqual(Object.keys(a).sort(),['id','date','name','sport','meters','seconds','averageHR','gainM'].sort());assert.ok(a.date<=snap.asOf);assert.ok(a.seconds>0);assert.ok(a.meters>=0);assert.ok(['running','hockey'].includes(a.sport));assert.ok(['Run','Treadmill run','Trail run','Skating / hockey'].includes(a.name));assert.match(a.id,/^\d{4}-\d{2}-\d{2}-\d+$/)}
 assert.equal(new Set(snap.activities.map(a=>a.id)).size,snap.activities.length);
 for(const w of snap.wellness){assert.deepEqual(Object.keys(w).sort(),['date','sleep','nap','hrv','restingHR','battery','sleepScore'].sort());for(const k of Object.keys(w).filter(k=>k!=='date'))assert.ok(w[k]===null||Number.isFinite(w[k]));assert.ok(w.date<=snap.asOf)}
 for(const v of snap.vo2max){assert.deepEqual(Object.keys(v).sort(),['date','value']);assert.ok(v.value>0&&v.date<=snap.asOf)}
});
test('source normalization excludes private fields, invalid battery values, non-running distance and future records',()=>{
 const asOf='2026-12-28',time='2026-12-28T05:24:29Z';const f=data=>({lastUpdated:time,currentRangeRefreshed:true,chunks:[{data}]});
 const a=(id,type,distance)=>({activityId:id,activityType:{typeKey:type},startTimeLocal:asOf+' 00:01:00',duration:3600,distance,averageHR:150,ownerId:1,startLatitude:42,activityName:'private name'});
 const raw={'exports/sync_status.json':{status:'ok',runAtUtc:time,activityCount:3},'exports/garmin_activities.json':{lastUpdated:time,startDate:'2026-01-01',endDate:asOf,activities:[a(1,'running',1609.344),a(2,'skating_ws',5000),a(3,'hiking',5000)]},'exports/garmin_hrv.json':f({hrvSummaries:[{calendarDate:asOf,lastNightAvg:75}]}),'exports/garmin_sleep.json':f([{calendarDate:asOf,sleepTimeSeconds:0,napTimeSeconds:0}]),'exports/garmin_daily_wellness.json':f({data:[{calendarDate:asOf,heartRate:{restingValue:40},bodyBattery:{latestValue:null}}]}),'exports/garmin_body_battery.json':f([{date:asOf,bodyBatteryValueDescriptorDTOList:[{bodyBatteryValueDescriptorKey:'timestamp',bodyBatteryValueDescriptorIndex:0},{bodyBatteryValueDescriptorKey:'bodyBatteryLevel',bodyBatteryValueDescriptorIndex:1}],bodyBatteryValuesArray:[[1,55],[2,null]]}]),'exports/garmin_vo2max.json':f([{generic:{calendarDate:asOf,vo2MaxPreciseValue:57.9,sport:'RUNNING'}},{generic:{calendarDate:'2026-12-29',vo2MaxPreciseValue:60,sport:'RUNNING'}}]),'readiness/latest.json':{date:asOf,dataQuality:{syncRunAtUtc:time},training:{running7d:{miles:1,runs:1}}}};
 const s=normalize(raw);assert.equal(s.activities.length,2);assert.equal(s.activities.find(a=>a.sport==='hockey').meters,0);assert.ok(!JSON.stringify(s).includes('private name'));assert.ok(!('startLatitude' in s.activities[0]));assert.equal(s.wellness[0].sleep,null);assert.equal(s.wellness[0].battery,55);assert.equal(s.vo2max.length,1);
 raw['exports/sync_status.json'].status='error';assert.throws(()=>normalize(raw),/not successful/);
});
