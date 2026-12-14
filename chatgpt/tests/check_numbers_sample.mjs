import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const js=readFileSync(new URL('../dist/merchant-operations.js',import.meta.url),'utf8').split("document.addEventListener('input'")[0];
const deskDay=d=>new Date(d).toISOString().slice(0,10);
const profilePurchase=e=>e.type==='stamp'&&!e.void&&Number.isInteger(e.cents);
const profileSpent=x=>x.filter(profilePurchase).reduce((a,e)=>{a[e.currency]=(a[e.currency]||0)+e.cents;return a;},{});
const {hpOpsReport:report,hpOpsSampleLedger:sample,hpOpsNumbersSource:source}=runInNewContext(js+'\n({hpOpsReport,hpOpsSampleLedger,hpOpsNumbersSource})',{deskDay,profilePurchase,profileSpent});
const day='2026-12-13',empty={members:{},events:[]};
const a=source(empty,8,day,'#dashboard/numbers/sample');
assert.equal(a.goal,6);
assert.equal(Object.keys(a.ledger.members).length,1000);
assert.equal(new Set(a.ledger.events.filter(e=>e.type==='join').map(e=>e.id)).size,1000);
assert.equal(sample(day),a.ledger,'repeat views reuse the same dataset');
assert.equal(source(empty,8,day,'#dashboard/numbers').ledger,empty,'practice data remains a separate ledger');
assert.deepEqual(empty,{members:{},events:[]});
const joins=new Map(a.ledger.events.filter(e=>e.type==='join').map(e=>[e.id,e.time])),sums=new Map();
for(const e of a.ledger.events){
 assert.ok(deskDay(e.time)<=day && e.time>=joins.get(e.id),'events stay in range and follow joining');
 if(e.type==='stamp'&&!e.void)sums.set(e.id,(sums.get(e.id)||0)+1);
}
for(const [id,m] of Object.entries(a.ledger.members))assert.equal(m.visits,sums.get(id)||0);
const r=[7,30,90].map(days=>report(a.ledger,days,day,30,a.goal));
assert.ok(r[0].visits>0&&r[0].visits<r[1].visits&&r[1].visits<r[2].visits);
for(const x of r){
 assert.ok(x.repeated>0&&x.repeated<x.eligible);
 assert.ok(x.joins>0&&x.active<=1000);
 assert.ok(x.amountCount>0&&x.amountCount<x.visits&&x.spent.EUR>0);
 assert.ok(x.earned>0&&x.rewards>0&&x.waiting.length>0&&x.waiting.length>=x.oldWaiting.length);
 assert.equal(x.visits,x.buckets.reduce((n,b)=>n+b.visits,0));
}
assert.ok(report(a.ledger,30,day,60,a.goal).eligible>0);
assert.equal(report(empty,30,day,30,8).visits,0);
console.log('PASS: 1,000 isolated synthetic customers, reconciled visit counts, populated retention, rewards and EUR spend across all periods.');
console.log(JSON.stringify({customers:1000,visits30:r[1].visits,active30:r[1].active,repeated30:r[1].repeated,eligible30:r[1].eligible,waiting:r[1].waiting.length,spendEUR:r[1].spent.EUR}));
