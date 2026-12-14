import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const js=readFileSync(new URL('../dist/merchant-operations.js',import.meta.url),'utf8').split("document.addEventListener('input'")[0];
const deskDay=d=>new Date(d).toISOString().slice(0,10);
const profilePurchase=e=>e.type==='stamp'&&!e.void&&Number.isInteger(e.cents)&&e.cents>=0&&['EUR','GBP','USD'].includes(e.currency);
const profileSpent=x=>x.filter(profilePurchase).reduce((a,e)=>{a[e.currency]=(a[e.currency]||0)+e.cents;return a;},{});
const {hpOpsReport:report,hpOpsSampleLedger:sample}=runInNewContext(js+'\n({hpOpsReport,hpOpsSampleLedger})',{deskDay,profilePurchase,profileSpent});
const day='2026-12-14', all=sample(day), timestamp=Date.parse(day+'T00:00:00Z');
const diff=(a,b)=>(Date.parse(a+'T00:00:00Z')-Date.parse(b+'T00:00:00Z'))/86400000;
const dayOf=e=>e.time.slice(0,10);
const cutoff=days=>new Date(timestamp-86400000*days).toISOString().slice(0,10);
const valid=all.events.filter(e=>e.type==='stamp'&&!e.void);
const byPerson=Object.groupBy(valid,e=>e.id);
for(const period of [7,30,90]){
 const start=cutoff(period-1), previousStart=cutoff(period*2-1), previousEnd=cutoff(period);
 const inRange=valid.filter(e=>dayOf(e)>=start&&dayOf(e)<=day);
 const before=valid.filter(e=>dayOf(e)>=previousStart&&dayOf(e)<=previousEnd);
 const withAmount=inRange.filter(e=>e.currency==='EUR'&&Number.isInteger(e.cents));
 const waiting=Object.entries(all.members).filter(([,m])=>m.balance>=6&&!m.redeemed);
 const waiting14=waiting.filter(([id,m])=>{
  const earned=byPerson[id].find(e=>e.cycle===m.cycle&&e.balanceAfter>=6);
  return earned&&diff(day,dayOf(earned))>=14;
 });
 for(const horizon of [30,60]){
  const r=report(all,period,day,horizon,6), matureStart=cutoff(horizon+period), matureEnd=cutoff(horizon+1);
  let mature=0, repeat=0;
  for(const rows of Object.values(byPerson)){
   const uniqueDays=[...new Set(rows.map(dayOf))].sort();
   if(uniqueDays[0]<matureStart||uniqueDays[0]>matureEnd)continue;
   mature++;
   if(uniqueDays[1]&&diff(uniqueDays[1],uniqueDays[0])<=horizon)repeat++;
  }
  assert.equal(r.visits,inRange.length);assert.equal(r.previousVisits,before.length);
  assert.equal(r.active,new Set(inRange.map(e=>e.id)).size);
  assert.equal(r.buckets.reduce((n,x)=>n+x.visits,0),inRange.length);
  assert.equal(r.buckets.reduce((n,x)=>n+x.previous,0),before.length);
  assert.equal(r.amountCount,withAmount.length);assert.equal(r.spent.EUR,withAmount.reduce((n,e)=>n+e.cents,0));
  assert.equal(r.waiting.length,waiting.length);assert.equal(r.oldWaiting.length,waiting14.length);
  assert.equal(r.eligible,mature);assert.equal(r.repeated,repeat);
 }
}
const r=report(all,30,day,30,6);
assert.deepEqual([r.visits,r.amountCount,r.spent.EUR,r.waiting.length,r.oldWaiting.length,r.repeated,r.eligible],[878,773,534020,119,102,111,153]);
const stamp={id:'a',type:'stamp',serial:7,time:day+'T11:00:00Z',cents:100,currency:'EUR'};
const correction={...stamp,type:'void'};
const edge=report({members:{},events:[stamp,stamp,correction,correction]},7,day);
assert.equal(edge.voided,1);
assert.equal(edge.visits,0);
assert.equal(edge.amountCount,0);
console.log('PASS: independently reconciled 7/30/90-day visit buckets, recorded EUR, reward queue and both retention windows; duplicate correction counts once.');
