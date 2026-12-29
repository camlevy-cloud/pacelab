import {test} from 'node:test';
import assert from 'node:assert/strict';
import {hideFromHistory,nextHistoryCutoff,validHistoryCutoff} from '../src/coach-history.ts';
test('clear history hides reviewed records without hiding active requests',()=>{
 const rows=[{issue:3,state:'approved_manual'},{issue:4,state:'responded'},{issue:5,state:'pending'},{issue:6,state:'proposal_pending'},{issue:7,state:'revision_requested'},{issue:8,state:'rejected'}];
 const cutoff=nextHistoryCutoff(rows,0);
 assert.equal(cutoff,8);
 assert.deepEqual(rows.filter(r=>!hideFromHistory(r,cutoff)).map(r=>r.issue),[5,6,7]);
 assert.equal(hideFromHistory({issue:9,state:'approved_manual'},cutoff),false);
 assert.equal(hideFromHistory({issue:2,state:'unknown'},cutoff),false);
});
test('local cutoff is validated, monotonic and reversible by showing history',()=>{
 for(const v of [null,undefined,-1,1.5,Infinity,NaN,'8',{}])assert.equal(validHistoryCutoff(v),0);
 assert.equal(nextHistoryCutoff([{issue:2,state:'responded'}],8),8);
 assert.equal(nextHistoryCutoff([{issue:12,state:'pending'}],8),8);
 assert.equal(hideFromHistory({issue:4,state:'approved_manual'},0),false);
});
