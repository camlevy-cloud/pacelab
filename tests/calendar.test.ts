import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseCalendar,compareReference} from '../scripts/sync-calendar.mjs';
import {mergeCalendar} from '../src/calendar.ts';
import {weeks} from '../src/fixtures.ts';
import {readFileSync} from 'node:fs';
const ref=JSON.parse(readFileSync(new URL('../src/data/calendar-reference.json',import.meta.url),'utf8'));
const make=(date:string,summary:string,uid:string,status='CONFIRMED')=>['BEGIN:VEVENT','UID:'+uid,'DTSTART;VALUE=DATE:'+date,'SUMMARY:'+summary,'STATUS:'+status,'DESCRIPTION:Private information','END:VEVENT'].join('\r\n');
test('calendar parses real reference workout naming pattern and excludes private events',()=>{
 const ics=['BEGIN:VCALENDAR',make('20261229','W3 Tue Tempo - Tempo 2 Miles (5mi)','a'),make('20261230','W3 Wed Intervals - 1km Repeats (6mi)','b'),make('20261231','W3 Thu Easy Run - 5mi Easy Run (5mi)','c'),make('20270101','W3 Fri Long Run - 9.5mi Long Run (9.5mi)','d'),make('20270102','Private appointment','e'),make('20270103','W3 Sun Easy Run - Easy (5mi)','f','CANCELLED'),'END:VCALENDAR'].join('\r\n');
 const rows=parseCalendar(ics);assert.deepEqual(rows,ref.events);assert.equal(compareReference(rows,ref).status,'matched');assert.ok(!JSON.stringify(rows).includes('Private'));assert.equal(compareReference(rows.slice(1),ref).missing,1);
});
test('folded text, escaped punctuation, UTC dates and invalid feeds',()=>{
 const ics='BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:sample\r\nDTSTART:20261230T020000Z\r\nSUMMARY:W3 Tue Easy Run - Easy\\, steady\r\n  (5mi)\r\nEND:VEVENT\r\nEND:VCALENDAR';
 assert.deepEqual(parseCalendar(ics),[{date:'2026-12-29',name:'Easy, steady',kind:'easy',miles:5}]);assert.throws(()=>parseCalendar('<html>'),/not iCalendar/);
 assert.throws(()=>parseCalendar(['BEGIN:VCALENDAR',make('20261229','W3 Tue Tempo - Tempo without mileage','a'),'END:VCALENDAR'].join('\n')),/missing a supported distance/);
});
test('overlay reconciles rearrangements without duplicate mileage or invented rest outside coverage',()=>{
 const plan=mergeCalendar(weeks.slice(0,2).flat(),ref.events);
 assert.equal(plan.find(w=>w.date==='2026-12-28')?.miles,0);
 assert.equal(plan.find(w=>w.date==='2026-12-29')?.kind,'tempo');
 assert.equal(plan.find(w=>w.date==='2026-12-31')?.kind,'easy');
 assert.equal(plan.filter(w=>w.date>='2026-12-28'&&w.date<='2027-01-03').reduce((s,w)=>s+w.miles,0),25.5);
 assert.equal(plan.find(w=>w.date==='2027-01-05')?.source,'baseline');
 const partial=mergeCalendar(weeks[0],ref.events.slice(1,2));assert.equal(partial.find(w=>w.date==='2026-12-28')?.miles,5);
});
