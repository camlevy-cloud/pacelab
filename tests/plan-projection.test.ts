import test from 'node:test';
import assert from 'node:assert/strict';
import {projectDay,countableMileage} from '../src/plan-projection.ts';
import type {Workout} from '../src/model.ts';
const date='2027-01-05',a={requestId:'issue-101',date,kind:'easy' as const,miles:3,prescribedDistanceMiles:3,prescription:'Easy | 3 mi | HR 130-145 bpm',receiptUrl:'https://example.test',observedAtUtc:'2026-12-29T04:00:00Z'};
test('distinct same-date additions count, replay ID counted once, potential calendar overlap not double counted',()=>{const base:Workout[]=[{date,kind:'tempo',name:'Tempo',miles:5,source:'calendar'}];const rows=projectDay(date,base,[a,a,{...a,requestId:'issue-102'}]);assert.equal(rows.length,3);assert.equal(rows.reduce((s,w)=>s+countableMileage(w),0),11);const overlap=projectDay(date,[{...base[0],miles:3}],[a]);assert.equal(overlap[1].ambiguous,true);assert.equal(overlap.reduce((s,w)=>s+countableMileage(w),0),3)});
test('mixed timed workout is visible but mileage not fabricated',()=>{const row=projectDay(date,[],[{...a,miles:null}])[0];assert.equal(row.mileageKnown,false);assert.equal(countableMileage(row),0)});
