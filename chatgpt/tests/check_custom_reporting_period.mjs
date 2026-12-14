import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const operations=readFileSync(new URL('../dist/merchant-operations.js',import.meta.url),'utf8').split("document.addEventListener('input'")[0];
const starter=readFileSync(new URL('../dist/starter-plan.js',import.meta.url),'utf8');
const storage=new Map(),day='2026-12-14';
const context={
 deskDay:(d=day)=>new Date(d).toISOString().slice(0,10),
 profilePurchase:e=>Number.isSafeInteger(e.cents),
 profileSpent:es=>es.reduce((a,e)=>{if(Number.isSafeInteger(e.cents))a[e.currency]=(a[e.currency]||0)+e.cents;return a;},{}),
 localStorage:{setItem:(k,v)=>storage.set(k,v),getItem:k=>storage.get(k)}
};
const api=runInNewContext(operations+'\n'+starter+'\n({hpOpsRange,hpOpsReport,hpOpsSampleLedger,hpStarterDismiss,hpStarterMeter,hpStarterIsDismissed})',context);
const {hpOpsRange:range,hpOpsReport:report,hpOpsSampleLedger:sample,hpStarterDismiss:dismiss,hpStarterMeter:meter,hpStarterIsDismissed:isDismissed}=api;
for(const [a,b] of [['2026-12-10','2026-12-09'],['2026-12-10','2026-12-15'],['2026-02-29','2026-12-10'],['2026-6-02','2026-12-10'],['','']])assert.equal(range(a,b,day),null);
assert.equal(range('2024-02-28','2024-03-01',day).days,3);
assert.equal(range('2026-03-28','2026-03-30',day).days,3);
assert.equal(range(day,day,day).days,1);
const events=sample(day),date=e=>e.time.slice(0,10);
for(const [a,b] of [['2026-11-03','2026-12-05'],['2026-12-03','2026-12-03'],['2026-03-01','2026-12-13'],['2024-07-01','2025-02-01']]){
 const r=report(events,range(a,b,day).days,b,30,6,day);
 const paid=events.events.filter(e=>e.type==='stamp'&&!e.void);
 const current=paid.filter(e=>date(e)>=a&&date(e)<=b);
 const previous=paid.filter(e=>date(e)>=r.prev&&date(e)<=r.prevEnd);
 assert.equal(r.start,a);assert.equal(r.end,b);
 assert.equal(Date.parse(r.start)-Date.parse(r.prev),Date.parse(b)-Date.parse(a)+86400000);
 assert.equal(Date.parse(r.start)-Date.parse(r.prevEnd),86400000);
 assert.equal(r.visits,current.length);assert.equal(r.previousVisits,previous.length);
 assert.equal(r.buckets.reduce((n,x)=>n+x.visits,0),current.length);
 assert.equal(r.buckets.reduce((n,x)=>n+x.previous,0),previous.length);
 assert.ok(r.buckets.length<=13);
 assert.equal(r.spent.EUR??0,current.reduce((n,x)=>n+(x.cents??0),0));
 assert.equal(r.waiting.length,119);assert.equal(r.oldWaiting.length,102);
}
const e=(type,time,serial)=>({id:'ram',time:time+'T12:00:00Z',type,serial});
const historical=report({members:{},events:[e('join','2026-12-01'),e('stamp','2026-12-01',1),e('stamp','2026-12-09',2),e('void','2026-12-10',1),e('stamp','2026-12-12',3)]},3,'2026-12-03',30,6,day);
assert.equal(historical.visits,0,'later correction excludes the voided historical checkout');
assert.equal(historical.cohortRows[0].customers[0].first,'2026-12-09');
assert.equal(historical.cohortRows[0].customers[0].second,'2026-12-12');
assert.match(meter({},{link:true}),/data-hp-starter-dismiss/);
dismiss(day);assert.equal(meter({},{link:true}),'');assert.equal(isDismissed('2026-12-15'),false);
assert.match(meter({},{ticket:true}),/Visit allowance/);
assert.equal(runInNewContext(starter+'\nhpStarterIsDismissed("2026-12-14")',{...context}),true,'dismissal survives a reload');
console.log('PASS: inclusive dates (including leap/DST days), matching prior periods, historical totals, current snapshots, and daily Starter dismissal.');
