import assert from 'node:assert/strict';
import {test} from 'node:test';
import {weeks,activities,DEMO_DATE} from '../src/fixtures.ts';
import {weekProgress,daysUntil,pace,canSubmit,cancelRequest,demoDecision,freshness,displayNumber} from '../src/model.ts';
test('weekly totals use actual activities and exclude hockey',()=>{assert.deepEqual(weekProgress(weeks[1],activities),{planned:18.05,actual:5,remaining:13.05,percent:28,runs:1,plannedRuns:4});assert.equal(weekProgress(weeks[0],activities).actual,25.5)});
test('countdown and pace are calculated',()=>{assert.equal(daysUntil(DEMO_DATE,'2027-03-21'),73);assert.equal(pace(activities[0]),'8:41/mi');assert.equal(pace(activities[2]),'—')});
test('request validation and cancellation',()=>{assert.equal(canSubmit('2027-01-07','  ',DEMO_DATE),false);assert.equal(canSubmit('2027-01-06','Example request',DEMO_DATE),false);assert.equal(canSubmit('2027-01-07','Example request',DEMO_DATE),true);assert.equal(cancelRequest({id:'test',date:DEMO_DATE,message:'demo',createdAt:'',status:'queued'}).status,'cancelled')});
test('approval state cannot silently switch after decision',()=>{assert.equal(demoDecision('pending','approved'),'approved');assert.equal(demoDecision('declined','approved'),'declined')});
test('freshness distinguishes older and incomplete observations',()=>{assert.equal(freshness('2027-01-06',DEMO_DATE,true),'Older data');assert.equal(freshness(DEMO_DATE,DEMO_DATE,false),'Sync incomplete')});

test('display numbers use at most one decimal without changing training calculations',()=>{
 for(const [input,expected] of [[24.56,'24.6'],[88.31,'88.3'],[3.25,'3.3'],[18.05,'18.1'],[7.41,'7.4'],[150,'150'],[0,'0'],[57.94,'57.9'],[null,'—'],[NaN,'—']] as const)assert.equal(displayNumber(input),expected);
 const week=weekProgress(weeks[1],activities);assert.equal(week.planned,18.05);assert.equal(week.remaining,13.05);assert.equal(displayNumber(week.planned),'18.1');assert.equal(pace(activities[0]),'8:41/mi');
});
