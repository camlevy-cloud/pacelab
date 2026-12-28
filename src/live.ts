import {privateData} from './private-data.ts';
const raw=privateData().garmin, calendarRaw=privateData().calendar;
import {mergeCalendar} from './calendar.ts';
import type {CalendarSnapshot} from './calendar.ts';
import type {Activity,Workout} from './model.ts';
import {miles,round} from './model.ts';
import {weeks as baseline} from './fixtures.ts';

export type Wellness={date:string;sleep:number|null;nap:number|null;hrv:number|null;restingHR:number|null;battery:number|null;sleepScore:number|null};
export type Snapshot={schemaVersion:number;asOf:string;sourceSyncAtUtc:string;sourceCoverage:{start:string;end:string};sources:Record<string,string>;activities:Activity[];wellness:Wellness[];vo2max:{date:string;value:number}[]};
export const snapshot=raw as Snapshot;
export const activities=snapshot.activities;
export const calendar=calendarRaw as unknown as CalendarSnapshot;
export const plan=mergeCalendar(baseline.slice(0,2).flat(),calendar.events);
export const calendarStale=(now=new Date())=>!calendar.fetchedAtUtc||now.getTime()-Date.parse(calendar.fetchedAtUtc)>24*3600000;
export const easternDate=(date=new Date())=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day};
export const offsetDay=(date:string,offset:number)=>{const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+offset);return d.toISOString().slice(0,10)};
export const monday=(date:string)=>offsetDay(date,-((new Date(date+'T00:00:00Z').getUTCDay()+6)%7));
export const fmt=(date:string)=>new Date(date+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
export const syncLabel=(date:string)=>new Date(date).toLocaleString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
export function period(start:string,end:string,records:Activity[]=activities){const r=records.filter(a=>a.sport==='running'&&a.date>=start&&a.date<=end);return {miles:round(r.reduce((s,a)=>s+a.meters,0)/1609.344),runs:r.length,longest:r.length?round(Math.max(...r.map(a=>miles(a.meters)))):null}}
export function weekData(start:string,records:Activity[]=activities,workouts:Workout[]=plan){const days=Array.from({length:7},(_,i)=>{const date=offsetDay(start,i);const workout=workouts.find(w=>w.date===date);return {date,workout,actual:period(date,date,records).miles}});const complete=days.every(d=>d.workout!==undefined);const planned=complete?round(days.reduce((s,d)=>s+(d.workout?.miles??0),0)):null;const actual=period(start,offsetDay(start,6),records);return {days,planned,actual,remaining:planned===null?null:round(Math.max(0,planned-actual.miles)),percent:planned?Math.round(actual.miles/planned*100):null,plannedRuns:complete?days.filter(d=>(d.workout?.miles??0)>0).length:null}}
export const history=(days:number)=>Array.from({length:days},(_,i)=>{const date=offsetDay(snapshot.asOf,i-days+1);return snapshot.wellness.find(w=>w.date===date)??{date,sleep:null,nap:null,hrv:null,restingHR:null,battery:null,sleepScore:null}});
export function latestWellness(field:Exclude<keyof Wellness,'date'>,date:string){return [...snapshot.wellness].reverse().find(w=>w.date<=date&&w[field]!==null)}
export const volume=()=>Array.from({length:8},(_,i)=>{const start=offsetDay(monday(snapshot.asOf),7*(i-7));return {start,label:fmt(start),value:period(start,offsetDay(start,6)).miles}});
export const skateSummary=()=>{const a=activities.filter(a=>a.sport==='hockey'&&a.date>=offsetDay(snapshot.asOf,-6)&&a.date<=snapshot.asOf);return {sessions:a.length,minutes:round(a.reduce((s,x)=>s+x.seconds,0)/60,1)}};
export const isStale=(now=new Date())=>now.getTime()-Date.parse(snapshot.sourceSyncAtUtc)>24*3600000;
