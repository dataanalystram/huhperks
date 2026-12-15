import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../dist/merchant-operations.js',import.meta.url),'utf8').split("document.addEventListener('input'")[0];
const {hpOpsNiceVisitScale:scale,hpOpsRatio:ratio,hpOpsRateDifference:diff}=runInNewContext(source+'\n({hpOpsNiceVisitScale,hpOpsRatio,hpOpsRateDifference})');
for (const peak of [0,1,7,23,56,215,1001,2480]) {
 const ticks=Array.from(scale([{visits:Math.max(0,peak-2),previous:peak}]));
 assert.equal(ticks.length,5);
 assert.equal(ticks.at(-1),0);
 assert.ok(ticks[0]>=peak&&Number.isFinite(ticks[0]));
 assert.ok(ticks.every(n=>Number.isInteger(n)));
 for(let i=1;i<ticks.length;i++) assert.equal(ticks[i-1]-ticks[i],ticks[0]/4);
}
assert.equal(ratio(0,15),0);
assert.equal(ratio(0,0),null);
assert.equal(ratio(40,114),35);
assert.equal(diff(111,153,96,133),.4);
assert.equal(diff(96,133,111,153),-.4);
assert.equal(diff(0,0,96,133),null);
assert.equal(diff(0,15,0,0),null);
console.log('PASS: shared axis fits both series; zero and missing denominators differ; cohort deltas use unrounded rates.');
