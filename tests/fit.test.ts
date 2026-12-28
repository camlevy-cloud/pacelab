import {test} from 'node:test';
import assert from 'node:assert/strict';
import {decodeFit,readZones,mileSplits,zoneTimes,privateRoute,summarize} from '../scripts/fit-detail.mjs';
function crc(bytes:Uint8Array){let c=0;for(const b of bytes){c^=b;for(let i=0;i<8;i++)c=(c&1)?(c>>>1)^0xa001:c>>>1}return c}
test('FIT decodes a real-format scalar record and rejects corrupt CRC',()=>{
 const body=Uint8Array.from([0x40,0,0,20,0,2,253,4,0x86,3,1,2,0,1,0,0,0,150]);
 const file=new Uint8Array(14+body.length+2),d=new DataView(file.buffer);file[0]=14;file[1]=0x20;d.setUint32(4,body.length,true);file.set([46,70,73,84],8);d.setUint16(12,crc(file.slice(0,12)),true);file.set(body,14);d.setUint16(file.length-2,crc(file.slice(0,-2)),true);
 assert.deepEqual(decodeFit(file).records,[{253:1,3:150}]);file[15]^=1;assert.throws(()=>decodeFit(file),/CRC/);
});
const zones=readZones([{sport:'DEFAULT',zone1Floor:116,zone2Floor:127,zone3Floor:151,zone4Floor:166,zone5Floor:179,maxHeartRateUsed:196}]);
const sample=(t:number,meters:number,hr:number|null)=>({t,meters,hr,lat:40+meters/100000,lon:-73+meters/200000});
test('zones use active time, exclude gaps, and preserve unclassified duration',()=>{
 const s=[sample(0,0,150),sample(10,40,155),sample(20,80,180),sample(40,120,180)];
 const z=zoneTimes(s,[[0,15],[20,40]],zones);
 assert.deepEqual(z.seconds,[0,0,10,5,0,0]);assert.equal(z.observed,15);assert.equal(z.unknown,20);
});
test('mile boundaries are interpolated; route output is only bounded relative points',()=>{
 const points=Array.from({length:101},(_,i)=>sample(i*5,i*20,150));const splits=mileSplits(points,[[0,500]]);
 assert.equal(splits.length,2);assert.ok(Math.abs(splits[0].meters-1609.344)<.01);assert.ok(Math.abs(splits[0].seconds-402.336)<.02);
 const route=privateRoute(points,2000);assert.ok(route.length>1);assert.ok(route.every(p=>p.length===2&&p.every(v=>v>=0&&v<=1000)));assert.equal(privateRoute(points,1000).length,0);
});
test('session totals must agree with original activity summary',()=>{
 const decoded={records:[{253:10,5:0,3:150},{253:20,5:100000,3:150}],laps:[],sessions:[{5:1,9:100000,8:10000}],events:[]};
 assert.throws(()=>summarize(decoded,{},zones,{meters:2000,seconds:10,averageHR:150}),/totals/);
});
